//! Consulta sem cookies, credenciais, scripts ou modelo. Só HTTPS público.
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::time::Duration;

fn fingerprint(text: &str) -> String {
    format!("{:x}", Sha256::digest(text.as_bytes()))
}

fn interpret(mode: &str, html: &str) -> Result<String, String> {
    if mode == "live" {
        // Só aceite evidência do vídeo atual, não de recomendações na página.
        let marker = "\"videoDetails\":";
        if let Some((_, tail)) = html.split_once(marker) {
            let mut stream = serde_json::Deserializer::from_str(tail).into_iter::<Value>();
            if let Some(Ok(v)) = stream.next() {
                if v["isLive"] == true {
                    if let Some(id) = v["videoId"].as_str().filter(|id| !id.is_empty()) {
                        return Ok(fingerprint(id));
                    }
                } else if v["isLive"] == false || v["isUpcoming"] == true {
                    return Ok("offline".into());
                }
            }
        }
        // Sem dados do player, deixa o navegador conferir.
        return Ok("browser".into());
    }
    let (_, text) = crate::web::html_text(html);
    let content = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if content.is_empty() || content.len() < 20 {
        return Err(L!(
            "Página sem texto suficiente. Use o navegador.",
            "Not enough page text. Use the browser."
        )
        .into());
    }
    Ok(fingerprint(&content))
}

async fn read(probe: &Value) -> Result<String, String> {
    let invalid = L!(
        "Use uma URL HTTPS pública sem credenciais.",
        "Use a public HTTPS URL without credentials."
    );
    let mode = probe["mode"].as_str().ok_or(invalid)?;
    let mut url =
        reqwest::Url::parse(probe["url"].as_str().ok_or(invalid)?).map_err(|_| invalid)?;
    if !matches!(mode, "live" | "page")
        || url.scheme() != "https"
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(invalid.into());
    }
    let host = url.domain().ok_or(invalid)?.to_owned();
    if mode == "live" && host != "www.youtube.com" {
        return Err(invalid.into());
    }
    let network = L!(
        "Não foi possível consultar a página. Confira o link e a conexão.",
        "Could not check the page. Check the link and connection."
    );
    let addr = tokio::net::lookup_host((host.as_str(), 443))
        .await
        .map_err(|_| network)?
        .find(|a| match a.ip() {
            std::net::IpAddr::V4(ip) => {
                !ip.is_private()
                    && !ip.is_loopback()
                    && !ip.is_link_local()
                    && !ip.is_documentation()
                    && !ip.is_broadcast()
                    && !ip.is_multicast()
                    && !matches!(
                        ip.octets(),
                        [0 | 240..=255, ..]
                            | [100, 64..=127, ..]
                            | [198, 18 | 19, ..]
                            | [192, 0, 0, ..]
                    )
            }
            _ => false,
        })
        .ok_or(invalid)?;
    let client = reqwest::Client::builder()
        .no_proxy()
        .resolve(&host, addr)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| network)?;
    for _ in 0..4 {
        let mut response = client.get(url.clone()).send().await.map_err(|_| network)?;
        if response.status().is_redirection() {
            let location = response
                .headers()
                .get("location")
                .and_then(|h| h.to_str().ok())
                .ok_or(network)?;
            let next = url.join(location).map_err(|_| invalid)?;
            if next.origin() != url.origin()
                || !next.username().is_empty()
                || next.password().is_some()
            {
                return Err(invalid.into());
            }
            url = next;
            continue;
        }
        if !response.status().is_success() {
            return Err(format!("HTTP {}", response.status()));
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|_| network)? {
            if bytes.len() + chunk.len() > 4 * 1024 * 1024 {
                return Err(L!("Página muito grande.", "Page too large.").into());
            }
            bytes.extend_from_slice(&chunk);
        }
        let html = std::str::from_utf8(&bytes).map_err(|_| network)?;
        if mode == "live" && url.path().ends_with("/streams") && html.contains("ytInitialData") {
            return Ok("offline".into());
        }
        return interpret(mode, html);
    }
    Err(network.into())
}

pub async fn check(probe: &Value) -> Result<String, String> {
    tokio::time::timeout(Duration::from_secs(10), read(probe))
        .await
        .map_err(|_| L!("A consulta demorou demais.", "The check timed out."))?
}

pub(super) fn should_run(value: &str, previous: Option<&str>) -> bool {
    value == "browser" || (value != "offline" && Some(value) != previous)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn signals() {
        let live = interpret(
            "live",
            r#"{"videoDetails":{"videoId":"abc","isLive":true}}"#,
        )
        .unwrap();
        assert!(should_run(&live, None));
        assert!(!should_run(&live, Some(&live)));
        assert!(!should_run("offline", None));
        assert_eq!(interpret("live", "unknown").unwrap(), "browser");
        assert_eq!(
            interpret("page", "<p>this page has plenty of text</p>").unwrap(),
            interpret("page", "<p>this page has   plenty of text</p>").unwrap()
        );
    }
}
