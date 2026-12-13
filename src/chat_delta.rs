//! Protocolo compartilhado pelo Studio e pelo Hub. O cursor guarda somente
//! revisões. A ausência de uma identidade da base representa uma remoção.
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

pub type Index = BTreeMap<String, String>;
type Rows = BTreeMap<String, Value>;
type Result<T> = std::result::Result<T, &'static str>;

#[derive(Serialize, Deserialize)]
pub struct Delta {
    pub header: Value,
    pub order: Vec<String>,
    pub revisions: Index,
    pub changes: Rows,
}

fn digest(v: &Value) -> String {
    format!("{:x}", Sha256::digest(v.to_string().as_bytes()))
}

pub fn encode(value: &Value, known: &Index) -> Result<Delta> {
    let mut header = value.as_object().ok_or("conversation")?.clone();
    let messages = header.remove("messages").ok_or("messages")?;
    let mut d = Delta {
        header: Value::Object(header),
        order: vec![],
        revisions: Index::new(),
        changes: Rows::new(),
    };
    crate::sync_policy::localize(&mut d.header, &Value::Null);
    for (i, row) in messages.as_array().ok_or("messages")?.iter().enumerate() {
        if !row.is_object() {
            return Err("message");
        }
        if row["streaming"] == true {
            return Err("streaming");
        }
        let mut msg = row.clone();
        let id = match row["syncId"].as_str() {
            Some(id) if !id.is_empty() && id.len() <= 100 => id.to_owned(),
            _ => format!("legacy-{i}-{}", digest(row)),
        };
        msg["syncId"] = Value::String(id.clone());
        let hash = digest(&msg);
        if known.get(&id) != Some(&hash) {
            d.changes.insert(id.clone(), msg);
        }
        if d.revisions.insert(id.clone(), hash).is_some() {
            return Err("duplicate");
        }
        d.order.push(id);
    }
    Ok(d)
}

fn validate(d: &Delta) -> Result<()> {
    if !d.header.is_object()
        || d.header.get("messages").is_some()
        || d.order.len() != d.revisions.len()
        || d.order.iter().collect::<BTreeSet<_>>().len() != d.order.len()
        || d.order.iter().any(|id| !d.revisions.contains_key(id))
    {
        return Err("manifest");
    }
    for (id, row) in &d.changes {
        if row["syncId"].as_str() != Some(id.as_str()) || d.revisions.get(id) != Some(&digest(row))
        {
            return Err("revision");
        }
    }
    Ok(())
}

// Em uma edição simultânea incompatível, nenhuma cópia é sobrescrita.
// O Hub faz a mesclagem em produção. O Studio só a usa nos testes.
#[cfg_attr(not(test), allow(dead_code))]
pub fn merge(base: &Index, pc: &Delta, cloud: &Delta, pc_newer: bool) -> Result<Value> {
    validate(pc)?;
    validate(cloud)?;
    let mut chosen = Rows::new();
    for id in pc
        .revisions
        .keys()
        .chain(cloud.revisions.keys())
        .collect::<BTreeSet<_>>()
    {
        let (a, b, old) = (pc.revisions.get(id), cloud.revisions.get(id), base.get(id));
        let revision = if a == b || b == old {
            a
        } else if a == old {
            b
        } else {
            return Err("conflict");
        };
        if let Some(hash) = revision {
            let source = if b == Some(hash) { cloud } else { pc };
            chosen.insert(
                id.clone(),
                source.changes.get(id).ok_or("incomplete")?.clone(),
            );
        }
    }
    // Conservar cada sequência de mensagens (inclusive chamadas e respostas de ferramentas)
    // entre as mesmas âncoras. Um lote reenviado mantém a ordem já gravada no Hub.
    let common = |d: &Delta, other: &Delta| {
        d.order
            .iter()
            .filter(|id| other.revisions.contains_key(*id))
            .cloned()
            .collect::<Vec<_>>()
    };
    let anchors = common(pc, cloud);
    if anchors != common(cloud, pc) {
        return Err("conflict");
    }
    let mut left = pc.order.iter();
    let mut right = cloud.order.iter();
    let mut messages = vec![];
    for anchor in anchors.iter().map(Some).chain(std::iter::once(None)) {
        for side in [&mut right, &mut left] {
            for id in side.by_ref() {
                if Some(id) == anchor {
                    break;
                }
                if let Some(row) = chosen.remove(id) {
                    messages.push(row)
                }
            }
        }
        if let Some(row) = anchor.and_then(|id| chosen.remove(id)) {
            messages.push(row)
        }
    }
    if !chosen.is_empty() {
        return Err("manifest");
    }
    let mut value = if pc_newer { pc } else { cloud }.header.clone();
    value["messages"] = Value::Array(messages);
    Ok(value)
}

pub fn apply(pc: &Delta, reply: &Delta) -> Result<Value> {
    validate(reply)?;
    let mut value = reply.header.clone();
    let mut rows = vec![];
    for id in &reply.order {
        let row = reply
            .changes
            .get(id)
            .or_else(|| pc.changes.get(id))
            .ok_or("incomplete")?;
        if reply.revisions.get(id) != Some(&digest(row)) {
            return Err("revision");
        }
        rows.push(row.clone());
    }
    value["messages"] = Value::Array(rows);
    Ok(value)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    fn full(messages: Value) -> Delta {
        encode(&json!({"id":"abc","messages":messages}), &Index::new()).unwrap()
    }
    #[test]
    fn chat_permissions_stay_local() {
        let local = json!({"id":"abc","messages":[],"approval":"all","autoApprove":false});
        let pc = encode(&local, &Index::new()).unwrap();
        assert_eq!(pc.header, json!({"id":"abc"}));
        let mut remote = full(json!([]));
        remote.header["autoApprove"] = json!(true);
        remote.header["approval"] = json!("never");
        let mut updated = apply(&pc, &remote).unwrap();
        crate::sync_policy::localize(&mut updated, &local);
        assert_eq!(updated, local);
    }

    #[test]
    fn concurrent_appends_and_replayed_batch() {
        let old = json!({"role":"user","content":"origem"});
        let base = full(json!([old])).revisions;
        let a = json!({"syncId":"A","content":"pc"});
        let b = json!({"syncId":"B","content":"cloud"});
        let local = full(json!([old, a]));
        let mut packet = full(json!([old, a]));
        packet.changes.retain(|k, _| !base.contains_key(k));
        assert_eq!(packet.changes.len(), 1);
        let merged = merge(&base, &packet, &full(json!([old, b])), true).unwrap();
        let reply = encode(&merged, &local.revisions).unwrap();
        assert_eq!(reply.changes.len(), 1);
        assert_eq!(apply(&local, &reply).unwrap(), merged);
        assert_eq!(merged["messages"].as_array().unwrap().len(), 3);
        assert_eq!(
            merge(&base, &packet, &full(merged["messages"].clone()), true).unwrap(),
            merged
        );
    }
    #[test]
    fn edits_removal_and_conflicts() {
        let a = json!({"syncId":"a","content":"v1"});
        let b = json!({"syncId":"b","content":"v1"});
        let mut edit = a.clone();
        edit["content"] = json!("v2");
        let base = full(json!([a, b])).revisions;
        let out = merge(&base, &full(json!([edit, b])), &full(json!([a])), true).unwrap();
        assert_eq!(out["messages"], json!([edit]));
        let mut other = edit.clone();
        other["content"] = json!("v3");
        assert_eq!(
            merge(&base, &full(json!([edit])), &full(json!([other])), true).unwrap_err(),
            "conflict"
        );
        assert!(merge(&base, &full(json!([])), &full(json!([edit])), false).is_err());
    }
}

// O Hub e o contêiner compartilham o mesmo diretório. Manter a trava
// durante a leitura, a verificação da revisão e a troca atômica.
pub fn lock(dir: &std::path::Path) -> std::io::Result<std::fs::File> {
    std::fs::create_dir_all(dir)?;
    #[cfg(unix)]
    let file = std::fs::File::open(dir)?;
    #[cfg(not(unix))]
    let file = std::fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(dir.join(".conversation.lock"))?;
    file.lock()?;
    Ok(file)
}
