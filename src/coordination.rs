//! Somente o identificador da tarefa e o do disparo (hashes) vão ao Hub.
//! Chamado pelo agendador em spawn_blocking, antes de gravar o pedido.
use crate::{app::App, cloud};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::time::Duration;

pub enum Decision {
    Local,
    Pending,
    Duplicate,
    Uncertain,
    Granted(Lease),
}

pub struct Lease {
    url: String,
    credential: String,
    cloud: bool,
    body: Value,
}

fn digest(value: &str) -> String {
    format!("{:x}", Sha256::digest(value.as_bytes()))
}

fn identity(s: &Value, event: &str) -> Value {
    let task = if let Some(bot) = s["botId"].as_str() {
        format!("bot:{bot}")
    } else {
        format!("schedule:{}", s["id"].as_str().unwrap_or_default())
    };
    json!({"task":digest(&task),"event":digest(&format!("{}:{event}",s["id"]))})
}

impl Lease {
    async fn send(&self, op: &str) -> Option<Value> {
        let mut body = self.body.clone();
        body["op"] = json!(op);
        let req = cloud::web().post(&self.url).timeout(Duration::from_secs(5));
        let req = if self.cloud {
            req.header("x-hub-secret", &self.credential)
        } else {
            req.bearer_auth(&self.credential)
        };
        let response = req
            .header("content-type", "application/json")
            .body(body.to_string())
            .send()
            .await
            .ok()?
            .error_for_status()
            .ok()?;
        serde_json::from_slice(&response.bytes().await.ok()?).ok()
    }

    async fn acquire(mut self) -> Decision {
        let Some(reply) = self.send("reserve").await else {
            return Decision::Pending;
        };
        match reply["state"].as_str() {
            Some("uncertain") => return Decision::Uncertain,
            Some("duplicate") => return Decision::Duplicate,
            Some("reserved") if reply["attempt"].as_str().is_some_and(|x| x.len() == 64) => {
                self.body["attempt"] = reply["attempt"].clone()
            }
            _ => return Decision::Pending,
        }
        // A segunda chamada é idempotente mesmo se a primeira resposta se perder.
        for _ in 0..2 {
            if let Some(reply) = self.send("start").await {
                if reply["state"] == "ok" {
                    return Decision::Granted(self);
                }
                break;
            }
        }
        let _ = self.send("abort").await;
        Decision::Pending
    }

    pub fn follow(self, conv: String) {
        tokio::spawn(async move {
            if !conv.is_empty() {
                let _ = self.send("renew").await;
            }
            let mut ticks = 0;
            while crate::jobs::active(&conv) {
                tokio::time::sleep(Duration::from_secs(5)).await;
                ticks += 1;
                if ticks >= 6 {
                    if let Some(reply) = self.send("renew").await {
                        if reply["state"] != "ok" {
                            return;
                        }
                        ticks = 0;
                    }
                }
            }
            let _ = self.send("release").await;
        });
    }

    pub fn abort(self) {
        tokio::runtime::Handle::current().block_on(self.send("abort"));
    }
}

pub fn acquire(app: &App, s: &Value, event: &str) -> Decision {
    let cloud = crate::app::cloud();
    let (url, credential) = if cloud {
        let (Ok(url), Some(secret)) = (std::env::var("STUDIO_HUB_URL"), crate::app::hub_secret())
        else {
            return Decision::Pending;
        };
        (url, secret.to_string())
    } else {
        let c = app.cfg().cloud;
        if c.token.is_empty() {
            return Decision::Local;
        }
        if !c.enabled {
            return Decision::Pending;
        }
        (cloud::base(&c.url), c.token)
    };
    let lease = Lease {
        url: format!("{url}/hub/sync/claim"),
        credential,
        cloud,
        body: identity(s, event),
    };
    tokio::runtime::Handle::current().block_on(lease.acquire())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn coordination_identity() {
        let a = json!({"id":"bot-x","botId":"x","prompt":"private"});
        let b = json!({"id":"bot-x","botId":"x","convId":"pc"});
        assert_eq!(identity(&a, "8"), identity(&b, "8"));
        assert_ne!(identity(&a, "8"), identity(&a, "9"));
        assert!(!identity(&a, "8").to_string().contains("private"));
        let wake = json!({"id":"wake-1","botId":"x"});
        assert_eq!(identity(&a, "8")["task"], identity(&wake, "8")["task"]);
        assert_ne!(identity(&a, "8")["event"], identity(&wake, "8")["event"]);
    }
}

#[cfg(test)]
mod http_tests {
    use super::*;
    use axum::{http::HeaderMap, routing::post, Json, Router};

    async fn handle(h: HeaderMap, Json(v): Json<Value>) -> Json<Value> {
        let pc = h.get("authorization").is_some_and(|v| v == "Bearer pc");
        let cloud = h.get("x-hub-secret").is_some_and(|v| v == "cloud");
        assert_ne!(pc, cloud);
        assert!(v.get("prompt").is_none());
        let state = match v["op"].as_str().unwrap() {
            "reserve" if v["event"] == "seen" => "duplicate",
            "reserve" if v["event"] == "busy" => "busy",
            "reserve" => return Json(json!({"state":"reserved","attempt":"a".repeat(64)})),
            "start" if v["event"] == "paused" => "paused",
            "start" | "abort" if v["attempt"] == "a".repeat(64) => "ok",
            _ => "invalid",
        };
        Json(json!({"state":state}))
    }

    #[tokio::test]
    async fn coordination_http_and_disconnect() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/hub/sync/claim", listener.local_addr().unwrap());
        let router = Router::new().route("/hub/sync/claim", post(handle));
        let task = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
        let lease = |cloud: bool, event: &str| Lease {
            url: url.clone(),
            cloud,
            credential: if cloud { "cloud" } else { "pc" }.into(),
            body: json!({"event":event}),
        };
        for cloud in [true, false] {
            assert!(matches!(
                lease(cloud, "ok").acquire().await,
                Decision::Granted(_)
            ));
            assert!(matches!(
                lease(cloud, "paused").acquire().await,
                Decision::Pending
            ));
            assert!(matches!(
                lease(cloud, "busy").acquire().await,
                Decision::Pending
            ));
            assert!(matches!(
                lease(cloud, "seen").acquire().await,
                Decision::Duplicate
            ));
        }
        task.abort();
        let _ = task.await;
        assert!(matches!(
            lease(false, "ok").acquire().await,
            Decision::Pending
        ));
    }
}
