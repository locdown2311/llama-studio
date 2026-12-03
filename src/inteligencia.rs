//! Fachada da inteligência v1: junta entender + memória num bloco só,
//! pronto para entrar no contexto do modelo antes de agir.
//!
//! Integração v2: chamar `bloco_inteligencia` no caminho que monta o prompt
//! da conversa (ao lado da memória de fatos que já existe), e ligar
//! `memoria::contexto_para_prompt` ao fim da compactação para registrar
//! episódios. Até lá, os módulos já são usados entre si (`memoria` usa
//! `entender::expandir_busca`, `automacao` usa `entender::dividir_intencoes`)
//! e cobertos por testes unitários.

use crate::app::App;
use crate::entender;
use crate::memoria;

/// Bloco único com o entendimento do pedido + a memória relevante.
#[allow(dead_code)]
pub fn bloco_inteligencia(app: &App, projeto: &str, texto: &str) -> String {
    let analise = entender::analisar(texto);
    let mut out = analise.resumo();
    let mem = memoria::contexto_para_prompt(app, projeto, texto);
    if !mem.is_empty() {
        out.push('\n');
        out.push_str(&mem);
    }
    out
}
