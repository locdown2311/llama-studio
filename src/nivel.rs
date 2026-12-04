//! Nível do usuário (iniciante / intermediário / avançado), inferido do
//! comportamento e guardado em `dados/memoria/nivel.json` (global: o nível
//! é do usuário, não do projeto).
//!
//! Sinais: perguntas de explicação ("o que é", "como funciona") puxam para
//! iniciante; edição de código, comandos, robôs, metas e coordenação puxam
//! para avançado. O nível sobe com evidência acumulada e desce devagar
//! (histerese: os patamares de descida ficam 3 pontos abaixo dos de subida,
//! e cada reavaliação move no máximo um nível). Uma escolha manual em
//! Configurações sempre vence a inferência.
//!
//! O nível NÃO vai para o prompt de sistema: no máximo chega ao modelo
//! como uma linha na nota por mensagem (`inteligenciaNote`), pela rota
//! /api/inteligencia.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;

use crate::app::App;
use crate::entender;
use crate::memoria;

/// Pontos para subir de nível; para descer, o patamar é 3 pontos abaixo.
const SUBIR_INTERMEDIARIO: i32 = 5;
const SUBIR_AVANCADO: i32 = 12;
const DESCER_INTERMEDIARIO: i32 = 9; // avançado -> intermediário
const DESCER_INICIANTE: i32 = 2; // intermediário -> iniciante
const PONTOS_MIN: i32 = -20;
const PONTOS_MAX: i32 = 30;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Nivel {
    Iniciante,
    Intermediario,
    Avancado,
}

impl Nivel {
    pub fn nome(self) -> &'static str {
        match self {
            Nivel::Iniciante => "iniciante",
            Nivel::Intermediario => "intermediario",
            Nivel::Avancado => "avancado",
        }
    }

    pub fn de_nome(s: &str) -> Option<Nivel> {
        match s {
            "iniciante" => Some(Nivel::Iniciante),
            "intermediario" | "intermediário" => Some(Nivel::Intermediario),
            "avancado" | "avançado" => Some(Nivel::Avancado),
            _ => None,
        }
    }
}

/// Um comportamento observável do usuário (texto do pedido ou ação na
/// interface). O peso é o quanto ele move os pontos.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Sinal {
    /// Pergunta de conceito ("o que é", "como funciona"): puxa para iniciante.
    Explicacao,
    /// Pedido que edita/cria arquivos ou código: puxa para avançado.
    EdicaoCodigo,
    /// Rodar comandos/testes: puxa para avançado.
    Comando,
    /// Criou um robô: puxa para avançado.
    Robo,
    /// Começou uma meta (/meta): puxa para avançado.
    Meta,
    /// Começou uma coordenação (/coordenar): puxa para avançado.
    Coordenacao,
    /// Corrigiu o agente (editou a mensagem): puxa para avançado.
    Correcao,
}

impl Sinal {
    pub fn de_nome(s: &str) -> Option<Sinal> {
        match s {
            "explicacao" | "explicação" => Some(Sinal::Explicacao),
            "edicao_codigo" | "edicao-codigo" | "codigo" | "código" => Some(Sinal::EdicaoCodigo),
            "comando" => Some(Sinal::Comando),
            "robo" | "robô" => Some(Sinal::Robo),
            "meta" => Some(Sinal::Meta),
            "coordenacao" | "coordenação" => Some(Sinal::Coordenacao),
            "correcao" | "correção" => Some(Sinal::Correcao),
            _ => None,
        }
    }

    /// (pontos, conta como sinal avançado?)
    fn peso(self) -> (i32, bool) {
        match self {
            Sinal::Explicacao => (-1, false),
            Sinal::EdicaoCodigo => (2, true),
            Sinal::Comando => (2, true),
            Sinal::Robo => (3, true),
            Sinal::Meta => (2, true),
            Sinal::Coordenacao => (3, true),
            Sinal::Correcao => (1, true),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct NivelEstado {
    /// Pontos líquidos (avançado − básico), com teto e piso.
    pub pontos: i32,
    /// Quantos sinais avançados já foram registrados (diagnóstico).
    pub avancados: u32,
    /// Quantos sinais de iniciante já foram registrados (diagnóstico).
    pub basicos: u32,
    /// Nível inferido atual.
    pub nivel: Nivel,
    /// Escolha manual (Configurações); quando existe, vence a inferência.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub manual: Option<Nivel>,
    pub atualizado_em: u64,
}

impl Default for NivelEstado {
    fn default() -> Self {
        NivelEstado { pontos: 0, avancados: 0, basicos: 0, nivel: Nivel::Iniciante, manual: None, atualizado_em: 0 }
    }
}

impl NivelEstado {
    /// Nível que vale: o manual, se existir; senão o inferido.
    pub fn efetivo(&self) -> Nivel {
        self.manual.unwrap_or(self.nivel)
    }

    /// Nível inferido pelos pontos, com histerese e no máximo um nível por
    /// reavaliação (nunca despenca dois níveis de uma vez).
    fn inferido(&self) -> Nivel {
        match self.nivel {
            Nivel::Iniciante => {
                if self.pontos >= SUBIR_INTERMEDIARIO {
                    Nivel::Intermediario
                } else {
                    Nivel::Iniciante
                }
            }
            Nivel::Intermediario => {
                if self.pontos >= SUBIR_AVANCADO {
                    Nivel::Avancado
                } else if self.pontos <= DESCER_INICIANTE {
                    Nivel::Iniciante
                } else {
                    Nivel::Intermediario
                }
            }
            Nivel::Avancado => {
                if self.pontos <= DESCER_INTERMEDIARIO {
                    Nivel::Intermediario
                } else {
                    Nivel::Avancado
                }
            }
        }
    }

    /// Registra um sinal. Devolve true quando o nível inferido mudou.
    pub fn registrar(&mut self, sinal: Sinal) -> bool {
        let (peso, avancado) = sinal.peso();
        self.pontos = (self.pontos + peso).clamp(PONTOS_MIN, PONTOS_MAX);
        if avancado {
            self.avancados += 1;
        } else {
            self.basicos += 1;
        }
        let novo = self.inferido();
        let mudou = novo != self.nivel;
        self.nivel = novo;
        self.atualizado_em = memoria::agora();
        mudou
    }
}

/// Pergunta de conceito no começo do pedido ("o que é", "como funciona"...).
const PERGUNTA_CONCEITO_INICIO: &[&str] = &[
    "o que e",
    "o que sao",
    "o que significa",
    "como funciona",
    "por que",
    "porque",
    "qual a diferenca",
    "what is",
    "what are",
    "how does",
    "why",
    "what s the difference",
];
/// As mesmas, no meio do pedido — menos "por que"/"porque", que no meio
/// vira "because" ("não roda porque falta X") e não é pergunta.
const PERGUNTA_CONCEITO_MEIO: &[&str] = &[
    "o que e",
    "o que sao",
    "o que significa",
    "qual a diferenca",
    "what is",
    "what are",
    "how does",
    "what s the difference",
];

/// Sinais que o texto do pedido já revela (a partir da análise pronta).
/// Um pedido pode dar mais de um sinal; saudação e conversa fiada não dão
/// nenhum. Um pedido de explicação de algo concreto ("explique o que tem
/// na pasta") não conta como dúvida de conceito: é uma tarefa.
pub fn sinais_da_analise(a: &entender::Analise) -> Vec<Sinal> {
    let mut out: Vec<Sinal> = vec![];
    let n = &a.normalizada;
    let pergunta_conceito = PERGUNTA_CONCEITO_INICIO.iter().any(|p| n.starts_with(p))
        || PERGUNTA_CONCEITO_MEIO.iter().any(|p| n.contains(&format!(" {p}")))
        || n.contains("me explica")
        || n.contains("me explique");
    if pergunta_conceito {
        out.push(Sinal::Explicacao);
    }
    // edição/criação de arquivos ou código
    if a.grupos.iter().any(|g| g == "edit" || g == "write") {
        out.push(Sinal::EdicaoCodigo);
    }
    // comandos (rodar, testar, executar)
    if a.grupos.iter().any(|g| g == "shell") || a.verbos.iter().any(|v| v == "executar") {
        out.push(Sinal::Comando);
    }
    out
}

/// Linha curta para a nota por mensagem: diz ao modelo como tratar o
/// usuário. Vazia para intermediário (o comportamento padrão já serve).
/// Nunca vai para o prompt de sistema.
pub fn dica_nivel(nivel: Nivel, lang: &str) -> String {
    let en = lang == "en";
    match nivel {
        Nivel::Iniciante => {
            if en {
                "- user level: beginner (explain simply, without jargon; if anything is unclear, ask before acting)\n".to_string()
            } else {
                "- nível do usuário: iniciante (explique de forma simples, sem jargão; se algo não estiver claro, pergunte antes de agir)\n".to_string()
            }
        }
        Nivel::Avancado => {
            if en {
                "- user level: advanced (be direct and don't explain the basics; only ask if truly blocking)\n".to_string()
            } else {
                "- nível do usuário: avançado (seja direto e não explique o básico; só pergunte se for realmente bloqueante)\n".to_string()
            }
        }
        Nivel::Intermediario => String::new(),
    }
}

pub fn arquivo(app: &App) -> PathBuf {
    app.root.join("memoria").join("nivel.json")
}

pub fn carregar(app: &App) -> NivelEstado {
    std::fs::read(arquivo(app)).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

pub fn salvar(app: &App, estado: &NivelEstado) {
    if let Some(p) = arquivo(app).parent() {
        let _ = std::fs::create_dir_all(p);
    }
    if let Ok(b) = serde_json::to_vec(estado) {
        let _ = std::fs::write(arquivo(app), b);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::entender;

    fn estado() -> NivelEstado {
        NivelEstado::default()
    }

    #[test]
    fn sobe_com_evidencia_acumulada() {
        let mut e = estado();
        assert!(!e.registrar(Sinal::EdicaoCodigo)); // 2 pontos: ainda iniciante
        assert!(!e.registrar(Sinal::EdicaoCodigo)); // 4 pontos
        assert!(e.registrar(Sinal::EdicaoCodigo)); // 6 pontos -> intermediário
        assert_eq!(e.nivel, Nivel::Intermediario);
        assert_eq!(e.pontos, 6);
    }

    #[test]
    fn avancado_exige_mais_evidencia() {
        let mut e = estado();
        for _ in 0..5 {
            e.registrar(Sinal::EdicaoCodigo);
        }
        assert_eq!(e.pontos, 10);
        assert_eq!(e.nivel, Nivel::Intermediario);
        assert!(e.registrar(Sinal::EdicaoCodigo));
        assert_eq!(e.pontos, 12);
        assert_eq!(e.nivel, Nivel::Avancado);
    }

    #[test]
    fn histerese_na_descida() {
        let mut e = estado();
        for _ in 0..6 {
            e.registrar(Sinal::EdicaoCodigo);
        }
        assert_eq!(e.nivel, Nivel::Avancado);
        // 11 e 10 pontos: ainda avançado (só desce com 9 ou menos)
        e.registrar(Sinal::Explicacao);
        assert_eq!(e.nivel, Nivel::Avancado);
        e.registrar(Sinal::Explicacao);
        assert_eq!(e.nivel, Nivel::Avancado);
        e.registrar(Sinal::Explicacao);
        assert_eq!(e.nivel, Nivel::Intermediario);
        // de intermediário só volta a iniciante com 2 ou menos (não com 4)
        for _ in 0..5 {
            e.registrar(Sinal::Explicacao);
        }
        assert_eq!(e.pontos, 4);
        assert_eq!(e.nivel, Nivel::Intermediario);
        e.registrar(Sinal::Explicacao);
        e.registrar(Sinal::Explicacao);
        assert_eq!(e.pontos, 2);
        assert_eq!(e.nivel, Nivel::Iniciante);
    }

    #[test]
    fn desce_no_maximo_um_nivel_por_vez() {
        let mut e = NivelEstado { pontos: -19, nivel: Nivel::Avancado, ..NivelEstado::default() };
        e.registrar(Sinal::Explicacao); // pontos -20, mas de avançado só cai um nível
        assert_eq!(e.nivel, Nivel::Intermediario);
    }

    #[test]
    fn manual_vence_a_inferencia() {
        let mut e = estado();
        e.manual = Some(Nivel::Avancado);
        assert_eq!(e.efetivo(), Nivel::Avancado);
        e.manual = Some(Nivel::Iniciante);
        for _ in 0..6 {
            e.registrar(Sinal::EdicaoCodigo);
        }
        assert_eq!(e.nivel, Nivel::Avancado); // o inferido subiu...
        assert_eq!(e.efetivo(), Nivel::Iniciante); // ...mas vale o manual
        e.manual = None;
        assert_eq!(e.efetivo(), Nivel::Avancado);
    }

    #[test]
    fn pontos_tem_teto_e_piso() {
        let mut e = estado();
        for _ in 0..20 {
            e.registrar(Sinal::EdicaoCodigo);
        }
        assert_eq!(e.pontos, PONTOS_MAX);
        for _ in 0..60 {
            e.registrar(Sinal::Explicacao);
        }
        assert_eq!(e.pontos, PONTOS_MIN);
    }

    #[test]
    fn sinais_da_analise_casos() {
        let a = entender::analisar("o que é um webhook?");
        assert_eq!(sinais_da_analise(&a), vec![Sinal::Explicacao]);
        let a = entender::analisar("renomeie a variavel contador para total no arquivo app.py");
        assert_eq!(sinais_da_analise(&a), vec![Sinal::EdicaoCodigo]);
        let a = entender::analisar("rode os testes");
        assert_eq!(sinais_da_analise(&a), vec![Sinal::Comando]);
        let a = entender::analisar("olá, tudo bem?");
        assert!(sinais_da_analise(&a).is_empty());
        // pedido de explicação de algo concreto é tarefa, não dúvida de conceito
        let a = entender::analisar("explique o que tem na pasta de trabalho");
        assert!(!sinais_da_analise(&a).contains(&Sinal::Explicacao));
    }

    #[test]
    fn dica_nivel_por_idioma() {
        assert!(dica_nivel(Nivel::Iniciante, "pt").contains("iniciante"));
        assert!(dica_nivel(Nivel::Avancado, "en").contains("advanced"));
        assert!(dica_nivel(Nivel::Intermediario, "pt").is_empty());
        assert!(dica_nivel(Nivel::Intermediario, "en").is_empty());
    }

    #[test]
    fn nomes_vao_e_voltam() {
        for n in [Nivel::Iniciante, Nivel::Intermediario, Nivel::Avancado] {
            assert_eq!(Nivel::de_nome(n.nome()), Some(n));
        }
        assert_eq!(Nivel::de_nome("x"), None);
        assert_eq!(Sinal::de_nome("robo"), Some(Sinal::Robo));
        assert_eq!(Sinal::de_nome("x"), None);
    }
}
