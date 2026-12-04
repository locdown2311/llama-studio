//! Fachada da inteligência v1: junta entender + memória num bloco só,
//! pronto para entrar no contexto do modelo antes de agir.
//!
//! O bloco só é emitido quando agrega valor (ver `Analise::vale_bloco`);
//! a rota /api/inteligencia (server.rs) usa a mesma regra.

use crate::app::App;
use crate::entender;
use crate::memoria;

/// Bloco único com o entendimento do pedido + a memória relevante.
/// Vazio quando não agrega valor (saudação, pedido claro sem memória).
#[allow(dead_code)]
pub fn bloco_inteligencia(app: &App, projeto: &str, texto: &str) -> String {
    let analise = entender::analisar(texto);
    let mem = memoria::contexto_para_prompt(app, projeto, texto);
    if !analise.vale_bloco(!mem.is_empty()) {
        return String::new();
    }
    let mut out = analise.resumo();
    if !mem.is_empty() {
        out.push('\n');
        out.push_str(&mem);
    }
    out
}
