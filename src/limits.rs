//! Limites das APIs externas: uma fila por conta (mesmo endereço e mesma chave = mesma conta, como os vários
//! perfis do NIM), com o limite por minuto da fila (nim.rs) e um contador diário. O NIM vem com 40 por minuto
//! sem configurar nada; nas outras APIs o limite é o que a pessoa puser na API (pedidos por minuto e/ou por dia).

use crate::app::{ApiProvider, App, Config};
use crate::nim::Nim;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::sync::{Arc, Mutex};

pub struct Rule {
    pub key: String,
    pub rpm: usize,
    pub rpd: u32,
    pub nim: bool,
}

#[derive(Default)]
struct Days {
    date: String,
    counts: HashMap<String, u32>,
    loaded: bool,
}

/// Um 429 do provedor para um modelo: até quando esperar e o que ele disse.
struct Refusal {
    until: std::time::Instant,
    at: std::time::Instant,
    why: String,
    used: usize,
}

/// O que a própria API diz nos cabeçalhos de cada resposta (x-ratelimit-*, anthropic-ratelimit-*).
#[derive(Default, Clone)]
struct Hdr {
    req_limit: Option<u64>,
    req_rem: Option<u64>,
    req_reset: Option<std::time::Instant>,
    tok_limit: Option<u64>,
    tok_rem: Option<u64>,
    tok_reset: Option<std::time::Instant>,
    at: Option<std::time::Instant>,
}

/// O que o studio viu de uma conta, com ou sem limite configurado: pedidos no último minuto, os cabeçalhos
/// de limite da última resposta e o último 429.
#[derive(Default)]
struct Seen {
    hits: Vec<std::time::Instant>,
    hdr: Hdr,
    last429: Option<(std::time::Instant, u64)>,
}

/// Quanto falta para zerar: "1s", "6m0s", "2m59.56s", "20ms" (OpenAI, Groq), segundos, época em s ou ms
/// (OpenRouter) ou data RFC 3339 (Anthropic).
fn parse_reset(v: &str) -> Option<std::time::Duration> {
    use std::time::Duration;
    let v = v.trim();
    if v.is_empty() {
        return None;
    }
    let now_ms = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as f64;
    if let Ok(n) = v.parse::<f64>() {
        return Some(if n > 1e12 {
            Duration::from_millis((n - now_ms).max(0.0) as u64)
        } else if n > 1e9 {
            Duration::from_millis((n * 1000.0 - now_ms).max(0.0) as u64)
        } else {
            Duration::from_millis((n * 1000.0).max(0.0) as u64)
        });
    }
    if v.len() >= 19 && v.as_bytes()[4] == b'-' && v.as_bytes()[10] == b'T' {
        // AAAA-MM-DDTHH:MM:SS(.fff)Z
        let num = |a: usize, b: usize| v.get(a..b).and_then(|x| x.parse::<i64>().ok());
        let (y, m, d, hh, mm, ss) = (num(0, 4)?, num(5, 7)?, num(8, 10)?, num(11, 13)?, num(14, 16)?, num(17, 19)?);
        let (yy, mo) = if m <= 2 { (y - 1, m + 9) } else { (y, m - 3) };
        let era = yy.div_euclid(400);
        let yoe = yy - era * 400;
        let doy = (153 * mo + 2) / 5 + d - 1;
        let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
        let days = era * 146_097 + doe - 719_468;
        let at = (days * 86_400 + hh * 3600 + mm * 60 + ss) as f64 * 1000.0;
        return Some(Duration::from_millis((at - now_ms).max(0.0) as u64));
    }
    // durações com unidades
    let mut total = 0f64;
    let mut num = String::new();
    let mut chars = v.chars().peekable();
    let mut any = false;
    while let Some(ch) = chars.next() {
        if ch.is_ascii_digit() || ch == '.' {
            num.push(ch);
            continue;
        }
        let n: f64 = num.parse().ok()?;
        num.clear();
        let mult = match ch {
            'h' => 3_600_000.0,
            'm' if chars.peek() == Some(&'s') => {
                chars.next();
                1.0
            }
            'm' => 60_000.0,
            's' => 1000.0,
            'd' => 86_400_000.0,
            _ => return None,
        };
        total += n * mult;
        any = true;
    }
    any.then(|| Duration::from_millis(total as u64))
}

#[derive(Default)]
pub struct Limits {
    queues: Mutex<HashMap<String, Arc<Nim>>>,
    seen: Mutex<HashMap<String, Seen>>,
    days: Mutex<Days>,
    /// conta|modelo -> último 429
    refusals: Mutex<HashMap<String, Refusal>>,
}

pub enum Deny {
    /// fila do minuto cheia: segundos que faltariam
    Wait(u64),
    /// o limite do dia acabou
    Daily(u32),
}

fn host(base: &str) -> String {
    let b = base.trim().trim_end_matches('/').to_lowercase();
    let b = b.split("://").nth(1).unwrap_or(&b).to_string();
    b.split('/').next().unwrap_or("").to_string()
}

/// A conta: endereço + chave (a chave vira um número, nunca o texto).
fn account(c: &ApiProvider) -> String {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    c.key.trim().hash(&mut h);
    format!("{}#{:x}", host(&c.base), h.finish())
}

fn own(c: &ApiProvider) -> (usize, u32) {
    let rpm = if c.rpm > 0 { c.rpm as usize } else if crate::remote::is_nim(c) { crate::nim::MAX } else { 0 };
    (rpm, c.rpd)
}

/// A regra da API: o menor limite entre as APIs da mesma conta (o limite é da conta, não do perfil).
pub fn rule(cfg: &Config, c: &ApiProvider) -> Option<Rule> {
    let key = account(c);
    let (mut rpm, mut rpd) = own(c);
    for o in cfg.api_providers.iter().filter(|o| o.id != c.id && account(o) == key) {
        let (r, d) = own(o);
        if r > 0 && (rpm == 0 || r < rpm) {
            rpm = r;
        }
        if d > 0 && (rpd == 0 || d < rpd) {
            rpd = d;
        }
    }
    (rpm > 0 || rpd > 0).then(|| Rule { key, rpm, rpd, nim: crate::remote::is_nim(c) })
}

fn today() -> String {
    // o dia dos provedores costuma virar à meia-noite UTC
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    (secs / 86_400).to_string()
}

impl Limits {
    fn queue(&self, r: &Rule) -> Arc<Nim> {
        let mut q = self.queues.lock().unwrap_or_else(|e| e.into_inner());
        let n = q.entry(r.key.clone()).or_insert_with(|| Arc::new(Nim::with_rpm(r.rpm))).clone();
        n.set_rpm(r.rpm);
        n
    }

    fn days(&self, app: &App) -> std::sync::MutexGuard<'_, Days> {
        let mut d = self.days.lock().unwrap_or_else(|e| e.into_inner());
        if !d.loaded {
            d.loaded = true;
            if let Some(v) = std::fs::read_to_string(app.root.join("limites.json")).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()) {
                d.date = v["date"].as_str().unwrap_or("").to_string();
                d.counts = serde_json::from_value(v["counts"].clone()).unwrap_or_default();
            }
        }
        let t = today();
        if d.date != t {
            d.date = t;
            d.counts.clear();
        }
        d
    }

    fn day_used(&self, app: &App, key: &str) -> u32 {
        self.days(app).counts.get(key).copied().unwrap_or(0)
    }

    fn count_day(&self, app: &App, key: &str) {
        let mut d = self.days(app);
        *d.counts.entry(key.to_string()).or_default() += 1;
        let v = json!({ "date": d.date, "counts": d.counts });
        let _ = std::fs::write(app.root.join("limites.json"), v.to_string());
    }

    /// Espera a vaga do minuto e confere o dia. `side`: explorador, auditor, tarefa de fundo.
    /// `wait` falso: sem vaga agora, volta na hora (a rotação de chaves tenta a próxima chave).
    pub async fn acquire(&self, app: &App, c: &ApiProvider, side: bool, wait: bool) -> Result<(), Deny> {
        let Some(r) = rule(&app.cfg(), c) else { return Ok(()) };
        if r.rpd > 0 && self.day_used(app, &r.key) >= r.rpd {
            return Err(Deny::Daily(r.rpd));
        }
        if r.rpm > 0 {
            let q = self.queue(&r);
            if wait { q.acquire(side).await } else { q.try_now(side) }.map_err(Deny::Wait)?;
        }
        if r.rpd > 0 || r.rpm > 0 {
            self.count_day(app, &r.key);
        }
        Ok(())
    }

    /// O provedor recusou (429) um modelo: só ele espera `secs` (outro modelo da mesma conta pode estar livre;
    /// no NVIDIA o 429 com a fila folgada costuma ser o modelo sobrecarregado, não a sua cota).
    pub fn refused(&self, app: &App, c: &ApiProvider, model: &str, secs: u64, why: &str) {
        let Some(r) = rule(&app.cfg(), c) else { return };
        let used = if r.rpm > 0 { self.queue(&r).status().used as usize } else { 0 };
        let now = std::time::Instant::now();
        let until = now + std::time::Duration::from_secs(secs.clamp(2, 120));
        self.refusals.lock().unwrap_or_else(|e| e.into_inner()).insert(format!("{}|{}", r.key, model), Refusal { until, at: now, why: why.to_string(), used });
        // muitos modelos recusados juntos = é a conta: segura a fila inteira também
        let now2 = std::time::Instant::now();
        let recent = self.refusals.lock().unwrap_or_else(|e| e.into_inner()).iter().filter(|(k, v)| k.starts_with(&format!("{}|", r.key)) && now2.saturating_duration_since(v.at).as_secs() < 30).count();
        if recent >= 3 && r.rpm > 0 {
            self.queue(&r).block(secs);
        }
    }

    /// Quanto este modelo ainda tem de esperar por causa de um 429.
    pub fn model_wait(&self, app: &App, c: &ApiProvider, model: &str) -> std::time::Duration {
        let Some(r) = rule(&app.cfg(), c) else { return Default::default() };
        let now = std::time::Instant::now();
        self.refusals.lock().unwrap_or_else(|e| e.into_inner()).get(&format!("{}|{}", r.key, model)).map(|x| x.until.saturating_duration_since(now)).unwrap_or_default()
    }

    /// Cada resposta da API: conta o pedido (mesmo sem limite configurado) e guarda os cabeçalhos de limite.
    pub fn observe(&self, c: &ApiProvider, status: u16, h: &reqwest::header::HeaderMap) {
        let now = std::time::Instant::now();
        let get = |names: &[&str]| names.iter().find_map(|n| h.get(*n).and_then(|v| v.to_str().ok()).map(str::to_string));
        let num = |names: &[&str]| get(names).and_then(|v| v.trim().split(&[',', ';'][..]).next().and_then(|x| x.trim().parse::<f64>().ok())).map(|x| x.max(0.0) as u64);
        let reset = |names: &[&str]| get(names).and_then(|v| parse_reset(&v)).map(|d| now + d);
        let req_limit = num(&["x-ratelimit-limit-requests", "anthropic-ratelimit-requests-limit", "x-ratelimit-limit", "ratelimit-limit"]);
        let req_rem = num(&["x-ratelimit-remaining-requests", "anthropic-ratelimit-requests-remaining", "x-ratelimit-remaining", "ratelimit-remaining"]);
        let tok_limit = num(&["x-ratelimit-limit-tokens", "anthropic-ratelimit-tokens-limit"]);
        let tok_rem = num(&["x-ratelimit-remaining-tokens", "anthropic-ratelimit-tokens-remaining"]);
        let mut m = self.seen.lock().unwrap_or_else(|e| e.into_inner());
        let s = m.entry(account(c)).or_default();
        s.hits.retain(|t| now.saturating_duration_since(*t) < crate::nim::WINDOW);
        s.hits.push(now);
        if req_limit.is_some() || req_rem.is_some() || tok_limit.is_some() || tok_rem.is_some() {
            s.hdr = Hdr {
                req_limit,
                req_rem,
                req_reset: reset(&["x-ratelimit-reset-requests", "anthropic-ratelimit-requests-reset", "x-ratelimit-reset", "ratelimit-reset"]),
                tok_limit,
                tok_rem,
                tok_reset: reset(&["x-ratelimit-reset-tokens", "anthropic-ratelimit-tokens-reset"]),
                at: Some(now),
            };
        }
        if status == 429 {
            let secs = get(&["retry-after"]).and_then(|v| v.trim().parse::<u64>().ok()).unwrap_or(15);
            s.last429 = Some((now, secs));
        }
    }

    /// A API disse na última resposta que os pedidos acabaram (restam 0) e quando zera: quanto esperar antes
    /// de mandar outro (até 90 s; mais que isso, o pedido vai e a API decide). Vale sem limite configurado.
    pub fn header_wait(&self, c: &ApiProvider) -> std::time::Duration {
        let now = std::time::Instant::now();
        let m = self.seen.lock().unwrap_or_else(|e| e.into_inner());
        let Some(s) = m.get(&account(c)) else { return Default::default() };
        let h = &s.hdr;
        if h.req_rem != Some(0) || !h.at.is_some_and(|t| now.saturating_duration_since(t).as_secs() < 120) {
            return Default::default();
        }
        let w = h.req_reset.map(|t| t.saturating_duration_since(now)).unwrap_or_default();
        if w.as_secs() > 90 { Default::default() } else { w }
    }

    /// O que foi visto da conta (para o medidor), em JSON: pedidos no último minuto, o limite que a API informou
    /// (com quanto falta para zerar) e o último 429.
    fn seen_json(&self, c: &ApiProvider) -> Value {
        let now = std::time::Instant::now();
        let mut m = self.seen.lock().unwrap_or_else(|e| e.into_inner());
        let Some(s) = m.get_mut(&account(c)) else { return json!({ "min": 0 }) };
        s.hits.retain(|t| now.saturating_duration_since(*t) < crate::nim::WINDOW);
        let secs = |t: Option<std::time::Instant>| t.map(|t| { let d = t.saturating_duration_since(now); if d.is_zero() { 0 } else { d.as_secs() + 1 } });
        let mut v = json!({ "min": s.hits.len() });
        let h = &s.hdr;
        // cabeçalhos de mais de 1 hora não valem mais nada
        if h.at.is_some_and(|t| now.saturating_duration_since(t).as_secs() < 3600) {
            let age = h.at.map(|t| now.saturating_duration_since(t).as_secs()).unwrap_or(0);
            v["api"] = json!({
                "req_limit": h.req_limit, "req_rem": h.req_rem, "req_reset": secs(h.req_reset),
                "tok_limit": h.tok_limit, "tok_rem": h.tok_rem, "tok_reset": secs(h.tok_reset),
                "age": age,
            });
        }
        if let Some((t, w)) = s.last429 {
            let ago = now.saturating_duration_since(t).as_secs();
            if ago < 300 {
                v["r429"] = json!({ "ago": ago, "wait": w.saturating_sub(ago) });
            }
        }
        v
    }

    /// Para o medidor da conversa.
    /// Vagas livres agora na fila desta chave (None: a API não tem limite por minuto que o studio segure).
    pub fn free_now(&self, app: &App, c: &ApiProvider) -> Option<u32> {
        let r = rule(&app.cfg(), c)?;
        (r.rpm > 0).then(|| self.queue(&r).status().free)
    }

    pub fn status(&self, app: &App, c: &ApiProvider) -> Value {
        let seen = self.seen_json(c);
        let Some(r) = rule(&app.cfg(), c) else { return json!({ "limited": false, "seen": seen }) };
        let day = self.day_used(app, &r.key);
        let mut v = json!({ "limited": true, "nim": r.nim, "max": r.rpm, "rpd": r.rpd, "day": day, "window_secs": crate::nim::WINDOW.as_secs() });
        if r.rpm > 0 {
            let s = self.queue(&r).status();
            let budget = crate::nim::budget_of(r.rpm);
            v["used"] = json!(s.used);
            v["wait_secs"] = json!(s.wait_secs);
            v["waiting"] = json!(s.waiting);
            v["free"] = json!(s.free);
            v["next_secs"] = json!(s.next_secs);
            v["budget"] = json!(budget);
            v["reserve"] = json!(crate::nim::reserve_of(budget));
        }
        // o último 429 deste modelo (nos últimos 5 minutos): o medidor diz que foi o provedor, não a fila
        let now = std::time::Instant::now();
        if let Some(x) = self.refusals.lock().unwrap_or_else(|e| e.into_inner()).get(&format!("{}|{}", r.key, c.model.trim())) {
            let ago = now.saturating_duration_since(x.at).as_secs();
            if ago < 300 {
                let wait = x.until.saturating_duration_since(now);
                v["refused"] = json!({ "model": c.model.trim(), "why": x.why, "ago": ago, "wait": if wait.is_zero() { 0 } else { wait.as_secs() + 1 }, "used": x.used });
            }
        }
        v["seen"] = seen;
        v
    }
}

#[cfg(test)]
mod t {
    use super::*;

    fn p(id: &str, base: &str, key: &str, rpm: u32, rpd: u32) -> ApiProvider {
        ApiProvider { id: id.into(), base: base.into(), key: key.into(), rpm, rpd, ..Default::default() }
    }

    #[test]
    fn formatos_do_reset() {
        use std::time::Duration;
        assert_eq!(parse_reset("1s"), Some(Duration::from_secs(1)));
        assert_eq!(parse_reset("6m0s"), Some(Duration::from_secs(360)));
        assert_eq!(parse_reset("2m59.56s"), Some(Duration::from_millis(179_560)));
        assert_eq!(parse_reset("20ms"), Some(Duration::from_millis(20)));
        assert_eq!(parse_reset("1h2m"), Some(Duration::from_secs(3720)));
        assert_eq!(parse_reset("30"), Some(Duration::from_secs(30)));
        let in_a_min = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() + 60_000;
        let d = parse_reset(&in_a_min.to_string()).unwrap();
        assert!(d.as_secs() >= 58 && d.as_secs() <= 60, "{d:?}");
        assert!(parse_reset("2020-01-01T00:00:00Z").unwrap().is_zero());
        assert!(parse_reset("2999-01-01T00:00:00Z").unwrap().as_secs() > 1_000_000);
        assert_eq!(parse_reset("abc"), None);
    }

    #[test]
    fn le_os_cabecalhos() {
        let l = Limits::default();
        let c = p("x", "https://api.exemplo.com/v1", "k", 0, 0);
        let mut h = reqwest::header::HeaderMap::new();
        h.insert("x-ratelimit-limit-requests", "60".parse().unwrap());
        h.insert("x-ratelimit-remaining-requests", "57".parse().unwrap());
        h.insert("x-ratelimit-reset-requests", "3s".parse().unwrap());
        l.observe(&c, 200, &h);
        l.observe(&c, 200, &reqwest::header::HeaderMap::new());
        let v = l.seen_json(&c);
        assert_eq!(v["min"], 2);
        // a resposta sem cabeçalhos não apaga o que a anterior disse
        assert_eq!((v["api"]["req_limit"].as_u64(), v["api"]["req_rem"].as_u64()), (Some(60), Some(57)));
        assert!(v["api"]["req_reset"].as_u64().unwrap() <= 3);
    }

    #[test]
    fn nvidia_vira_rotacao_de_chaves() {
        let mut cfg = Config {
            api_providers: vec![
                p("nvidia", "https://integrate.api.nvidia.com/v1", "nvapi-aaaa", 0, 0),
                p("p2", "https://integrate.api.nvidia.com/v1/", "", 0, 0),
                p("p3", "https://api.groq.com/openai/v1", "gsk-bbbb", 0, 0),
            ],
            ..Default::default()
        };
        crate::app::nim_rotation(&mut cfg);
        let a = &cfg.api_providers;
        // a chave única vira a primeira da lista; sem chave, a lista fica vazia esperando as chaves
        assert_eq!((a[0].rotate, a[0].keys.clone()), (true, vec!["nvapi-aaaa".to_string()]));
        assert_eq!((a[1].rotate, a[1].keys.len()), (true, 0));
        assert_eq!((a[2].rotate, a[2].keys.len()), (false, 0), "outras APIs não mudam");
        crate::app::nim_rotation(&mut cfg);
        assert_eq!(cfg.api_providers[0].keys.len(), 1, "rodar de novo não repete a chave");
    }

    #[test]
    fn mesma_conta_divide_o_limite() {
        let cfg = Config {
            api_providers: vec![
                p("a", "https://integrate.api.nvidia.com/v1", "k1", 0, 0),
                p("b", "https://integrate.api.nvidia.com/v1/", "k1", 0, 0),
                p("c", "https://openrouter.ai/api/v1", "k2", 20, 50),
                p("d", "https://openrouter.ai/api/v1", "k2", 0, 0),
                p("e", "https://api.groq.com/openai/v1", "k3", 0, 0),
            ],
            ..Default::default()
        };
        let ra = rule(&cfg, &cfg.api_providers[0]).unwrap();
        let rb = rule(&cfg, &cfg.api_providers[1]).unwrap();
        assert_eq!((ra.key == rb.key, ra.rpm, ra.nim), (true, 40, true));
        // o limite posto num perfil vale para os outros perfis da mesma conta
        let rd = rule(&cfg, &cfg.api_providers[3]).unwrap();
        assert_eq!((rd.rpm, rd.rpd), (20, 50));
        assert!(rule(&cfg, &cfg.api_providers[4]).is_none());
        assert!(!ra.key.contains("k1"));
    }
}
