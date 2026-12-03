//! Telegram: os robôs mandam o resultado para o seu Telegram e você conversa com eles de lá.
//!
//! Você cria um bot no @BotFather e cola o token aqui (fica no Gerenciador de Credenciais do Windows, como as
//! senhas de email). Para ligar o seu chat, o studio mostra um link t.me/<bot>?start=<código>; só o chat que
//! mandar esse código passa a valer, e mensagens de qualquer outro chat são ignoradas.
//!
//! Sem servidor público: o studio busca as mensagens (getUpdates, espera longa) enquanto está aberto.
//! - Responder a uma mensagem de um robô manda o texto para ele; "Nome: pedido" escolhe o robô pelo nome;
//!   com um robô só, vai para ele. /robos lista os robôs.
//! - O pedido entra na conversa do robô e roda no executor (agenda::fire com via = "telegram"); quando ele
//!   termina, a interface manda o resultado de volta (/api/telegram/send).

use serde_json::{json, Map, Value};
use std::sync::Arc;
use std::time::Duration;

use crate::app::App;

const SECRET: &str = "telegram";

fn base() -> String {
    std::env::var("STUDIO_TG_API").unwrap_or_else(|_| "https://api.telegram.org".into())
}

fn state_file(app: &App) -> std::path::PathBuf {
    app.root.join("telegram.json")
}

fn load(app: &App) -> Map<String, Value> {
    std::fs::read(state_file(app)).ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok()).and_then(|v| v.as_object().cloned()).unwrap_or_default()
}

fn save(app: &App, st: &Map<String, Value>) {
    let _ = std::fs::write(state_file(app), Value::Object(st.clone()).to_string());
}

fn token(app: &App) -> Option<String> {
    crate::email::secret_get(app, SECRET).filter(|t| !t.is_empty())
}

/// Chamada à API do Telegram. Erros nunca levam o token (ele vai na URL).
async fn call(app: &App, tok: &str, method: &str, body: Value, wait: u64) -> Result<Value, String> {
    let r = app
        .http
        .post(format!("{}/bot{tok}/{method}", base()))
        .header("Content-Type", "application/json")
        .body(body.to_string())
        .timeout(Duration::from_secs(wait))
        .send()
        .await
        .map_err(|e| {
            let m = e.to_string().replace(tok, "***");
            LF!("Não consegui falar com o Telegram: {m}", "Could not reach Telegram: {m}")
        })?;
    let b = r.bytes().await.map_err(|e| e.to_string().replace(tok, "***"))?;
    let v: Value = serde_json::from_slice(&b).map_err(|e| e.to_string())?;
    if v["ok"].as_bool() != Some(true) {
        let d = v["description"].as_str().unwrap_or("?");
        if v["error_code"].as_u64() == Some(401) {
            return Err(L!("O Telegram recusou o token. Copie de novo do @BotFather.", "Telegram refused the token. Copy it again from @BotFather.").into());
        }
        return Err(format!("Telegram: {d}"));
    }
    Ok(v["result"].clone())
}

fn pair_code() -> String {
    format!("{:06}", (crate::app::now_ms() as u64).wrapping_mul(2_654_435_761) % 1_000_000)
}

/// Para a interface (sem o token).
pub fn status(app: &App) -> Value {
    let st = load(app);
    let on = token(app).is_some();
    json!({
        "connected": on,
        "bot": st.get("bot"),
        "paired": on && st.get("chat").is_some_and(|c| !c.is_null()),
        "who": st.get("who"),
        "link": if on { st.get("bot").and_then(|b| b.as_str()).zip(st.get("pair").and_then(|p| p.as_str())).map(|(b, p)| format!("https://t.me/{b}?start={p}")) } else { None },
    })
}

pub async fn set_token(app: &App, v: &Value) -> Result<Value, String> {
    let tok = v["token"].as_str().unwrap_or("").trim().to_string();
    if !tok.contains(':') || tok.len() < 30 {
        return Err(L!("Isso não parece um token do @BotFather (algo como 123456:ABC-def...).", "That doesn't look like a @BotFather token (something like 123456:ABC-def...).").into());
    }
    let me = call(app, &tok, "getMe", json!({}), 20).await?;
    let user = me["username"].as_str().unwrap_or("").to_string();
    crate::email::secret_set(app, SECRET, &tok);
    let mut st = Map::new();
    st.insert("bot".into(), json!(user));
    st.insert("pair".into(), json!(pair_code()));
    save(app, &st);
    Ok(status(app))
}

pub fn remove(app: &App) -> Value {
    crate::email::secret_del(app, SECRET);
    let _ = std::fs::remove_file(state_file(app));
    status(app)
}

/// Manda um texto (cortado em pedaços que o Telegram aceita). Devolve os ids das mensagens.
async fn send_text(app: &App, tok: &str, chat: &Value, text: &str, reply_to: Option<i64>) -> Result<Vec<i64>, String> {
    let mut ids = vec![];
    for (i, part) in chunks(text, 3900).into_iter().enumerate() {
        let mut body = json!({ "chat_id": chat, "text": part, "disable_web_page_preview": true });
        if let (0, Some(r)) = (i, reply_to) {
            body["reply_parameters"] = json!({ "message_id": r, "allow_sending_without_reply": true });
        }
        let r = call(app, tok, "sendMessage", body, 30).await?;
        if let Some(id) = r["message_id"].as_i64() {
            ids.push(id);
        }
    }
    Ok(ids)
}

/// Corta em pedaços de até `n` caracteres, de preferência em quebra de parágrafo ou de linha.
fn chunks(text: &str, n: usize) -> Vec<String> {
    let mut out = vec![];
    let mut rest: &str = text.trim();
    while rest.chars().count() > n {
        let cut_byte = rest.char_indices().nth(n).map(|(i, _)| i).unwrap_or(rest.len());
        let head = &rest[..cut_byte];
        let at = head.rfind("\n\n").or_else(|| head.rfind('\n')).filter(|&i| i > cut_byte / 2).unwrap_or(cut_byte);
        out.push(rest[..at].trim_end().to_string());
        rest = rest[at..].trim_start();
    }
    if !rest.is_empty() {
        out.push(rest.to_string());
    }
    out
}

/// Lembra qual robô mandou cada mensagem (para a resposta voltar a ele). Guarda as últimas 400.
fn remember(st: &mut Map<String, Value>, ids: &[i64], bot: &str) {
    let mut m = st.get("map").and_then(|v| v.as_array().cloned()).unwrap_or_default();
    for id in ids {
        m.push(json!([id, bot]));
    }
    if m.len() > 400 {
        m.drain(..m.len() - 400);
    }
    st.insert("map".into(), Value::Array(m));
}

/// Resultado de um robô (chamado pela interface quando ele termina).
pub async fn send(app: &App, v: &Value) -> Result<Value, String> {
    let Some(tok) = token(app) else { return Ok(json!({ "sent": false })) };
    let st = load(app);
    let Some(chat) = st.get("chat").filter(|c| !c.is_null()).cloned() else { return Ok(json!({ "sent": false })) };
    let name = v["name"].as_str().unwrap_or("Robô");
    let text = v["text"].as_str().unwrap_or("").trim();
    if text.is_empty() {
        return Ok(json!({ "sent": false }));
    }
    let reply_to = v["replyTo"].as_i64();
    let ids = send_text(app, &tok, &chat, &format!("🤖 {name}\n\n{text}"), reply_to).await?;
    let mut st = load(app);
    remember(&mut st, &ids, v["botId"].as_str().unwrap_or(""));
    save(app, &st);
    Ok(json!({ "sent": true }))
}

pub async fn test(app: &App) -> Result<Value, String> {
    let tok = token(app).ok_or(L!("Telegram não ligado.", "Telegram not connected."))?;
    let st = load(app);
    let chat = st.get("chat").filter(|c| !c.is_null()).cloned().ok_or(L!("Falta abrir o link e tocar em Começar no Telegram.", "You still need to open the link and tap Start in Telegram."))?;
    send_text(app, &tok, &chat, L!("✅ Teste do Llama Studio: os robôs falam com você por aqui.", "✅ Llama Studio test: your bots talk to you here."), None).await?;
    Ok(json!({ "ok": true }))
}

/* ---------------------------------------------------------------- mensagens que chegam */

fn bots(app: &App) -> Vec<Value> {
    crate::uistate::get(app, "bots").map(|w| w["v"].clone()).and_then(|v| v.as_array().cloned()).unwrap_or_default()
}

fn bot_line(b: &Value) -> String {
    let off = if b["on"].as_bool() == Some(false) { L!(" (desligado)", " (off)") } else { "" };
    format!("• {}{off} — {}", b["name"].as_str().unwrap_or("?"), b["role"].as_str().unwrap_or("").chars().take(90).collect::<String>())
}

fn help(app: &App) -> String {
    let list = bots(app);
    let names = if list.is_empty() { L!("(nenhum robô ainda; crie na página Robôs do studio)", "(no bots yet; create one on the studio's Bots page)").to_string() } else { list.iter().map(bot_line).collect::<Vec<_>>().join("\n") };
    LF!(
        "Seus robôs:\n{names}\n\nPara pedir algo: responda a uma mensagem do robô, ou escreva \"Nome: pedido\" (ex.: \"{}: resuma meus emails de hoje\").",
        "Your bots:\n{names}\n\nTo ask something: reply to a bot's message, or write \"Name: request\" (e.g. \"{}: summarize today's emails\").",
        list.first().and_then(|b| b["name"].as_str()).unwrap_or("Leitor de email")
    )
}

/// Qual robô recebe a mensagem, e o texto sem o "Nome:".
fn route(st: &Map<String, Value>, list: &[Value], msg: &Value) -> Option<(Value, String)> {
    let text = msg["text"].as_str().unwrap_or("").trim().to_string();
    // resposta a uma mensagem de um robô
    if let Some(r) = msg["reply_to_message"]["message_id"].as_i64() {
        let id = st.get("map").and_then(|m| m.as_array()).and_then(|m| m.iter().rev().find(|x| x[0].as_i64() == Some(r))).and_then(|x| x[1].as_str().map(String::from));
        if let Some(b) = id.and_then(|id| list.iter().find(|b| b["id"].as_str() == Some(&id))) {
            return Some((b.clone(), text));
        }
    }
    // "Nome: pedido" (o nome mais longo que bater primeiro, para "Vigia do PC" não perder para "Vigia")
    let low = text.to_lowercase();
    let mut by_len: Vec<&Value> = list.iter().collect();
    by_len.sort_by_key(|b| std::cmp::Reverse(b["name"].as_str().unwrap_or("").len()));
    for b in by_len {
        let n = b["name"].as_str().unwrap_or("").to_lowercase();
        if n.is_empty() {
            continue;
        }
        for sep in [":", ",", " -", " —"] {
            let pre = format!("{n}{sep}");
            if low.starts_with(&pre) {
                let rest: String = text.chars().skip(pre.chars().count()).collect();
                return Some((b.clone(), rest.trim().to_string()));
            }
        }
    }
    if list.len() == 1 {
        return Some((list[0].clone(), text));
    }
    None
}

async fn handle(app: &Arc<App>, tok: &str, msg: &Value) {
    let chat = msg["chat"]["id"].clone();
    let text = msg["text"].as_str().unwrap_or("").trim().to_string();
    let mut st = load(app);
    let paired = st.get("chat").filter(|c| !c.is_null()).cloned();
    // ligar o chat: só com o código mostrado no studio
    if paired.is_none() {
        let want = st.get("pair").and_then(|p| p.as_str()).unwrap_or("");
        if !want.is_empty() && text == format!("/start {want}") {
            let who = [msg["from"]["first_name"].as_str(), msg["from"]["username"].as_str().map(|u| u.trim_start_matches('@'))].iter().flatten().next().map(|s| s.to_string()).unwrap_or_default();
            st.insert("chat".into(), chat.clone());
            st.insert("who".into(), json!(who));
            st.remove("pair");
            save(app, &st);
            let hi = LF!("✅ Conectado ao Llama Studio. Os robôs vão mandar os resultados aqui.\n\n{}", "✅ Connected to Llama Studio. Your bots will send their results here.\n\n{}", help(app));
            let _ = send_text(app, tok, &chat, &hi, None).await;
        }
        return;
    }
    // qualquer outro chat: ignora (o bot é público no Telegram, mas só você manda nos robôs)
    if paired.as_ref() != Some(&chat) {
        return;
    }
    let reply_id = msg["message_id"].as_i64();
    if text.is_empty() {
        let _ = send_text(app, tok, &chat, L!("Por enquanto só entendo texto.", "For now I only understand text."), reply_id).await;
        return;
    }
    if text == "/start" || text.starts_with("/robos") || text.starts_with("/bots") || text.starts_with("/help") || text.starts_with("/ajuda") {
        let _ = send_text(app, tok, &chat, &help(app), None).await;
        return;
    }
    let list = bots(app);
    let Some((bot, ask)) = route(&st, &list, msg) else {
        let _ = send_text(app, tok, &chat, &LF!("Para qual robô? {}", "Which bot? {}", help(app)), reply_id).await;
        return;
    };
    let name = bot["name"].as_str().unwrap_or("?").to_string();
    if bot["on"].as_bool() == Some(false) {
        let _ = send_text(app, tok, &chat, &LF!("{name} está desligado. Ligue na página Robôs do studio.", "{name} is turned off. Turn it on in the studio's Bots page."), reply_id).await;
        return;
    }
    let prompt = if ask.is_empty() { bot["task"].as_str().unwrap_or("").to_string() } else { ask };
    let Some(conv) = bot["convId"].as_str().filter(|c| !c.is_empty()) else {
        let _ = send_text(app, tok, &chat, &LF!("Abra {name} uma vez no studio (página Robôs) e tente de novo.", "Open {name} once in the studio (Bots page) and try again."), reply_id).await;
        return;
    };
    let sched = json!({ "id": format!("bot-{}", bot["id"].as_str().unwrap_or("")), "name": name, "prompt": prompt, "reuse": true, "convId": conv, "via": "telegram", "tgMsg": reply_id });
    let a2 = app.clone();
    let r = tokio::task::spawn_blocking(move || crate::agenda::fire(&a2, &sched)).await.unwrap_or_else(|e| Err(e.to_string()));
    match r {
        Ok(_) => {
            let _ = call(app, tok, "sendChatAction", json!({ "chat_id": chat, "action": "typing" }), 10).await;
        }
        Err(e) => {
            let _ = send_text(app, tok, &chat, &LF!("Não consegui acordar {name}: {e}", "Couldn't wake {name}: {e}"), reply_id).await;
        }
    }
}

pub async fn run(app: Arc<App>) {
    tokio::time::sleep(Duration::from_secs(5)).await;
    loop {
        let Some(tok) = token(&app) else {
            tokio::time::sleep(Duration::from_secs(10)).await;
            continue;
        };
        let offset = load(&app).get("offset").and_then(|o| o.as_i64()).unwrap_or(0);
        match call(&app, &tok, "getUpdates", json!({ "offset": offset, "timeout": 30, "allowed_updates": ["message"] }), 45).await {
            Ok(Value::Array(ups)) => {
                for u in ups {
                    if let Some(id) = u["update_id"].as_i64() {
                        let mut st = load(&app);
                        st.insert("offset".into(), json!(id + 1));
                        save(&app, &st);
                    }
                    if u["message"].is_object() {
                        handle(&app, &tok, &u["message"]).await;
                    }
                }
            }
            Ok(_) => {}
            Err(e) => {
                // token trocado ou removido no meio da espera: não é erro
                if token(&app).as_deref() == Some(tok.as_str()) {
                    eprintln!("telegram: {e}");
                    tokio::time::sleep(Duration::from_secs(15)).await;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pedacos() {
        let t = format!("{}\n\n{}", "a".repeat(30), "b".repeat(30));
        let c = chunks(&t, 40);
        assert_eq!(c, vec!["a".repeat(30), "b".repeat(30)]);
        assert_eq!(chunks("oi", 40), vec!["oi"]);
        assert!(chunks(&"x".repeat(100), 40).iter().all(|p| p.len() <= 40));
    }

    #[test]
    fn rota() {
        let list = vec![json!({"id": "a", "name": "Vigia"}), json!({"id": "b", "name": "Vigia do PC"}), json!({"id": "c", "name": "Leitor de email"})];
        let mut st = Map::new();
        st.insert("map".into(), json!([[77, "c"]]));
        let (b, t) = route(&st, &list, &json!({"text": "vigia do pc: como está a memória?"})).unwrap();
        assert_eq!((b["id"].as_str().unwrap(), t.as_str()), ("b", "como está a memória?"));
        let (b, t) = route(&st, &list, &json!({"text": "faz um rascunho", "reply_to_message": {"message_id": 77}})).unwrap();
        assert_eq!((b["id"].as_str().unwrap(), t.as_str()), ("c", "faz um rascunho"));
        assert!(route(&st, &list, &json!({"text": "oi"})).is_none());
    }
}
