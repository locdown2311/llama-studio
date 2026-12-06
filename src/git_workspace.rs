//! Consultas e ações locais do explorador Git.

use serde_json::{json, Value};
use std::path::{Component, Path};
use std::process::Stdio;
use std::time::Duration;
use tokio::io::AsyncReadExt;
use tokio::process::Command;

const OUTPUT_LIMIT: usize = 256 * 1024;
const FILE_LIMIT: usize = 1000;
static GIT_ACTION: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

struct Output {
    bytes: Vec<u8>,
    truncated: bool,
    error: Option<String>,
}

async fn git(bin: &Path, dir: &Path, config: &[String], args: &[&str]) -> Result<Output, String> {
    let mut cmd = Command::new(bin);
    cmd.current_dir(dir)
        .args([
            "--no-pager",
            "--no-optional-locks",
            "--literal-pathspecs",
            "-c",
            "core.fsmonitor=false",
        ])
        .env_remove("GIT_DIR")
        .env_remove("GIT_WORK_TREE")
        .env_remove("GIT_INDEX_FILE")
        .env_remove("GIT_COMMON_DIR")
        .env("LC_ALL", "C")
        .env("LANGUAGE", "C")
        .env("GIT_NO_LAZY_FETCH", "1")
        .env("GIT_TERMINAL_PROMPT", "0");
    for setting in config {
        cmd.arg("-c").arg(setting);
    }
    cmd.args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(crate::CREATE_NO_WINDOW);

    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    let stdout = child.stdout.take().unwrap();
    let stderr = child.stderr.take().unwrap();
    let seconds = if matches!(args.first(), Some(&("add" | "restore" | "rm" | "commit"))) {
        60
    } else {
        8
    };
    let (mut bytes, err, success) = tokio::time::timeout(Duration::from_secs(seconds), async {
        let read = async {
            let mut bytes = Vec::new();
            stdout
                .take(OUTPUT_LIMIT as u64 + 1)
                .read_to_end(&mut bytes)
                .await?;
            Ok::<_, std::io::Error>(bytes)
        };
        let read_err = async {
            let mut bytes = Vec::new();
            stderr.take(8192).read_to_end(&mut bytes).await?;
            Ok::<_, std::io::Error>(bytes)
        };
        let (bytes, err) = tokio::try_join!(read, read_err)?;
        let truncated = bytes.len() > OUTPUT_LIMIT;
        if truncated {
            let _ = child.kill().await;
        }
        Ok::<_, std::io::Error>((bytes, err, truncated || child.wait().await?.success()))
    })
    .await
    .map_err(|_| {
        L!(
            "O Git demorou demais para responder.",
            "Git took too long to respond."
        )
        .to_string()
    })?
    .map_err(|e| e.to_string())?;
    let truncated = bytes.len() > OUTPUT_LIMIT;
    bytes.truncate(OUTPUT_LIMIT);
    let error = (!success).then(|| String::from_utf8_lossy(&err).trim().to_string());
    Ok(Output {
        bytes,
        truncated,
        error,
    })
}

// Um diff da pasta pode aplicar o filtro clean de .gitattributes. Para uma
// prévia, desative os filtros configurados e as ferramentas externas de diff.
async fn preview_config(bin: &Path, dir: &Path) -> Result<Vec<String>, String> {
    let keys = git(
        bin,
        dir,
        &[],
        &[
            "config",
            "--null",
            "--name-only",
            "--get-regexp",
            r"^filter[.].+[.](clean|process|required)$",
        ],
    )
    .await?;
    if let Some(error) = keys.error.filter(|e| !e.is_empty()) {
        return Err(error);
    }
    if keys.truncated {
        return Err(L!(
            "A configuração de filtros do Git é grande demais.",
            "The Git filter configuration is too large."
        )
        .into());
    }
    Ok(String::from_utf8_lossy(&keys.bytes)
        .split_terminator('\0')
        .map(|key| {
            format!(
                "{key}={}",
                if key.ends_with(".required") {
                    "false"
                } else {
                    ""
                }
            )
        })
        .collect())
}

pub async fn status(dir: &Path) -> Result<Value, String> {
    let Some(bin) = crate::bins::which("git") else {
        return Ok(json!({ "state": "missing" }));
    };
    let prefix = git(&bin, dir, &[], &["rev-parse", "--show-prefix"]).await?;
    if let Some(error) = prefix.error {
        if error.contains("not a git repository") {
            return Ok(json!({ "state": "no-repo" }));
        }
        return Err(error);
    }
    let prefix = String::from_utf8_lossy(&prefix.bytes);
    let prefix = prefix.trim_end_matches(['\r', '\n']);
    let config = preview_config(&bin, dir).await?;
    let out = git(
        &bin,
        dir,
        &config,
        &[
            "status",
            "--porcelain=v1",
            "-z",
            "--branch",
            "--no-ahead-behind",
            "--no-renames",
            "--untracked-files=all",
            "--ignore-submodules=dirty",
            "--",
            ".",
        ],
    )
    .await?;
    if let Some(error) = out.error {
        return Err(error);
    }
    let mut entries = out.bytes.split_inclusive(|byte| *byte == 0);
    let head = entries
        .next()
        .and_then(|line| std::str::from_utf8(line).ok())
        .unwrap_or_default();
    let head = head
        .trim_end_matches('\0')
        .strip_prefix("## ")
        .unwrap_or(head);
    let branch = head
        .strip_prefix("No commits yet on ")
        .or_else(|| head.strip_prefix("Initial commit on "))
        .unwrap_or(head);
    let branch = branch.split("...").next().unwrap_or(branch);
    let mut files: Vec<Value> = entries
        .filter_map(|line| {
            let line = line.strip_suffix(&[0])?;
            let code = std::str::from_utf8(line.get(..2)?).ok()?;
            let path = std::str::from_utf8(line.get(3..)?)
                .ok()?
                .strip_prefix(prefix)?;
            Some(json!({ "code": code, "path": path }))
        })
        .take(FILE_LIMIT + 1)
        .collect();
    let truncated = out.truncated || files.len() > FILE_LIMIT;
    files.truncate(FILE_LIMIT);
    let root = prefix.is_empty();
    let staged = files.iter().any(|file| {
        file["code"]
            .as_str()
            .is_some_and(|code| code != "??" && !code.starts_with(' '))
    });
    let staged_version = if root && staged && !truncated {
        let entries = git(
            &bin,
            dir,
            &[],
            &[
                "diff",
                "--cached",
                "--raw",
                "--no-abbrev",
                "--no-renames",
                "--no-ext-diff",
                "--no-textconv",
                "--ignore-submodules=dirty",
                "-z",
                "--",
            ],
        )
        .await?;
        if let Some(error) = entries.error {
            return Err(error);
        }
        if entries.truncated || entries.bytes.is_empty() {
            None
        } else {
            let mut snapshot = head.as_bytes().to_vec();
            snapshot.push(0);
            snapshot.extend(entries.bytes);
            Some(crate::update::sha256_hex(&snapshot))
        }
    } else {
        None
    };
    Ok(
        json!({ "state": "ready", "branch": branch, "files": files, "truncated": truncated, "root": root, "stagedVersion": staged_version }),
    )
}

fn check_path(path: &str) -> Result<(), String> {
    if path.is_empty()
        || !Path::new(path)
            .components()
            .all(|part| matches!(part, Component::Normal(_)))
    {
        return Err(L!(
            "Escolha um arquivo da pasta de trabalho.",
            "Choose a file in the workspace."
        )
        .into());
    }
    Ok(())
}

pub async fn diff(dir: &Path, path: &str, staged: bool) -> Result<Value, String> {
    check_path(path)?;
    let bin = installed_git()?;
    let config = preview_config(&bin, dir).await?;
    let mut args = vec![
        "diff",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
        "--no-renames",
        "--ignore-submodules=dirty",
        "--relative",
    ];
    if staged {
        args.push("--cached");
    }
    args.extend(["--", path]);
    let out = git(&bin, dir, &config, &args).await?;
    if let Some(error) = out.error {
        return Err(error);
    }
    Ok(json!({ "text": String::from_utf8_lossy(&out.bytes), "truncated": out.truncated }))
}

fn installed_git() -> Result<std::path::PathBuf, String> {
    crate::bins::which("git").ok_or_else(|| {
        L!(
            "Git não está instalado neste sistema.",
            "Git is not installed on this system."
        )
        .into()
    })
}

pub async fn action(dir: &Path, request: &Value) -> Result<Value, String> {
    let verb = request["action"].as_str().unwrap_or_default();
    let _guard = GIT_ACTION.lock().await;
    let bin = installed_git()?;
    let out = match verb {
        "stage" | "unstage" => {
            let path = request["path"].as_str().unwrap_or_default();
            check_path(path)?;
            let repo = status(dir).await?;
            if !repo["files"]
                .as_array()
                .is_some_and(|files| files.iter().any(|file| file["path"] == path))
            {
                return Err(L!(
                    "O arquivo mudou. Atualize a lista do Git.",
                    "The file changed. Refresh the Git list."
                )
                .into());
            }
            if verb == "stage" {
                git(&bin, dir, &[], &["add", "--", path]).await?
            } else if git(&bin, dir, &[], &["rev-parse", "--verify", "HEAD"])
                .await?
                .error
                .is_none()
            {
                git(&bin, dir, &[], &["restore", "--staged", "--", path]).await?
            } else {
                // Antes do primeiro commit o índice não tem uma revisão HEAD para restaurar.
                git(&bin, dir, &[], &["rm", "--cached", "--force", "--", path]).await?
            }
        }
        "commit" => {
            let message = request["message"].as_str().unwrap_or_default().trim();
            if message.is_empty() || message.len() > 16 * 1024 {
                return Err(L!(
                    "Digite uma mensagem de commit de até 16 KiB.",
                    "Enter a commit message up to 16 KiB."
                )
                .into());
            }
            let repo = status(dir).await?;
            let current = repo["stagedVersion"].as_str();
            if current.is_none() || current != request["stagedVersion"].as_str() {
                return Err(L!(
                    "As alterações preparadas mudaram. Atualize a revisão antes de criar o commit.",
                    "Staged changes changed. Refresh the review before committing."
                )
                .into());
            }
            git(&bin, dir, &[], &["commit", "-m", message]).await?
        }
        _ => return Err(L!("Ação Git desconhecida.", "Unknown Git action.").into()),
    };
    if let Some(error) = out.error {
        return Err(error);
    }
    if out.truncated {
        return Err(L!(
            "A saída do Git foi interrompida. Atualize o status para conferir o resultado.",
            "Git output was interrupted. Refresh the status to check the result."
        )
        .into());
    }
    if verb == "commit" {
        let head = git(&bin, dir, &[], &["rev-parse", "--short", "HEAD"]).await?;
        return Ok(json!({ "commit": String::from_utf8_lossy(&head.bytes).trim() }));
    }
    Ok(json!({ "ok": true }))
}
