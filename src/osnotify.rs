//! Notificação do Windows (com o som padrão) quando um robô posta algo. Sem dependência nova: um PowerShell
//! escondido mostra o toast. O nome "Llama Studio" aparece porque o studio registra um AppUserModelId próprio
//! em HKCU\Software\Classes\AppUserModelId (vale para apps sem instalador); se isso falhar, o toast sai como
//! "Windows PowerShell". Fora do Windows não faz nada.

use base64::Engine;
use serde_json::{json, Value};

#[cfg(windows)]
const SCRIPT: &str = r#"
$ErrorActionPreference = 'Stop'
$t = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('__T__'))
$b = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('__B__'))
$quiet = '__Q__' -eq '1'
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] > $null
$audio = if ($quiet) { "<audio silent='true'/>" } else { "<audio src='ms-winsoundevent:Notification.Default'/>" }
$x = New-Object Windows.Data.Xml.Dom.XmlDocument
$x.LoadXml("<toast><visual><binding template='ToastGeneric'><text></text><text></text></binding></visual>$audio</toast>")
$n = $x.GetElementsByTagName('text'); $n.Item(0).InnerText = $t; $n.Item(1).InnerText = $b
$toast = [Windows.UI.Notifications.ToastNotification]::new($x)
$id = 'LlamaStudio'
try {
  $k = 'HKCU:\Software\Classes\AppUserModelId\LlamaStudio'
  if (-not (Test-Path $k)) { New-Item -Path $k -Force > $null }
  Set-ItemProperty -Path $k -Name DisplayName -Value 'Llama Studio'
  if ('__I__') { Set-ItemProperty -Path $k -Name IconUri -Value '__I__' }
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($id).Show($toast)
} catch {
  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe').Show($toast)
}
"#;

fn b64(s: &str) -> String {
    base64::engine::general_purpose::STANDARD.encode(s.as_bytes())
}

/// Mostra a notificação. `quiet` = sem som.
pub async fn show(title: &str, body: &str, quiet: bool) -> Value {
    let title: String = title.chars().take(120).collect();
    let body: String = body.chars().take(300).collect();
    #[cfg(windows)]
    {
        // ícone: o .ico ao lado do executável, se existir (o caminho só tem letras de caminho, sem aspas)
        let icon = std::env::current_exe().ok().and_then(|e| e.parent().map(|d| d.join("llama-studio.ico"))).filter(|p| p.exists()).map(|p| p.to_string_lossy().replace('\'', "")).unwrap_or_default();
        let script = SCRIPT.replace("__T__", &b64(&title)).replace("__B__", &b64(&body)).replace("__Q__", if quiet { "1" } else { "0" }).replace("__I__", &icon);
        let enc: Vec<u8> = script.encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
        let mut c = tokio::process::Command::new("powershell.exe");
        c.args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-EncodedCommand", &base64::engine::general_purpose::STANDARD.encode(enc)])
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null());
        c.creation_flags(crate::CREATE_NO_WINDOW);
        return match c.spawn() {
            Ok(_) => json!({ "shown": true }),
            Err(e) => json!({ "shown": false, "error": e.to_string() }),
        };
    }
    #[cfg(not(windows))]
    {
        let _ = (title, body, quiet, b64(""));
        json!({ "shown": false })
    }
}
