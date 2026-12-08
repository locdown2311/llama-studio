//! Voz pela NVIDIA (build.nvidia.com): fala (Magpie TTS Multilingual, com vozes pt-BR) e escuta (Whisper Large v3
//! ou Parakeet 1.1b RNNT Multilingual). Usa a mesma chave nvapi- de Configurações › API externa.
//!
//! Tudo por HTTP no NVCF: `https://<function-id>.invocation.api.nvcf.nvidia.com/v1/audio/...`. A conversa por voz
//! fala frase por frase (cada frase é um pedido curto), então não precisa do gRPC de streaming do Riva.
//! A escuta local continua com o whisper.cpp (`dictate`).

use crate::app::App;
use base64::Engine;
use serde_json::{json, Value};
use std::time::Duration;

/// Magpie TTS Multilingual (12 idiomas, inclusive pt-BR).
pub const TTS_MAGPIE: &str = "877104f7-e885-42b9-8de8-f6e4c6303969";
/// Whisper Large v3 (multilíngue, idioma pelo código curto: "pt").
pub const ASR_WHISPER: &str = "b702f636-f60c-4a3d-a6f4-f3568c13bd7d";
/// Parakeet 1.1b RNNT Multilingual (25 idiomas, inclusive pt-BR).
pub const ASR_PARAKEET: &str = "71203149-d3b7-4460-8231-1be2543a1fca";

fn base(function_id: &str) -> String {
    match std::env::var("STUDIO_NVCF_SPEECH") {
        // testes: um servidor falso no lugar do NVCF
        Ok(b) if !b.is_empty() => format!("{}/{function_id}", b.trim_end_matches('/')),
        _ => format!("https://{function_id}.invocation.api.nvcf.nvidia.com"),
    }
}

/// A chave da API escolhida (precisa ser da NVIDIA).
fn key_of(app: &App, api: &str) -> Result<String, String> {
    let cfg = app.cfg();
    let p = cfg
        .api_providers
        .iter()
        .find(|p| p.id == api)
        .ok_or(L!("Escolha uma API da NVIDIA para a voz (Configurações › API externa).", "Pick an NVIDIA API for voice (Settings › External API)."))?;
    if !crate::remote::is_nim(p) {
        return Err(LF!("A API \"{}\" não é da NVIDIA. A voz usa a chave nvapi- da NVIDIA.", "The API \"{}\" is not NVIDIA's. Voice uses an NVIDIA nvapi- key.", p.name));
    }
    std::iter::once(p.key.clone())
        .chain(p.keys.iter().cloned())
        .find(|k| !k.trim().is_empty())
        .ok_or_else(|| LF!("A API \"{}\" não tem chave.", "The API \"{}\" has no key.", p.name))
}

fn hide(e: impl ToString, key: &str) -> String {
    let e = e.to_string();
    if key.len() > 6 { e.replace(key, "***") } else { e }
}

/// Corpo multipart/form-data feito à mão (campos de texto e, opcionalmente, um arquivo).
fn multipart(fields: &[(&str, &str)], file: Option<(&str, &str, &[u8])>) -> (String, Vec<u8>) {
    let boundary = format!("studio{:x}", rand_u64());
    let mut b: Vec<u8> = vec![];
    for (k, v) in fields {
        b.extend_from_slice(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n").as_bytes());
    }
    if let Some((name, fname, data)) = file {
        b.extend_from_slice(format!("--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"; filename=\"{fname}\"\r\nContent-Type: audio/wav\r\n\r\n").as_bytes());
        b.extend_from_slice(data);
        b.extend_from_slice(b"\r\n");
    }
    b.extend_from_slice(format!("--{boundary}--\r\n").as_bytes());
    (format!("multipart/form-data; boundary={boundary}"), b)
}

fn rand_u64() -> u64 {
    use std::hash::{BuildHasher, Hasher};
    let mut h = std::collections::hash_map::RandomState::new().build_hasher();
    h.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
    h.finish()
}

/// Erro legível da NVIDIA, sem a chave.
fn nv_error(status: u16, body: &[u8], key: &str) -> String {
    let v: Value = serde_json::from_slice(body).unwrap_or(Value::Null);
    let detail = ["detail", "message", "error", "title"]
        .iter()
        .find_map(|k| v[*k].as_str().map(str::to_string))
        .unwrap_or_else(|| String::from_utf8_lossy(body).chars().take(200).collect());
    let detail = hide(detail, key);
    match status {
        401 | 403 => L!("A NVIDIA recusou a chave para a voz.", "NVIDIA refused the key for voice.").to_string(),
        404 => LF!("A NVIDIA não achou o modelo de voz (talvez tenha saído do catálogo): {}", "NVIDIA didn't find the voice model (it may have left the catalog): {}", detail),
        429 => L!("A NVIDIA limitou os pedidos de voz agora. Espere um pouco.", "NVIDIA rate-limited voice requests right now. Wait a bit.").to_string(),
        _ => LF!("A NVIDIA respondeu {}: {}", "NVIDIA answered {}: {}", status, detail),
    }
}

/// Fala um trecho com o Magpie. Devolve o WAV.
pub async fn synthesize(app: &App, api: &str, text: &str, lang: &str, voice: &str) -> Result<Vec<u8>, String> {
    let key = key_of(app, api)?;
    let text: String = text.trim().chars().take(1500).collect();
    if text.is_empty() {
        return Err(L!("Nada para falar.", "Nothing to say.").into());
    }
    let lang = if lang.is_empty() { "pt-BR" } else { lang };
    let mut fields = vec![("text", text.as_str()), ("language", lang), ("encoding", "LINEAR_PCM"), ("sample_rate_hz", "22050")];
    if !voice.is_empty() {
        fields.push(("voice", voice));
    }
    let (ct, body) = multipart(&fields, None);
    let r = app
        .http
        .post(format!("{}/v1/audio/synthesize", base(TTS_MAGPIE)))
        .header("Authorization", format!("Bearer {key}"))
        .header("Content-Type", ct)
        .body(body)
        .timeout(Duration::from_secs(60))
        .send()
        .await
        .map_err(|e| LF!("Não consegui falar com a NVIDIA: {}", "Couldn't reach NVIDIA: {}", hide(e, &key)))?;
    let status = r.status().as_u16();
    let b = r.bytes().await.map_err(|e| e.to_string())?.to_vec();
    if !(200..300).contains(&status) {
        return Err(nv_error(status, &b, &key));
    }
    Ok(if b.starts_with(b"RIFF") { b } else { wav_pcm16(&b, 22050) })
}

/// PCM 16 bits mono cru → WAV.
fn wav_pcm16(pcm: &[u8], rate: u32) -> Vec<u8> {
    let mut w = Vec::with_capacity(44 + pcm.len());
    w.extend_from_slice(b"RIFF");
    w.extend_from_slice(&(36 + pcm.len() as u32).to_le_bytes());
    w.extend_from_slice(b"WAVEfmt ");
    w.extend_from_slice(&16u32.to_le_bytes());
    w.extend_from_slice(&1u16.to_le_bytes());
    w.extend_from_slice(&1u16.to_le_bytes());
    w.extend_from_slice(&rate.to_le_bytes());
    w.extend_from_slice(&(rate * 2).to_le_bytes());
    w.extend_from_slice(&2u16.to_le_bytes());
    w.extend_from_slice(&16u16.to_le_bytes());
    w.extend_from_slice(b"data");
    w.extend_from_slice(&(pcm.len() as u32).to_le_bytes());
    w.extend_from_slice(pcm);
    w
}

/// Vozes do Magpie (para escolher a de pt-BR).
pub async fn voices(app: &App, api: &str) -> Result<Value, String> {
    let key = key_of(app, api)?;
    let r = app
        .http
        .get(format!("{}/v1/audio/list_voices", base(TTS_MAGPIE)))
        .header("Authorization", format!("Bearer {key}"))
        .timeout(Duration::from_secs(30))
        .send()
        .await
        .map_err(|e| LF!("Não consegui falar com a NVIDIA: {}", "Couldn't reach NVIDIA: {}", hide(e, &key)))?;
    let status = r.status().as_u16();
    let b = r.bytes().await.map_err(|e| e.to_string())?.to_vec();
    if !(200..300).contains(&status) {
        return Err(nv_error(status, &b, &key));
    }
    let v: Value = serde_json::from_slice(&b).unwrap_or(Value::Null);
    Ok(json!({ "voices": voice_names(&v) }))
}

/// A lista de vozes vem agrupada por idiomas: {"en-US,es-US": {"voices": [...]}}; junta tudo, sem repetir.
fn voice_names(v: &Value) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    let mut push = |s: &str| {
        if !s.is_empty() && !out.iter().any(|x| x == s) {
            out.push(s.to_string());
        }
    };
    if let Some(o) = v.as_object() {
        for g in o.values() {
            for x in g["voices"].as_array().into_iter().flatten() {
                push(x.as_str().unwrap_or(""));
            }
        }
    }
    for x in v["voices"].as_array().into_iter().flatten() {
        push(x.as_str().or_else(|| x["name"].as_str()).unwrap_or(""));
    }
    out
}

/// Transcreve uma fala (WAV 16 kHz mono). `model`: "whisper" (padrão) ou "parakeet".
pub async fn transcribe(app: &App, api: &str, wav: &[u8], lang: &str, model: &str) -> Result<Value, String> {
    if wav.len() < 44 || &wav[..4] != b"RIFF" {
        return Err(L!("Áudio inválido.", "Invalid audio.").into());
    }
    let key = key_of(app, api)?;
    let (fid, lang) = if model == "parakeet" {
        (ASR_PARAKEET, if lang.is_empty() { "pt-BR".to_string() } else { lang.to_string() })
    } else {
        // o Whisper usa o código curto ("pt")
        (ASR_WHISPER, lang.split('-').next().filter(|l| !l.is_empty()).unwrap_or("pt").to_lowercase())
    };
    let (ct, body) = multipart(&[("language", &lang)], Some(("file", "fala.wav", wav)));
    let t0 = std::time::Instant::now();
    let r = app
        .http
        .post(format!("{}/v1/audio/transcriptions", base(fid)))
        .header("Authorization", format!("Bearer {key}"))
        .header("Content-Type", ct)
        .body(body)
        .timeout(Duration::from_secs(60))
        .send()
        .await
        .map_err(|e| LF!("Não consegui falar com a NVIDIA: {}", "Couldn't reach NVIDIA: {}", hide(e, &key)))?;
    let status = r.status().as_u16();
    let b = r.bytes().await.map_err(|e| e.to_string())?.to_vec();
    if !(200..300).contains(&status) {
        return Err(nv_error(status, &b, &key));
    }
    let v: Value = serde_json::from_slice(&b).unwrap_or_else(|_| json!({ "text": String::from_utf8_lossy(&b) }));
    Ok(json!({ "text": transcript_text(&v), "model": model, "ms": t0.elapsed().as_millis() as u64 }))
}

/// O texto da transcrição: {"text"} (estilo OpenAI) ou os resultados do Riva ({"results":[{"alternatives":[{"transcript"}]}]}).
fn transcript_text(v: &Value) -> String {
    if let Some(t) = v["text"].as_str() {
        return t.trim().to_string();
    }
    v["results"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|r| r["alternatives"][0]["transcript"].as_str())
        .collect::<Vec<_>>()
        .join(" ")
        .trim()
        .to_string()
}

/// WAV em data URL, para o navegador tocar.
pub fn data_url(wav: &[u8]) -> String {
    format!("data:audio/wav;base64,{}", base64::engine::general_purpose::STANDARD.encode(wav))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn junta_as_vozes_por_idioma() {
        let v = json!({ "en-US,es-US": { "voices": ["Magpie-Multilingual.EN-US.Aria", "Magpie-Multilingual.ES-US.Diego"] }, "pt-BR": { "voices": ["Magpie-Multilingual.PT-BR.Camila", "Magpie-Multilingual.EN-US.Aria"] } });
        let names = voice_names(&v);
        assert_eq!(names.len(), 3);
        assert!(names.iter().any(|n| n.contains("PT-BR")));
    }

    #[test]
    fn le_a_transcricao_nos_dois_formatos() {
        assert_eq!(transcript_text(&json!({ "text": " olá mundo " })), "olá mundo");
        assert_eq!(transcript_text(&json!({ "results": [{ "alternatives": [{ "transcript": "bom dia" }] }, { "alternatives": [{ "transcript": "tudo bem" }] }] })), "bom dia tudo bem");
    }

    #[test]
    fn pcm_cru_vira_wav() {
        let w = wav_pcm16(&[0, 0, 1, 0], 22050);
        assert_eq!(&w[..4], b"RIFF");
        assert_eq!(w.len(), 48);
        assert_eq!(u32::from_le_bytes([w[24], w[25], w[26], w[27]]), 22050);
    }

    #[test]
    fn multipart_tem_campos_e_arquivo() {
        let (ct, b) = multipart(&[("language", "pt")], Some(("file", "a.wav", b"RIFFxx")));
        let s = String::from_utf8_lossy(&b);
        let boundary = ct.split("boundary=").nth(1).unwrap();
        assert!(s.contains("name=\"language\"\r\n\r\npt"));
        assert!(s.contains("filename=\"a.wav\""));
        assert!(s.ends_with(&format!("--{boundary}--\r\n")));
    }
}
