//! Controle de navegador pelo protocolo de depuração do Chromium (Edge ou Chrome).
//! O studio abre uma janela própria do navegador, com perfil separado, e a controla por WebSocket.

use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;
use tokio::sync::Mutex;
use tokio_tungstenite::tungstenite::Message;

type Ws = tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;

struct Session {
    ws: Ws,
    next: u64,
}

/// Transmissão ao vivo da página (Page.startScreencast): o Chrome manda um quadro JPEG cada vez que a tela muda.
/// Uma conexão própria com a aba recebe os quadros e guarda o último; quem assiste (o painel, por MJPEG) é
/// avisado a cada quadro novo. Sem ninguém assistindo, a transmissão para.
#[derive(Clone)]
pub struct Cast {
    frame: std::sync::Arc<tokio::sync::watch::Sender<Option<std::sync::Arc<Vec<u8>>>>>,
    viewers: std::sync::Arc<std::sync::atomic::AtomicUsize>,
    running: std::sync::Arc<std::sync::atomic::AtomicBool>,
}

impl Cast {
    fn new() -> Self {
        Cast { frame: std::sync::Arc::new(tokio::sync::watch::channel(None).0), viewers: Default::default(), running: Default::default() }
    }
}

/// Conta quem está assistindo; ao sair (o painel fechou a conexão), desconta.
pub struct Viewer(std::sync::Arc<std::sync::atomic::AtomicUsize>);
impl Drop for Viewer {
    fn drop(&mut self) {
        self.0.fetch_sub(1, std::sync::atomic::Ordering::SeqCst);
    }
}

/// Chave do endereço da transmissão (o <img> não manda o cabeçalho X-Studio): nova a cada vez que o studio
/// abre, derivada da chave do executor sem revelá-la, e só entregue pela rota de estado (que exige o cabeçalho).
pub fn stream_key() -> &'static str {
    static K: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    K.get_or_init(|| {
        use sha2::Digest;
        let d = sha2::Sha256::digest(format!("navegador-ao-vivo:{}", crate::jobs::exec_token()).as_bytes());
        d.iter().take(16).map(|b| format!("{b:02x}")).collect()
    })
}

/// Aceleração de hardware no Chrome sem janela (que por padrão desenha por software): no Windows pelo
/// Direct3D 11, no Mac pelo Metal. No Linux sem tela o padrão fica. STUDIO_BROWSER_GPU=0 desliga.
fn gpu_args() -> Vec<&'static str> {
    if std::env::var("STUDIO_BROWSER_GPU").is_ok_and(|v| v == "0") {
        return vec![];
    }
    if cfg!(windows) {
        vec!["--enable-gpu", "--use-angle=d3d11", "--enable-gpu-rasterization"]
    } else if cfg!(target_os = "macos") {
        vec!["--enable-gpu", "--use-angle=metal", "--enable-gpu-rasterization"]
    } else {
        vec![]
    }
}

/// Gravação da tela do navegador (browser_record): guarda os quadros da transmissão ao vivo, com o tempo de
/// cada um, numa pasta; ao parar, escolhe os momentos em que a tela mudou e monta um .mp4 (com o FFmpeg).
struct Rec {
    dir: PathBuf,
    mp4: PathBuf,
    video: bool,
    stop: std::sync::Arc<std::sync::atomic::AtomicBool>,
    task: tokio::task::JoinHandle<(Vec<(PathBuf, f64)>, f64)>,
}

const REC_MAX_SECS: u64 = 120;

pub struct Browser {
    profile: PathBuf,
    port: u16,
    /// Aba desta conversa ("" = a primeira página do navegador, como no web_fetch).
    key: String,
    /// Id da aba (alvo do protocolo de depuração) desta conversa, quando ela já tem uma.
    target: std::sync::Arc<std::sync::Mutex<Option<String>>>,
    /// Último uso (contador crescente), para fechar a aba mais esquecida quando passa do limite.
    used: AtomicU64,
    headless: bool,
    pub cast: Cast,
    rec: Mutex<Option<Rec>>,
    session: Mutex<Option<Session>>,
    lifecycle: Mutex<()>,
    /// Geração ímpar durante o fechamento. Uma operação anterior não deve relançar o navegador.
    generation: AtomicU64,
    /// trava a operação inteira (navegar + esperar + ler): sem ela, dois
    /// web_fetch concorrentes poderiam trocar de aba no meio da leitura.
    op: Mutex<()>,
    /// o usuário assumiu o mouse: as ferramentas do agente que mexem na
    /// página ficam bloqueadas até ele devolver (só leitura passa).
    takeover: std::sync::Mutex<bool>,
}

const SNAPSHOT_JS: &str = r#"(() => {
  const sel = 'a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=link],[role=checkbox],[role=tab],[role=menuitem],[role=option],[contenteditable=""],[contenteditable=true],[onclick],summary';
  document.querySelectorAll('[data-sid]').forEach(e => e.removeAttribute('data-sid'));
  const vis = e => { const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const s = getComputedStyle(e); return s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
  const items = []; let n = 0;
  for (const e of document.querySelectorAll(sel)) {
    if (!vis(e)) continue;
    if (n >= 300) break;
    n++; e.setAttribute('data-sid', n);
    const tag = e.tagName.toLowerCase();
    const type = e.getAttribute('type') || e.getAttribute('role') || '';
    const label = (e.getAttribute('aria-label') || e.innerText || e.value || e.getAttribute('placeholder') || e.getAttribute('title') || e.getAttribute('alt') || e.getAttribute('name') || '').trim().replace(/\s+/g, ' ').slice(0, 90);
    let extra = '';
    if (tag === 'a') extra = ' -> ' + (e.getAttribute('href') || '').slice(0, 90);
    if ((tag === 'input' || tag === 'textarea') && e.value && type !== 'password') extra += ' = "' + String(e.value).slice(0, 50) + '"';
    if (e.disabled) extra += ' (desativado)';
    items.push('[' + n + '] ' + tag + (type ? '(' + type + ')' : '') + ' "' + label + '"' + extra);
  }
  const text = (document.body ? document.body.innerText : '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return JSON.stringify({ title: document.title, url: location.href, text, items });
})()"#;

pub fn find_exe() -> Option<PathBuf> {
    if let Some(p) = std::env::var_os("STUDIO_BROWSER") {
        return Some(PathBuf::from(p));
    }
    #[cfg(windows)]
    {
        let mut c: Vec<PathBuf> = vec![];
        for var in ["ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"] {
            if let Some(base) = std::env::var_os(var) {
                let b = PathBuf::from(base);
                c.push(b.join(r"Microsoft\Edge\Application\msedge.exe"));
                c.push(b.join(r"Google\Chrome\Application\chrome.exe"));
            }
        }
        c.into_iter().find(|p| p.is_file())
    }
    #[cfg(not(windows))]
    {
        ["chromium", "chromium-browser", "google-chrome", "microsoft-edge"].iter().find_map(|n| which::which(n).ok())
    }
}

/// Tecla especial em (key, code, windowsVirtualKeyCode, texto do char).
fn key_parts(key: &str) -> Option<(&'static str, u32, &'static str)> {
    Some(match key.to_lowercase().as_str() {
        "enter" => ("Enter", 13, "\r"),
        "tab" => ("Tab", 9, ""),
        "escape" | "esc" => ("Escape", 27, ""),
        "backspace" => ("Backspace", 8, ""),
        "arrowdown" | "down" => ("ArrowDown", 40, ""),
        "arrowup" | "up" => ("ArrowUp", 38, ""),
        "arrowleft" | "left" => ("ArrowLeft", 37, ""),
        "arrowright" | "right" => ("ArrowRight", 39, ""),
        "pagedown" => ("PageDown", 34, ""),
        "pageup" => ("PageUp", 33, ""),
        "delete" | "del" => ("Delete", 46, ""),
        "home" => ("Home", 36, ""),
        "end" => ("End", 35, ""),
        _ => return None,
    })
}

impl Browser {
    // o navegador interno da conversa (perfil `navegador-interno`, porta 9335) é montado por `Tabs::internal`,
    // uma aba por conversa

    /// Instância sem janela para o web_fetch: porta própria (9334) e perfil
    /// próprio (`navegador-fetch`), para não roubar a janela do usuário nem
    /// disputar o perfil do navegador visível. Os cookies ficam no perfil:
    /// depois que um site libera uma vez, as próximas visitas passam direto.
    pub fn fetch_headless(root: &Path) -> Self {
        Self::new(root.join("navegador-fetch"), 9334, String::new())
    }

    fn new(profile: PathBuf, port: u16, key: String) -> Self {
        Self { profile, port, key, target: Default::default(), used: AtomicU64::new(use_tick()), headless: true, cast: Cast::new(), rec: Mutex::new(None), session: Mutex::new(None), lifecycle: Mutex::new(()), generation: AtomicU64::new(0), op: Mutex::new(()), takeover: std::sync::Mutex::new(false) }
    }

    fn current_generation(&self, generation: u64) -> bool {
        generation % 2 == 0 && self.generation.load(Ordering::SeqCst) == generation
    }

    fn takeover_on(&self) -> bool {
        self.takeover.lock().map(|g| *g).unwrap_or(false)
    }

    /// Endereço de controle da aba: a desta conversa (criada na primeira vez) ou, sem conversa, a primeira página.
    async fn tab_ws_url(http: &reqwest::Client, port: u16, key: &str, target: &std::sync::Arc<std::sync::Mutex<Option<String>>>) -> Result<String, String> {
        if key.is_empty() {
            return Self::page_ws_url(http, port).await;
        }
        let base = format!("http://127.0.0.1:{port}");
        let known = target.lock().ok().and_then(|g| g.clone());
        if let Some(id) = known {
            let list: Value = http.get(format!("{base}/json/list")).timeout(Duration::from_secs(3)).send().await.map_err(|e| e.to_string())?.bytes().await.map_err(|e| e.to_string()).and_then(|b| serde_json::from_slice(&b).map_err(|e| e.to_string()))?;
            if let Some(p) = list.as_array().and_then(|a| a.iter().find(|t| t["id"].as_str() == Some(id.as_str()))) {
                return Ok(p["webSocketDebuggerUrl"].as_str().unwrap_or("").to_string());
            }
        }
        // primeira vez (ou o navegador reiniciou): uma aba nova só desta conversa
        let t: Value = http.put(format!("{base}/json/new?about:blank")).send().await.map_err(|e| e.to_string())?.bytes().await.map_err(|e| e.to_string()).and_then(|b| serde_json::from_slice(&b).map_err(|e| e.to_string()))?;
        if let Ok(mut g) = target.lock() {
            *g = t["id"].as_str().map(str::to_string);
        }
        Ok(t["webSocketDebuggerUrl"].as_str().unwrap_or("").to_string())
    }

    async fn page_ws_url(http: &reqwest::Client, port: u16) -> Result<String, String> {
        let base = format!("http://127.0.0.1:{port}");
        let list: Value = http.get(format!("{base}/json/list")).timeout(Duration::from_secs(3)).send().await.map_err(|e| e.to_string())?.bytes().await.map_err(|e| e.to_string()).and_then(|b| serde_json::from_slice(&b).map_err(|e| e.to_string()))?;
        if let Some(p) = list.as_array().and_then(|a| a.iter().find(|t| t["type"] == "page" && !t["url"].as_str().unwrap_or("").starts_with("devtools://"))) {
            return Ok(p["webSocketDebuggerUrl"].as_str().unwrap_or("").to_string());
        }
        let t: Value = http.put(format!("{base}/json/new?about:blank")).send().await.map_err(|e| e.to_string())?.bytes().await.map_err(|e| e.to_string()).and_then(|b| serde_json::from_slice(&b).map_err(|e| e.to_string()))?;
        Ok(t["webSocketDebuggerUrl"].as_str().unwrap_or("").to_string())
    }

    async fn ensure(&self, http: &reqwest::Client, start: bool, generation: u64) -> Result<(), String> {
        let mut s = self.session.lock().await;
        if !self.current_generation(generation) {
            return Err(L!("O navegador está fechando.", "The browser is closing.").into());
        }
        if s.is_some() {
            return Ok(());
        }
        let _lifecycle = self.lifecycle.lock().await;
        if !self.current_generation(generation) {
            return Err(L!("O navegador está fechando.", "The browser is closing.").into());
        }
        // várias conversas (uma aba cada) dividem o mesmo processo: só uma abre o navegador
        static LAUNCH: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
        let _launch = LAUNCH.lock().await;
        let alive = http.get(format!("http://127.0.0.1:{}/json/version", self.port)).timeout(Duration::from_secs(2)).send().await.is_ok();
        if !alive {
            if !start {
                return Err(L!("O navegador interno está fechado.", "The internal browser is closed.").into());
            }
            let exe = find_exe().ok_or(L!("Não encontrei o Edge nem o Chrome neste computador.", "Could not find Edge or Chrome on this computer."))?;
            let _ = std::fs::create_dir_all(&self.profile);
            let mut c = std::process::Command::new(&exe);
            c.arg(format!("--remote-debugging-port={}", self.port))
                .arg(format!("--user-data-dir={}", self.profile.display()))
                .args(["--no-first-run", "--no-default-browser-check", "--disable-features=Translate", "--new-window", "about:blank"]);
            #[cfg(not(windows))]
            c.arg("--no-sandbox");
            // nuvem: o proxy da central pede senha, que o Chromium não aceita no endereço; vai pelo repasse local
            if let Some(p) = crate::proxyrelay::port().await {
                c.arg(format!("--proxy-server=http://127.0.0.1:{p}")).arg(format!("--proxy-bypass-list={}", crate::proxyrelay::bypass_list()));
            }
            if self.headless {
                // sem janela o Chrome abre em ~780x380: pequeno para o modelo ler a página e para o painel Ao vivo
                c.args(["--headless=new", "--window-size=1280,900"]);
                c.args(gpu_args());
            }
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                c.creation_flags(0x0000_0020); // prioridade normal
            }
            c.spawn().map_err(|e| LF!("Não consegui abrir o navegador: {e}", "Could not open the browser: {e}"))?;
            let mut ok = false;
            for _ in 0..60 {
                tokio::time::sleep(Duration::from_millis(250)).await;
                if http.get(format!("http://127.0.0.1:{}/json/version", self.port)).timeout(Duration::from_secs(1)).send().await.is_ok() {
                    ok = true;
                    break;
                }
            }
            if !ok {
                return Err(L!("O navegador abriu, mas não respondeu ao controle remoto. Feche outras janelas do Edge abertas com o perfil do studio e tente de novo.", "The browser opened but did not answer remote control. Close other Edge windows open with the studio profile and try again.").into());
            }
        }
        let url = Self::tab_ws_url(http, self.port, &self.key, &self.target).await?;
        let (ws, _) = tokio_tungstenite::connect_async(url.as_str()).await.map_err(|e| LF!("Falha ao conectar ao navegador: {e}", "Failed to connect to the browser: {e}"))?;
        *s = Some(Session { ws, next: 1 });
        Ok(())
    }

    async fn cmd(&self, http: &reqwest::Client, method: &str, params: Value) -> Result<Value, String> {
        let generation = self.generation.load(Ordering::SeqCst);
        for attempt in 0..2 {
            self.ensure(http, method == "Page.navigate", generation).await?;
            let mut guard = self.session.lock().await;
            let Some(s) = guard.as_mut().filter(|_| self.current_generation(generation)) else {
                return Err(L!("O navegador foi fechado.", "The browser was closed.").into());
            };
            let id = s.next;
            s.next += 1;
            let msg = json!({"id": id, "method": method, "params": params}).to_string();
            if s.ws.send(Message::Text(msg.into())).await.is_err() {
                *guard = None;
                if attempt == 0 {
                    continue;
                }
                return Err(L!("Conexão com o navegador perdida.", "Connection to the browser lost.").into());
            }
            let r = tokio::time::timeout(Duration::from_secs(40), async {
                while let Some(m) = s.ws.next().await {
                    let Ok(m) = m else { return None };
                    if let Ok(t) = m.to_text() {
                        if let Ok(v) = serde_json::from_str::<Value>(t) {
                            if v["id"].as_u64() == Some(id) {
                                return Some(v);
                            }
                        }
                    }
                }
                None
            })
            .await;
            match r {
                Ok(Some(v)) => {
                    if let Some(e) = v.get("error") {
                        return Err(e["message"].as_str().unwrap_or(L!("erro do navegador", "browser error")).to_string());
                    }
                    return Ok(v["result"].clone());
                }
                Ok(None) => {
                    // a aba fechou: tenta reconectar uma vez
                    *guard = None;
                    if attempt == 0 {
                        continue;
                    }
                    return Err("A aba do navegador foi fechada.".into());
                }
                Err(_) => return Err(LF!("O navegador não respondeu a {method}.", "The browser did not answer {method}.")),
            }
        }
        Err(L!("Conexão com o navegador perdida.", "Connection to the browser lost.").into())
    }

    async fn eval(&self, http: &reqwest::Client, expr: &str) -> Result<Value, String> {
        let r = self.cmd(http, "Runtime.evaluate", json!({"expression": expr, "awaitPromise": true, "returnByValue": true})).await?;
        if let Some(ex) = r.get("exceptionDetails") {
            let msg = ex.pointer("/exception/description").and_then(Value::as_str).or_else(|| ex["text"].as_str()).unwrap_or(L!("erro no script", "script error"));
            return Err(msg.to_string());
        }
        Ok(r.pointer("/result/value").cloned().unwrap_or(Value::Null))
    }

    async fn wait_load(&self, http: &reqwest::Client) {
        tokio::time::sleep(Duration::from_millis(400)).await;
        for _ in 0..30 {
            if let Ok(v) = self.eval(http, "document.readyState").await {
                if v == "complete" {
                    break;
                }
            }
            tokio::time::sleep(Duration::from_millis(500)).await;
        }
    }

    async fn snapshot(&self, http: &reqwest::Client, max_text: usize) -> Result<String, String> {
        let v = self.eval(http, SNAPSHOT_JS).await?;
        let d: Value = serde_json::from_str(v.as_str().unwrap_or("{}")).unwrap_or(json!({}));
        let text = d["text"].as_str().unwrap_or("");
        let mut t: String = text.chars().take(max_text).collect();
        if text.chars().count() > max_text {
            t.push_str(&LF!("\n[... texto cortado; a página tem {} caracteres]", "\n[... text cut; the page has {} characters]", text.chars().count()));
        }
        let items: Vec<&str> = d["items"].as_array().map(|a| a.iter().filter_map(Value::as_str).collect()).unwrap_or_default();
        Ok(LF!(
            "Título: {}\nURL: {}\n\nTexto da página:\n{}\n\nElementos interativos (use o número em browser_click / browser_type):\n{}", "Title: {}\nURL: {}\n\nPage text:\n{}\n\nInteractive elements (use the number in browser_click / browser_type):\n{}",
            d["title"].as_str().unwrap_or(""),
            d["url"].as_str().unwrap_or(""),
            t,
            if items.is_empty() { "(nenhum)".to_string() } else { items.join("\n") }
        ))
    }

    /// Espera o texto visível ficar substancial (até ~8 s): desafio de JS
    /// resolvido, a página costuma mostrar o conteúdo nesse tempo. Devolve
    /// (título, texto) do que houver no fim, mesmo que pouco.
    async fn wait_text(&self, http: &reqwest::Client) -> (String, String) {
        let mut title = String::new();
        let mut text = String::new();
        let mut stable = 0;
        for _ in 0..16 {
            tokio::time::sleep(Duration::from_millis(500)).await;
            if let Ok(v) = self.eval(http, "JSON.stringify({t: document.title, x: document.body ? document.body.innerText : '', r: document.readyState})").await {
                if let Ok(d) = serde_json::from_str::<Value>(v.as_str().unwrap_or("{}")) {
                    title = d["t"].as_str().unwrap_or("").to_string();
                    let next = d["x"].as_str().unwrap_or("");
                    stable = if next == text && !next.trim().is_empty() { stable + 1 } else { 0 };
                    text = next.to_string();
                    if d["r"] == "complete" && (text.chars().count() >= 200 || stable >= 3) {
                        break;
                    }
                }
            }
        }
        (title, text)
    }

    /// Segunda tentativa do web_fetch: abre a URL no Edge sem janela
    /// (instância própria) e devolve (título, texto visível). Para o modelo,
    /// é transparente — o formato de volta é o mesmo da leitura direta.
    pub async fn fetch_text(&self, http: &reqwest::Client, url: &str) -> Result<(String, String, Option<String>), String> {
        let _op = self.op.lock().await;
        let r = self.cmd(http, "Page.navigate", json!({"url": url})).await?;
        if let Some(e) = r.get("errorText").and_then(Value::as_str) {
            return Err(LF!("Não consegui abrir {url} no navegador: {e}", "Could not open {url} in the browser: {e}"));
        }
        let (title, text) = self.wait_text(http).await;
        if text.trim().is_empty() {
            return Err(L!("O navegador abriu a página, mas o texto visível veio quase vazio.", "The browser opened the page, but the visible text came almost empty.").into());
        }
        // A aba é compartilhada. Capture o DOM ainda sob o mesmo bloqueio da navegação.
        let html = self.eval(http, "document.body && document.body.innerText.trim() ? document.documentElement.outerHTML.slice(0, 2000000) : ''").await
            .ok().and_then(|v| v.as_str().filter(|s| s.ends_with("</html>")).map(str::to_owned));
        Ok((title, text, html))
    }

    /// O navegador já está rodando (sessão aberta ou porta respondendo), sem
    /// abrir um novo: estado e captura não devem ligar o navegador sozinhos.
    async fn started(&self, http: &reqwest::Client) -> bool {
        if self.generation.load(Ordering::SeqCst) % 2 != 0 {
            return false;
        }
        // conversa que ainda não abriu nada no navegador: não tem aba (e o painel dela fica vazio)
        if !self.key.is_empty() && self.target.lock().map(|g| g.is_none()).unwrap_or(true) {
            return false;
        }
        if self.session.lock().await.is_some() {
            return true;
        }
        http.get(format!("http://127.0.0.1:{}/json/version", self.port)).timeout(Duration::from_secs(2)).send().await.is_ok()
    }

    /// Fecha o processo Chromium dedicado ao painel e suas páginas em segundo plano.
    pub async fn close(&self, http: &reqwest::Client) -> Result<(), String> {
        let generation = self.generation.load(Ordering::SeqCst);
        if generation % 2 != 0 || self.generation.compare_exchange(generation, generation + 1, Ordering::SeqCst, Ordering::SeqCst).is_err() {
            return Ok(());
        }
        struct Closing<'a>(&'a AtomicU64);
        impl Drop for Closing<'_> {
            fn drop(&mut self) { self.0.fetch_add(1, Ordering::SeqCst); }
        }
        let _closing = Closing(&self.generation);
        let endpoint = format!("http://127.0.0.1:{}/json/version", self.port);
        let has_session = self.session.try_lock().map(|session| session.is_some()).unwrap_or(true);
        {
            let _lifecycle = self.lifecycle.lock().await;
            tokio::time::timeout(Duration::from_secs(8), async {
                let version = match http.get(&endpoint).timeout(Duration::from_secs(2)).send().await {
                    Ok(response) => response.error_for_status().map_err(|e| e.to_string())?,
                    Err(error) if error.is_connect() || !has_session => return Ok::<_, String>(()),
                    Err(error) => return Err(error.to_string()),
                };
                let version: Value = serde_json::from_slice(&version.bytes().await.map_err(|e| e.to_string())?)
                    .map_err(|e| e.to_string())?;
                let url = version["webSocketDebuggerUrl"].as_str().ok_or_else(|| L!("O navegador não informou como encerrar a sessão.", "The browser did not provide a way to close its session.").to_string())?;
                let (mut ws, _) = tokio_tungstenite::connect_async(url).await.map_err(|e| e.to_string())?;
                ws.send(Message::Text(json!({"id": 1, "method": "Browser.close"}).to_string().into())).await.map_err(|e| e.to_string())?;
                // Chromium encerra o socket de depuração ao concluir Browser.close.
                while let Some(Ok(message)) = ws.next().await {
                    if message.is_close() {
                        break;
                    }
                    if let Ok(reply) = serde_json::from_slice::<Value>(&message.into_data()) {
                        if reply["id"] == 1 && reply.get("error").is_some() {
                            return Err(reply["error"]["message"].as_str().unwrap_or(L!("O navegador recusou o fechamento.", "The browser rejected the close request.")).to_string());
                        }
                    }
                }
                Ok(())
            }).await.map_err(|_| L!("O navegador demorou demais para fechar.", "The browser took too long to close.").to_string())??;
        }
        *self.session.lock().await = None;
        if let Ok(mut takeover) = self.takeover.lock() { *takeover = false; }
        if let Some(rec) = self.rec.lock().await.as_ref() {
            rec.stop.store(true, Ordering::SeqCst);
        }
        self.cast.frame.send_replace(None);
        Ok(())
    }

    /// Fecha só a aba desta conversa (o navegador continua aberto para as outras).
    async fn close_tab(&self, http: &reqwest::Client) {
        if let Some(rec) = self.rec.lock().await.take() {
            rec.stop.store(true, Ordering::SeqCst);
        }
        *self.session.lock().await = None;
        if let Ok(mut takeover) = self.takeover.lock() { *takeover = false; }
        self.cast.frame.send_replace(None);
        let id = self.target.lock().ok().and_then(|mut g| g.take());
        if let Some(id) = id {
            let _ = http.get(format!("http://127.0.0.1:{}/json/close/{id}", self.port)).timeout(Duration::from_secs(3)).send().await;
        }
    }

    /// Estado para o painel da conversa: URL, título, tamanho da janela e se
    /// o usuário está com o mouse. Não abre o navegador sozinho.
    pub async fn state(&self, http: &reqwest::Client) -> Value {
        let takeover = self.takeover_on();
        if !self.started(http).await {
            return json!({"url": "", "title": "", "w": 0, "h": 0, "has_page": false, "takeover": takeover});
        }
        let (url, title, w, h) = match self.eval(http, "JSON.stringify({u: location.href, t: document.title, w: innerWidth, h: innerHeight})").await {
            Ok(v) => serde_json::from_str::<Value>(v.as_str().unwrap_or("{}"))
                .map(|d| (d["u"].as_str().unwrap_or("").to_string(), d["t"].as_str().unwrap_or("").to_string(), d["w"].as_u64().unwrap_or(0), d["h"].as_u64().unwrap_or(0)))
                .unwrap_or_default(),
            Err(_) => Default::default(),
        };
        json!({"url": url, "title": title, "w": w, "h": h, "has_page": !url.is_empty() && url != "about:blank", "takeover": takeover})
    }

    /// Várias capturas seguidas, só salvas (sem análise). Página inteira: do topo ao fim, uma tela por vez
    /// (até 20), e volta a rolagem para onde estava. Sequência: count capturas, uma a cada every_ms.
    async fn captures(&self, http: &reqwest::Client, ws_dir: &Path, whole: bool, count: usize, every_ms: u64) -> Result<Vec<(PathBuf, String)>, String> {
        use base64::Engine;
        let stamp = crate::app::now_ms();
        let mut out = vec![];
        let shot = |i: usize| {
            let p = ws_dir.join("capturas").join(format!("navegador-{stamp}-{:02}.jpg", i + 1));
            move |b64: &str| -> Result<PathBuf, String> {
                let bytes = base64::engine::general_purpose::STANDARD.decode(b64).map_err(|e| e.to_string())?;
                std::fs::create_dir_all(p.parent().unwrap()).map_err(|e| e.to_string())?;
                std::fs::write(&p, bytes).map_err(|e| e.to_string())?;
                Ok(p)
            }
        };
        if whole {
            let m = self.eval(http, "JSON.stringify({y: scrollY, h: innerHeight, H: Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)})").await?;
            let m: Value = serde_json::from_str(m.as_str().unwrap_or("{}")).unwrap_or_default();
            let (y0, h, total) = (m["y"].as_f64().unwrap_or(0.0), m["h"].as_f64().unwrap_or(900.0).max(200.0), m["H"].as_f64().unwrap_or(0.0));
            // um pouco de sobreposição entre as telas, para nada ficar cortado na emenda
            let step = (h * 0.9).floor();
            let n = (((total - h).max(0.0) / step).ceil() as usize + 1).clamp(1, 20);
            for i in 0..n {
                let y = (i as f64 * step).min((total - h).max(0.0));
                self.eval(http, &format!("window.scrollTo(0, {y}); true")).await?;
                // dá tempo de imagens e conteúdo preguiçoso aparecerem
                tokio::time::sleep(Duration::from_millis(350)).await;
                let r = self.cmd(http, "Page.captureScreenshot", json!({"format": "jpeg", "quality": 70})).await?;
                let p = shot(i)(r["data"].as_str().unwrap_or(""))?;
                out.push((p, LF!("tela {} de {}, a partir de {} px", "screen {} of {}, from {} px", i + 1, n, y as i64)));
            }
            let _ = self.eval(http, &format!("window.scrollTo(0, {y0}); true")).await;
            if n == 20 && (19.0 * step + h) < total {
                if let Some(last) = out.last_mut() {
                    last.1.push_str(L!("; a página continua, parei em 20 telas", "; the page goes on, stopped at 20 screens"));
                }
            }
        } else {
            let every = every_ms.clamp(100, 30_000);
            let t0 = std::time::Instant::now();
            for i in 0..count {
                if i > 0 {
                    tokio::time::sleep(Duration::from_millis(every)).await;
                }
                let r = self.cmd(http, "Page.captureScreenshot", json!({"format": "jpeg", "quality": 70})).await?;
                let p = shot(i)(r["data"].as_str().unwrap_or(""))?;
                out.push((p, LF!("{} de {}, aos {:.1} s", "{} of {}, at {:.1} s", i + 1, count, t0.elapsed().as_secs_f64())));
            }
        }
        Ok(out)
    }

    /// Liga a gravação: um quadro agora (a tela parada não manda quadro) e depois cada quadro novo da
    /// transmissão, no máximo ~15 por segundo, até stop ou 2 minutos.
    async fn rec_start(&self, http: &reqwest::Client, ws_dir: &Path, video: bool) -> Result<String, String> {
        use base64::Engine;
        use std::sync::atomic::Ordering;
        let mut g = self.rec.lock().await;
        if g.is_some() {
            return Err(L!("Já está gravando. Use browser_record com action \"stop\" antes de gravar de novo.", "Already recording. Use browser_record with action \"stop\" before recording again.").into());
        }
        rec_cleanup_old(&ws_dir.join("capturas"));
        let stamp = crate::app::now_ms();
        let dir = ws_dir.join("capturas").join(format!("gravacao-{stamp}"));
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let first = self.cmd(http, "Page.captureScreenshot", json!({"format": "jpeg", "quality": 70})).await?;
        let first = base64::engine::general_purpose::STANDARD.decode(first["data"].as_str().unwrap_or("")).map_err(|e| e.to_string())?;
        let (viewer, mut rx) = self.watch(http).await?;
        let stop = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let (d, st) = (dir.clone(), stop.clone());
        let task = tokio::spawn(async move {
            let _viewer = viewer;
            let t0 = std::time::Instant::now();
            let mut frames: Vec<(PathBuf, f64)> = vec![];
            let write = |frames: &mut Vec<(PathBuf, f64)>, b: &[u8], t: f64| {
                let p = d.join(format!("quadro-{:05}.jpg", frames.len() + 1));
                if std::fs::write(&p, b).is_ok() {
                    frames.push((p, t));
                }
            };
            write(&mut frames, &first, 0.0);
            let mut last_w = 0.0f64;
            let mut pending: Option<(std::sync::Arc<Vec<u8>>, f64)> = None;
            loop {
                if st.load(Ordering::SeqCst) || t0.elapsed() > Duration::from_secs(REC_MAX_SECS) || frames.len() >= 2500 {
                    break;
                }
                match tokio::time::timeout(Duration::from_millis(400), rx.changed()).await {
                    Ok(Ok(())) => {
                        let Some(b) = rx.borrow_and_update().clone() else { continue };
                        let t = t0.elapsed().as_secs_f64();
                        if t - last_w >= 0.066 {
                            write(&mut frames, &b, t);
                            last_w = t;
                            pending = None;
                        } else {
                            pending = Some((b, t));
                        }
                    }
                    Ok(Err(_)) => break,
                    // tela parada: o último quadro que ficou para trás entra agora
                    Err(_) => {
                        if let Some((b, t)) = pending.take() {
                            write(&mut frames, &b, t);
                            last_w = t;
                        }
                    }
                }
            }
            if let Some((b, t)) = pending.take() {
                write(&mut frames, &b, t);
            }
            (frames, t0.elapsed().as_secs_f64())
        });
        let mp4 = ws_dir.join("capturas").join(format!("gravacao-{stamp}.mp4"));
        *g = Some(Rec { dir, mp4, video, stop, task });
        Ok(LF!("Gravando a tela do navegador (até {} s). Use as outras ferramentas do navegador normalmente; no fim, browser_record com action \"stop\".", "Recording the browser screen (up to {} s). Use the other browser tools normally; at the end, browser_record with action \"stop\".", REC_MAX_SECS))
    }

    /// Para a gravação: lista os momentos em que a tela mudou (sem analisar nenhum) e monta o .mp4 se houver FFmpeg.
    async fn rec_stop(&self) -> Result<String, String> {
        use std::sync::atomic::Ordering;
        let Some(rec) = self.rec.lock().await.take() else {
            return Err(L!("Não há gravação em andamento. Comece com browser_record action \"start\".", "No recording in progress. Start with browser_record action \"start\".").into());
        };
        rec.stop.store(true, Ordering::SeqCst);
        let (frames, dur) = rec.task.await.map_err(|e| e.to_string())?;
        let moments = key_moments(&frames, 24);
        // o vídeo só quando pedido (para o usuário assistir); sem ele, nem o FFmpeg roda
        let video = if rec.video {
            match make_mp4(&frames, &rec.dir, &rec.mp4, dur).await {
                Ok(p) => LF!(" Vídeo: {}", " Video: {}", p.display()),
                Err(e) => LF!(" Sem .mp4 ({}).", " No .mp4 ({}).", e),
            }
        } else {
            String::new()
        };
        // poupa espaço: dos quadros, só ficam os dos momentos (e eles somem depois de analisados, ou em 1 hora)
        for (p, _) in &frames {
            if !moments.iter().any(|(m, _)| m == p) {
                let _ = std::fs::remove_file(p);
            }
        }
        let _ = std::fs::remove_file(rec.dir.join("quadros.txt"));
        let list = moments.iter().map(|(p, t)| format!("- {:.1} s: {}", t, p.display())).collect::<Vec<_>>().join("\n");
        Ok(LF!(
            "Gravação de {:.1} s, {} quadros.{}\n\nMomentos em que a tela mudou ({}), nenhum analisado ainda:\n{}\n\nPara ver o que aconteceu, use analyze_image com paths (todos numa pergunta só, ou só os que interessarem). Os quadros são apagados depois de analisados (e os esquecidos, em 1 hora).",
            "Recording of {:.1} s, {} frames.{}\n\nMoments when the screen changed ({}), none analyzed yet:\n{}\n\nTo see what happened, use analyze_image with paths (all in one question, or just the ones that matter). The frames are deleted after being analyzed (and forgotten ones, in 1 hour).",
            dur, frames.len(), video, moments.len(), list
        ))
    }

    /// Começa a assistir a transmissão ao vivo: liga o screencast se ainda não estiver rodando.
    /// Devolve o contador (solte para parar de assistir) e o receptor dos quadros.
    pub async fn watch(&self, http: &reqwest::Client) -> Result<(Viewer, tokio::sync::watch::Receiver<Option<std::sync::Arc<Vec<u8>>>>), String> {
        use std::sync::atomic::Ordering;
        if !self.started(http).await {
            return Err(L!("O navegador interno ainda não abriu.", "The internal browser is not open yet.").into());
        }
        self.cast.viewers.fetch_add(1, Ordering::SeqCst);
        let viewer = Viewer(self.cast.viewers.clone());
        if !self.cast.running.swap(true, Ordering::SeqCst) {
            let (port, http, cast, key, target) = (self.port, http.clone(), self.cast.clone(), self.key.clone(), self.target.clone());
            tokio::spawn(async move {
                // a aba pode mudar (o agente abriu outra) ou o navegador reiniciar: religa enquanto alguém assiste
                let mut fails = 0;
                while cast.viewers.load(Ordering::SeqCst) > 0 && fails < 30 {
                    match screencast(port, &key, &target, &http, &cast).await {
                        Ok(()) => fails = 0,
                        Err(_) => fails += 1,
                    }
                    tokio::time::sleep(Duration::from_millis(if fails > 0 { 2000 } else { 300 })).await;
                }
                cast.running.store(false, Ordering::SeqCst);
            });
        }
        Ok((viewer, self.cast.frame.subscribe()))
    }

    /// Captura atual da página (JPEG em data URL), sem gravar em disco. Erro
    /// se o navegador ainda não abriu.
    pub async fn shot(&self, http: &reqwest::Client) -> Result<String, String> {
        if !self.started(http).await {
            return Err(L!("O navegador interno ainda não abriu. Peça para abrir uma página primeiro.", "The internal browser is not open yet. Ask to open a page first.").into());
        }
        let r = self.cmd(http, "Page.captureScreenshot", json!({"format": "jpeg", "quality": 70})).await?;
        Ok(format!("data:image/jpeg;base64,{}", r["data"].as_str().unwrap_or("")))
    }

    /// Entrada do usuário no modo takeover: mouse (pressed/released/moved/wheel),
    /// tecla especial, texto, ou ligar/desligar o takeover.
    pub async fn input(&self, http: &reqwest::Client, a: &Value) -> Result<Value, String> {
        let op = a.get("op").and_then(Value::as_str).unwrap_or("");
        if self.generation.load(Ordering::SeqCst) % 2 != 0 {
            return Err(L!("O navegador está fechando.", "The browser is closing.").into());
        }
        if op == "takeover" {
            if let Ok(mut g) = self.takeover.lock() {
                *g = a.get("on").and_then(Value::as_bool).unwrap_or(false);
            }
            return Ok(json!({"ok": true, "takeover": self.takeover_on()}));
        }
        if !self.started(http).await {
            return Err(L!("O navegador interno ainda não abriu.", "The internal browser is not open yet.").into());
        }
        match op {
            "mouse" => {
                let kind = a.get("kind").and_then(Value::as_str).unwrap_or("moved");
                let ty = match kind {
                    "pressed" => "mousePressed",
                    "released" => "mouseReleased",
                    "wheel" => "mouseWheel",
                    _ => "mouseMoved",
                };
                let mut p = json!({"type": ty, "x": a.get("x").and_then(Value::as_f64).unwrap_or(0.0), "y": a.get("y").and_then(Value::as_f64).unwrap_or(0.0), "clickCount": 1});
                if ty == "mousePressed" || ty == "mouseReleased" {
                    p["button"] = json!("left");
                }
                if ty == "mouseWheel" {
                    p["deltaX"] = json!(a.get("dx").and_then(Value::as_f64).unwrap_or(0.0));
                    p["deltaY"] = json!(a.get("dy").and_then(Value::as_f64).unwrap_or(0.0));
                }
                self.cmd(http, "Input.dispatchMouseEvent", p).await?;
            }
            "key" => {
                let (code, vk, text) = key_parts(a.get("key").and_then(Value::as_str).unwrap_or(""))
                    .ok_or(L!("Teclas aceitas: Enter, Tab, Escape, Backspace, setas, PageDown, PageUp, Delete, Home, End.", "Accepted keys: Enter, Tab, Escape, Backspace, arrows, PageDown, PageUp, Delete, Home, End."))?;
                self.send_key(http, code, vk, text).await?;
            }
            "text" => {
                self.cmd(http, "Input.insertText", json!({"text": a.get("text").and_then(Value::as_str).unwrap_or("")})).await?;
            }
            "reload" => {
                self.cmd(http, "Page.reload", json!({})).await?;
            }
            "back" | "forward" => {
                let hist = self.cmd(http, "Page.getNavigationHistory", json!({})).await?;
                let cur = hist["currentIndex"].as_i64().unwrap_or(0);
                let to = if op == "back" { cur - 1 } else { cur + 1 };
                let entries = hist["entries"].as_array().cloned().unwrap_or_default();
                if let Some(e) = usize::try_from(to).ok().and_then(|i| entries.get(i)) {
                    self.cmd(http, "Page.navigateToHistoryEntry", json!({"entryId": e["id"]})).await?;
                }
            }
            // onde está o elemento [id] (centro, em px da página), já rolado para a vista: o painel Ao vivo
            // leva o cursor da IA até ele antes do clique
            "locate" => {
                let id = a.get("id").and_then(Value::as_u64).unwrap_or(0);
                let js = format!("(() => {{ const e = document.querySelector('[data-sid=\"{id}\"]'); if (!e) return null; e.scrollIntoView({{block:'center'}}); const r = e.getBoundingClientRect(); const t = (e.innerText || e.value || e.placeholder || e.getAttribute('aria-label') || e.title || e.name || e.tagName || '').trim().replace(/\\s+/g, ' ').slice(0, 40); return {{ x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 20), label: t }}; }})()");
                let v = self.eval(http, &js).await?;
                return Ok(json!({"ok": !v.is_null(), "at": v}));
            }
            _ => return Err(L!("op inválida: mouse, key, text, back, forward, reload, locate ou takeover.", "Invalid op: mouse, key, text, back, forward, reload, locate or takeover.").into()),
        }
        Ok(json!({"ok": true}))
    }

    async fn send_key(&self, http: &reqwest::Client, code: &str, vk: u32, text: &str) -> Result<(), String> {
        for t in ["rawKeyDown", "char", "keyUp"] {
            if t == "char" && text.is_empty() {
                continue;
            }
            self.cmd(http, "Input.dispatchKeyEvent", json!({"type": t, "key": code, "code": code, "windowsVirtualKeyCode": vk, "text": if t == "char" { text } else { "" }})).await?;
        }
        Ok(())
    }

    /// Executa uma ferramenta browser_*. Devolve (texto, imagens em data URL).
    pub async fn tool(&self, http: &reqwest::Client, ws_dir: &Path, name: &str, a: &Value) -> Result<(String, Vec<String>), String> {
        // o usuário assumiu o mouse: o agente só lê até ele devolver
        if self.takeover_on() && matches!(name, "browser_navigate" | "browser_click" | "browser_type" | "browser_press" | "browser_back" | "browser_eval") {
            return Err(L!("O usuário está controlando o navegador agora. Avise-o e espere ele devolver o mouse.", "The user is controlling the browser right now. Tell them and wait for them to hand the mouse back.").into());
        }
        let s = |k: &str| a.get(k).and_then(Value::as_str).unwrap_or("").to_string();
        let id = a.get("id").and_then(|v| v.as_u64().or_else(|| v.as_str().and_then(|s| s.parse().ok()))).unwrap_or(0);
        match name {
            "browser_navigate" => {
                let mut url = s("url");
                if url.is_empty() {
                    return Err("Informe a url.".into());
                }
                if !url.contains("://") && !url.starts_with("about:") {
                    url = format!("https://{url}");
                }
                let r = self.cmd(http, "Page.navigate", json!({"url": url})).await?;
                if let Some(e) = r.get("errorText").and_then(Value::as_str) {
                    return Err(LF!("Não consegui abrir {url}: {e}", "Could not open {url}: {e}"));
                }
                let _ = self.cmd(http, "Page.bringToFront", json!({})).await;
                self.wait_load(http).await;
                Ok((self.snapshot(http, 8000).await?, vec![]))
            }
            "browser_read" => Ok((self.snapshot(http, 16000).await?, vec![])),
            "browser_click" => {
                let r = self.eval(http, &format!("(() => {{ const e = document.querySelector('[data-sid=\"{id}\"]'); if (!e) return 'nao'; e.scrollIntoView({{block:'center'}}); e.click(); return 'ok'; }})()")).await?;
                if r != "ok" {
                    return Err(LF!("Elemento [{id}] não encontrado. Chame browser_read para atualizar a lista.", "Element [{id}] not found. Call browser_read to refresh the list."));
                }
                self.wait_load(http).await;
                Ok((LF!("Cliquei em [{id}].\n\n{}", "Clicked [{id}].\n\n{}", self.snapshot(http, 6000).await?), vec![]))
            }
            "browser_type" => {
                let r = self
                    .eval(http, &format!("(() => {{ const e = document.querySelector('[data-sid=\"{id}\"]'); if (!e) return 'nao'; e.scrollIntoView({{block:'center'}}); e.focus(); if (e.select) e.select(); else if (e.isContentEditable) document.execCommand('selectAll'); return 'ok'; }})()"))
                    .await?;
                if r != "ok" {
                    return Err(LF!("Elemento [{id}] não encontrado. Chame browser_read para atualizar a lista.", "Element [{id}] not found. Call browser_read to refresh the list."));
                }
                self.cmd(http, "Input.insertText", json!({"text": s("text")})).await?;
                if a.get("submit").and_then(Value::as_bool).unwrap_or(false) {
                    for t in ["rawKeyDown", "char", "keyUp"] {
                        self.cmd(http, "Input.dispatchKeyEvent", json!({"type": t, "key": "Enter", "code": "Enter", "windowsVirtualKeyCode": 13, "text": if t == "char" { "\r" } else { "" }})).await?;
                    }
                    self.wait_load(http).await;
                    return Ok((LF!("Digitei em [{id}] e enviei.\n\n{}", "Typed into [{id}] and submitted.\n\n{}", self.snapshot(http, 6000).await?), vec![]));
                }
                Ok((LF!("Digitei em [{id}].", "Typed into [{id}]."), vec![]))
            }
            "browser_press" => {
                let (code, vk, text) = key_parts(&s("key")).ok_or("Teclas aceitas: Enter, Tab, Escape, Backspace, setas, PageDown, PageUp, Delete, Home, End.")?;
                self.send_key(http, code, vk, text).await?;
                Ok((format!("Tecla {code} enviada."), vec![]))
            }
            "browser_back" => {
                self.eval(http, "history.back(); true").await?;
                self.wait_load(http).await;
                Ok((self.snapshot(http, 6000).await?, vec![]))
            }
            "browser_screenshot" => {
                // várias capturas de uma vez (a página inteira, tela por tela, ou uma sequência no tempo): capturar é
                // rápido, olhar é lento; ficam salvas e o modelo analisa depois, todas juntas, com analyze_image paths
                let whole = a.get("full_page").and_then(Value::as_bool).unwrap_or(false);
                let count = a.get("count").and_then(Value::as_u64).unwrap_or(1).clamp(1, 20) as usize;
                if whole || count > 1 {
                    let paths = self.captures(http, ws_dir, whole, count, a.get("every_ms").and_then(Value::as_u64).unwrap_or(1000)).await?;
                    let list = paths.iter().map(|(p, what)| format!("- {} ({what})", p.display())).collect::<Vec<_>>().join("\n");
                    return Ok((
                        LF!("{} capturas salvas (nenhuma foi analisada ainda):\n{}\n\nPara ver o que elas mostram, use analyze_image com paths (todas numa pergunta só) — ou só as que interessarem.", "{} screenshots saved (none analyzed yet):\n{}\n\nTo see what they show, use analyze_image with paths (all in one question) — or just the ones that matter.", paths.len(), list),
                        vec![],
                    ));
                }
                let r = self.cmd(http, "Page.captureScreenshot", json!({"format": "jpeg", "quality": 70})).await?;
                let b64 = r["data"].as_str().unwrap_or("");
                use base64::Engine;
                let bytes = base64::engine::general_purpose::STANDARD.decode(b64).map_err(|e| e.to_string())?;
                let path = save_capture(ws_dir, "navegador", &bytes)?;
                Ok((LF!("Captura salva em {}", "Screenshot saved to {}", path.display()), vec![format!("data:image/jpeg;base64,{b64}")]))
            }
            "browser_record" => {
                let action = s("action");
                let secs = a.get("seconds").and_then(Value::as_f64).unwrap_or(0.0);
                match action.as_str() {
                    "start" => Ok((self.rec_start(http, ws_dir, a.get("video").and_then(Value::as_bool).unwrap_or(false)).await?, vec![])),
                    "stop" => Ok((self.rec_stop().await?, vec![])),
                    _ if secs > 0.0 => {
                        // gravação parada: só observa a página por N segundos (animação, carregamento, carrossel que passa sozinho)
                        self.rec_start(http, ws_dir, a.get("video").and_then(Value::as_bool).unwrap_or(false)).await?;
                        tokio::time::sleep(Duration::from_secs_f64(secs.min(REC_MAX_SECS as f64))).await;
                        Ok((self.rec_stop().await?, vec![]))
                    }
                    _ => Err(L!("Passe action: \"start\" (grava enquanto você usa as outras ferramentas do navegador) e depois \"stop\"; ou seconds para só observar a página por um tempo.", "Pass action: \"start\" (records while you use the other browser tools) and then \"stop\"; or seconds to just watch the page for a while.").into()),
                }
            }
            "browser_eval" => {
                let v = self.eval(http, &s("code")).await?;
                Ok((if v.is_string() { v.as_str().unwrap().to_string() } else { serde_json::to_string_pretty(&v).unwrap_or_default() }, vec![]))
            }
            _ => Err(format!("Ferramenta desconhecida: {name}")),
        }
    }
}

pub fn save_capture(ws_dir: &Path, prefix: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    let dir = ws_dir.join("capturas");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let p = dir.join(format!("{prefix}-{}.jpg", crate::app::now_ms()));
    std::fs::write(&p, bytes).map_err(|e| e.to_string())?;
    Ok(p)
}

/// Laço do screencast: conexão própria com a aba, quadros JPEG até ninguém mais assistir (ou a aba fechar).
/// Se a aba mudar (o agente abriu outra), o laço termina e o próximo a assistir liga de novo.
async fn screencast(port: u16, key: &str, target: &std::sync::Arc<std::sync::Mutex<Option<String>>>, http: &reqwest::Client, cast: &Cast) -> Result<(), String> {
    use base64::Engine;
    use std::sync::atomic::Ordering;
    let url = Browser::tab_ws_url(http, port, key, target).await?;
    let (mut ws, _) = tokio_tungstenite::connect_async(url.as_str()).await.map_err(|e| e.to_string())?;
    let start = json!({"id": 1, "method": "Page.startScreencast", "params": {"format": "jpeg", "quality": 70, "maxWidth": 1280, "maxHeight": 900, "everyNthFrame": 1}});
    ws.send(Message::Text(start.to_string().into())).await.map_err(|e| e.to_string())?;
    let mut idle = 0u32;
    let mut next = 2u64;
    loop {
        // a cada 2 s sem quadro confere se alguém ainda assiste (página parada não manda quadro)
        let m = match tokio::time::timeout(Duration::from_secs(2), ws.next()).await {
            Ok(Some(Ok(m))) => m,
            Ok(_) => break,
            Err(_) => {
                if cast.viewers.load(Ordering::SeqCst) == 0 {
                    idle += 1;
                    if idle >= 2 {
                        break;
                    }
                }
                continue;
            }
        };
        let Ok(t) = m.to_text() else { continue };
        let Ok(v) = serde_json::from_str::<Value>(t) else { continue };
        if v["method"] != "Page.screencastFrame" {
            continue;
        }
        let p = &v["params"];
        let ack = json!({"id": next, "method": "Page.screencastFrameAck", "params": {"sessionId": p["sessionId"]}});
        next += 1;
        if ws.send(Message::Text(ack.to_string().into())).await.is_err() {
            break;
        }
        if let Ok(b) = base64::engine::general_purpose::STANDARD.decode(p["data"].as_str().unwrap_or("")) {
            cast.frame.send_replace(Some(std::sync::Arc::new(b)));
        }
        if cast.viewers.load(Ordering::SeqCst) == 0 {
            idle += 1;
            if idle >= 2 {
                break;
            }
        } else {
            idle = 0;
        }
    }
    let stop = json!({"id": next, "method": "Page.stopScreencast", "params": {}});
    let _ = ws.send(Message::Text(stop.to_string().into())).await;
    let _ = ws.close(None).await;
    Ok(())
}

/// Os quadros em que a tela mudou de verdade: compara miniaturas em cinza (160x112) com o último escolhido e
/// conta os pontos que mudaram bastante; uns poucos já bastam (um aviso curto num canto também conta).
/// Sempre entram o primeiro e o último; passando de `max`, ficam as maiores mudanças (na ordem do tempo).
fn key_moments(frames: &[(PathBuf, f64)], max: usize) -> Vec<(PathBuf, f64)> {
    let thumb = |p: &Path| -> Option<Vec<u8>> {
        let img = image::open(p).ok()?;
        Some(img.resize_exact(160, 112, image::imageops::FilterType::Triangle).to_luma8().into_raw())
    };
    let mut picked: Vec<(usize, f64)> = vec![];
    let mut last: Option<Vec<u8>> = None;
    for (i, (p, _)) in frames.iter().enumerate() {
        let Some(t) = thumb(p) else { continue };
        let diff = match &last {
            None => f64::MAX,
            Some(l) => l.iter().zip(&t).filter(|(a, b)| (**a as i32 - **b as i32).abs() > 24).count() as f64,
        };
        if diff >= 6.0 {
            picked.push((i, diff));
            last = Some(t);
        }
    }
    if let Some(li) = frames.len().checked_sub(1) {
        if !picked.iter().any(|(i, _)| *i == li) {
            picked.push((li, 0.0));
        }
    }
    if picked.len() > max {
        let (first, lastp) = (picked[0], *picked.last().unwrap());
        let mut mid: Vec<(usize, f64)> = picked[1..picked.len() - 1].to_vec();
        mid.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
        mid.truncate(max.saturating_sub(2));
        picked = std::iter::once(first).chain(mid).chain(std::iter::once(lastp)).collect();
        picked.sort_by_key(|x| x.0);
    }
    picked.into_iter().map(|(i, _)| frames[i].clone()).collect()
}

/// Monta o .mp4 com o tempo real de cada quadro (concat do FFmpeg com duração por quadro).
async fn make_mp4(frames: &[(PathBuf, f64)], dir: &Path, out: &Path, dur: f64) -> Result<PathBuf, String> {
    let ff = crate::bins::which("ffmpeg").ok_or(L!("sem FFmpeg; instale em Utilitários", "no FFmpeg; install it in Utilities"))?;
    if frames.is_empty() {
        return Err(L!("nenhum quadro", "no frames").into());
    }
    let mut list = String::new();
    for (i, (p, t)) in frames.iter().enumerate() {
        let next = frames.get(i + 1).map(|f| f.1).unwrap_or(dur.max(t + 0.5));
        let name = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        list.push_str(&format!("file '{name}'\nduration {:.3}\n", (next - t).max(0.034)));
    }
    // o último quadro de novo (o concat ignora a duração do último)
    if let Some((p, _)) = frames.last() {
        list.push_str(&format!("file '{}'\n", p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default()));
    }
    let lp = dir.join("quadros.txt");
    std::fs::write(&lp, list).map_err(|e| e.to_string())?;
    let mut c = tokio::process::Command::new(ff);
    c.current_dir(dir)
        .args(["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", "quadros.txt", "-fps_mode", "cfr", "-r", "15", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "26"])
        .arg(out)
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::piped());
    #[cfg(windows)]
    {
        c.creation_flags(0x0800_0000);
    }
    let r = tokio::time::timeout(Duration::from_secs(180), c.output()).await.map_err(|_| L!("o FFmpeg passou de 3 minutos", "FFmpeg took over 3 minutes").to_string())?.map_err(|e| e.to_string())?;
    if !r.status.success() || !out.is_file() {
        return Err(String::from_utf8_lossy(&r.stderr).lines().last().unwrap_or("FFmpeg").chars().take(200).collect());
    }
    Ok(out.to_path_buf())
}

/// Gravações que ficaram para trás (nunca analisadas): pastas gravacao-* com mais de 1 hora, apagadas na próxima
/// gravação. Os .mp4 pedidos pelo usuário ficam.
fn rec_cleanup_old(capturas: &Path) {
    let Ok(rd) = std::fs::read_dir(capturas) else { return };
    for e in rd.flatten() {
        let p = e.path();
        let old = e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|d| d > Duration::from_secs(3600));
        if old && p.is_dir() && p.file_name().is_some_and(|n| n.to_string_lossy().starts_with("gravacao-")) {
            let _ = std::fs::remove_dir_all(&p);
        }
    }
}

/// Apaga quadros de gravação já analisados: só arquivos quadro-*.jpg dentro de capturas/gravacao-*; a pasta vai
/// junto quando fica vazia. Devolve quantos apagou.
pub fn rec_clean(paths: &[String]) -> usize {
    let mut n = 0;
    for p in paths {
        let p = Path::new(p);
        let (Some(name), Some(dir)) = (p.file_name().map(|x| x.to_string_lossy().to_string()), p.parent()) else { continue };
        let in_rec = dir.file_name().is_some_and(|d| d.to_string_lossy().starts_with("gravacao-")) && dir.parent().and_then(|c| c.file_name()).is_some_and(|c| c == "capturas");
        if !in_rec || !name.starts_with("quadro-") || !name.ends_with(".jpg") || name.contains("..") {
            continue;
        }
        if std::fs::remove_file(p).is_ok() {
            n += 1;
        }
        if std::fs::read_dir(dir).map(|mut r| r.next().is_none()).unwrap_or(false) {
            let _ = std::fs::remove_dir(dir);
        }
    }
    n
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn so_apaga_quadros_de_gravacao() {
        let base = std::env::temp_dir().join(format!("rec-clean-{}", std::process::id()));
        let rec = base.join("capturas").join("gravacao-1");
        std::fs::create_dir_all(&rec).unwrap();
        let q = rec.join("quadro-00001.jpg");
        let avulsa = base.join("capturas").join("navegador-1.jpg");
        let fora = base.join("quadro-00009.jpg");
        std::fs::write(&q, b"x").unwrap();
        std::fs::write(&avulsa, b"x").unwrap();
        std::fs::write(&fora, b"x").unwrap();
        let n = rec_clean(&[q.to_string_lossy().into(), avulsa.to_string_lossy().into(), fora.to_string_lossy().into()]);
        assert_eq!(n, 1);
        assert!(!rec.exists(), "a pasta vazia vai junto");
        assert!(avulsa.exists() && fora.exists(), "o resto fica");
        let _ = std::fs::remove_dir_all(&base);
    }
}

/// Navegador interno com uma aba por conversa, todas no mesmo Chromium (mesmo perfil: um login vale em todas).
/// Cada conversa só vê e controla a própria aba: trocar de conversa troca o que aparece no painel.
pub struct Tabs {
    profile: PathBuf,
    port: u16,
    /// Para fechar o processo inteiro quando a última aba fecha.
    root: Browser,
    map: std::sync::Mutex<std::collections::HashMap<String, std::sync::Arc<Browser>>>,
}

/// Abas abertas ao mesmo tempo; passando disso, a menos usada fecha.
const MAX_TABS: usize = 6;

fn use_tick() -> u64 {
    static N: AtomicU64 = AtomicU64::new(0);
    N.fetch_add(1, Ordering::SeqCst) + 1
}

pub fn tab_key(conv: &str) -> String {
    let k: String = conv.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').take(64).collect();
    if k.is_empty() { "geral".into() } else { k }
}

impl Tabs {
    pub fn internal(root: &Path) -> Self {
        let profile = root.join("navegador-interno");
        Tabs { root: Browser::new(profile.clone(), 9335, String::new()), profile, port: 9335, map: Default::default() }
    }

    /// A aba da conversa, se ela já tem uma (o painel não cria aba só por olhar).
    pub fn get(&self, conv: &str) -> Option<std::sync::Arc<Browser>> {
        let t = self.map.lock().ok()?.get(&tab_key(conv)).cloned();
        if let Some(t) = &t {
            t.used.store(use_tick(), Ordering::SeqCst);
        }
        t
    }

    /// A aba da conversa, criando se for a primeira vez; fecha a mais esquecida se passou do limite.
    pub async fn open(&self, http: &reqwest::Client, conv: &str) -> std::sync::Arc<Browser> {
        let key = tab_key(conv);
        let (tab, evict) = {
            let mut map = self.map.lock().unwrap();
            let tab = map.entry(key.clone()).or_insert_with(|| std::sync::Arc::new(Browser::new(self.profile.clone(), self.port, key.clone()))).clone();
            tab.used.store(use_tick(), Ordering::SeqCst);
            let mut evict = vec![];
            while map.len() > MAX_TABS {
                let Some(old) = map.iter().filter(|(k, _)| **k != key).min_by_key(|(_, t)| t.used.load(Ordering::SeqCst)).map(|(k, _)| k.clone()) else { break };
                if let Some(t) = map.remove(&old) {
                    evict.push(t);
                }
            }
            (tab, evict)
        };
        for t in evict {
            t.close_tab(http).await;
        }
        tab
    }

    /// Fecha a aba da conversa; sem nenhuma outra aberta, fecha o navegador.
    pub async fn close(&self, http: &reqwest::Client, conv: &str) -> Result<(), String> {
        let tab = self.map.lock().ok().and_then(|mut m| m.remove(&tab_key(conv)));
        if let Some(t) = tab {
            t.close_tab(http).await;
        }
        if self.map.lock().map(|m| m.is_empty()).unwrap_or(false) {
            self.root.close(http).await?;
        }
        Ok(())
    }

    /// Estado vazio para a conversa sem aba.
    pub fn empty_state() -> Value {
        json!({"url": "", "title": "", "w": 0, "h": 0, "has_page": false, "takeover": false})
    }
}

#[cfg(test)]
mod tests_tabs {
    use super::*;

    #[test]
    fn uma_aba_por_conversa() {
        let dir = std::env::temp_dir().join("studio-abas-teste");
        let tabs = Tabs::internal(&dir);
        assert!(tabs.get("c1").is_none());
        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
        let http = reqwest::Client::new();
        let a = rt.block_on(tabs.open(&http, "c1"));
        let b = rt.block_on(tabs.open(&http, "c2"));
        assert!(!std::sync::Arc::ptr_eq(&a, &b));
        assert!(std::sync::Arc::ptr_eq(&a, &tabs.get("c1").unwrap()));
        assert_eq!(tab_key("a/b c"), "abc");
        assert_eq!(tab_key(""), "geral");
        // passando do limite, a menos usada sai (sem aba de verdade aberta, fechar não faz nada)
        for i in 0..MAX_TABS {
            rt.block_on(tabs.open(&http, &format!("x{i}")));
        }
        assert_eq!(tabs.map.lock().unwrap().len(), MAX_TABS);
        assert!(tabs.get("c1").is_none());
    }
}
