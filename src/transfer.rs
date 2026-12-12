//! Ponto de retomada de uma conversa parada. A reserva é consumida só
//! após comparar a versão local com a que veio da origem.
use crate::{
    app::{self, App},
    coordination::{self, Decision},
};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{path::Path, sync::Arc};

fn revision(chat: &Value) -> Result<String, String> {
    let mut messages = chat["messages"]
        .as_array()
        .ok_or("transfer_invalid")?
        .clone();
    for message in &mut messages {
        // O primeiro intercâmbio atribui IDs às mensagens legadas.
        message
            .as_object_mut()
            .ok_or("transfer_invalid")?
            .remove("syncId");
    }
    let input = json!([
        chat["id"],
        chat["projectId"],
        chat["todos"],
        chat["stepBudget"],
        messages
    ]);
    Ok(format!(
        "{:x}",
        Sha256::digest(input.to_string().as_bytes())
    ))
}

pub async fn check(app: Arc<App>, v: Value) -> Result<Value, String> {
    let id = v["id"].as_str().ok_or("transfer_invalid")?;
    let key = format!("c-{id}");
    if id.is_empty() || !crate::uistate::valid_key(&key) || crate::jobs::active(id) {
        return Err("transfer_busy".into());
    }
    if !app::cloud() {
        let c = app.cfg().cloud;
        if c.token.is_empty() || !c.enabled {
            return Err("transfer_link".into());
        }
    }
    let state = crate::uistate::get(&app, &key).ok_or("transfer_invalid")?;
    let chat = &state["v"];
    if chat["id"] != id {
        return Err("transfer_invalid".into());
    }
    let workspace = v["workspace"].as_str().unwrap_or_default();
    let files = if workspace.is_empty() || v["op"] == "cancel" {
        Value::Null
    } else {
        crate::workspace_sync::transfer_revision(
            &app,
            workspace,
            Path::new(v["path"].as_str().unwrap_or_default()),
        )
        .await?
    };
    let version = json!({"history":revision(chat)?,"files":files,"workspace":workspace});
    let op = v["op"].as_str().unwrap_or_default();
    if op == "prepare" {
        return Ok(version);
    }
    let saved = &chat["transfer"];
    let nonce = saved["nonce"]
        .as_str()
        .filter(|s| s.len() >= 12 && s.len() <= 64)
        .ok_or("transfer_invalid")?;
    if saved["nonce"] != v["nonce"] || saved["id"] != id || saved["version"] != 1 {
        return Err("transfer_invalid".into());
    }
    let origin = saved["cloud"].as_bool().ok_or("transfer_invalid")? == app::cloud();
    if op == "cancel" {
        if !origin {
            return Err("transfer_invalid".into());
        }
    } else if origin || saved["revision"] != version {
        return Err("transfer_changed".into());
    }
    if op == "review" {
        return Ok(version);
    }
    if !matches!(op, "claim" | "cancel")
        || crate::jobs::active(id)
        || crate::uistate::get(&app, &key).as_ref() != Some(&state)
    {
        return Err("transfer_changed".into());
    }
    let task = json!({"id":format!("transfer-{id}")});
    let event = format!("resume:{nonce}");
    let decision = tokio::task::spawn_blocking(move || coordination::acquire(&app, &task, &event))
        .await
        .map_err(|_| "transfer_busy")?;
    match decision {
        Decision::Granted(lease) => {
            lease.follow(String::new());
            Ok(json!({"ok":true}))
        }
        Decision::Uncertain => Err("transfer_uncertain".into()),
        Decision::Duplicate => Err("transfer_used".into()),
        _ => Err("transfer_busy".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn transfer_detects_changes_but_accepts_migrated_ids() {
        let mut c = json!({"id":"c","messages":[{"role":"tool","content":"ok"}]});
        let hash = revision(&c).unwrap();
        c["messages"][0]["syncId"] = json!("legacy");
        assert_eq!(revision(&c).unwrap(), hash);
        c["messages"][0]["content"] = json!("changed");
        assert_ne!(revision(&c).unwrap(), hash);
        c["messages"][0]["content"] = json!("ok");
        c["todos"] = json!([{"text":"new"}]);
        assert_ne!(revision(&c).unwrap(), hash);
    }
}
