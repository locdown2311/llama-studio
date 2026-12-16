//! Servidor HTTP local: API do studio, proxy para o llama-server e interface embutida.

use axum::body::{Body, Bytes};
use axum::extract::{DefaultBodyLimit, Query, Request, State};
use axum::http::{header, HeaderMap, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{any, get, post};
use axum::{Json, Router};
use rust_embed::RustEmbed;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use crate::app::{self, file_name, is_inside, looks_binary, rel_to, resolve, App, UiMsg};
use crate::{locate, skills, tools};

#[derive(RustEmbed)]
#[folder = "ui/"]
struct Assets;

type S = State<Arc<App>>;
type Q = Query<HashMap<String, String>>;

pub struct ApiErr(StatusCode, String);
type Res = Result<Json<Value>, ApiErr>;

impl IntoResponse for ApiErr {
    fn into_response(self) -> Response {
        (self.0, Json(json!({"error": self.1}))).into_response()
    }
}
fn bad(m: impl Into<String>) -> ApiErr {
    ApiErr(StatusCode::BAD_REQUEST, m.into())
}
fn ok(v: Value) -> Res {
    Ok(Json(v))
}
fn body(b: &Bytes) -> Value {
    serde_json::from_slice(b).unwrap_or_else(|_| json!({}))
}
fn st<'a>(v: &'a Value, k: &str) -> &'a str {
    v.get(k).and_then(Value::as_str).unwrap_or("")
}
fn strs(v: &Value, k: &str) -> Vec<String> {
    v.get(k).and_then(Value::as_array).map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect()).unwrap_or_default()
}
fn q<'a>(q: &'a HashMap<String, String>, k: &str) -> &'a str {
    q.get(k).map(String::as_str).unwrap_or("")
}
fn conversation_workspaces(app: &App) -> Option<PathBuf> {
    if app::cloud() {
        return None;
    }
    std::path::absolute(app.root.join("cadernos")).ok().map(|p| app::normalize(&p))
}

/// Pastas automáticas são criadas no primeiro acesso. Pastas externas precisam existir.
fn ws_of(app: &App, p: &str) -> Result<PathBuf, ApiErr> {
    let p = p.trim();
    if p.is_empty() {
        return Ok(app.workspace());
    }
    let pb = PathBuf::from(p);
    if pb.is_absolute() && pb.is_dir() {
        return Ok(app::normalize(&pb));
    }
    if let Some(root) = conversation_workspaces(app) {
        let id = pb.file_name().and_then(|name| name.to_str()).and_then(|name| name.strip_prefix("conv-"));
        if pb.parent() == Some(root.as_path()) && id.is_some_and(|id| {
            !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric())
        }) {
            std::fs::create_dir_all(&pb).map_err(|e| bad(e.to_string()))?;
            return Ok(pb);
        }
    }
    Err(ApiErr(StatusCode::NOT_FOUND, LF!("A pasta do projeto não existe: {}. Crie a pasta ou corrija o caminho do projeto.", "The project folder does not exist: {}. Create it or fix the project path.", p)))
}

pub fn router(app: Arc<App>) -> Router {
    Router::new()
        .route("/api/state", get(state))
        .route("/api/ui", get(ui_all).post(ui_put))
        .route("/api/cloud", get(cloud_status))
        .route("/api/cloud/link", post(cloud_link))
        .route("/api/cloud/enable", post(cloud_enable))
        .route("/api/cloud/unlink", post(cloud_unlink))
        .route("/api/cloud/review", post(cloud_review))
        .route("/api/cloud/transfer", post(cloud_transfer))
        .route("/api/cloud/workspace", post(cloud_workspace))
        .route("/api/cloud/workspace/exchange", post(cloud_exchange).layer(DefaultBodyLimit::max(crate::workspace_sync::MAX_BODY)))
        .route("/api/cloud/sync", post(cloud_sync))
        .route("/api/cloud/push-apis", post(cloud_push_apis))
        .route("/api/jobs", get(jobs_list))
        .route("/api/jobs/start", post(jobs_start))
        .route("/api/jobs/next", get(jobs_next))
        .route("/api/jobs/answers", get(jobs_answers))
        .route("/api/jobs/answer", post(jobs_answer))
        .route("/api/jobs/done", post(jobs_done))
        .route("/api/jobs/ask", post(jobs_ask))
        .route("/api/jobs/progress", post(jobs_progress))
        .route("/api/config", post(set_config))
        .route("/api/bins", get(bins_list))
        .route("/api/bins/install", post(bins_install))
        .route("/api/bins/remove", post(bins_remove))
        .route("/api/app", get(app_info))
        .route("/api/app/show", post(app_show))
        .route("/api/app/quit", post(app_quit))
        .route("/api/workspace", post(set_workspace))
        .route("/api/ws/list", get(ws_list))
        .route("/api/ws/read", get(ws_read))
        .route("/api/ws/git", get(ws_git))
        .route("/api/ws/git/diff", get(ws_git_diff))
        .route("/api/ws/git/action", post(ws_git_action))
        .route("/api/ws/upload", post(ws_upload).layer(DefaultBodyLimit::max(ATTACHMENT_LIMIT as usize)))
        .route("/api/ws/import-file", post(ws_import_file))
        .route("/api/reveal", post(reveal))
        .route("/api/export", post(export_conv))
        .route("/api/browse", get(browse))
        .route("/api/locate", post(locate_h))
        .route("/api/remember", post(remember))
        .route("/api/stat", post(stat))
        .route("/api/artifacts", get(art_list))
        .route("/api/artifacts/get", get(art_get))
        .route("/api/artifacts/delete", post(art_delete))
        .route("/api/artifacts/rename", post(art_rename))
        .route("/api/download", post(download_save))
        .route("/api/shell/kill", post(shell_kill))
        .route("/api/shell/output", get(shell_output))
        .route("/api/kb/media", get(kb_media))
        .route("/api/fork/create", post(fork_create))
        .route("/api/fork/diff", post(fork_diff))
        .route("/api/fork/apply", post(fork_apply))
        .route("/api/fork/remove", post(fork_remove))
        .route("/api/publicar/analisar", post(publicar_analisar))
        .route("/api/publicar/preparar", post(publicar_preparar))
        .route("/api/publicar/criar-repo", post(publicar_criar_repo))
        .route("/api/publicar/enviar", post(publicar_enviar))
        .route("/api/github", get(github_info).post(github_token))
        .route("/api/gitlab", get(gitlab_info).post(gitlab_token))
        .route("/api/schedules/probe", post(sched_probe))
        .route("/api/schedules/state", get(sched_state))
        .route("/api/schedules/run", post(sched_run))
        .route("/api/schedules/wakes", get(wakes_list).post(wake_add))
        .route("/api/schedules/wakes/cancel", post(wake_cancel))
        .route("/api/os-notify", post(os_notify))
        .route("/api/image/test", post(image_test))
        .route("/api/telegram", get(tg_status))
        .route("/api/telegram/token", post(tg_token))
        .route("/api/telegram/remove", post(tg_remove))
        .route("/api/telegram/send", post(tg_send))
        .route("/api/telegram/ask", post(tg_ask))
        .route("/api/telegram/test", post(tg_test))
        .route("/api/email/accounts", get(email_accounts))
        .route("/api/email/add", post(email_add))
        .route("/api/email/remove", post(email_remove))
        .route("/api/email/test", post(email_test))
        .route("/api/email/outlook/start", post(email_ms_start))
        .route("/api/email/outlook/poll", post(email_ms_poll))
        .route("/api/kb/status", post(kb_status))
        .route("/api/kb/search", post(kb_search))
        .route("/api/kb/clear", post(kb_clear))
        .route("/api/plugins", get(plugins_list))
        .route("/api/plugins/add", post(plugins_add))
        .route("/api/plugins/market/remove", post(plugins_market_remove))
        .route("/api/plugins/catalog", get(plugins_catalog))
        .route("/api/plugins/install", post(plugins_install))
        .route("/api/plugins/update", post(plugins_update))
        .route("/api/plugins/enable", post(plugins_enable))
        .route("/api/plugins/uninstall", post(plugins_uninstall))
        .route("/api/plugins/hook", post(plugins_hook))
        .route("/api/plugins/pending", get(plugins_pending))
        .route("/api/plugins/command", post(plugins_command))
        .route("/api/skills", get(skills_list))
        .route("/api/skills/get", get(skills_get))
.route("/api/nim-status", get(nim_status_handler))
        .route("/api/limit-status", get(nim_status_handler))
        .route("/api/skills/save", post(skills_save))
        .route("/api/workflows", get(workflows_list).post(workflows_save))
        .route("/api/workflows/get", post(workflows_get))
        .route("/api/workflows/delete", post(workflows_delete))
        .route("/api/skills/delete", post(skills_delete))
        .route("/api/skills/test-tool", post(skills_test_tool))
        .route("/api/tools/stop", post(tools_stop))
        .route("/api/shell/jobs", get(shell_jobs))
        .route("/api/web/sources", post(web_sources))
        .route("/api/skills/import-path", post(skills_import_path))
        .route("/api/skills/import-zip", post(skills_import_zip))
        .route("/api/skills/open", post(skills_open))
        .route("/api/mcp", get(mcp_list))
        .route("/api/mcp/config", get(mcp_config_get).post(mcp_config_set))
        .route("/api/mcp/upsert", post(mcp_upsert))
        .route("/api/mcp/import", post(mcp_import))
        .route("/api/mcp/delete", post(mcp_delete))
        .route("/api/mcp/toggle", post(mcp_toggle))
        .route("/api/mcp/hide", post(mcp_hide))
        .route("/api/mcp/reconnect", post(mcp_reconnect))
        .route("/api/tools", post(tools_list))
        .route("/api/context", post(context))
        .route("/api/inteligencia", post(inteligencia))
        .route("/api/nivel", get(nivel_estado))
        .route("/api/nivel/sinal", post(nivel_sinal))
        .route("/api/nivel/manual", post(nivel_manual))
        .route("/api/memoria/registrar", post(memoria_registrar))
        .route("/api/metas/criar", post(metas_criar))
        .route("/api/metas/salvar", post(metas_salvar))
        .route("/api/metas/carregar", get(metas_carregar))
        .route("/api/tools/call", post(tools_call))
        .route("/api/tools/search", post(tools_search))
        .route("/api/browser/state", get(browser_state))
        .route("/api/browser/shot", get(browser_shot))
        .route("/api/browser/close", post(browser_close))
        .route("/api/browser/stream", get(browser_stream))
        .route("/api/browser/rec-clean", post(browser_rec_clean))
        .route("/api/browser/input", post(browser_input))
        .route("/api/update", get(update_check))
        .route("/api/update/ui", post(update_ui))
        .route("/api/update/reset-ui", post(update_reset_ui))
        .route("/api/update/exe", post(update_exe))
        .route("/api/llama", get(llama_get))
        .route("/api/llama/config", post(llama_config))
        .route("/api/llama/start", post(llama_start))
        .route("/api/llama/stop", post(llama_stop))
        .route("/api/llama/restart", post(llama_restart))
        .route("/api/llama/log", get(llama_log))
        .route("/api/models", get(models_list).post(models_save))
        .route("/api/models/activate", post(models_activate))
        .route("/api/engines", get(engines_list))
        .route("/api/engines/install", post(engines_install))
        .route("/api/engines/use", post(engines_use))
        .route("/api/engines/remove", post(engines_remove))
        .route("/api/engines/cancel", post(engines_cancel))
        .route("/api/hf", get(hf_info).post(hf_token))
        .route("/api/hf/search", get(hf_search))
        .route("/api/hf/files", get(hf_files))
        .route("/api/hf/download", post(hf_download))
        .route("/api/hf/downloads", get(hf_downloads))
        .route("/api/hf/cancel", post(hf_cancel))
        .route("/remote/v1/chat/completions", post(remote_chat))
        .route("/canal", get(crate::canal::upgrade))
        .route("/api/remote/models", get(remote_models))
        .route("/api/videos", get(videos_list))
        .route("/api/videos/create", post(videos_create))
        .route("/api/videos/job", get(videos_job))
        .route("/api/videos/compositions", get(videos_comps))
        .route("/api/videos/render", post(videos_render))
        .route("/api/videos/studio", post(videos_studio))
        .route("/api/videos/delete", post(videos_delete))
        .route("/api/videos/skills", post(videos_skills))
        .route("/api/videos/check", post(videos_check))
        .route("/api/videos/smoke", post(videos_smoke))
        .route("/api/videos/edit", post(videos_edit))
        .route("/api/videos/speech", post(videos_speech))
        .route("/api/videos/media", post(videos_media))
        // vídeos grandes: sem o limite de 200 MB dos outros pedidos (o arquivo vai direto para o disco)
        .route("/api/videos/upload", post(videos_upload).layer(DefaultBodyLimit::disable()))
        .route("/api/dictate", post(dictate).layer(DefaultBodyLimit::max(64 * 1024 * 1024)))
        .route("/api/dictate/status", get(dictate_status))
        .route("/api/voice/tts", post(voice_tts))
        .route("/api/voice/voices", post(voice_voices))
        .route("/api/voice/stt", post(voice_stt).layer(DefaultBodyLimit::max(16 * 1024 * 1024)))
        .route("/api/backup", get(backup_status))
        .route("/api/sandbox", get(sandbox_status))
        .route("/api/sandbox/settings", post(sandbox_settings))
        .route("/api/sandbox/prepare", post(sandbox_prepare))
        .route("/api/sandbox/remove", post(sandbox_remove))
        .route("/api/sandbox/packages", post(sandbox_packages))
        .route("/api/backup/settings", post(backup_settings))
        .route("/api/backup/now", post(backup_now))
        .route("/api/backup/restore", post(backup_restore))
        .route("/api/dictate/setup", post(dictate_setup))
        .route("/api/videos/frames", post(videos_frames))
        .route("/api/videos/captions", post(videos_captions))
        .route("/api/videos/peaks", post(videos_peaks))
        .route("/api/videos/captions-save", post(videos_captions_save))
        .route("/api/videos/render-all", post(videos_render_all))
        .route("/api/videos/thumbnail", post(videos_thumbnail))
        .route("/api/videos/wire", post(videos_wire))
        .route("/api/videos/file", get(videos_file))
        .route("/api/remote/warm", post(remote_warm))
        .route("/api/remote/ping", get(remote_ping))
        .route("/api/remote/efforts", get(remote_efforts))
        .route("/api/team", post(team_api))
        .route("/v1/{*rest}", any(proxy))
        .route("/props", any(proxy))
        .route("/health", any(proxy))
        .route("/slots", any(proxy))
        .route("/slots/{*rest}", any(proxy))
        .route("/api/kvcache/prune", post(kv_prune))
        .route("/api/checkpoints", post(cp_list))
        .route("/api/projmap", post(projmap_get))
        .route("/api/projmap/summary", post(projmap_summary))
        .route("/api/notebook", post(nb_get))
        .route("/api/arrumar", post(arr_get))
        .route("/api/arrumar/rules", post(arr_rules))
        .route("/api/arrumar/plan", post(arr_plan))
        .route("/api/arrumar/apply", post(arr_apply))
        .route("/api/arrumar/undo", post(arr_undo))
        .route("/api/share/collect", post(share_collect))
        .route("/api/share/save", post(share_save))
        .route("/api/share/read", post(share_read))
        .route("/api/share/apply", post(share_apply))
        .route("/api/sig", post(sig_list))
        .route("/api/sig/save", post(sig_save))
        .route("/api/sig/make", post(sig_make))
        .route("/api/sig/scan", post(sig_scan))
        .route("/api/notebook/save", post(nb_put))
        .route("/api/checkpoints/undo", post(cp_undo))
        .route("/api/checkpoints/diff", post(cp_diff))
        .route("/api/img", post(img_data))
        .route("/api/checkpoints/prune", post(cp_prune))
        .route("/api/bench", get(bench_status))
        .route("/api/bench/start", post(bench_start))
        .route("/api/bench/cancel", post(bench_cancel))
        .route("/tokenize", any(proxy))
        .route("/detokenize", any(proxy))
        .route("/apply-template", any(proxy))
        .route("/models", any(proxy))
        .fallback(static_file)
        .layer(DefaultBodyLimit::max(200 * 1024 * 1024))
        .layer(middleware::from_fn(guard))
        .with_state(app)
}

/// Só aceita o próprio computador e exige o cabeçalho X-Studio nas rotas que mudam algo.
fn same_secret(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// O cookie do executor (navegador sem janela das tarefas em segundo plano) traz a chave certa?
fn is_executor(req: &Request) -> bool {
    let key = crate::jobs::exec_token().as_bytes();
    req.headers().get_all(header::COOKIE).iter().filter_map(|v| v.to_str().ok()).flat_map(|c| c.split(';')).any(|kv| kv.trim().strip_prefix("studio_exec=").is_some_and(|v| same_secret(v.as_bytes(), key)))
}

async fn guard(req: Request, next: Next) -> Response {
    // o executor entra por /__exec?k=chave: vira cookie e segue para a página dele
    if req.uri().path() == "/__exec" {
        let k = req.uri().query().unwrap_or("").split('&').find_map(|kv| kv.strip_prefix("k=")).unwrap_or("");
        if !same_secret(k.as_bytes(), crate::jobs::exec_token().as_bytes()) {
            return (StatusCode::FORBIDDEN, "exec").into_response();
        }
        let mut r = Response::new(Body::empty());
        *r.status_mut() = StatusCode::FOUND;
        r.headers_mut().insert(header::LOCATION, HeaderValue::from_static("/?executor=1"));
        r.headers_mut().insert(header::SET_COOKIE, HeaderValue::from_str(&format!("studio_exec={}; Path=/; HttpOnly; SameSite=Strict", crate::jobs::exec_token())).unwrap());
        return r;
    }
    // na nuvem só a central fala com o contêiner (e o executor dele, com a chave no cookie)
    if let Some(secret) = crate::app::hub_secret() {
        let got = req.headers().get("x-hub-secret").map(|v| v.as_bytes()).unwrap_or(b"");
        if !same_secret(got, secret.as_bytes()) && !is_executor(&req) {
            return (StatusCode::FORBIDDEN, "hub").into_response();
        }
    }
    let host = req.headers().get(header::HOST).and_then(|h| h.to_str().ok()).unwrap_or("");
    let host = if host.starts_with('[') { host.split(']').next().map(|h| format!("{h}]")).unwrap_or_default() } else { host.split(':').next().unwrap_or("").to_string() };
    if !matches!(host.as_str(), "127.0.0.1" | "localhost" | "[::1]") {
        return (StatusCode::FORBIDDEN, L!("Host não permitido", "Host not allowed")).into_response();
    }
    // qualquer pedido do executor vale como sinal de vida (com vários subagentes, a batida dele pode ficar
    // presa na fila de conexões do navegador, que abre no máximo 6 por endereço)
    if is_executor(&req) {
        crate::jobs::touch();
        // andamento que o executor deixa num cookie (chega em qualquer pedido dele)
        let prog = req.headers().get_all(header::COOKIE).iter().filter_map(|v| v.to_str().ok()).flat_map(|c| c.split(';')).find_map(|kv| kv.trim().strip_prefix("studio_prog=").map(str::to_string));
        if let Some(b) = prog {
            use base64::Engine;
            if let Some(v) = base64::engine::general_purpose::STANDARD.decode(b.trim()).ok().and_then(|x| serde_json::from_slice::<serde_json::Value>(&x).ok()) {
                for p in v.as_array().into_iter().flatten() {
                    crate::jobs::progress(p);
                }
            }
        }
    }
    let path = req.uri().path();
    // o <video> da página não manda cabeçalhos: o arquivo renderizado é só leitura
    // a transmissão ao vivo do navegador (MJPEG num <img>) também não: ela confere a própria chave
    let is_api = path.starts_with("/api/") && !(req.method() == Method::GET && (path == "/api/videos/file" || path == "/api/browser/stream"));
    let is_proxy_write = req.method() != Method::GET && !is_api && path != "/" && !path.contains('.');
    // a versão cloud não tem o editor de vídeo (Remotion, ffmpeg, Whisper e renders pesam demais no servidor)
    if path.starts_with("/api/videos") && crate::app::cloud() {
        return (StatusCode::NOT_FOUND, Json(json!({"error": L!("O editor de vídeo não existe na versão cloud. Use pelo studio do PC.", "The video editor isn't available in the cloud version. Use it from the PC studio.")}))).into_response();
    }
    if (is_api || is_proxy_write) && req.headers().get("x-studio").map(|v| v.as_bytes()) != Some(b"1") {
        return (StatusCode::FORBIDDEN, Json(json!({"error":L!("Cabeçalho ausente", "Missing header")}))).into_response();
    }
    next.run(req).await
}

// ---------------------------------------------------------------- estáticos

async fn static_file(State(app): S, req: Request) -> Response {
    if req.method() != Method::GET {
        return StatusCode::METHOD_NOT_ALLOWED.into_response();
    }
    let path = req.uri().path().trim_start_matches('/');
    let path = if path.is_empty() { "index.html" } else { path };
    // interface atualizada (dados\ui) tem prioridade sobre a embutida
    if crate::update::ui_override_version(&app).is_some() {
        let dir = crate::update::ui_dir(&app);
        let file = resolve(&dir, path);
        if is_inside(&dir, &file) && file.is_file() {
            if let Ok(data) = std::fs::read(&file) {
                let mime = mime_guess::from_path(path).first_or_octet_stream();
                let mut r = Response::new(Body::from(data));
                r.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_str(mime.as_ref()).unwrap());
                r.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
                return r;
            }
        }
    }
    match Assets::get(path) {
        Some(f) => {
            let mime = mime_guess::from_path(path).first_or_octet_stream();
            let mut r = Response::new(Body::from(f.data.into_owned()));
            r.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_str(mime.as_ref()).unwrap());
            r.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
            r
        }
        None => (StatusCode::NOT_FOUND, L!("Não encontrado", "Not found")).into_response(),
    }
}

// ---------------------------------------------------------------- proxy

async fn proxy(State(app): S, req: Request) -> Response {
    let (parts, b) = req.into_parts();
    
    // Extrai o body do request antecipadamente para podermos redirecionar
    let bytes = match axum::body::to_bytes(b, 64 * 1024 * 1024).await {
        Ok(b) => b,
        Err(e) => return (StatusCode::BAD_REQUEST, e.to_string()).into_response(),
    };

    // INTERCEPTADOR REMOTO: Se o modelo selecionado no dropdown for uma API Externa
    let current_model = app.llama.cfg().model;
    if current_model.starts_with("remote:") {
        let provider_id = current_model.trim_start_matches("remote:");
        let path = parts.uri.path();
        
        if path.ends_with("/chat/completions") || path.ends_with("/completions") {
            // Manda o request transparente para o crate::remote em vez do llama-server
            // pelo proxy só chegam pedidos laterais (a conversa num perfil remoto vai direto em /remote)
            return crate::remote::chat(&app, provider_id, bytes, true).await;
        } else if path.ends_with("/models") {
            return (StatusCode::OK, Json(json!({"data": [{"id": current_model, "object": "model"}]}))).into_response();
        } else if path == "/props" {
            let prov = app.cfg().api_providers.iter().find(|p| p.id == provider_id).cloned();
            let ctx = prov.as_ref().map(crate::remote::context_of).unwrap_or(crate::remote::DEFAULT_CONTEXT);
            let vision = prov.is_some_and(|p| p.vision);
            return (StatusCode::OK, Json(json!({"model_alias": current_model, "default_generation_settings": {"n_ctx": ctx}, "total_slots": 1, "modalities": {"vision": vision}, "ignored_by_remote": true}))).into_response();
        } else {
            // Resposta vazia gentil para endpoints locais que não existem em APIs remotas (ex: /tokenize)
            return (StatusCode::OK, Json(json!({"status": "ok", "ignored_by_remote": true}))).into_response();
        }
    }

    // FLUXO NORMAL: Se for um GGUF local, encaminha para o llama-server
    let base = app.cfg().llama_url;
    let bytes = if parts.uri.path().ends_with("/chat/completions") { think_conflict_fix(bytes, &app.llama.cfg().extra_args) } else { bytes };
    let url = format!("{}{}", base.trim_end_matches('/'), parts.uri.path_and_query().map(|p| p.as_str()).unwrap_or("/"));
    
    let mut rb = app.http.request(parts.method.clone(), &url);
    for (k, v) in parts.headers.iter() {
        let n = k.as_str();
        if matches!(n, "host" | "x-studio" | "origin" | "referer" | "content-length" | "connection" | "accept-encoding") {
            continue;
        }
        rb = rb.header(k, v);
    }
    match rb.body(bytes).send().await {
        Ok(resp) => {
            let mut out = Response::builder().status(resp.status().as_u16());
            for (k, v) in resp.headers() {
                if matches!(k.as_str(), "transfer-encoding" | "connection" | "keep-alive" | "content-length") {
                    continue;
                }
                out = out.header(k, v);
            }
            out.body(Body::from_stream(crate::remote::safe_stream(resp, "llama-server".into()))).unwrap_or_else(|_| StatusCode::BAD_GATEWAY.into_response())
        }
        Err(e) => (
            StatusCode::BAD_GATEWAY,
            Json(json!({"error":{"message": LF!("llama-server indisponível em {base} ({}). Ele está rodando?", "llama-server unavailable at {base} ({}). Is it running?", e.without_url())}})),
        )
            .into_response(),
    }
}

/// O servidor pode ter sido aberto com um esforço de raciocínio padrão (`--reasoning-effort high`, ou
/// `reasoning_effort` em `--chat-template-kwargs`). Quando o studio desliga o pensamento num pedido
/// (`enable_thinking: false`: modo Rápido, conferências, títulos...), templates como o do Qwen4 recusam a
/// combinação ("Conflicting thinking settings"). Nesse caso o pedido leva `reasoning_effort: "off"` junto,
/// e o padrão do servidor só vale quando o pensamento está ligado.
fn think_conflict_fix(bytes: Bytes, server_args: &str) -> Bytes {
    if !(server_args.contains("--reasoning-effort") || server_args.contains("reasoning_effort")) {
        return bytes;
    }
    let Ok(mut v) = serde_json::from_slice::<Value>(&bytes) else { return bytes };
    let Some(kw) = v.get_mut("chat_template_kwargs").and_then(Value::as_object_mut) else { return bytes };
    if kw.get("enable_thinking") != Some(&Value::Bool(false)) || kw.contains_key("reasoning_effort") {
        return bytes;
    }
    kw.insert("reasoning_effort".into(), json!("off"));
    serde_json::to_vec(&v).map(Bytes::from).unwrap_or(bytes)
}

#[cfg(test)]
mod think_conflict_tests {
    use super::*;
    #[test]
    fn desligar_pensamento_leva_esforco_off() {
        let b = Bytes::from(r#"{"messages":[],"chat_template_kwargs":{"enable_thinking":false}}"#);
        let out: Value = serde_json::from_slice(&think_conflict_fix(b.clone(), "-ngl 99 --reasoning-effort high")).unwrap();
        assert_eq!(out["chat_template_kwargs"]["reasoning_effort"], json!("off"));
        // sem esforço padrão no servidor, nada muda (templates que não conhecem a opção ficam como estão)
        assert_eq!(think_conflict_fix(b, "-ngl 99"), Bytes::from(r#"{"messages":[],"chat_template_kwargs":{"enable_thinking":false}}"#));
        // pensamento ligado: vale o padrão do servidor
        let on = Bytes::from(r#"{"chat_template_kwargs":{"enable_thinking":true}}"#);
        assert_eq!(think_conflict_fix(on.clone(), "--reasoning-effort high"), on);
    }
}

async fn remote_chat(State(app): S, Query(qs): Q, b: Bytes) -> Response {
    crate::remote::chat(&app, q(&qs, "p"), b, q(&qs, "bg") == "1").await
}

// ---------------------------------------------------------------- vídeos (Remotion)
async fn videos_list(State(app): S) -> Res {
    ok(app.videos.list(&app).await)
}
async fn videos_create(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    app.videos.create(app.clone(), st(&v, "name")).map(ok).map_err(bad)?
}
async fn videos_job(State(app): S, Query(qs): Q) -> Res {
    ok(app.videos.job(q(&qs, "id")))
}
async fn videos_comps(State(app): S, Query(qs): Q) -> Res {
    match app.videos.compositions(&app, q(&qs, "id")).await {
        Ok(c) => ok(json!({ "compositions": c })),
        Err(e) => Err(bad(e)),
    }
}
async fn videos_render(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    app.videos.render(&app, st(&v, "id"), st(&v, "comp")).map(ok).map_err(bad)?
}
async fn videos_studio(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    if st(&v, "action") == "stop" {
        app.videos.studio_stop();
        return ok(json!({}));
    }
    match app.videos.studio_start(&app, st(&v, "id")).await {
        Ok(r) => ok(r),
        Err(e) => Err(bad(e)),
    }
}
async fn videos_delete(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    app.videos.delete(&app, st(&v, "id")).map(|_| ok(json!({}))).map_err(bad)?
}
async fn videos_media(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    app.videos.media(&app, st(&v, "id")).await.map(ok).map_err(bad)?
}
async fn videos_upload(State(app): S, Query(qs): Q, req: Request) -> Res {
    let (id, name) = (q(&qs, "id").to_string(), q(&qs, "name").to_string());
    app.videos.upload(&app, &id, &name, req.into_body()).await.map(ok).map_err(bad)?
}
async fn videos_frames(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let times: Vec<f64> = v["times"].as_array().map(|a| a.iter().filter_map(Value::as_f64).take(36).collect()).unwrap_or_default();
    let width = v["width"].as_u64().unwrap_or(480) as u32;
    let count = v["count"].as_u64().unwrap_or(12) as usize;
    let (from, to) = (v["from"].as_f64().unwrap_or(0.0), v["to"].as_f64().unwrap_or(0.0));
    app.videos.frames(&app, st(&v, "id"), st(&v, "file"), &times, count, from, to, width).await.map(ok).map_err(bad)?
}
async fn videos_thumbnail(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    app.videos.thumbnail(&app, st(&v, "id"), st(&v, "name"), &v).await.map(ok).map_err(bad)?
}
async fn videos_render_all(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    app.videos.render_all(&app, st(&v, "id"), &strs(&v, "comps")).map(ok).map_err(bad)?
}
async fn videos_captions_save(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let edits: Vec<(f64, f64, String)> = v["edits"].as_array().map(|a| a.iter().filter_map(|e| Some((e["from"].as_f64()?, e["to"].as_f64()?, e["text"].as_str()?.to_string()))).collect()).unwrap_or_default();
    app.videos.captions_save(&app, st(&v, "id"), st(&v, "file"), &edits).map(ok).map_err(bad)?
}
/// Fala um trecho com a voz da NVIDIA; devolve o WAV como data URL.
async fn voice_tts(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let wav = crate::voz::synthesize(&app, st(&v, "api"), st(&v, "text"), st(&v, "lang"), st(&v, "voice")).await.map_err(bad)?;
    ok(json!({ "audio": crate::voz::data_url(&wav) }))
}
async fn voice_voices(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::voz::voices(&app, st(&v, "api")).await.map(ok).map_err(bad)?
}
/// Transcreve uma fala pela NVIDIA (corpo: WAV); a escuta local usa /api/dictate.
async fn voice_stt(State(app): S, Query(q): Query<HashMap<String, String>>, b: Bytes) -> Res {
    let g = |k: &str| q.get(k).map(String::as_str).unwrap_or("");
    crate::voz::transcribe(&app, g("api"), &b, g("lang"), g("model")).await.map(ok).map_err(bad)?
}
async fn dictate(State(app): S, Query(q): Query<HashMap<String, String>>, b: Bytes) -> Res {
    let g = |k: &str| q.get(k).map(String::as_str).unwrap_or("");
    crate::dictate::transcribe(&app, &b, g("lang"), g("model")).await.map(ok).map_err(bad)?
}
async fn sandbox_status(State(app): S) -> Res {
    let mut v = crate::sandbox::status(&app).await;
    if let Some(list) = v["distros"].as_array().cloned() {
        v["distros"] = json!(list.iter().filter_map(|d| d.as_str()).map(|d| json!({ "name": d, "folder": crate::sandbox::folder_of(&app, d) })).collect::<Vec<_>>());
    }
    ok(v)
}
async fn sandbox_settings(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    {
        let mut c = app.config.write().unwrap();
        if let Some(x) = v["enabled"].as_bool() {
            c.sandbox.enabled = x;
        }
        if let Some(x) = v["noNet"].as_bool() {
            c.sandbox.no_net = x;
        }
        if let Some(x) = v["packages"].as_str() {
            c.sandbox.packages = x.trim().to_string();
        }
        if let Some(x) = v["distro"].as_str() {
            if crate::sandbox::DISTROS.iter().any(|d| d.0 == x) {
                c.sandbox.distro = x.to_string();
            }
        }
        if let (Some(f), Some(off)) = (v["folder"].as_str(), v["off"].as_bool()) {
            c.sandbox.set_off(f, off);
        }
    }
    app.save_config();
    ok(crate::sandbox::status(&app).await)
}
async fn sandbox_prepare(State(app): S) -> Res {
    crate::sandbox::prepare(app.clone());
    ok(json!({ "started": true }))
}
/// Pacotes do Linux de uma pasta: {name} lista, {name, q} procura, {name, add, del} instala ou remove.
async fn sandbox_packages(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let name = st(&v, "name");
    let r = if v.get("add").is_some() || v.get("del").is_some() {
        crate::sandbox::change(&app, name, &strs(&v, "add"), &strs(&v, "del")).await
    } else if let Some(q) = v["q"].as_str() {
        crate::sandbox::search(&app, name, q).await
    } else {
        crate::sandbox::packages(&app, name).await
    };
    r.map(ok).map_err(bad)?
}
async fn sandbox_remove(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::sandbox::remove(&app, st(&v, "name"), v["all"] == json!(true)).await.map(ok).map_err(bad)?
}
async fn backup_status(State(app): S) -> Res {
    ok(crate::backup::status(&app))
}
async fn backup_settings(State(app): S, b: Bytes) -> Res {
    ok(crate::backup::set(&app, &body(&b)))
}
async fn backup_now(State(app): S) -> Res {
    let a = app.clone();
    let r = tokio::task::spawn_blocking(move || crate::backup::run(&a)).await.map_err(|e| bad(e.to_string()))?;
    r.map(|mut v| {
        v["status"] = crate::backup::status(&app);
        ok(v)
    })
    .map_err(bad)?
}
async fn backup_restore(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::backup::restore(&app, st(&v, "file")).await.map(ok).map_err(bad)?
}
async fn dictate_status(State(app): S) -> Res {
    ok(crate::dictate::status(&app))
}
async fn dictate_setup(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::dictate::setup(&app, st(&v, "model")).await.map(ok).map_err(bad)?
}
async fn videos_peaks(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let (from, to) = (v["from"].as_f64().unwrap_or(0.0), v["to"].as_f64().unwrap_or(0.0));
    let min = v["min"].as_f64().unwrap_or(8.0);
    let top = v["top"].as_u64().unwrap_or(15) as usize;
    app.videos.peaks(&app, st(&v, "id"), st(&v, "file"), from, to, min, top).await.map(ok).map_err(bad)?
}
async fn videos_captions(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    app.videos.captions(app.clone(), st(&v, "id"), st(&v, "file"), st(&v, "model"), st(&v, "lang")).map(ok).map_err(bad)?
}
async fn videos_edit(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    app.videos.edit(&app, st(&v, "id"), st(&v, "name"), v["edl"].clone()).await.map(ok).map_err(bad)?
}
async fn videos_speech(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let f = |k: &str| v[k].as_f64().unwrap_or(0.0);
    app.videos.speech(&app, st(&v, "id"), st(&v, "file"), f("gap"), f("from"), f("to"), st(&v, "query")).map(ok).map_err(bad)?
}
async fn videos_smoke(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    app.videos.smoke(&app, st(&v, "id"), st(&v, "comp")).await.map(ok).map_err(bad)?
}
async fn videos_check(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    app.videos.check(&app, st(&v, "id")).await.map(ok).map_err(bad)?
}
async fn videos_wire(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    app.videos.wire(&app, st(&v, "id")).map(ok).map_err(bad)?
}
async fn videos_skills(State(app): S) -> Res {
    match app.videos.install_skills(&app).await {
        Ok(n) => ok(json!({ "installed": n })),
        Err(e) => Err(bad(e)),
    }
}
/// Arquivo do projeto de vídeo: os renderizados (out/) ou a mídia (in=public, até uma subpasta, ex.:
/// captions/x.srt). Com Range, lido do disco só o trecho pedido (o player pula sem baixar o vídeo inteiro).
async fn videos_file(State(app): S, Query(qs): Q, headers: axum::http::HeaderMap) -> Response {
    use tokio::io::{AsyncReadExt, AsyncSeekExt};
    let (id, f) = (q(&qs, "id"), q(&qs, "f"));
    let base = if q(&qs, "in") == "public" { "public" } else { "out" };
    let parts: Vec<&str> = f.split('/').collect();
    let bad_part = |x: &str| x.is_empty() || x.contains(['\\', ':']) || x.starts_with('.');
    if id.is_empty() || bad_part(id) || id.contains('/') || parts.len() > if base == "public" { 2 } else { 1 } || parts.iter().any(|p| bad_part(p)) {
        return StatusCode::BAD_REQUEST.into_response();
    }
    let path = crate::videos::root(&app).join(id).join(base).join(f);
    let Ok(mut file) = tokio::fs::File::open(&path).await else { return StatusCode::NOT_FOUND.into_response() };
    let total = file.metadata().await.map(|m| m.len()).unwrap_or(0);
    let ct = match f.rsplit('.').next().unwrap_or("").to_lowercase().as_str() {
        "webm" => "video/webm",
        "gif" => "image/gif",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "mov" => "video/quicktime",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "m4a" | "aac" => "audio/mp4",
        "ogg" | "opus" => "audio/ogg",
        "json" => "application/json",
        "srt" => "text/plain; charset=utf-8",
        _ => "video/mp4",
    };
    let range = headers.get("range").and_then(|h| h.to_str().ok()).and_then(|r| r.strip_prefix("bytes=")).and_then(|r| {
        let (a, b) = r.split_once('-')?;
        let a: u64 = a.parse().ok()?;
        // pedaço aberto ("bytes=N-"): no máximo 8 MB por resposta; o player pede o resto
        let b: u64 = if b.is_empty() { (a + 8 * 1024 * 1024 - 1).min(total.saturating_sub(1)) } else { b.parse::<u64>().ok()?.min(total.saturating_sub(1)) };
        (a <= b && b < total).then_some((a, b))
    });
    let download = q(&qs, "dl") == "1";
    let disp = format!("attachment; filename=\"{}\"", f.rsplit('/').next().unwrap_or(f));
    match range {
        Some((a, b)) => {
            let len = (b - a + 1) as usize;
            let mut buf = vec![0u8; len];
            if file.seek(std::io::SeekFrom::Start(a)).await.is_err() || file.read_exact(&mut buf).await.is_err() {
                return StatusCode::INTERNAL_SERVER_ERROR.into_response();
            }
            Response::builder()
                .status(StatusCode::PARTIAL_CONTENT)
                .header("Content-Type", ct)
                .header("Accept-Ranges", "bytes")
                .header("Content-Range", format!("bytes {a}-{b}/{total}"))
                .header("Content-Length", len)
                .body(Body::from(buf))
                .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
        }
        None => {
            let mut rb = Response::builder().header("Content-Type", ct).header("Accept-Ranges", "bytes").header("Content-Length", total);
            if download {
                rb = rb.header("Content-Disposition", disp);
            }
            rb.body(Body::from_stream(tokio_util_stream(file))).unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
        }
    }
}

/// O arquivo inteiro como stream, em blocos de 256 KB (sem carregar na memória).
fn tokio_util_stream(file: tokio::fs::File) -> impl futures_util::Stream<Item = std::io::Result<Bytes>> {
    use tokio::io::AsyncReadExt;
    futures_util::stream::unfold(Some(file), |st| async move {
        let mut file = st?;
        let mut buf = vec![0u8; 256 * 1024];
        match file.read(&mut buf).await {
            Ok(0) => None,
            Ok(n) => {
                buf.truncate(n);
                Some((Ok(Bytes::from(buf)), Some(file)))
            }
            Err(e) => Some((Err(e), None)),
        }
    })
}

async fn remote_warm(State(app): S, Query(qs): Q) -> Res {
    let id = q(&qs, "p").to_string();
    tokio::spawn(async move { crate::remote::warm(&app, &id).await });
    ok(json!({}))
}

async fn remote_models(State(app): S, Query(qs): Q) -> Res {
    match crate::remote::models(&app, q(&qs, "p")).await {
        Ok(m) => ok(json!({ "models": m })),
        Err(e) => Err(bad(e)),
    }
}

/// O que o studio já aprendeu sobre os níveis de raciocínio que o modelo desta API aceita.
/// Equipe de uma orquestração: tarefas compartilhadas e mensagens entre agentes (team.rs).
async fn team_api(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let dir = app.root.join("equipes");
    tokio::task::spawn_blocking(move || crate::team::op(&dir, &v)).await.map_err(|e| bad(e.to_string()))?.map(ok).map_err(bad)?
}

async fn remote_efforts(State(app): S, Query(qs): Q) -> Res {
    let id = q(&qs, "p");
    let efforts = app.cfg().api_providers.iter().find(|p| p.id == id).map(|p| crate::remote::effort_vocab(&app, p)).unwrap_or_default();
    ok(json!({ "efforts": efforts }))
}

async fn remote_ping(State(app): S, Query(qs): Q) -> Res {
    match crate::remote::ping(&app, q(&qs, "p")).await {
        Ok(()) => ok(json!({ "ok": true })),
        Err(e) => ok(json!({ "ok": false, "error": e })),
    }
}

// ---------------------------------------------------------------- estado e config

async fn ui_all(State(app): S, Query(qs): Q) -> Res {
    if let Some(t) = qs.get("since").and_then(|s| s.parse::<u64>().ok()) {
        return ok(crate::uistate::since(&app, t));
    }
    let mut v = crate::uistate::all(&app);
    v["now"] = json!(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0));
    ok(v)
}
async fn ui_put(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let t = v["t"].as_u64().unwrap_or(0);
    if v["del"] == json!(true) {
        return crate::uistate::remove(&app, st(&v, "key"), t).map(|saved| ok(json!({ "saved": saved }))).map_err(bad)?;
    }
    crate::uistate::put(&app, st(&v, "key"), t, &v["v"]).map(|saved| ok(json!({ "saved": saved }))).map_err(bad)?
}
async fn state(State(app): S) -> Res {
    let c = app.cfg();
    ok(json!({
        "workspace": c.workspace,
        "cloudFolders": crate::workspace_sync::cloud_paths(&app.root),
        "conversationWorkspaces": conversation_workspaces(&app),
        "recentWorkspaces": c.recent_workspaces,
        "llamaUrl": c.llama_url,
        "extraSkillsDirs": c.extra_skills_dirs,
        "skillsDir": app.skills_dir(),
        "mcpFile": app.mcp_file(),
        "platform": if app::IS_WIN { "win32" } else { std::env::consts::OS },
        "home": app::home_dir(),
        "sep": std::path::MAIN_SEPARATOR.to_string(),
        "native": app.native_window.load(std::sync::atomic::Ordering::SeqCst),
        "version": crate::update::exe_version(),
        "uiVersion": crate::update::ui_version(&app),
        "repo": crate::update::REPO,
        "windowGpu": c.window_gpu,
        "closeToTray": c.close_to_tray,
        "compactOutput": c.compact_output,
        "useRtk": c.use_rtk,
        "lang": c.lang,
        "cloud": crate::app::cloud(),
        "apis": crate::remote::public(&app),
        "webSearch": { "provider": c.web_search.provider, "url": c.web_search.url, "hasKey": !c.web_search.key.is_empty() },
    }))
}

// ---------------------------------------------------------------- nuvem (studio-hub)

async fn cloud_status(State(app): S) -> Res {
    ok(crate::cloud::status(&app))
}

async fn cloud_link(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::cloud::link(&app, st(&v, "url"), st(&v, "email"), st(&v, "password"), st(&v, "code"), st(&v, "device")).await.map_err(bad)?;
    ok(crate::cloud::status(&app))
}

async fn cloud_enable(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::cloud::set_enabled(&app, v["on"].as_bool().unwrap_or(true));
    ok(crate::cloud::status(&app))
}

async fn cloud_unlink(State(app): S) -> Res {
    crate::cloud::unlink(&app);
    ok(crate::cloud::status(&app))
}

// ---------------------------------------------------------------- tarefas em segundo plano

async fn jobs_list() -> Res {
    ok(crate::jobs::list())
}
async fn jobs_start(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(crate::jobs::start(&app, st(&v, "conv"), st(&v, "title"), st(&v, "origin")).map_err(bad)?)
}
async fn jobs_next(Query(qs): Q) -> Res {
    ok(crate::jobs::next(q(&qs, "wait").parse().unwrap_or(25)).await)
}
async fn jobs_answers() -> Res {
    ok(crate::jobs::answers())
}
async fn jobs_answer(b: Bytes) -> Res {
    crate::jobs::answer(body(&b));
    ok(json!({ "ok": true }))
}
async fn jobs_ask(State(app): S, b: Bytes) -> Res {
    crate::jobs::ask(app.clone(), &body(&b)).await;
    ok(json!({ "ok": true }))
}
async fn jobs_progress(b: Bytes) -> Res {
    crate::jobs::progress(&body(&b));
    ok(json!({ "ok": true }))
}
async fn jobs_done(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::jobs::done(app.clone(), &v).await;
    ok(json!({ "ok": true }))
}

async fn cloud_push_apis(State(app): S) -> Res {
    ok(crate::cloud::push_apis(&app).await.map_err(bad)?)
}

async fn cloud_review(State(app): S, b: Bytes) -> Res {
    let v=body(&b);
    let _guard=crate::cloud::SYNC.lock().await;
    if v["kind"]=="chat" {
        ok(crate::chat_sync::review(&app,&v).await.map_err(bad)?)
    } else {
        ok(crate::workspace_sync::review::inspect(&app,v).await.map_err(bad)?)
    }
}

async fn cloud_transfer(State(app): S, b: Bytes) -> Res {
    ok(crate::transfer::check(app,body(&b)).await.map_err(bad)?)
}

async fn cloud_workspace(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let path = if v["on"] == true { Some(Path::new(st(&v, "path"))) } else { None };
    crate::workspace_sync::configure(&app, st(&v, "id"), path).await.map_err(bad)?;
    ok(crate::cloud::status(&app))
}

async fn cloud_exchange(State(app): S, b: Bytes) -> Res {
    ok(crate::workspace_sync::exchange(&app, body(&b)).await.map_err(bad)?)
}

async fn cloud_sync(State(app): S) -> Res {
    let c = app.cfg().cloud;
    if c.token.is_empty() {
        return Err(bad(L!("Este PC não está vinculado.", "This PC isn't linked.")));
    }
    let (pulled, pushed) = crate::cloud::sync(&app, &c.url, &c.token, false).await.map_err(bad)?;
    ok(json!({ "pulled": pulled, "pushed": pushed, "pendingChats":crate::cloud::status(&app)["pendingChats"], "workspaceReport": crate::workspace_sync::status() }))
}

async fn set_config(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    {
        let mut c = app.config.write().unwrap();
        if let Some(u) = v.get("llamaUrl").and_then(Value::as_str).filter(|s| !s.trim().is_empty()) {
            c.llama_url = u.trim().trim_end_matches('/').to_string();
        }
        if v.get("extraSkillsDirs").is_some() {
            c.extra_skills_dirs = strs(&v, "extraSkillsDirs");
        }
        if let Some(g) = v.get("windowGpu").and_then(Value::as_bool) {
            c.window_gpu = g;
        }
        if let Some(g) = v.get("closeToTray").and_then(Value::as_bool) {
            c.close_to_tray = g;
        }
        if let Some(g) = v.get("compactOutput").and_then(Value::as_bool) {
            c.compact_output = g;
        }
        if let Some(g) = v.get("useRtk").and_then(Value::as_bool) {
            c.use_rtk = g;
        }
        // {"webSearch": {"provider", "url", "key"?}}: a chave só troca quando vem
        if let Some(w) = v.get("webSearch").filter(|w| w.is_object()) {
            if let Some(p) = w.get("provider").and_then(Value::as_str) {
                c.web_search.provider = if matches!(p, "brave" | "searxng") { p.to_string() } else { String::new() };
            }
            if let Some(u) = w.get("url").and_then(Value::as_str) {
                c.web_search.url = u.trim().trim_end_matches('/').to_string();
            }
            if let Some(k) = w.get("key").and_then(Value::as_str) {
                c.web_search.key = k.trim().to_string();
            }
        }
        // {"apiProvider": {"id", "name"?, "base"?, "model"?, "key"?}}: cria ou atualiza (chave só troca quando vem)
        if let Some(p) = v.get("apiProvider").filter(|p| p.is_object()) {
            let id = p["id"].as_str().unwrap_or("").trim().to_string();
            if !id.is_empty() {
                let i = match c.api_providers.iter().position(|x| x.id == id) {
                    Some(i) => i,
                    None => {
                        c.api_providers.push(crate::app::ApiProvider { id: id.clone(), ..Default::default() });
                        c.api_providers.len() - 1
                    }
                };
                let e = &mut c.api_providers[i];
                for (k, f) in [("name", &mut e.name), ("base", &mut e.base), ("model", &mut e.model), ("fallbackModel", &mut e.fallback_model), ("key", &mut e.key)] {
                    if let Some(x) = p.get(k).and_then(Value::as_str) {
                        *f = x.trim().to_string();
                    }
                }
                if let Some(x) = p.get("rotate").and_then(Value::as_bool) {
                    e.rotate = x;
                }
                // rotação: chaves novas entram no fim (sem repetir); removeKey tira pela posição. A interface nunca
                // recebe as chaves, só o fim de cada uma.
                if let Some(arr) = p.get("addKeys").and_then(Value::as_array) {
                    if e.keys.is_empty() && !e.key.trim().is_empty() {
                        e.keys.push(e.key.trim().to_string());
                    }
                    for k in arr.iter().filter_map(Value::as_str).flat_map(|t| t.split(['\n', ',', ';', ' '])).map(str::trim).filter(|k| k.len() >= 8) {
                        if !e.keys.iter().any(|x| x == k) {
                            e.keys.push(k.to_string());
                        }
                    }
                    e.key = e.keys.first().cloned().unwrap_or_default();
                }
                if let Some(i) = p.get("removeKey").and_then(Value::as_u64) {
                    let mut all = crate::remote::pool(e);
                    if (i as usize) < all.len() {
                        all.remove(i as usize);
                    }
                    e.keys = all;
                    e.key = e.keys.first().cloned().unwrap_or_default();
                }
                if let Some(x) = p.get("vision").and_then(Value::as_bool) {
                    e.vision = x;
                }
                if let Some(x) = p.get("preserveThinking").and_then(Value::as_bool) {
                    e.preserve_thinking = x;
                }
                if let Some(x) = p.get("context") {
                    e.context = x.as_u64().map(|n| n.min(4_000_000) as u32).unwrap_or(0);
                }
                if let Some(x) = p.get("rpm") {
                    e.rpm = x.as_u64().map(|n| n.min(100_000) as u32).unwrap_or(0);
                }
                if let Some(x) = p.get("rpd") {
                    e.rpd = x.as_u64().map(|n| n.min(10_000_000) as u32).unwrap_or(0);
                }
                if let Some(r) = p.get("retries") {
                    e.retries = r.as_u64().map(|n| (n as u32).min(10));
                }
                if let Some(x) = p.get("params").and_then(Value::as_object) {
                    e.params = x.iter().filter(|(_, v)| !v.is_null()).map(|(k, v)| (k.clone(), v.clone())).collect();
                }
                if let Some(x) = p.get("thinkParams") {
                    if let Ok(v) = serde_json::from_value(x.clone()) {
                        e.think_params = v;
                    }
                }
            }
        }
        // uma API que passou a apontar para a NVIDIA vira rotação de chaves na hora
        crate::app::nim_rotation(&mut c);
        if let Some(id) = v.get("apiProviderDelete").and_then(Value::as_str) {
            c.api_providers.retain(|x| x.id != id);
        }
        if let Some(l) = v.get("lang").and_then(Value::as_str).filter(|l| !l.is_empty()) {
            c.lang = crate::i18n::normalize(l).into();
            crate::i18n::set(&c.lang);
        }
    }
    app.save_config();
    ok(json!({"ok": true}))
}

async fn app_info(State(app): S) -> Res {
    ok(json!({"native": app.native_window.load(std::sync::atomic::Ordering::SeqCst), "version": crate::update::exe_version(), "uiVersion": crate::update::ui_version(&app)}))
}

// ---------------------------------------------------------------- atualizações

async fn update_check(State(app): S, Query(qs): Q) -> Res {
    ok(crate::update::check(&app, q(&qs, "force") == "1").await)
}

async fn update_ui(State(app): S) -> Res {
    let v = crate::update::apply_ui(&app).await.map_err(bad)?;
    ok(json!({"version": v}))
}

async fn update_reset_ui(State(app): S) -> Res {
    crate::update::reset_ui(&app);
    ok(json!({"ok": true}))
}

async fn update_exe(State(app): S) -> Res {
    crate::update::apply_exe(&app).await.map_err(bad)?;
    // dá tempo da resposta chegar à interface; depois sai e a versão nova assume
    let a = app.clone();
    tokio::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(600)).await;
        if a.native_window.load(std::sync::atomic::Ordering::SeqCst) {
            a.ui(UiMsg::Quit);
        } else {
            let _ = tokio::task::spawn_blocking(move || {
                a.shutdown();
                std::process::exit(0);
            });
        }
    });
    ok(json!({"ok": true}))
}

async fn app_show(State(app): S, Query(qs): Q) -> Res {
    if q(&qs, "start") == "1" && app.llama.state() == "stopped" {
        let _ = app.llama.start(&app);
    }
    app.ui(UiMsg::Show);
    ok(json!({"ok": true}))
}

async fn app_quit(State(app): S) -> Res {
    app.ui(UiMsg::Quit);
    ok(json!({"ok": true}))
}

// ---------------------------------------------------------------- pasta de trabalho

async fn set_workspace(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let p = resolve(&app::home_dir(), st(&v, "path"));
    if !p.is_dir() {
        return Err(bad(LF!("Pasta não encontrada: {}", "Folder not found: {}", p.display())));
    }
    let s = p.to_string_lossy().into_owned();
    {
        let mut c = app.config.write().unwrap();
        if v["forConversation"].as_bool() != Some(true) || app::cloud() {
            c.workspace = s.clone();
        }
        c.recent_workspaces.retain(|x| !x.eq_ignore_ascii_case(&s));
        c.recent_workspaces.insert(0, s.clone());
        c.recent_workspaces.truncate(8);
    }
    app.save_config();
    ok(json!({"workspace": s}))
}

fn list_dir(dir: &Path, dirs_only: bool) -> std::io::Result<Vec<Value>> {
    let mut items = vec![];
    for e in std::fs::read_dir(dir)?.flatten() {
        let full = e.path();
        let is_dir = full.is_dir();
        if dirs_only && !is_dir {
            continue;
        }
        let (size, mtime) = if is_dir {
            (0, 0.0)
        } else {
            e.metadata()
                .map(|m| (m.len(), m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as f64).unwrap_or(0.0)))
                .unwrap_or((0, 0.0))
        };
        items.push(json!({"name": e.file_name().to_string_lossy(), "path": full, "dir": is_dir, "size": size, "mtime": mtime}));
    }
    items.sort_by(|a, b| {
        let (da, db) = (a["dir"].as_bool().unwrap(), b["dir"].as_bool().unwrap());
        db.cmp(&da).then_with(|| natural_cmp(a["name"].as_str().unwrap(), b["name"].as_str().unwrap()))
    });
    Ok(items)
}

fn natural_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    let (a, b) = (a.to_lowercase(), b.to_lowercase());
    let (mut ai, mut bi) = (a.chars().peekable(), b.chars().peekable());
    loop {
        match (ai.peek().copied(), bi.peek().copied()) {
            (None, None) => return std::cmp::Ordering::Equal,
            (None, _) => return std::cmp::Ordering::Less,
            (_, None) => return std::cmp::Ordering::Greater,
            (Some(x), Some(y)) if x.is_ascii_digit() && y.is_ascii_digit() => {
                let mut na = String::new();
                while let Some(c) = ai.peek().copied().filter(char::is_ascii_digit) {
                    na.push(c);
                    ai.next();
                }
                let mut nb = String::new();
                while let Some(c) = bi.peek().copied().filter(char::is_ascii_digit) {
                    nb.push(c);
                    bi.next();
                }
                let o = na.len().cmp(&nb.len()).then(na.cmp(&nb));
                if o != std::cmp::Ordering::Equal {
                    return o;
                }
            }
            (Some(x), Some(y)) => {
                if x != y {
                    return x.cmp(&y);
                }
                ai.next();
                bi.next();
            }
        }
    }
}

async fn ws_list(State(app): S, Query(qs): Q) -> Res {
    let ws = ws_of(&app, q(&qs, "ws"))?;
    let dir = resolve(&ws, q(&qs, "path"));
    if !is_inside(&ws, &dir) {
        return Err(ApiErr(StatusCode::FORBIDDEN, L!("Fora da pasta de trabalho", "Outside the workspace").into()));
    }
    let items = tokio::task::spawn_blocking(move || list_dir(&dir, false)).await.unwrap().map_err(|e| bad(e.to_string()))?;
    let more = items.len().saturating_sub(2000);
    let items: Vec<Value> = items
        .into_iter()
        .take(2000)
        .map(|mut i| {
            let r = rel_to(&ws, Path::new(i["path"].as_str().unwrap_or("")));
            i["rel"] = json!(r);
            i
        })
        .collect();
    ok(json!({"items": items, "more": more}))
}

async fn ws_read(State(app): S, Query(qs): Q) -> Res {
    let ws = ws_of(&app, q(&qs, "ws"))?;
    let file = resolve(&ws, q(&qs, "path"));
    if !is_inside(&ws, &file) {
        return Err(ApiErr(StatusCode::FORBIDDEN, L!("Fora da pasta de trabalho", "Outside the workspace").into()));
    }
    let md = std::fs::metadata(&file).map_err(|e| bad(e.to_string()))?;
    // b64=1: o arquivo como data URL (imagens, fontes...), para a prévia de uma página HTML levar o que ela usa
    if q(&qs, "b64") == "1" {
        if md.len() > 8 * 1024 * 1024 {
            return ok(json!({"path": file, "tooBig": true, "size": md.len()}));
        }
        use base64::Engine;
        let buf = std::fs::read(&file).map_err(|e| bad(e.to_string()))?;
        let mime = mime_guess::from_path(&file).first_or_octet_stream();
        return ok(json!({"path": file, "dataUrl": format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(&buf)), "size": md.len()}));
    }
    if md.len() > 2 * 1024 * 1024 {
        return ok(json!({"path": file, "tooBig": true, "size": md.len()}));
    }
    let buf = std::fs::read(&file).map_err(|e| bad(e.to_string()))?;
    if looks_binary(&buf) {
        return ok(json!({"path": file, "binary": true, "size": md.len()}));
    }
    ok(json!({"path": file, "text": String::from_utf8_lossy(&buf), "size": md.len()}))
}

async fn ws_git(State(app): S, Query(qs): Q) -> Res {
    let ws = ws_of(&app, q(&qs, "ws"))?;
    ok(crate::git_workspace::status(&ws).await.map_err(bad)?)
}

async fn ws_git_diff(State(app): S, Query(qs): Q) -> Res {
    let ws = ws_of(&app, q(&qs, "ws"))?;
    ok(crate::git_workspace::diff(&ws, q(&qs, "path"), q(&qs, "staged") == "1").await.map_err(bad)?)
}

async fn ws_git_action(State(app): S, b: Bytes) -> Res {
    let request = body(&b);
    let ws = ws_of(&app, st(&request, "ws"))?;
    ok(crate::git_workspace::action(&ws, &request).await.map_err(bad)?)
}

const ATTACHMENT_LIMIT: u64 = 200 * 1024 * 1024;

fn save_attachment(ws: &Path, name: &Path, reader: impl std::io::Read) -> Result<PathBuf, ApiErr> {
    let name = file_name(name);
    let name = if name.is_empty() { "arquivo".into() } else { name };
    let dir = ws.join("anexos");
    std::fs::create_dir_all(&dir).map_err(|e| bad(e.to_string()))?;
    let p = Path::new(&name);
    let (stem, ext) = (p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default(), p.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default());
    let mut reader = reader.take(ATTACHMENT_LIMIT + 1);
    for i in 1.. {
        let target = dir.join(if i == 1 { name.clone() } else { format!("{stem} ({i}){ext}") });
        let mut file = match std::fs::File::create_new(&target) {
            Ok(file) => file,
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(bad(e.to_string())),
        };
        let result = std::io::copy(&mut reader, &mut file);
        drop(file);
        match result {
            Ok(size) if size <= ATTACHMENT_LIMIT => return Ok(target),
            other => {
                let _ = std::fs::remove_file(&target);
                return Err(other.err().map(|e| bad(e.to_string())).unwrap_or_else(attachment_too_big));
            }
        }
    }
    unreachable!()
}

fn attachment_too_big() -> ApiErr {
    ApiErr(StatusCode::PAYLOAD_TOO_LARGE, L!("O arquivo passa de 200 MB.", "The file exceeds 200 MB.").into())
}

async fn ws_upload(State(app): S, Query(qs): Q, b: Bytes) -> Res {
    let ws = ws_of(&app, q(&qs, "ws"))?;
    let name = PathBuf::from(q(&qs, "name"));
    let target = tokio::task::spawn_blocking(move || save_attachment(&ws, &name, &b[..])).await.map_err(|e| bad(e.to_string()))??;
    ok(json!({"path": target}))
}

async fn ws_import_file(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let ws = ws_of(&app, st(&v, "ws"))?;
    let source = PathBuf::from(st(&v, "path"));
    let target = tokio::task::spawn_blocking(move || {
        if !source.is_absolute() { return Err(bad(L!("Escolha um arquivo local.", "Choose a local file."))); }
        let meta = std::fs::metadata(&source).map_err(|e| bad(e.to_string()))?;
        if !meta.is_file() { return Err(bad(L!("Escolha um arquivo, em vez de uma pasta.", "Choose a file instead of a folder."))); }
        if meta.len() > ATTACHMENT_LIMIT { return Err(attachment_too_big()); }
        let file = std::fs::File::open(&source).map_err(|e| bad(e.to_string()))?;
        save_attachment(&ws, &source, file)
    }).await.map_err(|e| bad(e.to_string()))??;
    ok(json!({"path": target}))
}

/// Salva a conversa em Markdown na pasta "conversas" do espaço de trabalho.
async fn export_conv(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let mut name: String = st(&v, "name").chars().map(|c| if "\\/:*?\"<>|".contains(c) || c.is_control() { '_' } else { c }).collect();
    name = name.trim().trim_end_matches('.').chars().take(80).collect();
    if name.is_empty() {
        name = "conversa".into();
    }
    let dir = ws_of(&app, st(&v, "ws"))?.join("conversas");
    std::fs::create_dir_all(&dir).map_err(|e| bad(e.to_string()))?;
    let ext = if st(&v, "ext") == "html" { "html" } else { "md" };
    let mut target = dir.join(format!("{name}.{ext}"));
    let mut i = 2;
    while target.exists() {
        target = dir.join(format!("{name} ({i}).{ext}"));
        i += 1;
    }
    std::fs::write(&target, st(&v, "text")).map_err(|e| bad(e.to_string()))?;
    ok(json!({"path": target}))
}

async fn reveal(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let p = resolve(&ws_of(&app, st(&v, "ws"))?, st(&v, "path"));
    if !p.exists() {
        return Err(ApiErr(StatusCode::NOT_FOUND, LF!("Não encontrado: {}", "Not found: {}", p.display())));
    }
    app::reveal(&p, !p.is_dir());
    ok(json!({"ok": true}))
}

async fn browse(Query(qs): Q) -> Res {
    let p = q(&qs, "path");
    let files = q(&qs, "files") == "1";
    if p.is_empty() {
        let drives: Vec<Value> = if app::IS_WIN {
            (b'A'..=b'Z').map(|c| format!("{}:\\", c as char)).filter(|d| Path::new(d).exists()).map(|d| json!({"name": d, "path": d, "dir": true})).collect()
        } else {
            vec![json!({"name":"/","path":"/","dir":true})]
        };
        return ok(json!({"path":"","parent":null,"items":drives,"home":app::home_dir()}));
    }
    let dir = app::normalize(&PathBuf::from(p));
    let d2 = dir.clone();
    let items = tokio::task::spawn_blocking(move || list_dir(&d2, !files)).await.unwrap().map_err(|e| bad(e.to_string()))?;
    let items: Vec<Value> = items.into_iter().filter(|i| !i["name"].as_str().unwrap_or("").starts_with('$')).collect();
    let parent = dir.parent().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default();
    ok(json!({"path": dir, "parent": parent, "items": items, "home": app::home_dir()}))
}

async fn locate_h(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    if st(&v, "name").is_empty() {
        return Err(bad(L!("Falta o nome do arquivo.", "The file name is missing.")));
    }
    ok(locate::locate(&app, st(&v, "name"), v.get("size").and_then(Value::as_u64), v.get("lastModified").and_then(Value::as_f64), v.get("isDir").and_then(Value::as_bool).unwrap_or(false)).await)
}

async fn remember(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    if !st(&v, "path").is_empty() {
        locate::remember_dir(&app, Path::new(st(&v, "path")));
    }
    ok(json!({"ok": true}))
}

async fn stat(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let p = resolve(&ws_of(&app, st(&v, "ws"))?, st(&v, "path"));
    match std::fs::metadata(&p) {
        Ok(m) => ok(json!({"exists": true, "path": p, "dir": m.is_dir(), "size": m.len()})),
        Err(_) => ok(json!({"exists": false, "path": p})),
    }
}

// ---------------------------------------------------------------- plugins (formato do Claude Code)

/// Depois de mudar plugins: os conectores deles entram ou saem.
async fn plugins_changed(app: &Arc<App>) -> Res {
    app.mcp.sync(&app.http, &app.mcp_file()).await;
    ok(crate::plugins::summary(&app.root))
}
async fn art_list(State(app): S) -> Res {
    ok(crate::artefatos::list(&app))
}
async fn art_get(State(app): S, Query(qs): Q) -> Res {
    ok(crate::artefatos::get(&app, &q(&qs, "id"), q(&qs, "v").parse().ok()).map_err(bad)?)
}
async fn art_delete(State(app): S, b: Bytes) -> Res {
    ok(crate::artefatos::delete(&app, st(&body(&b), "id")).map_err(bad)?)
}
async fn art_rename(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(crate::artefatos::rename(&app, st(&v, "id"), st(&v, "title")).map_err(bad)?)
}
async fn shell_kill(b: Bytes) -> Res {
    ok(crate::shell::job_kill(st(&body(&b), "id")).map_err(bad)?)
}
async fn shell_output(Query(qs): Q) -> Res {
    ok(crate::shell::job_output(q(&qs, "id"), q(&qs, "tail").parse().unwrap_or(300)).map_err(bad)?)
}
async fn kb_media() -> Res {
    ok(crate::kb::media_status())
}
async fn fork_create(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(tokio::task::spawn_blocking(move || crate::ramos::create(&app, &v)).await.map_err(|e| bad(e.to_string()))?.map_err(bad)?)
}
async fn fork_diff(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(tokio::task::spawn_blocking(move || crate::ramos::diff(&app, &v)).await.map_err(|e| bad(e.to_string()))?.map_err(bad)?)
}
async fn fork_apply(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(tokio::task::spawn_blocking(move || crate::ramos::apply(&app, &v)).await.map_err(|e| bad(e.to_string()))?.map_err(bad)?)
}
async fn fork_remove(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(tokio::task::spawn_blocking(move || crate::ramos::remove(&app, &v)).await.map_err(|e| bad(e.to_string()))?.map_err(bad)?)
}

// ---------------------------------------------------------------- Publicar pasta no GitHub

async fn publicar_analisar(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(tokio::task::spawn_blocking(move || crate::publicar::analisar(&app, &v)).await.map_err(|e| bad(e.to_string()))?.map_err(bad)?)
}

async fn publicar_preparar(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(tokio::task::spawn_blocking(move || crate::publicar::preparar(&app, &v)).await.map_err(|e| bad(e.to_string()))?.map_err(bad)?)
}

async fn publicar_criar_repo(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::publicar::criar_repo(&app, &v).await.map(ok).map_err(bad)?
}

async fn publicar_enviar(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(tokio::task::spawn_blocking(move || crate::publicar::enviar(&app, &v)).await.map_err(|e| bad(e.to_string()))?.map_err(bad)?)
}

async fn github_info(State(app): S) -> Res {
    ok(crate::publicar::info(&app))
}

async fn github_token(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(crate::publicar::salvar_token(&app, &v).map_err(bad)?)
}

async fn gitlab_info(State(app): S) -> Res {
    ok(crate::publicar::info_gitlab(&app))
}

async fn gitlab_token(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(crate::publicar::salvar_token_gitlab(&app, &v).map_err(bad)?)
}
async fn sched_probe(b: Bytes) -> Res {
    let result = crate::agenda::probe::check(&body(&b)).await.map_err(bad)?;
    ok(json!({"status": match result.as_str() {
        "browser" => "browser", "offline" => "offline", _ => "ok",
    }}))
}
async fn sched_state(State(app): S) -> Res {
    ok(crate::agenda::state(&app))
}
async fn wakes_list(State(app): S) -> Res {
    ok(json!({ "wakes": crate::agenda::wakes(&app) }))
}
async fn wake_add(State(app): S, b: Bytes) -> Res {
    ok(crate::agenda::wake_add(&app, &body(&b)).map_err(bad)?)
}
async fn wake_cancel(State(app): S, b: Bytes) -> Res {
    ok(json!({ "removed": crate::agenda::wake_cancel(&app, &body(&b)) }))
}
async fn sched_run(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let result = tokio::task::spawn_blocking(move || crate::agenda::run_now(&app, st(&v, "id"), st(&v, "extra"), st(&v, "event")))
        .await.map_err(|e| bad(e.to_string()))?;
    ok(result.map_err(bad)?)
}
async fn os_notify(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    // na nuvem não há Windows: vai como notificação no celular (pela central)
    if crate::app::cloud() {
        crate::cloud::notify(&app, st(&v, "title"), st(&v, "body"), "/").await;
        return ok(json!({ "shown": true, "push": true }));
    }
    ok(crate::osnotify::show(st(&v, "title"), st(&v, "body"), v["quiet"].as_bool() == Some(true)).await)
}
async fn image_test(State(app): S, b: Bytes) -> Res {
    ok(crate::imgtools::test(&app, &body(&b)).await.map_err(bad)?)
}
async fn tg_status(State(app): S) -> Res {
    ok(crate::tg::status(&app))
}
async fn tg_token(State(app): S, b: Bytes) -> Res {
    ok(crate::tg::set_token(&app, &body(&b)).await.map_err(bad)?)
}
async fn tg_remove(State(app): S) -> Res {
    ok(crate::tg::remove(&app))
}
async fn tg_send(State(app): S, b: Bytes) -> Res {
    ok(crate::tg::send(&app, &body(&b)).await.map_err(bad)?)
}
async fn tg_ask(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::tg::ask_rule(&app, v["key"].as_str().unwrap_or(""), v["text"].as_str().unwrap_or("")).await;
    ok(json!({ "ok": true }))
}
async fn tg_test(State(app): S) -> Res {
    ok(crate::tg::test(&app).await.map_err(bad)?)
}
async fn email_accounts(State(app): S) -> Res {
    ok(crate::email::list_public(&app))
}
async fn email_add(State(app): S, b: Bytes) -> Res {
    ok(crate::email::add(&app, &body(&b)).await.map_err(bad)?)
}
async fn email_remove(State(app): S, b: Bytes) -> Res {
    ok(crate::email::remove(&app, st(&body(&b), "id")).map_err(bad)?)
}
async fn email_test(State(app): S, b: Bytes) -> Res {
    ok(crate::email::test(&app, st(&body(&b), "id")).await.map_err(bad)?)
}
async fn email_ms_start(State(app): S, b: Bytes) -> Res {
    ok(crate::email::outlook_start(&app, &body(&b)).await.map_err(bad)?)
}
async fn email_ms_poll(State(app): S, b: Bytes) -> Res {
    ok(crate::email::outlook_poll(&app, &body(&b)).await.map_err(bad)?)
}
async fn kb_status(State(app): S, b: Bytes) -> Res {
    ok(crate::kb::status(app, body(&b)).await.map_err(bad)?)
}
async fn kb_search(State(app): S, b: Bytes) -> Res {
    ok(crate::kb::search(app, body(&b)).await.map_err(bad)?)
}
async fn kb_clear(State(app): S, b: Bytes) -> Res {
    ok(crate::kb::clear(app, body(&b)).await.map_err(bad)?)
}
async fn plugins_list(State(app): S) -> Res {
    ok(crate::plugins::summary(&app.root))
}
async fn plugins_add(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let r = crate::plugins::add(&app, st(&v, "source")).await.map_err(bad)?;
    let mut out = plugins_changed(&app).await?.0;
    out["result"] = r;
    ok(out)
}
async fn plugins_market_remove(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::plugins::remove_market(&app, st(&v, "name")).map_err(bad)?;
    ok(crate::plugins::summary(&app.root))
}
async fn plugins_catalog(State(app): S, Query(qs): Q) -> Res {
    ok(crate::plugins::catalog(&app, q(&qs, "market")).map_err(bad)?)
}
async fn plugins_install(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let r = crate::plugins::install(&app, st(&v, "market"), st(&v, "name")).await.map_err(bad)?;
    let mut out = plugins_changed(&app).await?.0;
    out["result"] = r;
    ok(out)
}
async fn plugins_update(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let r = crate::plugins::update(&app, st(&v, "id")).await.map_err(bad)?;
    let mut out = plugins_changed(&app).await?.0;
    out["result"] = r;
    ok(out)
}
async fn plugins_enable(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::plugins::set_enabled(&app, st(&v, "id"), v["on"].as_bool().unwrap_or(true)).map_err(bad)?;
    plugins_changed(&app).await
}
async fn plugins_uninstall(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::plugins::uninstall(&app, st(&v, "id"), v["keepData"].as_bool().unwrap_or(false)).map_err(bad)?;
    plugins_changed(&app).await
}
async fn plugins_hook(State(app): S, b: Bytes) -> Res {
    ok(crate::plugins::hook(&app, &body(&b)).await)
}
async fn plugins_pending(Query(qs): Q) -> Res {
    ok(json!({"notes": crate::plugins::take_pending(q(&qs, "session"))}))
}
async fn plugins_command(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let text = crate::plugins::render_command(&app, st(&v, "id"), st(&v, "args"), st(&v, "ws"), st(&v, "session")).await.map_err(bad)?;
    ok(json!({"text": text}))
}

// ---------------------------------------------------------------- habilidades

async fn skills_list(State(app): S) -> Res {
    ok(json!({"skills": skills::list(&app), "dir": app.skills_dir()}))
}

async fn skills_get(State(app): S, Query(qs): Q) -> Res {
    let s = skills::get(&app, q(&qs, "id")).ok_or_else(|| ApiErr(StatusCode::NOT_FOUND, L!("Skill não encontrada", "Skill not found").into()))?;
    let text = std::fs::read_to_string(s.dir.join("SKILL.md")).unwrap_or_default();
    let (meta, b) = skills::parse_frontmatter(&text);
    let mut v = serde_json::to_value(&s).unwrap();
    v["body"] = json!(b);
    v["meta"] = json!(meta);
    v["toolsText"] = json!(std::fs::read_to_string(s.dir.join("tools.json")).unwrap_or_default());
    // os scripts das ferramentas, para o editor mostrar junto
    let mut scripts = serde_json::Map::new();
    for t in &s.tools {
        let Some(sc) = t.script.as_deref() else { continue };
        let f = s.dir.join(sc);
        if crate::app::is_inside(&s.dir, &f) && std::fs::metadata(&f).is_ok_and(|m| m.len() < 512 * 1024) {
            scripts.insert(sc.to_string(), json!(std::fs::read_to_string(&f).unwrap_or_default()));
        }
    }
    v["scripts"] = Value::Object(scripts);
    ok(v)
}

/// O fim da chave (4 caracteres) para mostrar na tela.
fn p_tail(k: &str) -> String {
    k.chars().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect()
}

/// Medidor de limite da API (`id`); sem `id`, a primeira API do NIM (compatibilidade).
async fn nim_status_handler(State(app): S, Query(q): Query<HashMap<String, String>>) -> Res {
    let cfg = app.cfg();
    let p = match q.get("id") {
        Some(id) => cfg.api_providers.iter().find(|p| &p.id == id),
        None => cfg.api_providers.iter().find(|p| crate::remote::is_nim(p)),
    };
    ok(match p {
        // com rotação, o medidor soma as chaves (cada uma tem a sua fila: 3 chaves de 40 = 120 por minuto) e lista
        // cada uma; o resto (recusa da API, o que as respostas informam) vem da chave da vez
        Some(p) => {
            let cur = crate::remote::current(p);
            let mut v = app.limits.status(&app, &cur);
            let keys = crate::remote::pool(p);
            if keys.len() > 1 {
                let i = keys.iter().position(|k| *k == cur.key).unwrap_or(0);
                v["rot"] = json!({ "cur": i + 1, "n": keys.len() });
                if v.get("limited").and_then(Value::as_bool) != Some(true) {
                    v["limited"] = json!(true);
                }
                let each: Vec<(usize, Value, u64)> = crate::remote::rot_keys(p).into_iter()
                    .map(|(j, k, wait)| (j, app.limits.status(&app, &crate::app::ApiProvider { key: k, ..p.clone() }), wait)).collect();
                let sum = |f: &str| each.iter().map(|(_, s, _)| s[f].as_u64().unwrap_or(0)).sum::<u64>();
                if each.iter().any(|(_, s, _)| s["max"].as_u64().unwrap_or(0) > 0) {
                    for f in ["used", "max", "budget", "reserve", "free", "waiting", "day"] {
                        v[f] = json!(sum(f));
                    }
                    if v["rpd"].as_u64().unwrap_or(0) > 0 {
                        v["rpd"] = json!(sum("rpd"));
                    }
                    // espera só quando nenhuma chave tem vaga: a menor espera entre elas
                    let free_any = each.iter().any(|(_, s, w)| *w == 0 && s["free"].as_u64().unwrap_or(0) > 0);
                    let min_of = |f: &str| each.iter().map(|(_, s, w)| s[f].as_u64().unwrap_or(0).max(*w)).min().unwrap_or(0);
                    v["wait_secs"] = json!(if free_any { 0 } else { min_of("wait_secs") });
                    v["next_secs"] = json!(if free_any { 0 } else { min_of("next_secs") });
                }
                v["keys"] = json!(each.iter().map(|(j, s, wait)| {
                    let tail: String = p_tail(&crate::remote::pool(p)[*j]);
                    json!({ "n": j + 1, "tail": tail, "cur": *j == i, "used": s["used"], "max": s["max"], "free": s["free"], "day": s["day"], "wait": wait })
                }).collect::<Vec<_>>());
            }
            v
        }
        None => json!({ "limited": false }),
    })
}

async fn workflows_list(State(app): S) -> Res {
    ok(json!({ "workflows": crate::workflows::list(&app) }))
}

async fn workflows_get(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let w = crate::workflows::get(&app, st(&v, "name")).map_err(bad)?;
    ok(w)
}

async fn workflows_save(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let w = crate::workflows::save(&app, st(&v, "name"), st(&v, "text")).map_err(bad)?;
    ok(w)
}

async fn workflows_delete(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let w = crate::workflows::remove(&app, st(&v, "name")).map_err(bad)?;
    ok(w)
}

async fn skills_save(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    if st(&v, "name").trim().is_empty() {
        return Err(bad(L!("Dê um nome à habilidade.", "Give the skill a name.")));
    }
    let id = st(&v, "id");
    if !id.is_empty() && !skills::get(&app, id).is_some_and(|s| s.editable) {
        return Err(bad(L!("Essa habilidade fica fora da pasta do studio; importe-a para editar.", "That skill is outside the studio folder; import it to edit it.")));
    }
    // Reservar a pasta antes de importar para nunca sobrescrever uma habilidade existente.
    let folder;
    let id = if v["createOnly"] == true {
        folder = format!("import-{}", crate::app::slug(st(&v, "copyId")));
        std::fs::create_dir_all(app.skills_dir()).map_err(|e| bad(e.to_string()))?;
        std::fs::create_dir(app.skills_dir().join(&folder)).map_err(|e| bad(e.to_string()))?;
        folder.as_str()
    } else { id };
    let id = skills::write_full(&app, (!id.is_empty()).then_some(id), st(&v, "name").trim(), st(&v, "description").trim(), st(&v, "body"), v.get("triggers").and_then(Value::as_str), v.get("tools").and_then(Value::as_str)).map_err(bad)?;
    // scripts das ferramentas (caminho relativo à pasta da skill -> conteúdo; null apaga)
    if let (Some(sc), Some(sk)) = (v.get("scripts").and_then(Value::as_object), skills::get(&app, &id)) {
        for (rel, text) in sc {
            let rel = rel.replace('\\', "/");
            let f = sk.dir.join(&rel);
            if rel.is_empty() || rel.contains("..") || !crate::app::is_inside(&sk.dir, &f) || rel.eq_ignore_ascii_case("SKILL.md") || rel.eq_ignore_ascii_case("tools.json") {
                return Err(bad(LF!("Caminho de script inválido: {rel}", "Invalid script path: {rel}")));
            }
            match text.as_str() {
                Some(t) => {
                    if let Some(d) = f.parent() { std::fs::create_dir_all(d).map_err(|e| bad(e.to_string()))?; }
                    std::fs::write(&f, t).map_err(|e| bad(e.to_string()))?;
                }
                None => { let _ = std::fs::remove_file(&f); }
            }
        }
    }
    ok(json!({"id": id}))
}

/// Roda uma ferramenta de skill pelo editor (o botão Testar), com os argumentos de exemplo, na pasta de trabalho.
async fn skills_test_tool(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let sk = skills::get(&app, st(&v, "id")).ok_or_else(|| bad(L!("Salve a skill antes de testar.", "Save the skill before testing.")))?;
    let name = tools::skill_tool_name(&sk.id, st(&v, "name"));
    let ws = ws_of(&app, st(&v, "ws"))?;
    let args = v.get("args").cloned().unwrap_or(json!({}));
    let t0 = std::time::Instant::now();
    let r = tools::call(&app, ws, &name, args, &[], None).await;
    ok(json!({"content": r.content, "isError": r.is_error, "ms": t0.elapsed().as_millis() as u64}))
}

async fn skills_delete(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let s = skills::get(&app, st(&v, "id")).ok_or_else(|| bad(L!("Habilidade não encontrada", "Skill not found")))?;
    if !s.editable {
        return Err(bad(L!("Essa habilidade fica numa pasta externa; remova a pasta nas configurações.", "That skill is in an external folder; remove the folder in Settings.")));
    }
    std::fs::remove_dir_all(&s.dir).map_err(|e| bad(e.to_string()))?;
    ok(json!({"ok": true}))
}

async fn skills_import_path(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let p = resolve(&app::home_dir(), st(&v, "path"));
    let app2 = app.clone();
    let r = tokio::task::spawn_blocking(move || skills::import_path(&app2, &p)).await.unwrap().map_err(bad)?;
    ok(json!({"imported": r}))
}

async fn skills_import_zip(State(app): S, Query(qs): Q, b: Bytes) -> Res {
    let name = q(&qs, "name").to_string();
    let app2 = app.clone();
    let r = tokio::task::spawn_blocking(move || {
        if name.to_lowercase().ends_with(".md") {
            skills::import_md(&app2, &String::from_utf8_lossy(&b), &name)
        } else {
            skills::import_zip(&app2, &b, &name)
        }
    })
    .await
    .unwrap()
    .map_err(bad)?;
    ok(json!({"imported": r}))
}

async fn skills_open(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let dir = match st(&v, "id") {
        "" => app.skills_dir(),
        id => skills::get(&app, id).map(|s| s.dir).unwrap_or_else(|| app.skills_dir()),
    };
    app::reveal(&dir, false);
    ok(json!({"ok": true}))
}

// ---------------------------------------------------------------- MCP

fn write_mcp(app: &App, cfg: &Value) -> Result<(), ApiErr> {
    std::fs::write(app.mcp_file(), serde_json::to_string_pretty(cfg).unwrap()).map_err(|e| bad(e.to_string()))
}

async fn mcp_list(State(app): S) -> Res {
    ok(json!({"servers": app.mcp.status_json_mem(), "file": app.mcp_file()}))
}

async fn mcp_config_get(State(app): S) -> Res {
    ok(json!({"text": std::fs::read_to_string(app.mcp_file()).unwrap_or_else(|_| "{\"mcpServers\":{}}".into())}))
}

async fn mcp_config_set(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let mut cfg: Value = serde_json::from_str(st(&v, "text")).map_err(|e| bad(LF!("JSON inválido: {e}", "Invalid JSON: {e}")))?;
    if cfg.get("mcpServers").is_none() {
        cfg = json!({"mcpServers": cfg});
    }
    write_mcp(&app, &cfg)?;
    app.mcp.sync(&app.http, &app.mcp_file()).await;
    ok(json!({"servers": app.mcp.status_json()}))
}

async fn mcp_upsert(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let name = st(&v, "name").trim().to_string();
    if name.is_empty() {
        return Err(bad(L!("Dê um nome ao servidor.", "Give the server a name.")));
    }
    let c = v.get("config").filter(|c| c.is_object()).cloned().ok_or_else(|| bad(L!("Configuração ausente.", "Missing configuration.")))?;
    let mut cfg = crate::mcp::Mcp::read_config(&app.mcp_file());
    let old = st(&v, "oldName");
    if !old.is_empty() && old != name {
        cfg["mcpServers"].as_object_mut().unwrap().remove(old);
    }
    cfg["mcpServers"][&name] = c;
    write_mcp(&app, &cfg)?;
    app.mcp.sync(&app.http, &app.mcp_file()).await;
    ok(json!({"servers": app.mcp.status_json()}))
}

async fn mcp_import(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let obj: Value = serde_json::from_str(st(&v, "text")).map_err(|e| bad(LF!("JSON inválido: {e}", "Invalid JSON: {e}")))?;
    let servers = obj.get("mcpServers").or_else(|| obj.get("servers")).unwrap_or(&obj).clone();
    let mut cfg = crate::mcp::Mcp::read_config(&app.mcp_file());
    let mut added = vec![];
    for (k, s) in servers.as_object().cloned().unwrap_or_default() {
        if s.get("command").is_some() || s.get("url").is_some() {
            cfg["mcpServers"][&k] = s;
            added.push(k);
        }
    }
    if added.is_empty() {
        return Err(bad(L!("Nenhum servidor encontrado no JSON (espera \"command\" ou \"url\").", "No server found in the JSON (expects \"command\" or \"url\").")));
    }
    write_mcp(&app, &cfg)?;
    app.mcp.sync(&app.http, &app.mcp_file()).await;
    ok(json!({"added": added, "servers": app.mcp.status_json()}))
}

async fn mcp_delete(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let mut cfg = crate::mcp::Mcp::read_config(&app.mcp_file());
    cfg["mcpServers"].as_object_mut().unwrap().remove(st(&v, "name"));
    write_mcp(&app, &cfg)?;
    app.mcp.sync(&app.http, &app.mcp_file()).await;
    ok(json!({"servers": app.mcp.status_json()}))
}

async fn mcp_toggle(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let mut cfg = crate::mcp::Mcp::read_config(&app.mcp_file());
    plugin_override(&app, &mut cfg, st(&v, "name"));
    let s = cfg["mcpServers"].get_mut(st(&v, "name")).filter(|s| s.is_object()).ok_or_else(|| bad(L!("Servidor não encontrado", "Server not found")))?;
    if v.get("disabled").and_then(Value::as_bool).unwrap_or(false) {
        s["disabled"] = json!(true);
    } else {
        s.as_object_mut().unwrap().remove("disabled");
    }
    write_mcp(&app, &cfg)?;
    app.mcp.sync(&app.http, &app.mcp_file()).await;
    ok(json!({"servers": app.mcp.status_json()}))
}

/// Esconde ferramentas de um conector do modelo (sem reconectar).
async fn mcp_hide(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let mut cfg = crate::mcp::Mcp::read_config(&app.mcp_file());
    plugin_override(&app, &mut cfg, st(&v, "name"));
    let s = cfg["mcpServers"].get_mut(st(&v, "name")).filter(|s| s.is_object()).ok_or_else(|| bad(L!("Servidor não encontrado", "Server not found")))?;
    let mut names = strs(&v, "hidden");
    names.sort();
    names.dedup();
    if names.is_empty() {
        s.as_object_mut().unwrap().remove("disabledTools");
    } else {
        s["disabledTools"] = json!(names);
    }
    write_mcp(&app, &cfg)?;
    app.mcp.sync(&app.http, &app.mcp_file()).await;
    ok(json!({"servers": app.mcp.status_json()}))
}

/// Conector de plugin (não está no mcp.json): cria a entrada "_override" que guarda só liga/desliga e ferramentas escondidas.
fn plugin_override(app: &App, cfg: &mut Value, name: &str) {
    if cfg["mcpServers"].get(name).is_none() && crate::plugins::mcp_servers(&app.root).contains_key(name) {
        cfg["mcpServers"][name] = json!({"_override": true});
    }
}

async fn mcp_reconnect(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let only = v.get("name").and_then(Value::as_str);
    app.mcp.reconnect(&app.http, &app.mcp_file(), only).await;
    ok(json!({"servers": app.mcp.status_json()}))
}

// ---------------------------------------------------------------- ferramentas e contexto

fn groups_of(v: &Value) -> Vec<String> {
    match v.get("groups") {
        // a versão cloud não tem o editor de vídeo: as ferramentas video_* nem aparecem para o modelo
        Some(_) => strs(v, "groups").into_iter().filter(|g| !(g == "video" && crate::app::cloud())).collect(),
        // compatibilidade: "builtin" = arquivos
        None if v.get("builtin").and_then(Value::as_bool).unwrap_or(true) => vec!["read".into(), "write".into(), "edit".into()],
        None => vec![],
    }
}

async fn tools_list(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let only = v.get("only").map(|_| strs(&v, "only"));
    let lazy = v.get("lazy").and_then(Value::as_bool).unwrap_or(false);
    
    // Pega as ferramentas normais geradas pelo sistema
    let mut built = tools::build_tools(&app, &groups_of(&v), &strs(&v, "mcp"), !strs(&v, "skills").is_empty(), &strs(&v, "extra"), only.as_deref(), lazy, &strs(&v, "eager"), &strs(&v, "full"));
    // skills: use_skill (com o catálogo) e as ferramentas das skills ativas ou carregadas
    if only.is_none() {
        tools::add_skill_tools(&app, &mut built, v.get("skillCatalog").and_then(Value::as_bool).unwrap_or(false), &strs(&v, "skillTools"));
    }
    
    // APIs remotas como ferramentas: só no pedido principal da conversa e com a opção ligada ("apis": true).
    // Exploradores, auditor e listas restritas não recebem (gastaria contexto em todo pedido).
    if !v.get("apis").and_then(Value::as_bool).unwrap_or(false) || only.is_some() {
        return ok(built);
    }
    if let Some(tools_arr) = built.get_mut("tools").and_then(Value::as_array_mut) {
        for p in app.cfg().api_providers.iter().filter(|p| crate::remote::ready(p)) {
            tools_arr.push(json!({
                "type": "function",
                "function": {
                    "name": format!("remote_api_{}", p.id),
                    "description": format!("Envia um prompt para o modelo/API remoto: {} ({})", p.name, p.model),
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "prompt": { "type": "string", "description": "A instrução a ser enviada para a API" }
                        },
                        "required": ["prompt"]
                    }
                }
            }));
        }
    }
    
    ok(built)
}

/// Navegador interno da conversa: estado para o painel (URL, título, tamanho, takeover).
async fn browser_state(State(app): S, Query(q): Query<HashMap<String, String>>) -> Res {
    let conv = q.get("conv").map(String::as_str).unwrap_or("");
    let mut st = match app.browser_internal.get(conv) {
        Some(tab) => tab.state(&app.http).await,
        None => crate::browser::Tabs::empty_state(),
    };
    st["stream"] = json!(format!("/api/browser/stream?k={}&conv={}", crate::browser::stream_key(), crate::browser::tab_key(conv)));
    ok(st)
}

/// Navegador interno da conversa: captura atual da página (data URL JPEG).
/// Transmissão ao vivo do navegador interno, em MJPEG (multipart/x-mixed-replace): o <img> do painel mostra
/// cada quadro assim que o Chrome desenha. Exige a chave de /api/browser/state.
async fn browser_stream(State(app): S, Query(q): Query<HashMap<String, String>>) -> Response {
    if !same_secret(q.get("k").map(|s| s.as_bytes()).unwrap_or(b""), crate::browser::stream_key().as_bytes()) {
        return (StatusCode::FORBIDDEN, "k").into_response();
    }
    let Some(tab) = app.browser_internal.get(q.get("conv").map(String::as_str).unwrap_or("")) else {
        return (StatusCode::NOT_FOUND, "sem aba").into_response();
    };
    let (viewer, rx) = match tab.watch(&app.http).await {
        Ok(x) => x,
        Err(e) => return (StatusCode::NOT_FOUND, e).into_response(),
    };
    // o primeiro quadro sai na hora (o último guardado); depois, um a cada mudança da página
    let stream = futures_util::stream::unfold((viewer, rx, true), |(viewer, mut rx, first)| async move {
        if !first && rx.changed().await.is_err() {
            return None;
        }
        let frame = rx.borrow_and_update().clone();
        let part = match frame {
            Some(b) => {
                let mut v = format!("--quadro\r\nContent-Type: image/jpeg\r\nContent-Length: {}\r\n\r\n", b.len()).into_bytes();
                v.extend_from_slice(&b);
                v.extend_from_slice(b"\r\n");
                v
            }
            None if first => vec![],
            None => return None,
        };
        Some((Ok::<_, std::io::Error>(bytes::Bytes::from(part)), (viewer, rx, false)))
    });
    let mut r = Response::new(Body::from_stream(stream));
    r.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("multipart/x-mixed-replace; boundary=quadro"));
    r.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    r
}

/// Apaga os quadros de gravação que o analyze_image já olhou (só capturas/gravacao-*/quadro-*.jpg).
async fn browser_rec_clean(b: Bytes) -> Res {
    let v = body(&b);
    let ws = std::path::PathBuf::from(st(&v, "ws"));
    // caminho relativo: dentro da pasta de trabalho da conversa
    let paths: Vec<String> = v["paths"].as_array().map(|a| a.iter().filter_map(Value::as_str).map(|p| if std::path::Path::new(p).is_absolute() { p.to_string() } else { ws.join(p).to_string_lossy().to_string() }).collect()).unwrap_or_default();
    ok(json!({ "deleted": crate::browser::rec_clean(&paths) }))
}

async fn browser_shot(State(app): S, Query(q): Query<HashMap<String, String>>) -> Res {
    let Some(tab) = app.browser_internal.get(q.get("conv").map(String::as_str).unwrap_or("")) else {
        return Err(ApiErr(StatusCode::BAD_REQUEST, L!("Esta conversa ainda não abriu nada no navegador.", "This conversation has not opened anything in the browser yet.").into()));
    };
    match tab.shot(&app.http).await {
        Ok(d) => ok(json!({"shot": d})),
        Err(e) => Err(ApiErr(StatusCode::BAD_REQUEST, e)),
    }
}

async fn browser_close(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    app.browser_internal.close(&app.http, st(&v, "conv")).await.map_err(bad)?;
    ok(json!({"ok": true}))
}

/// Navegador interno da conversa: entrada do usuário no modo takeover
/// (mouse, tecla, texto) ou ligar/desligar o takeover.
async fn browser_input(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let Some(tab) = app.browser_internal.get(st(&v, "conv")) else {
        // sem aba: assumir/devolver o mouse não tem o que fazer; o resto avisa
        if st(&v, "op") == "takeover" {
            return ok(json!({"ok": true, "takeover": false}));
        }
        return Err(ApiErr(StatusCode::BAD_REQUEST, L!("Esta conversa ainda não abriu nada no navegador.", "This conversation has not opened anything in the browser yet.").into()));
    };
    match tab.input(&app.http, &v).await {
        Ok(r) => ok(r),
        Err(e) => Err(ApiErr(StatusCode::BAD_REQUEST, e)),
    }
}

async fn tools_search(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(tools::search_tools(&app, st(&v, "query"), &strs(&v, "names")))
}

async fn context(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    if v.get("skillsOnly").and_then(Value::as_bool).unwrap_or(false) {
        return ok(json!({ "text": tools::skill_blocks(&app, &strs(&v, "skills"), v.get("lazy").and_then(Value::as_bool).unwrap_or(false)) }));
    }
    let mut text = tools::build_context(&app, &ws_of(&app, st(&v, "ws"))?, &strs(&v, "skills"), &groups_of(&v), &strs(&v, "refs"), st(&v, "now"), v.get("lazy").and_then(Value::as_bool).unwrap_or(false), v.get("map").and_then(Value::as_bool).unwrap_or(false));
    // pacotes de instruções: {"packs": {"ponytail": "full", "caveman": "on"}} (ou o antigo "ponytail": "full")
    let mut levels = v.get("packs").cloned().unwrap_or_else(|| json!({}));
    if levels.get("ponytail").is_none() && !st(&v, "ponytail").is_empty() {
        levels["ponytail"] = json!(st(&v, "ponytail"));
    }
    let pt = crate::packs::sections(&app, &levels);
    if !pt.is_empty() {
        text = format!("{text}\n\n{pt}");
    }
    if v.get("skillCatalog").and_then(Value::as_bool).unwrap_or(false) {
        let cat = tools::skill_catalog(&app, &strs(&v, "skills"));
        if !cat.is_empty() {
            text = format!("{text}\n\n{cat}");
        }
    }
    ok(json!({ "text": text }))
}

/// Contexto do studio para o pedido: a memória relacionada e a dica do nível do usuário. POST /api/inteligencia {texto, projeto, lang} -> {bloco, memoria, nivel}. O bloco vai como nota
/// na mensagem do usuário (não no prompt de sistema, que precisa ficar estável para o cache); vazio quando não
/// há nada disso. Só fatos: as perguntas, suposições e a confiança da análise por regras ficaram de fora — ela lê
/// a mensagem sozinha, sem a conversa, e não conhece a maioria dos verbos ("anote", "resume", "traduz"), então
/// perguntava "o que você quer que eu faça?" em quase todo pedido e levava o modelo a perguntar em vez de agir.
async fn inteligencia(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let texto = st(&v, "texto");
    let projeto = st(&v, "projeto");
    let projeto = if projeto.is_empty() { "global" } else { projeto };
    // O analisador e a dica de nível ainda usam o inglês como fallback do chinês.
    let en = crate::i18n::normalize(st(&v, "lang")) != "pt";
    let lang = if en { "en" } else { "pt" };
    let analise = crate::entender::analisar_lang(texto, lang);
    let mem = crate::memoria::contexto_para_prompt(&app, projeto, texto);
    let tem_memoria = !mem.is_empty();
    // nível do usuário: o pedido já revela sinais (pergunta de conceito,
    // edição de código, comandos); a escolha manual sempre vence.
    let sinais = crate::nivel::sinais_da_analise(&analise);
    let mut estado_nivel = crate::nivel::carregar(&app);
    let mut inferido_mudou = false;
    for s in &sinais {
        if estado_nivel.registrar(*s) {
            inferido_mudou = true;
        }
    }
    if !sinais.is_empty() {
        crate::nivel::salvar(&app, &estado_nivel);
    }
    let nivel_mudou = estado_nivel.manual.is_none() && inferido_mudou;
    // o "não use X" o modelo já lê na própria mensagem; aqui só o que ele não teria: o nível do usuário
    let fiada = crate::entender::eh_conversa_fiada(&analise.normalizada);
    let linhas = if fiada { String::new() } else { crate::nivel::dica_nivel(estado_nivel.efetivo(), lang) };
    let mut bloco = String::new();
    if !linhas.is_empty() {
        bloco.push_str(if en { "Studio context for this request:\n" } else { "Contexto do studio para este pedido:\n" });
        bloco.push_str(&linhas);
    }
    if tem_memoria && !fiada {
        if !bloco.is_empty() {
            bloco.push('\n');
        }
        bloco.push_str(&mem);
    }
    ok(json!({
        "bloco": bloco,
        "memoria": mem,
        "nivel": nivel_json(&estado_nivel, nivel_mudou),
    }))
}

/// Estado do nível para a interface.
fn nivel_json(e: &crate::nivel::NivelEstado, mudou: bool) -> Value {
    json!({
        "atual": e.efetivo().nome(),
        "inferido": e.nivel.nome(),
        "manual": e.manual.is_some(),
        "pontos": e.pontos,
        "mudou": mudou,
    })
}

/// GET /api/nivel -> estado do nível (atual, inferido, manual, pontos).
async fn nivel_estado(State(app): S) -> Res {
    let e = crate::nivel::carregar(&app);
    ok(json!({ "nivel": nivel_json(&e, false) }))
}

/// POST /api/nivel/sinal {sinal} -> registra um sinal explícito da
/// interface (robô criado, meta, coordenação, correção) e devolve o estado.
async fn nivel_sinal(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let Some(sinal) = crate::nivel::Sinal::de_nome(st(&v, "sinal")) else {
        return Err(bad("sinal desconhecido"));
    };
    let mut e = crate::nivel::carregar(&app);
    let mudou = e.registrar(sinal) && e.manual.is_none();
    crate::nivel::salvar(&app, &e);
    ok(json!({ "nivel": nivel_json(&e, mudou) }))
}

/// POST /api/nivel/manual {nivel} -> escolha manual ("iniciante",
/// "intermediario", "avancado" ou "auto" para voltar à inferência).
async fn nivel_manual(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let nome = st(&v, "nivel");
    let mut e = crate::nivel::carregar(&app);
    if nome == "auto" || nome.is_empty() {
        e.manual = None;
    } else if let Some(n) = crate::nivel::Nivel::de_nome(nome) {
        e.manual = Some(n);
    } else {
        return Err(bad("nível desconhecido"));
    }
    crate::nivel::salvar(&app, &e);
    ok(json!({ "nivel": nivel_json(&e, false) }))
}

/// Memória episódica (parte 2 item 1): registra episódios da compactação.
/// POST /api/memoria/registrar {projeto, episodios: [{texto, origem, importancia}]}
/// -> {ok: true, novos: n}. Origem desconhecida vira "fato". Consolida antes
/// de salvar, para o arquivo não crescer sem limite.
async fn memoria_registrar(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let projeto = st(&v, "projeto");
    let projeto = if projeto.is_empty() { "global" } else { projeto };
    let mut mem = crate::memoria::carregar(&app, projeto);
    let mut novos = 0;
    if let Some(eps) = v.get("episodios").and_then(Value::as_array) {
        for e in eps {
            let texto = e.get("texto").and_then(Value::as_str).unwrap_or("");
            let origem = match e.get("origem").and_then(Value::as_str).unwrap_or("") {
                "correcao" | "correção" => crate::memoria::Origem::Correcao,
                "erro" => crate::memoria::Origem::Erro,
                "conquista" => crate::memoria::Origem::Conquista,
                _ => crate::memoria::Origem::Fato,
            };
            let importancia = e.get("importancia").and_then(Value::as_f64).unwrap_or(0.5) as f32;
            if mem.registrar(texto, projeto, origem, importancia) {
                novos += 1;
            }
        }
    }
    mem.consolidar();
    crate::memoria::salvar(&app, projeto, &mem);
    ok(json!({ "ok": true, "novos": novos }))
}

/// Metas persistentes (parte 2 item 2): espelho durável do `/meta`.
/// POST /api/metas/criar {id, objetivo} -> {meta}. O plano inicial sai do
/// objetivo sem gastar tokens; o JS é a autoridade do loop, o Rust é espelho.
async fn metas_criar(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let id = st(&v, "id");
    let objetivo = st(&v, "objetivo");
    if crate::automacao::safe_id(id).is_none() || objetivo.trim().is_empty() {
        return ok(json!({ "ok": false, "error": "id ou objetivo inválido" }));
    }
    let meta = crate::automacao::Meta::nova(id, objetivo);
    crate::automacao::salvar(&app, &meta);
    ok(json!({ "meta": meta }))
}

/// POST /api/metas/salvar {meta} -> {ok: true, replanejar: false}.
/// Nível 1: só espelha o estado que o JS manda. O replanejamento (nível 2)
/// ainda não roda aqui — `replanejar` fica reservado para ele.
async fn metas_salvar(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let meta: crate::automacao::Meta = match v.get("meta").and_then(|m| serde_json::from_value(m.clone()).ok()) {
        Some(m) => m,
        None => return ok(json!({ "ok": false, "error": "meta inválida" })),
    };
    if crate::automacao::safe_id(&meta.id).is_none() {
        return ok(json!({ "ok": false, "error": "id inválido" }));
    }
    crate::automacao::salvar(&app, &meta);
    ok(json!({ "ok": true, "replanejar": false }))
}

/// GET /api/metas/carregar?id=... -> {meta} ou {meta: null} quando não existe.
async fn metas_carregar(State(app): S, Query(qs): Q) -> Res {
    let id = qs.get("id").map(|s| s.as_str()).unwrap_or("");
    let meta = crate::automacao::carregar(&app, id);
    ok(json!({ "meta": meta }))
}

async fn tools_call(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let args = match v.get("arguments") {
        Some(Value::String(s)) if s.trim().is_empty() => json!({}),
        Some(Value::String(s)) => match serde_json::from_str::<Value>(s) {
            Ok(a) => a,
            Err(_) => return ok(json!({"content": LF!("Erro: os argumentos não são um JSON válido: {}", "Error: the arguments are not valid JSON: {}", s.chars().take(300).collect::<String>()), "isError": true})),
        },
        Some(a) => a.clone(),
        None => json!({}),
    };
    let ws = ws_of(&app, st(&v, "ws"))?;
    let name = st(&v, "name");
    if name.starts_with("remote_api_") {
        let provider_id = name.trim_start_matches("remote_api_");
        let prompt = args.get("prompt").and_then(Value::as_str).unwrap_or("");
        
        return match crate::remote::call_provider_direct(&app, provider_id, prompt).await {
            Ok(text) => ok(json!({"content": text, "isError": false})),
            Err(e) => ok(json!({"content": format!("Erro na API remota: {e}"), "isError": true})),
        };
    }
    let mut marker = None;
    // ponto de restauração antes de mexer em arquivo
    if matches!(name, "write_file" | "edit_file" | "create_directory") && !st(&v, "cp").is_empty() {
        if let Ok(file) = tools::resolve_write(&ws, args.get("path").and_then(Value::as_str).unwrap_or("")) {
            match crate::checkpoint::snapshot(&app, st(&v, "conv"), st(&v, "cp"), &file) {
                Ok(path) => marker = path,
                Err(e) => eprintln!("ponto de restauração: {e}"),
            }
        }
    }
    // o dono dos comandos (a conversa): o Parar encerra os processos dela
    let owner = st(&v, "run").to_string();
    let r = crate::shell::OWNER.scope(owner, tools::call(&app, ws, name, args, &strs(&v, "allow"), marker)).await;
    let mut o = json!({"content": r.content, "isError": r.is_error, "images": r.images});
    if let Some(d) = r.data {
        o["data"] = d;
    }
    ok(o)
}

// ---------------------------------------------------------------- llama-server

async fn llama_get(State(app): S) -> Res {
    ok(app.llama.to_json())
}

async fn llama_config(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let cur = serde_json::to_value(app.llama.cfg()).unwrap();
    let mut merged = cur.clone();
    if let (Some(m), Some(o)) = (merged.as_object_mut(), v.get("config").and_then(Value::as_object)) {
        for (k, val) in o {
            if m.contains_key(k) {
                m.insert(k.clone(), val.clone());
            }
        }
    }
    let c: crate::llama::LlamaCfg = serde_json::from_value(merged).map_err(|e| bad(LF!("Configuração inválida: {e}", "Invalid configuration: {e}")))?;
    let url = c.base_url();
    let old_model = app.llama.cfg().model;
    app.llama.save(c);
    crate::models::sync_from_cfg(&app, &old_model);
    {
        app.config.write().unwrap().llama_url = url;
    }
    app.save_config();
    ok(app.llama.to_json())
}

async fn llama_start(State(app): S) -> Res {
    app.llama.start(&app).map_err(bad)?;
    ok(app.llama.to_json())
}

async fn llama_stop(State(app): S) -> Res {
    app.llama.stop();
    tokio::time::sleep(std::time::Duration::from_millis(300)).await;
    ok(app.llama.to_json())
}

async fn llama_restart(State(app): S) -> Res {
    app.llama.stop();
    for _ in 0..50 {
        if !app.llama.is_running() {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    app.llama.start(&app).map_err(bad)?;
    ok(app.llama.to_json())
}

async fn llama_log(State(app): S, Query(qs): Q) -> Res {
    ok(app.llama.log_since(q(&qs, "since").parse().unwrap_or(0)))
}

#[allow(dead_code)]
fn _unused(_: HeaderMap) {}

// ---------------------------------------------------------------- ferramentas do sistema (uv, rg, fd, rtk...)

async fn bins_list(State(app): S, Query(qs): Q) -> Res {
    ok(crate::bins::list(&app, q(&qs, "latest") == "1").await)
}

async fn bins_install(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    match crate::bins::install(&app, v["id"].as_str().unwrap_or("")).await {
        Ok(ver) => ok(json!({"ok": true, "version": ver})),
        Err(e) => Err(bad(e)),
    }
}

async fn bins_remove(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    match crate::bins::remove(&app, v["id"].as_str().unwrap_or("")) {
        Ok(()) => ok(json!({"ok": true})),
        Err(e) => Err(bad(e)),
    }
}

// ---------------------------------------------------------------- vários modelos (um carregado por vez)

async fn models_list(State(app): S) -> Res {
    let a = app.clone();
    ok(tokio::task::spawn_blocking(move || crate::models::list_json(&a)).await.map_err(|e| bad(e.to_string()))?)
}

async fn models_save(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let list: Vec<crate::models::Profile> = serde_json::from_value(v.get("models").cloned().unwrap_or(json!([]))).map_err(|e| bad(LF!("Lista inválida: {e}", "Invalid list: {e}")))?;
    crate::models::save(&app, &list);
    let a = app.clone();
    ok(tokio::task::spawn_blocking(move || crate::models::list_json(&a)).await.map_err(|e| bad(e.to_string()))?)
}

async fn models_activate(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::models::activate(&app, st(&v, "id")).await.map(ok).map_err(bad)?
}

// ---------------------------------------------------------------- Hugging Face

async fn hf_info(State(app): S) -> Res {
    ok(crate::hf::info(&app))
}

async fn hf_token(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    app.config.write().unwrap().hf_token = st(&v, "token").trim().to_string();
    app.save_config();
    ok(crate::hf::info(&app))
}

async fn hf_search(State(app): S, Query(qs): Q) -> Res {
    crate::hf::search(&app, q(&qs, "q")).await.map(ok).map_err(bad)?
}

async fn hf_files(State(app): S, Query(qs): Q) -> Res {
    crate::hf::files(&app, q(&qs, "repo")).await.map(ok).map_err(bad)?
}

async fn hf_download(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let mm = v.get("mmproj").and_then(Value::as_str).filter(|s| !s.is_empty()).map(str::to_string);
    crate::hf::start(&app, st(&v, "repo"), st(&v, "name"), strs(&v, "parts"), mm, v["size"].as_u64().unwrap_or(0)).map(ok).map_err(bad)?
}

async fn hf_downloads() -> Res {
    ok(crate::hf::list())
}

async fn hf_cancel(b: Bytes) -> Res {
    let v = body(&b);
    crate::hf::cancel(st(&v, "id"));
    ok(crate::hf::list())
}

// ---------------------------------------------------------------- motores do llama.cpp

async fn engines_list(State(app): S, Query(qs): Q) -> Res {
    ok(crate::engines::list(&app, q(&qs, "check") == "1").await)
}

async fn engines_install(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::engines::install(&app, st(&v, "variant"), v["activate"].as_bool().unwrap_or(true)).await.map(ok).map_err(bad)?
}

async fn engines_use(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::engines::use_engine(&app, std::path::Path::new(st(&v, "path"))).await.map(ok).map_err(bad)?
}

async fn engines_remove(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::engines::remove(&app, st(&v, "id")).map_err(bad)?;
    ok(crate::engines::list(&app, false).await)
}

async fn engines_cancel(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::engines::cancel(st(&v, "id"));
    ok(crate::engines::list(&app, false).await)
}

// ---------------------------------------------------------------- cache das conversas em disco

/// Apaga os caches de conversa mais antigos (mantém `keep`) e os de `drop` (conversas apagadas).
async fn projmap_get(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let ws = ws_of(&app, st(&v, "ws"))?;
    let refresh = v["refresh"] == true;
    let r = tokio::task::spawn_blocking({ let app = app.clone(); move || crate::projmap::get(&app, &ws, refresh) }).await.map_err(|e| bad(e.to_string()))?;
    ok(r)
}

async fn projmap_summary(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(crate::projmap::set_summary(&app, &ws_of(&app, st(&v, "ws"))?, st(&v, "summary")))
}

async fn arr_get(State(app): S) -> Res {
    ok(crate::arrumar::load(&app))
}

async fn arr_rules(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::arrumar::save_rules(&app, &v["rules"]).map_err(bad)?;
    ok(json!({"ok": true}))
}

async fn arr_plan(b: Bytes) -> Res {
    let v = body(&b);
    let rule = v["rule"].clone();
    let moves = tokio::task::spawn_blocking(move || crate::arrumar::plan(&rule)).await.map_err(|e| bad(e.to_string()))?.map_err(bad)?;
    ok(json!({"count": moves.len(), "moves": moves.iter().take(300).map(|(a, b)| json!([a, b])).collect::<Vec<_>>()}))
}

async fn arr_apply(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let rule = v["rule"].clone();
    let r = tokio::task::spawn_blocking(move || crate::arrumar::apply(&app, &rule, false)).await.map_err(|e| bad(e.to_string()))?;
    ok(r.map_err(bad)?)
}

async fn arr_undo(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(crate::arrumar::undo(&app, st(&v, "run")).map_err(bad)?)
}

async fn share_collect(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(crate::share::collect(&app, &strs(&v, "parts"), &strs(&v, "skills")))
}

/// "Baixar" no app: o WebView não salva blobs, então o servidor grava em Downloads (nome sem repetir) e mostra no
/// Explorer.
async fn download_save(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let dir = dirs_home().map(|h| h.join("Downloads")).filter(|d| d.is_dir()).unwrap_or_else(|| app.root.clone());
    let raw: String = st(&v, "name").chars().map(|c| if "\\/:*?\"<>|".contains(c) || c.is_control() { '_' } else { c }).collect();
    let raw = raw.trim().trim_matches('.').to_string();
    let raw = if raw.is_empty() { "arquivo.txt".to_string() } else { raw };
    let (stem, ext) = match raw.rfind('.') {
        Some(i) if i > 0 => (raw[..i].chars().take(100).collect::<String>(), raw[i..].to_string()),
        _ => (raw.chars().take(100).collect::<String>(), String::new()),
    };
    let mut path = dir.join(format!("{stem}{ext}"));
    let mut i = 2;
    while path.exists() {
        path = dir.join(format!("{stem} ({i}){ext}"));
        i += 1;
    }
    std::fs::write(&path, st(&v, "text")).map_err(|e| bad(e.to_string()))?;
    if v.get("reveal").and_then(Value::as_bool).unwrap_or(true) {
        app::reveal(&path, true);
    }
    ok(json!({"path": path}))
}

/// Grava o pacote em Downloads (ou na pasta pedida) e devolve o caminho.
async fn share_save(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let dir = if st(&v, "dir").is_empty() {
        dirs_home().map(|h| h.join("Downloads")).filter(|d| d.is_dir()).unwrap_or_else(|| app.root.clone())
    } else {
        std::path::PathBuf::from(st(&v, "dir"))
    };
    let name: String = st(&v, "name").chars().filter(|c| c.is_alphanumeric() || " -_.".contains(*c)).collect();
    let name = if name.trim().is_empty() { "llama-studio".to_string() } else { name.trim().to_string() };
    let mut path = dir.join(format!("{name}.studio.json"));
    let mut i = 2;
    while path.exists() {
        path = dir.join(format!("{name} ({i}).studio.json"));
        i += 1;
    }
    std::fs::write(&path, serde_json::to_vec_pretty(&v["data"]).unwrap_or_default()).map_err(|e| bad(e.to_string()))?;
    ok(json!({"path": path}))
}

fn dirs_home() -> Option<std::path::PathBuf> {
    std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(std::path::PathBuf::from)
}

async fn share_read(b: Bytes) -> Res {
    let v = body(&b);
    let p = std::path::PathBuf::from(st(&v, "path"));
    let md = std::fs::metadata(&p).map_err(|e| bad(format!("{}: {e}", p.display())))?;
    if md.len() > 64 * 1024 * 1024 {
        return Err(bad(L!("Arquivo grande demais.", "File too large.").to_string()));
    }
    let data: Value = serde_json::from_slice(&std::fs::read(&p).map_err(|e| bad(e.to_string()))?).map_err(|e| bad(LF!("Não é um pacote do Llama Studio: {e}", "Not a Llama Studio package: {e}")))?;
    if data["format"] != crate::share::FORMAT {
        return Err(bad(L!("Não é um pacote do Llama Studio (.studio.json).", "Not a Llama Studio package (.studio.json).").to_string()));
    }
    ok(data)
}

async fn share_apply(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let secrets = v["secrets"].as_object().cloned().unwrap_or_default();
    let r = crate::share::apply(&app, &v["data"], &strs(&v, "parts"), v["overwrite"] == true, &secrets);
    if strs(&v, "parts").iter().any(|p| p == "mcp") {
        app.mcp.sync(&app.http, &app.mcp_file()).await;
    }
    ok(r)
}

async fn sig_list(State(app): S) -> Res {
    ok(crate::pe::load(&app))
}

async fn sig_save(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::pe::save(&app, &json!({"sigs": v["sigs"]})).map_err(bad)?;
    ok(json!({"ok": true}))
}

async fn sig_make(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let path = resolve(&ws_of(&app, st(&v, "ws"))?, st(&v, "file"));
    let (addr, base, len) = (st(&v, "addr").to_string(), st(&v, "base").to_string(), v["len"].as_u64().unwrap_or(48) as usize);
    let r = tokio::task::spawn_blocking(move || crate::pe::make(&path, &addr, &base, len)).await.map_err(|e| bad(e.to_string()))?;
    ok(r.map_err(bad)?)
}

async fn sig_scan(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let path = resolve(&ws_of(&app, st(&v, "ws"))?, st(&v, "file"));
    let app2 = app.clone();
    let r = tokio::task::spawn_blocking(move || crate::pe::scan(&app2, &path)).await.map_err(|e| bad(e.to_string()))?;
    ok(r.map_err(bad)?)
}

async fn nb_get(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(crate::projmap::nb_load(&app, st(&v, "key")))
}

async fn nb_put(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::projmap::nb_save(&app, st(&v, "key"), &json!({"cards": v["cards"], "next": v["next"]})).map_err(bad)?;
    ok(json!({"ok": true}))
}

async fn cp_list(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let result = tokio::task::spawn_blocking(move || crate::checkpoint::list(&app, st(&v, "conv")))
        .await.map_err(|e| bad(e.to_string()))?;
    ok(result)
}

async fn cp_diff(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    ok(crate::checkpoint::diff(&app, st(&v, "conv"), st(&v, "id")))
}

/// Imagem referenciada na mensagem, como data URL (para modelos com visão e miniaturas).
async fn img_data(State(app): S, b: Bytes) -> Res {
    use base64::Engine;
    let v = body(&b);
    let ws = ws_of(&app, st(&v, "ws"))?;
    let file = resolve(&ws, st(&v, "path"));
    let ext = file.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        _ => return Err(bad(L!("Não é uma imagem.", "Not an image.").to_string())),
    };
    let md = std::fs::metadata(&file).map_err(|e| bad(e.to_string()))?;
    if md.len() > 15 * 1024 * 1024 {
        return Err(bad(L!("Imagem grande demais (mais de 15 MB).", "Image too large (over 15 MB).").to_string()));
    }
    let buf = std::fs::read(&file).map_err(|e| bad(e.to_string()))?;
    ok(json!({"data": format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(buf))}))
}

async fn cp_undo(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let result = tokio::task::spawn_blocking(move || crate::checkpoint::undo(&app, st(&v, "conv"), &strs(&v, "ids")))
        .await.map_err(|e| bad(e.to_string()))?;
    ok(result)
}

/// {forget: [conversas]} apaga os pontos delas; {keep: [conversas]} apaga os das outras.
async fn cp_prune(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    for c in strs(&v, "forget") {
        crate::checkpoint::forget(&app, &c);
    }
    if v.get("keep").is_some() {
        crate::checkpoint::prune(&app, &strs(&v, "keep"));
    }
    ok(json!({"ok": true}))
}

async fn kv_prune(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    let keep = v["keep"].as_u64().unwrap_or(6) as usize;
    let drop_ids = strs(&v, "drop");
    let dir = app.llama.kv_dir.clone();
    let mut files: Vec<(std::time::SystemTime, std::path::PathBuf, u64)> = std::fs::read_dir(&dir)
        .map(|rd| rd.flatten().filter_map(|e| { let m = e.metadata().ok()?; Some((m.modified().ok()?, e.path(), m.len())) }).collect())
        .unwrap_or_default();
    files.sort_by(|a, b| b.0.cmp(&a.0));
    let mut removed = 0;
    for (i, (_, p, _)) in files.iter().enumerate() {
        let name = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        if i >= keep || drop_ids.iter().any(|d| !d.is_empty() && name.starts_with(d.as_str())) {
            if std::fs::remove_file(p).is_ok() {
                removed += 1;
            }
        }
    }
    let total: u64 = files.iter().map(|f| f.2).sum();
    ok(json!({"removed": removed, "files": files.len(), "bytes": total}))
}

// ---------------------------------------------------------------- otimizar para o PC

async fn bench_status() -> Res {
    ok(crate::bench::status())
}

async fn bench_start(State(app): S, b: Bytes) -> Res {
    let v = body(&b);
    crate::bench::start(&app, st(&v, "id")).map(ok).map_err(bad)?
}

async fn bench_cancel() -> Res {
    crate::bench::cancel();
    ok(crate::bench::status())
}

/// O Parar da conversa: encerra os comandos que ela abriu (e tudo que eles abriram).
async fn tools_stop(b: Bytes) -> Res {
    let v = body(&b);
    let run = st(&v, "run");
    if run.is_empty() {
        return Err(bad(L!("Falta a conversa.", "Missing the chat.")));
    }
    ok(json!({ "stopped": crate::shell::stop(run) }))
}

/// Comandos em segundo plano de uma conversa (ou de todas, sem `run`).
async fn shell_jobs(Query(qs): Q) -> Res {
    ok(json!({ "jobs": crate::shell::job_list(&q(&qs, "run")) }))
}

/// O texto das páginas que o web_fetch leu (para a verificação das afirmações).
async fn web_sources(b: Bytes) -> Res {
    let v = body(&b);
    let list: Vec<Value> = strs(&v, "urls").iter().take(20).filter_map(|u| crate::web::cached(u).map(|t| json!({"url": u, "text": t}))).collect();
    ok(json!({ "sources": list }))
}
