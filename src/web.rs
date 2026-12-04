//! Pesquisa na web sem abrir navegador: `web_search` devolve resultados (título, link, trecho) e `web_fetch` lê o
//! texto de uma página. Tudo pelo servidor, como as outras IAs fazem: nada de janela abrindo, e os links aparecem
//! no chat para quem quiser conferir.
//!
//! Buscadores em cascata (tiers): com chave do Brave Search ou um SearXNG próprio (Configurações ›
//! Ferramentas), usa esses primeiro; senão DuckDuckGo + Bing em paralelo; se tudo falhar ou vier fraco,
//! a API da Wikipedia (só texto, quase nunca bloqueia). Cada motor tem no máximo 10 s: um motor
//! lento ou bloqueado não come o orçamento da busca inteira.

use crate::app::App;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;

const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

/// Tempo máximo por motor de busca: um motor lento ou bloqueado não come o orçamento da busca inteira.
const ENGINE_TIMEOUT: u64 = 10;

#[derive(Default)]
pub struct Hit {
    pub title: String,
    pub url: String,
    pub snippet: String,
    /// miniatura que o buscador devolve (Brave, SearXNG); vazia no DuckDuckGo
    pub image: String,
}

/// Páginas lidas recentemente (url -> texto), para a verificação das afirmações conferir sem baixar de novo.
static PAGES: Mutex<Vec<(String, String)>> = Mutex::new(Vec::new());
/// Imagem de capa (og:image) das páginas lidas: a resposta do chat mostra uma miniatura no canto.
static OG: Mutex<Vec<(String, String)>> = Mutex::new(Vec::new());

/// A imagem de capa que a página declara (og:image / twitter:image), já com o endereço completo.
fn og_image(html: &str, page: &str) -> String {
    let head = &html[..html.len().min(200_000)];
    let head = &head[..(0..=head.len()).rev().find(|i| head.is_char_boundary(*i)).unwrap_or(0)];
    let re = regex_lite::Regex::new(r#"(?is)<meta\s[^>]*?(?:property|name)\s*=\s*["'](?:og:image(?::url|:secure_url)?|twitter:image(?::src)?)["'][^>]*>"#).unwrap();
    let content = regex_lite::Regex::new(r#"(?is)content\s*=\s*["']([^"']+)["']"#).unwrap();
    let Some(tag) = re.find(head) else { return String::new() };
    let Some(c) = content.captures(tag.as_str()) else { return String::new() };
    let u = c[1].trim().replace("&amp;", "&");
    if u.starts_with("http://") || u.starts_with("https://") { return u; }
    let origin = page.split('/').take(3).collect::<Vec<_>>().join("/");
    if let Some(r) = u.strip_prefix("//") { return format!("https://{r}"); }
    if u.starts_with('/') { return format!("{origin}{u}"); }
    String::new()
}

pub fn remember(url: &str, text: &str) {
    let mut v = PAGES.lock().unwrap();
    v.retain(|(u, _)| u != url);
    v.push((url.to_string(), text.chars().take(200_000).collect()));
    if v.len() > 60 {
        v.remove(0);
    }
}

pub fn cached(url: &str) -> Option<String> {
    PAGES.lock().unwrap().iter().find(|(u, _)| u == url).map(|(_, t)| t.clone())
}

pub fn enc(s: &str) -> String {
    let mut o = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => o.push(b as char),
            b' ' => o.push('+'),
            _ => o.push_str(&format!("%{b:02X}")),
        }
    }
    o
}

fn dec(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(if b[i] == b'+' { b' ' } else { b[i] });
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

/// &amp; &lt; &#39; &#x2F; ... -> texto.
pub fn entities(s: &str) -> String {
    if !s.contains('&') {
        return s.to_string();
    }
    let named: HashMap<&str, &str> = [("amp", "&"), ("lt", "<"), ("gt", ">"), ("quot", "\""), ("apos", "'"), ("nbsp", " "), ("ndash", "–"), ("mdash", "—"), ("hellip", "…"), ("laquo", "«"), ("raquo", "»"), ("copy", "©"), ("reg", "®"), ("rsquo", "’"), ("lsquo", "‘"), ("ldquo", "“"), ("rdquo", "”"), ("middot", "·"), ("bull", "•")].into_iter().collect();
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(a) = rest.find('&') {
        out.push_str(&rest[..a]);
        let tail = &rest[a + 1..];
        let end = tail.find(';').filter(|&e| e <= 10);
        let rep = end.and_then(|e| {
            let name = &tail[..e];
            if let Some(n) = name.strip_prefix("#x").or_else(|| name.strip_prefix("#X")) {
                u32::from_str_radix(n, 16).ok().and_then(char::from_u32).map(String::from)
            } else if let Some(n) = name.strip_prefix('#') {
                n.parse::<u32>().ok().and_then(char::from_u32).map(String::from)
            } else {
                named.get(name).map(|v| v.to_string())
            }
            .map(|r| (r, e))
        });
        match rep {
            Some((r, e)) => {
                out.push_str(&r);
                rest = &tail[e + 1..];
            }
            None => {
                out.push('&');
                rest = tail;
            }
        }
    }
    out.push_str(rest);
    out
}

fn strip_tags(s: &str) -> String {
    static RE: std::sync::OnceLock<regex_lite::Regex> = std::sync::OnceLock::new();
    let re = RE.get_or_init(|| regex_lite::Regex::new(r"(?s)<[^>]*>").unwrap());
    entities(&re.replace_all(s, "")).split_whitespace().collect::<Vec<_>>().join(" ")
}

/// HTML -> texto legível: tira script/estilo/menus, quebra linhas nos blocos, marca títulos e itens de lista.
pub fn html_text(html: &str) -> (String, String) {
    let title = regex_lite::Regex::new(r"(?is)<title[^>]*>(.*?)</title>").unwrap().captures(html).map(|c| strip_tags(&c[1])).unwrap_or_default();
    let mut h = html.to_string();
    for tag in ["script", "style", "noscript", "svg", "template", "iframe", "nav", "footer", "aside", "form"] {
        let re = regex_lite::Regex::new(&format!(r"(?is)<{tag}\b.*?</{tag}\s*>")).unwrap();
        h = re.replace_all(&h, " ").to_string();
    }
    h = regex_lite::Regex::new(r"(?s)<!--.*?-->").unwrap().replace_all(&h, " ").to_string();
    // o conteúdo principal, se a página marcar (article/main) e ele não for pequeno demais
    for tag in ["article", "main"] {
        let re = regex_lite::Regex::new(&format!(r"(?is)<{tag}\b[^>]*>(.*)</{tag}\s*>")).unwrap();
        if let Some(c) = re.captures(&h) {
            if strip_tags(&c[1]).len() > 600 {
                h = c[1].to_string();
                break;
            }
        }
    }
    let heads = regex_lite::Regex::new(r"(?is)<h([1-6])[^>]*>(.*?)</h[1-6]>").unwrap();
    h = heads.replace_all(&h, |c: &regex_lite::Captures| format!("\n\n{} {}\n", "#".repeat(c[1].parse::<usize>().unwrap_or(2)), strip_tags(&c[2]))).to_string();
    h = regex_lite::Regex::new(r"(?is)<li\b[^>]*>").unwrap().replace_all(&h, "\n- ").to_string();
    h = regex_lite::Regex::new(r"(?is)<pre\b[^>]*>(.*?)</pre>").unwrap().replace_all(&h, |c: &regex_lite::Captures| {
        // código: mantém as quebras de linha
        let inner = regex_lite::Regex::new(r"(?s)<[^>]*>").unwrap().replace_all(&c[1], "").to_string();
        format!("\n```\n{}\n```\n", entities(&inner).trim_end())
    }).to_string();
    h = regex_lite::Regex::new(r"(?is)<(br|/p|/div|/tr|/section|/blockquote|/table|/ul|/ol|p|div|tr|section|blockquote|table)\b[^>]*>").unwrap().replace_all(&h, "\n").to_string();
    h = regex_lite::Regex::new(r"(?is)</t[dh]>").unwrap().replace_all(&h, " | ").to_string();
    // texto: sem tags, espaços colapsados por linha (fora dos blocos de código)
    let mut out = String::new();
    let mut in_code = false;
    for line in h.split('\n') {
        if line.trim() == "```" {
            in_code = !in_code;
            out.push_str("```\n");
            continue;
        }
        if in_code {
            out.push_str(line);
            out.push('\n');
            continue;
        }
        let t = strip_tags(line);
        if t.is_empty() {
            if !out.ends_with("\n\n") {
                out.push('\n');
            }
        } else {
            out.push_str(&t);
            out.push('\n');
        }
    }
    (title, out.trim().to_string())
}

fn client(app: &App) -> &reqwest::Client {
    &app.web
}

async fn get_text(app: &App, url: &str, secs: u64) -> Result<(u16, String, String), String> {
    let r = client(app)
        .get(url)
        .header("User-Agent", UA)
        .header("Accept", "text/html,application/xhtml+xml,application/json;q=0.9,text/plain;q=0.8,*/*;q=0.5")
        .header("Accept-Language", "pt-BR,pt;q=0.9,en;q=0.8")
        .timeout(Duration::from_secs(secs))
        .send()
        .await
        .map_err(|e| LF!("Não consegui abrir {url}: {e}", "Could not open {url}: {e}"))?;
    let status = r.status().as_u16();
    let ct = r.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_lowercase();
    let final_url = r.url().to_string();
    let bytes = r.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() > 8 * 1024 * 1024 {
        return Err(L!("Página grande demais (mais de 8 MB).", "Page too large (over 8 MB).").into());
    }
    if ct.contains("application/pdf") || bytes.starts_with(b"%PDF") {
        return Err(LF!("{final_url} é um PDF: este leitor não lê PDF. Baixe com run_command (curl/Invoke-WebRequest) e leia com uma ferramenta de PDF, ou abra no navegador.", "{final_url} is a PDF: this reader does not read PDFs. Download it with run_command (curl/Invoke-WebRequest) and read it with a PDF tool, or open it in the browser."));
    }
    Ok((status, ct, String::from_utf8_lossy(&bytes).to_string()))
}

/* ---- buscadores ---- */

async fn ddg(app: &App, q: &str, pt: bool) -> Result<Vec<Hit>, String> {
    // região só quando a pergunta é em português: forçar "br-pt" numa busca técnica em inglês traz páginas brasileiras
    // que mal têm a ver com as palavras-chave
    let kl = if pt { "br-pt" } else { "wt-wt" };
    let (st, _, html) = get_text(app, &format!("https://html.duckduckgo.com/html/?q={}&kl={kl}", enc(q)), ENGINE_TIMEOUT).await?;
    if st != 200 {
        return Err(format!("DuckDuckGo {st}"));
    }
    if html.contains("anomaly-modal") || html.contains("challenge-form") {
        return Err(L!("DuckDuckGo pediu verificação (muitas buscas seguidas)", "DuckDuckGo asked for a check (too many searches in a row)").into());
    }
    Ok(parse_ddg(&html))
}

fn parse_ddg(html: &str) -> Vec<Hit> {
    let block = regex_lite::Regex::new(r#"(?is)<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>(.*?)</a>(.*?)(?:<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>(.*?)</a>|</div>\s*</div>)"#).unwrap();
    let mut out = vec![];
    for c in block.captures_iter(html) {
        let mut url = entities(&c[1]);
        if let Some(i) = url.find("uddg=") {
            let v = &url[i + 5..];
            url = dec(v.split('&').next().unwrap_or(v));
        }
        if url.starts_with("//") {
            url = format!("https:{url}");
        }
        // anúncios do próprio DuckDuckGo
        if url.contains("duckduckgo.com/y.js") || !url.starts_with("http") {
            continue;
        }
        out.push(Hit { title: strip_tags(&c[2]), url, snippet: c.get(4).map(|m| strip_tags(m.as_str())).unwrap_or_default(), ..Default::default() });
    }
    out
}

async fn bing(app: &App, q: &str, pt: bool) -> Result<Vec<Hit>, String> {
    let lang = if pt { "&setlang=pt-BR&cc=BR" } else { "&setlang=en" };
    let (st, _, html) = get_text(app, &format!("https://www.bing.com/search?q={}{lang}", enc(q)), ENGINE_TIMEOUT).await?;
    if st != 200 {
        return Err(format!("Bing {st}"));
    }
    Ok(parse_bing(&html))
}

fn parse_bing(html: &str) -> Vec<Hit> {
    let item = regex_lite::Regex::new(r#"(?is)<li class="b_algo"[^>]*>(.*?)</li>"#).unwrap();
    let link = regex_lite::Regex::new(r#"(?is)<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>"#).unwrap();
    let para = regex_lite::Regex::new(r#"(?is)<p[^>]*>(.*?)</p>"#).unwrap();
    let mut out = vec![];
    for c in item.captures_iter(html) {
        let Some(l) = link.captures(&c[1]) else { continue };
        let mut url = entities(&l[1]);
        // links de rastreio do Bing (bing.com/ck/a?...&u=a1<base64>)
        if url.contains("bing.com/ck/") {
            if let Some(u) = url.split("&u=a1").nth(1).map(|x| x.split('&').next().unwrap_or("")) {
                use base64::Engine;
                let pad = |s: &str| format!("{s}{}", "=".repeat((4 - s.len() % 4) % 4));
                if let Ok(b) = base64::engine::general_purpose::URL_SAFE.decode(pad(u)) {
                    url = String::from_utf8_lossy(&b).to_string();
                }
            }
        }
        if !url.starts_with("http") {
            continue;
        }
        out.push(Hit { title: strip_tags(&l[2]), url, snippet: para.captures(&c[1]).map(|p| strip_tags(&p[1])).unwrap_or_default(), ..Default::default() });
    }
    out
}

async fn brave(app: &App, key: &str, q: &str, n: usize) -> Result<Vec<Hit>, String> {
    let r = client(app)
        .get(format!("https://api.search.brave.com/res/v1/web/search?q={}&count={n}", enc(q)))
        .header("X-Subscription-Token", key)
        .header("Accept", "application/json")
        .timeout(Duration::from_secs(ENGINE_TIMEOUT))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let st = r.status().as_u16();
    let v: Value = serde_json::from_slice(&r.bytes().await.map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    if st != 200 {
        return Err(format!("Brave {st}: {}", v["error"]["detail"].as_str().unwrap_or("")));
    }
    Ok(v["web"]["results"].as_array().into_iter().flatten().map(|x| Hit {
        title: strip_tags(x["title"].as_str().unwrap_or("")),
        url: x["url"].as_str().unwrap_or("").to_string(),
        snippet: strip_tags(x["description"].as_str().unwrap_or("")),
        image: x["thumbnail"]["src"].as_str().unwrap_or("").to_string(),
    }).collect())
}

async fn searxng(app: &App, base: &str, q: &str) -> Result<Vec<Hit>, String> {
    let r = client(app).get(format!("{}/search?q={}&format=json", base.trim_end_matches('/'), enc(q))).timeout(Duration::from_secs(ENGINE_TIMEOUT)).send().await.map_err(|e| e.to_string())?;
    let v: Value = serde_json::from_slice(&r.bytes().await.map_err(|e| e.to_string())?).map_err(|e| LF!("SearXNG não devolveu JSON (ative format=json no settings.yml): {e}", "SearXNG did not return JSON (enable format=json in settings.yml): {e}"))?;
    Ok(v["results"].as_array().into_iter().flatten().map(|x| Hit {
        title: x["title"].as_str().unwrap_or("").to_string(),
        url: x["url"].as_str().unwrap_or("").to_string(),
        snippet: x["content"].as_str().unwrap_or("").to_string(),
        image: x["thumbnail"].as_str().or(x["img_src"].as_str()).unwrap_or("").to_string(),
    }).collect())
}

/// Último recurso: a API de busca da Wikipedia (só texto, sem raspar HTML). Devolve no máximo `n`
/// resultados; quando é a única fonte, o texto da busca avisa que são só enciclopédicos.
async fn wikipedia(app: &App, q: &str, pt: bool, n: usize) -> Result<Vec<Hit>, String> {
    let lang = if pt { "pt" } else { "en" };
    let r = client(app)
        .get(format!("https://{lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch={}&srlimit={n}&srprop=snippet&format=json", enc(q)))
        .header("Accept", "application/json")
        .timeout(Duration::from_secs(ENGINE_TIMEOUT))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let st = r.status().as_u16();
    let v: Value = serde_json::from_slice(&r.bytes().await.map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    if st != 200 {
        return Err(format!("Wikipedia {st}"));
    }
    Ok(parse_wikipedia(&v, lang))
}

fn parse_wikipedia(v: &Value, lang: &str) -> Vec<Hit> {
    v["query"]["search"].as_array().into_iter().flatten().map(|x| {
        let title = x["title"].as_str().unwrap_or("");
        Hit {
            title: title.to_string(),
            url: format!("https://{lang}.wikipedia.org/wiki/{}", title.replace(' ', "_")),
            snippet: strip_tags(x["snippet"].as_str().unwrap_or("")),
            ..Default::default()
        }
    }).collect()
}

/// A pergunta parece português? (acentos ou palavras comuns) — decide a região do buscador.
fn looks_pt(q: &str) -> bool {
    let l = q.to_lowercase();
    if l.chars().any(|c| "ãõçáéíóúâêôà".contains(c)) {
        return true;
    }
    const W: &[&str] = &["como", "que", "para", "qual", "quais", "onde", "quando", "melhor", "melhores", "preço", "não", "com", "sem", "uma", "dos", "das", "da", "na", "em", "é", "você", "pra", "brasil", "receita", "notícias"];
    l.split(|c: char| !c.is_alphanumeric()).filter(|w| W.contains(w)).count() >= 1
}

fn fold(s: &str) -> String {
    s.to_lowercase().chars().map(|c| match c {
        'á' | 'à' | 'â' | 'ã' | 'ä' => 'a', 'é' | 'ê' | 'è' | 'ë' => 'e', 'í' | 'ì' | 'î' | 'ï' => 'i',
        'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o', 'ú' | 'ù' | 'û' | 'ü' => 'u', 'ç' => 'c', _ => c,
    }).collect()
}

/// Palavras-chave da pergunta (sem as vazias) e as frases entre aspas, que precisam aparecer.
fn keywords(q: &str) -> (Vec<String>, Vec<String>) {
    const STOP: &[&str] = &["a", "o", "as", "os", "de", "do", "da", "dos", "das", "e", "em", "no", "na", "nos", "nas", "um", "uma", "para", "por", "com", "sem", "que", "como", "qual", "quais", "se", "ou", "ao", "the", "of", "and", "or", "to", "in", "on", "for", "with", "how", "what", "is", "are", "a", "an", "do", "does", "vs", "site"];
    let f = fold(q);
    let phrases: Vec<String> = f.split('"').enumerate().filter(|(i, p)| i % 2 == 1 && !p.trim().is_empty()).map(|(_, p)| p.trim().to_string()).collect();
    let mut kw: Vec<String> = vec![];
    for w in f.split(|c: char| !(c.is_alphanumeric() || c == '.' || c == '+' || c == '#' || c == '-')) {
        let w = w.trim_matches(|c| c == '.' || c == '-');
        if w.is_empty() || STOP.contains(&w) || w.contains(':') || (w.len() < 2 && !w.chars().all(|c| c.is_ascii_digit())) {
            continue;
        }
        if !kw.iter().any(|k| k == w) {
            kw.push(w.to_string());
        }
    }
    (kw, phrases)
}

/// Ano atual (UTC), sem dependência de data: dias desde a época -> data civil (algoritmo de Hinnant).
fn current_year() -> i64 {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) as i64;
    let z = secs.div_euclid(86400) + 719468;
    let era = z.div_euclid(146097);
    let doe = z.rem_euclid(146097);
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    if m <= 2 { y + 1 } else { y }
}

/// A pergunta pede atualidade? (ano atual/anterior, "hoje", "recente", "notícias"...)
fn wants_fresh(q: &str) -> bool {
    let f = fold(q);
    let y = current_year();
    if f.split(|c: char| !c.is_alphanumeric()).any(|w| w == y.to_string() || w == (y - 1).to_string()) {
        return true;
    }
    const W: &[&str] = &["hoje", "agora", "atual", "atuais", "recente", "recentes", "ultimas", "ultimos", "noticias", "news", "lancamento"];
    f.split(|c: char| !c.is_alphanumeric()).any(|w| W.contains(&w))
}

/// O texto menciona o ano atual ou o anterior (como ano isolado, não parte de outro número)?
fn mentions_recent_year(text: &str, year: i64) -> bool {
    let f = fold(text);
    let (a, b) = (year.to_string(), (year - 1).to_string());
    f.split(|c: char| !c.is_alphanumeric()).any(|w| w == a || w == b)
}

/// Domínio com autoridade para o assunto (enciclopédia, código-fonte, documentação oficial).
fn authority_bonus(url: &str) -> f32 {
    let host = url.split("://").nth(1).unwrap_or(url).split('/').next().unwrap_or("").trim_start_matches("www.").to_lowercase();
    if host.ends_with("wikipedia.org")
        || host == "github.com"
        || host.ends_with("github.io")
        || host.starts_with("docs.")
        || host == "developer.mozilla.org"
        || host == "learn.microsoft.com"
        || host == "docs.python.org"
        || host == "docs.rs"
        || host == "stackoverflow.com"
    {
        0.1
    } else {
        0.0
    }
}

/// Quanto o resultado tem a ver com a pergunta: fração das palavras-chave no título/link/trecho
/// (título vale mais), mais um empurrão pequeno por autoridade do domínio e, quando a pergunta
/// pede atualidade, por mencionar o ano atual/anterior. Nunca passa de 1,0.
fn relevance(h: &Hit, kw: &[String], phrases: &[String], fresh: bool) -> f32 {
    if kw.is_empty() {
        return 1.0;
    }
    let (t, u, sn) = (fold(&h.title), fold(&h.url), fold(&h.snippet));
    let mut got = 0.0;
    for k in kw {
        // palavras curtas só contam inteiras (senão "go" casa com "google")
        let has = |s: &str| if k.len() <= 3 { s.split(|c: char| !c.is_alphanumeric() && c != '.' && c != '+' && c != '#').any(|w| w == k) } else { s.contains(k.as_str()) };
        got += if has(&t) { 1.0 } else if has(&u) || has(&sn) { 0.7 } else { 0.0 };
    }
    let mut r = got / kw.len() as f32;
    for p in phrases {
        if !(t.contains(p.as_str()) || sn.contains(p.as_str())) {
            r *= 0.4;
        }
    }
    r += authority_bonus(&h.url);
    if fresh && mentions_recent_year(&format!("{} {}", h.title, h.snippet), current_year()) {
        r += 0.1;
    }
    r.min(1.0)
}

/// Reordena pela relevância (estável: empate mantém a ordem do buscador) e descarta o que não
/// tem nada a ver — mas nunca esvazia a lista: pergunta de nicho com poucos termos fica com os
/// 3 melhores mesmo abaixo do corte (antes ficava com todos os fracos).
fn ordenar(hits: Vec<Hit>, kw: &[String], phrases: &[String], fresh: bool, n: usize) -> Vec<Hit> {
    let mut scored: Vec<(f32, usize, Hit)> = hits.into_iter().enumerate().map(|(i, h)| (relevance(&h, kw, phrases, fresh), i, h)).collect();
    scored.sort_by(|a, b| {
        let ka = (a.0 * 4.0).round() as i32; // faixas, para não bagunçar a ordem do buscador por diferenças pequenas
        let kb = (b.0 * 4.0).round() as i32;
        kb.cmp(&ka).then(a.1.cmp(&b.1))
    });
    let good = scored.iter().filter(|x| x.0 >= 0.34).count();
    if good >= 3 {
        scored.retain(|x| x.0 >= 0.34);
    } else {
        scored.truncate(3);
    }
    scored.truncate(n);
    scored.into_iter().map(|x| x.2).collect()
}

/// Junta duas listas alternando (mantém a ordem de cada buscador) e tira repetidos.
fn merge(a: Vec<Hit>, b: Vec<Hit>) -> Vec<Hit> {
    let mut out = vec![];
    let mut seen = std::collections::HashSet::new();
    let (mut a, mut b) = (a.into_iter(), b.into_iter());
    loop {
        let (x, y) = (a.next(), b.next());
        if x.is_none() && y.is_none() {
            break;
        }
        for h in [x, y].into_iter().flatten() {
            let k = h.url.trim_end_matches('/').trim_start_matches("https://").trim_start_matches("http://").trim_start_matches("www.").to_string();
            if seen.insert(k) {
                out.push(h);
            }
        }
    }
    out
}

/// web_search: a lista de resultados (para o modelo) e os mesmos dados estruturados (para os cartões no chat).
pub async fn search(app: &App, args: &Value) -> Result<(String, Value), String> {
    let q = args.get("query").and_then(Value::as_str).unwrap_or("").trim().to_string();
    if q.is_empty() {
        return Err(L!("Falta o que pesquisar (query).", "Missing what to search for (query).").into());
    }
    let n = args.get("count").and_then(Value::as_u64).unwrap_or(8).clamp(1, 15) as usize;
    let cfg = app.cfg().web_search.clone();
    let pt = looks_pt(&q);
    let mut used = String::new();
    let mut errs = vec![];
    let (kw, phrases) = keywords(&q);
    let fresh = wants_fresh(&q);
    let weak = |v: &[Hit]| v.iter().take(5).filter(|h| relevance(h, &kw, &phrases, fresh) >= 0.5).count() < 2;
    // tier 0: provedor configurado (Brave com chave ou SearXNG próprio)
    let mut hits = match cfg.provider.as_str() {
        "brave" if !cfg.key.is_empty() => { used = "brave".into(); brave(app, &cfg.key, &q, n.max(10)).await.unwrap_or_else(|e| { errs.push(e); vec![] }) }
        "searxng" if !cfg.url.is_empty() => { used = "searxng".into(); searxng(app, &cfg.url, &q).await.unwrap_or_else(|e| { errs.push(e); vec![] }) }
        _ => vec![],
    };
    // tier 1: DuckDuckGo e Bing ao mesmo tempo, juntos — um cobre o que o outro erra
    if hits.is_empty() || weak(&hits) {
        let (d, b) = tokio::join!(ddg(app, &q, pt), bing(app, &q, pt));
        let d = d.unwrap_or_else(|e| { errs.push(e); vec![] });
        let b = b.unwrap_or_else(|e| { errs.push(e); vec![] });
        let mut names = vec![];
        if !used.is_empty() && !hits.is_empty() { names.push(used.clone()); }
        if !d.is_empty() { names.push("duckduckgo".into()); }
        if !b.is_empty() { names.push("bing".into()); }
        used = names.join("+");
        hits = merge(merge(hits, d), b);
    }
    // tier 2: último recurso, a API da Wikipedia (nunca raspa HTML e quase nunca bloqueia)
    if hits.is_empty() || weak(&hits) {
        let w = wikipedia(app, &q, pt, n.max(10)).await.unwrap_or_else(|e| { errs.push(e); vec![] });
        if !w.is_empty() {
            used = if used.is_empty() { "wikipedia".into() } else { format!("{used}+wikipedia") };
            hits = merge(hits, w);
        }
    }
    if hits.is_empty() {
        return Err(if errs.is_empty() { LF!("Nada encontrado para \"{q}\".", "Nothing found for \"{q}\".") } else { LF!("A pesquisa falhou: {}", "The search failed: {}", errs.join("; ")) });
    }
    // reordena pela relevância (autoridade e recência entram no score) e descarta o que não tem
    // nada a ver — mas nunca esvazia a lista (ver `ordenar`)
    let hits = ordenar(hits, &kw, &phrases, fresh, n);
    let low = hits.iter().filter(|h| relevance(h, &kw, &phrases, fresh) >= 0.5).count() < 2;
    let wiki_note = if used == "wikipedia" { L!("\n\nSó a Wikipedia respondeu: os resultados abaixo são enciclopédicos. Para notícias e fatos recentes, tente de novo mais tarde.", "\n\nOnly Wikipedia answered: the results below are encyclopedic. For news and recent facts, try again later.") } else { "" };
    let text = hits.iter().enumerate().map(|(i, h)| format!("[{}] {}\n{}\n{}", i + 1, h.title, h.url, h.snippet)).collect::<Vec<_>>().join("\n\n");
    let tip = if low {
        L!("\n\nAtenção: poucos resultados têm as palavras-chave. Reformule com menos palavras e os termos exatos (nome do produto, versão, mensagem de erro entre aspas), em inglês se for assunto técnico, ou use site:dominio.com.", "\n\nNote: few results contain the keywords. Rephrase with fewer words and the exact terms (product name, version, error message in quotes), in English for technical topics, or use site:domain.com.")
    } else {
        ""
    };
    let text = format!("{}{}{}\n\n{}", text, tip, wiki_note, L!("IMPORTANTE: estes são só trechos curtos. Antes de responder, leia com web_fetch as páginas que importam e responda com base no conteúdo delas, citando as fontes como [título](url). Não responda só com os trechos.", "IMPORTANT: these are only short snippets. Before answering, read the pages that matter with web_fetch and answer based on their content, citing sources as [title](url). Do not answer from the snippets alone."));
    let data = json!({ "query": q, "engine": used, "results": hits.iter().map(|h| { let mut o = json!({"title": h.title, "url": h.url, "snippet": h.snippet}); if !h.image.is_empty() { o["image"] = json!(h.image); } o }).collect::<Vec<_>>() });
    Ok((text, data))
}

/// Página de resultados de busca (Google, Bing, DuckDuckGo...): o conteúdo está nos trechos do
/// web_search; baixar a página não traz nada — ela monta os resultados com JavaScript.
fn eh_pagina_busca(url: &str) -> bool {
    let u = url.to_lowercase();
    ["google.com/search", "bing.com/search", "duckduckgo.com/html", "search.yahoo.com",
     "search.brave.com", "mojeek.com/search", "startpage.com/sp/search"]
        .iter().any(|p| u.contains(p))
}

/// Marcas de desafio/anti-robô no HTML (Cloudflare, DataDome, Akamai...): a página
/// monta o conteúdo com JavaScript ou pede verificação — a leitura direta não resolve.
/// É o gatilho da segunda tentativa no navegador, não um veredito: "cloudflare" e
/// "akamai" ficaram fora (aparecem no rodapé de página normal); o resto só dispara
/// quando o texto extraído é curto (ver `fetch`), como no detector do MiniMax.
fn eh_desafio(body: &str) -> bool {
    let b = body.to_lowercase();
    ["cf-chl", "cf-turnstile", "challenge-platform", "attention required",
     "verify you are human", "checking your browser", "just a moment",
     "enable javascript", "datadome", "captcha", "anomaly-modal", "challenge-form",
     "arkose", "perimeterx", "_incapsula_resource", "security check",
     "complete the challenge"]
        .iter().any(|m| b.contains(m))
}

/// Segunda tentativa do web_fetch: abre a URL no navegador sem janela.
/// Se o navegador também falhar, o erro é terminal (não há terceira via).
async fn via_navegador(app: &App, url: &str, motivo: &str) -> Result<(String, String), String> {
    match app.browser_fetch.fetch_text(&app.http, url).await {
        Ok(t) => Ok(t),
        Err(e) => Err(LF!("{motivo}, e o navegador também não conseguiu ler a página ({e}). Use os trechos do web_search ou busque outra fonte.", "{motivo}, and the browser could not read the page either ({e}). Use the web_search snippets or another source.")),
    }
}

/// web_fetch: o texto da página, em pedaços (offset em caracteres).
pub async fn fetch(app: &App, args: &Value) -> Result<(String, Value), String> {
    let mut url = args.get("url").and_then(Value::as_str).unwrap_or("").trim().to_string();
    if url.is_empty() {
        return Err(L!("Falta a URL.", "Missing the URL.").into());
    }
    if !url.starts_with("http://") && !url.starts_with("https://") {
        url = format!("https://{url}");
    }
    if eh_pagina_busca(&url) {
        return Err(L!("Isso é uma página de resultados de busca: o conteúdo está nos trechos do web_search, não dá para ler a página de busca com web_fetch. Não tente de novo — use os trechos ou outra fonte.", "That is a search results page: the content is in the web_search snippets, a search page cannot be read with web_fetch. Do not try again — use the snippets or another source.").into());
    }
    let offset = args.get("offset").and_then(Value::as_u64).unwrap_or(0) as usize;
    let max = args.get("max_chars").and_then(Value::as_u64).unwrap_or(12000).clamp(1000, 40000) as usize;
    // Cache só vale quando o texto é substancial: texto curto guardado de uma
    // leitura direta falhada volta a cair na segunda tentativa (navegador).
    let cached_ok = cached(&url).filter(|t| {
        let (_, body) = t.split_once('\n').unwrap_or(("", t));
        body.chars().count() >= 200
    });
    let (title, text) = match cached_ok {
        Some(t) => {
            let (ti, body) = t.split_once('\n').unwrap_or(("", &t));
            (ti.to_string(), body.to_string())
        }
        None => {
            let (st, ct, body) = get_text(app, &url, 30).await?;
            if st == 403 || st == 429 || st == 503 {
                // Bloqueio: segunda tentativa no navegador sem janela.
                let (ti, tx) = via_navegador(app, &url, &LF!("A página respondeu {st}", "The page answered {st}")).await?;
                remember(&url, &format!("{ti}\n{tx}"));
                (ti, tx)
            } else if st >= 400 {
                return Err(LF!("A página respondeu {st}. Não tente de novo do mesmo jeito: use os trechos do web_search ou busque outra fonte.", "The page answered {st}. Do not try again the same way: use the web_search snippets or another source."));
            } else {
                let is_html = ct.contains("html") || body.trim_start().starts_with('<');
                if is_html {
                    let img = og_image(&body, &url);
                    if !img.is_empty() {
                        let mut o = OG.lock().unwrap();
                        o.retain(|(u, _)| u != &url);
                        o.push((url.clone(), img));
                        if o.len() > 200 { o.remove(0); }
                    }
                }
                let desafio = is_html && eh_desafio(&body);
                let (ti, tx) = if is_html { html_text(&body) } else { (String::new(), body) };
                let n = tx.chars().count();
                if n < 200 || (n < 1000 && desafio) {
                    // Vazia ou desafio JS: segunda tentativa no navegador sem janela.
                    let (bi, bx) = via_navegador(app, &url, L!("A leitura direta veio quase vazia ou com desafio", "The direct read came almost empty or with a challenge")).await?;
                    remember(&url, &format!("{bi}\n{bx}"));
                    (bi, bx)
                } else {
                    remember(&url, &format!("{ti}\n{tx}"));
                    (ti, tx)
                }
            }
        }
    };
    let chars: Vec<char> = text.chars().collect();
    if chars.len() < 200 && offset == 0 {
        return Err(LF!("A página veio quase vazia ({} caracteres) e o navegador também não conseguiu ler o conteúdo. Use os trechos do web_search ou busque outra fonte.", "The page came almost empty ({} characters) and the browser could not read the content either. Use the web_search snippets or another source.", chars.len()));
    }
    let end = (offset + max).min(chars.len());
    let part: String = chars[offset.min(chars.len())..end].iter().collect();
    let more = if end < chars.len() { LF!("\n\n[caracteres {offset}–{end} de {}; para continuar, web_fetch com offset={end}]", "\n\n[characters {offset}–{end} of {}; to continue, web_fetch with offset={end}]", chars.len()) } else { String::new() };
    let head = if title.is_empty() { format!("{url}\n\n") } else { format!("# {title}\n{url}\n\n") };
    let image = OG.lock().unwrap().iter().find(|(u, _)| u == &url).map(|(_, i)| i.clone()).unwrap_or_default();
    let mut data = json!({ "url": url, "title": title, "chars": chars.len() });
    if !image.is_empty() { data["image"] = json!(image); }
    Ok((format!("{head}{part}{more}"), data))
}

#[cfg(test)]
mod t {
    use super::{keywords, looks_pt, og_image, relevance, Hit};

    #[test]
    fn pagina_de_busca() {
        assert!(super::eh_pagina_busca("https://www.google.com/search?q=rust"));
        assert!(super::eh_pagina_busca("https://www.bing.com/search?q=rust&setlang=pt-BR"));
        assert!(super::eh_pagina_busca("https://html.duckduckgo.com/html/?q=rust&kl=br-pt"));
        assert!(!super::eh_pagina_busca("https://doc.rust-lang.org/book/"));
        assert!(!super::eh_pagina_busca("https://github.com/rust-lang/rust"));
    }

    #[test]
    fn desafio() {
        assert!(super::eh_desafio("<title>Just a moment...</title>"));
        assert!(super::eh_desafio("cf-chl challenge-platform"));
        assert!(super::eh_desafio("enable javascript and cookies to continue"));
        assert!(super::eh_desafio("checking your browser before accessing the site"));
        assert!(!super::eh_desafio("<html><body>conteúdo normal da página</body></html>"));
    }
    #[test]
    fn capa_da_pagina() {
        assert_eq!(og_image(r#"<head><meta content="/img/capa.jpg" property="og:image"></head>"#, "https://site.com/a/b"), "https://site.com/img/capa.jpg");
        assert_eq!(og_image(r#"<meta name="twitter:image" content="https://x.com/i.png">"#, "https://site.com"), "https://x.com/i.png");
        assert_eq!(og_image("<p>nada</p>", "https://site.com"), "");
    }

    #[test]
    fn relevancia() {
        let (kw, ph) = keywords("llama.cpp flash attention \"out of memory\"");
        assert!(kw.contains(&"llama.cpp".to_string()) && kw.contains(&"flash".to_string()), "{kw:?}");
        let bom = Hit { title: "llama.cpp: flash attention out of memory".into(), url: "https://github.com/ggml-org/llama.cpp/issues/1".into(), snippet: "".into(), ..Default::default() };
        let ruim = Hit { title: "Lanterna flash em promoção".into(), url: "https://loja.com.br".into(), snippet: "Atenção às ofertas".into(), ..Default::default() };
        assert!(relevance(&bom, &kw, &ph, false) > 0.9);
        assert!(relevance(&ruim, &kw, &ph, false) < 0.34);
        assert!(looks_pt("como configurar o llama.cpp"));
        assert!(!looks_pt("llama.cpp flash attention vram"));
        let (kw, _) = keywords("go generics tutorial");
        let g = Hit { title: "Google Fonts".into(), url: "https://google.com".into(), snippet: "".into(), ..Default::default() };
        assert!(relevance(&g, &kw, &[], false) < 0.34);
    }
    #[test]
    fn wikipedia_parseia_a_api() {
        let v: serde_json::Value = serde_json::from_str(r#"{"query":{"search":[{"title":"Llama (genus)","snippet":"The <span class=\"searchmatch\">llama</span> is a domesticated South American camelid."},{"title":"LLaMA","snippet":"LLaMA is a family of large language models."}]}}"#).unwrap();
        let h = super::parse_wikipedia(&v, "en");
        assert_eq!(h.len(), 2);
        assert_eq!(h[0].url, "https://en.wikipedia.org/wiki/Llama_(genus)");
        assert_eq!(h[0].snippet, "The llama is a domesticated South American camelid.");
        assert!(super::parse_wikipedia(&serde_json::json!({}), "pt").is_empty());
    }
    #[test]
    fn relevancia_tem_autoridade_e_recencia() {
        let (kw, _) = keywords("llama flash attention");
        // base 0,9 (2 palavras no título + 1 no trecho) para o bônus de autoridade aparecer
        let gen = Hit { title: "llama flash".into(), url: "https://blog-qualquer.com/a".into(), snippet: "attention".into(), ..Default::default() };
        let gh = Hit { title: "llama flash".into(), url: "https://github.com/ggml-org/llama.cpp".into(), snippet: "attention".into(), ..Default::default() };
        assert!(super::relevance(&gh, &kw, &[], false) > super::relevance(&gen, &kw, &[], false));
        assert_eq!(super::authority_bonus("https://pt.wikipedia.org/wiki/Llama"), 0.1);
        assert_eq!(super::authority_bonus("https://docs.rs/crate/serde"), 0.1);
        assert_eq!(super::authority_bonus("https://loja.com.br/oferta"), 0.0);
        let y = super::current_year();
        assert!(y >= 2026);
        assert!(super::mentions_recent_year(&format!("lancado em {y}"), y));
        assert!(super::mentions_recent_year(&format!("versao de {}", y - 1), y));
        assert!(!super::mentions_recent_year("versao 20261", y));
        assert!(!super::mentions_recent_year("nada aqui", y));
        assert!(super::wants_fresh("quais as noticias de hoje sobre IA"));
        assert!(super::wants_fresh(&format!("lancamentos de {y}")));
        assert!(!super::wants_fresh("como compilar o llama.cpp"));
        // base 0,9 para o bônus de recência aparecer (com base 1,0 o teto o esconderia)
        let velho = Hit { title: "llama flash".into(), url: "https://blog-qualquer.com/a".into(), snippet: "attention texto antigo".into(), ..Default::default() };
        let novo = Hit { title: format!("llama flash {y}"), url: "https://blog-qualquer.com/b".into(), snippet: "attention".into(), ..Default::default() };
        assert!(super::relevance(&novo, &kw, &[], true) > super::relevance(&velho, &kw, &[], true));
        assert_eq!(super::relevance(&novo, &kw, &[], false), super::relevance(&velho, &kw, &[], false));
    }
    #[test]
    fn ordenar_garante_minimo() {
        let (kw, ph) = keywords("zxqv kwyj");
        let fracos: Vec<Hit> = (0..5).map(|i| Hit { title: format!("Coisa {i}"), url: format!("https://site{i}.com"), snippet: "".into(), ..Default::default() }).collect();
        let top = super::ordenar(fracos, &kw, &ph, false, 8);
        assert_eq!(top.len(), 3);
        assert_eq!(top[0].title, "Coisa 0");
        let (kw, ph) = keywords("llama flash");
        let mut hits: Vec<Hit> = (0..3).map(|i| Hit { title: format!("llama flash {i}"), url: format!("https://a{i}.com"), snippet: "".into(), ..Default::default() }).collect();
        hits.push(Hit { title: "Nada a ver".into(), url: "https://b.com".into(), snippet: "".into(), ..Default::default() });
        hits.push(Hit { title: "Outra coisa".into(), url: "https://c.com".into(), snippet: "".into(), ..Default::default() });
        let bons = super::ordenar(hits, &kw, &ph, false, 8);
        assert_eq!(bons.len(), 3);
        assert!(bons.iter().all(|h| h.title.contains("llama")));
    }
    #[test]
    fn html_vira_texto() {
        let h = r#"<html><head><title>Teste &amp; cia</title><style>x{}</style></head><body><nav>menu</nav>
            <main><h1>Título</h1><p>Primeiro&nbsp;parágrafo com <a href="x">link</a> e bastante texto para passar do mínimo de conteúdo.</p>
            <ul><li>um</li><li>dois</li></ul><pre><code>fn main() {
    println!("oi");
}</code></pre><script>alert(1)</script>
            <p>Mais texto aqui para que o main tenha conteúdo suficiente e seja escolhido como principal pelo extrator de texto da página. Repetindo para garantir que passe de seiscentos caracteres no total, o que é o limite para usar o main. Mais algumas palavras, e mais algumas, e mais outras ainda, só para completar o tamanho necessário do teste com sobra suficiente.</p></main><footer>rodapé</footer></body></html>"#;
        let (t, x) = super::html_text(h);
        assert_eq!(t, "Teste & cia");
        assert!(x.contains("# Título"), "{x}");
        assert!(x.contains("Primeiro parágrafo com link"), "{x}");
        assert!(x.contains("- um"), "{x}");
        assert!(x.contains("    println!(\"oi\");"), "{x}");
        assert!(!x.contains("menu") && !x.contains("alert") && !x.contains("rodapé"), "{x}");
    }
    #[test]
    fn le_resultados_do_ddg_e_do_bing() {
        let d = r#"<div class="result results_links results_links_deep web-result "><div class="links_main links_deep result__body">
<h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fgithub.com%2Fggml-org%2Fllama.cpp&amp;rut=abc">ggml-org/<b>llama.cpp</b>: LLM inference</a></h2>
<div class="result__extras"><a class="result__url" href="x">github.com</a></div>
<a class="result__snippet" href="//duckduckgo.com/l/?uddg=x">Inference of <b>LLaMA</b> in C/C++</a><div class="clear"></div></div></div>
<div class="result result--ad"><h2 class="result__title"><a rel="nofollow" class="result__a" href="https://duckduckgo.com/y.js?ad=1">Anúncio</a></h2></div></div>"#;
        let h = super::parse_ddg(d);
        assert_eq!(h.len(), 1);
        assert_eq!(h[0].url, "https://github.com/ggml-org/llama.cpp");
        assert_eq!(h[0].title, "ggml-org/llama.cpp: LLM inference");
        assert_eq!(h[0].snippet, "Inference of LLaMA in C/C++");
        let b = r#"<ol id="b_results"><li class="b_algo" data-id=""><div class="b_tpcn"></div><h2 class=""><a target="_blank" href="https://www.bing.com/ck/a?!&amp;&amp;p=1&amp;u=a1aHR0cHM6Ly9leGFtcGxlLmNvbS9h&amp;ntb=1">Exemplo <strong>A</strong></a></h2><div class="b_caption"><p class="b_lineclamp2">Trecho do <strong>exemplo</strong>.</p></div></li></ol>"#;
        let h = super::parse_bing(b);
        assert_eq!(h.len(), 1);
        assert_eq!(h[0].url, "https://example.com/a");
        assert_eq!(h[0].title, "Exemplo A");
        assert_eq!(h[0].snippet, "Trecho do exemplo.");
    }
    #[test]
    fn codifica_e_entidades() {
        assert_eq!(super::enc("a b&c"), "a+b%26c");
        assert_eq!(super::dec("https%3A%2F%2Fx.com%2Fa%3Fb%3D1"), "https://x.com/a?b=1");
        assert_eq!(super::entities("&lt;a&gt; &#39;x&#x27; &foo;"), "<a> 'x' &foo;");
    }
}
