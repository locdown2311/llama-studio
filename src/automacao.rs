//! Metas persistentes (`/meta`): um objetivo que sobrevive a fechar o app.
//!
//! Estende o `/meta` que já existe (rodadas + juiz): o plano inicial sai do
//! próprio objetivo, dividido em etapas por `entender::dividir_intencoes`;
//! o estado (rodada, etapas feitas, motivo do travamento) é salvo em
//! `dados/metas/<id>.json` e retomado depois; quando o agente trava — 3
//! rodadas sem avanço ou o mesmo motivo 2 vezes — ele replaneja em vez de
//! repetir o mesmo passo; e a verificação vai além de "o comando saiu 0":
//! confere arquivo e conteúdo. Sem dependência nova.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;

use crate::app::App;
use crate::entender;

/// Limite de rodadas por meta (o mesmo padrão do `/meta` atual).
#[allow(dead_code)] // ligado ao /meta na v2 parte 2
pub const MAX_RODADAS: u32 = 30;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub enum StatusMeta {
    Ativa,
    Concluida,
    Travada,
    Cancelada,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Etapa {
    pub titulo: String,
    pub feita: bool,
    /// Como conferir esta etapa (ex.: "arquivo: out/site/index.html").
    #[serde(default)]
    pub verificacao: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Meta {
    pub id: String,
    pub objetivo: String,
    pub plano: Vec<Etapa>,
    pub rodada: u32,
    pub tentativas_sem_avanco: u32,
    pub ultimo_motivo: String,
    pub vezes_mesmo_motivo: u32,
    pub status: StatusMeta,
}

#[allow(dead_code)] // métodos usados pelo /meta na v2 parte 2
impl Meta {
    /// Meta nova: o plano inicial são as intenções do objetivo
    /// ("criar o site e depois publicar" vira 2 etapas).
    pub fn nova(id: &str, objetivo: &str) -> Meta {
        let mut plano: Vec<Etapa> = entender::dividir_intencoes(objetivo)
            .into_iter()
            .map(|t| Etapa { titulo: t, feita: false, verificacao: String::new() })
            .collect();
        if plano.is_empty() {
            plano.push(Etapa { titulo: objetivo.trim().to_string(), feita: false, verificacao: String::new() });
        }
        Meta {
            id: id.to_string(),
            objetivo: objetivo.trim().to_string(),
            plano,
            rodada: 0,
            tentativas_sem_avanco: 0,
            ultimo_motivo: String::new(),
            vezes_mesmo_motivo: 0,
            status: StatusMeta::Ativa,
        }
    }

    pub fn proxima_etapa(&self) -> Option<&Etapa> {
        self.plano.iter().find(|e| !e.feita)
    }

    pub fn concluir_etapa(&mut self, titulo: &str) -> bool {
        if let Some(e) = self.plano.iter_mut().find(|e| !e.feita && e.titulo == titulo) {
            e.feita = true;
            true
        } else {
            false
        }
    }

    pub fn concluida(&self) -> bool {
        !self.plano.is_empty() && self.plano.iter().all(|e| e.feita)
    }

    /// É hora de replanejar? 3 rodadas sem avanço ou o mesmo motivo 2 vezes.
    pub fn precisa_replanejar(&self) -> bool {
        self.status == StatusMeta::Ativa && (self.tentativas_sem_avanco >= 3 || self.vezes_mesmo_motivo >= 2)
    }

    /// Registra o fim de uma rodada. Devolve true quando é hora de replanejar
    /// em vez de repetir o mesmo passo. Avanço zera os contadores.
    pub fn registrar_rodada(&mut self, avancou: bool, motivo: &str) -> bool {
        self.rodada += 1;
        if avancou {
            self.tentativas_sem_avanco = 0;
            self.vezes_mesmo_motivo = 0;
            self.ultimo_motivo.clear();
        } else if motivo == self.ultimo_motivo && !motivo.is_empty() {
            self.tentativas_sem_avanco += 1;
            self.vezes_mesmo_motivo += 1;
        } else {
            self.tentativas_sem_avanco += 1;
            self.vezes_mesmo_motivo = 1;
            self.ultimo_motivo = motivo.to_string();
        }
        if self.concluida() {
            self.status = StatusMeta::Concluida;
        }
        self.precisa_replanejar()
    }

    /// Replaneja mantendo o que já foi feito e zerando os contadores de
    /// travamento. O restante do plano antigo é substituído pelo novo.
    pub fn replanejar(&mut self, novas_etapas: Vec<String>) {
        let mut plano: Vec<Etapa> = self.plano.iter().filter(|e| e.feita).cloned().collect();
        for t in novas_etapas {
            let t = t.trim();
            if !t.is_empty() && !plano.iter().any(|e| e.titulo == t) {
                plano.push(Etapa { titulo: t.to_string(), feita: false, verificacao: String::new() });
            }
        }
        self.plano = plano;
        self.tentativas_sem_avanco = 0;
        self.vezes_mesmo_motivo = 0;
        self.ultimo_motivo.clear();
        if self.concluida() {
            self.status = StatusMeta::Concluida;
        }
    }

    /// Linha de progresso para a faixa da meta na interface.
    pub fn resumo(&self) -> String {
        let feitas = self.plano.iter().filter(|e| e.feita).count();
        format!(
            "Meta '{}': rodada {}/{} · {}/{} etapas · status {:?} · próximo: {}",
            self.objetivo,
            self.rodada,
            MAX_RODADAS,
            feitas,
            self.plano.len(),
            self.status,
            self.proxima_etapa().map(|e| e.titulo.as_str()).unwrap_or("—")
        )
    }
}

/// Verificação além do código de saída: o arquivo esperado existe?
#[allow(dead_code)] // verificação da meta, v2 parte 2
pub fn verificar_arquivo_existe(caminho: &str) -> bool {
    std::path::Path::new(caminho).is_file()
}

/// Verificação além do código de saída: o arquivo contém o trecho esperado?
/// Erro de leitura volta como `Err` (não é "não achou", é "não consegui ver").
#[allow(dead_code)] // verificação da meta, v2 parte 2
pub fn verificar_conteudo(caminho: &str, trecho: &str) -> Result<bool, String> {
    let texto = std::fs::read_to_string(caminho).map_err(|e| e.to_string())?;
    Ok(texto.contains(trecho))
}

fn safe_id(id: &str) -> Option<String> {
    let ok = !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    ok.then(|| id.to_string())
}

/// Integração v2 (persistência): o arquivo da meta. Hoje o estado em memória
/// já é usado pelos testes; ligar `carregar`/`salvar` ao loop do `/meta` é o
/// próximo passo, para a meta sobreviver a fechar o app.
#[allow(dead_code)]
pub fn arquivo(app: &App, id: &str) -> PathBuf {
    app.root.join("metas").join(format!("{}.json", safe_id(id).unwrap_or_else(|| "meta".to_string())))
}

#[allow(dead_code)]
pub fn carregar(app: &App, id: &str) -> Option<Meta> {
    std::fs::read(arquivo(app, id)).ok().and_then(|b| serde_json::from_slice(&b).ok())
}

#[allow(dead_code)]
pub fn salvar(app: &App, meta: &Meta) {
    if let Some(p) = arquivo(app, &meta.id).parent() {
        let _ = std::fs::create_dir_all(p);
    }
    if let Ok(b) = serde_json::to_vec(meta) {
        let _ = std::fs::write(arquivo(app, &meta.id), b);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nova_meta_vira_etapas_do_objetivo() {
        let m = Meta::nova("m1", "criar o site e depois publicar");
        assert_eq!(m.plano.len(), 2);
        assert_eq!(m.proxima_etapa().unwrap().titulo, "criar o site");
    }

    #[test]
    fn mesmo_motivo_duas_vezes_pede_replanejamento() {
        let mut m = Meta::nova("m1", "fazer deploy");
        assert!(!m.registrar_rodada(false, "teste falhou"));
        assert!(m.registrar_rodada(false, "teste falhou"));
        assert!(m.precisa_replanejar());
    }

    #[test]
    fn avancar_zera_o_travamento() {
        let mut m = Meta::nova("m1", "fazer deploy");
        m.registrar_rodada(false, "teste falhou");
        assert!(!m.registrar_rodada(true, ""));
        assert_eq!(m.tentativas_sem_avanco, 0);
        assert_eq!(m.vezes_mesmo_motivo, 0);
    }

    #[test]
    fn replanejar_mantem_o_que_foi_feito() {
        let mut m = Meta::nova("m1", "criar o site e depois publicar");
        assert!(m.concluir_etapa("criar o site"));
        m.replanejar(vec!["publicar".into(), "avisar o time".into()]);
        assert_eq!(m.plano.len(), 3);
        assert!(m.plano[0].feita);
        assert_eq!(m.proxima_etapa().unwrap().titulo, "publicar");
    }

    #[test]
    fn verificar_arquivo_e_conteudo() {
        let p = std::env::temp_dir().join("llama-studio-inteligencia-teste.txt");
        std::fs::write(&p, "ola mundo\nsegunda linha\n").unwrap();
        let caminho = p.to_str().unwrap();
        assert!(verificar_arquivo_existe(caminho));
        assert_eq!(verificar_conteudo(caminho, "segunda linha"), Ok(true));
        assert_eq!(verificar_conteudo(caminho, "inexistente"), Ok(false));
        assert!(verificar_conteudo("/caminho/que/nao/existe.txt", "x").is_err());
        let _ = std::fs::remove_file(&p);
    }
}
