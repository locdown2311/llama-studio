//! Repasse local para o proxy da central (versão nuvem).
//!
//! Na nuvem a saída para a internet passa pelo proxy da central, que exige usuário e senha (`HTTPS_PROXY` com
//! `u<id>:<segredo>@`). O Chromium não usa usuário e senha escritos no endereço do proxy e falha com
//! `ERR_PROXY_AUTH_UNSUPPORTED`. Este repasse escuta só em 127.0.0.1, acrescenta o `Proxy-Authorization` e passa
//! adiante: túneis `CONNECT` (HTTPS) direto, e pedidos `http://` comuns viram um túnel `CONNECT host:80`, porque
//! a central só aceita `CONNECT`.

use base64::Engine;
use std::sync::Arc;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::OnceCell;

struct Upstream {
    addr: String,
    auth: String,
}

static PORT: OnceCell<Option<u16>> = OnceCell::const_new();

fn pct_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Lê o proxy com senha do ambiente; `None` quando não há proxy ou ele não pede senha.
fn upstream_from(raw: &str) -> Option<Upstream> {
    let rest = raw.trim().strip_prefix("http://")?;
    let rest = rest.split('/').next()?;
    let (cred, hostport) = rest.rsplit_once('@')?;
    let (user, pass) = cred.split_once(':')?;
    let addr = if hostport.contains(':') { hostport.to_string() } else { format!("{hostport}:80") };
    let auth = base64::engine::general_purpose::STANDARD.encode(format!("{}:{}", pct_decode(user), pct_decode(pass)));
    Some(Upstream { addr, auth })
}

fn upstream() -> Option<Upstream> {
    let raw = std::env::var("HTTPS_PROXY").or_else(|_| std::env::var("https_proxy")).ok()?;
    upstream_from(&raw)
}

/// A porta do repasse em 127.0.0.1 (abre na primeira chamada). `None` fora da nuvem.
pub async fn port() -> Option<u16> {
    *PORT
        .get_or_init(|| async {
            let up = Arc::new(upstream()?);
            let l = TcpListener::bind("127.0.0.1:0").await.ok()?;
            let p = l.local_addr().ok()?.port();
            tokio::spawn(async move {
                loop {
                    let Ok((s, _)) = l.accept().await else { continue };
                    let up = up.clone();
                    tokio::spawn(async move {
                        let _ = serve(s, &up).await;
                    });
                }
            });
            Some(p)
        })
        .await
}

/// Os hosts que não passam pelo proxy (o mesmo `NO_PROXY` do contêiner), no formato do Chromium.
pub fn bypass_list() -> String {
    let raw = std::env::var("NO_PROXY").or_else(|_| std::env::var("no_proxy")).unwrap_or_default();
    let mut v: Vec<&str> = raw.split(',').map(str::trim).filter(|s| !s.is_empty()).collect();
    v.push("<-loopback>");
    v.join(";")
}

async fn read_head(s: &mut TcpStream, buf: &mut Vec<u8>) -> Option<usize> {
    let mut tmp = [0u8; 4096];
    loop {
        if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            return Some(i + 4);
        }
        if buf.len() > 32 * 1024 {
            return None;
        }
        let n = s.read(&mut tmp).await.ok()?;
        if n == 0 {
            return None;
        }
        buf.extend_from_slice(&tmp[..n]);
    }
}

/// Abre o túnel na central para `target` (host:porta). Devolve a conexão pronta ou a resposta de erro dela.
async fn tunnel(up: &Upstream, target: &str) -> Result<TcpStream, Vec<u8>> {
    let bad = |m: &str| format!("HTTP/1.1 {m}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").into_bytes();
    let mut u = TcpStream::connect(&up.addr).await.map_err(|_| bad("502 Bad Gateway"))?;
    let req = format!("CONNECT {target} HTTP/1.1\r\nHost: {target}\r\nProxy-Authorization: Basic {}\r\n\r\n", up.auth);
    u.write_all(req.as_bytes()).await.map_err(|_| bad("502 Bad Gateway"))?;
    let mut buf = Vec::new();
    let end = read_head(&mut u, &mut buf).await.ok_or_else(|| bad("502 Bad Gateway"))?;
    let status = String::from_utf8_lossy(&buf[..end]);
    if status.split_whitespace().nth(1) == Some("200") {
        Ok(u)
    } else {
        Err(buf[..end].to_vec())
    }
}

async fn serve(mut c: TcpStream, up: &Upstream) -> std::io::Result<()> {
    let mut buf = Vec::new();
    let Some(end) = read_head(&mut c, &mut buf).await else { return Ok(()) };
    let head = String::from_utf8_lossy(&buf[..end]).into_owned();
    let mut lines = head.split("\r\n");
    let first: Vec<&str> = lines.next().unwrap_or("").split_whitespace().collect();
    if first.len() < 3 {
        return Ok(());
    }
    let (method, target, version) = (first[0], first[1], first[2]);
    if method.eq_ignore_ascii_case("CONNECT") {
        let mut u = match tunnel(up, target).await {
            Ok(u) => u,
            Err(resp) => return c.write_all(&resp).await,
        };
        c.write_all(b"HTTP/1.1 200 Connection Established\r\n\r\n").await?;
        if buf.len() > end {
            u.write_all(&buf[end..]).await?;
        }
        tokio::io::copy_bidirectional(&mut c, &mut u).await?;
        return Ok(());
    }
    // pedido comum: http://host[:porta]/caminho
    let Some(rest) = target.strip_prefix("http://") else {
        return c.write_all(b"HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").await;
    };
    let (hostport, path) = match rest.find('/') {
        Some(i) => (&rest[..i], &rest[i..]),
        None => (rest, "/"),
    };
    let target = if hostport.contains(':') { hostport.to_string() } else { format!("{hostport}:80") };
    let mut u = match tunnel(up, &target).await {
        Ok(u) => u,
        Err(resp) => return c.write_all(&resp).await,
    };
    let mut out = format!("{method} {path} {version}\r\n");
    for l in lines.filter(|l| !l.is_empty()) {
        let k = l.split(':').next().unwrap_or("").trim().to_ascii_lowercase();
        if !matches!(k.as_str(), "proxy-connection" | "proxy-authorization" | "connection" | "keep-alive") {
            out.push_str(l);
            out.push_str("\r\n");
        }
    }
    // cada conexão do navegador fica presa a um host: fecha no fim da resposta
    out.push_str("Connection: close\r\n\r\n");
    u.write_all(out.as_bytes()).await?;
    if buf.len() > end {
        u.write_all(&buf[end..]).await?;
    }
    tokio::io::copy_bidirectional(&mut c, &mut u).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_o_proxy_com_senha() {
        let u = upstream_from("http://u7:abc%40def@hub:3128").unwrap();
        assert_eq!(u.addr, "hub:3128");
        assert_eq!(u.auth, base64::engine::general_purpose::STANDARD.encode("u7:abc@def"));
        assert!(upstream_from("http://hub:3128").is_none());
    }

    #[tokio::test]
    async fn repassa_connect_com_senha() {
        // central falsa: confere o cabeçalho e ecoa o que chegar pelo túnel
        let hub = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let hub_addr = hub.local_addr().unwrap();
        tokio::spawn(async move {
            let (mut s, _) = hub.accept().await.unwrap();
            let mut buf = Vec::new();
            let end = read_head(&mut s, &mut buf).await.unwrap();
            let head = String::from_utf8_lossy(&buf[..end]).to_string();
            assert!(head.starts_with("CONNECT example.com:443 "));
            assert!(head.contains(&format!("Proxy-Authorization: Basic {}", base64::engine::general_purpose::STANDARD.encode("u1:s"))));
            s.write_all(b"HTTP/1.1 200 OK\r\n\r\n").await.unwrap();
            let mut b = [0u8; 4];
            s.read_exact(&mut b).await.unwrap();
            s.write_all(&b).await.unwrap();
        });
        let up = Arc::new(upstream_from(&format!("http://u1:s@{hub_addr}")).unwrap());
        let relay = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let relay_addr = relay.local_addr().unwrap();
        tokio::spawn(async move {
            let (s, _) = relay.accept().await.unwrap();
            let _ = serve(s, &up).await;
        });
        let mut c = TcpStream::connect(relay_addr).await.unwrap();
        c.write_all(b"CONNECT example.com:443 HTTP/1.1\r\nHost: example.com:443\r\n\r\n").await.unwrap();
        let mut buf = Vec::new();
        let end = read_head(&mut c, &mut buf).await.unwrap();
        assert!(String::from_utf8_lossy(&buf[..end]).contains(" 200 "));
        c.write_all(b"ping").await.unwrap();
        let mut b = [0u8; 4];
        c.read_exact(&mut b).await.unwrap();
        assert_eq!(&b, b"ping");
    }
}
