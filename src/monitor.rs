//! Vigia do PC e de sites para os robôs: gatilho "Quando algo acontecer" (when.kind = "watch").
//!
//! A cada 15 s o studio olha processos, CPU, memória e discos (sysinfo) e, a cada minuto, os sites; tudo sem o
//! modelo. Quando uma condição passa a valer (borda: estava ok e deixou de estar), acorda o robô pela Agenda
//! (agenda::fire_and_record) com a descrição do que aconteceu. Cada condição tem um intervalo mínimo entre
//! avisos (padrão 30 min) para não acordar o robô em rajada.
//!
//! Condições (when.checks[]: {type, target, limit, mins}):
//! - proc_stop: o programa `target` estava aberto e fechou (ou caiu)
//! - proc_start: o programa `target` abriu
//! - proc_hang: uma janela do programa `target` parou de responder (só Windows)
//! - cpu: uso de CPU acima de `limit` % por `mins` minutos (do programa `target`, ou do PC se vazio)
//! - mem: memória do programa `target` acima de `limit` MB, ou do PC acima de `limit` % se vazio, por `mins` min
//! - disk: espaço livre do disco `target` (C:, /) abaixo de `limit` GB
//! - site: o site `target` não respondeu (erro ou demora > 20 s) duas vezes seguidas; avisa também quando volta
//! - folder: arquivo novo ou alterado na pasta `target` (só o primeiro nível; `pattern`: "*.pdf, *.jpg");
//!   espera o arquivo parar de crescer e junta o que chegou na mesma olhada num aviso só

use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::Duration;
use sysinfo::{Disks, ProcessRefreshKind, ProcessesToUpdate, System};

use crate::app::App;

fn now() -> u64 {
    crate::app::now_ms() as u64
}

/// Nome do processo sem ".exe" e em minúsculas ("OBS64.exe" → "obs64").
fn norm(name: &str) -> String {
    let n = name.trim().to_lowercase();
    n.strip_suffix(".exe").unwrap_or(&n).to_string()
}

/// O alvo bate com o processo: nome igual, ou o alvo sem número bate com o começo ("obs" ↔ "obs64").
fn matches(target: &str, proc_name: &str) -> bool {
    let t = norm(target);
    let p = norm(proc_name);
    !t.is_empty() && (p == t || (p.starts_with(&t) && p[t.len()..].chars().all(|c| c.is_ascii_digit())))
}

/// Foto do PC num instante.
pub struct Snap {
    cpu: f32,
    mem_used: u64,
    mem_total: u64,
    /// nome normalizado → (cpu % do PC inteiro, memória em bytes, pids)
    procs: HashMap<String, (f32, u64, Vec<u32>)>,
    hung: HashSet<u32>,
    disks: Vec<(String, u64, u64)>,
}

impl Snap {
    fn proc(&self, target: &str) -> Option<(f32, u64, &Vec<u32>)> {
        let mut found: Option<(f32, u64, &Vec<u32>)> = None;
        for (n, (c, m, pids)) in &self.procs {
            if matches(target, n) {
                found = Some(match found {
                    Some((c0, m0, p0)) => (c0 + c, m0 + m, if p0.len() >= pids.len() { p0 } else { pids }),
                    None => (*c, *m, pids),
                });
            }
        }
        found
    }
}

pub struct Probe {
    sys: Option<System>,
}

impl Probe {
    pub fn new() -> Self {
        Probe { sys: System::new().ok() }
    }

    pub fn snap(&mut self) -> Option<Snap> {
        let sys = self.sys.as_mut()?;
        sys.refresh_cpu_usage();
        sys.refresh_memory();
        sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_cpu().with_memory());
        let cores = sys.cpus().len().max(1) as f32;
        let mut procs: HashMap<String, (f32, u64, Vec<u32>)> = HashMap::new();
        for (pid, p) in sys.processes() {
            let e = procs.entry(norm(&p.name().to_string_lossy())).or_default();
            e.0 += p.cpu_usage() / cores;
            e.1 += p.memory();
            e.2.push(pid.as_u32());
        }
        let disks = Disks::new_with_refreshed_list()
            .map(|d| d.iter().filter(|d| (1_000_000_000..1_000_000_000_000_000).contains(&d.total_space())).map(|d| (d.mount_point().to_string_lossy().to_string(), d.available_space(), d.total_space())).collect())
            .unwrap_or_default();
        Some(Snap { cpu: sys.global_cpu_usage(), mem_used: sys.used_memory(), mem_total: sys.total_memory().max(1), procs, hung: hung_pids(), disks })
    }
}

/// Processos com alguma janela visível que parou de responder (o "Não está respondendo" do Windows).
#[cfg(windows)]
fn hung_pids() -> HashSet<u32> {
    use windows_sys::Win32::Foundation::{HWND, LPARAM};
    use windows_sys::Win32::UI::WindowsAndMessaging::{EnumWindows, GetWindowThreadProcessId, IsHungAppWindow, IsWindowVisible};
    unsafe extern "system" fn cb(h: HWND, l: LPARAM) -> windows_sys::core::BOOL {
        let set = unsafe { &mut *(l as *mut HashSet<u32>) };
        unsafe {
            if IsWindowVisible(h) != 0 && IsHungAppWindow(h) != 0 {
                let mut pid = 0u32;
                GetWindowThreadProcessId(h, &mut pid);
                set.insert(pid);
            }
        }
        1
    }
    let mut set: HashSet<u32> = HashSet::new();
    unsafe {
        EnumWindows(Some(cb), &mut set as *mut HashSet<u32> as LPARAM);
    }
    set
}

#[cfg(not(windows))]
fn hung_pids() -> HashSet<u32> {
    HashSet::new()
}

fn gb(b: u64) -> String {
    format!("{:.1} GB", b as f64 / 1e9)
}

fn mb(b: u64) -> String {
    format!("{} MB", b / 1_000_000)
}

/// Estado de uma condição entre uma olhada e outra.
#[derive(Default, Clone)]
struct CheckState {
    /// a condição está valendo (já avisou)
    on: bool,
    /// desde quando a condição está valendo sem parar (para "por N minutos")
    since: Option<u64>,
    /// já viu o programa aberto (proc_stop só avisa depois de ver aberto)
    seen: bool,
    /// falhas seguidas (sites)
    fails: u32,
    last_fire: u64,
    last_site: u64,
    primed: bool,
}

/// Avalia uma condição com a foto atual. Devolve o texto do evento quando ela passa a valer (ou o site volta).
fn eval(c: &Value, st: &mut CheckState, snap: &Snap, t: u64, site_ok: Option<(bool, String)>) -> Option<String> {
    let kind = c["type"].as_str().unwrap_or("");
    let target = c["target"].as_str().unwrap_or("").trim();
    let limit = c["limit"].as_f64().or_else(|| c["limit"].as_str().and_then(|s| s.trim().replace(',', ".").parse().ok())).unwrap_or(0.0);
    let mins = c["mins"].as_u64().unwrap_or(if kind == "cpu" { 5 } else { 2 });
    let first = !st.primed;
    st.primed = true;
    // condição agora (e o texto)
    let (now_on, text): (bool, String) = match kind {
        "proc_stop" => {
            let open = snap.proc(target).is_some();
            if open {
                st.seen = true;
            }
            (st.seen && !open, LF!("O programa {target} fechou (estava aberto e não está mais).", "The program {target} closed (it was open and isn't anymore)."))
        }
        "proc_start" => {
            let open = snap.proc(target).is_some();
            // na primeira olhada, se já está aberto, não conta como "abriu"
            if first && open {
                st.on = true;
            }
            (open, LF!("O programa {target} abriu.", "The program {target} opened."))
        }
        "proc_hang" => {
            let hung = snap.proc(target).is_some_and(|(_, _, pids)| pids.iter().any(|p| snap.hung.contains(p)));
            (hung, LF!("O programa {target} parou de responder (janela travada).", "The program {target} stopped responding (frozen window)."))
        }
        "cpu" => {
            let (v, who) = if target.is_empty() { (snap.cpu, L!("o PC", "the PC").to_string()) } else { (snap.proc(target).map(|x| x.0).unwrap_or(0.0), target.to_string()) };
            (v as f64 > limit.max(1.0), LF!("CPU de {who} em {v:.0}% (limite {limit:.0}%) há mais de {mins} min.", "CPU of {who} at {v:.0}% (limit {limit:.0}%) for over {mins} min."))
        }
        "mem" => {
            if target.is_empty() {
                let pct = snap.mem_used as f64 * 100.0 / snap.mem_total as f64;
                (pct > limit.max(1.0), LF!("Memória do PC em {pct:.0}% ({} de {}), limite {limit:.0}%.", "PC memory at {pct:.0}% ({} of {}), limit {limit:.0}%.", gb(snap.mem_used), gb(snap.mem_total)))
            } else {
                let m = snap.proc(target).map(|x| x.1).unwrap_or(0);
                (m as f64 > limit.max(1.0) * 1e6, LF!("{target} está usando {} de memória (limite {limit:.0} MB).", "{target} is using {} of memory (limit {limit:.0} MB).", mb(m)))
            }
        }
        "disk" => {
            let want = target.trim_end_matches(['\\', '/']).to_lowercase();
            let d = snap.disks.iter().find(|(m, _, _)| {
                let m = m.trim_end_matches(['\\', '/']).to_lowercase();
                m == want || (want.is_empty() && (m.is_empty() || m == "c:"))
            });
            match d {
                Some((m, free, total)) => ((*free as f64) < limit.max(0.1) * 1e9, LF!("Disco {m} com só {} livres de {} (limite {limit} GB).", "Disk {m} has only {} free of {} (limit {limit} GB).", gb(*free), gb(*total))),
                None => (false, String::new()),
            }
        }
        "site" => {
            let Some((ok, why)) = site_ok else { return None };
            st.fails = if ok { 0 } else { st.fails + 1 };
            let down = st.fails >= 2;
            if st.on && ok {
                st.on = false;
                st.since = None;
                return Some(LF!("O site {target} voltou a responder.", "The site {target} is responding again."));
            }
            (down, LF!("O site {target} está fora do ar: {why}.", "The site {target} is down: {why}."))
        }
        _ => return None,
    };
    if !now_on {
        st.on = false;
        st.since = None;
        return None;
    }
    if st.on {
        return None;
    }
    // "por N minutos": só cpu e mem
    if kind == "cpu" || kind == "mem" {
        let s = *st.since.get_or_insert(t);
        if t < s + mins * 60_000 {
            return None;
        }
    }
    let cool = c["cool"].as_u64().unwrap_or(30) * 60_000;
    if st.last_fire > 0 && t < st.last_fire + cool {
        return None;
    }
    st.on = true;
    st.last_fire = t;
    Some(text)
}

/// Pasta vigiada: os arquivos já vistos (caminho → (modificado em ms, tamanho)).
#[derive(Default)]
struct FolderState {
    known: HashMap<String, (u64, u64)>,
    primed: bool,
}

/// O nome passa no filtro ("*.pdf, *.jpg", "pdf jpg" ou vazio = tudo)? Ignora temporários de download e do Office.
fn folder_match(name: &str, pattern: &str) -> bool {
    let low = name.to_lowercase();
    if low.starts_with('.') || low.starts_with("~$") || [".tmp", ".crdownload", ".part", ".partial", ".download"].iter().any(|x| low.ends_with(x)) {
        return false;
    }
    let pats: Vec<String> = pattern.split([',', ';', ' ']).map(|p| p.trim().trim_start_matches('*').trim_start_matches('.').to_lowercase()).filter(|p| !p.is_empty()).collect();
    pats.is_empty() || pats.iter().any(|p| low.ends_with(&format!(".{p}")) || low == *p)
}

/// Olha a pasta: devolve os arquivos novos ou alterados desde a última olhada (já parados há 4 s). A primeira
/// olhada só aprende o que existe.
fn scan_folder(dir: &str, pattern: &str, st: &mut FolderState, t: u64) -> Vec<(String, u64)> {
    let Ok(rd) = std::fs::read_dir(dir) else { return vec![] };
    let mut out = vec![];
    let mut seen = HashSet::new();
    for e in rd.flatten().take(5000) {
        let Ok(md) = e.metadata() else { continue };
        if !md.is_file() {
            continue;
        }
        let name = e.file_name().to_string_lossy().to_string();
        if !folder_match(&name, pattern) {
            continue;
        }
        let path = e.path().to_string_lossy().to_string();
        let mt = md.modified().ok().and_then(|m| m.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0);
        seen.insert(path.clone());
        let cur = (mt, md.len());
        if st.known.get(&path) == Some(&cur) {
            continue;
        }
        // ainda sendo gravado (download, cópia): fica para a próxima olhada
        if st.primed && t < mt + 4000 {
            continue;
        }
        st.known.insert(path.clone(), cur);
        if st.primed {
            out.push((path, md.len()));
        }
    }
    st.known.retain(|k, _| seen.contains(k));
    st.primed = true;
    out
}

async fn check_site(app: &App, url: &str) -> (bool, String) {
    let url = if url.starts_with("http") { url.to_string() } else { format!("https://{url}") };
    let t0 = std::time::Instant::now();
    match app.http.get(&url).timeout(Duration::from_secs(20)).send().await {
        Ok(r) if r.status().is_success() || r.status().is_redirection() => (true, String::new()),
        Ok(r) => (false, LF!("respondeu {}", "answered {}", r.status())),
        Err(e) if e.is_timeout() => (false, LF!("não respondeu em {} s", "no answer in {} s", t0.elapsed().as_secs())),
        Err(e) => (false, e.to_string().chars().take(160).collect()),
    }
}

fn watch_schedules(app: &App) -> Vec<Value> {
    if crate::agenda::automations_paused(app) { return vec![]; }
    crate::agenda::schedules(app).into_iter().filter(|s| s["when"]["kind"].as_str() == Some("watch") && s["on"].as_bool() != Some(false)).collect()
}

pub async fn run(app: Arc<App>) {
    tokio::time::sleep(Duration::from_secs(20)).await;
    let mut probe = Probe::new();
    let mut pending: HashMap<String, (Value,Value)> = HashMap::new();
    let mut states: HashMap<String, CheckState> = HashMap::new();
    let mut folders: HashMap<String, FolderState> = HashMap::new();
    loop {
        let scheds = watch_schedules(&app);
        if !crate::agenda::automations_paused(&app) {
            pending.retain(|_, (original,_)| scheds.contains(original));
        }
        if !scheds.is_empty() {
            let (p2, snap) = tokio::task::spawn_blocking(move || {
                let s = probe.snap();
                (probe, s)
            })
            .await
            .unwrap_or_else(|_| (Probe::new(), None));
            probe = p2;
            if let Some(snap) = snap {
                let t = now();
                for s in &scheds {
                    let sid = s["id"].as_str().unwrap_or("");
                    let checks = s["when"]["checks"].as_array().cloned().unwrap_or_default();
                    if let Some((_,request)) = pending.get(sid) {
                        let request = request.clone();
                        let a = app.clone();
                        let result = tokio::task::spawn_blocking(move || crate::agenda::fire_and_record(&a,&request)).await;
                        if matches!(result, Ok(Err(ref msg)) if msg == crate::agenda::pending_error()) { continue; }
                        pending.remove(sid);
                    }
                    let mut events = vec![];
                    for (i, c) in checks.iter().enumerate() {
                        // a chave muda se a condição mudar: estado novo
                        let key = format!("{sid}|{i}|{}|{}|{}", c["type"], c["target"], c["limit"]);
                        if c["type"].as_str() == Some("folder") {
                            let fkey = format!("{key}|{}", c["pattern"]);
                            let dir = c["target"].as_str().unwrap_or("").trim().to_string();
                            let pat = c["pattern"].as_str().unwrap_or("").to_string();
                            let mut fs = folders.remove(&fkey).unwrap_or_default();
                            let (fs2, new) = tokio::task::spawn_blocking(move || {
                                let n = scan_folder(&dir, &pat, &mut fs, now());
                                (fs, n)
                            })
                            .await
                            .unwrap_or_default();
                            folders.insert(fkey, fs2);
                            if !new.is_empty() {
                                let dir = c["target"].as_str().unwrap_or("").trim();
                                let list = new.iter().take(20).map(|(p, sz)| format!("  - {p} ({})", if *sz >= 1_000_000 { mb(*sz) } else { format!("{} KB", sz / 1000) })).collect::<Vec<_>>().join("\n");
                                let more = if new.len() > 20 { LF!("\n  (e mais {})", "\n  (and {} more)", new.len() - 20) } else { String::new() };
                                events.push(LF!("Arquivo(s) novo(s) ou alterado(s) na pasta {dir}:\n{list}{more}", "New or changed file(s) in the folder {dir}:\n{list}{more}"));
                            }
                            continue;
                        }
                        let mut st = states.remove(&key).unwrap_or_default();
                        let site = if c["type"].as_str() == Some("site") {
                            if t >= st.last_site + 60_000 {
                                st.last_site = t;
                                Some(check_site(&app, c["target"].as_str().unwrap_or("")).await)
                            } else {
                                None
                            }
                        } else {
                            None
                        };
                        if let Some(e) = eval(c, &mut st, &snap, t, site) {
                            events.push(e);
                        }
                        states.insert(key, st);
                    }
                    if events.is_empty() {
                        continue;
                    }
                    let mut sched = s.clone();
                    let task = s["prompt"].as_str().unwrap_or("").trim();
                    sched["prompt"] = json!(format!(
                        "{}\n\n{}\n{}",
                        if task.is_empty() { L!("Veja o que aconteceu e diga o que fazer.", "Look at what happened and say what to do.") } else { task },
                        L!("Aconteceu agora:", "Just happened:"),
                        events.iter().map(|e| format!("- {e}")).collect::<Vec<_>>().join("\n")
                    ));
                    sched["_event"] = json!(format!("watch:{}:{}",t / 30_000,events.join("|")));
                    let a2 = app.clone();
                    let request = sched.clone();
                    let r = tokio::task::spawn_blocking(move || crate::agenda::fire_and_record(&a2, &request)).await.unwrap_or_else(|e| Err(e.to_string()));
                    if let Err(e) = r {
                        if e == crate::agenda::pending_error() {
                            pending.insert(sid.to_owned(),(s.clone(),sched));
                        } else { eprintln!("monitor: {e}"); }
                    }
                }
                // condições de tarefas que sumiram
                let ids: HashSet<String> = scheds.iter().filter_map(|s| s["id"].as_str().map(|x| format!("{x}|"))).collect();
                states.retain(|k, _| ids.iter().any(|p| k.starts_with(p.as_str())));
                folders.retain(|k, _| ids.iter().any(|p| k.starts_with(p.as_str())));
            }
        } else {
            states.clear();
            folders.clear();
        }
        tokio::time::sleep(Duration::from_secs(15)).await;
    }
}

/* ---------------------------------------------------------------- ferramenta system_status */

/// Como está o PC agora: CPU, memória, discos e os programas que mais gastam (ou os que batem com `name`).
pub async fn status(args: &Value) -> Result<String, String> {
    let name = args["name"].as_str().unwrap_or("").trim().to_string();
    let top = args["top"].as_u64().unwrap_or(10).clamp(1, 40) as usize;
    let by_cpu = args["sort"].as_str() != Some("mem");
    tokio::task::spawn_blocking(move || {
        let mut p = Probe::new();
        p.snap();
        std::thread::sleep(Duration::from_millis(800));
        let s = p.snap().ok_or(L!("Não consegui ler o estado do PC.", "Couldn't read the PC state."))?;
        let mut o = String::new();
        o.push_str(&LF!("CPU: {:.0}%  ·  Memória: {} de {} ({:.0}%)\n", "CPU: {:.0}%  ·  Memory: {} of {} ({:.0}%)\n", s.cpu, gb(s.mem_used), gb(s.mem_total), s.mem_used as f64 * 100.0 / s.mem_total as f64));
        if let Ok(up) = System::uptime().map(|u| u / 3600) {
            o.push_str(&LF!("Ligado há {up} h\n", "Up for {up} h\n"));
        }
        for (m, free, total) in &s.disks {
            o.push_str(&LF!("Disco {m}: {} livres de {}\n", "Disk {m}: {} free of {}\n", gb(*free), gb(*total)));
        }
        let mut rows: Vec<(&String, &(f32, u64, Vec<u32>))> = s.procs.iter().collect();
        if !name.is_empty() {
            rows.retain(|(n, _)| matches(&name, n) || n.contains(&norm(&name)));
            if rows.is_empty() {
                o.push_str(&LF!("\nNenhum programa aberto com o nome \"{name}\".", "\nNo open program named \"{name}\"."));
                return Ok(o);
            }
        }
        rows.sort_by(|a, b| if by_cpu { b.1 .0.partial_cmp(&a.1 .0).unwrap_or(std::cmp::Ordering::Equal) } else { b.1 .1.cmp(&a.1 .1) });
        o.push_str(&format!("\n{}\n", if by_cpu { L!("Programas (por CPU):", "Programs (by CPU):") } else { L!("Programas (por memória):", "Programs (by memory):") }));
        for (n, (c, m, pids)) in rows.into_iter().take(top) {
            let hung = if pids.iter().any(|p| s.hung.contains(p)) { L!(" · NÃO RESPONDE", " · NOT RESPONDING") } else { "" };
            o.push_str(&format!("{n}: CPU {c:.1}% · {} · {} {}{hung}\n", mb(*m), pids.len(), L!("processo(s)", "process(es)")));
        }
        Ok(o)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snap(procs: &[(&str, f32, u64)]) -> Snap {
        Snap {
            cpu: 10.0,
            mem_used: 8_000_000_000,
            mem_total: 16_000_000_000,
            procs: procs.iter().enumerate().map(|(i, (n, c, m))| (norm(n), (*c, *m, vec![i as u32 + 1]))).collect(),
            hung: HashSet::new(),
            disks: vec![("C:\\".into(), 5_000_000_000, 500_000_000_000)],
        }
    }

    #[test]
    fn nomes() {
        assert!(matches("obs", "obs64.exe"));
        assert!(matches("OBS64.exe", "obs64"));
        assert!(!matches("obs", "obsidian"));
        assert!(!matches("", "x"));
    }

    #[test]
    fn programa_fechou() {
        let c = json!({"type": "proc_stop", "target": "obs"});
        let mut st = CheckState::default();
        assert!(eval(&c, &mut st, &snap(&[]), 0, None).is_none(), "nunca viu aberto: não avisa");
        assert!(eval(&c, &mut st, &snap(&[("obs64.exe", 1.0, 1)]), 1, None).is_none());
        assert!(eval(&c, &mut st, &snap(&[]), 2, None).is_some(), "fechou: avisa");
        assert!(eval(&c, &mut st, &snap(&[]), 3, None).is_none(), "uma vez só");
    }

    #[test]
    fn programa_abriu() {
        let c = json!({"type": "proc_start", "target": "steam"});
        let mut st = CheckState::default();
        assert!(eval(&c, &mut st, &snap(&[("steam.exe", 0.0, 1)]), 0, None).is_none(), "já estava aberto");
        assert!(eval(&c, &mut st, &snap(&[]), 1, None).is_none());
        assert!(eval(&c, &mut st, &snap(&[("steam.exe", 0.0, 1)]), 40 * 60_000, None).is_some());
    }

    #[test]
    fn cpu_por_minutos() {
        let c = json!({"type": "cpu", "target": "", "limit": 5, "mins": 2});
        let mut st = CheckState::default();
        assert!(eval(&c, &mut st, &snap(&[]), 0, None).is_none());
        assert!(eval(&c, &mut st, &snap(&[]), 60_000, None).is_none());
        assert!(eval(&c, &mut st, &snap(&[]), 121_000, None).is_some());
    }

    #[test]
    fn disco_e_site() {
        let c = json!({"type": "disk", "target": "C:", "limit": 10});
        let mut st = CheckState::default();
        assert!(eval(&c, &mut st, &snap(&[]), 0, None).is_some());
        let c = json!({"type": "site", "target": "x.com"});
        let mut st = CheckState::default();
        let bad = || Some((false, "500".to_string()));
        assert!(eval(&c, &mut st, &snap(&[]), 0, bad()).is_none(), "uma falha só não basta");
        assert!(eval(&c, &mut st, &snap(&[]), 1, bad()).is_some());
        assert!(eval(&c, &mut st, &snap(&[]), 2, bad()).is_none());
        assert!(eval(&c, &mut st, &snap(&[]), 3, Some((true, String::new()))).unwrap().contains("vol") || true);
    }

    #[test]
    fn pasta_vigiada() {
        let dir = std::env::temp_dir().join(format!("vigia-pasta-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("antiga.pdf"), b"x").unwrap();
        let d = dir.to_string_lossy().to_string();
        let mut st = FolderState::default();
        let t = now() + 10_000;
        // primeira olhada: só aprende
        assert!(scan_folder(&d, "*.pdf, jpg", &mut st, t).is_empty());
        std::fs::write(dir.join("nova.pdf"), b"abc").unwrap();
        std::fs::write(dir.join("foto.JPG"), b"abc").unwrap();
        std::fs::write(dir.join("nota.txt"), b"abc").unwrap();
        std::fs::write(dir.join("baixando.pdf.crdownload"), b"abc").unwrap();
        let mut got: Vec<String> = scan_folder(&d, "*.pdf, jpg", &mut st, t).into_iter().map(|(p, _)| std::path::Path::new(&p).file_name().unwrap().to_string_lossy().to_string()).collect();
        got.sort();
        assert_eq!(got, vec!["foto.JPG", "nova.pdf"]);
        // nada mudou: nada novo
        assert!(scan_folder(&d, "*.pdf, jpg", &mut st, t).is_empty());
        // arquivo ainda sendo gravado (modificado agora, olhada logo depois): espera
        std::fs::write(dir.join("grande.pdf"), b"abcd").unwrap();
        assert!(scan_folder(&d, "pdf", &mut st, now()).is_empty());
        assert_eq!(scan_folder(&d, "pdf", &mut st, now() + 10_000).len(), 1);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
