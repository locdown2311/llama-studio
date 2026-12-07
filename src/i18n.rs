//! Idioma do Studio. Mensagens sem tradução em chinês usam o inglês.
//!
//! Uso: `L!("texto", "text")` escolhe o texto; `LF!("{n} arquivos", "{n} files")` formata no idioma.

use std::sync::atomic::{AtomicU8, Ordering};

const PORTUGUESE: u8 = 0;
const ENGLISH: u8 = 1;
const CHINESE: u8 = 2;
static LANGUAGE: AtomicU8 = AtomicU8::new(PORTUGUESE);

/// Seleciona inglês quando esse é o idioma ou o fallback para mensagens sem chinês.
pub fn en() -> bool {
    LANGUAGE.load(Ordering::Relaxed) != PORTUGUESE
}

pub fn normalize(lang: &str) -> &'static str {
    let lower = lang.trim().to_ascii_lowercase();
    match lower.split('-').next() {
        Some("zh") => "zh-CN",
        Some("en") => "en",
        _ => "pt",
    }
}

pub fn set(lang: &str) {
    let value = match normalize(lang) {
        "zh-CN" => CHINESE,
        "en" => ENGLISH,
        _ => PORTUGUESE,
    };
    LANGUAGE.store(value, Ordering::Relaxed);
}

pub fn code() -> &'static str {
    match LANGUAGE.load(Ordering::Relaxed) {
        CHINESE => "zh-CN",
        ENGLISH => "en",
        _ => "pt",
    }
}

/// Idioma escolhido no instalador (idioma.ini ao lado do executável), para a primeira vez.
pub fn from_installer(app_dir: &std::path::Path) -> Option<String> {
    let t = std::fs::read_to_string(app_dir.join("idioma.ini")).ok()?;
    let v = t.lines().find_map(|l| l.trim().strip_prefix("lang="))?;
    Some(normalize(v).into())
}

#[macro_export]
macro_rules! L {
    ($pt:expr, $en:expr, $zh:expr) => {
        match $crate::i18n::code() {
            "zh-CN" => $zh,
            "en" => $en,
            _ => $pt,
        }
    };
    ($pt:expr, $en:expr) => {
        if $crate::i18n::en() {
            $en
        } else {
            $pt
        }
    };
}

#[macro_export]
macro_rules! LF {
    ($pt:literal, $en:literal $(, $a:expr)* $(,)?) => {
        if $crate::i18n::en() {
            format!($en $(, $a)*)
        } else {
            format!($pt $(, $a)*)
        }
    };
}

#[cfg(test)]
mod t {
    #[test]
    fn escolhe() {
        let n = 3;
        super::set("pt");
        assert_eq!(LF!("{n} arquivos", "{n} files"), "3 arquivos");
        assert_eq!(L!("sim", "yes"), "sim");
        super::set("en-US");
        assert_eq!(LF!("{n} arquivos", "{n} files"), "3 files");
        assert_eq!(L!("sim", "yes"), "yes");
        super::set("zh-Hans");
        assert_eq!(super::code(), "zh-CN");
        assert_eq!(L!("sim", "yes", "是"), "是");
        assert_eq!(L!("sim", "yes"), "yes");
        super::set("pt");
    }
}
