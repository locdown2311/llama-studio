//! Sincronização da conta com o PC: o que a interface guarda (conversas, projetos, personalidades...) fica em
//! `users/<id>/ui/<chave>.json` ({"t": ms, "v": ...}), o mesmo formato do studio. A cópia mais nova vence; o
//! que foi apagado vira uma lápide em `ui/.tombs.json` para não voltar do outro lado.

use crate::{err, H};
use axum::extract::{Query, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

fn device_user(h: &crate::Hub, headers: &HeaderMap) -> Option<i64> {
    let tok = headers.get("authorization")?.to_str().ok()?.strip_prefix("Bearer ")?.trim().to_string();
    crate::db::user_by_device(&h.db.lock().unwrap(), &tok).map(|(u, _, _)| u.id)
}

pub(crate) fn ui_dir(h: &crate::Hub, uid: i64) -> PathBuf {
    crate::boxes::dir(h, uid).join("ui")
}

pub fn valid_key(k: &str) -> bool {
    !k.is_empty() && k.len() <= 64 && k.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

fn read(p: &Path) -> Option<Value> {
    std::fs::read_to_string(p).ok().and_then(|t| serde_json::from_str(&t).ok())
}

fn write_owned(p: &Path, s: &str) -> bool {
    let tmp = p.with_extension("json.tmp");
    let ok = std::fs::write(&tmp, s).is_ok() && std::fs::rename(&tmp, p).is_ok();
    #[cfg(unix)]
    {
        let _ = std::os::unix::fs::chown(p, Some(crate::boxes::UID), Some(crate::boxes::UID));
    }
    ok
}

fn tombs(d: &Path) -> Map<String, Value> {
    read(&d.join(".tombs.json")).and_then(|v| v.as_object().cloned()).unwrap_or_default()
}

pub async fn index(State(h): State<H>, headers: HeaderMap) -> Response {
    let Some(uid) = device_user(&h, &headers) else { return err(StatusCode::UNAUTHORIZED, "token") };
    let d = ui_dir(&h, uid);
    let mut items = Map::new();
    if let Ok(rd) = std::fs::read_dir(&d) {
        for e in rd.flatten() {
            let n = e.file_name().to_string_lossy().to_string();
            let Some(k) = n.strip_suffix(".json") else { continue };
            if !valid_key(k) || !crate::sync_policy::shared(k) {
                continue;
            }
            if let Some(t) = read(&e.path()).and_then(|v| v["t"].as_u64()) {
                items.insert(k.to_string(), json!(t));
            }
        }
    }
    let mut deleted = tombs(&d);
    deleted.retain(|k,_| crate::sync_policy::shared(k));
    let active = active_devices(&h.db.lock().unwrap(),uid,crate::now()).ok();
    Json(json!({ "items": items, "tombs": deleted, "chatDelta": 1, "activeDevices": active })).into_response()
}

fn active_devices(db:&rusqlite::Connection,uid:i64,now:i64)->rusqlite::Result<Vec<Value>> {
    let mut stmt=db.prepare("SELECT l.owner, d.name, COUNT(*), MAX(l.expires)
        FROM task_leases l LEFT JOIN devices d ON d.id=l.owner AND d.uid=l.uid
        WHERE l.uid=?1 AND l.expires>?2 GROUP BY l.owner,d.name")?;
    let rows=stmt.query_map(rusqlite::params![uid,now],|r|Ok(json!({
        "cloud":r.get::<_,i64>(0)?==0,"name":r.get::<_,Option<String>>(1)?,
        "count":r.get::<_,i64>(2)?,"ttl":r.get::<_,i64>(3)?-now
    })))?;
    rows.collect()
}

pub async fn get_item(State(h): State<H>, headers: HeaderMap, Query(q): Query<HashMap<String, String>>) -> Response {
    let Some(uid) = device_user(&h, &headers) else { return err(StatusCode::UNAUTHORIZED, "token") };
    let k = q.get("k").cloned().unwrap_or_default();
    if !valid_key(&k) || !crate::sync_policy::shared(&k) {
        return err(StatusCode::BAD_REQUEST, "chave");
    }
    match read(&ui_dir(&h, uid).join(format!("{k}.json"))) {
        Some(mut v) => {
            if k.starts_with("c-") { crate::sync_policy::localize(&mut v["v"], &Value::Null); }
            Json(v).into_response()
        },
        None => err(StatusCode::NOT_FOUND, "sem"),
    }
}

pub async fn put_item(State(h): State<H>, headers: HeaderMap, Json(v): Json<Value>) -> Response {
    let Some(uid) = device_user(&h, &headers) else { return err(StatusCode::UNAUTHORIZED, "token") };
    let k = v["k"].as_str().unwrap_or("").to_string();
    let t = v["t"].as_u64().unwrap_or(0);
    if !valid_key(&k) || !crate::sync_policy::shared(&k) || t == 0 {
        return err(StatusCode::BAD_REQUEST, "chave");
    }
    let d = ui_dir(&h, uid);
    crate::boxes::mkdir_owned(&crate::boxes::dir(&h, uid));
    crate::boxes::mkdir_owned(&d);
    let Ok(_guard)=crate::chat_delta::lock(&d) else {return err(StatusCode::INTERNAL_SERVER_ERROR,"lock")};
    let path = d.join(format!("{k}.json"));
    let cur = read(&path).and_then(|o| o["t"].as_u64()).unwrap_or(0);
    let mut tb = tombs(&d);
    let tomb = tb.get(&k).and_then(Value::as_u64).unwrap_or(0);
    let applied = if v["del"].as_bool() == Some(true) {
        if t >= cur && t > tomb {
            let _ = std::fs::remove_file(&path);
            tb.insert(k, json!(t));
            write_owned(&d.join(".tombs.json"), &Value::Object(tb).to_string())
        } else {
            false
        }
    } else if t > cur && t > tomb {
        let mut data = v["v"].clone();
        if k.starts_with("c-") { crate::sync_policy::localize(&mut data, &read(&path).unwrap_or_default()["v"]); }
        let ok = write_owned(&path, &json!({ "t": t, "v": data }).to_string());
        if tomb > 0 {
            tb.remove(&k);
            write_owned(&d.join(".tombs.json"), &Value::Object(tb).to_string());
        }
        ok
    } else {
        false
    };
    Json(json!({ "ok": applied })).into_response()
}

/// O PC manda as APIs dele (com as chaves) para o studio da nuvem desta conta. As de mesmo id são trocadas,
/// as outras da nuvem ficam. O studio da nuvem guarda a configuração na memória: se estiver ligado, desliga
/// (volta no próximo acesso já com elas).
pub async fn push_apis(State(h): State<H>, headers: HeaderMap, Json(v): Json<Value>) -> Response {
    let Some(uid) = device_user(&h, &headers) else { return err(StatusCode::UNAUTHORIZED, "token") };
    let Some(list) = v["apiProviders"].as_array().cloned() else { return err(StatusCode::BAD_REQUEST, "apiProviders") };
    if list.len() > 100 {
        return err(StatusCode::BAD_REQUEST, "muitas");
    }
    let restarted = h.boxes.running(uid);
    if restarted {
        h.boxes.stop(&h, uid).await;
    }
    let d = crate::boxes::dir(&h, uid);
    crate::boxes::mkdir_owned(&d);
    let path = d.join("config.json");
    let mut cfg = read(&path).filter(Value::is_object).unwrap_or_else(|| json!({}));
    let mut cur: Vec<Value> = cfg["apiProviders"].as_array().cloned().unwrap_or_default();
    let mut n = 0;
    for p in list {
        let Some(id) = p["id"].as_str().map(str::to_string) else { continue };
        if !p.is_object() || id.is_empty() || id.len() > 64 {
            continue;
        }
        match cur.iter_mut().find(|x| x["id"].as_str() == Some(id.as_str())) {
            Some(x) => *x = p,
            None => cur.push(p),
        }
        n += 1;
    }
    cfg["apiProviders"] = Value::Array(cur);
    if !write_owned(&path, &serde_json::to_string_pretty(&cfg).unwrap_or_default()) {
        return err(StatusCode::INTERNAL_SERVER_ERROR, "gravar");
    }
    Json(json!({ "count": n, "restarted": restarted })).into_response()
}

/// O Hub não abre caminhos da pasta do usuário. O contêiner autenticado
/// resolve o identificador portátil na sua própria raiz /data.
pub async fn workspace(State(h): State<H>, headers: HeaderMap, payload: axum::body::Bytes) -> Response {
    let user = headers.get("authorization").and_then(|s| s.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .and_then(|tok| crate::db::user_by_device(&h.db.lock().unwrap(), tok.trim()));
    let Some((user, _, _)) = user else { return err(StatusCode::UNAUTHORIZED, "token") };
    // Consulta sem mudanças não deve acordar um contêiner ou renovar sua atividade.
    let passive = payload.len() < 512 && serde_json::from_slice::<Value>(&payload)
        .is_ok_and(|v| v["op"] == "index" && v["passive"] == true);
    let addr = if passive {
        if !h.boxes.running(user.id) { return Json(json!({"sleeping":true})).into_response(); }
        h.cfg.box_addr.replace("{id}", &user.id.to_string())
    } else { match h.boxes.ensure(&h, &user, false).await {
        Ok(a) => a,
        Err(e) => return err(StatusCode::SERVICE_UNAVAILABLE, &e),
    }};
    // Não repassar o token do dispositivo nem aceitar URL ou cabeçalhos de destino do cliente.
    let req = axum::http::Request::post("/api/cloud/workspace/exchange")
        .header("x-studio", "1")
        .header("content-type", "application/json")
        .body(axum::body::Body::from(payload)).unwrap();
    crate::boxes::forward_activity(&h, &addr, &user, req, !passive).await
}

#[derive(serde::Deserialize)]
pub struct MessageBatch {
    key:String,
    time:u64,
    remote:u64,
    base:crate::chat_delta::Index,
    delta:crate::chat_delta::Delta,
}

pub async fn messages(State(h):State<H>,headers:HeaderMap,Json(batch):Json<MessageBatch>)->Response{
    let Some(uid)=device_user(&h,&headers) else{return err(StatusCode::UNAUTHORIZED,"token")};
    let d=ui_dir(&h,uid);
    tokio::task::spawn_blocking(move||{
        crate::boxes::mkdir_owned(&crate::boxes::dir(&h,uid));
        crate::boxes::mkdir_owned(&d);
        match apply_messages(&d,batch){
            Ok(value)=>Json(value).into_response(),
            Err(code)=>err(StatusCode::CONFLICT,code),
        }
    }).await.unwrap_or_else(|_|err(StatusCode::INTERNAL_SERVER_ERROR,"sync"))
}

fn apply_messages(d:&Path,batch:MessageBatch)->Result<Value,&'static str>{
    use crate::chat_delta::{encode,merge,Index};
    let MessageBatch{key,time,remote,base,delta}=batch;
    let id=key.strip_prefix("c-").filter(|id|!id.is_empty() && valid_key(&key)).ok_or("key")?;
    if delta.header["id"].as_str()!=Some(id){return Err("conversation")}
    let _lock=crate::chat_delta::lock(d).map_err(|_|"lock")?;
    let path=d.join(format!("{key}.json"));
    let stored=read(&path);
    if tombs(d).contains_key(&key) || stored.as_ref().and_then(|v|v["t"].as_u64()).unwrap_or(0)!=remote ||
        (stored.is_none() && path.exists()) {return Err("stale")}
    let empty=json!({"id":id,"messages":[]});
    let original=stored.as_ref().map(|v|&v["v"]).unwrap_or(&empty);
    let cloud=encode(original,&Index::new())?;
    if cloud.header["id"].as_str()!=Some(id) {return Err("conversation")}
    let mut merged=merge(&base,&delta,&cloud,time>remote)?;
    crate::sync_policy::localize(&mut merged,original);
    let reply=encode(&merged,&delta.revisions)?;
    let t=if &merged==original && (remote>time || (remote==time && delta.revisions==cloud.revisions && delta.order==cloud.order && delta.header==cloud.header)){remote}else{
        let next=time.max(remote).checked_add(1).ok_or("time")?;
        if !write_owned(&path,&json!({"t":next,"v":merged}).to_string()){return Err("write")}
        next
    };
    Ok(json!({"t":t,"delta":reply,"changed":t!=remote}))
}

#[cfg(test)]
mod chat_tests {
    use super::*;
    use crate::chat_delta::{apply,encode,Delta,Index};
    #[test]
    fn chat_devices_are_scoped_and_expire(){
        let db=crate::db::open(std::path::Path::new(":memory:")).unwrap();
        db.execute_batch("INSERT INTO task_leases VALUES(1,'a','evt',0,'a',101),(1,'b','evt',0,'b',100),(2,'c','evt',1,'c',150)").unwrap();
        let active=super::active_devices(&db,1,100).unwrap();
        assert_eq!(active.len(),1);
        assert_eq!(active[0]["cloud"],true);
        assert_eq!(active[0]["count"],1);
        assert!(super::active_devices(&db,1,101).unwrap().is_empty());
    }

    #[test]
    fn chat_round_trip_and_stale_request(){
        let d=std::env::temp_dir().join(format!("studio-delta-{}-{}",std::process::id(),std::time::UNIX_EPOCH.elapsed().unwrap().as_nanos()));
        let key="c-original";
        let old=json!({"id":"original","messages":[{"role":"user","content":"pedido"}]});
        let batch=|v:&Value,base:&Index,remote:u64|MessageBatch{key:key.into(),time:10,remote,base:base.clone(),delta:encode(v,base).unwrap()};
        let initial=apply_messages(&d,batch(&old,&Index::new(),0)).unwrap();
        let reply:Delta=serde_json::from_value(initial["delta"].clone()).unwrap();
        let mut pc=apply(&encode(&old,&Index::new()).unwrap(),&reply).unwrap();
        let mut cloud=pc.clone();
        pc["messages"].as_array_mut().unwrap().push(json!({"role":"assistant","content":"A","syncId":"pc"}));
        cloud["messages"].as_array_mut().unwrap().push(json!({"role":"assistant","content":"B","syncId":"cloud"}));
        let path=d.join("c-original.json");
        assert!(write_owned(&path,&json!({"t":20,"v":cloud}).to_string()));
        assert_eq!(apply_messages(&d,batch(&pc,&reply.revisions,11)).unwrap_err(),"stale");
        let delta=batch(&pc,&reply.revisions,20);
        assert_eq!(delta.delta.changes.len(),1);
        let r=apply_messages(&d,delta).unwrap();
        let out:Delta=serde_json::from_value(r["delta"].clone()).unwrap();
        let next=apply(&encode(&pc,&Index::new()).unwrap(),&out).unwrap();
        assert_eq!(next,read(&path).unwrap()["v"]);
        assert_eq!(next["messages"].as_array().unwrap().len(),3);
        assert_eq!(out.changes.len(),1);
        let branch=json!({"id":"branch","forkOf":{"id":"original"},"messages":next["messages"]});
        let fork=MessageBatch{key:"c-branch".into(),time:30,remote:0,base:Index::new(),delta:encode(&branch,&Index::new()).unwrap()};
        apply_messages(&d,fork).unwrap();
        assert_eq!(read(&path).unwrap()["v"],next);
        assert_eq!(read(&d.join("c-branch.json")).unwrap()["v"],branch);
        std::fs::remove_dir_all(d).unwrap();
    }
}
