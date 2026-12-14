//! Equipe de uma orquestração: lista de tarefas compartilhada e mensagens entre agentes.
//!
//! Fica no servidor (dados/equipes/<orquestração>.json) porque os agentes rodam em páginas diferentes (a janela e o
//! executor em segundo plano): pegar uma tarefa precisa ser atômico (dois agentes não pegam a mesma) e a mensagem
//! precisa chegar a quem está noutra página. Inspirado nos "agent teams" do Claude Code (lista de tarefas com trava
//! e caixas de mensagem).
//!
//! Uma chamada só, POST /api/team { team, op, ... }:
//! - list                                   → { tasks }
//! - upsert { tasks: [{id,title,detail,deps,files,status?}] } (orquestrador; mesmo id = atualiza)
//! - remove { ids }
//! - claim { who, id? }                     → { task } ou { none } — a pedida, ou a próxima aberta com as
//!   dependências feitas e sem arquivos em comum com uma tarefa que outro agente pegou
//! - done { who, id, status: done|blocked, result }
//! - send { from, to, text }                → para um agente (nome), "todos" ou "orquestrador"
//! - inbox { to, since }                    → { mail, last } — as mensagens para ele (e para todos, menos as dele)
//! - log { since }                          → { mail, last } — todas (o painel)

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

static LOCK: Mutex<()> = Mutex::new(());
const MAX_MAIL: usize = 600;
const MAX_TASKS: usize = 200;

#[derive(Serialize, Deserialize, Default, Clone)]
pub struct Task {
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub detail: String,
    #[serde(default)]
    pub deps: Vec<String>,
    #[serde(default)]
    pub files: Vec<String>,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub owner: String,
    #[serde(default)]
    pub result: String,
    #[serde(default)]
    pub at: u64,
}

#[derive(Serialize, Deserialize, Default, Clone)]
pub struct Mail {
    pub id: u64,
    pub at: u64,
    pub from: String,
    pub to: String,
    pub text: String,
}

#[derive(Serialize, Deserialize, Default)]
pub struct Team {
    #[serde(default)]
    pub tasks: Vec<Task>,
    #[serde(default)]
    pub mail: Vec<Mail>,
    #[serde(default)]
    pub next: u64,
}

fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}
fn valid_id(s: &str) -> bool {
    !s.is_empty() && s.len() <= 40 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}
fn file(dir: &Path, team: &str) -> PathBuf {
    dir.join(format!("{team}.json"))
}
fn load(dir: &Path, team: &str) -> Team {
    std::fs::read_to_string(file(dir, team)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}
fn save(dir: &Path, team: &str, t: &Team) -> Result<(), String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let tmp = dir.join(format!("{team}.json.tmp"));
    std::fs::write(&tmp, serde_json::to_vec(t).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, file(dir, team)).map_err(|e| e.to_string())
}
fn s(v: &Value, k: &str) -> String {
    v.get(k).and_then(Value::as_str).unwrap_or("").trim().to_string()
}
fn strs(v: &Value, k: &str) -> Vec<String> {
    v.get(k).and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_str).map(|x| x.trim().to_string()).filter(|x| !x.is_empty()).take(40).collect()).unwrap_or_default()
}
fn clip(t: &str, n: usize) -> String {
    t.chars().take(n).collect()
}
fn norm(p: &str) -> String {
    p.replace('\\', "/").trim_end_matches('/').to_lowercase()
}
fn path_hit(a: &str, b: &str) -> bool {
    let (x, y) = (norm(a), norm(b));
    x == y || x.starts_with(&(y.clone() + "/")) || y.starts_with(&(x + "/"))
}

/// Pode ser pega: aberta, dependências feitas, e sem arquivos em comum com uma tarefa que outro pegou.
fn claimable(t: &Team, task: &Task) -> Result<(), String> {
    if task.status != "open" {
        return Err(format!("a tarefa {} está {}", task.id, task.status));
    }
    for d in &task.deps {
        match t.tasks.iter().find(|x| &x.id == d) {
            Some(x) if x.status == "done" => {}
            Some(x) => return Err(format!("a tarefa {} depende de {} ({})", task.id, d, x.status)),
            None => {}
        }
    }
    for other in t.tasks.iter().filter(|x| x.status == "claimed") {
        if task.files.iter().any(|f| other.files.iter().any(|g| path_hit(f, g))) {
            return Err(format!("a tarefa {} mexe nos mesmos arquivos de {} (com {})", task.id, other.id, other.owner));
        }
    }
    Ok(())
}

/// Executa uma operação na equipe (atômica: uma de cada vez).
pub fn op(dir: &Path, v: &Value) -> Result<Value, String> {
    let team = s(v, "team");
    if !valid_id(&team) {
        return Err("team inválido".into());
    }
    let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut t = load(dir, &team);
    let op = s(v, "op");
    let changed;
    let out = match op.as_str() {
        "list" => return Ok(json!({ "tasks": t.tasks })),
        // A prévia e a aplicação podem ocorrer em janelas diferentes.
        // Valide o quadro sob o mesmo bloqueio usado por claim e done.
        "replan" => {
            let ids = strs(v, "ids");
            if ids.is_empty() || v["expected"] != json!(t.tasks)
                || t.tasks.iter().any(|task| task.status == "claimed")
                || ids.iter().any(|id| !t.tasks.iter().any(|task| &task.id == id && task.status == "blocked"))
            {
                return Err(L!("O plano mudou. Reabra o replanejamento para conferir.", "The plan changed. Reopen the preview to check it.").into());
            }
            for task in &mut t.tasks {
                if ids.contains(&task.id) {
                    task.status = "open".into();
                    task.owner.clear();
                    task.at = now();
                }
            }
            changed = true;
            json!({"tasks": t.tasks})
        }
        "upsert" => {
            for x in v.get("tasks").and_then(Value::as_array).cloned().unwrap_or_default() {
                let id = clip(&s(&x, "id"), 24);
                if id.is_empty() {
                    continue;
                }
                let pos = t.tasks.iter().position(|y| y.id == id);
                if pos.is_none() && t.tasks.len() >= MAX_TASKS {
                    continue;
                }
                let mut task = pos.map(|p| t.tasks[p].clone()).unwrap_or(Task { id: id.clone(), status: "open".into(), at: now(), ..Default::default() });
                if v["preserveDone"] == true && task.status == "done" {
                    continue;
                }
                let title = s(&x, "title");
                if !title.is_empty() {
                    task.title = clip(&title, 200);
                }
                let detail = s(&x, "detail");
                if !detail.is_empty() {
                    task.detail = clip(&detail, 8000);
                }
                if x.get("deps").is_some() {
                    task.deps = strs(&x, "deps");
                }
                if x.get("files").is_some() {
                    task.files = strs(&x, "files");
                }
                let st = s(&x, "status");
                if matches!(st.as_str(), "open" | "claimed" | "done" | "blocked") {
                    task.status = st.clone();
                    if st == "open" {
                        task.owner.clear();
                    }
                    // tarefa criada já com alguém (a delegação vira tarefa no quadro, em nome do agente)
                    let owner = s(&x, "owner");
                    if st == "claimed" && !owner.is_empty() {
                        task.owner = clip(&owner, 60);
                    }
                }
                match pos {
                    Some(p) => t.tasks[p] = task,
                    None => t.tasks.push(task),
                }
            }
            changed = true;
            json!({ "tasks": t.tasks })
        }
        "remove" => {
            let ids = strs(v, "ids");
            t.tasks.retain(|x| !ids.contains(&x.id) || (v["preserveDone"] == true && x.status == "done"));
            changed = true;
            json!({ "tasks": t.tasks })
        }
        "claim" => {
            let who = clip(&s(v, "who"), 60);
            if who.is_empty() {
                return Err("who vazio".into());
            }
            let want = s(v, "id");
            let pick = if !want.is_empty() {
                match t.tasks.iter().position(|x| x.id == want) {
                    None => return Ok(json!({ "none": format!("não existe a tarefa {want}") })),
                    Some(p) => match claimable(&t, &t.tasks[p]) {
                        Ok(()) => Some(p),
                        Err(e) => return Ok(json!({ "none": e })),
                    },
                }
            } else {
                t.tasks.iter().position(|x| claimable(&t, x).is_ok())
            };
            match pick {
                None => {
                    let open = t.tasks.iter().filter(|x| x.status == "open").count();
                    return Ok(json!({ "none": if open == 0 { "não há tarefas abertas".to_string() } else { format!("{open} aberta(s), mas esperando dependências ou arquivos ocupados") } }));
                }
                Some(p) => {
                    t.tasks[p].status = "claimed".into();
                    t.tasks[p].owner = who;
                    t.tasks[p].at = now();
                    changed = true;
                    json!({ "task": t.tasks[p] })
                }
            }
        }
        "done" => {
            let who = s(v, "who");
            let id = s(v, "id");
            let st = s(v, "status");
            let st = if st == "blocked" { "blocked" } else if st == "open" { "open" } else { "done" };
            let Some(task) = t.tasks.iter_mut().find(|x| x.id == id) else { return Err(format!("não existe a tarefa {id}")) };
            if task.owner != who && who != "orquestrador" {
                return Err(format!("a tarefa {id} é de {}", if task.owner.is_empty() { "ninguém (pegue com team_claim)" } else { &task.owner }));
            }
            task.status = st.into();
            task.result = clip(&s(v, "result"), 4000);
            if st == "open" {
                task.owner.clear();
            }
            task.at = now();
            changed = true;
            json!({ "task": task })
        }
        "send" => {
            let (from, to, text) = (clip(&s(v, "from"), 60), clip(&s(v, "to"), 60), clip(&s(v, "text"), 4000));
            if from.is_empty() || to.is_empty() || text.is_empty() {
                return Err("from, to e text são obrigatórios".into());
            }
            t.next += 1;
            let m = Mail { id: t.next, at: now(), from, to, text };
            t.mail.push(m.clone());
            if t.mail.len() > MAX_MAIL {
                let cut = t.mail.len() - MAX_MAIL;
                t.mail.drain(..cut);
            }
            changed = true;
            json!({ "mail": m })
        }
        "inbox" | "log" => {
            let since = v.get("since").and_then(Value::as_u64).unwrap_or(0);
            let to = s(v, "to").to_lowercase();
            let mail: Vec<&Mail> = t
                .mail
                .iter()
                .filter(|m| m.id > since && (op == "log" || ((m.to.to_lowercase() == to || (m.to.to_lowercase() == "todos" && m.from.to_lowercase() != to)) && m.from.to_lowercase() != to)))
                .collect();
            return Ok(json!({ "mail": mail, "last": t.next }));
        }
        _ => return Err(format!("op desconhecida: {op}")),
    };
    if changed {
        save(dir, &team, &t)?;
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn dir() -> PathBuf {
        let d = std::env::temp_dir().join(format!("studio-team-{}", now()));
        let _ = std::fs::create_dir_all(&d);
        d
    }
    #[test]
    fn replan_preserves_completed_and_rejects_stale_board() {
        let d = dir();
        let run = |v: Value| op(&d, &v);
        let board = run(json!({"team":"replan","op":"upsert","tasks":[
            {"id":"a","title":"Feita","status":"done"},
            {"id":"b","deps":["a"],"status":"blocked"},
            {"id":"c","deps":["b"],"status":"blocked"}
        ]})).unwrap();
        let retry = json!({"team":"replan","op":"replan","expected":board["tasks"],"ids":["b","c"]});
        let mut invalid = retry.clone();
        invalid["ids"] = json!(["a","b"]);
        assert!(run(invalid).is_err());
        let revised = run(retry.clone()).unwrap();
        assert_eq!(revised["tasks"][0], board["tasks"][0]);
        assert_eq!(revised["tasks"][1]["status"], "open");
        assert!(run(retry).is_err());
        assert!(run(json!({"team":"replan","op":"claim","who":"x","id":"c"})).unwrap()["task"].is_null());
        let updated = run(json!({"team":"replan","op":"upsert","preserveDone":true,"tasks":[{"id":"a","status":"open"}]})).unwrap();
        assert_eq!(updated["tasks"][0], board["tasks"][0]);
    }

    #[test]
    fn lista_com_trava_e_mensagens() {
        let d = dir();
        let t = |v: Value| op(&d, &v).unwrap();
        t(json!({"team":"o1","op":"upsert","tasks":[
            {"id":"a","title":"A","files":["src/a.js"]},
            {"id":"b","title":"B","deps":["a"]},
            {"id":"c","title":"C","files":["src/a.js"]}
        ]}));
        let a = t(json!({"team":"o1","op":"claim","who":"x"}));
        assert_eq!(a["task"]["id"], "a");
        // c divide arquivo com a (pega por x); b espera a
        let n = t(json!({"team":"o1","op":"claim","who":"y"}));
        assert!(n["none"].as_str().unwrap().contains("esperando"));
        assert!(op(&d, &json!({"team":"o1","op":"done","who":"y","id":"a"})).is_err(), "só o dono marca");
        t(json!({"team":"o1","op":"done","who":"x","id":"a","result":"feito"}));
        let b = t(json!({"team":"o1","op":"claim","who":"y"}));
        assert_eq!(b["task"]["id"], "b");
        let c = t(json!({"team":"o1","op":"claim","who":"z","id":"c"}));
        assert_eq!(c["task"]["id"], "c");
        t(json!({"team":"o1","op":"send","from":"x","to":"y","text":"oi y"}));
        t(json!({"team":"o1","op":"send","from":"y","to":"todos","text":"para todos"}));
        t(json!({"team":"o1","op":"send","from":"z","to":"orquestrador","text":"terminei c"}));
        let iy = t(json!({"team":"o1","op":"inbox","to":"y","since":0}));
        assert_eq!(iy["mail"].as_array().unwrap().len(), 1, "a de x; a dele para todos não volta");
        let ix = t(json!({"team":"o1","op":"inbox","to":"X","since":0}));
        assert_eq!(ix["mail"].as_array().unwrap().len(), 1, "a para todos");
        let io = t(json!({"team":"o1","op":"inbox","to":"orquestrador","since":2}));
        assert_eq!(io["mail"][0]["text"], "terminei c");
        assert!(op(&d, &json!({"team":"../x","op":"list"})).is_err());
        let _ = std::fs::remove_dir_all(&d);
    }
}
