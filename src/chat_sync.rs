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
) -> Result<(usize, usize), &'static str> {
    let id = key
        .strip_prefix("c-")
        .filter(|v| !v.is_empty() && uistate::valid_key(key))
        .ok_or("key")?;
    let (path, cursor) = cursor_for(app, token, key)?;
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
