//! APIs externas compatíveis com OpenAI (Groq, Gemini, Cerebras, OpenRouter, outro llama-server...).
//! A interface manda o pedido para /remote/v1/chat/completions?p=<provedor>; aqui entram o endereço, a chave
//! e o modelo daquele provedor (config.json), e saem os campos que só o llama.cpp entende. A chave nunca vai
//! para a página.

use axum::body::{Body, Bytes};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::{json, Value};
use std::time::Duration;

use crate::app::{ApiProvider, App};

/// Campos do llama.cpp que outros servidores recusam.
const LLAMA_ONLY: &[&str] = &["id_slot", "cache_prompt", "return_progress", "chat_template_kwargs", "reasoning_budget", "reasoning_budget_tokens", "reasoning_budget_message", "n_probs", "samplers", "timings_per_token", "_fixed", "_remote"];

fn err(status: StatusCode, msg: String) -> Response {
    (status, Json(json!({ "error": { "message": msg } }))).into_response()
}

/// Só o NVIDIA NIM (id "nvidia") tem limite de plano.
pub(crate) fn is_nim(c: &ApiProvider) -> bool {
    c.id.trim().eq_ignore_ascii_case("nvidia") || c.base.to_ascii_lowercase().contains("integrate.api.nvidia.com")
}

/// Falha no envio: limite de plano (por minuto ou por dia) ou erro de rede.
enum SendErr {
    /// Segundos para esperar antes de tentar de novo.
    Limit(u64, String),
    /// O provedor recusou com 429 (segundos, quem, o que ele disse).
    Refused(u64, String, String),
    /// Acabou o limite do dia (o número é o limite).
    Daily(u32, String),
    Net(reqwest::Error),
}

impl SendErr {
    fn msg(self) -> String {
        match self {
            SendErr::Limit(s, n) => LF!("Limite de pedidos por minuto de {n}: fila cheia. Tente de novo em {s}s.", "{n} requests-per-minute limit: queue full. Retry in {s}s."),
            SendErr::Daily(d, n) => LF!("{n} já fez os {d} pedidos do dia (o limite renova à meia-noite UTC).", "{n} already made its {d} requests for today (the limit resets at midnight UTC)."),
            SendErr::Refused(s, n, why) => LF!("{n} recusou o pedido (429{}). Tente de novo em {s}s.", "{n} refused the request (429{}). Retry in {s}s.", if why.is_empty() { String::new() } else { format!(": {why}") }),
            SendErr::Net(e) => chain(e),
        }
    }
    fn wait(&self) -> Option<u64> {
        match self {
            SendErr::Limit(s, _) | SendErr::Refused(s, _, _) => Some(*s),
            SendErr::Daily(..) => Some(3600),
            SendErr::Net(_) => None,
        }
    }
}

/// O corpo da resposta repassado à interface. Se a conexão com a API cai no meio, em vez de cortar (o
/// navegador mostra só "network error"), manda um último evento com o erro explicado e fecha direito; a
/// interface tenta de novo sozinha.
pub(crate) fn safe_stream(resp: reqwest::Response, who: String) -> impl futures_util::Stream<Item = Result<bytes::Bytes, std::convert::Infallible>> {
    use futures_util::StreamExt;
    let mut failed = false;
    resp.bytes_stream().filter_map(move |r| {
        let out = match r {
            _ if failed => None,
            Ok(b) => Some(Ok(b)),
            Err(e) => {
                failed = true;
                let why = if e.is_timeout() { L!("ficou 3 minutos sem mandar nada", "sent nothing for 3 minutes").to_string() } else { chain(e) };
                let msg = LF!("A conexão com {who} caiu no meio da resposta ({why}).", "The connection to {who} dropped mid-answer ({why}).");
                Some(Ok(bytes::Bytes::from(format!("\n\ndata: {}\n\n", json!({ "error": { "message": msg, "type": "stream_cut" } })))))
            }
        };
        std::future::ready(out)
    })
}

fn label(c: &ApiProvider) -> String {
    if is_nim(c) { "NVIDIA NIM".into() } else if !c.name.trim().is_empty() { c.name.trim().to_string() } else { c.id.clone() }
}

/// Contexto usado quando o provedor não informa o dele (a maioria dos modelos de API tem 128k ou mais).
pub const DEFAULT_CONTEXT: u32 = 131_072;

pub fn context_of(p: &ApiProvider) -> u32 {
    if p.context >= 1024 { p.context } else { DEFAULT_CONTEXT }
}

pub fn ready(p: &ApiProvider) -> bool {
    // a Cloudflare vem com "ID_DA_CONTA" no endereço até o usuário pôr o ID da conta
    !p.base.trim().is_empty() && !p.model.trim().is_empty() && !p.base.contains("ID_DA_CONTA")
}

/// O provedor pedido (ou o primeiro, se não vier id).
fn provider(app: &App, id: &str) -> Option<ApiProvider> {
    let c = app.cfg();
    c.api_providers.iter().find(|p| id.is_empty() || p.id == id).cloned()
}

/// Lista para a interface, sem as chaves.
pub fn public(app: &App) -> Value {
    json!(app.cfg().api_providers.iter().map(|p| json!({

        "id": p.id,
        "name": p.name,
        "base": p.base,

        "model": p.model,

        "fallbackModel": p.fallback_model,
        "retries": p.retries,
        "context": context_of(p),
        "contextSet": p.context >= 1024,
        "vision": p.vision,
        "nim": is_nim(p),
        "rpm": p.rpm,
        "rpd": p.rpd,
        "preserveThinking": p.preserve_thinking,
        "limited": crate::limits::rule(&app.cfg(), p).is_some(),

        "params": p.params,
        "thinkParams": p.think_params,
        "efforts": effort_vocab(app, p),
        "hasKey": !p.key.trim().is_empty() || !pool(p).is_empty(),
        "rotate": p.rotate,
        "keys": rot_public(p),
        "ready": ready(p)
    })).collect::<Vec<_>>())
}

/// Cliente próprio para a internet: respeita proxy do sistema (o
/// de app.http é só para o llama-server
/// local, sem proxy) e larga conexões paradas antes que o provedor
/// as feche.
fn client() -> &'static reqwest::Client {
    static C: std::sync::OnceLock<reqwest::Client> =
    std::sync::OnceLock::new();
    C.get_or_init(|| {
        reqwest::Client::builder()

            .pool_idle_timeout(Duration::from_secs(8))
            .pool_max_idle_per_host(2)
            .tcp_keepalive(Duration::from_secs(20))
            .connect_timeout(Duration::from_secs(15))
            // tempo sem chegar nada (não o total): modelos que pensam muito ou respostas longas passavam dos
            // 5 minutos e a conexão era cortada no meio ("network error")
            .read_timeout(Duration::from_secs(180))
            .build()
            .expect("cliente das APIs externas")
    })
}
/// `side`: pedido que não é a conversa (explorador, auditor, tarefa de fundo); na fila do NIM ele cede a vez.
async fn send_with_retries(app: &App, c: &ApiProvider, model: &str, body_str: &str, max_retries: u32, side: bool, rotating: bool) -> Result<reqwest::Response, SendErr> {
    let mut attempt = 0u32;
    let limited = crate::limits::rule(&app.cfg(), c).is_some();

    loop {
        // este modelo levou 429 há pouco: espera ele (os outros modelos da mesma conta seguem normais)
        if limited {
            let w = app.limits.model_wait(app, c, model);
            if !w.is_zero() {
                // com rotação, outra chave pode estar livre: não espera esta
                if rotating || (side && w.as_secs() > 20) {
                    return Err(SendErr::Limit(w.as_secs() + 1, label(c)));
                }
                tokio::time::sleep(w).await;
            }
        }
        // sem limite configurado, mas a própria API disse que os pedidos acabaram até zerar: espera em vez de levar 429
        if !limited {
            let w = app.limits.header_wait(c);
            if !w.is_zero() {
                if rotating {
                    return Err(SendErr::Limit(w.as_secs() + 1, label(c)));
                }
                tokio::time::sleep(w).await;
            }
        }
        // API com limite (NIM ou configurado): espera uma vaga na janela de 60 s em vez de bater no limite
        // (as novas tentativas também contam); o limite do dia recusa na hora
        if limited {
            match app.limits.acquire(app, c, side, !rotating).await {
                Ok(()) => {}
                Err(crate::limits::Deny::Wait(w)) => return Err(SendErr::Limit(w, label(c))),
                Err(crate::limits::Deny::Daily(d)) => return Err(SendErr::Daily(d, label(c))),
            }
        }
        let mut rb = client()
            .post(endpoint(&c.base, "chat/completions"))
            .timeout(Duration::from_secs(45 * 60))
            .header("Content-Type", "application/json")
            .header("User-Agent", concat!("llama-studio/", env!("CARGO_PKG_VERSION")));
        if !c.key.trim().is_empty() {
            rb = rb.bearer_auth(c.key.trim());
        }

        if c.base.contains("openrouter.ai") {
            rb = rb.header("X-Title", "Llama Studio");
        }
        // OpenCode Go: sem uma sessão estável por conversa a API recusa (400 "missing x-opencode-session")
        if needs_session(c) && !c.session.is_empty() {
            rb = rb.header("x-opencode-session", c.session.as_str());
        }

        let res = rb.body(body_str.to_string()).send().await;
        // o medidor da conversa: conta o pedido e lê os cabeçalhos de limite (com ou sem limite configurado)
        if let Ok(r) = &res {
            app.limits.observe(c, r.status().as_u16(), r.headers());
        }
        match res {

            Err(e) if (e.is_connect() || e.is_request() || e.is_timeout()) && attempt < max_retries => {
                attempt += 1;
                let delay = std::cmp::min(400 * attempt as u64, 2000);
                tokio::time::sleep(Duration::from_millis(delay)).await;
            }

            // a API recusou mesmo com a fila (outro programa na mesma chave): fecha a porta pelo tempo que ela
            // pedir; a próxima tentativa espera na fila em vez de insistir e gastar mais pedidos
            // a API recusou com 429 mesmo com a fila: é o modelo (sobrecarregado no provedor, cota própria) ou a conta
            // (outro programa na mesma chave). Bloqueia só esse modelo pelo tempo pedido e guarda o motivo para o
            // medidor mostrar; a próxima tentativa espera em vez de insistir e gastar mais pedidos
            Ok(r) if limited && r.status().as_u16() == 429 => {
                let secs = r.headers().get("retry-after").and_then(|v| v.to_str().ok()).and_then(|v| v.trim().parse::<u64>().ok()).unwrap_or(15);
                let body = r.text().await.unwrap_or_default();
                let why = serde_json::from_str::<Value>(&body).ok()
                    .and_then(|v| v["error"]["message"].as_str().or(v["detail"].as_str()).or(v["message"].as_str()).or(v["title"].as_str()).map(str::to_string))
                    .unwrap_or_else(|| body.chars().take(200).collect());
                let why: String = why.trim().chars().take(200).collect();
                app.limits.refused(app, c, model, secs, &why);
                if rotating || attempt >= max_retries.max(1) {
                    return Err(SendErr::Refused(secs, format!("{} ({model})", label(c)), why));
                }
                attempt += 1;
            }

            // com rotação, 429 é com a próxima chave (não insiste nesta)
            Ok(r) if rotating && r.status().as_u16() == 429 => return Ok(r),
            Ok(r) if matches!(r.status().as_u16(), 429 | 500 | 502 | 503 | 529) && attempt < max_retries => {
                attempt += 1;
                let delay = std::cmp::min(1000 * attempt as u64, 3000);
                tokio::time::sleep(Duration::from_millis(delay)).await;
            }

            other => return other.map_err(SendErr::Net),
        }
    }
}
/// Envia um prompt em texto para a API configurada e retorna a string de resposta
pub async fn call_provider_direct(app: &App, provider_id: &str, prompt: &str) -> Result<String, String> {
    let Some(c) = provider(app, provider_id).filter(ready) else {
        return Err("API externa não configurada.".into());
    };

    let body = json!({
        "model": c.model.trim(),
        "messages": [{ "role": "user", "content": prompt }]
    });

    let max_retries = c.retries.unwrap_or(1).min(10);
    let sent = send_with_retries(app, &c, c.model.trim(), &body.to_string(), max_retries, true, false).await;

    match sent {
        Ok(resp) => {
            let bytes = resp.bytes().await.map_err(|e| chain(e))?;
            let json_resp: Value = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
            if let Some(content) = json_resp["choices"][0]["message"]["content"].as_str() {
                Ok(content.to_string())
            } else {
                Err(format!("Resposta inesperada: {}", json_resp))
            }
        }
        Err(e) => Err(e.msg()),
    }
}
/// O erro com as causas (o "error sending request" sozinho não diz se foi DNS, TLS, conexão recusada...).
fn chain(e: reqwest::Error) -> String {
    let e = e.without_url();
    let mut out = e.to_string();
    let mut src = std::error::Error::source(&e);
    while let Some(s) = src {
        let t = s.to_string();
        if !out.contains(&t) {
            out.push_str(": ");
            out.push_str(&t);
        }
        src = s.source();
    }
    out
}

/// APIs que pedem o cabeçalho de sessão (OpenCode Go e Zen). Para as outras a conversa não sai daqui.
fn needs_session(c: &ApiProvider) -> bool {
    c.base.contains("opencode.ai")
}

/// Pedido sem a conversa (explorador, tarefa de fundo): a sessão sai das primeiras mensagens, que não mudam entre
/// os passos do mesmo subagente, então ele mantém a mesma sessão do começo ao fim.
fn session_of(o: &serde_json::Map<String, Value>) -> String {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    for m in o.get("messages").and_then(Value::as_array).map(|a| &a[..a.len().min(2)]).unwrap_or(&[]) {
        m["role"].as_str().unwrap_or("").hash(&mut h);
        m["content"].to_string().hash(&mut h);
    }
    format!("ls-{:016x}", h.finish())
}

fn endpoint(base: &str, path: &str) -> String {
    format!("{}/{}", base.trim().trim_end_matches('/'), path)
}

fn apply_think(o: &mut serde_json::Map<String, Value>, c: &ApiProvider, mode: Option<&str>, effort: Option<&str>) {
    let Some(mode) = mode.filter(|m| matches!(*m, "on" | "off" | "eco")) else { return };
    // O botão da conversa tem prioridade sobre o esforço fixo do provedor.
    o.remove("reasoning_effort");
    if let Some(fields) = c.think_params.get(mode) {
        for (k, val) in fields {
            if !matches!(k.as_str(), "model" | "messages" | "tools" | "stream" | "stream_options") {
                o.insert(k.clone(), val.clone());
            }
        }
    } else {
        let effort = match mode {
            "on" => effort.filter(|e| effort_pos(e).is_some_and(|p| p > 0)).unwrap_or("high"),
            "eco" => "low",
            _ => "none",
        };
        o.insert("reasoning_effort".into(), json!(effort));
    }
}

pub async fn chat(app: &App, id: &str, body: Bytes, side: bool) -> Response {

    let Some(mut c) = provider(app, id).filter(ready) else {
        return err(StatusCode::BAD_REQUEST, L!("Essa API externa não está configurada.", "That external API is not configured.").into());
    };

    let Ok(mut v) = serde_json::from_slice::<Value>(&body) else {
        return err(StatusCode::BAD_REQUEST, L!("Pedido inválido.", "Invalid request.").into());
    };

    if let Some(o) = v.as_object_mut() {
        let think = o.remove("_think").and_then(|v| v.as_str().map(str::to_string));
        c.session = o.remove("_session").and_then(|v| v.as_str().map(str::to_string)).unwrap_or_default();
        if c.session.is_empty() && needs_session(&c) {
            c.session = session_of(o);
        }
        let effort = o.remove("_effort").and_then(|v| v.as_str().map(str::to_string));
        for k in LLAMA_ONLY {
            o.remove(*k);
        }

        // parâmetros escolhidos para este provedor: valem por cima dos do studio (menos os que definem o pedido)
        // se o botão da conversa já mandou reasoning_effort/reasoning_tokens, respeita (override por conversa)
        for (k, val) in &c.params {
            if !matches!(k.as_str(), "model" | "messages" | "tools" | "stream" | "stream_options")
                && !(matches!(k.as_str(), "reasoning_effort" | "reasoning_tokens") && o.contains_key(k))
            {
                o.insert(k.clone(), val.clone());
            }
        }
        apply_think(o, &c, think.as_deref(), effort.as_deref());

        if o.get("stream").and_then(Value::as_bool).unwrap_or(false) {
            // o uso de tokens chega no último pedaço

            o.insert("stream_options".into(), json!({ "include_usage": true }));
        }
    }

    let prep_body = |m_name: &str| -> String {
        let mut v_clone = v.clone();

        if let Some(o) = v_clone.as_object_mut() {
            o.insert("model".into(), json!(m_name.trim()));
        }
        v_clone.to_string()
    };

    let max_retries = c.retries.unwrap_or(1).min(10);
    // rotação de chaves: tenta a chave da vez; se ela acabou, marca e passa na hora para a próxima
    let keys = pool(&c);
    if keys.len() > 1 {
        // a chave com mais vagas livres primeiro (as 3 contas trabalham juntas, nenhuma fica no limite à toa)
        let order = rot_order_by(&c, &keys, &|k| app.limits.free_now(app, &ApiProvider { key: k.to_string(), ..c.clone() }));
        let n = keys.len();
        let mut last_err: Option<Response> = None;
        for (pos, (i, key)) in order.iter().enumerate() {
            let ck = ApiProvider { key: key.clone(), ..c.clone() };
            let last = pos + 1 == order.len();
            let (sent, used_fb) = attempt(app, &ck, &prep_body, max_retries, side, !last).await;
            match exhausted(sent).await {
                Outcome::Ok(resp) => {
                    rot_ok(&c, *i);
                    return respond(resp, &c, used_fb, Some((*i + 1, n)));
                }
                Outcome::Spent(secs, why, fallback) => {
                    rot_block(&c, key, secs, &why);
                    last_err = Some(fallback);
                }
                Outcome::Fail(resp) => return resp,
            }
        }
        return last_err.unwrap_or_else(|| err(StatusCode::TOO_MANY_REQUESTS, LF!("Todas as {n} chaves de {} estão esgotadas.", "All {n} keys of {} are exhausted.", label(&c))));
    }
    let (sent, used_fallback) = attempt(app, &c, &prep_body, max_retries, side, false).await;
    match sent {
        Ok(resp) => respond(resp, &c, used_fallback, None),
        Err(e) => send_err(e),
    }
}

/* ---- esforço de raciocínio: uma escala só, traduzida para cada modelo ----
   Cada modelo aceita um conjunto de nomes: uns vão de "minimal" a "high", outros têm "xhigh" e "max", outros
   escrevem "minimum" ou "maximum", e quase nenhum aceita todos. O studio pensa numa escala só (nenhum, mínimo,
   baixo, médio, alto, muito alto, máximo) e manda o nome canônico. Quando o modelo recusa e diz o que aceita
   ("Supported values: [...]"), o studio guarda essa lista (por endereço e modelo, em esforcos.json) e daí em
   diante manda sempre o valor aceito mais próximo, escrito do jeito do modelo. Recusa sem lista: tenta o vizinho
   e lembra só aquele valor. */
static EFFORT_FIX: std::sync::LazyLock<std::sync::Mutex<std::collections::HashMap<String, String>>> = std::sync::LazyLock::new(Default::default);
static EFFORT_VOCAB: std::sync::LazyLock<std::sync::Mutex<Option<std::collections::HashMap<String, Vec<String>>>>> = std::sync::LazyLock::new(Default::default);
const EFFORT_SCALE: [&str; 7] = ["none", "minimal", "low", "medium", "high", "xhigh", "max"];

/// Posição na escala (0 nenhum … 6 máximo), aceitando os nomes que cada provedor usa.
pub fn effort_pos(v: &str) -> Option<usize> {
    let k: String = v.trim().to_lowercase().chars().filter(|c| c.is_ascii_alphanumeric()).collect();
    Some(match k.as_str() {
        "none" | "off" | "disabled" | "disable" | "zero" => 0,
        "minimal" | "minimum" | "min" | "lowest" => 1,
        "low" => 2,
        "medium" | "med" | "mid" | "moderate" | "default" | "normal" => 3,
        "high" => 4,
        "xhigh" | "extrahigh" | "veryhigh" | "higher" | "ultra" => 5,
        "max" | "maximum" | "highest" => 6,
        _ => return None,
    })
}

fn effort_model_key(c: &ApiProvider, model: &str) -> String {
    format!("{}|{}", c.base.trim(), model.trim())
}
fn effort_key(c: &ApiProvider, model: &str, value: &str) -> String {
    format!("{}|{}", effort_model_key(c, model), value)
}
fn vocab_file(app: &App) -> std::path::PathBuf {
    app.root.join("esforcos.json")
}
fn vocab_with<R>(app: &App, f: impl FnOnce(&mut std::collections::HashMap<String, Vec<String>>) -> R) -> R {
    let mut g = EFFORT_VOCAB.lock().unwrap_or_else(|e| e.into_inner());
    let m = g.get_or_insert_with(|| std::fs::read_to_string(vocab_file(app)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default());
    f(m)
}
/// Os valores que este modelo aceita, se o studio já aprendeu.
pub fn effort_vocab(app: &App, c: &ApiProvider) -> Vec<String> {
    vocab_with(app, |m| m.get(&effort_model_key(c, c.model.trim())).cloned().unwrap_or_default())
}
fn learn_vocab(app: &App, c: &ApiProvider, model: &str, list: Vec<String>) {
    let snapshot = vocab_with(app, |m| {
        m.insert(effort_model_key(c, model), list);
        serde_json::to_string(m).unwrap_or_default()
    });
    let _ = std::fs::write(vocab_file(app), snapshot);
}
/// O valor aceito mais próximo do pedido (empate: o menor), escrito como o modelo escreve.
pub fn effort_closest(want: &str, accepted: &[String]) -> Option<String> {
    let at = effort_pos(want)?;
    accepted.iter().filter_map(|v| Some((effort_pos(v)?, v))).min_by_key(|(p, _)| (p.abs_diff(at), *p)).map(|(_, v)| v.clone())
}

/// O reasoning_effort do corpo (se houver).
fn body_effort(body: &str) -> Option<String> {
    serde_json::from_str::<Value>(body).ok()?.get("reasoning_effort")?.as_str().map(str::to_string)
}
fn set_effort(body: &str, value: &str) -> String {
    match serde_json::from_str::<Value>(body) {
        Ok(mut v) => {
            v["reasoning_effort"] = json!(value);
            v.to_string()
        }
        Err(_) => body.to_string(),
    }
}
/// A lista "Supported values: [...]" (ou "Allowed values", "must be one of") de uma recusa por causa do esforço.
fn effort_supported(text: &str) -> Option<Vec<String>> {
    let low = text.to_lowercase();
    if !low.contains("reasoning_effort") && !low.contains("reasoning effort") && !low.contains("reasoning.effort") {
        return None;
    }
    let i = ["supported values", "allowed values", "valid values", "one of", "expected"].iter().filter_map(|k| low.find(k)).min()?;
    // fatia no texto original (para manter a grafia), a não ser que minúsculas mudem os tamanhos
    let rest = if low.len() == text.len() { &text[i..] } else { &low[i..] };
    let (a, close) = rest.char_indices().find_map(|(j, ch)| match ch {
        '[' => Some((j, ']')),
        '(' => Some((j, ')')),
        '{' => Some((j, '}')),
        _ => None,
    })?;
    let b = rest[a + 1..].find(close)? + a + 1;
    let list: Vec<String> = rest[a + 1..b]
        .split(|c| c == ',' || c == '|')
        .map(|x| x.trim().trim_matches(|c| c == '\'' || c == '"' || c == '`').to_string())
        .filter(|x| effort_pos(x).is_some())
        .collect();
    (!list.is_empty()).then_some(list)
}
/// A recusa é por causa do reasoning_effort? Devolve o valor aceito mais próximo do recusado (empate: o menor).
fn effort_rejected(text: &str, sent: &str) -> Option<String> {
    let low = text.to_lowercase();
    let about = low.contains("reasoning_effort") || low.contains("reasoning effort") || low.contains("reasoning.effort");
    if !about || !(low.contains("not supported") || low.contains("unsupported") || low.contains("invalid") || low.contains("must be") || low.contains("not one of")) {
        return None;
    }
    let list = effort_supported(text).unwrap_or_else(|| EFFORT_SCALE.iter().map(|s| s.to_string()).collect());
    let list: Vec<String> = list.into_iter().filter(|v| v != sent).collect();
    effort_closest(sent, &list)
}

/// Envia com o esforço já corrigido (se este modelo recusou antes) e, numa recusa nova por causa do esforço,
/// tenta de novo uma vez com o valor aceito.
async fn send_effort(app: &App, c: &ApiProvider, model: &str, body: String, max_retries: u32, side: bool, rotating: bool) -> Result<reqwest::Response, SendErr> {
    let mut body = body;
    if let Some(sent) = body_effort(&body) {
        // já sabe o que o modelo aceita: manda o mais próximo, do jeito dele
        let known = vocab_with(app, |m| m.get(&effort_model_key(c, model)).cloned());
        let fix = match known.as_deref().and_then(|list| effort_closest(&sent, list)) {
            Some(v) => Some(v),
            None => EFFORT_FIX.lock().unwrap_or_else(|e| e.into_inner()).get(&effort_key(c, model, &sent)).cloned(),
        };
        if let Some(fix) = fix.filter(|f| *f != sent) {
            body = set_effort(&body, &fix);
        }
    }
    let res = send_with_retries(app, c, model, &body, max_retries, side, rotating).await?;
    // qualquer recusa (400, 422 ou um 500 de um intermediário que repassa o erro do provedor) pode ser o esforço
    if res.status().is_success() || res.status().as_u16() == 429 {
        return Ok(res);
    }
    let Some(sent) = body_effort(&body) else { return Ok(res) };
    let status = res.status();
    let headers = res.headers().clone();
    let text = res.text().await.unwrap_or_default();
    if let Some(list) = effort_supported(&text) {
        learn_vocab(app, c, model, list);
    }
    if let Some(fix) = effort_rejected(&text, &sent) {
        EFFORT_FIX.lock().unwrap_or_else(|e| e.into_inner()).insert(effort_key(c, model, &sent), fix.clone());
        return send_with_retries(app, c, model, &set_effort(&body, &fix), max_retries, side, rotating).await;
    }
    // outra recusa: devolve a mesma resposta (o corpo já foi lido)
    let mut b = axum::http::Response::builder().status(status);
    for (k, v) in headers.iter() {
        b = b.header(k, v);
    }
    Ok(reqwest::Response::from(b.body(text).unwrap_or_default()))
}

/// Um envio completo numa chave: o modelo principal e, se ele falhar, o reserva.
async fn attempt(app: &App, c: &ApiProvider, prep_body: &(dyn Fn(&str) -> String + Sync), max_retries: u32, side: bool, rotating: bool) -> (Result<reqwest::Response, SendErr>, bool) {
    let mut sent = send_effort(app, c, c.model.trim(), prep_body(&c.model), max_retries, side, rotating).await;
    let mut used_fallback = false;

    let has_fallback = !c.fallback_model.trim().is_empty() && c.fallback_model.trim() != c.model.trim();
    if has_fallback {
        let needs_fallback = match &sent {
            Err(SendErr::Limit(..) | SendErr::Daily(..)) => false,
            // o modelo principal foi recusado (429): o reserva é outro modelo, pode estar livre
            Err(SendErr::Refused(..)) => true,
            Err(_) => true,
            Ok(r) => !r.status().is_success(),
        };
        if needs_fallback {
            let fb_res = send_effort(app, c, c.fallback_model.trim(), prep_body(&c.fallback_model), max_retries, side, rotating).await;
            match fb_res {
                // Usa 'ref r2' para apenas referenciar a resposta ao checar o status, sem movê-la
                Ok(ref r2) if r2.status().is_success() => {
                    sent = fb_res;
                    used_fallback = true;
                }
                _ if sent.is_err() => {
                    sent = fb_res;
                    used_fallback = true;
                }
                _ => {}
            }
        }
    }

    (sent, used_fallback)
}

/// A resposta do provedor repassada para a interface (em fluxo).
fn respond(resp: reqwest::Response, c: &ApiProvider, used_fallback: bool, key: Option<(usize, usize)>) -> Response {
    let status = resp.status().as_u16();
    let mut out = Response::builder().status(status);
    for (k, val) in resp.headers() {
        if matches!(k.as_str(), "content-type" | "retry-after" | "x-ratelimit-remaining-requests" | "x-ratelimit-remaining-tokens") {
            out = out.header(k, val);
        }
    }
    if used_fallback {
        out = out.header("x-studio-fallback-model", c.fallback_model.trim());
    }
    if let Some((i, n)) = key {
        out = out.header("x-studio-key", format!("{i}/{n}"));
    }
    out.body(Body::from_stream(safe_stream(resp, label(c)))).unwrap_or_else(|_| StatusCode::BAD_GATEWAY.into_response())
}

fn send_err(e: SendErr) -> Response {
    match e {
        e @ (SendErr::Limit(..) | SendErr::Daily(..) | SendErr::Refused(..)) => {
            let mut h = axum::http::HeaderMap::new();
            if let Ok(v) = e.wait().unwrap_or(30).to_string().parse::<axum::http::HeaderValue>() {
                h.insert(axum::http::header::RETRY_AFTER, v);
            }
            (StatusCode::TOO_MANY_REQUESTS, h, Json(json!({ "error": { "message": e.msg() } }))).into_response()
        }

        e => err(StatusCode::BAD_GATEWAY, LF!("API externa indisponível ({}).", "External API unavailable ({}).", e.msg())),
    }
}

/* ---- rotação de chaves ----
   A chave da vez fica fixa enquanto funciona (o cache do provedor é por chave). Quando ela acaba, fica de lado
   pelo tempo que o provedor pediu (429), até a meia-noite UTC (limite do dia, cota, crédito) ou uma hora (chave
   recusada), e a próxima entra na hora. Cada chave tem a própria fila e o próprio contador do dia. */

use std::collections::HashMap;

struct Rot {
    cur: usize,
    /// hash da chave -> (até quando, por quê)
    blocked: HashMap<u64, (std::time::Instant, String)>,
}
static ROT: std::sync::Mutex<Option<HashMap<String, Rot>>> = std::sync::Mutex::new(None);

fn khash(k: &str) -> u64 {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    k.trim().hash(&mut h);
    h.finish()
}

/// As chaves da API: a lista da rotação (sem vazias e repetidas) ou só a chave única.
pub fn pool(c: &ApiProvider) -> Vec<String> {
    let mut v: Vec<String> = vec![];
    for k in c.keys.iter().chain(std::iter::once(&c.key)) {
        let k = k.trim();
        if !k.is_empty() && !v.iter().any(|x| x == k) {
            v.push(k.to_string());
        }
    }
    if !c.keys.is_empty() {
        // com rotação, a ordem é a da lista; a chave única antiga só entra se não estiver nela
        v.sort_by_key(|k| c.keys.iter().position(|x| x.trim() == k).unwrap_or(usize::MAX));
    }
    v
}

/// A ordem de tentativa: a da vez primeiro, depois as seguintes; as que estão de lado só no fim (a que volta antes primeiro).
fn rot_order(c: &ApiProvider, keys: &[String]) -> Vec<(usize, String)> {
    let mut g = ROT.lock().unwrap_or_else(|e| e.into_inner());
    let r = g.get_or_insert_with(HashMap::new).entry(c.id.clone()).or_insert(Rot { cur: 0, blocked: HashMap::new() });
    let now = std::time::Instant::now();
    r.blocked.retain(|_, (t, _)| *t > now);
    let n = keys.len();
    let start = r.cur % n;
    let (mut free, mut out): (Vec<(usize, String)>, Vec<(usize, String)>) = (vec![], vec![]);
    for j in 0..n {
        let i = (start + j) % n;
        if r.blocked.contains_key(&khash(&keys[i])) { out.push((i, keys[i].clone())) } else { free.push((i, keys[i].clone())) }
    }
    out.sort_by_key(|(_, k)| r.blocked.get(&khash(k)).map(|x| x.0));
    // todas de lado: tenta só a que volta antes (as outras acabariam do mesmo jeito)
    if free.is_empty() {
        out.truncate(1);
    }
    free.extend(out);
    free
}

/// A ordem de tentativa pela folga: entre as chaves livres, a com mais vagas na fila de agora vem primeiro (empate:
/// a ordem da rotação, a partir da da vez). Assim os pedidos se espalham pelas contas em vez de encher uma antes de
/// passar para a próxima. As que estão de lado continuam no fim.
fn rot_order_by(c: &ApiProvider, keys: &[String], free: &dyn Fn(&str) -> Option<u32>) -> Vec<(usize, String)> {
    let order = rot_order(c, keys);
    let blocked: std::collections::HashSet<usize> = {
        let g = ROT.lock().unwrap_or_else(|e| e.into_inner());
        let now = std::time::Instant::now();
        g.as_ref().and_then(|m| m.get(&c.id)).map(|r| keys.iter().enumerate().filter(|(_, k)| r.blocked.get(&khash(k)).is_some_and(|(t, _)| *t > now)).map(|(i, _)| i).collect()).unwrap_or_default()
    };
    let (mut live, rest): (Vec<_>, Vec<_>) = order.into_iter().enumerate().partition(|(_, (i, _))| !blocked.contains(i));
    // sort estável: empate mantém a ordem da rotação
    live.sort_by_key(|(pos, (_, k))| (std::cmp::Reverse(free(k).unwrap_or(0)), *pos));
    live.into_iter().chain(rest).map(|(_, x)| x).collect()
}

/// As chaves com a folga de cada uma, para o medidor (posição, chave, de lado por quantos segundos).
pub fn rot_keys(c: &ApiProvider) -> Vec<(usize, String, u64)> {
    let keys = pool(c);
    let g = ROT.lock().unwrap_or_else(|e| e.into_inner());
    let now = std::time::Instant::now();
    let r = g.as_ref().and_then(|m| m.get(&c.id));
    keys.iter().enumerate().map(|(i, k)| {
        let wait = r.and_then(|r| r.blocked.get(&khash(k))).map(|(t, _)| t.saturating_duration_since(now).as_secs()).unwrap_or(0);
        (i, k.clone(), wait)
    }).collect()
}

fn rot_ok(c: &ApiProvider, i: usize) {
    let mut g = ROT.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(r) = g.get_or_insert_with(HashMap::new).get_mut(&c.id) {
        r.cur = i;
    }
}

fn rot_block(c: &ApiProvider, key: &str, secs: u64, why: &str) {
    let mut g = ROT.lock().unwrap_or_else(|e| e.into_inner());
    let r = g.get_or_insert_with(HashMap::new).entry(c.id.clone()).or_insert(Rot { cur: 0, blocked: HashMap::new() });
    r.blocked.insert(khash(key), (std::time::Instant::now() + Duration::from_secs(secs.max(5)), why.chars().take(200).collect()));
    let keys = pool(c);
    if let Some(i) = keys.iter().position(|k| k == key) {
        r.cur = (i + 1) % keys.len().max(1);
    }
}

fn until_midnight_utc() -> u64 {
    let s = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    86_400 - s % 86_400 + 30
}

enum Outcome {
    Ok(reqwest::Response),
    /// a chave acabou: segundos de lado, motivo, a resposta de erro (se for a última)
    Spent(u64, String, Response),
    /// erro que não é da chave (pedido inválido, servidor fora): volta como veio, sem trocar de chave
    Fail(Response),
}

/// A chave acabou, deu certo ou é outro erro?
async fn exhausted(sent: Result<reqwest::Response, SendErr>) -> Outcome {
    match sent {
        Ok(r) if r.status().is_success() => Outcome::Ok(r),
        Ok(r) => {
            let st = r.status().as_u16();
            let ra = r.headers().get("retry-after").and_then(|v| v.to_str().ok()).and_then(|v| v.trim().parse::<u64>().ok());
            let body = r.text().await.unwrap_or_default();
            let low = body.to_lowercase();
            let quota = ["quota", "exceeded", "insufficient", "credit", "balance", "daily", "per day", "billing", "limit"].iter().any(|w| low.contains(w));
            let secs = match st {
                // cota, crédito, limite do dia: até a meia-noite UTC
                402 => until_midnight_utc(),
                429 if ["day", "daily", "quota", "credit", "balance"].iter().any(|w| low.contains(w)) => until_midnight_utc(),
                429 => ra.unwrap_or(60),
                401 | 403 if quota => until_midnight_utc(),
                // chave recusada (revogada, errada): uma hora
                401 | 403 => 3600,
                _ => return Outcome::Fail(passthrough(st, body)),
            };
            let msg: String = serde_json::from_str::<Value>(&body).ok()
                .and_then(|v| v["error"]["message"].as_str().or(v["detail"].as_str()).or(v["message"].as_str()).map(str::to_string))
                .unwrap_or_else(|| body.chars().take(200).collect());
            let why = format!("{st}: {}", msg.trim().chars().take(200).collect::<String>());
            let resp = err(StatusCode::TOO_MANY_REQUESTS, LF!("Todas as chaves recusaram; a última disse {why}.", "All keys were refused; the last one said {why}."));
            Outcome::Spent(secs, why, resp)
        }
        Err(e @ (SendErr::Daily(..) | SendErr::Limit(..) | SendErr::Refused(..))) => {
            let secs = match &e {
                SendErr::Daily(..) => until_midnight_utc(),
                SendErr::Limit(s, _) | SendErr::Refused(s, _, _) => (*s).max(5),
                _ => 60,
            };
            let why = e.msg();
            let mut h = axum::http::HeaderMap::new();
            if let Ok(v) = secs.min(86_400).to_string().parse::<axum::http::HeaderValue>() {
                h.insert(axum::http::header::RETRY_AFTER, v);
            }
            let resp = (StatusCode::TOO_MANY_REQUESTS, h, Json(json!({ "error": { "message": why.clone() } }))).into_response();
            Outcome::Spent(secs, why, resp)
        }
        Err(e) => Outcome::Fail(send_err(e)),
    }
}

/// Repassa um erro do provedor que não é de chave (400, 500...) como veio.
fn passthrough(st: u16, body: String) -> Response {
    Response::builder().status(st).header("content-type", "application/json").body(Body::from(body)).unwrap_or_else(|_| StatusCode::BAD_GATEWAY.into_response())
}

/// Para a interface: as chaves mascaradas (só o fim), qual é a da vez e as que estão de lado.
fn rot_public(c: &ApiProvider) -> Value {
    let keys = pool(c);
    if keys.len() < 2 && !c.rotate {
        return Value::Null;
    }
    let g = ROT.lock().unwrap_or_else(|e| e.into_inner());
    let r = g.as_ref().and_then(|m| m.get(&c.id));
    let now = std::time::Instant::now();
    json!({
        "cur": r.map(|r| r.cur % keys.len().max(1)).unwrap_or(0),
        "list": keys.iter().map(|k| {
            let tail: String = k.chars().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect();
            let b = r.and_then(|r| r.blocked.get(&khash(k))).filter(|(t, _)| *t > now);
            json!({ "tail": tail, "wait": b.map(|(t, _)| t.saturating_duration_since(now).as_secs()), "why": b.map(|(_, w)| w.clone()) })
        }).collect::<Vec<_>>(),
    })
}

/// A chave da vez (para listar modelos, testar e o medidor).
pub fn current(c: &ApiProvider) -> ApiProvider {
    let keys = pool(c);
    if keys.len() < 2 {
        return c.clone();
    }
    let i = rot_order(c, &keys).first().map(|x| x.0).unwrap_or(0);
    ApiProvider { key: keys[i].clone(), ..c.clone() }
}

/// Abre a conexão com o provedor antes do primeiro pedido (TLS pronto quando o auditor ou o explorador
/// precisar). Um HEAD na raiz do servidor: não conta como pedido de modelo.
pub async fn warm(app: &App, id: &str) {
    let Some(c) = provider(app, id) else { return };
    let Ok(u) = reqwest::Url::parse(c.base.trim()) else { return };
    let Ok(root) = u.join("/") else { return };
    let _ = client().head(root).timeout(Duration::from_secs(5)).header("User-Agent", "llama-studio").send().await;
}

/// Testa se a API responde (ping leve). Retorna Ok se a API está online.
pub async fn ping(app: &App, id: &str) -> Result<(), String> {
    let c = current(&provider(app, id).ok_or_else(|| L!("API não encontrada.", "API not found.").to_string())?);
    if c.base.trim().is_empty() || c.model.trim().is_empty() {
        return Err(L!("Configuração incompleta.", "Incomplete configuration.").into());
    }
    // a Cloudflare não tem /models: confere o token (de usuário ou da conta)
    let urls: Vec<String> = match c.base.find("api.cloudflare.com/client/v4/accounts/") {
        Some(_) => {
            let acc = c.base.trim().trim_end_matches('/').trim_end_matches("/ai/v1").to_string();
            vec!["https://api.cloudflare.com/client/v4/user/tokens/verify".into(), format!("{acc}/tokens/verify")]
        }
        None => vec![endpoint(&c.base, "models")],
    };
    let mut last = String::new();
    for u in urls {
        let mut rb = client().get(&u).timeout(Duration::from_secs(10)).header("User-Agent", "llama-studio");
        if !c.key.trim().is_empty() {
            rb = rb.bearer_auth(c.key.trim());
        }
        let resp = rb.send().await.map_err(chain)?;
        if resp.status().is_success() {
            return Ok(());
        }
        last = format!("HTTP {}", resp.status().as_u16());
    }
    Err(last)
}

/// Lista os modelos do provedor (GET /models), para escolher sem digitar.
pub async fn models(app: &App, id: &str) -> Result<Vec<String>, String> {
    let c = current(&provider(app, id).ok_or_else(|| L!("API não encontrada.", "API not found.").to_string())?);
    if c.base.trim().is_empty() {
        return Err(L!("Informe o endereço da API.", "Enter the API address.").into());
    }
    let mut rb = client().get(endpoint(&c.base, "models")).timeout(Duration::from_secs(20)).header("User-Agent", "llama-studio");
    if !c.key.trim().is_empty() {
        rb = rb.bearer_auth(c.key.trim());
    }
    let resp = rb.send().await.map_err(chain)?;
    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    if !status.is_success() {
        return Err(format!("HTTP {}: {}", status.as_u16(), text.chars().take(300).collect::<String>()));
    }
    let v: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    let mut ids: Vec<String> = v["data"]
        .as_array()
        .or_else(|| v["models"].as_array())
        .map(|a| a.iter().filter_map(|m| m["id"].as_str().or_else(|| m["name"].as_str()).map(|s| s.trim_start_matches("models/").to_string())).collect())
        .unwrap_or_default();
    ids.sort();
    ids.dedup();
    Ok(ids)
}

#[cfg(test)]
mod t {
    use super::*;

    /// Rotação do NVIDIA NIM, peça por peça: cada chave tem a sua fila de 40/min; a fila cheia conta como chave
    /// esgotada (passa na hora para a próxima, sem esperar); a chave esgotada vai para o fim e a próxima vira a da
    /// vez; com todas de lado, tenta só a que volta antes.
    #[test]
    fn rotacao_nim_troca_de_chave_quando_a_fila_enche() {
        let c = ApiProvider { id: "nvidia-rot-teste".into(), base: "https://integrate.api.nvidia.com/v1".into(), rotate: true, keys: vec!["nvapi-aaaa1111".into(), "nvapi-bbbb2222".into()], ..Default::default() };
        let cfg = crate::app::Config { api_providers: vec![c.clone()], ..Default::default() };
        let keys = pool(&c);
        assert_eq!(keys.len(), 2);
        // uma fila por chave, 40 por minuto cada
        let ra = crate::limits::rule(&cfg, &ApiProvider { key: keys[0].clone(), ..c.clone() }).unwrap();
        let rb = crate::limits::rule(&cfg, &ApiProvider { key: keys[1].clone(), ..c.clone() }).unwrap();
        assert_ne!(ra.key, rb.key, "as duas chaves não podem dividir a fila");
        assert_eq!((ra.rpm, rb.rpm), (40, 40));
        // a fila da chave 1 enche; a da chave 2 continua livre
        let (qa, qb) = (crate::nim::Nim::with_rpm(40), crate::nim::Nim::with_rpm(40));
        let mut ok = 0;
        while qa.try_now(false).is_ok() { ok += 1; assert!(ok <= 40); }
        assert!(ok >= 30, "a chave 1 aceitou {ok} pedidos antes de encher");
        assert!(qb.try_now(false).is_ok(), "a chave 2 tem a fila dela");
        // fila cheia = chave esgotada: a rotação passa para a próxima em vez de esperar
        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        let spent = rt.block_on(exhausted(Err(SendErr::Limit(20, "NVIDIA NIM".into()))));
        assert!(matches!(spent, Outcome::Spent(20, _, _)));
        // a da vez é a chave 1; esgotada, a chave 2 vira a primeira e a 1 vai para o fim
        assert_eq!(rot_order(&c, &keys).iter().map(|x| x.0).collect::<Vec<_>>(), vec![0, 1]);
        rot_block(&c, &keys[0], 20, "fila cheia");
        assert_eq!(rot_order(&c, &keys).iter().map(|x| x.0).collect::<Vec<_>>(), vec![1, 0]);
        assert_eq!(current(&c).key, keys[1], "o medidor e a lista de modelos usam a chave 2");
        // pela folga (contas diferentes trabalham juntas): a com mais vagas livres primeiro; empate, a da rotação
        let c3 = ApiProvider { id: "nvidia-rot-folga".into(), keys: vec!["nvapi-k1".into(), "nvapi-k2".into(), "nvapi-k3".into()], ..c.clone() };
        let k3 = pool(&c3);
        let free = |m: [u32; 3]| { let k3 = k3.clone(); move |k: &str| Some(m[k3.iter().position(|x| x == k).unwrap()]) };
        assert_eq!(rot_order_by(&c3, &k3, &free([12, 38, 25])).iter().map(|x| x.0).collect::<Vec<_>>(), vec![1, 2, 0]);
        assert_eq!(rot_order_by(&c3, &k3, &free([40, 40, 40])).iter().map(|x| x.0).collect::<Vec<_>>(), vec![0, 1, 2], "empate: a ordem da rotação");
        // depois de um pedido na chave 1, a próxima vai para outra (os pedidos se espalham)
        rot_ok(&c3, 0);
        assert_eq!(rot_order_by(&c3, &k3, &free([39, 40, 40]))[0].0, 1);
        // de lado vai para o fim, mesmo com mais folga
        rot_block(&c3, &k3[1], 30, "429");
        assert_eq!(rot_order_by(&c3, &k3, &free([10, 40, 20])).iter().map(|x| x.0).collect::<Vec<_>>(), vec![2, 0, 1]);
        assert_eq!(rot_keys(&c3).iter().map(|x| (x.0, x.2 > 20)).collect::<Vec<_>>(), vec![(0, false), (1, true), (2, false)]);
        // as duas de lado: tenta só a que volta antes
        rot_block(&c, &keys[1], 40, "fila cheia");
        assert_eq!(rot_order(&c, &keys).iter().map(|x| x.0).collect::<Vec<_>>(), vec![0]);
        // a interface vê as duas, mascaradas, com o tempo de espera
        let pubv = rot_public(&c);
        assert_eq!(pubv["list"].as_array().unwrap().len(), 2);
        assert_eq!(pubv["list"][0]["tail"], "1111");
        assert!(pubv["list"][1]["wait"].as_u64().unwrap() > 20);
        assert!(!pubv.to_string().contains("nvapi-aaaa"), "a chave não aparece inteira");
    }

    #[test]
    fn esforco_recusado() {
        // a escala única: nomes de cada provedor caem na mesma posição
        assert_eq!(effort_pos("minimum"), effort_pos("minimal"));
        assert_eq!(effort_pos("Maximum"), effort_pos("max"));
        assert_eq!(effort_pos("extra_high"), effort_pos("xhigh"));
        let three = vec!["low".to_string(), "medium".into(), "high".into()];
        assert_eq!(effort_closest("max", &three).as_deref(), Some("high"));
        assert_eq!(effort_closest("minimal", &three).as_deref(), Some("low"));
        assert_eq!(effort_closest("xhigh", &["minimum".to_string(), "maximum".into()]).as_deref(), Some("maximum"));
        assert_eq!(effort_supported("Invalid value for reasoning_effort: must be one of ('minimum', 'low', 'high', 'maximum')").unwrap(), vec!["minimum", "low", "high", "maximum"]);
        assert_eq!(effort_rejected("Invalid value for reasoning_effort: must be one of ('minimum', 'low', 'high', 'maximum')", "max").as_deref(), Some("maximum"));
        assert!(effort_supported("model not found").is_none());
        let ember = "[invalid_request_error] reasoning_effort 'none' is not supported for model 'muse-ember-1.1-free'. Supported values: [minimal, low, medium, high, xhigh, max]";
        assert_eq!(effort_rejected(ember, "none").as_deref(), Some("minimal"));
        assert_eq!(effort_rejected("reasoning_effort 'none' is not supported. Supported values: ['low', 'high']", "none").as_deref(), Some("low"));
        assert_eq!(effort_rejected("Unsupported value for reasoning_effort: 'xhigh'. Supported values: [low, medium, high]", "xhigh").as_deref(), Some("high"));
        assert_eq!(effort_rejected("reasoning_effort none is not supported", "none").as_deref(), Some("minimal"));
        assert_eq!(effort_rejected("model not found", "none"), None);
        let b = set_effort(r#"{"model":"m","reasoning_effort":"none"}"#, "minimal");
        assert_eq!(body_effort(&b).as_deref(), Some("minimal"));
    }

    #[test]
    fn sessao_opencode() {
        let oc = ApiProvider { base: "https://opencode.ai/inference/go/openai/v1".into(), ..Default::default() };
        assert!(needs_session(&oc));
        assert!(!needs_session(&ApiProvider { base: "https://api.groq.com/openai/v1".into(), ..Default::default() }));
        let a = json!({ "messages": [{ "role": "system", "content": "s" }, { "role": "user", "content": "tarefa" }, { "role": "assistant", "content": "x" }] });
        let b = json!({ "messages": [{ "role": "system", "content": "s" }, { "role": "user", "content": "tarefa" }, { "role": "tool", "content": "y" }] });
        let c = json!({ "messages": [{ "role": "system", "content": "s" }, { "role": "user", "content": "outra" }] });
        let s = |v: &Value| session_of(v.as_object().unwrap());
        assert_eq!(s(&a), s(&b), "mesmo subagente, mesma sessão");
        assert_ne!(s(&a), s(&c));
        assert!(s(&a).starts_with("ls-"));
    }

    #[test]
    fn so_nvidia_e_limitado() {
        assert!(is_nim(&ApiProvider { id: "nvidia".into(), ..Default::default() }));
        assert!(is_nim(&ApiProvider { id: "openai".into(), base: "https://integrate.api.nvidia.com/v1".into(), ..Default::default() }));
        assert!(!is_nim(&ApiProvider { id: "openai".into(), base: "https://api.openai.com/v1".into(), ..Default::default() }));
    }

    #[test]
    fn pensar_usa_os_campos_do_provedor() {
        let mut c = ApiProvider::default();
        c.think_params.insert("on".into(), [("thinking".into(), json!({"type": "enabled"}))].into());
        let mut o = serde_json::Map::new();
        o.insert("reasoning_effort".into(), json!("low"));
        apply_think(&mut o, &c, Some("on"), None);
        assert_eq!(o.get("thinking"), Some(&json!({"type": "enabled"})));
        assert!(!o.contains_key("reasoning_effort"));
        apply_think(&mut o, &c, Some("off"), None);
        assert_eq!(o.get("reasoning_effort"), Some(&json!("none")));
        // sem campos do provedor: o tamanho do raciocínio escolhe o esforço
        let c2 = ApiProvider::default();
        let mut o2 = serde_json::Map::new();
        apply_think(&mut o2, &c2, Some("on"), Some("medium"));
        assert_eq!(o2.get("reasoning_effort"), Some(&json!("medium")));
        apply_think(&mut o2, &c2, Some("on"), Some("xhigh"));
        assert_eq!(o2.get("reasoning_effort"), Some(&json!("xhigh")));
        apply_think(&mut o2, &c2, Some("on"), Some("max"));
        assert_eq!(o2.get("reasoning_effort"), Some(&json!("max")));
        apply_think(&mut o2, &c2, Some("on"), Some("minimal"));
        assert_eq!(o2.get("reasoning_effort"), Some(&json!("minimal")));
        apply_think(&mut o2, &c2, Some("on"), Some("xyz"));
        assert_eq!(o2.get("reasoning_effort"), Some(&json!("high")));
    }
}
