//! Sincronização por arquivo com base comum. Conflitos não são decididos pelo relógio.
pub mod review;
use crate::{
    app::{self, App},
    workspace_git::{self as git, Index, Workspace},
};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    sync::{LazyLock, Mutex},
};

type Result<T> = std::result::Result<T, String>;
const BAD: &str = "workspace_invalid";
pub const MAX_BODY: usize = 28 * 1024 * 1024;
static LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
static REPORT: LazyLock<Mutex<BTreeMap<String, Value>>> = LazyLock::new(Default::default);
pub fn status() -> Value {
    json!(*REPORT.lock().unwrap())
}
pub fn clear() {
    REPORT.lock().unwrap().clear()
}

fn cloud_dir(root: &Path, id: &str) -> PathBuf {
    root.join("workspace").join("studio-sync").join(id)
}
pub fn cloud_paths(root: &Path) -> BTreeMap<String, PathBuf> {
    let mut out = BTreeMap::new();
    if app::cloud() {
        if let Ok(entries) = std::fs::read_dir(cloud_dir(root, "")) {
            for e in entries.flatten() {
                let id = e.file_name().to_string_lossy().to_string();
                if git::valid_id(&id) && e.file_type().is_ok_and(|t| t.is_dir()) {
                    out.insert(id, e.path());
                }
            }
        }
    }
    out
}

pub async fn configure(app: &App, id: &str, path: Option<&Path>) -> Result<()> {
    let _lock = LOCK.lock().await;
    if app::cloud() || !git::valid_id(id) {
        return Err(BAD.into());
    }
    let mut selected = None;
    if let Some(path) = path {
        if !path.is_absolute() || path.parent().is_none() {
            return Err(BAD.into());
        }
        let path = app::normalize(path);
        let internal = app.root.join("cadernos").join(id);
        if id.starts_with("conv-") && path == internal {
            git::directory(&path)?;
        }
        let dir = path.canonicalize().map_err(|_| BAD)?;
        let data = app.root.canonicalize().map_err(|_| BAD)?;
        if !dir.is_dir()
            || path
                .components()
                .any(|c| c.as_os_str().to_string_lossy().eq_ignore_ascii_case(".git"))
            || data.starts_with(&dir)
            || (dir.starts_with(&data) && !dir.starts_with(data.join("cadernos")))
        {
            return Err(BAD.into());
        }
        git::directory(&path)?;
        selected = Some(path);
    }
    {
        let mut cfg = app.config.write().unwrap();
        let c = &mut cfg.cloud;
        if c.token.is_empty() {
            return Err(BAD.into());
        }
        if let Some(path) = selected {
            if c.folders.len() >= 16 && !c.folders.contains_key(id) {
                return Err("workspace_limit".into());
            }
            if c.folders
                .iter()
                .any(|(other, p)| other != id && (p.starts_with(&path) || path.starts_with(p)))
            {
                return Err(BAD.into());
            }
            c.folders.insert(id.to_string(), path);
        } else {
            c.folders.remove(id);
        }
    }
    app.save_config();
    REPORT.lock().unwrap().remove(id);
    Ok(())
}

fn index(v: &Value) -> Result<Index> {
    serde_json::from_value(v.clone()).map_err(|_| BAD.into())
}

fn handle(root: &Path, v: Value) -> Result<Value> {
    let id = v["id"].as_str().filter(|id| git::valid_id(id)).ok_or(BAD)?;
    let dir = cloud_dir(root, id);
    git::directory(&dir)?;
    let mut w = Workspace::open(
        dir,
        root.join("workspace-history").join(format!("{id}.git")),
    )?;
    let files = w.scan()?;
    w.checkpoint(files.clone(), Index::new())?;
    match v["op"].as_str() {
        Some("index") => Ok(json!({"files":files})),
        Some("exchange") => {
            if files != index(&v["expected"])? {
                return Err("workspace_changed".into());
            }
            let paths: Vec<String> = serde_json::from_value(v["pull"].clone()).map_err(|_| BAD)?;
            let data = w.pack(&paths, &files)?;
            let changes = index(&v["push"])?;
            let mut after = files.clone();
            after.extend(index(&v["hashes"])?);
            if !changes.is_empty() {
                w.apply(&files, &changes, &after, Index::new())?;
            }
            Ok(json!({"data":data}))
        }
        _ => Err(BAD.into()),
    }
}

pub async fn exchange(app: &App, v: Value) -> Result<Value> {
    if !app::cloud() {
        return Err(BAD.into());
    }
    let root = app.root.clone();
    let lock = LOCK.lock().await;
    tokio::task::spawn_blocking(move || {
        let _guard = lock;
        handle(&root, v)
    })
    .await
    .map_err(|_| BAD)?
}

async fn post(url: &str, token: &str, v: Value) -> Result<Value> {
    let mut response = crate::cloud::web()
        .post(format!("{}/hub/sync/workspace", url.trim_end_matches('/')))
        .bearer_auth(token)
        .header("Content-Type", "application/json")
        .body(v.to_string())
        .send()
        .await
        .map_err(|_| "workspace_offline")?;
    let mut data = vec![];
    while let Some(chunk) = response.chunk().await.map_err(|_| "workspace_offline")? {
        if data.len() + chunk.len() > MAX_BODY {
            return Err("workspace_limit".into());
        }
        data.extend_from_slice(&chunk);
    }
    let result: Value = serde_json::from_slice(&data).map_err(|_| "workspace_offline")?;
    if !response.status().is_success() {
        return Err(match result["error"].as_str() {
            Some("workspace_changed") => "workspace_changed",
            Some("workspace_limit") => "workspace_limit",
            _ => "workspace_offline",
        }
        .into());
    }
    Ok(result)
}

fn current(app: &App, id: &str, path: &Path, token: &str) -> Result<()> {
    let cfg = app.config.read().unwrap();
    if cfg.cloud.token != token || cfg.cloud.folders.get(id).map(PathBuf::as_path) != Some(path) {
        return Err(BAD.into());
    }
    Ok(())
}

async fn sync_one(
    root: &Path,
    id: &str,
    path: &Path,
    url: &str,
    token: &str,
    passive: bool,
    check: impl Fn() -> Result<()>,
) -> Result<Value> {
    check()?;
    let key = format!(
        "{:x}",
        Sha256::digest(format!("{token}\0{id}\0{}", path.display()))
    );
    let repo = root.join("workspace-history").join(format!("{key}.git"));
    let dir = path.to_owned();
    let (w, files) = tokio::task::spawn_blocking(move || -> Result<_> {
        if !dir.is_dir() {
            return Err(BAD.into());
        }
        git::directory(&dir)?;
        let mut w = Workspace::open(dir, repo)?;
        let files = w.scan()?;
        w.checkpoint(files.clone(), w.base().clone())?;
        Ok((w, files))
    })
    .await
    .map_err(|_| BAD)??;
    let idle = passive && &files == w.base();
    let reply = post(url, token, json!({"id":id,"op":"index","passive":idle})).await?;
    if idle && reply["sleeping"] == true {
        return Ok(json!({"sleeping":true}));
    }
    let remote = index(&reply["files"])?;
    let p = git::plan(w.base(), &files, &remote)?;
    let summary = json!({"pulled":p.pull.len(),"pushed":p.push.len(),"conflicts":p.conflicts,"files":files.len()+p.pull.len()});
    if p.pull.is_empty() && p.push.is_empty() && w.base() == &p.base {
        return Ok(summary);
    }
    let mut after = files.clone();
    for k in &p.pull {
        after.insert(k.clone(), remote[k].clone());
    }
    let hashes: Index = p
        .push
        .iter()
        .map(|k| (k.clone(), files[k].clone()))
        .collect();
    let base = p.base;
    let pull = p.pull;
    let (mut w, files, data) = tokio::task::spawn_blocking(move || -> Result<_> {
        let data = w.pack(&p.push, &files)?;
        Ok((w, files, data))
    })
    .await
    .map_err(|_| BAD)??;
    check()?;
    let result = post(
        url,
        token,
        json!({"id":id,"op":"exchange","expected":remote,"pull":pull,"push":data,"hashes":hashes}),
    )
    .await?;
    let received = index(&result["data"])?;
    if received.len() != pull.len() || pull.iter().any(|k| !received.contains_key(k)) {
        return Err(BAD.into());
    }
    check()?;
    tokio::task::spawn_blocking(move || w.apply(&files, &received, &after, base))
        .await
        .map_err(|_| BAD)??;
    Ok(summary)
}

pub async fn sync(app: &App, url: &str, token: &str, passive: bool) {
    let _lock = LOCK.lock().await;
    let c = app.cfg().cloud;
    if c.token != token || token.is_empty() || app::cloud() {
        return;
    }
    let total = c.folders.len();
    for (i, (id, path)) in c.folders.into_iter().enumerate() {
        crate::cloud::progress("folders", i, total);
        if !git::valid_id(&id) {
            continue;
        }
        let r = sync_one(&app.root, &id, &path, url, token, passive, || {
            current(app, &id, &path, token)
        })
        .await
        .unwrap_or_else(|e| json!({"error":e}));
        if current(app, &id, &path, token).is_ok() {
            let mut reports = REPORT.lock().unwrap();
            if r["sleeping"] != true || !reports.contains_key(&id) {
                reports.insert(id, r);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::{engine::general_purpose::STANDARD as B64, Engine};

    #[test]
    fn exchange_requires_current_revision_and_isolates_accounts() {
        let root = std::env::temp_dir().join(format!(
            "sync-exchange-{}-{}",
            std::process::id(),
            std::time::UNIX_EPOCH.elapsed().unwrap().as_nanos()
        ));
        let a = root.join("alpha");
        let b = root.join("beta");
        let id = "project-abc";
        let probe = json!({"id":id,"op":"index"});
        assert!(handle(&a, json!({"id":"../abc","op":"index"})).is_err());
        assert_eq!(handle(&a, probe.clone()).unwrap()["files"], json!({}));
        let upload = json!({"op":"exchange","id":id,"pull":[],"expected":{},"push":{"src/view.js":B64.encode("hello")},
            "hashes":{"src/view.js":format!("{:x}",Sha256::digest(b"hello"))}});
        handle(&a, upload.clone()).unwrap();
        assert_eq!(handle(&b, probe.clone()).unwrap()["files"], json!({}));
        let expected = handle(&a, probe.clone()).unwrap()["files"].clone();
        assert_eq!(handle(&a, upload).unwrap_err(), "workspace_changed");
        let request = json!({"op":"exchange","id":id,"pull":["src/view.js"],"expected":expected,"push":{},"hashes":{}});
        let reply = handle(&a, request.clone()).unwrap();
        assert_eq!(reply["data"]["src/view.js"], B64.encode("hello"));
        let path = cloud_dir(&a, id).join("src/view.js");
        std::fs::write(&path, "changed").unwrap();
        assert_eq!(handle(&a, request).unwrap_err(), "workspace_changed");
        assert_eq!(std::fs::read(&path).unwrap(), b"changed");
        std::fs::remove_dir_all(root).unwrap();
    }
}

#[cfg(test)]
mod http_tests {
    use super::*;
    use axum::{extract::State, http::HeaderMap, routing::post, Json, Router};
    use std::fs;
    async fn endpoint(
        State(root): State<PathBuf>,
        headers: HeaderMap,
        Json(v): Json<Value>,
    ) -> Json<Value> {
        assert_eq!(headers["authorization"], "Bearer test-device");
        if v["passive"] == true {
            return Json(json!({"sleeping":true}));
        }
        Json(
            tokio::task::spawn_blocking(move || handle(&root, v))
                .await
                .unwrap()
                .unwrap(),
        )
    }
    #[tokio::test]
    async fn sync_via_http_and_reconnect() {
        let root = std::env::temp_dir().join(format!(
            "sync-http-{}-{}",
            std::process::id(),
            std::time::UNIX_EPOCH.elapsed().unwrap().as_nanos()
        ));
        let pc = root.join("local");
        let server = root.join("server");
        let id = "conv-123";
        let cloud = cloud_dir(&server, id);
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let router = Router::new()
            .route("/hub/sync/workspace", post(endpoint))
            .with_state(server);
        let task = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
        fs::create_dir_all(&pc).unwrap();
        fs::write(pc.join("task.md"), "original").unwrap();
        let sync = |passive| sync_one(&root, id, &pc, &url, "test-device", passive, || Ok(()));
        assert_eq!(sync(false).await.unwrap()["pushed"], 1);
        assert_eq!(fs::read(cloud.join("task.md")).unwrap(), b"original");
        assert_eq!(sync(true).await.unwrap()["sleeping"], true);
        fs::write(cloud.join("task.md"), "cloud").unwrap();
        fs::write(pc.join("offline.txt"), "pc").unwrap();
        let r = sync(true).await.unwrap();
        assert_eq!(
            (r["pulled"].as_u64(), r["pushed"].as_u64()),
            (Some(1), Some(1))
        );
        assert_eq!(fs::read(pc.join("task.md")).unwrap(), b"cloud");
        assert_eq!(fs::read(cloud.join("offline.txt")).unwrap(), b"pc");
        fs::write(pc.join("task.md"), "left").unwrap();
        fs::write(cloud.join("task.md"), "right").unwrap();
        assert_eq!(sync(false).await.unwrap()["conflicts"], json!(["task.md"]));
        assert_eq!(fs::read(pc.join("task.md")).unwrap(), b"left");
        assert_eq!(fs::read(cloud.join("task.md")).unwrap(), b"right");
        let mut config = app::CloudCfg {
            enabled: true,
            url: url.clone(),
            token: "test-device".into(),
            ..Default::default()
        };
        config.folders.insert(id.to_string(), pc.clone());
        let mut q = json!({"id":id,"op":"preview","name":"task.md"});
        let preview = review::inspect_folder(&root, &config, &q, || Ok(()))
            .await
            .unwrap();
        assert_eq!(preview["pc"]["text"], "left");
        assert_eq!(preview["other"]["text"], "right");
        q["op"] = json!("apply");
        q["side"] = json!("pc");
        q["stamp"] = preview["stamp"].clone();
        fs::write(cloud.join("task.md"), "changed").unwrap();
        assert_eq!(
            review::inspect_folder(&root, &config, &q, || Ok(()))
                .await
                .unwrap_err(),
            "workspace_changed"
        );
        assert_eq!(fs::read(cloud.join("task.md")).unwrap(), b"changed");
        for (side, expected) in [("pc", "left"), ("other", "right2")] {
            q["op"] = json!("preview");
            let shown = review::inspect_folder(&root, &config, &q, || Ok(()))
                .await
                .unwrap();
            q["stamp"] = shown["stamp"].clone();
            q["side"] = json!(side);
            q["op"] = json!("apply");
            review::inspect_folder(&root, &config, &q, || Ok(()))
                .await
                .unwrap();
            assert_eq!(fs::read_to_string(pc.join("task.md")).unwrap(), expected);
            assert_eq!(fs::read_to_string(cloud.join("task.md")).unwrap(), expected);
            assert_eq!(sync(false).await.unwrap()["conflicts"], json!([]));
            if side == "pc" {
                fs::write(pc.join("task.md"), "left2").unwrap();
                fs::write(cloud.join("task.md"), "right2").unwrap();
            }
        }
        task.abort();
        fs::remove_dir_all(root).unwrap();
    }
}

fn transfer_index(files: &Index) -> Result<Value> {
    let hash = format!(
        "{:x}",
        Sha256::digest(serde_json::to_vec(files).map_err(|_| BAD)?)
    );
    Ok(json!({"count":files.len(),"hash":hash}))
}

#[test]
fn transfer_index_tracks_names_and_bytes() {
    let files = Index::from([("example.txt".into(), "original".into())]);
    let before = transfer_index(&files).unwrap();
    for changed in [
        Index::new(),
        Index::from([("renamed.txt".into(), "original".into())]),
        Index::from([("example.txt".into(), "different".into())]),
    ] {
        assert_ne!(before, transfer_index(&changed).unwrap());
    }
    assert!(!before.to_string().contains("example.txt"));
}

/// Identidade do conteúdo efetivamente portátil. Nunca aceitar uma pasta arbitrária da interface.
pub async fn transfer_revision(app: &App, id: &str, path: &Path) -> Result<Value> {
    if !git::valid_id(id) {
        return Err(BAD.into());
    }
    let _guard = LOCK.lock().await;
    let (dir, key) = if app::cloud() {
        (
            cloud_paths(&app.root).remove(id).ok_or(BAD)?,
            id.to_string(),
        )
    } else {
        let c = app.cfg().cloud;
        let dir = c.folders.get(id).ok_or(BAD)?.clone();
        let key = format!(
            "{:x}",
            Sha256::digest(format!("{}\0{id}\0{}", c.token, dir.display()))
        );
        (dir, key)
    };
    if dir != app::normalize(path) {
        return Err(BAD.into());
    }
    let repo = app
        .root
        .join("workspace-history")
        .join(format!("{key}.git"));
    tokio::task::spawn_blocking(move || {
        let files = Workspace::open(dir, repo)?.scan()?;
        transfer_index(&files)
    })
    .await
    .map_err(|_| BAD)?
}
