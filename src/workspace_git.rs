//! Histórico Git privado de uma pasta. Nunca usamos o índice, refs ou remotes do projeto.
mod history;
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

type Result<T> = std::result::Result<T, String>;
pub type Index = BTreeMap<String, String>;
const MAX_FILES: usize = 1200;
const MAX_FILE: usize = 2 * 1024 * 1024;
const MAX_TOTAL: usize = 16 * 1024 * 1024;
const REF: &str = "refs/heads/main";
const CHANGED: &str = "workspace_changed";
const INVALID: &str = "workspace_invalid";
const LIMIT: &str = "workspace_limit";
fn io(_: std::io::Error) -> String {
    "workspace_io".into()
}

pub fn valid_id(id: &str) -> bool {
    let Some((kind, key)) = id.split_once('-') else {
        return false;
    };
    matches!(kind, "conv" | "project")
        && !key.is_empty()
        && key.len() <= 64
        && key
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
}

fn allowed(path: &str) -> bool {
    let lower = path.to_lowercase();
    if path.len() > 240
        || lower.split('/').any(|part| {
            let stem = part.split('.').next().unwrap_or_default().trim_end();
            part.is_empty()
                || part.starts_with('.')
                || part.ends_with([' ', '.'])
                || part.contains(['\\', ':', '*', '?', '"', '<', '>', '|', '~'])
                || part.chars().any(char::is_control)
                || matches!(
                    part,
                    "node_modules"
                        | "target"
                        | "dist"
                        | "build"
                        | "venv"
                        | "__pycache__"
                        | "vendor"
                        | "coverage"
                        | "cache"
                        | "secrets"
                        | "workspace-history"
                )
                || matches!(
                    stem,
                    "con"
                        | "prn"
                        | "aux"
                        | "nul"
                        | "desktop"
                        | "autorun"
                        | "credentials"
                        | "id_rsa"
                        | "id_ed25519"
                        | "config"
                        | "secret"
                        | "token"
                )
                || (stem.len() == 4
                    && (stem.starts_with("com") || stem.starts_with("lpt"))
                    && stem.as_bytes()[3].is_ascii_digit())
        })
    {
        return false;
    }
    let name = lower.rsplit('/').next().unwrap();
    if [
        "password",
        "credential",
        "secret",
        "private_key",
        "service-account",
        "api_key",
    ]
    .iter()
    .any(|key| name.contains(key))
    {
        return false;
    }
    matches!(
        name.rsplit_once('.').map(|p| p.1),
        Some(
            "txt"
                | "md"
                | "html"
                | "htm"
                | "svg"
                | "css"
                | "scss"
                | "js"
                | "jsx"
                | "mjs"
                | "ts"
                | "tsx"
                | "vue"
                | "svelte"
                | "json"
                | "toml"
                | "yaml"
                | "yml"
                | "xml"
                | "csv"
                | "py"
                | "rs"
                | "c"
                | "cpp"
                | "h"
                | "cs"
                | "go"
                | "java"
                | "lua"
                | "sql"
                | "png"
                | "jpg"
                | "jpeg"
                | "webp"
                | "gif"
                | "ico"
                | "glsl"
                | "wgsl"
        )
    )
}

fn safe_meta(m: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes() & 0x400 != 0 {
            return false;
        }
    }
    !m.is_symlink()
}

pub fn directory(dir: &Path) -> Result<()> {
    let mut prefix = PathBuf::new();
    for component in dir.components() {
        prefix.push(component);
        if matches!(component, std::path::Component::Normal(_)) {
            match fs::create_dir(&prefix) {
                Err(e) if e.kind() != std::io::ErrorKind::AlreadyExists => return Err(io(e)),
                _ => {}
            }
            let m = fs::symlink_metadata(&prefix).map_err(io)?;
            if !m.is_dir() || !safe_meta(&m) {
                return Err(INVALID.into());
            }
        }
    }
    Ok(())
}

fn read(root: &Path, path: &str) -> Result<Option<Vec<u8>>> {
    if !allowed(path) {
        return Err(INVALID.into());
    }
    let mut full = root.to_owned();
    for part in path.split('/') {
        full.push(part);
        let m = match fs::symlink_metadata(&full) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            v => v.map_err(io)?,
        };
        if !safe_meta(&m) || (!m.is_dir() && !m.is_file()) {
            return Err(INVALID.into());
        }
        #[cfg(unix)]
        if m.is_file() {
            use std::os::unix::fs::MetadataExt;
            if m.nlink() != 1 {
                return Err(INVALID.into());
            }
        }
    }
    let mut data = vec![];
    fs::File::open(full)
        .map_err(io)?
        .take(MAX_FILE as u64 + 1)
        .read_to_end(&mut data)
        .map_err(io)?;
    if data.len() > MAX_FILE {
        return Err(LIMIT.into());
    }
    Ok(Some(data))
}

fn digest(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

#[derive(Default, Serialize, Deserialize)]
struct State {
    files: Index,
    base: Index,
}
pub struct Workspace {
    dir: PathBuf,
    repo: PathBuf,
    git: PathBuf,
    state: State,
    initialized: bool,
}

impl Workspace {
    pub fn open(dir: PathBuf, repo: PathBuf) -> Result<Self> {
        if !dir.is_dir() || !safe_meta(&fs::symlink_metadata(&dir).map_err(io)?) {
            return Err(INVALID.into());
        }
        directory(&repo)?;
        let mut w = Self {
            dir,
            repo,
            git: crate::bins::which("git").ok_or("workspace_git")?,
            state: State::default(),
            initialized: false,
        };
        if !w.repo.join("HEAD").exists() {
            w.run(
                &[
                    "init",
                    "--bare",
                    "--quiet",
                    "--initial-branch=main",
                    "--template=",
                    ".",
                ],
                None,
            )?;
        }
        w.initialized = !w
            .run(&["for-each-ref", "--format=%(objectname)", REF], None)?
            .is_empty();
        if w.initialized {
            w.state =
                serde_json::from_slice(&w.run(&["show", "refs/heads/main:.studio-index"], None)?)
                    .map_err(|_| INVALID)?;
        }
        Ok(w)
    }
    fn run(&self, args: &[&str], data: Option<Vec<u8>>) -> Result<Vec<u8>> {
        let mut cmd = Command::new(&self.git);
        for (key, _) in std::env::vars_os() {
            if key.to_string_lossy().starts_with("GIT_") {
                cmd.env_remove(key);
            }
        }
        cmd.current_dir(&self.repo)
            .env("GIT_CONFIG_NOSYSTEM", "1")
            .env(
                "GIT_CONFIG_GLOBAL",
                if cfg!(windows) { "NUL" } else { "/dev/null" },
            )
            .env("GIT_TERMINAL_PROMPT", "0")
            .args(["-c", "core.hooksPath=", "-c", "core.fsmonitor=false"])
            .args(args)
            .stdin(if data.is_some() {
                Stdio::piped()
            } else {
                Stdio::null()
            })
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(crate::CREATE_NO_WINDOW);
        }
        let mut child = cmd.spawn().map_err(io)?;
        let writer = data.map(|input| {
            let mut stdin = child.stdin.take().unwrap();
            std::thread::spawn(move || stdin.write_all(&input))
        });
        let output = child.wait_with_output().map_err(io)?;
        if let Some(writer) = writer {
            writer.join().map_err(|_| "workspace_git")?.map_err(io)?;
        }
        if !output.status.success()
            && !(args.contains(&"check-ignore") && output.status.code() == Some(1))
        {
            return Err("workspace_git".into());
        }
        Ok(output.stdout)
    }

    pub fn base(&self) -> &Index {
        &self.state.base
    }

    // Índice Git vazio e separado. ls-files respeita o .gitignore de cada subpasta.
    pub fn scan(&self) -> Result<Index> {
        let tree = format!("--work-tree={}", self.dir.to_str().ok_or(INVALID)?);
        let data = self.run(
            &[
                "--git-dir=.",
                &tree,
                "ls-files",
                "--others",
                "--exclude-standard",
                "-z",
            ],
            None,
        )?;
        let mut files = Index::new();
        let mut size = 0;
        for raw in data.split(|v| *v == 0) {
            let Ok(path) = std::str::from_utf8(raw) else {
                continue;
            };
            if !allowed(path) {
                continue;
            }
            let data = match read(&self.dir, path) {
                Ok(Some(bytes)) => bytes,
                Ok(None) => return Err(CHANGED.into()),
                Err(e) if e == LIMIT || e == INVALID => continue,
                Err(e) => return Err(e),
            };
            size += data.len();
            if size > MAX_TOTAL || files.len() >= MAX_FILES {
                return Err(LIMIT.into());
            }
            files.insert(path.to_owned(), digest(&data));
        }
        validate(&files)?;
        Ok(files)
    }

    fn verified(&self, path: &str, index: &Index) -> Result<Vec<u8>> {
        let bytes = read(&self.dir, path)?.ok_or(CHANGED)?;
        if index.get(path) != Some(&digest(&bytes)) {
            return Err(CHANGED.into());
        }
        Ok(bytes)
    }

    pub fn checkpoint(&mut self, files: Index, base: Index) -> Result<()> {
        if self.initialized && self.state.files == files && self.state.base == base {
            return Ok(());
        }
        let next = State { files, base };
        let now = std::time::UNIX_EPOCH
            .elapsed()
            .map_err(|_| INVALID)?
            .as_secs();
        let mut stream = format!(
            "commit {REF}\ncommitter Studio <sync@studio.local> {now} +0000\ndata 10\nCheckpoint\n"
        )
        .into_bytes();
        if self.initialized {
            stream.extend_from_slice(b"from refs/heads/main^0\n")
        }
        stream.extend_from_slice(b"deleteall\n");
        fn blob(out: &mut Vec<u8>, path: &str, bytes: &[u8]) {
            out.extend_from_slice(
                format!("M 100644 inline \"{path}\"\ndata {}\n", bytes.len()).as_bytes(),
            );
            out.extend_from_slice(bytes);
            out.push(b'\n');
        }
        blob(
            &mut stream,
            ".studio-index",
            &serde_json::to_vec(&next).map_err(|_| INVALID)?,
        );
        for path in next.files.keys() {
            blob(&mut stream, path, &self.verified(path, &next.files)?)
        }
        stream.extend_from_slice(b"\ndone\n");
        self.run(&["fast-import", "--quiet", "--done"], Some(stream))?;
        self.state = next;
        self.initialized = true;
        Ok(())
    }

    pub fn pack(&self, paths: &[String], index: &Index) -> Result<Index> {
        let mut packed = Index::new();
        for path in paths {
            if packed.contains_key(path) {
                return Err(INVALID.into());
            }
            packed.insert(path.clone(), B64.encode(self.verified(path, index)?));
        }
        Ok(packed)
    }

    pub fn apply(
        &mut self,
        before: &Index,
        changes: &Index,
        expected: &Index,
        base: Index,
    ) -> Result<()> {
        validate(expected)?;
        if &self.scan()? != before {
            return Err(CHANGED.into());
        }
        let mut pending = vec![];
        let mut total = 0;
        for (name, hash) in expected {
            if let Some(data) = changes.get(name) {
                let bytes = B64.decode(data).map_err(|_| INVALID)?;
                if bytes.len() > MAX_FILE || &digest(&bytes) != hash {
                    return Err(INVALID.into());
                }
                total += bytes.len();
                pending.push((name, bytes));
            } else {
                total += self.verified(name, before)?.len();
                if before.get(name) != Some(hash) {
                    return Err(INVALID.into());
                }
            }
        }
        if total > MAX_TOTAL
            || pending.len() != changes.len()
            || before.keys().any(|k| !expected.contains_key(k))
        {
            return Err(INVALID.into());
        }
        if !pending.is_empty() {
            let tree = format!("--work-tree={}", self.dir.to_str().ok_or(INVALID)?);
            let mut input = vec![];
            for (name, _) in &pending {
                input.extend_from_slice(name.as_bytes());
                input.push(0);
                if read(&self.dir, name)?.as_deref().map(digest).as_ref() != before.get(*name) {
                    return Err(CHANGED.into());
                }
            }
            if !self
                .run(
                    &[
                        "--git-dir=.",
                        &tree,
                        "check-ignore",
                        "--no-index",
                        "-z",
                        "--stdin",
                    ],
                    Some(input),
                )?
                .is_empty()
            {
                return Err(INVALID.into());
            }
        }
        for (name, data) in pending {
            let dest = self.dir.join(name);
            let parent = dest.parent().ok_or(INVALID)?;
            directory(parent)?;
            // Arquivos ignorados ou recém-criados nunca são sobrescritos.
            if read(&self.dir, name)?.as_deref().map(digest).as_ref() != before.get(name) {
                return Err(CHANGED.into());
            }
            let temp = parent.join(format!(".studio-{}.tmp", std::process::id()));
            let mut f = fs::File::create_new(&temp).map_err(io)?;
            let result: Result<()> = (|| {
                f.write_all(&data).map_err(io)?;
                f.sync_all().map_err(io)?;
                drop(f);
                if read(&self.dir, name)?.as_deref().map(digest).as_ref() != before.get(name) {
                    return Err(CHANGED.into());
                }
                if before.contains_key(name) {
                    fs::set_permissions(&temp, fs::metadata(&dest).map_err(io)?.permissions())
                        .map_err(io)?;
                    fs::rename(&temp, &dest).map_err(io)?;
                } else {
                    fs::hard_link(&temp, &dest).map_err(io)?;
                }
                Ok(())
            })();
            let _ = fs::remove_file(&temp);
            result?;
        }
        if &self.scan()? != expected {
            return Err(CHANGED.into());
        }
        self.checkpoint(expected.clone(), base)
    }
}

fn validate(idx: &Index) -> Result<()> {
    let mut seen = BTreeSet::new();
    if idx.len() > MAX_FILES {
        return Err(LIMIT.into());
    }
    for (path, hash) in idx {
        if !allowed(path)
            || hash.len() != 64
            || !hash.bytes().all(|c| c.is_ascii_hexdigit())
            || !seen.insert(path.to_lowercase())
        {
            return Err(INVALID.into());
        }
    }
    Ok(())
}

#[derive(Default)]
pub struct Plan {
    pub push: Vec<String>,
    pub pull: Vec<String>,
    pub conflicts: Vec<String>,
    pub base: Index,
}
pub fn plan(base: &Index, pc: &Index, cloud: &Index) -> Result<Plan> {
    validate(cloud)?;
    let mut p = Plan::default();
    let all: BTreeSet<_> = pc.keys().chain(cloud.keys()).collect();
    for k in all {
        let (a, b, old) = (pc.get(k), cloud.get(k), base.get(k));
        let common = if a == b {
            a
        } else if a == old && b.is_some() {
            p.pull.push(k.clone());
            b
        } else if b == old && a.is_some() {
            p.push.push(k.clone());
            a
        } else {
            p.conflicts.push(k.clone());
            old
        };
        if let Some(v) = common {
            p.base.insert(k.clone(), v.clone());
        }
    }
    Ok(p)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn history_and_round_trip() {
        let dir = std::env::temp_dir().join(format!(
            "studio-sync-{}-{}",
            std::process::id(),
            std::time::UNIX_EPOCH.elapsed().unwrap().as_nanos()
        ));
        let local = dir.join("pc");
        let remote = dir.join("cloud");
        fs::create_dir_all(&local).unwrap();
        fs::create_dir_all(&remote).unwrap();
        fs::write(local.join(".gitignore"), "hidden.txt\n").unwrap();
        fs::write(local.join("hidden.txt"), "private").unwrap();
        fs::write(local.join(".env"), "private").unwrap();
        fs::write(local.join("ação teste.txt"), "v1").unwrap();
        // Projeto com seu próprio índice e uma alteração já preparada para commit.
        let git = |args: &[&str]| {
            let out = Command::new(crate::bins::which("git").unwrap())
                .current_dir(&local)
                .args(args)
                .output()
                .unwrap();
            assert!(out.status.success());
            out.stdout
        };
        git(&[
            "init",
            "--quiet",
            "--template=",
            "--initial-branch=user-branch",
        ]);
        git(&["add", "ação teste.txt"]);
        let original_index = fs::read(local.join(".git/index")).unwrap();
        let mut pc = Workspace::open(local.clone(), dir.join("a.git")).unwrap();
        let mut cloud = Workspace::open(remote.clone(), dir.join("b.git")).unwrap();
        let a = pc.scan().unwrap();
        let mut invalid = a.clone();
        invalid.insert("hidden.txt".into(), digest(b"remote"));
        assert!(pc
            .apply(
                &a,
                &Index::from([("hidden.txt".into(), B64.encode(b"remote"))]),
                &invalid,
                Index::new()
            )
            .is_err());
        assert_eq!(fs::read(local.join("hidden.txt")).unwrap(), b"private");
        fs::write(local.join(".gitignore"), "hidden.txt\nnew.txt\n").unwrap();
        invalid.remove("hidden.txt");
        invalid.insert("new.txt".into(), digest(b"remote"));
        assert!(pc
            .apply(
                &a,
                &Index::from([("new.txt".into(), B64.encode(b"remote"))]),
                &invalid,
                Index::new()
            )
            .is_err());
        assert!(!local.join("new.txt").exists());
        assert_eq!(a.len(), 1);
        let b = cloud.scan().unwrap();
        let p = plan(pc.base(), &a, &b).unwrap();
        let bytes = pc.pack(&p.push, &a).unwrap();
        cloud.apply(&b, &bytes, &a, Index::new()).unwrap();
        pc.checkpoint(a.clone(), p.base).unwrap();
        let mut pc = Workspace::open(local.clone(), dir.join("a.git")).unwrap();
        assert_eq!(pc.base(), &a);
        fs::write(remote.join("ação teste.txt"), "v2").unwrap();
        let b = cloud.scan().unwrap();
        let p = plan(pc.base(), &a, &b).unwrap();
        pc.apply(&a, &cloud.pack(&p.pull, &b).unwrap(), &b, p.base)
            .unwrap();
        assert_eq!(fs::read(local.join("ação teste.txt")).unwrap(), b"v2");
        assert_eq!(
            pc.run(&["show", "main^:ação teste.txt"], None).unwrap(),
            b"v1"
        );
        assert_eq!(fs::read(local.join(".git/index")).unwrap(), original_index);
        assert_eq!(git(&["symbolic-ref", "HEAD"]), b"refs/heads/user-branch\n");
        assert_eq!(git(&["show", ":ação teste.txt"]), b"v1");
        assert!(!remote.join(".git").exists());
        fs::write(local.join("ação teste.txt"), "left").unwrap();
        fs::write(remote.join("ação teste.txt"), "right").unwrap();
        let p = plan(pc.base(), &pc.scan().unwrap(), &cloud.scan().unwrap()).unwrap();
        assert_eq!(p.conflicts.len(), 1);
        assert!(p.push.is_empty() && p.pull.is_empty());
        assert!(pc.apply(&a, &Index::new(), &a, Index::new()).is_err());
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn boundaries() {
        for p in [
            "../x.txt",
            "/abs.txt",
            "a\\b.txt",
            "x.git/.git/config.json",
            "C:/foo.txt",
            "aux.txt",
            "a/.env.json",
            "secret.json",
            "node_modules/a.js",
            "x.exe",
        ] {
            assert!(!allowed(p), "{p}")
        }
        assert!(!valid_id("conv-../../file"));
        let a = Index::from([("a.txt".into(), digest(b"a"))]);
        assert_eq!(plan(&a, &Index::new(), &a).unwrap().conflicts.len(), 1);
    }
}
