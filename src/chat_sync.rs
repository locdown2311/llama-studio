//! Última revisão confirmada por vínculo e conversa. Nunca persistir o conteúdo no cursor.
use crate::{
    app::App,
    chat_delta::{self, Delta, Index},
    uistate,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs;

#[derive(Serialize, Deserialize, Default)]
struct Cursor {
    time: u64,
    revisions: Index,
}
#[derive(Deserialize)]
struct Reply {
    t: u64,
    changed: bool,
    delta: Delta,
}

fn cursor_for(
    app: &App,
    token: &str,
    key: &str,
) -> Result<(std::path::PathBuf, Cursor), &'static str> {
    if !uistate::valid_key(key) {
        return Err("key");
    }
    let dir = app
        .root
        .join("sync-cursors")
        .join(format!("{:x}", Sha256::digest(token.as_bytes())));
    let path = dir.join(format!("{key}.json"));
    let cursor: Cursor = match fs::read(&path) {
        Ok(data) => serde_json::from_slice(&data).map_err(|_| "cursor")?,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Cursor::default(),
        Err(_) => return Err("cursor"),
    };
    Ok((path, cursor))
}

pub fn deletion_conflict(app: &App, token: &str, key: &str, surviving: u64) -> bool {
    match cursor_for(app, token, key) {
        Ok((_, cursor)) => cursor.time != 0 && cursor.time != surviving,
        Err(_) => true,
    }
}

pub async fn exchange(
    app: &App,
    url: &str,
    token: &str,
    key: &str,
    local: u64,
    remote: u64,
    resolution: Option<Index>,
) -> Result<(usize, usize), &'static str> {
    let id = key
        .strip_prefix("c-")
        .filter(|v| !v.is_empty() && uistate::valid_key(key))
        .ok_or("key")?;
    let (path, mut cursor) = cursor_for(app, token, key)?;
    if let Some(base) = resolution {
        cursor.time = 0;
        cursor.revisions = base;
    }
    if local == remote && cursor.time == local {
        return Ok((0, 0));
    }
    let snapshot = uistate::get(app, key);
    if snapshot.as_ref().and_then(|s| s["t"].as_u64()).unwrap_or(0) != local {
        return Err("stale");
    }
    let empty = json!({"id":id,"messages":[]});
    let value = snapshot.as_ref().map(|v| &v["v"]).unwrap_or(&empty);
    let full = chat_delta::encode(value, &Index::new())?;
    let mut delta = chat_delta::encode(value, &cursor.revisions)?;
    // Se um lado perdeu a cópia inteira, enviar todas as linhas disponíveis.
    let base = if local == 0 || remote == 0 {
        delta = chat_delta::encode(value, &Index::new())?;
        Index::new()
    } else {
        cursor.revisions
    };
    let payload = json!({"key":key,"time":local,"remote":remote,"base":base,"delta":delta});
    let r = crate::cloud::web()
        .post(format!("{url}/hub/sync/messages"))
        .bearer_auth(token)
        .header("content-type", "application/json")
        .body(payload.to_string())
        .send()
        .await
        .map_err(|_| "offline")?;
    if !r.status().is_success() {
        let error: Value =
            serde_json::from_slice(&r.bytes().await.map_err(|_| "reply")?).map_err(|_| "reply")?;
        return Err(match error["error"].as_str() {
            Some("conflict") => "conflict",
            Some("streaming") => "streaming",
            Some("stale") => "stale",
            _ => "reply",
        });
    }
    let reply: Reply =
        serde_json::from_slice(&r.bytes().await.map_err(|_| "reply")?).map_err(|_| "reply")?;
    if reply.t < local.max(remote)
        || reply.delta.header["id"].as_str() != Some(id)
        || app.config.read().unwrap().cloud.token != token
    {
        return Err("stale");
    }
    let mut next = chat_delta::apply(&full, &reply.delta)?;
    crate::sync_policy::localize(&mut next, value);
    let pulled = next != *value;
    if !uistate::put_if_current(app, key, snapshot.as_ref(), reply.t, &next).map_err(|_| "write")? {
        return Err("stale");
    }
    fs::create_dir_all(path.parent().ok_or("cursor")?).map_err(|_| "cursor")?;
    let tmp = path.with_extension("tmp");
    let cursor = Cursor {
        time: reply.t,
        revisions: reply.delta.revisions,
    };
    fs::write(&tmp, serde_json::to_vec(&cursor).map_err(|_| "cursor")?).map_err(|_| "cursor")?;
    fs::rename(tmp, path).map_err(|_| "cursor")?;
    Ok((usize::from(pulled), usize::from(reply.changed)))
}

fn conflicts(base: &Index, pc: &Delta, cloud: &Delta) -> Vec<String> {
    let mut ids = vec![];
    for id in pc.order.iter().chain(&cloud.order) {
        let (a, b, old) = (pc.revisions.get(id), cloud.revisions.get(id), base.get(id));
        if a != b && a != old && b != old && !ids.contains(id) {
            ids.push(id.clone())
        }
    }
    ids
}

fn preview(row: Option<&Value>) -> Value {
    let Some(row) = row else { return Value::Null };
    let body = row["content"].as_str().unwrap_or("");
    let text = if body.is_empty()
        || row
            .get("tool_calls")
            .is_some_and(|v| v.as_array().is_some_and(|a| !a.is_empty()))
    {
        json!({"content":row["content"],"tool_calls":row["tool_calls"]}).to_string()
    } else {
        body.to_owned()
    };
    json!({"text":text.chars().take(12000).collect::<String>(), "truncated":text.chars().nth(12000).is_some(),"hash":format!("{:x}",Sha256::digest(row.to_string().as_bytes()))})
}

pub async fn review(app: &App, v: &Value) -> Result<Value, &'static str> {
    let key = v["id"]
        .as_str()
        .filter(|k| k.starts_with("c-") && uistate::valid_key(k))
        .ok_or("stale")?;
    let cfg = app.cfg().cloud;
    if cfg.token.is_empty()
        || !cfg.enabled
        || !crate::cloud::pending_chat(key)
        || crate::jobs::active(&key[2..])
    {
        return Err("stale");
    }
    let url = crate::cloud::base(&cfg.url);
    let local = uistate::get(app, key).ok_or("stale")?;
    let response = crate::cloud::web()
        .get(format!("{url}/hub/sync/item?k={key}"))
        .bearer_auth(&cfg.token)
        .send()
        .await
        .map_err(|_| "offline")?
        .error_for_status()
        .map_err(|_| "stale")?;
    let remote: Value = serde_json::from_slice(&response.bytes().await.map_err(|_| "offline")?)
        .map_err(|_| "reply")?;
    let pc = chat_delta::encode(&local["v"], &Index::new())?;
    let cloud = chat_delta::encode(&remote["v"], &Index::new())?;
    let mut base = cursor_for(app, &cfg.token, key)?.1.revisions;
    let ids = conflicts(&base, &pc, &cloud);
    if ids.is_empty() {
        return Err("order");
    }
    let a = local["t"].as_u64().ok_or("stale")?;
    let b = remote["t"].as_u64().ok_or("stale")?;
    let stamp = format!(
        "{:x}",
        Sha256::digest(
            json!([key, a, b, base, pc.revisions, cloud.revisions])
                .to_string()
                .as_bytes()
        )
    );
    if app.cfg().cloud.token != cfg.token {
        return Err("stale");
    }
    if v["op"] == "preview" {
        let rows=ids.iter().map(|id|json!({"pc":preview(pc.changes.get(id)),"other":preview(cloud.changes.get(id))})).collect::<Vec<_>>();
        return Ok(json!({"rows":rows,"stamp":stamp}));
    }
    if v["op"] != "apply" || v["stamp"] != stamp || uistate::get(app, key).as_ref() != Some(&local)
    {
        return Err("stale");
    }
    resolve(&mut base, &pc, &cloud, ids, &v["choices"])?;
    exchange(app, &url, &cfg.token, key, a, b, Some(base)).await?;
    crate::cloud::resolved_chat(key);
    Ok(json!({"ok":true}))
}

fn resolve(
    base: &mut Index,
    pc: &Delta,
    cloud: &Delta,
    ids: Vec<String>,
    choices: &Value,
) -> Result<(), &'static str> {
    let choices = choices
        .as_array()
        .filter(|c| c.len() == ids.len())
        .ok_or("choice")?;
    for (id, choice) in ids.into_iter().zip(choices) {
        // Só ajustar a base das mensagens revistas. As demais ainda passam pelo merge normal.
        let other = match choice.as_str() {
            Some("pc") if pc.revisions.contains_key(&id) => cloud.revisions.get(&id),
            Some("other") if cloud.revisions.contains_key(&id) => pc.revisions.get(&id),
            _ => return Err("choice"),
        };
        if let Some(hash) = other {
            base.insert(id, hash.clone());
        } else {
            base.remove(&id);
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn review_preserves_other_changes_and_requires_choices() {
        let chat = |rows: Vec<(&str, &str)>| json!({"id":"a","messages":rows.into_iter().map(|(id,text)|json!({"syncId":id,"content":text})).collect::<Vec<_>>()});
        let full = |c: &Value| chat_delta::encode(c, &Index::new()).unwrap();
        let base = full(&chat(vec![("a", "old"), ("b", "old"), ("c", "old")])).revisions;
        let local = chat(vec![("a", "pc"), ("b", "pc"), ("l", "local")]);
        let pc = full(&local);
        let cloud = full(&chat(vec![
            ("a", "cloud"),
            ("b", "cloud"),
            ("c", "edit"),
            ("r", "remote"),
        ]));
        let ids = conflicts(&base, &pc, &cloud);
        assert_eq!(ids, ["a", "b", "c"]);
        assert!(resolve(&mut base.clone(), &pc, &cloud, ids.clone(), &json!(["pc"])).is_err());
        assert!(resolve(
            &mut base.clone(),
            &pc,
            &cloud,
            ids.clone(),
            &json!(["pc", "other", "pc"])
        )
        .is_err());
        let mut adjusted = base;
        resolve(
            &mut adjusted,
            &pc,
            &cloud,
            ids,
            &json!(["pc", "other", "other"]),
        )
        .unwrap();
        let delta = chat_delta::encode(&local, &adjusted).unwrap();
        let merged = chat_delta::merge(&adjusted, &delta, &cloud, true).unwrap();
        let rows = full(&merged).changes;
        for (id, text) in [
            ("a", "pc"),
            ("b", "cloud"),
            ("c", "edit"),
            ("l", "local"),
            ("r", "remote"),
        ] {
            assert_eq!(rows[id]["content"], text);
        }
    }
}
