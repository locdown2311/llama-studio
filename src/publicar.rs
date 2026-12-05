//! Publicar uma pasta como repositório novo no GitHub (página "Publicar").
//! O fluxo é em passos, para a página mostrar o progresso: analisar a pasta,
//! preparar o git local (init + add + commit), criar o repositório na conta
//! do GitHub com o token salvo no Studio e dar o push.
//! O token nunca volta para a interface nem aparece em mensagens de erro: o
//! push usa a URL com o token só como argumento do comando (não grava nada
//! no `.git/config`, que fica com a URL normal do repositório).

use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::time::Duration;

use crate::app::App;

const MAX_FILE: u64 = 100 * 1024 * 1024;
const GH_API: &str = "https://api.github.com";
const GITIGNORE_EXTRA: &[&str] = &["*.log", ".DS_Store", "Thumbs.db", "*.tmp"];

fn token(app: &App) -> String {
    app.config.read().unwrap().github_token.trim().to_string()
}

/// Tira o token de qualquer texto que possa voltar para a interface ou para os logs.
fn sem_token(s: &str, token: &str) -> String {
    if token.is_empty() {
        s.to_string()
    } else {
        s.replace(token, "***")
    }
}

fn pasta_de(v: &Value) -> Result<PathBuf, String> {
    let p = PathBuf::from(v["pasta"].as_str().unwrap_or(""));
    if !p.is_dir() {
        return Err(L!("Pasta não encontrada.", "Folder not found.").into());
    }
    Ok(p)
}

/// Nome de repositório a partir do nome da pasta: minúsculas, espaços viram
/// hífen, o resto que o GitHub não aceita cai fora.
fn limpar_nome(s: &str) -> String {
    let mut out = String::new();
    for c in s.chars() {
        if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' {
            out.push(c.to_ascii_lowercase());
        } else if c == ' ' {
            out.push('-');
        }
    }
    let mut limpo = String::new();
    let mut ultimo_hifen = true;
    for c in out.chars() {
        if c == '-' {
            if !ultimo_hifen {
                limpo.push('-');
            }
            ultimo_hifen = true;
        } else {
            limpo.push(c);
            ultimo_hifen = false;
        }
    }
    let limpo = limpo.trim_matches(|c| c == '-' || c == '.').to_string();
    if limpo.is_empty() || limpo == "." || limpo == ".." {
        "projeto".to_string()
    } else {
        limpo.chars().take(100).collect()
    }
}

fn nome_valido(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 100
        && s != "."
        && s != ".."
        && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
}

/// URL sem as credenciais, para mostrar na interface.
fn url_limpa(u: &str) -> String {
    match u.find("://") {
        Some(i) => {
            let resto = &u[i + 3..];
            match resto.find('@') {
                Some(j) => format!("{}://{}", &u[..i], &resto[j + 1..]),
                None => u.to_string(),
            }
        }
        None => u.to_string(),
    }
}

fn mesma_url(a: &str, b: &str) -> bool {
    let n = |u: &str| url_limpa(u).trim_end_matches('/').trim_end_matches(".git").to_string();
    n(a) == n(b)
}

struct Varredura {
    arquivos: u64,
    tamanho: u64,
    ignorados: u64,
    /// (caminho relativo, tamanho) dos arquivos acima de 100 MB
    grandes: Vec<(String, u64)>,
}

fn varrer(dir: &Path, raiz: &Path, v: &mut Varredura) {
    let rd = match std::fs::read_dir(dir) {
        Ok(r) => r,
        Err(_) => return,
    };
    for e in rd.flatten() {
        let p = e.path();
        let nome = e.file_name().to_string_lossy().to_string();
        let ft = match e.file_type() {
            Ok(t) => t,
            Err(_) => continue,
        };
        if ft.is_symlink() {
            continue;
        }
        if ft.is_dir() {
            if crate::ramos::SKIP.contains(&nome.as_str()) {
                v.ignorados += 1;
                continue;
            }
            varrer(&p, raiz, v);
        } else if ft.is_file() {
            let tam = e.metadata().map(|m| m.len()).unwrap_or(0);
            if tam >= MAX_FILE {
                let rel = p.strip_prefix(raiz).unwrap_or(&p).to_string_lossy().to_string();
                v.grandes.push((rel, tam));
            } else {
                v.arquivos += 1;
                v.tamanho += tam;
            }
        }
    }
}

/// POST /api/publicar/analisar { pasta } — o que vai entrar, o que fica de
/// fora e se a pasta já é um git (com remoto ou não).
pub fn analisar(_app: &App, v: &Value) -> Result<Value, String> {
    let dir = pasta_de(v)?;
    let mut vr = Varredura { arquivos: 0, tamanho: 0, ignorados: 0, grandes: vec![] };
    varrer(&dir, &dir, &mut vr);
    let tem_git = dir.join(".git").exists();
    let remoto = if tem_git {
        crate::ramos::git(&dir, &["remote", "get-url", "origin"], &[], None).ok().map(|u| url_limpa(&u))
    } else {
        None
    };
    let nome = dir.file_name().map(|n| limpar_nome(&n.to_string_lossy())).unwrap_or_else(|| "projeto".to_string());
    let grandes: Vec<String> = vr.grandes.iter().take(20).map(|(rel, tam)| format!("{rel} ({} MB)", tam / 1_048_576)).collect();
    let grandes_total = vr.grandes.len();
    Ok(json!({
        "pasta": dir.to_string_lossy(),
        "nome": nome,
        "arquivos": vr.arquivos,
        "tamanho": vr.tamanho,
        "ignorados": vr.ignorados,
        "grandes": grandes,
        "grandes_total": grandes_total,
        "tem_git": tem_git,
        "remoto": remoto,
    }))
}

/// Gera (ou completa) o `.gitignore` com a lista de ignorados e com os
/// arquivos acima de 100 MB, que o GitHub bloqueia e por isso ficam de fora.
fn gitignore(dir: &Path, grandes: &[(String, u64)]) -> Result<(), String> {
    let mut linhas: Vec<String> = crate::ramos::SKIP.iter().map(|s| format!("{s}/")).collect();
    linhas.extend(GITIGNORE_EXTRA.iter().map(|s| s.to_string()));
    linhas.extend(grandes.iter().map(|(rel, _)| format!("/{rel}")));
    let alvo = dir.join(".gitignore");
    let atual = std::fs::read_to_string(&alvo).unwrap_or_default();
    let faltando: Vec<String> = linhas.into_iter().filter(|l| !atual.lines().any(|a| a.trim() == l)).collect();
    if faltando.is_empty() {
        return Ok(());
    }
    let mut texto = atual;
    if !texto.is_empty() && !texto.ends_with('\n') {
        texto.push('\n');
    }
    if texto.is_empty() {
        texto.push_str("# gerado pelo Llama Studio (Publicar)\n");
    }
    texto.push_str(&faltando.join("\n"));
    texto.push('\n');
    std::fs::write(&alvo, texto).map_err(|e| e.to_string())
}

/// POST /api/publicar/preparar { pasta } — cria o git local (ou aproveita o
/// que já existe) e deixa tudo commitado, pronto para o push.
pub fn preparar(_app: &App, v: &Value) -> Result<Value, String> {
    let dir = pasta_de(v)?;
    crate::ramos::git_bin()?;
    let mut vr = Varredura { arquivos: 0, tamanho: 0, ignorados: 0, grandes: vec![] };
    varrer(&dir, &dir, &mut vr);
    let tinha_git = dir.join(".git").exists();
    if !tinha_git {
        crate::ramos::git(&dir, &["init", "-b", "main"], &[], None)?;
        gitignore(&dir, &vr.grandes)?;
        crate::ramos::add_all(&dir, &[])?;
        match crate::ramos::git(&dir, &["commit", "-m", "Primeira publicação no GitHub"], &[], None) {
            Ok(_) => Ok(json!({"tinha_git": false, "commit": true})),
            Err(e) => {
                if e.contains("nothing to commit") {
                    Err(L!("Nada para publicar: a pasta não tem arquivos (ou tudo está na lista de ignorados).", "Nothing to publish: the folder has no files (or everything is ignored).").into())
                } else {
                    Err(e)
                }
            }
        }
    } else {
        let status = crate::ramos::git(&dir, &["status", "--porcelain"], &[], None).unwrap_or_default();
        if status.trim().is_empty() {
            Ok(json!({"tinha_git": true, "commit": false}))
        } else {
            gitignore(&dir, &vr.grandes)?;
            crate::ramos::add_all(&dir, &[])?;
            crate::ramos::git(&dir, &["commit", "-m", "Atualização para publicação"], &[], None)?;
            Ok(json!({"tinha_git": true, "commit": true}))
        }
    }
}

async fn gh(app: &App, metodo: &str, url: &str, corpo: Option<Value>) -> Result<(u16, Value), String> {
    let tk = token(app);
    let mut rb = match metodo {
        "POST" => app.web.post(url),
        _ => app.web.get(url),
    }
    .header("User-Agent", "llama-studio")
    .header("Accept", "application/vnd.github+json")
    .timeout(Duration::from_secs(30));
    if !tk.is_empty() {
        rb = rb.bearer_auth(&tk);
    }
    if let Some(c) = corpo {
        // sem o feature `json` do reqwest: corpo como texto, com o header manual
        rb = rb.header("Content-Type", "application/json").body(serde_json::to_string(&c).unwrap_or_default());
    }
    let r = rb.send().await.map_err(|e| sem_token(&e.to_string(), &tk))?;
    let status = r.status().as_u16();
    let bytes = r.bytes().await.map_err(|e| sem_token(&e.to_string(), &tk))?;
    let v: Value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    Ok((status, v))
}

/// POST /api/publicar/criar-repo { nome, descricao, privado } — cria o
/// repositório na conta do GitHub. Se o nome já existir, usa o repositório
/// que já existe (não apaga nada) e devolve `ja_existia: true`.
pub async fn criar_repo(app: &App, v: &Value) -> Result<Value, String> {
    let tk = token(app);
    if tk.is_empty() {
        return Err(L!("Salve o token do GitHub na página Publicar antes de publicar.", "Save your GitHub token on the Publish page before publishing.").into());
    }
    let nome = limpar_nome(v["nome"].as_str().unwrap_or(""));
    if !nome_valido(&nome) {
        return Err(L!("Nome de repositório inválido.", "Invalid repository name.").into());
    }
    let descricao = v["descricao"].as_str().unwrap_or("").trim().to_string();
    let privado = v["privado"].as_bool().unwrap_or(true);
    let (status, r) = gh(app, "POST", &format!("{GH_API}/user/repos"), Some(json!({"name": nome, "description": descricao, "private": privado, "auto_init": false}))).await?;
    match status {
        201 => Ok(json!({"ja_existia": false, "nome": nome, "url": r["html_url"], "clone_url": r["clone_url"]})),
        401 => Err(L!("Token do GitHub inválido ou expirado. Confira o token salvo na página Publicar.", "Invalid or expired GitHub token. Check the token saved on the Publish page.").into()),
        422 => {
            let (_, eu) = gh(app, "GET", &format!("{GH_API}/user"), None).await?;
            let login = eu["login"].as_str().unwrap_or("");
            let (s2, r2) = gh(app, "GET", &format!("{GH_API}/repos/{login}/{nome}"), None).await?;
            if s2 == 200 {
                Ok(json!({"ja_existia": true, "nome": nome, "url": r2["html_url"], "clone_url": r2["clone_url"]}))
            } else {
                Err(L!("Já existe um repositório com esse nome, mas não consegui ler os dados dele.", "A repository with this name already exists, but I could not read it.").into())
            }
        }
        _ => Err(L!("O GitHub devolveu {0}.", "GitHub returned {0}.")
            .replacen("{0}", &status.to_string(), 1)
            .into()),
    }
}

/// POST /api/publicar/enviar { pasta, clone_url } — aponta o remoto para o
/// repositório criado e dá o push do ramo atual.
pub fn enviar(app: &App, v: &Value) -> Result<Value, String> {
    let tk = token(app);
    if tk.is_empty() {
        return Err(L!("Salve o token do GitHub na página Publicar antes de publicar.", "Save your GitHub token on the Publish page before publishing.").into());
    }
    let dir = pasta_de(v)?;
    let clone_url = v["clone_url"].as_str().unwrap_or("").to_string();
    if !clone_url.starts_with("https://github.com/") {
        return Err(L!("URL do repositório inválida.", "Invalid repository URL.").into());
    }
    let branch = crate::ramos::git(&dir, &["branch", "--show-current"], &[], None).unwrap_or_default();
    let branch = if branch.trim().is_empty() { "main".to_string() } else { branch };
    match crate::ramos::git(&dir, &["remote", "get-url", "origin"], &[], None) {
        Ok(atual) => {
            if !mesma_url(&atual, &clone_url) {
                return Err(L!("A pasta já tem um remote 'origin' para outro repositório. Remova-o antes de publicar.", "This folder already has an 'origin' remote pointing to another repository. Remove it before publishing.").into());
            }
        }
        Err(_) => {
            crate::ramos::git(&dir, &["remote", "add", "origin", &clone_url], &[], None).map_err(|e| sem_token(&e, &tk))?;
        }
    }
    let push_url = clone_url.replacen("https://", &format!("https://{tk}@"), 1);
    crate::ramos::git(&dir, &["push", push_url.as_str(), branch.as_str()], &[], None).map_err(|e| sem_token(&e, &tk))?;
    let _ = crate::ramos::git(&dir, &["branch", "--set-upstream-to", &format!("origin/{branch}"), &branch], &[], None);
    Ok(json!({"ok": true, "branch": branch}))
}

/// GET /api/github — só diz se já tem token salvo (o token nunca volta).
pub fn info(app: &App) -> Value {
    json!({"tem_token": !token(app).is_empty()})
}

/// POST /api/github { token } — salva o token do GitHub.
pub fn salvar_token(app: &App, v: &Value) -> Result<Value, String> {
    let t = v["token"].as_str().unwrap_or("").trim().to_string();
    app.config.write().unwrap().github_token = t;
    app.save_config();
    Ok(info(app))
}
