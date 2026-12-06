//! Imagens para os robôs e o chat (grupo "image"):
//! - image_edit: edições comuns no próprio PC (cortar, redimensionar, girar, cores, desfoque, texto, converter,
//!   comprimir, juntar), com a crate `image`. Sem modelo de imagem e sem custo.
//! - image_generate e image_ai_edit: geração e edição com IA: Cosmos3 Nano da NVIDIA (só gera), Qwen-Image da
//!   Alibaba ou a API de imagens da OpenAI (e compatíveis).
//! - video_generate: vídeo curto com o Cosmos3 Nano da NVIDIA (de um texto ou animando uma imagem), com a chave
//!   nvapi- que já está em Configurações › API externa. POST /v1/cosmos/nvidia/cosmos3-nano, que devolve
//!   b64_video (MP4) ou b64_image (JPEG), na hora ou com 202 + NVCF-REQID para acompanhar.
//!
//! O resultado sempre vai para a pasta "imagens" do espaço de trabalho, com nome novo (a original fica intacta),
//! e volta em data.image para a conversa mostrar a miniatura e o Telegram mandar a foto.

use base64::Engine;
use image::{imageops, DynamicImage, GenericImageView, ImageFormat, Rgba, RgbaImage};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use crate::app::App;

const IMG_EXT: &[&str] = &["png", "jpg", "jpeg", "webp", "gif", "bmp"];

fn now() -> u64 {
    crate::app::now_ms() as u64
}

/// Caminho de uma imagem: absoluto (ex.: a foto que veio do Telegram) ou relativo ao espaço de trabalho.
fn input_path(ws: &Path, p: &str) -> Result<PathBuf, String> {
    let p = p.trim().trim_matches('"');
    if p.is_empty() {
        return Err(L!("Passe path (a imagem).", "Pass path (the image).").into());
    }
    let pb = PathBuf::from(p);
    let full = if pb.is_absolute() { pb } else { ws.join(pb) };
    let ext = full.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    if !IMG_EXT.contains(&ext.as_str()) {
        return Err(LF!("{} não é uma imagem (png, jpg, webp, gif, bmp).", "{} is not an image (png, jpg, webp, gif, bmp).", full.display()));
    }
    if !full.is_file() {
        return Err(LF!("Não achei {}.", "Couldn't find {}.", full.display()));
    }
    Ok(full)
}

/// Arquivo novo na pasta imagens/ do espaço de trabalho.
fn output_path(ws: &Path, stem: &str, ext: &str) -> Result<PathBuf, String> {
    let dir = ws.join("imagens");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let stem: String = stem.chars().map(|c| if c.is_alphanumeric() || "-_".contains(c) { c } else { '-' }).take(50).collect();
    for i in 0..1000 {
        let name = if i == 0 { format!("{stem}.{ext}") } else { format!("{stem}-{i}.{ext}") };
        let p = dir.join(name);
        if !p.exists() {
            return Ok(p);
        }
    }
    Ok(dir.join(format!("{stem}-{}.{ext}", now())))
}

fn load(p: &Path) -> Result<DynamicImage, String> {
    // pelo conteúdo, não pela extensão (um PNG salvo como .jpg abre do mesmo jeito)
    image::ImageReader::open(p)
        .and_then(|r| r.with_guessed_format())
        .map_err(|e| e.to_string())
        .and_then(|r| r.decode().map_err(|e| e.to_string()))
        .map_err(|e| LF!("Não consegui abrir a imagem: {e}", "Couldn't open the image: {e}"))
}

fn fmt_of(ext: &str) -> ImageFormat {
    match ext {
        "jpg" | "jpeg" => ImageFormat::Jpeg,
        "webp" => ImageFormat::WebP,
        "gif" => ImageFormat::Gif,
        "bmp" => ImageFormat::Bmp,
        _ => ImageFormat::Png,
    }
}

/// Grava; JPEG com qualidade escolhida.
fn save(img: &DynamicImage, p: &Path, quality: u8) -> Result<u64, String> {
    let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    let mut buf: Vec<u8> = vec![];
    match ext.as_str() {
        "jpg" | "jpeg" => {
            let rgb = img.to_rgb8();
            let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, quality.clamp(10, 100));
            enc.encode_image(&rgb).map_err(|e| e.to_string())?;
        }
        e => {
            img.write_to(&mut std::io::Cursor::new(&mut buf), fmt_of(e)).map_err(|e| e.to_string())?;
        }
    }
    std::fs::write(p, &buf).map_err(|e| e.to_string())?;
    Ok(buf.len() as u64)
}

fn num(v: &Value, k: &str) -> Option<f64> {
    v[k].as_f64().or_else(|| v[k].as_str().and_then(|s| s.trim().trim_end_matches('%').replace(',', ".").parse().ok()))
}

/// Valor em pixels: número, ou "50%" do tamanho de referência.
fn px(v: &Value, k: &str, of: u32) -> Option<u32> {
    let pct = v[k].as_str().is_some_and(|s| s.trim().ends_with('%'));
    num(v, k).map(|n| if pct { (n / 100.0 * of as f64).round() as u32 } else { n.max(0.0).round() as u32 })
}

fn color(s: &str) -> Rgba<u8> {
    let s = s.trim().trim_start_matches('#').to_lowercase();
    let named = match s.as_str() {
        "white" | "branco" => "ffffff",
        "black" | "preto" => "000000",
        "red" | "vermelho" => "e53935",
        "yellow" | "amarelo" => "fdd835",
        "blue" | "azul" => "1e88e5",
        "green" | "verde" => "43a047",
        _ => s.as_str(),
    };
    let h = |i: usize| u8::from_str_radix(named.get(i..i + 2).unwrap_or("ff"), 16).unwrap_or(255);
    if named.len() >= 6 { Rgba([h(0), h(2), h(4), 255]) } else { Rgba([255, 255, 255, 255]) }
}

/// Fonte do sistema para escrever texto (Windows: Segoe UI/Arial; Linux: DejaVu/Liberation).
fn font() -> Result<ab_glyph::FontVec, String> {
    let cands = [
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    ];
    for c in cands {
        if let Ok(b) = std::fs::read(c) {
            if let Ok(f) = ab_glyph::FontVec::try_from_vec(b) {
                return Ok(f);
            }
        }
    }
    Err(L!("Não achei uma fonte no sistema para escrever o texto.", "Couldn't find a system font to write the text.").into())
}

fn draw_text(img: &DynamicImage, o: &Value) -> Result<DynamicImage, String> {
    let text = o["text"].as_str().unwrap_or("").to_string();
    if text.trim().is_empty() {
        return Err(L!("text: o que escrever.", "text: what to write.").into());
    }
    let f = font()?;
    let (w, h) = img.dimensions();
    let size = num(o, "size").unwrap_or((h.min(w) as f64 / 12.0).max(14.0)) as f32;
    let scale = ab_glyph::PxScale::from(size);
    let (tw, th) = imageproc::drawing::text_size(scale, &f, &text);
    let margin = (size * 0.6) as i32;
    let pos = o["position"].as_str().unwrap_or("bottom");
    let x = match pos {
        p if p.contains("left") => margin,
        p if p.contains("right") => w as i32 - tw as i32 - margin,
        _ => (w as i32 - tw as i32) / 2,
    };
    let y = match pos {
        p if p.starts_with("top") => margin,
        p if p.starts_with("center") || p == "middle" => (h as i32 - th as i32) / 2,
        _ => h as i32 - th as i32 - margin * 2,
    };
    let (x, y) = (px(o, "x", w).map(|v| v as i32).unwrap_or(x), px(o, "y", h).map(|v| v as i32).unwrap_or(y));
    let mut rgba: RgbaImage = img.to_rgba8();
    let c = color(o["color"].as_str().unwrap_or("white"));
    // contorno escuro (ou claro, se o texto for escuro) para ler em qualquer fundo
    let dark = (c[0] as u32 + c[1] as u32 + c[2] as u32) < 300;
    let outline = if dark { Rgba([255, 255, 255, 255]) } else { Rgba([0, 0, 0, 255]) };
    if o["outline"].as_bool() != Some(false) {
        let t = (size / 16.0).max(1.0) as i32;
        for dx in -t..=t {
            for dy in -t..=t {
                if dx != 0 || dy != 0 {
                    imageproc::drawing::draw_text_mut(&mut rgba, outline, x + dx, y + dy, scale, &f, &text);
                }
            }
        }
    }
    imageproc::drawing::draw_text_mut(&mut rgba, c, x, y, scale, &f, &text);
    Ok(DynamicImage::ImageRgba8(rgba))
}

/// Uma operação. `extra` = imagens para juntar (já abertas).
fn apply(img: DynamicImage, o: &Value, extra: &[DynamicImage]) -> Result<DynamicImage, String> {
    let (w, h) = img.dimensions();
    let op = o["op"].as_str().unwrap_or("").to_lowercase();
    Ok(match op.as_str() {
        "crop" => {
            let x = px(o, "x", w).unwrap_or(0).min(w.saturating_sub(1));
            let y = px(o, "y", h).unwrap_or(0).min(h.saturating_sub(1));
            let cw = px(o, "width", w).unwrap_or(w - x).min(w - x).max(1);
            let ch = px(o, "height", h).unwrap_or(h - y).min(h - y).max(1);
            // "aspect": "1:1" corta o maior pedaço central nessa proporção
            if let Some((a, b)) = o["aspect"].as_str().and_then(|s| s.split_once(':')).and_then(|(a, b)| Some((a.trim().parse::<f64>().ok()?, b.trim().parse::<f64>().ok()?))) {
                let want = a / b;
                let (nw, nh) = if (w as f64 / h as f64) > want { ((h as f64 * want) as u32, h) } else { (w, (w as f64 / want) as u32) };
                img.crop_imm((w - nw) / 2, (h - nh) / 2, nw.max(1), nh.max(1))
            } else {
                img.crop_imm(x, y, cw, ch)
            }
        }
        "resize" => {
            let nw = px(o, "width", w);
            let nh = px(o, "height", h);
            let filter = imageops::FilterType::Lanczos3;
            match (nw, nh, o["fit"].as_str().unwrap_or("contain")) {
                (Some(a), Some(b), "fill") => img.resize_to_fill(a.max(1), b.max(1), filter),
                (Some(a), Some(b), "stretch") => img.resize_exact(a.max(1), b.max(1), filter),
                (Some(a), Some(b), _) => img.resize(a.max(1), b.max(1), filter),
                (Some(a), None, _) => img.resize(a.max(1), u32::MAX, filter),
                (None, Some(b), _) => img.resize(u32::MAX, b.max(1), filter),
                _ => return Err(L!("resize: passe width e/ou height (pixels ou \"50%\").", "resize: pass width and/or height (pixels or \"50%\").").into()),
            }
        }
        "rotate" => match num(o, "degrees").unwrap_or(90.0).rem_euclid(360.0) as u32 {
            90 => img.rotate90(),
            180 => img.rotate180(),
            270 => img.rotate270(),
            0 => img,
            d => {
                let r = imageproc::geometric_transformations::rotate_about_center(&img.to_rgba8(), (d as f32).to_radians(), imageproc::geometric_transformations::Interpolation::Bilinear, imageproc::geometric_transformations::Border::Constant(Rgba([255, 255, 255, 0])));
                DynamicImage::ImageRgba8(r)
            }
        },
        "flip" => {
            if o["direction"].as_str().unwrap_or("horizontal").starts_with('v') {
                img.flipv()
            } else {
                img.fliph()
            }
        }
        "brightness" => img.brighten(num(o, "value").unwrap_or(20.0).clamp(-100.0, 100.0) as i32 * 255 / 100),
        "contrast" => img.adjust_contrast(num(o, "value").unwrap_or(20.0).clamp(-100.0, 100.0) as f32),
        "saturation" => {
            // mistura com o cinza: 0 = cinza, 100 = original, 200 = o dobro
            let k = (num(o, "value").unwrap_or(50.0).clamp(-100.0, 100.0) / 100.0 + 1.0) as f32;
            let mut rgba = img.to_rgba8();
            for p in rgba.pixels_mut() {
                let g = 0.299 * p[0] as f32 + 0.587 * p[1] as f32 + 0.114 * p[2] as f32;
                for i in 0..3 {
                    p[i] = (g + (p[i] as f32 - g) * k).clamp(0.0, 255.0) as u8;
                }
            }
            DynamicImage::ImageRgba8(rgba)
        }
        "grayscale" | "gray" => DynamicImage::ImageLuma8(img.to_luma8()),
        "invert" => {
            let mut i = img;
            i.invert();
            i
        }
        "blur" => img.blur(num(o, "sigma").unwrap_or(3.0).clamp(0.1, 50.0) as f32),
        "sharpen" => img.unsharpen(num(o, "sigma").unwrap_or(1.5).clamp(0.1, 10.0) as f32, num(o, "threshold").unwrap_or(2.0) as i32),
        "text" => draw_text(&img, o)?,
        "border" => {
            let t = px(o, "size", w.min(h)).unwrap_or(20);
            let c = color(o["color"].as_str().unwrap_or("white"));
            let mut canvas = RgbaImage::from_pixel(w + 2 * t, h + 2 * t, c);
            imageops::overlay(&mut canvas, &img.to_rgba8(), t as i64, t as i64);
            DynamicImage::ImageRgba8(canvas)
        }
        "combine" => {
            if extra.is_empty() {
                return Err(L!("combine: passe images (as outras imagens).", "combine: pass images (the other images).").into());
            }
            let vertical = o["direction"].as_str().unwrap_or("horizontal").starts_with('v');
            let all: Vec<DynamicImage> = std::iter::once(img).chain(extra.iter().cloned()).collect();
            // mesma altura (lado a lado) ou mesma largura (um embaixo do outro)
            let all: Vec<DynamicImage> = if vertical {
                let tw = all.iter().map(|i| i.width()).min().unwrap_or(1);
                all.into_iter().map(|i| i.resize(tw, u32::MAX, imageops::FilterType::Lanczos3)).collect()
            } else {
                let th = all.iter().map(|i| i.height()).min().unwrap_or(1);
                all.into_iter().map(|i| i.resize(u32::MAX, th, imageops::FilterType::Lanczos3)).collect()
            };
            let gap = px(o, "gap", 1000).unwrap_or(0);
            let (cw, ch) = if vertical {
                (all[0].width(), all.iter().map(|i| i.height()).sum::<u32>() + gap * (all.len() as u32 - 1))
            } else {
                (all.iter().map(|i| i.width()).sum::<u32>() + gap * (all.len() as u32 - 1), all[0].height())
            };
            let mut canvas = RgbaImage::from_pixel(cw, ch, color(o["color"].as_str().unwrap_or("white")));
            let mut off = 0i64;
            for i in &all {
                if vertical {
                    imageops::overlay(&mut canvas, &i.to_rgba8(), 0, off);
                    off += i.height() as i64 + gap as i64;
                } else {
                    imageops::overlay(&mut canvas, &i.to_rgba8(), off, 0);
                    off += i.width() as i64 + gap as i64;
                }
            }
            DynamicImage::ImageRgba8(canvas)
        }
        "" => return Err(L!("Cada operação precisa de op.", "Each operation needs op.").into()),
        x => return Err(LF!("Operação desconhecida: {x}.", "Unknown operation: {x}.")),
    })
}

fn image_edit(ws: &Path, args: &Value) -> Result<(String, Value), String> {
    let src = input_path(ws, args["path"].as_str().unwrap_or(""))?;
    let mut img = load(&src)?;
    let (w0, h0) = img.dimensions();
    let ops = args["operations"].as_array().cloned().unwrap_or_default();
    let others: Vec<DynamicImage> = args["images"].as_array().map(|a| a.iter().filter_map(|p| p.as_str()).map(|p| input_path(ws, p).and_then(|p| load(&p))).collect::<Result<Vec<_>, _>>()).transpose()?.unwrap_or_default();
    if ops.is_empty() && args["format"].is_null() && args["max_kb"].is_null() {
        return Err(L!("Passe operations (lista de {op, ...}), format ou max_kb.", "Pass operations (a list of {op, ...}), format or max_kb.").into());
    }
    let mut done = vec![];
    for o in &ops {
        img = apply(img, o, &others)?;
        done.push(o["op"].as_str().unwrap_or("?").to_string());
    }
    let src_ext = src.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_else(|| "png".into());
    let mut ext = args["format"].as_str().map(|f| f.trim().trim_start_matches('.').to_lowercase()).unwrap_or(src_ext);
    if ext == "jpeg" {
        ext = "jpg".into();
    }
    if !IMG_EXT.contains(&ext.as_str()) {
        return Err(L!("format: png, jpg, webp, gif ou bmp.", "format: png, jpg, webp, gif or bmp.").into());
    }
    // JPEG não tem transparência; comprimir para um tamanho só dá com JPEG
    let max_kb = args["max_kb"].as_u64();
    if max_kb.is_some() && ext != "jpg" {
        ext = "jpg".into();
    }
    let stem = src.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "imagem".into());
    let out = output_path(ws, &format!("{stem}-editada"), &ext)?;
    let mut q = num(args, "quality").unwrap_or(88.0) as u8;
    let mut size = save(&img, &out, q)?;
    if let Some(kb) = max_kb {
        // abaixa a qualidade e, se não bastar, diminui a imagem
        while size > kb * 1024 && q > 35 {
            q -= 8;
            size = save(&img, &out, q)?;
        }
        while size > kb * 1024 && img.width() > 200 {
            img = img.resize((img.width() as f64 * 0.85) as u32, u32::MAX, imageops::FilterType::Lanczos3);
            size = save(&img, &out, q)?;
        }
    }
    let (w, h) = img.dimensions();
    let text = LF!(
        "Imagem salva em {} ({}x{} → {w}x{h}, {} KB{}). Operações: {}. A original não foi mudada.",
        "Image saved to {} ({}x{} → {w}x{h}, {} KB{}). Operations: {}. The original was not changed.",
        out.display(),
        w0,
        h0,
        size / 1024 + 1,
        if ext == "jpg" { format!(", JPEG {q}%") } else { String::new() },
        if done.is_empty() { L!("nenhuma (só converter)", "none (convert only)").to_string() } else { done.join(", ") }
    );
    Ok((text, json!({ "image": out.to_string_lossy() })))
}

/* ---------------------------------------------------------------- IA de imagem: NVIDIA, Alibaba ou OpenAI */

/// O serviço de IA de imagem escolhido (nada implícito): a interface manda em `_image` {provider, api, model?,
/// edit_model?}, do robô ou de Configurações › Ferramentas.
struct Ai {
    provider: String,
    base: String,
    key: String,
    model: String,
    edit_model: String,
}

fn ai_cfg(app: &App, args: &Value) -> Result<Ai, String> {
    let c = &args["_image"];
    let provider = c["provider"].as_str().unwrap_or("none").to_string();
    if !matches!(provider.as_str(), "nvidia" | "alibaba" | "openai") {
        return Err(L!("A IA de imagem não está configurada. No robô: Editar › Imagens com IA. No chat: Configurações › Ferramentas › Imagens com IA.", "AI imaging isn't configured. For a bot: Edit › AI images. In chat: Settings › Tools › AI images.").into());
    }
    let id = c["api"].as_str().unwrap_or("");
    let cfg = app.cfg();
    let p = cfg.api_providers.iter().find(|p| p.id == id).ok_or(L!("A API escolhida para a IA de imagem não existe mais. Escolha outra em Imagens com IA.", "The API chosen for AI images no longer exists. Pick another one under AI images."))?;
    let key = std::iter::once(p.key.clone()).chain(p.keys.iter().cloned()).find(|k| !k.trim().is_empty()).ok_or_else(|| LF!("A API \"{}\" não tem chave. Cole a chave em Configurações › API externa.", "The API \"{}\" has no key. Paste the key in Settings › External API.", p.name))?;
    let (dm, de) = match provider.as_str() {
        "alibaba" => ("qwen-image-2.0-pro", "qwen-image-2.0-pro"),
        "openai" => ("gpt-image-1", "gpt-image-1"),
        _ => ("", ""),
    };
    let pick = |k: &str, d: &str| c[k].as_str().map(str::trim).filter(|x| !x.is_empty()).unwrap_or(d).to_string();
    Ok(Ai { model: pick("model", dm), edit_model: pick("edit_model", de), provider, base: p.base.trim().trim_end_matches('/').to_string(), key })
}

/// Esconde a chave em qualquer texto de erro.
fn hide(e: impl ToString, key: &str) -> String {
    let e = e.to_string();
    if key.len() > 6 { e.replace(key, "***") } else { e }
}

/// Baixa a imagem que o serviço devolveu como link (a Alibaba devolve URL válida por 24 h).
async fn fetch_url(app: &App, url: &str) -> Result<Vec<u8>, String> {
    let r = app.http.get(url).timeout(Duration::from_secs(120)).send().await.map_err(|e| e.to_string())?;
    if !r.status().is_success() {
        return Err(LF!("Não consegui baixar a imagem gerada ({}).", "Couldn't download the generated image ({}).", r.status()));
    }
    Ok(r.bytes().await.map_err(|e| e.to_string())?.to_vec())
}

/// Extensão pelo conteúdo (PNG da Alibaba e da OpenAI, JPEG do Cosmos).
fn ext_of(bytes: &[u8]) -> &'static str {
    match image::guess_format(bytes) {
        Ok(ImageFormat::Png) => "png",
        Ok(ImageFormat::WebP) => "webp",
        _ => "jpg",
    }
}

/* ---- Alibaba (Model Studio / DashScope): Qwen-Image, gerar e editar no mesmo endereço */

/// Endereço do serviço de imagem a partir do da API de conversa: o mesmo servidor (Singapura, Pequim ou o do
/// workspace), trocando /compatible-mode/v1 por /api/v1/services/aigc/multimodal-generation/generation.
fn dashscope_url(base: &str) -> String {
    let host = base.split("://").nth(1).unwrap_or(base).split('/').next().unwrap_or("");
    let host = if host.is_empty() { "dashscope-intl.aliyuncs.com" } else { host };
    let scheme = if base.starts_with("http://") { "http" } else { "https" };
    format!("{scheme}://{host}/api/v1/services/aigc/multimodal-generation/generation")
}

async fn qwen_image(app: &App, ai: &Ai, model: &str, content: Vec<Value>, size: Option<String>, seed: Option<u64>) -> Result<Vec<u8>, String> {
    let mut params = json!({ "n": 1, "watermark": false, "prompt_extend": true });
    if let Some(sz) = size {
        params["size"] = json!(sz);
    }
    if let Some(s) = seed.filter(|s| *s > 0) {
        params["seed"] = json!(s.min(2147483647));
    }
    let body = json!({ "model": model, "input": { "messages": [{ "role": "user", "content": content }] }, "parameters": params });
    let r = app
        .http
        .post(dashscope_url(&ai.base))
        .header("Authorization", format!("Bearer {}", ai.key))
        .header("Content-Type", "application/json")
        .body(body.to_string())
        .timeout(Duration::from_secs(240))
        .send()
        .await
        .map_err(|e| LF!("Não consegui falar com a Alibaba: {}", "Couldn't reach Alibaba: {}", hide(e, &ai.key)))?;
    let status = r.status();
    let b = r.bytes().await.map_err(|e| e.to_string())?;
    let v: Value = serde_json::from_slice(&b).unwrap_or_else(|_| json!({ "message": String::from_utf8_lossy(&b).chars().take(300).collect::<String>() }));
    if !status.is_success() || v["code"].as_str().is_some_and(|c| !c.is_empty()) {
        let code = v["code"].as_str().unwrap_or("");
        let msg = v["message"].as_str().unwrap_or("");
        return Err(match (status.as_u16(), code) {
            (401 | 403, _) | (_, "InvalidApiKey") => L!("A Alibaba recusou a chave. A chave de Singapura não vale em Pequim (e vice-versa): confira o endereço da API.", "Alibaba refused the key. A Singapore key doesn't work in Beijing (and vice versa): check the API address.").into(),
            (_, "DataInspectionFailed") => L!("A Alibaba bloqueou o pedido pelo filtro de conteúdo.", "Alibaba blocked the request with its content filter.").into(),
            (429, _) | (_, "Throttling") => L!("Limite de pedidos da Alibaba: espere um pouco.", "Alibaba rate limit: wait a little.").into(),
            _ => format!("Alibaba {status} {code}: {}", msg.chars().take(400).collect::<String>()),
        });
    }
    let url = v["output"]["choices"][0]["message"]["content"].as_array().and_then(|a| a.iter().find_map(|c| c["image"].as_str())).ok_or_else(|| LF!("Resposta sem imagem: {}", "Response without image: {}", v.to_string().chars().take(300).collect::<String>()))?;
    fetch_url(app, url).await
}

/// Proporção → tamanho "L*A" recomendado para o Qwen-Image 2.0.
fn qwen_size(aspect: &str) -> String {
    match aspect.trim() {
        "16:9" => "1280*720",
        "9:16" => "720*1280",
        "4:3" => "1280*960",
        "3:4" => "960*1280",
        "3:2" => "1536*1024",
        "2:3" => "1024*1536",
        _ => "1024*1024",
    }
    .into()
}

/* ---- OpenAI e compatíveis: /images/generations e /images/edits */

async fn openai_image(app: &App, ai: &Ai, edit: Option<(&[u8], &str)>, model: &str, prompt: &str, size: &str) -> Result<Vec<u8>, String> {
    let base = if ai.base.is_empty() { "https://api.openai.com/v1".to_string() } else { ai.base.clone() };
    let rq = match edit {
        None => app
            .http
            .post(format!("{base}/images/generations"))
            .header("Content-Type", "application/json")
            .body(json!({ "model": model, "prompt": prompt, "n": 1, "size": size }).to_string()),
        Some((png, fname)) => {
            // multipart montado à mão (o reqwest está sem a feature multipart)
            let boundary = format!("----llamastudio{:x}", now());
            let mut body: Vec<u8> = vec![];
            for (k, v) in [("model", model), ("prompt", prompt), ("n", "1")] {
                body.extend(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n").as_bytes());
            }
            body.extend(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"{fname}\"\r\nContent-Type: image/png\r\n\r\n").as_bytes());
            body.extend_from_slice(png);
            body.extend(format!("\r\n--{boundary}--\r\n").as_bytes());
            app.http.post(format!("{base}/images/edits")).header("Content-Type", format!("multipart/form-data; boundary={boundary}")).body(body)
        }
    };
    let r = rq
        .header("Authorization", format!("Bearer {}", ai.key))
        .timeout(Duration::from_secs(240))
        .send()
        .await
        .map_err(|e| LF!("Não consegui falar com a API de imagem: {}", "Couldn't reach the image API: {}", hide(e, &ai.key)))?;
    let status = r.status();
    let b = r.bytes().await.map_err(|e| e.to_string())?;
    let v: Value = serde_json::from_slice(&b).unwrap_or_else(|_| json!({ "raw": String::from_utf8_lossy(&b).chars().take(300).collect::<String>() }));
    if !status.is_success() {
        let m = v["error"]["message"].as_str().map(str::to_string).unwrap_or_else(|| v.to_string().chars().take(300).collect());
        return Err(match status.as_u16() {
            401 | 403 => LF!("A API recusou a chave: {}", "The API refused the key: {}", m),
            404 => LF!("Essa API não tem geração de imagem no formato da OpenAI (ou o modelo \"{}\" não existe nela).", "This API has no OpenAI-style image generation (or the model \"{}\" doesn't exist there).", model),
            429 => L!("Limite de pedidos da API de imagem: espere um pouco.", "Image API rate limit: wait a little.").into(),
            _ => format!("{status}: {m}"),
        });
    }
    let d = &v["data"][0];
    if let Some(b64) = d["b64_json"].as_str() {
        return base64::engine::general_purpose::STANDARD.decode(b64).map_err(|e| e.to_string());
    }
    let url = d["url"].as_str().ok_or_else(|| LF!("Resposta sem imagem: {}", "Response without image: {}", v.to_string().chars().take(200).collect::<String>()))?;
    fetch_url(app, url).await
}

fn openai_size(aspect: &str) -> &'static str {
    match aspect.trim() {
        "16:9" | "4:3" | "3:2" => "1536x1024",
        "9:16" | "3:4" | "2:3" => "1024x1536",
        _ => "1024x1024",
    }
}

async fn image_generate(app: &App, ws: &Path, args: &Value) -> Result<(String, Value), String> {
    let prompt = args["prompt"].as_str().unwrap_or("").trim().to_string();
    if prompt.is_empty() {
        return Err(L!("Passe prompt (descreva a imagem, de preferência em inglês).", "Pass prompt (describe the image, preferably in English).").into());
    }
    let ai = ai_cfg(app, args)?;
    let aspect = args["aspect"].as_str().unwrap_or("1:1");
    let seed = args["seed"].as_u64();
    let (bytes, label) = match ai.provider.as_str() {
        "alibaba" => (qwen_image(app, &ai, &ai.model, vec![json!({ "text": prompt })], Some(qwen_size(aspect)), seed).await?, ai.model.clone()),
        "openai" => (openai_image(app, &ai, None, &ai.model, &prompt, openai_size(aspect)).await?, ai.model.clone()),
        _ => {
            let tier = if args["quality"].as_str() == Some("fast") { "480" } else { "720" };
            let v = cosmos(app, &ai.key, json!({ "model_mode": "text2image", "prompt": prompt, "resolution": cosmos_res(tier, aspect) })).await?;
            (cosmos_bytes(app, &v, "b64_image").await?, format!("Cosmos3 Nano, {tier}p"))
        }
    };
    let slug: String = prompt.chars().filter(|c| c.is_alphanumeric() || *c == ' ').take(30).collect::<String>().trim().replace(' ', "-").to_lowercase();
    let out = output_path(ws, &format!("gerada-{}", if slug.is_empty() { "imagem".into() } else { slug }), ext_of(&bytes))?;
    std::fs::write(&out, &bytes).map_err(|e| e.to_string())?;
    Ok((LF!("Imagem gerada ({label}) e salva em {}.", "Image generated ({label}) and saved to {}.", out.display()), json!({ "image": out.to_string_lossy() })))
}

/* ---- NVIDIA Cosmos3 Nano: imagem e vídeo a partir de texto ou de uma imagem */

fn cosmos_url() -> String {
    std::env::var("STUDIO_NVIDIA_COSMOS").unwrap_or_else(|_| "https://ai.api.nvidia.com/v1/cosmos/nvidia/cosmos3-nano".into())
}
fn nvcf_status_url(id: &str) -> String {
    format!("{}/{id}", std::env::var("STUDIO_NVCF_STATUS").unwrap_or_else(|_| "https://api.nvcf.nvidia.com/v2/nvcf/pexec/status".into()))
}

/// Proporção → sufixo do Cosmos ("480_16_9").
fn cosmos_res(tier: &str, aspect: &str) -> String {
    let a = match aspect.trim() {
        "1:1" => "1_1",
        "9:16" => "9_16",
        "4:3" => "4_3",
        "3:4" => "3_4",
        _ => "16_9",
    };
    format!("{tier}_{a}")
}

/// Segundos → quadros aceitos (4k+1, de 25 até o máximo da resolução).
fn cosmos_frames(seconds: f64, fps: u32, tier: &str) -> u32 {
    let max = match tier {
        "256" => 397,
        "720" => 197,
        _ => 297,
    };
    let n = ((seconds.clamp(1.0, 20.0) * fps as f64) / 4.0).round() as u32 * 4 + 1;
    n.clamp(25, max)
}

/// Um pedido ao Cosmos. Responde na hora ou com 202 + NVCF-REQID (aí consulta até terminar, até 15 min).
/// Devolve o JSON final (b64_video ou b64_image).
async fn cosmos(app: &App, key: &str, body: Value) -> Result<Value, String> {
    let key = key.to_string();
    let net = |e: reqwest::Error| LF!("Não consegui falar com a NVIDIA: {}", "Couldn't reach NVIDIA: {}", e.to_string().replace(&key, "***"));
    let mut r = app
        .http
        .post(cosmos_url())
        .header("Authorization", format!("Bearer {key}"))
        .header("Accept", "application/json")
        .header("Content-Type", "application/json")
        .body(body.to_string())
        .timeout(Duration::from_secs(600))
        .send()
        .await
        .map_err(net)?;
    let t0 = std::time::Instant::now();
    while r.status().as_u16() == 202 {
        let id = r.headers().get("nvcf-reqid").and_then(|v| v.to_str().ok()).map(str::to_string).ok_or(L!("A NVIDIA aceitou o pedido mas não mandou o número para acompanhar.", "NVIDIA accepted the request but sent no id to follow it."))?;
        if t0.elapsed() > Duration::from_secs(900) {
            return Err(LF!("O vídeo passou de 15 minutos e parei de esperar (pedido {}). Tente mais curto ou em 480p.", "The video took over 15 minutes and I stopped waiting (request {}). Try shorter or at 480p.", id));
        }
        tokio::time::sleep(Duration::from_secs(5)).await;
        r = app.http.get(nvcf_status_url(&id)).header("Authorization", format!("Bearer {key}")).header("Accept", "application/json").timeout(Duration::from_secs(120)).send().await.map_err(net)?;
    }
    let status = r.status();
    let b = r.bytes().await.map_err(|e| e.to_string())?;
    let v: Value = serde_json::from_slice(&b).unwrap_or_else(|_| json!({ "raw": String::from_utf8_lossy(&b).chars().take(300).collect::<String>() }));
    if !status.is_success() {
        let detail = ["detail", "message", "error", "raw"].iter().map(|k| &v[*k]).find(|x| !x.is_null()).map(|x| x.as_str().map(str::to_string).unwrap_or_else(|| x.to_string())).unwrap_or_default();
        let detail: String = detail.replace(&key, "***").chars().take(400).collect();
        return Err(match status.as_u16() {
            401 | 403 => L!("A NVIDIA recusou a chave para o Cosmos3 Nano.", "NVIDIA refused the key for Cosmos3 Nano.").to_string(),
            // conhecido: o playground funciona, mas a API devolve 404 em contas que não têm "Public API Endpoints" liberado
            404 => LF!("A NVIDIA respondeu 404 ({}). Com o Cosmos3 Nano isso costuma ser a conta: o playground do build.nvidia.com funciona, mas a API não está liberada para contas gratuitas pessoais. Peça a liberação em forums.developer.nvidia.com (\"Public API Endpoints\") ou use outra chave.", "NVIDIA answered 404 ({}). With Cosmos3 Nano this is usually the account: the build.nvidia.com playground works, but the API isn't enabled for free personal accounts. Ask for access on forums.developer.nvidia.com (\"Public API Endpoints\") or use another key.", detail),
            422 => LF!("A NVIDIA recusou o pedido (pedido inválido ou filtro de segurança): {}", "NVIDIA rejected the request (invalid request or safety filter): {}", detail),
            429 => L!("Limite de pedidos da NVIDIA: espere um pouco.", "NVIDIA rate limit: wait a little.").to_string(),
            _ => format!("NVIDIA {status}: {detail}"),
        });
    }
    Ok(v)
}

/// O arquivo que o Cosmos devolveu: base64 no JSON ou um link (baixado sem a chave).
async fn cosmos_bytes(app: &App, v: &Value, field: &str) -> Result<Vec<u8>, String> {
    let pick = |v: &Value| -> Option<String> { v[field].as_str().or_else(|| v["data"][0][field].as_str()).or_else(|| v["artifacts"][0]["base64"].as_str()).map(str::to_string) };
    if let Some(b64) = pick(v) {
        let b64 = b64.split_once("base64,").map(|x| x.1.to_string()).unwrap_or(b64);
        return base64::engine::general_purpose::STANDARD.decode(b64.trim()).map_err(|e| e.to_string());
    }
    if let Some(url) = ["url", "video_url", "image_url", "result_url"].iter().find_map(|k| v[*k].as_str()) {
        return fetch_url(app, url).await;
    }
    Err(LF!("A NVIDIA respondeu sem o arquivo: {}", "NVIDIA answered without the file: {}", v.to_string().chars().take(200).collect::<String>()))
}

async fn video_generate(app: &App, ws: &Path, args: &Value) -> Result<(String, Value), String> {
    let ai = ai_cfg(app, args)?;
    if ai.provider != "nvidia" {
        return Err(L!("Vídeo com IA usa o Cosmos3 Nano da NVIDIA: em Imagens com IA, escolha NVIDIA e uma API com chave nvapi-.", "AI video uses NVIDIA's Cosmos3 Nano: under AI images, pick NVIDIA and an API with an nvapi- key.").into());
    }
    let prompt = args["prompt"].as_str().unwrap_or("").trim().to_string();
    let path = args["path"].as_str().unwrap_or("").trim().to_string();
    if prompt.is_empty() && path.is_empty() {
        return Err(L!("Passe prompt (descreva o vídeo, em inglês) e, se quiser animar uma imagem, path.", "Pass prompt (describe the video, in English) and, to animate an image, path.").into());
    }
    let tier = if args["quality"].as_str() == Some("best") { "720" } else { "480" };
    let fps = 24;
    let frames = cosmos_frames(args["seconds"].as_f64().unwrap_or(5.0), fps, tier);
    let mut body = json!({ "resolution": cosmos_res(tier, args["aspect"].as_str().unwrap_or("16:9")), "num_frames": frames, "fps": fps });
    if !prompt.is_empty() {
        body["prompt"] = json!(prompt);
    }
    if path.is_empty() {
        body["model_mode"] = json!("text2video");
    } else {
        let src = input_path(ws, &path)?;
        let img = load(&src)?;
        let img = if img.width().max(img.height()) > 1568 { img.resize(1568, 1568, imageops::FilterType::Lanczos3) } else { img };
        let mut jpg: Vec<u8> = vec![];
        img.to_rgb8().write_to(&mut std::io::Cursor::new(&mut jpg), ImageFormat::Jpeg).map_err(|e| e.to_string())?;
        body["model_mode"] = json!("image2video");
        body["input_reference"] = json!(format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(&jpg)));
    }
    let t0 = std::time::Instant::now();
    let v = cosmos(app, &ai.key, body).await?;
    let bytes = cosmos_bytes(app, &v, "b64_video").await?;
    let base = if prompt.is_empty() { std::path::Path::new(&path).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default() } else { prompt.clone() };
    let slug: String = base.chars().filter(|c| c.is_alphanumeric() || *c == ' ').take(30).collect::<String>().trim().replace(' ', "-").to_lowercase();
    let out = output_path(ws, &format!("video-{}", if slug.is_empty() { "cosmos".into() } else { slug }), "mp4")?;
    std::fs::write(&out, &bytes).map_err(|e| e.to_string())?;
    let secs = frames as f64 / fps as f64;
    Ok((
        LF!("Vídeo gerado (Cosmos3 Nano, {}p, {:.1} s, em {} s) e salvo em {}. Tem marca d'água invisível SynthID da NVIDIA.", "Video generated (Cosmos3 Nano, {}p, {:.1} s, in {} s) and saved to {}. It has NVIDIA's invisible SynthID watermark.", tier, secs, t0.elapsed().as_secs(), out.display()),
        json!({ "video": out.to_string_lossy() }),
    ))
}

async fn image_ai_edit(app: &App, ws: &Path, args: &Value) -> Result<(String, Value), String> {
    let ai = ai_cfg(app, args)?;
    if ai.provider == "nvidia" {
        return Err(L!("Com a NVIDIA (Cosmos3 Nano) não há edição de imagem por IA: o Cosmos só gera imagens e vídeos. Para trocar fundo, apagar ou acrescentar coisas, escolha Alibaba ou OpenAI em Imagens com IA. Cortar, girar, cores e texto: use image_edit. Para animar esta imagem: video_generate com path.", "With NVIDIA (Cosmos3 Nano) there's no AI image editing: Cosmos only generates images and videos. To change background, remove or add things, pick Alibaba or OpenAI under AI images. Crop, rotate, colors and text: use image_edit. To animate this image: video_generate with path.").into());
    }
    let src = input_path(ws, args["path"].as_str().unwrap_or(""))?;
    let prompt = args["prompt"].as_str().unwrap_or("").trim().to_string();
    if prompt.is_empty() {
        return Err(L!("Passe prompt (o que mudar, de preferência em inglês).", "Pass prompt (what to change, preferably in English).").into());
    }
    // todos trabalham bem até ~1568 de lado: reduz antes, em PNG
    let img = load(&src)?;
    let img = if img.width().max(img.height()) > 1568 { img.resize(1568, 1568, imageops::FilterType::Lanczos3) } else { img };
    let mut png: Vec<u8> = vec![];
    img.write_to(&mut std::io::Cursor::new(&mut png), ImageFormat::Png).map_err(|e| e.to_string())?;
    let inline = format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(&png));
    let (bytes, label) = match ai.provider.as_str() {
        "alibaba" => (qwen_image(app, &ai, &ai.edit_model, vec![json!({ "image": inline }), json!({ "text": prompt })], None, args["seed"].as_u64()).await?, ai.edit_model.clone()),
        "openai" => (openai_image(app, &ai, Some((&png, "imagem.png")), &ai.edit_model, &prompt, "auto").await?, ai.edit_model.clone()),
        _ => unreachable!("nvidia recusado antes"),
    };
    let stem = src.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_else(|| "imagem".into());
    let out = output_path(ws, &format!("{stem}-ia"), ext_of(&bytes))?;
    std::fs::write(&out, &bytes).map_err(|e| e.to_string())?;
    Ok((LF!("Imagem editada com IA ({label}) e salva em {}. A original não foi mudada. Confira o resultado: a IA pode mudar detalhes que não foram pedidos.", "Image edited with AI ({label}) and saved to {}. The original was not changed. Check the result: the AI may change details that weren't asked for.", out.display()), json!({ "image": out.to_string_lossy() })))
}

/// Botão "Testar" de Imagens com IA: gera uma imagem pequena e devolve para a interface mostrar.
pub async fn test(app: &App, v: &Value) -> Result<Value, String> {
    let ai = ai_cfg(app, &json!({ "_image": v }))?;
    let t0 = std::time::Instant::now();
    let prompt = "a red apple on a white table, studio photo";
    let bytes = match ai.provider.as_str() {
        "alibaba" => qwen_image(app, &ai, &ai.model, vec![json!({ "text": prompt })], Some("1024*1024".into()), None).await?,
        "openai" => openai_image(app, &ai, None, &ai.model, prompt, "1024x1024").await?,
        _ => {
            let v = cosmos(app, &ai.key, json!({ "model_mode": "text2image", "prompt": prompt, "resolution": "480_1_1" })).await?;
            cosmos_bytes(app, &v, "b64_image").await?
        }
    };
    let mime = if ext_of(&bytes) == "jpg" { "jpeg".to_string() } else { ext_of(&bytes).to_string() };
    Ok(json!({ "ok": true, "ms": t0.elapsed().as_millis() as u64, "image": format!("data:image/{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(&bytes)) }))
}

pub async fn tool(app: &Arc<App>, ws: &Path, name: &str, args: &Value) -> Result<(String, Value), String> {
    match name {
        "image_edit" => {
            let (ws, args) = (ws.to_path_buf(), args.clone());
            tokio::task::spawn_blocking(move || image_edit(&ws, &args)).await.map_err(|e| e.to_string())?
        }
        "image_generate" => image_generate(app, ws, args).await,
        "image_ai_edit" => image_ai_edit(app, ws, args).await,
        "video_generate" => video_generate(app, ws, args).await,
        _ => Err(format!("{name}?")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp() -> PathBuf {
        let d = std::env::temp_dir().join(format!("imgt-{}", now()));
        std::fs::create_dir_all(&d).unwrap();
        let mut img = RgbaImage::from_pixel(400, 200, Rgba([200, 50, 50, 255]));
        img.put_pixel(10, 10, Rgba([0, 0, 0, 255]));
        DynamicImage::ImageRgba8(img).save(d.join("a.png")).unwrap();
        d
    }

    #[test]
    fn cosmos_quadros_e_resolucao() {
        assert_eq!(cosmos_frames(5.0, 24, "480"), 121);
        assert_eq!(cosmos_frames(0.2, 24, "480"), 25);
        assert_eq!(cosmos_frames(20.0, 24, "720"), 197);
        assert_eq!(cosmos_frames(8.0, 24, "480") % 4, 1);
        assert_eq!(cosmos_res("480", "9:16"), "480_9_16");
        assert_eq!(cosmos_res("720", "qualquer"), "720_16_9");
    }

    #[test]
    fn edita() {
        let ws = tmp();
        let (t, d) = image_edit(&ws, &json!({"path": "a.png", "operations": [{"op": "crop", "aspect": "1:1"}, {"op": "resize", "width": 100}, {"op": "grayscale"}, {"op": "rotate", "degrees": 90}, {"op": "border", "size": 10}], "format": "jpg"})).unwrap();
        assert!(t.contains("120x120"), "{t}");
        let out = PathBuf::from(d["image"].as_str().unwrap());
        assert!(out.starts_with(ws.join("imagens")) && out.extension().unwrap() == "jpg");
        let (_, d2) = image_edit(&ws, &json!({"path": "a.png", "operations": [{"op": "resize", "width": "50%"}], "max_kb": 5})).unwrap();
        assert!(std::fs::metadata(d2["image"].as_str().unwrap()).unwrap().len() <= 5 * 1024);
        let (t3, _) = image_edit(&ws, &json!({"path": "a.png", "operations": [{"op": "combine", "direction": "horizontal"}], "images": ["a.png"]})).unwrap();
        assert!(t3.contains("800x200"), "{t3}");
        assert!(image_edit(&ws, &json!({"path": "nao.png", "operations": [{"op": "grayscale"}]})).is_err());
        assert!(image_edit(&ws, &json!({"path": "a.png", "operations": [{"op": "explodir"}]})).is_err());
    }

    #[test]
    fn endereco_da_alibaba() {
        assert_eq!(dashscope_url("https://dashscope-intl.aliyuncs.com/compatible-mode/v1"), "https://dashscope-intl.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation");
        assert_eq!(dashscope_url("https://dashscope.aliyuncs.com/compatible-mode/v1/"), "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation");
        assert_eq!(dashscope_url("https://ws1.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1"), "https://ws1.ap-southeast-1.maas.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation");
    }

    #[test]
    fn cores_e_tamanhos() {
        assert_eq!(color("#ff0000"), Rgba([255, 0, 0, 255]));
        assert_eq!(color("preto"), Rgba([0, 0, 0, 255]));
        assert_eq!(px(&json!({"w": "50%"}), "w", 400), Some(200));
    }
}
