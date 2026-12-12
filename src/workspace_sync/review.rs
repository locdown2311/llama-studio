use super::*;
use base64::{engine::general_purpose::STANDARD as B64, Engine};

const CHANGED: &str = "workspace_changed";
fn preview(bytes: Option<&[u8]>) -> Value {
    let Some(data) = bytes else {
        return Value::Null;
    };
    let text = std::str::from_utf8(data).ok().filter(|s| !s.contains('\0'));
    json!({"bytes":data.len(),"hash":format!("{:x}",Sha256::digest(data)),
        "text":text.map(|s|s.chars().take(12000).collect::<String>()),
        "truncated":text.is_some_and(|s|s.chars().nth(12000).is_some())})
}

pub async fn inspect(app: &App, v: Value) -> Result<Value> {
    let _lock = LOCK.lock().await;
    let c = app.cfg().cloud;
    let id = v["id"].as_str().ok_or(BAD)?;
    let path = c.folders.get(id).ok_or(BAD)?;
    inspect_folder(&app.root, &c, &v, || current(app, id, path, &c.token)).await
}

pub(super) async fn inspect_folder(
    root: &Path,
    c: &app::CloudCfg,
    v: &Value,
    check: impl Fn() -> Result<()>,
) -> Result<Value> {
    let id = v["id"].as_str().filter(|s| git::valid_id(s)).ok_or(BAD)?;
    let token = &c.token;
    let path = c.folders.get(id).ok_or(BAD)?;
    if token.is_empty() || app::cloud() {
        return Err(BAD.into());
    }
    let key = format!(
        "{:x}",
        Sha256::digest(format!("{token}\0{id}\0{}", path.display()))
    );
    let repo = root.join("workspace-history").join(format!("{key}.git"));
    let dir = path.clone();
    let (mut w, local) = tokio::task::spawn_blocking(move || -> Result<_> {
        let mut w = Workspace::open(dir, repo)?;
        let local = w.scan()?;
        w.checkpoint(local.clone(), w.base().clone())?;
        Ok((w, local))
    })
    .await
    .map_err(|_| BAD)??;
    check()?;
    let op = v["op"].as_str().ok_or(BAD)?;
    let rev = v["rev"].as_str().unwrap_or_default();
    if op == "history" {
        return Ok(json!({"history":w.history()?}));
    }
    if op == "files" {
        let files = w.historical(rev)?;
        let names = files
            .keys()
            .filter(|k| local.get(*k) != files.get(*k))
            .collect::<Vec<_>>();
        return Ok(json!({"files":names}));
    }
    if !matches!(op, "preview" | "apply") {
        return Err(BAD.into());
    }
    let name = v["name"].as_str().ok_or(BAD)?;
    let pc = if local.contains_key(name) {
        Some(w.current_bytes(name, &local)?)
    } else {
        None
    };
    let url = crate::cloud::base(&c.url);
    let mut remote = Index::new();
    let other = if !rev.is_empty() {
        Some(w.historical_bytes(rev, name)?)
    } else {
        if !c.enabled {
            return Err("workspace_offline".into());
        }
        remote = index(&post(&url, token, json!({"id":id,"op":"index"})).await?["files"])?;
        if !git::plan(w.base(), &local, &remote)?
            .conflicts
            .iter()
            .any(|s| s == name)
        {
            return Err(CHANGED.into());
        }
        if let Some(hash) = remote.get(name) {
            let reply=post(&url,token,json!({"id":id,"op":"exchange","expected":remote,"pull":[name],"push":{},"hashes":{}})).await?;
            let bytes = B64
                .decode(reply["data"][name].as_str().ok_or(BAD)?)
                .map_err(|_| BAD)?;
            if format!("{:x}", Sha256::digest(&bytes)) != *hash {
                return Err(CHANGED.into());
            }
            Some(bytes)
        } else {
            None
        }
    };
    let stamp = format!(
        "{:x}",
        Sha256::digest(
            json!([key, rev, name, local, remote])
                .to_string()
                .as_bytes()
        )
    );
    check()?;
    if op == "preview" {
        return Ok(
            json!({"stamp":stamp,"pc":preview(pc.as_deref()),"other":preview(other.as_deref())}),
        );
    }
    if v["stamp"] != stamp || w.scan()? != local {
        return Err(CHANGED.into());
    }
    // A ausência de um arquivo nunca significa autorização para apagar o outro lado.
    let from_pc = match v["side"].as_str() {
        Some("pc") if rev.is_empty() => true,
        Some("other") => false,
        _ => return Err(BAD.into()),
    };
    let bytes = if from_pc { pc } else { other }.ok_or(BAD)?;
    let hash = format!("{:x}", Sha256::digest(&bytes));
    let changes = Index::from([(name.to_owned(), B64.encode(&bytes))]);
    let mut base = w.base().clone();
    if rev.is_empty() {
        base.insert(name.to_owned(), hash.clone());
    }
    if from_pc {
        let hashes = Index::from([(name.to_owned(), hash)]);
        post(&url,token,json!({"id":id,"op":"exchange","expected":remote,"pull":[],"push":changes,"hashes":hashes})).await?;
        check()?;
        if w.scan()? != local {
            return Err(CHANGED.into());
        }
        w.checkpoint(local, base)?;
    } else {
        let mut after = local.clone();
        after.insert(name.to_owned(), hash);
        tokio::task::spawn_blocking(move || w.apply(&local, &changes, &after, base))
            .await
            .map_err(|_| BAD)??;
    }
    if let Some(list) = REPORT
        .lock()
        .unwrap()
        .get_mut(id)
        .and_then(|r| r["conflicts"].as_array_mut())
    {
        if rev.is_empty() {
            list.retain(|n| n != name);
        }
    }
    Ok(json!({"ok":true}))
}
