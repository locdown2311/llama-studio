//! Tarefas agendadas: um pedido que roda sozinho num horário (todo dia, em dias da semana, a cada N horas ou
//! uma vez), com o agente completo. A lista é editada na interface (chave "schedules" do estado da interface);
//! aqui, a cada 30 s, o studio vê o que venceu, cria a conversa (ou acrescenta o pedido na mesma de sempre) e
//! entrega para o executor em segundo plano, que notifica quando termina.
//!
//! O horário é o local de quem criou: cada tarefa guarda o fuso (minutos, como o getTimezoneOffset do
//! navegador). A última e a próxima execução ficam em dados/agenda.json, separadas da lista, para editar a
//! tarefa não fazer ela rodar de novo.

use serde_json::{json, Map, Value};
use std::sync::Arc;
use std::time::Duration;

use crate::app::App;
pub mod probe;

const DAY: u64 = 86_400_000;

fn now() -> u64 {
    crate::app::now_ms() as u64
}

fn state_file(app: &App) -> std::path::PathBuf {
    app.root.join("agenda.json")
}

fn load_state(app: &App) -> Map<String, Value> {
    std::fs::read(state_file(app)).ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok()).and_then(|v| v.as_object().cloned()).unwrap_or_default()
}

fn save_state(app: &App, st: &Map<String, Value>) {
    let _ = std::fs::write(state_file(app), Value::Object(st.clone()).to_string());
}

/// O valor de uma chave do estado da interface (o arquivo guarda {"t", "v"}).
fn ui_get(app: &App, key: &str) -> Option<Value> {
    crate::uistate::get(app, key).map(|w| w["v"].clone()).filter(|v| !v.is_null())
}

pub fn schedules(app: &App) -> Vec<Value> {
    ui_get(app, "schedules").and_then(|v| v.as_array().cloned()).unwrap_or_default()
}

/// O que define quando roda: se mudar, a próxima execução é recalculada.
fn when_key(s: &Value) -> String {
    if s["probe"].is_object() { return json!([s["when"], s["probe"]]).to_string(); }
    s["when"].to_string()
}

fn hhmm(t: &str) -> Option<u64> {
    let (h, m) = t.split_once(':')?;
    let (h, m) = (h.trim().parse::<u64>().ok()?, m.trim().parse::<u64>().ok()?);
    (h < 24 && m < 60).then_some(h * 60 + m)
}

/// Próxima execução depois de `after` (ms UTC), ou None quando não roda mais.
pub fn next_after(s: &Value, after: u64) -> Option<u64> {
    let w = &s["when"];
    let kind = w["kind"].as_str().unwrap_or("daily");
    // fuso: getTimezoneOffset (UTC - local, em minutos; Brasília = 180)
    let tz = w["tz"].as_i64().unwrap_or(0).clamp(-14 * 60, 14 * 60);
    let to_local = |utc: u64| (utc as i64 - tz * 60_000).max(0) as u64;
    let to_utc = |local: u64| (local as i64 + tz * 60_000).max(0) as u64;
    match kind {
        // acordam por evento, não por horário: email (email.rs), vigia e pasta (monitor.rs), tarefa do chat
        // terminada (a interface chama), ao ligar o PC (tick, abaixo)
        "email" | "watch" | "taskdone" | "boot" => None,
        "once" => {
            let at = w["at"].as_u64()?;
            (at > after).then_some(at)
        }
        "hours" | "minutes" => {
            let every = if kind == "minutes" {
                w["every"].as_u64()?.clamp(1, 1440) * 60_000
            } else { w["every"].as_u64().unwrap_or(1).clamp(1, 24 * 30) * 3_600_000 };
            let base = w["from"].as_u64().or_else(|| s["created"].as_u64()).unwrap_or(after);
            if base > after {
                return Some(base);
            }
            Some(base + ((after - base) / every + 1) * every)
        }
        _ => {
            let mins = hhmm(w["time"].as_str().unwrap_or("08:00"))?;
            let days: Vec<u64> = if kind == "weekly" {
                w["days"].as_array().map(|a| a.iter().filter_map(Value::as_u64).filter(|d| *d < 7).collect()).unwrap_or_default()
            } else {
                (0..7).collect()
            };
            if days.is_empty() {
                return None;
            }
            let local = to_local(after);
            let start = local / DAY * DAY;
            for d in 0..9 {
                let c = start + d * DAY + mins * 60_000;
                // 1/1/1970 foi quinta-feira (domingo = 0)
                let wd = (c / DAY + 4) % 7;
                if c > local && days.contains(&wd) {
                    return Some(to_utc(c));
                }
            }
            None
        }
    }
}

/* ---------------------------------------------------------------- chefe observador (fase 2) */

fn observe_state_file(app: &App) -> std::path::PathBuf {
    app.root.join("observe-state.json")
}

/// "DD/MM HH:MM" no fuso da tarefa (getTimezoneOffset, como o da Agenda: Brasília = 180).
fn fmt_when(ms: u64, tz: i64) -> String {
    let local = (ms as i64 - tz * 60_000).max(0) as u64;
    let days = (local / DAY) as i64;
    let mins = (local % DAY) / 60_000;
    // dias desde 1970-01-01 -> data civil (algoritmo de Hinnant)
    let z = days + 719_468;
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    format!("{:02}/{:02} {:02}:{:02}", d, m, mins / 60, mins % 60)
}

/// Pedidos do usuário desde `since`: (conversa, ts, texto). Pula os pedidos que são
/// tarefas agendadas (têm "sched"); o que veio pelo Telegram conta. A conversa do próprio
/// robô entra também: o usuário corrigindo o chefe ali é material de aprendizado.
fn collect_prompts(app: &App, since: u64) -> Vec<(String, u64, String)> {
    let order = ui_get(app, "convOrder")
        .and_then(|v| v.as_array().cloned())
        .unwrap_or_default();
    let mut out: Vec<(String, u64, String)> = vec![];
    for id in order.iter().filter_map(Value::as_str).take(60) {
        let Some(c) = ui_get(app, &format!("c-{id}")) else {
            continue;
        };
        let title: String = c["title"].as_str().unwrap_or("").chars().take(40).collect();
        let Some(msgs) = c["messages"].as_array() else {
            continue;
        };
        // a resposta que o usuário tinha na tela quando escreveu: sem ela, "não, assim não" não diz nada
        let mut prev_answer = String::new();
        for m in msgs {
            let role = m["role"].as_str().unwrap_or("");
            if role == "assistant" {
                let t = answer_text(m);
                if !t.is_empty() {
                    prev_answer = t.clone();
                }
                // avaliação 👍/👎 dada depois da última vez
                let r = m["rating"].as_i64().unwrap_or(0);
                let rts = m["rateTs"].as_u64().unwrap_or(0);
                if r != 0 && rts > since && !t.is_empty() {
                    let short: String = t.chars().take(220).collect();
                    out.push((title.clone(), rts, if r > 0 { LF!("👍 gostou desta resposta: «{}»", "👍 liked this answer: «{}»", short) } else { LF!("👎 não gostou desta resposta: «{}»", "👎 disliked this answer: «{}»", short) }));
                }
                continue;
            }
            // pedido de verdade do usuário: não conta tarefa agendada, resultado repassado entre robôs, teste nem texto automático
            if role != "user" || m["sched"].as_str().is_some() || m.get("botFrom").is_some_and(|x| !x.is_null()) || (m["autoText"].as_bool() == Some(true) || m["auto"].as_bool() == Some(true)) || m["dry"].as_bool() == Some(true) {
                continue;
            }
            let ts = m["ts"].as_u64().unwrap_or(0);
            if ts <= since {
                continue;
            }
            let text: String = m["content"]
                .as_str()
                .unwrap_or("")
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ");
            if text.is_empty() {
                continue;
            }
            let mut line: String = text.chars().take(400).collect();
            if !prev_answer.is_empty() {
                let short: String = prev_answer.chars().take(160).collect();
                line.push_str(&LF!(" (respondendo a: «{}»)", " (replying to: «{}»)", short));
            }
            out.push((title.clone(), ts, line));
        }
    }
    out.sort_by_key(|(_, ts, _)| *ts);
    if out.len() > 40 {
        out.drain(..out.len() - 40);
    }
    out
}

/// Texto visível de uma resposta (sem o raciocínio), numa linha.
fn answer_text(m: &Value) -> String {
    let raw = m["content"].as_str().unwrap_or("");
    // tira <think>...</think>
    let mut s = String::new();
    let mut rest = raw;
    while let Some(i) = rest.find("<think>") {
        s.push_str(&rest[..i]);
        match rest[i..].find("</think>") {
            Some(j) => rest = &rest[i + j + 8..],
            None => {
                rest = "";
                break;
            }
        }
    }
    s.push_str(rest);
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Se a tarefa é de um robô observador, devolve o que o usuário pediu desde a última vez
/// (nada quando não há nada novo). A marca de "última vez" fica em observe-state.json,
/// separada da agenda.json, para não brigar com o estado do tick.
/// "Nada novo." e parecidos (o mesmo critério da interface): não vale levar ao chefe.
fn no_news(text: &str) -> bool {
    let t: String = text.trim().to_lowercase().chars().filter(|c| !"*_`#>".contains(*c)).collect();
    t.chars().count() < 160 && ["nada novo", "nada de novo", "sem novidade", "nenhuma novidade", "nada a relatar", "nada a reportar", "nothing new", "no news", "no update"].iter().any(|p| t.starts_with(p))
}

/// O que os outros robôs fizeram desde a última vez: a resposta final de cada execução (sem os "Nada novo.")
/// e os erros. O chefe recebe isso sozinho, sem ninguém ligar "Depois, passar para".
fn collect_bot_results(app: &App, bots: &[Value], me: &str, since: u64) -> Vec<(String, u64, String)> {
    let mut out: Vec<(String, u64, String)> = vec![];
    for b in bots {
        let (Some(id), Some(cid)) = (b["id"].as_str(), b["convId"].as_str()) else { continue };
        if id == me || b["on"].as_bool() == Some(false) {
            continue;
        }
        let name: String = b["name"].as_str().unwrap_or("").chars().take(40).collect();
        let Some(c) = ui_get(app, &format!("c-{cid}")) else { continue };
        let Some(msgs) = c["messages"].as_array() else { continue };
        // execução que respondia a um pedido de outro robô: a resposta já foi direto para ele
        let mut reply_run = false;
        for (i, m) in msgs.iter().enumerate() {
            let role = m["role"].as_str().unwrap_or("");
            if role == "user" {
                reply_run = m["botReply"].as_bool() == Some(true);
            }
            let ts = m["t1"].as_u64().or_else(|| m["ts"].as_u64()).unwrap_or(0);
            if ts <= since || reply_run {
                continue;
            }
            // só a resposta final da execução (a próxima mensagem é um pedido novo, ou é a última)
            // (os avisos do studio no meio, como "Resultado passado para...", não contam)
            let last_of_run = msgs[i + 1..].iter().find(|n| n["role"].as_str() != Some("notice")).is_none_or(|n| n["role"].as_str() == Some("user"));
            if role == "error" {
                let e: String = m["content"].as_str().unwrap_or("").chars().take(200).collect();
                out.push((name.clone(), ts, LF!("ERRO: {}", "ERROR: {}", e)));
            } else if role == "assistant" && last_of_run && m["tool_calls"].as_array().is_none_or(|a| a.is_empty()) {
                let t = answer_text(m);
                if t.is_empty() || no_news(&t) {
                    continue;
                }
                out.push((name.clone(), ts, t.chars().take(350).collect()));
            }
        }
    }
    out.sort_by_key(|(_, ts, _)| *ts);
    if out.len() > 25 {
        out.drain(..out.len() - 25);
    }
    out
}

fn observe_digest(app: &App, s: &Value) -> Option<String> {
    let bot_id = s["botId"].as_str()?;
    let bots = ui_get(app, "bots")
        .and_then(|v| v.as_array().cloned())
        .unwrap_or_default();
    let bot = bots.iter().find(|b| b["id"].as_str() == Some(bot_id))?;
    if bot["observe"].as_bool() != Some(true) || s["noDigest"].as_bool() == Some(true) {
        return None;
    }
    let id = s["id"].as_str().unwrap_or("");
    let mut st: Map<String, Value> = std::fs::read(observe_state_file(app))
        .ok()
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
        .and_then(|v| v.as_object().cloned())
        .unwrap_or_default();
    let t = now();
    let since = st
        .get(id)
        .and_then(|v| v.as_u64())
        .unwrap_or(t.saturating_sub(24 * 3_600_000));
    let items = collect_prompts(app, since);
    let results = collect_bot_results(app, &bots, bot_id, since);
    st.insert(id.to_string(), json!(t));
    let _ = std::fs::write(observe_state_file(app), Value::Object(st).to_string());
    if items.is_empty() && results.is_empty() {
        return None;
    }
    let tz = s["when"]["tz"].as_i64().unwrap_or(180);
    let mut out = String::new();
    if !results.is_empty() {
        out.push_str(L!("\n\n(O que os outros robôs fizeram desde a última vez — chega para você sozinho. Veja se algo pede atenção do usuário, se um robô está errando sempre do mesmo jeito, ou se o resultado de um interessa a outro (aí use bot_send). Não repita os resultados para o usuário: ele já recebeu.)", "\n\n(What the other bots did since last time — it reaches you on its own. See whether anything needs the user's attention, whether a bot keeps failing the same way, or whether one's result matters to another (then use bot_send). Don't repeat the results to the user: they already got them.)"));
        for (name, ts, text) in &results {
            out.push_str(&format!("\n- [{}] {}: {}", name, fmt_when(*ts, tz), text));
        }
        out.push(')');
    }
    if items.is_empty() {
        return Some(out);
    }
    out.push_str(L!("\n\n(O que o usuário pediu desde a última vez — nas conversas dele, não nas suas. Aprenda com isso: o que vale guardar, anote no caderno; o que é de outro robô, repasse para ele. Se não aprendeu nada novo, responda só \"Nada novo.\")", "\n\n(What the user asked since last time — in their conversations, not yours. Learn from it: what is worth keeping, write it in your notebook; what belongs to another bot, pass it on. If you learned nothing new, just answer \"Nothing new.\")"));
    for (title, ts, text) in items {
        out.push_str(&format!("\n- [{}] {}: {}", title, fmt_when(ts, tz), text));
    }
    out.push(')');
    Some(out)
}

/// "Pausar todos" na página Robôs (settings.botsPausedUntil, em ms).
/// Robô desligado só na versão cloud (Editar › Mais opções › Versão cloud): lá ele não acorda nem roda.
fn cloud_off(app: &App, s: &Value) -> bool {
    if !crate::app::cloud() {
        return false;
    }
    let Some(id) = s["botId"].as_str() else { return false };
    ui_get(app, "bots").and_then(|v| v.as_array().cloned()).unwrap_or_default().iter().any(|b| b["id"].as_str() == Some(id) && b["cloudOff"].as_bool() == Some(true))
}

pub fn automations_paused(app: &App) -> bool {
    crate::uistate::get(app, "pauseAutomations").is_some_and(|w| w["v"] == true)
}

fn bots_paused(app: &App, t: u64) -> bool {
    crate::uistate::get(app, "settings").and_then(|w| w["v"]["botsPausedUntil"].as_u64()).is_some_and(|u| u > t)
}

/// Cria a conversa (ou acrescenta o pedido na mesma) e põe na fila do executor.
pub fn pending_error() -> &'static str {
    L!("Aguardando autorização do Hub ou liberação da tarefa.", "Waiting for the Hub or the task to become available.")
}

pub fn fire(app: &App, s: &Value) -> Result<String, String> {
    let event = s["_event"].as_str().map(str::to_owned).unwrap_or_else(|| format!("manual:{}", now()));
    dispatch(app, s, &event)
}

// Uma repetição já aceita avança a agenda, mas não cria outra conversa.
fn dispatch(app: &App, s: &Value, event: &str) -> Result<String, String> {
    use crate::coordination::Decision;
    if automations_paused(app) { return Err(pending_error().into()); }
    if cloud_off(app,s) || (s["botId"].is_string() && s["via"] != "telegram" && bots_paused(app,now())) {
        return fire_local(app,s);
    }
    let lease = match crate::coordination::acquire(app,s,event) {
        Decision::Local => return fire_local(app,s),
        Decision::Duplicate => return Ok(String::new()),
        Decision::Uncertain => return Err(L!("Entrega à fila sem confirmação. Confira o histórico antes de tentar novamente.", "Queue delivery unconfirmed. Check history before retrying.").into()),
        Decision::Pending => return Err(pending_error().into()),
        Decision::Granted(lease) => lease,
    };
    if automations_paused(app) || cloud_off(app,s) || (s["botId"].is_string() && s["via"] != "telegram" && bots_paused(app,now())) {
        lease.abort();
        return Err(pending_error().into());
    }
    if s["reuse"] == true && s["convId"].as_str().is_some_and(crate::jobs::active) {
        lease.abort();
        return Err(pending_error().into());
    }
    let result = fire_local(app,s);
    match &result {
        Ok(cid) if !cid.is_empty() => lease.follow(cid.clone()),
        _ => lease.abort(),
    }
    result
}

fn fire_local(app: &App, s: &Value) -> Result<String, String> {
    if automations_paused(app) {
        return Err(L!("Automações pausadas em Processos.", "Automations paused in Processes.").into());
    }
    let id = s["id"].as_str().ok_or("tarefa sem id")?;
    let name = s["name"].as_str().filter(|n| !n.trim().is_empty()).unwrap_or(L!("Tarefa agendada", "Scheduled task"));
    let prompt = s["prompt"].as_str().unwrap_or("").trim();
    if prompt.is_empty() {
        return Err(L!("A tarefa não tem pedido.", "The task has no request.").into());
    }
    let t = now();
    // robô desligado na versão cloud: pelo Telegram avisa; os gatilhos automáticos (horário, email, vigia) só não acordam
    if cloud_off(app, s) {
        if s["via"].as_str() == Some("telegram") {
            return Err(L!("Este robô está desligado na versão cloud (só roda no studio do PC).", "This bot is turned off in the cloud version (it only runs on the PC studio).").into());
        }
        return Ok(s["convId"].as_str().unwrap_or("").to_string());
    }
    // robôs pausados (página Robôs › Pausar todos): os gatilhos automáticos não acordam; pelo Telegram, sim
    if s["botId"].is_string() && s["via"].as_str() != Some("telegram") && bots_paused(app, t) {
        return Ok(s["convId"].as_str().unwrap_or("").to_string());
    }
    let note = if s["via"].as_str() == Some("telegram") {
        // o usuário mandou pelo Telegram: está no celular, lê a resposta lá
        L!(
            "\n\n(Mensagem do usuário pelo Telegram: ele lê a resposta no celular. Seja curto e direto; não pergunte o que dá para decidir sozinho. Ele não vê o painel do studio: os artefatos que você criar são mandados para ele no Telegram (código como texto, páginas como arquivo), então não diga \"no painel ao lado\".)",
            "\n\n(Message from the user via Telegram: they read the answer on their phone. Be short and direct; don't ask what you can decide yourself. They don't see the studio panel: artifacts you create are sent to them in Telegram (code as text, pages as a file), so don't say \"in the panel on the side\".)"
        )
        .to_string()
    } else if s["wake"].as_str() == Some("wake") {
        L!(
            "\n\n(Retorno que você mesmo marcou com bot_wake. Ninguém está olhando agora: confira o que precisava e diga o que achou. Se ainda não aconteceu, marque outro retorno com bot_wake em vez de esperar.)",
            "\n\n(A wake-up you set yourself with bot_wake. Nobody is watching right now: check what you needed and say what you found. If it hasn't happened yet, set another wake-up with bot_wake instead of waiting.)"
        )
        .to_string()
    } else if s["wake"].as_str() == Some("retry") {
        L!(
            "\n\n(Nova tentativa automática depois de um erro. Ninguém está olhando agora: continue a tarefa de onde parou, sem refazer o que já deu certo, e diga no fim o que fez.)",
            "\n\n(Automatic retry after an error. Nobody is watching right now: continue the task where it stopped, without redoing what already worked, and say at the end what you did.)"
        )
        .to_string()
    } else {
        LF!(
            "\n\n(Tarefa agendada \"{name}\", rodando sozinha: ninguém está olhando agora. Não pergunte; decida o que for preciso e diga no fim o que decidiu.)",
            "\n\n(Scheduled task \"{name}\", running on its own: nobody is watching right now. Do not ask; decide what you need and say at the end what you decided.)"
        )
    };
    let mut content = format!("{prompt}{note}");
    // robô observador: o que o usuário pediu desde a última vez vai no fim do pedido
    if let Some(digest) = observe_digest(app, s) {
        content.push_str(&digest);
    }
    let mut msg = json!({ "role": "user", "content": content, "parts": [{ "t": "text", "v": content }], "refs": if s["refs"].is_array() { s["refs"].clone() } else { json!([]) }, "ts": t, "sched": id, "via": s["via"], "tgMsg": s["tgMsg"], "wake": s["wake"] });
    if let Some(key) = s["probeKey"].as_str() { msg["probeKey"] = json!(key); }
    // mesma conversa de sempre: acrescenta o pedido nela, se ainda existir
    if s["reuse"].as_bool() == Some(true) {
        if let Some(cid) = s["convId"].as_str().filter(|c| crate::uistate::valid_key(&format!("c-{c}"))) {
            if let Some(mut c) = ui_get(app, &format!("c-{cid}")).filter(|c| c["messages"].is_array()) {
                if let Some(a) = c["messages"].as_array_mut() {
                    a.push(msg.clone());
                }
                c["updatedAt"] = json!(t);
                crate::uistate::put(app, &format!("c-{cid}"), t, &c)?;
                crate::jobs::start(app, cid, name, "agenda")?;
                return Ok(cid.to_string());
            }
        }
    }
    let cid = format!("s{:x}{}", t, &id.chars().filter(|c| c.is_ascii_alphanumeric()).take(4).collect::<String>());
    let conv = json!({
        "id": cid, "title": name, "messages": [msg], "createdAt": t, "updatedAt": t, "autoApprove": false,
        "projectId": s["projectId"].as_str(), "personaId": Value::Null, "modelId": s["modelId"].as_str(),
        "think": s["think"].as_str(), "schedId": id,
    });
    crate::uistate::put(app, &format!("c-{cid}"), t, &conv)?;
    // "sempre na mesma conversa": a primeira execução cria e a tarefa passa a apontar para ela
    if s["reuse"].as_bool() == Some(true) {
        let mut list = schedules(app);
        if let Some(x) = list.iter_mut().find(|x| x["id"].as_str() == Some(id)) {
            x["convId"] = json!(cid);
            let _ = crate::uistate::put(app, "schedules", t, &Value::Array(list));
        }
    }
    crate::jobs::start(app, &cid, name, "agenda")?;
    Ok(cid)
}

/// Estado para a interface: última e próxima execução de cada tarefa.
pub fn state(app: &App) -> Value {
    let st = load_state(app);
    let mut out = Map::new();
    for s in schedules(app) {
        let Some(id) = s["id"].as_str() else { continue };
        let e = st.get(id).cloned().unwrap_or(json!({}));
        let next = if s["on"].as_bool() == Some(false) { None } else if e["key"].as_str() == Some(&when_key(&s)) { e["next"].as_u64() } else { next_after(&s, now()) };
        out.insert(id.into(), json!({ "last": e["last"], "lastConv": e["lastConv"], "lastError": e["lastError"], "next": next, "checked": e["checked"], "checks": e["checks"], "success": e["success"], "failures": e["failures"], "outcome": e["outcome"] }));
    }
    Value::Object(out)
}

/// "Rodar agora" e os gatilhos que vêm da interface (tarefa do chat terminada): `extra` vai no fim do pedido.
pub fn run_now(app: &App, id: &str, extra: &str, event: &str) -> Result<Value, String> {
    let mut s = schedules(app).into_iter().find(|s| s["id"].as_str() == Some(id)).ok_or(L!("Tarefa não encontrada.", "Task not found."))?;
    if cloud_off(app, &s) {
        return Err(L!("Este robô está desligado na versão cloud (só roda no studio do PC).", "This bot is turned off in the cloud version (it only runs on the PC studio).").into());
    }
    if !event.is_empty() && event.len() <= 256 {
        s["_event"] = json!(format!("taskdone:{event}"));
    }
    if !extra.trim().is_empty() {
        let p = s["prompt"].as_str().unwrap_or("").trim().to_string();
        s["prompt"] = json!(format!("{p}\n\n{}", extra.trim()));
    }
    fire_and_record(app, &s).map(|cid| json!({ "conv": cid }))
}

/// Quando este processo do studio começou (gatilho "ao ligar o PC": o studio abre com o Windows).
fn started_at() -> u64 {
    static T: std::sync::OnceLock<u64> = std::sync::OnceLock::new();
    *T.get_or_init(now)
}

/// Gatilho "ao ligar o PC": roda uma vez por abertura do studio; com `daily`, só na primeira do dia (local).
fn boot_due(s: &Value, e: &Value, t: u64) -> bool {
    if e["bootAt"].as_u64() == Some(started_at()) {
        return false;
    }
    if s["when"]["daily"].as_bool() == Some(true) {
        let tz = s["when"]["tz"].as_i64().unwrap_or(0).clamp(-14 * 60, 14 * 60);
        let day = |ms: u64| (ms as i64 - tz * 60_000).max(0) as u64 / DAY;
        if e["last"].as_u64().is_some_and(|l| day(l) == day(t)) {
            return false;
        }
    }
    true
}

/// Roda e anota a última execução (botão "rodar agora" e o gatilho de email).
pub fn fire_and_record(app: &App, s: &Value) -> Result<String, String> {
    let id = s["id"].as_str().unwrap_or("");
    let cid = fire(app, s)?;
    if cid.is_empty() { return Ok(cid); }
    let mut st = load_state(app);
    let e = st.entry(id.to_string()).or_insert(json!({}));
    e["last"] = json!(now());
    e["lastConv"] = json!(cid);
    e["lastError"] = Value::Null;
    save_state(app, &st);
    Ok(cid)
}

/* ---------------------------------------------------------------- retornos (bot_wake) e novas tentativas
   Um robô pode marcar a própria volta ("confira daqui a 2 h se o pedido saiu") e, quando a execução falha por
   algo passageiro (API fora, limite, rede), a interface marca uma nova tentativa. Ficam em dados/retornos.json,
   fora da lista "schedules" da interface: uma tela aberta com a lista antiga não apaga um retorno ao salvar. */

/// Retornos pendentes por robô (no máximo; as novas tentativas não contam).
pub const WAKES_PER_BOT: usize = 3;

fn wakes_file(app: &App) -> std::path::PathBuf {
    app.root.join("retornos.json")
}

pub fn wakes(app: &App) -> Vec<Value> {
    std::fs::read(wakes_file(app)).ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok()).and_then(|v| v.as_array().cloned()).unwrap_or_default()
}

fn save_wakes(app: &App, list: &[Value]) {
    let _ = std::fs::write(wakes_file(app), Value::Array(list.to_vec()).to_string());
}

/// Marca um retorno: {bot, conv, name, prompt, at (ms UTC), kind: "wake" | "retry", why}. Devolve o id.
pub fn wake_add(app: &App, v: &Value) -> Result<Value, String> {
    let bot = v["bot"].as_str().filter(|b| !b.is_empty()).ok_or("bot")?;
    let conv = v["conv"].as_str().filter(|c| crate::uistate::valid_key(&format!("c-{c}"))).ok_or("conv")?;
    let prompt = v["prompt"].as_str().map(str::trim).filter(|p| !p.is_empty()).ok_or(L!("O retorno precisa de um pedido.", "The wake-up needs a request."))?;
    let t = now();
    let at = v["at"].as_u64().ok_or("at")?;
    let kind = if v["kind"].as_str() == Some("retry") { "retry" } else { "wake" };
    // de 1 minuto a 30 dias
    let at = at.clamp(t + 60_000, t + 30 * DAY);
    let mut list = wakes(app);
    if kind == "retry" {
        // uma nova tentativa por robô: a mais nova vale
        list.retain(|w| !(w["bot"].as_str() == Some(bot) && w["kind"].as_str() == Some("retry")));
    } else if list.iter().filter(|w| w["bot"].as_str() == Some(bot) && w["kind"].as_str() != Some("retry")).count() >= WAKES_PER_BOT {
        return Err(LF!("Já há {WAKES_PER_BOT} retornos marcados para este robô. Cancele um (bot_wake action cancel) ou espere.", "There are already {WAKES_PER_BOT} wake-ups set for this bot. Cancel one (bot_wake action cancel) or wait."));
    }
    let id = format!("w{:x}", t);
    let name = v["name"].as_str().unwrap_or("").chars().take(80).collect::<String>();
    let why = v["why"].as_str().unwrap_or("").chars().take(300).collect::<String>();
    list.push(json!({ "id": id, "bot": bot, "conv": conv, "name": name, "prompt": prompt.chars().take(4000).collect::<String>(), "at": at, "kind": kind, "why": why, "created": t, "n": v["n"].as_u64().unwrap_or(0) }));
    save_wakes(app, &list);
    Ok(json!({ "id": id, "at": at }))
}

/// Cancela por id (ou todos os de um robô, com `bot`; `kind` restringe a "wake" ou "retry").
pub fn wake_cancel(app: &App, v: &Value) -> usize {
    let mut list = wakes(app);
    let before = list.len();
    let id = v["id"].as_str().unwrap_or("");
    let bot = v["bot"].as_str().unwrap_or("");
    let kind = v["kind"].as_str().unwrap_or("");
    list.retain(|w| {
        let hit = if !id.is_empty() { w["id"].as_str() == Some(id) } else { !bot.is_empty() && w["bot"].as_str() == Some(bot) && (kind.is_empty() || w["kind"].as_str() == Some(kind)) };
        !hit
    });
    let n = before - list.len();
    if n > 0 {
        save_wakes(app, &list);
    }
    n
}

/// Os retornos que venceram viram um pedido na conversa do robô. Se ela estiver rodando, espera a próxima passada
/// (até 6 h; depois desiste e avisa).
fn wake_ready(w: &Value, t: u64, paused: bool) -> bool {
    !paused && t >= w["at"].as_u64().unwrap_or(0)
}

fn tick_wakes(app: &App, t: u64, errors: &mut Vec<(String, String)>) {
    let list = wakes(app);
    if list.is_empty() {
        return;
    }
    let mut keep = vec![];
    let mut changed = false;
    let paused = bots_paused(app, t);
    for w in list {
        let at = w["at"].as_u64().unwrap_or(0);
        if !wake_ready(&w, t, paused) {
            keep.push(w);
            continue;
        }
        // a conversa do robô sumiu (robô apagado): o retorno sai sem criar conversa solta
        if ui_get(app, &format!("c-{}", w["conv"].as_str().unwrap_or(""))).is_none() {
            changed = true;
            continue;
        }
        let s = json!({ "id": w["id"], "name": w["name"], "prompt": w["prompt"], "reuse": true, "convId": w["conv"], "botId": w["bot"], "wake": w["kind"] });
        match dispatch(app, &s, &format!("wake:{at}")) {
            Ok(_) => changed = true,
            Err(err) => {
                if err == pending_error() || automations_paused(app) || t - at < 6 * 3_600_000 && err.contains(L!("já está rodando", "already running")) {
                    keep.push(w);
                } else {
                    changed = true;
                    errors.push((w["name"].as_str().unwrap_or("").to_string(), err));
                }
            }
        }
    }
    if changed {
        save_wakes(app, &keep);
    }
}

/// Uma passada: roda o que venceu e recalcula as próximas.
fn tick(app: &App) -> Vec<(String, String)> {
    // Não consumir horários, retornos ou tentativas durante a pausa.
    if automations_paused(app) { return vec![]; }
    let mut st = load_state(app);
    let list = schedules(app);
    let t = now();
    let mut changed = false;
    let mut errors = vec![];
    tick_wakes(app, t, &mut errors);
    let mut probes = Vec::new();
    for s in &list {
        let Some(id) = s["id"].as_str() else { continue };
        if s["on"].as_bool() == Some(false) {
            continue;
        }
        let e = st.entry(id.to_string()).or_insert(json!({}));
        // ao ligar o PC: um minuto depois de o studio abrir (o executor e a rede já subiram)
        if s["when"]["kind"].as_str() == Some("boot") {
            if t >= started_at() + 60_000 && boot_due(s, e, t) {
                let slot = if s["when"]["daily"] == true {
                    let tz = s["when"]["tz"].as_i64().unwrap_or(0).clamp(-840,840);
                    (t as i64 - tz * 60_000).max(0) as u64 / DAY
                } else { started_at() };
                let result = dispatch(app,s,&format!("boot:{slot}"));
                if matches!(&result, Err(err) if err == pending_error()) {
                    e["lastError"] = json!(pending_error());
                    changed = true;
                    continue;
                }
                e["bootAt"] = json!(started_at());
                match result {
                    Ok(cid) if cid.is_empty() => { e["lastError"] = Value::Null; }
                    Ok(cid) => {
                        e["lastConv"] = json!(cid);
                        e["lastError"] = Value::Null;
                    }
                    Err(err) => {
                        e["lastError"] = json!(err);
                        errors.push((s["name"].as_str().unwrap_or("").to_string(), err));
                    }
                }
                e["last"] = json!(t);
                changed = true;
            }
            continue;
        }
        let key = when_key(s);
        // nova ou com o horário mudado: só marca a próxima (não roda na hora de salvar)
        if e["key"].as_str() != Some(&key) {
            if e["probe"] != s["probe"] { *e = json!({"probe": s["probe"]}); }
            e["key"] = json!(key);
            e["next"] = json!(next_after(s, t));
            changed = true;
            continue;
        }
        let Some(next) = e["next"].as_u64() else { continue };
        if t < next {
            continue;
        }
        if s["botId"].is_string() && s["probe"].is_object() {
            e["next"] = json!(next_after(s, t));
            changed = true;
            if !bots_paused(app, t) && !cloud_off(app, s) && !s["convId"].as_str().is_some_and(crate::jobs::active) { probes.push((s.clone(),next)); }
            continue;
        }
        // venceu (ou venceu enquanto o PC estava desligado): roda uma vez e marca a próxima a partir de agora
        match dispatch(app, s, &format!("time:{next}")) {
            Err(err) if err == pending_error() => {
                e["lastError"] = json!(err);
                changed = true;
                continue;
            }
            Ok(cid) if cid.is_empty() => {
                e["lastError"] = Value::Null;
                e["next"] = json!(next_after(s, t));
                changed = true;
                continue;
            }
            Ok(cid) => {
                e["lastConv"] = json!(cid);
                e["lastError"] = Value::Null;
            }
            Err(err) => {
                e["lastError"] = json!(err);
                errors.push((s["name"].as_str().unwrap_or("").to_string(), err));
            }
        }
        e["last"] = json!(t);
        e["next"] = json!(next_after(s, t));
        changed = true;
    }
    if !probes.is_empty() {
        // O tick já roda fora do executor assíncrono. As consultas vencidas correm juntas.
        let readings = tokio::runtime::Handle::current().block_on(async {
            let mut tasks = tokio::task::JoinSet::new();
            for (schedule,due) in probes {
                tasks.spawn(async move {
                    let result = probe::check(&schedule["probe"]).await;
                    (schedule, due, result)
                });
            }
            let mut results = Vec::new();
            while let Some(result) = tasks.join_next().await {
                if let Ok(reading) = result { results.push(reading); }
            }
            results
        });
        let active = schedules(app);
        for (s, due, result) in readings {
            if automations_paused(app) || bots_paused(app, now()) || !active.contains(&s) || cloud_off(app, &s) { continue; }
            let Some(e) = s["id"].as_str().and_then(|id| st.get_mut(id)) else { continue };
            e["checks"] = json!(e["checks"].as_u64().unwrap_or(0) + 1);
            e["checked"] = json!(t);
            if let Some(cid) = s["convId"].as_str() {
                if crate::jobs::active(cid) { continue; }
                // Só deduplicar após a resposta, nunca ao enfileirar um trabalho que ainda pode falhar.
                if let Some(key) = e["pending"].as_str() {
                    if ui_get(app, &format!("c-{cid}")).is_some_and(|c| c["botProbeAck"] == key) {
                        e["fingerprint"] = json!(key);
                    }
                    e["pending"] = Value::Null;
                }
            }
            let attempt = result.and_then(|value| {
                let changed = probe::should_run(&value, e["fingerprint"].as_str());
                e["outcome"] = json!(if value == "browser" { "browser" } else if changed { "changed" } else { "quiet" });
                if changed {
                    let mut request = s.clone();
                    if value != "browser" { request["probeKey"] = json!(value); }
                    let cid = dispatch(app, &request, &format!("time:{due}"))?;
                    if cid.is_empty() { return Ok(()); }
                    e["lastConv"] = json!(cid);
                    e["last"] = json!(t);
                    if value != "browser" { e["pending"] = json!(value); }
                }
                Ok(())
            });
            match attempt {
                Ok(()) => {
                    e["success"] = json!(t);
                    e["lastError"] = Value::Null;
                    e["failures"] = json!(0);
                }
                Err(err) if err == pending_error() => {
                    e["next"] = json!(due);
                    e["lastError"] = json!(err);
                }
                Err(err) => {
                    let failures = e["failures"].as_u64().unwrap_or(0) + 1;
                    e["failures"] = json!(failures);
                    e["lastError"] = json!(err);
                    if failures == 3 { errors.push((s["name"].as_str().unwrap_or("").to_owned(), err)); }
                }
            }
        }
    }
    // tarefas apagadas saem do estado
    let ids: std::collections::HashSet<&str> = list.iter().filter_map(|s| s["id"].as_str()).collect();
    let before = st.len();
    st.retain(|k, _| ids.contains(k.as_str()));
    if changed || st.len() != before {
        save_state(app, &st);
    }
    errors
}

pub async fn run(app: Arc<App>) {
    // espera o studio subir (o executor precisa da porta)
    tokio::time::sleep(Duration::from_secs(20)).await;
    loop {
        let a = app.clone();
        let errors = tokio::task::spawn_blocking(move || tick(&a)).await.unwrap_or_default();
        for (name, err) in errors {
            crate::cloud::notify(&app, &LF!("A tarefa agendada não rodou: {name}", "The scheduled task didn't run: {name}"), &err, "/").await;
        }
        tokio::time::sleep(Duration::from_secs(30)).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // 20/11/2026 03:00 em Brasília = 06:00 UTC (sexta-feira)
    const T: u64 = 1_795_154_400_000;

    #[test]
    fn pausa_preserva_retorno_e_tentativa() {
        for kind in ["wake", "retry"] {
            let w = json!({"kind":kind, "at":T});
            assert!(!wake_ready(&w, T - 1, false));
            assert!(!wake_ready(&w, T + 1, true));
            assert!(wake_ready(&w, T + 1, false));
        }
    }

    #[test]
    fn todo_dia_no_horario_local() {
        let s = json!({"when": {"kind": "daily", "time": "08:00", "tz": 180}});
        // 08:00 em Brasília = 11:00 UTC do mesmo dia
        assert_eq!(next_after(&s, T), Some(T + 5 * 3_600_000));
        // depois das 8h: amanhã
        assert_eq!(next_after(&s, T + 6 * 3_600_000), Some(T + 5 * 3_600_000 + DAY));
    }

    #[test]
    fn dias_da_semana() {
        // só segunda (1): sexta 03:00 → segunda 08:00 = 3 dias depois
        let s = json!({"when": {"kind": "weekly", "time": "08:00", "days": [1], "tz": 180}});
        assert_eq!(next_after(&s, T), Some(T + 5 * 3_600_000 + 3 * DAY));
        let vazio = json!({"when": {"kind": "weekly", "time": "08:00", "days": [], "tz": 180}});
        assert_eq!(next_after(&vazio, T), None);
    }

    #[test]
    fn a_cada_horas_e_uma_vez() {
        let minutes = json!({"when": {"kind":"minutes","every":5,"from":T}});
        assert_eq!(next_after(&minutes, T + 320_000), Some(T + 600_000));
        let s = json!({"when": {"kind": "hours", "every": 6, "from": T}});
        assert_eq!(next_after(&s, T + 1), Some(T + 6 * 3_600_000));
        let o = json!({"when": {"kind": "once", "at": T + 100}});
        assert_eq!(next_after(&o, T), Some(T + 100));
        assert_eq!(next_after(&o, T + 200), None);
    }

    #[test]
    fn nada_novo_nao_vai_ao_chefe() {
        assert!(no_news("Nada novo."));
        assert!(no_news("**Sem novidades** hoje"));
        assert!(no_news("Nothing new."));
        assert!(!no_news("Nota fiscal do mercado: R$ 45,88"));
    }

    #[test]
    fn resposta_sem_raciocinio() {
        assert_eq!(answer_text(&json!({"content": "<think>pensando\nmuito</think>Aqui   está\no  resumo"})), "Aqui está o resumo");
        assert_eq!(answer_text(&json!({"content": "<think>sem fim"})), "");
    }

    #[test]
    fn ao_ligar_o_pc() {
        let s = json!({"when": {"kind": "boot", "tz": 180}});
        assert_eq!(next_after(&s, T), None);
        // nunca rodou nesta abertura: roda
        assert!(boot_due(&s, &json!({}), T));
        // já rodou nesta abertura: não
        assert!(!boot_due(&s, &json!({"bootAt": started_at()}), T));
        // "só a primeira do dia": rodou hoje (outra abertura) não roda; ontem, roda
        let d = json!({"when": {"kind": "boot", "tz": 180, "daily": true}});
        assert!(!boot_due(&d, &json!({"bootAt": 1, "last": T - 3_600_000}), T));
        assert!(boot_due(&d, &json!({"bootAt": 1, "last": T - DAY}), T));
    }

    #[test]
    fn observador_formata_data() {
        // T = 20/11/2026 06:00 UTC = 03:00 em Brasília
        assert_eq!(fmt_when(T, 180), "20/11 03:00");
        assert_eq!(fmt_when(T, 0), "20/11 06:00");
        assert_eq!(fmt_when(T + 25 * 3_600_000, 180), "21/11 04:00");
    }
}
