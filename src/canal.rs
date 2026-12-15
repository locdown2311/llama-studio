//! Canal único entre a interface e o servidor (WebSocket em /canal).
//!
//! O navegador abre no máximo 6 conexões HTTP/1.1 ao mesmo tempo com o mesmo endereço, e cada resposta de modelo
//! em andamento segura uma até acabar. Com vários trabalhadores, exploradores e conversas, o resto da interface
//! (salvar, ferramentas, o Parar) ficava na fila do navegador e tudo parecia travado.
//!
//! Aqui as respostas de modelo vão todas por uma conexão só. A página manda `{id, path, body}`; o servidor faz o
//! mesmo pedido a si mesmo (127.0.0.1, sem limite de conexões) e devolve os pedaços marcados com o `id`. Os
//! pedaços de cada resposta são juntados por ~40 ms antes de sair: dezenas de respostas ao mesmo tempo viram
//! poucas mensagens por segundo, e a interface redesenha menos. `{id, cancel:true}` corta o pedido (fechar a
//! conexão interna corta a API lá na frente, como no Parar de sempre). Fechar o canal corta todos.
//!
//! Só caminhos de resposta de modelo passam por aqui. Sem canal (celular pelo túnel, navegador antigo), a página
//! usa o HTTP de sempre.

use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio::sync::mpsc;
use tokio::task::AbortHandle;

/// Caminhos que podem passar pelo canal: as respostas de modelo e as chamadas de ferramenta (um run_command de cada
/// agente segurava uma das 6 conexões do navegador; com vários agentes, a interface ficava sem nenhuma). A
/// origem é conferida na abertura e o pedido interno leva o mesmo X-Studio e o mesmo cookie do HTTP.
fn allowed(path: &str) -> bool {
    let p = path.split('?').next().unwrap_or("");
    matches!(p, "/v1/chat/completions" | "/remote/v1/chat/completions" | "/completion" | "/v1/completions" | "/api/tools/call")
}

/// A página que abre o canal tem de ser o próprio studio: o navegador manda a origem em todo WebSocket, e um
/// site qualquer aberto no navegador não pode falar com a porta local.
fn same_origin(h: &HeaderMap) -> bool {
    let Some(origin) = h.get(header::ORIGIN).and_then(|v| v.to_str().ok()) else { return false };
    let host = h.get(header::HOST).and_then(|v| v.to_str().ok()).unwrap_or("");
    origin.strip_prefix("http://").or_else(|| origin.strip_prefix("https://")).is_some_and(|o| !host.is_empty() && o == host)
}

pub async fn upgrade(ws: WebSocketUpgrade, headers: HeaderMap) -> Response {
    if !same_origin(&headers) {
        return (StatusCode::FORBIDDEN, "origin").into_response();
    }
    // o executor (navegador sem janela) entra com a chave dele num cookie; o pedido interno leva o mesmo cookie
    let cookie = headers.get(header::COOKIE).and_then(|v| v.to_str().ok()).map(str::to_string);
    ws.max_message_size(64 * 1024 * 1024).on_upgrade(move |s| run(s, cookie))
}

/// Silêncio máximo da página (ela pinga a cada 15 s).
pub const CANAL_IDLE: Duration = Duration::from_secs(60);

fn client() -> &'static reqwest::Client {
    static C: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();
    C.get_or_init(|| reqwest::Client::builder().no_proxy().http1_only().pool_idle_timeout(Duration::from_secs(30)).build().unwrap_or_default())
}

async fn run(socket: WebSocket, cookie: Option<String>) {
    let (mut tx, mut rx) = socket.split();
    let (out, mut outq) = mpsc::unbounded_channel::<String>();
    // um só escritor: as respostas mandam para a fila, ele escreve no canal
    let writer = tokio::spawn(async move {
        while let Some(m) = outq.recv().await {
            if tx.send(Message::Text(m.into())).await.is_err() {
                break;
            }
        }
    });
    let jobs: Arc<std::sync::Mutex<HashMap<u64, AbortHandle>>> = Default::default();
    let port = crate::cloud::PORT.get().copied().unwrap_or(8080);
    // a página manda um ping a cada 15 s: sem nada por CANAL_IDLE, a conexão morreu (PC hibernou, aba congelada)
    // e os pedidos dela são cortados, em vez de ficarem rodando para ninguém
    loop {
        let msg = match tokio::time::timeout(CANAL_IDLE, rx.next()).await {
            Ok(Some(Ok(m))) => m,
            _ => break,
        };
        let text = match msg {
            Message::Text(t) => t.to_string(),
            Message::Close(_) => break,
            _ => continue,
        };
        let Ok(v) = serde_json::from_str::<Value>(&text) else { continue };
        let Some(id) = v.get("id").and_then(Value::as_u64) else { continue };
        if v.get("cancel").and_then(Value::as_bool) == Some(true) {
            if let Some(h) = jobs.lock().unwrap_or_else(|e| e.into_inner()).remove(&id) {
                h.abort();
            }
            continue;
        }
        if v.get("ping").is_some() {
            let _ = out.send(json!({"id": id, "pong": true}).to_string());
            continue;
        }
        let path = v.get("path").and_then(Value::as_str).unwrap_or("").to_string();
        if !allowed(&path) {
            let _ = out.send(json!({"id": id, "err": "path"}).to_string());
            continue;
        }
        let body = v.get("body").map(Value::to_string).unwrap_or_default();
        let out2 = out.clone();
        let jobs2 = jobs.clone();
        let cookie = cookie.clone();
        let h = tokio::spawn(async move {
            relay(port, id, &path, body, cookie, &out2).await;
            jobs2.lock().unwrap_or_else(|e| e.into_inner()).remove(&id);
        });
        jobs.lock().unwrap_or_else(|e| e.into_inner()).insert(id, h.abort_handle());
    }
    for (_, h) in jobs.lock().unwrap_or_else(|e| e.into_inner()).drain() {
        h.abort();
    }
    drop(out);
    let _ = writer.await;
}

/// Faz o pedido ao próprio studio e devolve a resposta em lotes: `{id,s,ct}` (situação), `{id,d}` (pedaços),
/// `{id,end}` ou `{id,err}`.
async fn relay(port: u16, id: u64, path: &str, body: String, cookie: Option<String>, out: &mpsc::UnboundedSender<String>) {
    let mut rq = client().post(format!("http://127.0.0.1:{port}{path}")).header("content-type", "application/json").header("x-studio", "1").body(body);
    if let Some(c) = cookie {
        rq = rq.header(header::COOKIE, c);
    }
    if let Some(s) = crate::app::hub_secret() {
        rq = rq.header("x-hub-secret", s);
    }
    let r = match rq.send().await {
        Ok(r) => r,
        Err(e) => {
            let _ = out.send(json!({"id": id, "err": e.to_string()}).to_string());
            return;
        }
    };
    let hv = |n: header::HeaderName| r.headers().get(n).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let (ct, ra) = (hv(header::CONTENT_TYPE), hv(header::RETRY_AFTER));
    if out.send(json!({"id": id, "s": r.status().as_u16(), "ct": ct, "ra": ra}).to_string()).is_err() {
        return;
    }
    let mut stream = r.bytes_stream();
    let mut buf: Vec<u8> = Vec::new();
    let mut carry: Vec<u8> = Vec::new();
    let mut tick = tokio::time::interval(Duration::from_millis(40));
    tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    // manda o que já tem, sem cortar um caractere UTF-8 no meio (o resto vai no próximo lote)
    let flush = |buf: &mut Vec<u8>, carry: &mut Vec<u8>, last: bool| -> Option<String> {
        carry.append(buf);
        if carry.is_empty() {
            return None;
        }
        let ok = match std::str::from_utf8(carry) {
            Ok(_) => carry.len(),
            Err(e) if !last => e.valid_up_to(),
            Err(_) => carry.len(),
        };
        let rest = carry.split_off(ok);
        let s = String::from_utf8_lossy(carry).into_owned();
        *carry = rest;
        (!s.is_empty()).then(|| json!({"id": id, "d": s}).to_string())
    };
    loop {
        tokio::select! {
            chunk = stream.next() => match chunk {
                Some(Ok(b)) => {
                    buf.extend_from_slice(&b);
                    if buf.len() > 32 * 1024 {
                        if let Some(m) = flush(&mut buf, &mut carry, false) { if out.send(m).is_err() { return; } }
                    }
                }
                Some(Err(e)) => {
                    if let Some(m) = flush(&mut buf, &mut carry, true) { let _ = out.send(m); }
                    let _ = out.send(json!({"id": id, "err": e.to_string()}).to_string());
                    return;
                }
                None => break,
            },
            _ = tick.tick() => {
                if let Some(m) = flush(&mut buf, &mut carry, false) { if out.send(m).is_err() { return; } }
            }
        }
    }
    if let Some(m) = flush(&mut buf, &mut carry, true) {
        let _ = out.send(m);
    }
    let _ = out.send(json!({"id": id, "end": true}).to_string());
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn so_respostas_de_modelo() {
        assert!(allowed("/remote/v1/chat/completions?p=p3&bg=1"));
        assert!(allowed("/v1/chat/completions"));
        assert!(allowed("/api/tools/call"));
        assert!(!allowed("/api/fs/write"));
        assert!(!allowed("/api/shell"));
    }
    #[test]
    fn origem_do_proprio_studio() {
        let mut h = HeaderMap::new();
        h.insert(header::HOST, "127.0.0.1:8080".parse().unwrap());
        assert!(!same_origin(&h));
        h.insert(header::ORIGIN, "http://127.0.0.1:8080".parse().unwrap());
        assert!(same_origin(&h));
        h.insert(header::ORIGIN, "http://evil.example".parse().unwrap());
        assert!(!same_origin(&h));
        h.insert(header::ORIGIN, "http://127.0.0.1:9999".parse().unwrap());
        assert!(!same_origin(&h));
    }
}
