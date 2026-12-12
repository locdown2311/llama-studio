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

pub fn connected(app: &App) -> bool {
    token(app).is_some()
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
        "error": st.get("error"),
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
    let _ = call(app, &tok, "setMyCommands", json!({ "commands": [{ "command": "robos", "description": L!("Escolher o robô", "Pick the bot") }] }), 15).await;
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
    send_text_kb(app, tok, chat, text, reply_to, None).await
}

/// Como send_text, com botões na última parte.
async fn send_text_kb(app: &App, tok: &str, chat: &Value, text: &str, reply_to: Option<i64>, kb: Option<Value>) -> Result<Vec<i64>, String> {
    let mut ids = vec![];
    let parts = chunks(text, 3900);
    let n = parts.len();
    for (i, part) in parts.into_iter().enumerate() {
        let mut body = json!({ "chat_id": chat, "text": part, "disable_web_page_preview": true });
        if let (true, Some(k)) = (i + 1 == n, &kb) {
            body["reply_markup"] = k.clone();
        }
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
    let bot_id = v["botId"].as_str().unwrap_or("");
    let ids = send_text_kb(app, &tok, &chat, &format!("🤖 {name}\n\n{text}"), reply_to, Some(result_buttons(bot_id))).await?;
    let mut st = load(app);
    remember(&mut st, &ids, bot_id);
    save(app, &st);
    // artefatos criados ou mudados nesta execução: código vai como texto formatado (ou arquivo, se grande),
    // página/SVG/documento vão como arquivo que o Telegram abre
    // imagens que o robô fez (image_edit, image_generate...): como foto
    for p in v["images"].as_array().cloned().unwrap_or_default().iter().filter_map(|p| p.as_str()).take(8) {
        let path = std::path::Path::new(p);
        let ok_ext = path.extension().is_some_and(|e| ["png", "jpg", "jpeg", "webp", "gif", "bmp"].contains(&e.to_string_lossy().to_lowercase().as_str()));
        let Ok(bytes) = std::fs::read(path).map_err(|e| e.to_string()) else { continue };
        if !ok_ext {
            continue;
        }
        let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "imagem.jpg".into());
        // foto (o Telegram comprime) até 10 MB; maior ou GIF vai como arquivo, sem perder qualidade
        let as_photo = bytes.len() < 10_000_000 && !name.to_lowercase().ends_with(".gif");
        let r = if as_photo { send_file(app, &tok, &chat, "sendPhoto", "photo", &name, &bytes, "").await } else { send_document(app, &tok, &chat, &name, &bytes, "").await };
        if let Err(e) = r {
            eprintln!("telegram: imagem: {e}");
        }
    }
    for a in v["artifacts"].as_array().cloned().unwrap_or_default().iter().take(6) {
        if let Err(e) = send_artifact(app, &tok, &chat, a["id"].as_str().unwrap_or(""), a["v"].as_u64()).await {
            eprintln!("telegram: artefato: {e}");
        }
    }
    Ok(json!({ "sent": true }))
}

fn html_esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

async fn send_artifact(app: &App, tok: &str, chat: &Value, id: &str, v: Option<u64>) -> Result<(), String> {
    let r = crate::artefatos::get(app, id, v)?;
    let m = &r["meta"];
    let title = m["title"].as_str().unwrap_or("artefato").to_string();
    let kind = m["kind"].as_str().unwrap_or("code");
    let lang = m["lang"].as_str().unwrap_or("");
    let content = r["content"].as_str().unwrap_or("");
    let ext = crate::artefatos::ext(kind, lang);
    // código curto: mensagem com bloco de código (copiável no Telegram)
    if matches!(kind, "code" | "mermaid" | "markdown") && content.chars().count() <= 3500 {
        let cls = if kind == "code" && !lang.is_empty() { format!(" class=\"language-{}\"", html_esc(&lang.to_lowercase())) } else { String::new() };
        let text = format!("📄 <b>{}</b> (v{})\n<pre><code{cls}>{}</code></pre>", html_esc(&title), r["v"], html_esc(content));
        call(app, tok, "sendMessage", json!({ "chat_id": chat, "text": text, "parse_mode": "HTML" }), 30).await?;
        return Ok(());
    }
    // o resto: arquivo
    let safe: String = title.chars().map(|c| if c.is_alphanumeric() || " -_.".contains(c) { c } else { '_' }).collect::<String>().trim().chars().take(60).collect();
    let fname = format!("{}.{ext}", if safe.is_empty() { "artefato".to_string() } else { safe });
    let caption = match kind {
        "html" => LF!("📄 {title} (v{}): toque para abrir no navegador.", "📄 {title} (v{}): tap to open in the browser.", r["v"]),
        _ => format!("📄 {title} (v{})", r["v"]),
    };
    send_document(app, tok, chat, &fname, content.as_bytes(), &caption).await
}

async fn send_document(app: &App, tok: &str, chat: &Value, fname: &str, bytes: &[u8], caption: &str) -> Result<(), String> {
    send_file(app, tok, chat, "sendDocument", "document", fname, bytes, caption).await
}

/// sendDocument/sendPhoto em multipart, montado à mão (sem a feature multipart do reqwest).
#[allow(clippy::too_many_arguments)]
async fn send_file(app: &App, tok: &str, chat: &Value, method: &str, field_name: &str, fname: &str, bytes: &[u8], caption: &str) -> Result<(), String> {
    let boundary = format!("----llamastudio{:x}", crate::app::now_ms());
    let mut body: Vec<u8> = vec![];
    let mut field = |name: &str, val: &str| {
        body.extend(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{val}\r\n").as_bytes());
    };
    field("chat_id", &chat.to_string().trim_matches('"').to_string());
    field("caption", &caption.chars().take(1000).collect::<String>());
    let fname_q = fname.replace('"', "'");
    body.extend(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"{field_name}\"; filename=\"{fname_q}\"\r\nContent-Type: application/octet-stream\r\n\r\n").as_bytes());
    body.extend(bytes);
    body.extend(format!("\r\n--{boundary}--\r\n").as_bytes());
    let r = app
        .http
        .post(format!("{}/bot{tok}/{method}", base()))
        .header("Content-Type", format!("multipart/form-data; boundary={boundary}"))
        .body(body)
        .timeout(Duration::from_secs(60))
        .send()
        .await
        .map_err(|e| e.to_string().replace(tok, "***"))?;
    let b = r.bytes().await.map_err(|e| e.to_string().replace(tok, "***"))?;
    let v: Value = serde_json::from_slice(&b).map_err(|e| e.to_string())?;
    if v["ok"].as_bool() != Some(true) {
        return Err(format!("Telegram: {}", v["description"].as_str().unwrap_or("?")));
    }
    Ok(())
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

fn bot_name(b: &Value) -> String {
    b["name"].as_str().unwrap_or("?").to_string()
}

/// Botões com os robôs (dois por linha). `key` = pedido que está esperando a escolha.
fn bot_buttons(list: &[Value], key: &str) -> Value {
    let btns: Vec<Value> = list
        .iter()
        .filter(|b| b["on"].as_bool() != Some(false))
        .map(|b| json!({ "text": format!("🤖 {}", bot_name(b)), "callback_data": format!("pick:{}:{key}", b["id"].as_str().unwrap_or("")) }))
        .collect();
    json!({ "inline_keyboard": btns.chunks(2).map(|c| c.to_vec()).collect::<Vec<_>>() })
}

/// Botões embaixo de cada resultado: rodar a tarefa de sempre de novo e trocar de robô.
fn result_buttons(bot_id: &str) -> Value {
    json!({ "inline_keyboard": [[
        { "text": L!("▶ Rodar de novo", "▶ Run again"), "callback_data": format!("run:{bot_id}") },
        { "text": L!("🤖 Trocar de robô", "🤖 Switch bot"), "callback_data": "menu" }
    ]] })
}

async fn send_kb(app: &App, tok: &str, chat: &Value, text: &str, kb: Value, reply_to: Option<i64>) -> Option<i64> {
    let mut body = json!({ "chat_id": chat, "text": text, "reply_markup": kb, "disable_web_page_preview": true });
    if let Some(r) = reply_to {
        body["reply_parameters"] = json!({ "message_id": r, "allow_sending_without_reply": true });
    }
    call(app, tok, "sendMessage", body, 30).await.ok().and_then(|r| r["message_id"].as_i64())
}

/// O menu: com quem falar agora.
async fn menu(app: &App, tok: &str, chat: &Value, st: &Map<String, Value>) {
    let list = bots(app);
    if list.is_empty() {
        let _ = send_text(app, tok, chat, L!("Você ainda não tem robôs. Crie na página Robôs do studio.", "You don't have bots yet. Create one on the studio's Bots page."), None).await;
        return;
    }
    let cur = st.get("current").and_then(|c| c.as_str()).and_then(|id| list.iter().find(|b| b["id"].as_str() == Some(id)));
    let text = match cur {
        Some(b) => LF!("Falando agora com {}. Toque em outro robô para trocar:", "Now talking to {}. Tap another bot to switch:", bot_name(b)),
        None => L!("Com qual robô você quer falar?", "Which bot do you want to talk to?").to_string(),
    };
    send_kb(app, tok, chat, &text, bot_buttons(&list, ""), None).await;
}

/// Robô com palavra-chave do Telegram ("#despesa") que aparece no texto ou na legenda da foto: o texto sem ela.
fn by_tag(list: &[Value], text: &str) -> Option<(Value, String)> {
    let low = text.to_lowercase();
    for b in list {
        for tag in b["tgTag"].as_str().unwrap_or("").split([',', ' ']).map(|t| t.trim().to_lowercase()).filter(|t| t.len() >= 2) {
            let tag = if tag.starts_with('#') { tag } else { format!("#{tag}") };
            // a tag inteira (não "#desp" dentro de "#despesas")
            let hit = low.match_indices(&tag).find(|(i, _)| low[i + tag.len()..].chars().next().is_none_or(|c| !c.is_alphanumeric() && c != '_'));
            if let Some((i, _)) = hit {
                // índices do texto em minúsculas: só valem no original se o tamanho não mudou
                let src: &str = if low.len() == text.len() { text } else { &low };
                let rest = format!("{}{}", &src[..i], &src[i + tag.len()..]);
                return Some((b.clone(), rest.split_whitespace().collect::<Vec<_>>().join(" ")));
            }
        }
    }
    None
}

/// Qual robô recebe a mensagem (resposta a uma mensagem dele, palavra-chave "#tag", ou "Nome: pedido"), e o
/// texto sem o "Nome:" ou a tag.
fn route(st: &Map<String, Value>, list: &[Value], msg: &Value) -> Option<(Value, String)> {
    let text = msg["text"].as_str().unwrap_or("").trim().to_string();
    if let Some(hit) = by_tag(list, &text) {
        return Some(hit);
    }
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
        if low == n {
            return Some((b.clone(), String::new()));
        }
    }
    None
}

/// Mensagem curta que parece o nome de um robô ("leitor gmail" → "Leitor de email GMAIL"): todas as palavras
/// estão no nome de um robô só.
fn name_like(list: &[Value], text: &str) -> Option<Value> {
    let words: Vec<String> = text.to_lowercase().split_whitespace().map(String::from).collect();
    if words.is_empty() || words.len() > 4 {
        return None;
    }
    let hits: Vec<&Value> = list
        .iter()
        .filter(|b| {
            let n = b["name"].as_str().unwrap_or("").to_lowercase();
            let nw: Vec<&str> = n.split_whitespace().collect();
            words.iter().all(|w| nw.iter().any(|x| x.starts_with(w.as_str()) && w.chars().count() >= 3))
        })
        .collect();
    (hits.len() == 1).then(|| hits[0].clone())
}

/// Põe o pedido na conversa do robô e acorda ele.
async fn dispatch(app: &Arc<App>, tok: &str, chat: &Value, bot: &Value, ask: &str, reply_id: Option<i64>, refs: &Value) {
    let name = bot_name(bot);
    if bot["on"].as_bool() == Some(false) {
        let _ = send_text(app, tok, chat, &LF!("{name} está desligado. Ligue na página Robôs do studio.", "{name} is turned off. Turn it on in the studio's Bots page."), reply_id).await;
        return;
    }
    let has_img = refs.as_array().is_some_and(|a| !a.is_empty());
    let prompt = if !ask.trim().is_empty() {
        ask.to_string()
    } else if has_img {
        L!("Olhe a imagem que mandei e me diga o que importa nela, dentro da sua função.", "Look at the image I sent and tell me what matters in it, within your job.").to_string()
    } else {
        bot["task"].as_str().unwrap_or("").to_string()
    };
    if prompt.trim().is_empty() {
        let _ = send_text(app, tok, chat, &LF!("{name} não tem tarefa de sempre. Mande o pedido.", "{name} has no usual task. Send the request."), reply_id).await;
        return;
    }
    let Some(conv) = bot["convId"].as_str().filter(|c| !c.is_empty()) else {
        let _ = send_text(app, tok, chat, &LF!("Abra {name} uma vez no studio (página Robôs) e tente de novo.", "Open {name} once in the studio (Bots page) and try again."), reply_id).await;
        return;
    };
    let sched = json!({ "id": format!("bot-{}", bot["id"].as_str().unwrap_or("")), "name": name, "prompt": prompt, "reuse": true, "convId": conv, "via": "telegram", "botId": bot["id"], "_event": reply_id.map(|id|format!("tg:{chat}:{id}")), "tgMsg": reply_id, "refs": refs });
    let a2 = app.clone();
    match tokio::task::spawn_blocking(move || crate::agenda::fire(&a2, &sched)).await.unwrap_or_else(|e| Err(e.to_string())) {
        Ok(_) => {
            let _ = call(app, tok, "sendChatAction", json!({ "chat_id": chat, "action": "typing" }), 10).await;
        }
        Err(e) => {
            let _ = send_text(app, tok, chat, &LF!("Não consegui acordar {name}: {e}", "Couldn't wake {name}: {e}"), reply_id).await;
        }
    }
}

fn set_current(st: &mut Map<String, Value>, bot: &Value) {
    st.insert("current".into(), bot["id"].clone());
}

/// Foto (ou imagem mandada como arquivo): baixa para dados/telegram/ e devolve a referência que a conversa usa
/// (o modelo com visão vê a imagem; sem visão, outra API descreve, como no chat).
async fn fetch_image(app: &App, tok: &str, msg: &Value) -> Result<Option<Value>, String> {
    let (fid, ext) = if let Some(p) = msg["photo"].as_array().and_then(|a| a.last()) {
        (p["file_id"].as_str().unwrap_or("").to_string(), "jpg".to_string())
    } else if msg["document"]["mime_type"].as_str().is_some_and(|m| m.starts_with("image/")) {
        let e = match msg["document"]["mime_type"].as_str().unwrap_or("") {
            "image/png" => "png",
            "image/webp" => "webp",
            "image/gif" => "gif",
            _ => "jpg",
        };
        (msg["document"]["file_id"].as_str().unwrap_or("").to_string(), e.to_string())
    } else {
        return Ok(None);
    };
    if msg["document"]["file_size"].as_u64().is_some_and(|s| s > 15_000_000) {
        return Err(L!("Imagem grande demais (mais de 15 MB).", "Image too large (over 15 MB).").into());
    }
    let f = call(app, tok, "getFile", json!({ "file_id": fid }), 20).await?;
    let fp = f["file_path"].as_str().ok_or(L!("O Telegram não devolveu o arquivo.", "Telegram didn't return the file."))?;
    let r = app.http.get(format!("{}/file/bot{tok}/{fp}", base())).timeout(Duration::from_secs(60)).send().await.map_err(|e| e.to_string().replace(tok, "***"))?;
    if !r.status().is_success() {
        return Err(LF!("O Telegram respondeu {} ao baixar a imagem.", "Telegram answered {} when downloading the image.", r.status()));
    }
    let bytes = r.bytes().await.map_err(|e| e.to_string().replace(tok, "***"))?;
    let dir = app.root.join("telegram");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    // guarda só as últimas 200 imagens
    if let Ok(rd) = std::fs::read_dir(&dir) {
        let mut files: Vec<_> = rd.flatten().filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path()))).collect();
        if files.len() > 200 {
            files.sort();
            for (_, p) in files.iter().take(files.len() - 200) {
                let _ = std::fs::remove_file(p);
            }
        }
    }
    let name = format!("telegram-{}.{ext}", crate::app::now_ms());
    let path = dir.join(&name);
    std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
    Ok(Some(json!({ "id": format!("tg{}", crate::app::now_ms()), "name": name, "path": path.to_string_lossy(), "status": "ok" })))
}

async fn handle(app: &Arc<App>, tok: &str, msg: &Value) {
    // foto com legenda: a legenda é o texto
    let mut msg = msg.clone();
    if msg["text"].is_null() && msg["caption"].is_string() {
        msg["text"] = msg["caption"].clone();
    }
    let msg = &msg;
    let chat = msg["chat"]["id"].clone();
    let text = msg["text"].as_str().unwrap_or("").trim().to_string();
    let mut st = load(app);
    let paired = st.get("chat").filter(|c| !c.is_null()).cloned();
    // ligar o chat: só com o código mostrado no studio
    if paired.is_none() {
        let want = st.get("pair").and_then(|p| p.as_str()).unwrap_or("");
        if !want.is_empty() && text == format!("/start {want}") {
            let who = [msg["from"]["first_name"].as_str(), msg["from"]["username"].as_str()].iter().flatten().next().map(|s| s.to_string()).unwrap_or_default();
            st.insert("chat".into(), chat.clone());
            st.insert("who".into(), json!(who));
            st.remove("pair");
            save(app, &st);
            let _ = send_text(app, tok, &chat, L!("✅ Conectado ao Llama Studio. Os robôs vão mandar os resultados aqui.", "✅ Connected to Llama Studio. Your bots will send their results here."), None).await;
            menu(app, tok, &chat, &st).await;
        }
        return;
    }
    // qualquer outro chat: ignora (o bot é público no Telegram, mas só você manda nos robôs)
    if paired.as_ref() != Some(&chat) {
        return;
    }
    let reply_id = msg["message_id"].as_i64();
    let refs = match fetch_image(app, tok, msg).await {
        Ok(Some(r)) => json!([r]),
        Ok(None) => json!([]),
        Err(e) => {
            let _ = send_text(app, tok, &chat, &LF!("Não consegui pegar a imagem: {e}", "Couldn't get the image: {e}"), reply_id).await;
            return;
        }
    };
    let has_img = refs.as_array().is_some_and(|a| !a.is_empty());
    if text.is_empty() && !has_img {
        let _ = send_text(app, tok, &chat, L!("Por enquanto entendo texto e imagens.", "For now I understand text and images."), reply_id).await;
        return;
    }
    if text.starts_with('/') && ["/start", "/robos", "/bots", "/help", "/ajuda", "/menu"].iter().any(|c| text.split_whitespace().next() == Some(c)) {
        menu(app, tok, &chat, &st).await;
        return;
    }
    let list = bots(app);
    // nome de robô explícito, ou resposta a uma mensagem dele: vira o robô da conversa
    if let Some((bot, ask)) = route(&st, &list, msg) {
        set_current(&mut st, &bot);
        save(app, &st);
        if ask.is_empty() && msg["reply_to_message"].is_null() && !has_img && by_tag(&list, &text).is_none() {
            let _ = send_kb(app, tok, &chat, &LF!("Falando com {}. Mande o pedido.", "Talking to {}. Send your request.", bot_name(&bot)), json!({ "inline_keyboard": [[{ "text": L!("▶ Tarefa de sempre", "▶ Usual task"), "callback_data": format!("run:{}", bot["id"].as_str().unwrap_or("")) }]] }), None).await;
            return;
        }
        dispatch(app, tok, &chat, &bot, &ask, reply_id, &refs).await;
        return;
    }
    if let Some(bot) = name_like(&list, &text).filter(|_| !has_img) {
        set_current(&mut st, &bot);
        save(app, &st);
        let _ = send_kb(app, tok, &chat, &LF!("Falando com {}. Mande o pedido.", "Talking to {}. Send your request.", bot_name(&bot)), json!({ "inline_keyboard": [[{ "text": L!("▶ Tarefa de sempre", "▶ Usual task"), "callback_data": format!("run:{}", bot["id"].as_str().unwrap_or("")) }]] }), None).await;
        return;
    }
    // robô da conversa (o último escolhido), ou o único que existe
    let cur = st.get("current").and_then(|c| c.as_str()).and_then(|id| list.iter().find(|b| b["id"].as_str() == Some(id))).cloned().or_else(|| (list.len() == 1).then(|| list[0].clone()));
    if let Some(bot) = cur {
        dispatch(app, tok, &chat, &bot, &text, reply_id, &refs).await;
        return;
    }
    if list.is_empty() {
        menu(app, tok, &chat, &st).await;
        return;
    }
    // não sabe para quem: guarda o pedido e pergunta com botões
    let key = format!("{:x}", crate::app::now_ms() as u64 % 0xffffff);
    let mut pend = st.get("pending").and_then(|p| p.as_object().cloned()).unwrap_or_default();
    pend.insert(key.clone(), json!({ "text": text, "msg": reply_id, "refs": refs }));
    while pend.len() > 20 {
        let k = pend.keys().next().cloned().unwrap_or_default();
        pend.remove(&k);
    }
    st.insert("pending".into(), Value::Object(pend));
    save(app, &st);
    send_kb(app, tok, &chat, L!("Para qual robô?", "Which bot?"), bot_buttons(&list, &key), reply_id).await;
}

/// Toque num botão.
async fn handle_cb(app: &Arc<App>, tok: &str, cq: &Value) {
    let chat = cq["message"]["chat"]["id"].clone();
    let mid = cq["message"]["message_id"].as_i64();
    let data = cq["data"].as_str().unwrap_or("");
    let mut st = load(app);
    let ok = st.get("chat").filter(|c| !c.is_null()) == Some(&chat);
    let _ = call(app, tok, "answerCallbackQuery", json!({ "callback_query_id": cq["id"] }), 10).await;
    if !ok {
        return;
    }
    let list = bots(app);
    let find = |id: &str| list.iter().find(|b| b["id"].as_str() == Some(id)).cloned();
    if data == "menu" {
        menu(app, tok, &chat, &st).await;
        return;
    }
    // aprovação de um robô: Aprovar / Recusar
    if let Some(rest) = data.strip_prefix("ap:") {
        let (key, a) = rest.split_once(':').unwrap_or((rest, "deny"));
        let id = st.get_mut("aps").and_then(|p| p.as_object_mut()).and_then(|p| p.remove(key));
        save(app, &st);
        let orig = cq["message"]["text"].as_str().unwrap_or("").to_string();
        let tail = match (&id, a) {
            (None, _) => L!("Esse pedido já foi respondido (ou a tarefa parou).", "This request was already answered (or the task stopped).").to_string(),
            (Some(_), "allow") => L!("✅ Aprovado", "✅ Approved").to_string(),
            _ => L!("⛔ Recusado", "⛔ Refused").to_string(),
        };
        if let Some(id) = id.as_ref().and_then(|v| v.as_str()) {
            crate::jobs::answer(json!({ "id": id, "a": if a == "allow" { "allow" } else { "deny" } }));
        }
        if let Some(m) = mid {
            let _ = call(app, tok, "editMessageText", json!({ "chat_id": chat, "message_id": m, "text": format!("{orig}\n\n{tail}") }), 10).await;
        }
        return;
    }
    // pergunta de um robô: Sim / Não
    if let Some(rest) = data.strip_prefix("rq:") {
        let (key, a) = rest.split_once(':').unwrap_or((rest, "n"));
        save_ask_answer(app, key, a == "y");
        let orig = cq["message"]["text"].as_str().unwrap_or("").to_string();
        let tail = if a == "y" { L!("👍 Sim: vira regra.", "👍 Yes: it becomes a rule.") } else { L!("👎 Não: não vira regra.", "👎 No: it won't be a rule.") };
        if let Some(m) = mid {
            let _ = call(app, tok, "editMessageText", json!({ "chat_id": chat, "message_id": m, "text": format!("{orig}\n\n{tail}") }), 10).await;
        }
        return;
    }
    if let Some(id) = data.strip_prefix("run:") {
        let Some(bot) = find(id) else { return };
        set_current(&mut st, &bot);
        save(app, &st);
        dispatch(app, tok, &chat, &bot, "", None, &json!([])).await;
        return;
    }
    if let Some(rest) = data.strip_prefix("pick:") {
        let (id, key) = rest.split_once(':').unwrap_or((rest, ""));
        let Some(bot) = find(id) else { return };
        set_current(&mut st, &bot);
        let pending = st.get_mut("pending").and_then(|p| p.as_object_mut()).and_then(|p| p.remove(key));
        save(app, &st);
        // a pergunta vira a resposta (some os botões)
        if let Some(m) = mid {
            let _ = call(app, tok, "editMessageText", json!({ "chat_id": chat, "message_id": m, "text": LF!("Falando com {}.", "Talking to {}.", bot_name(&bot)) }), 10).await;
        }
        match pending {
            Some(p) => dispatch(app, tok, &chat, &bot, p["text"].as_str().unwrap_or(""), p["msg"].as_i64(), &p["refs"]).await,
            None => {
                let _ = send_kb(app, tok, &chat, &LF!("Pronto: suas mensagens vão para {}. Mande o pedido.", "Done: your messages go to {}. Send your request.", bot_name(&bot)), json!({ "inline_keyboard": [[{ "text": L!("▶ Tarefa de sempre", "▶ Usual task"), "callback_data": format!("run:{id}") }]] }), None).await;
            }
        }
    }
}

/// Um robô (tarefa em segundo plano) parou pedindo permissão: a pergunta vai para o Telegram com botões.
pub async fn ask_approval(app: &App, title: &str, tool: &str, what: &str, call_id: &str) {
    let Some(tok) = token(app) else { return };
    let mut st = load(app);
    let Some(chat) = st.get("chat").filter(|c| !c.is_null()).cloned() else { return };
    // o id da chamada pode passar dos 64 bytes do botão: guarda numa chave curta
    let key = format!("{:x}", crate::app::now_ms() as u64 % 0xffff_ffff);
    let mut aps = st.get("aps").and_then(|p| p.as_object().cloned()).unwrap_or_default();
    if aps.values().any(|v| v.as_str() == Some(call_id)) {
        return;
    }
    aps.insert(key.clone(), json!(call_id));
    while aps.len() > 50 {
        let k = aps.keys().next().cloned().unwrap_or_default();
        aps.remove(&k);
    }
    st.insert("aps".into(), Value::Object(aps));
    save(app, &st);
    let what: String = what.chars().take(700).collect();
    let text = LF!("🔐 {title} pede permissão\n\n{tool}{}", "🔐 {title} asks for permission\n\n{tool}{}", if what.is_empty() { String::new() } else { format!("\n{what}") });
    let kb = json!({ "inline_keyboard": [[{ "text": L!("✅ Aprovar", "✅ Approve"), "callback_data": format!("ap:{key}:allow") }, { "text": L!("⛔ Recusar", "⛔ Refuse"), "callback_data": format!("ap:{key}:deny") }]] });
    let _ = send_kb(app, &tok, &chat, &text, kb, None).await;
}

/// Pergunta Sim/Não de um robô (bot_ask). A resposta vai para o estado da interface (botAskAns), que aplica.
pub async fn ask_rule(app: &App, key: &str, text: &str) {
    if key.is_empty() || key.len() > 40 || !key.chars().all(|c| c.is_ascii_alphanumeric()) {
        return;
    }
    let Some(tok) = token(app) else { return };
    let st = load(app);
    let Some(chat) = st.get("chat").filter(|c| !c.is_null()).cloned() else { return };
    let text: String = text.chars().take(900).collect();
    let kb = json!({ "inline_keyboard": [[{ "text": L!("👍 Sim", "👍 Yes"), "callback_data": format!("rq:{key}:y") }, { "text": L!("👎 Não", "👎 No"), "callback_data": format!("rq:{key}:n") }]] });
    let _ = send_kb(app, &tok, &chat, &text, kb, None).await;
}

/// Grava a resposta de uma pergunta (rq:) para a interface aplicar.
fn save_ask_answer(app: &App, key: &str, yes: bool) {
    let old = crate::uistate::get(app, "botAskAns");
    let t_old = old.as_ref().and_then(|w| w["t"].as_u64()).unwrap_or(0);
    let mut v = old.and_then(|w| w["v"].as_object().cloned()).unwrap_or_default();
    v.insert(key.to_string(), json!(if yes { "y" } else { "n" }));
    while v.len() > 60 {
        let k = v.keys().next().cloned().unwrap_or_default();
        v.remove(&k);
    }
    let _ = crate::uistate::put(app, "botAskAns", (crate::app::now_ms() as u64).max(t_old + 1), &Value::Object(v));
}

pub async fn run(app: Arc<App>) {
    tokio::time::sleep(Duration::from_secs(5)).await;
    loop {
        let Some(tok) = token(&app) else {
            tokio::time::sleep(Duration::from_secs(10)).await;
            continue;
        };
        let offset = load(&app).get("offset").and_then(|o| o.as_i64()).unwrap_or(0);
        match call(&app, &tok, "getUpdates", json!({ "offset": offset, "timeout": 30, "allowed_updates": ["message", "callback_query"] }), 45).await {
            Ok(Value::Array(ups)) => {
                if load(&app).contains_key("error") {
                    let mut st = load(&app);
                    st.remove("error");
                    save(&app, &st);
                }
                for u in ups {
                    if let Some(id) = u["update_id"].as_i64() {
                        let mut st = load(&app);
                        st.insert("offset".into(), json!(id + 1));
                        save(&app, &st);
                    }
                    if u["message"].is_object() {
                        handle(&app, &tok, &u["message"]).await;
                    } else if u["callback_query"].is_object() {
                        handle_cb(&app, &tok, &u["callback_query"]).await;
                    }
                }
            }
            Ok(_) => {}
            Err(e) => {
                // token trocado ou removido no meio da espera: não é erro
                if token(&app).as_deref() == Some(tok.as_str()) {
                    eprintln!("telegram: {e}");
                    // o mesmo bot ligado em outro studio (o do PC e o da nuvem, por exemplo): o Telegram só entrega a um
                    if e.contains("Conflict") || e.contains("terminated by other") {
                        let mut st = load(&app);
                        st.insert("error".into(), json!(L!("Este bot também está ligado em outro studio (o do PC e o da nuvem, por exemplo). O Telegram só entrega as mensagens a um deles: desligue o Telegram em um dos dois ou use outro bot.", "This bot is also connected in another studio (the PC one and the cloud one, for example). Telegram delivers messages to only one: turn Telegram off in one of them or use another bot.")));
                        st.insert("errorAt".into(), json!(crate::app::now_ms()));
                        save(&app, &st);
                    }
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
    fn palavra_chave() {
        let list = vec![json!({"id": "a", "name": "Despesas", "tgTag": "#despesa"}), json!({"id": "b", "name": "Outro", "tgTag": "nota, recibo"})];
        let (b, rest) = by_tag(&list, "almoço 32 reais #Despesa").unwrap();
        assert_eq!((b["id"].as_str(), rest.as_str()), (Some("a"), "almoço 32 reais"));
        assert_eq!(by_tag(&list, "#recibo").unwrap().0["id"], "b");
        // só a tag inteira
        assert!(by_tag(&list, "#despesas do mês").is_none());
        assert!(by_tag(&list, "despesa sem tag").is_none());
    }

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
        assert_eq!(name_like(&list, "leitor email").unwrap()["id"], "c");
        assert!(name_like(&list, "vigia").is_none(), "dois robôs com vigia");
        assert!(name_like(&list, "resuma meus emails de hoje por favor").is_none());
    }
}
