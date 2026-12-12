//! A reserva é provisória. Só o início confirmado consome o evento.
use crate::{db, err, H};
use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};

const TTL: i64 = 120;
const HISTORY: i64 = 90 * 86400;

fn transition(
    c: &mut Connection,
    uid: i64,
    owner: i64,
    v: &Value,
    now: i64,
    paused: bool,
) -> rusqlite::Result<Value> {
    let tx = c.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let task = v["task"].as_str().unwrap_or_default();
    let event = v["event"].as_str().unwrap_or_default();
    let op = v["op"].as_str().unwrap_or_default();
    let attempt = v["attempt"].as_str().unwrap_or_default();
    let no = |state: &str| Ok(json!({"state":state}));
    let key = |s: &str| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit());
    if !key(task) || !key(event) {
        return no("invalid");
    }
    if paused && matches!(op, "reserve" | "start") {
        return no("paused");
    }
    if op == "reserve" {
        tx.execute(
            "DELETE FROM task_events WHERE started < ?1",
            [now - HISTORY],
        )?;
        tx.execute(
            "DELETE FROM task_leases WHERE uid=?1 AND expires<=?2",
            params![uid, now],
        )?;
        // Não avançar o cursor de outro dispositivo enquanto o dono ainda
        // pode abortar a entrega à fila.
        let busy = tx
            .query_row(
                "SELECT 1 FROM task_leases WHERE uid=?1 AND task=?2",
                params![uid, task],
                |_| Ok(()),
            )
            .optional()?
            .is_some();
        if busy {
            tx.commit()?;
            return no("busy");
        }
        let seen = tx
            .query_row(
                "SELECT delivered FROM task_events WHERE uid=?1 AND task=?2 AND event=?3",
                params![uid, task, event],
                |row| row.get::<_, bool>(0),
            )
            .optional()?;
        if let Some(delivered) = seen {
            tx.commit()?;
            return no(if delivered { "duplicate" } else { "uncertain" });
        }
        let id = db::token();
        let n = tx.execute(
            "INSERT OR IGNORE INTO task_leases VALUES(?1,?2,?3,?4,?5,?6)",
            params![uid, task, event, owner, id, now + TTL],
        )?;
        tx.commit()?;
        return if n == 1 {
            Ok(json!({"state":"reserved","attempt":id}))
        } else {
            no("busy")
        };
    }
    if !key(attempt) {
        return no("invalid");
    }
    let n=tx.execute("UPDATE task_leases SET expires=?7 WHERE uid=?1 AND task=?2 AND event=?3 AND owner=?4 AND attempt=?5 AND expires>?6",params![uid,task,event,owner,attempt,now,now+TTL])?;
    if n == 0 {
        return no("stale");
    }
    if matches!(op, "renew" | "release") {
        tx.execute("UPDATE task_events SET delivered=1 WHERE uid=?1 AND task=?2 AND event=?3 AND attempt=?4",
                   params![uid,task,event,attempt])?;
    }
    match op {
        "start" => {
            tx.execute(
                "INSERT OR IGNORE INTO task_events(uid,task,event,attempt,started) VALUES(?1,?2,?3,?4,?5)",
                params![uid, task, event, attempt, now],
            )?;
        }
        "renew" => {}
        "release" | "abort" => {
            tx.execute(
                "DELETE FROM task_leases WHERE uid=?1 AND task=?2",
                params![uid, task],
            )?;
            if op == "abort" {
                tx.execute(
                    "DELETE FROM task_events WHERE uid=?1 AND task=?2 AND event=?3 AND attempt=?4 AND delivered=0",
                    params![uid, task, event, attempt],
                )?;
            }
        }
        _ => return no("invalid"),
    }
    tx.commit()?;
    no("ok")
}

pub async fn claim(State(h): State<H>, headers: HeaderMap, Json(v): Json<Value>) -> Response {
    let mut c = h.db.lock().unwrap();
    let identity = if let Some(token) = headers
        .get("authorization")
        .and_then(|s| s.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
    {
        db::user_by_device(&c, token).map(|(u, id, _)| (u.id, id))
    } else {
        headers
            .get("x-hub-secret")
            .and_then(|s| s.to_str().ok())
            .filter(|s| s.len() >= 32)
            .and_then(|s| {
                c.query_row(
                    "SELECT id FROM users WHERE secret=?1 AND disabled=0",
                    [s],
                    |r| Ok((r.get::<_, i64>(0)?, 0)),
                )
                .ok()
            })
    };
    let Some((uid, owner)) = identity else {
        return err(StatusCode::UNAUTHORIZED, "token");
    };
    let path = crate::sync::ui_dir(&h, uid).join("pauseAutomations.json");
    let paused = match std::fs::read(path) {
        Ok(b) => serde_json::from_slice::<Value>(&b).map_or(true, |p| p["v"] != false),
        Err(e) => e.kind() != std::io::ErrorKind::NotFound,
    };
    match transition(&mut c, uid, owner, &v, crate::now(), paused) {
        Ok(value) => Json(value).into_response(),
        Err(_) => err(StatusCode::INTERNAL_SERVER_ERROR, "coordination"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn transfer_crash_before_delivery_requires_review() {
        let mut c = db::open(std::path::Path::new(":memory:")).unwrap();
        let mut v = json!({"op":"reserve","task":db::sha("bot"),"event":db::sha("8h")});
        let r = transition(&mut c, 1, 2, &v, 1, false).unwrap();
        v["attempt"] = r["attempt"].clone();
        v["op"] = json!("start");
        transition(&mut c, 1, 2, &v, 2, false).unwrap();
        v["op"] = json!("reserve");
        assert_eq!(
            transition(&mut c, 1, 0, &v, 200, false).unwrap()["state"],
            "uncertain"
        );
    }

    #[test]
    fn coordination_abort_releases_and_completion_deduplicates() {
        let mut c = db::open(std::path::Path::new(":memory:")).unwrap();
        let mut v = json!({"op":"reserve","task":db::sha("bot"),"event":db::sha("8h")});
        for op in ["abort", "release"] {
            let r = transition(&mut c, 1, 2, &v, 1, false).unwrap();
            assert_eq!(r["state"], "reserved");
            v["attempt"] = r["attempt"].clone();
            v["op"] = json!("start");
            for _ in 0..2 {
                assert_eq!(
                    transition(&mut c, 1, 2, &v, 2, false).unwrap()["state"],
                    "ok"
                );
            }
            v["op"] = json!(op);
            assert_eq!(
                transition(&mut c, 1, 2, &v, 3, true).unwrap()["state"],
                "ok"
            );
            v["op"] = json!("reserve");
        }
        assert_eq!(
            transition(&mut c, 1, 0, &v, 4, false).unwrap()["state"],
            "duplicate"
        );
    }

    #[test]
    fn coordination_exclusion_expiry_pause_and_replay() {
        let mut c = db::open(std::path::Path::new(":memory:")).unwrap();
        let mut v = json!({"op":"reserve","task":db::sha("bot"),"event":db::sha("8h")});
        let mut run = |u, o, t, p, v: &Value| transition(&mut c, u, o, v, t, p).unwrap();
        let r = run(1, 0, 1, false, &v);
        assert_eq!(r["state"], "reserved");
        assert_eq!(run(1, 2, 2, false, &v)["state"], "busy");
        assert_eq!(run(2, 2, 2, false, &v)["state"], "reserved");
        let pc = run(1, 2, 123, false, &v);
        v["op"] = json!("start");
        v["attempt"] = r["attempt"].clone();
        assert_eq!(run(1, 0, 124, false, &v)["state"], "stale");
        v["attempt"] = pc["attempt"].clone();
        assert_eq!(run(1, 0, 124, false, &v)["state"], "stale");
        assert_eq!(run(1, 2, 124, true, &v)["state"], "paused");
        assert_eq!(run(1, 2, 124, false, &v)["state"], "ok");
        v["op"] = json!("renew");
        assert_eq!(run(1, 2, 230, false, &v)["state"], "ok");
        v["op"] = json!("reserve");
        assert_eq!(run(1, 0, 251, false, &v)["state"], "busy");
        assert_eq!(run(1, 0, 351, false, &v)["state"], "duplicate");
        v["event"] = json!(db::sha("9h"));
        assert_eq!(run(1, 0, 351, false, &v)["state"], "reserved");
    }
}
