//! Entender o pedido antes de agir.
//!
//! Normaliza prompts em PT/EN, corrige erros de digitação, separa
//! multi-intenções, detecta negação e aponta o que falta para agir.
//! Puro e sem dependências novas: roda em milissegundos, sem gastar tokens.
//! As mesmas regras de dobra de acento e radical curto da base de
//! conhecimento (`kb.rs`) são usadas aqui, para "configuração" casar com
//! "configurar" tanto na busca quanto no entendimento.

/// Dobra um caractere para a forma sem acento e minúscula.
pub fn fold_char(c: char) -> Option<char> {
    let c = c.to_lowercase().next().unwrap_or(c);
    Some(match c {
        'á' | 'à' | 'â' | 'ã' | 'ä' => 'a',
        'é' | 'è' | 'ê' | 'ë' => 'e',
        'í' | 'ì' | 'î' | 'ï' => 'i',
        'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o',
        'ú' | 'ù' | 'û' | 'ü' => 'u',
        'ç' => 'c',
        'ñ' => 'n',
        c if c.is_alphanumeric() => c,
        _ => return None,
    })
}

/// Texto normalizado: minúsculo, sem acento, só letras/números/espaços.
pub fn normalizar(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut espaco = false;
    for c in s.chars() {
        match fold_char(c) {
            Some(c) => {
                out.push(c);
                espaco = false;
            }
            None => {
                if !espaco && !out.is_empty() {
                    out.push(' ');
                    espaco = true;
                }
            }
        }
    }
    out.trim_end().to_string()
}

/// Radical curto (7 letras), igual ao da base de conhecimento.
pub fn radical(palavra: &str) -> String {
    normalizar(palavra).chars().take(7).collect()
}

const STOP: &[&str] = &[
    "de", "da", "do", "das", "dos", "e", "o", "a", "os", "as", "um", "uma", "em", "no", "na", "nos", "nas", "por", "para", "com", "que", "se", "ao", "aos", "ou", "como", "mais", "mas", "sao", "foi", "ser", "ter", "eu", "voce", "vc", "me", "mim", "isso", "isto", "la", "aqui", "ali", "ja", "ainda", "so", "pra", "pro", "pelo", "pela", "pelos", "pelas", "seu", "sua", "seus", "suas", "meu", "minha", "esse", "essa", "este", "esta", "the", "of", "and", "to", "in", "is", "it", "for", "on", "with", "as", "by", "an", "be", "this", "that", "are", "or", "at", "from",
];

/// Termos significativos do texto, sem stopwords, com radical curto.
pub fn termos(s: &str) -> Vec<String> {
    normalizar(s)
        .split_whitespace()
        .filter(|w| w.chars().count() >= 2 && !STOP.contains(w))
        .map(radical)
        .collect()
}

/// Vocabulário conhecido para corrigir typos: verbos, substantivos comuns e
/// nomes de ferramentas/conceitos do studio, em português normalizado.
pub const VOCABULARIO: &[&str] = &[
    "criar", "fazer", "gerar", "montar", "escrever", "corrigir", "consertar", "arrumar", "resolver", "procurar", "buscar", "pesquisar", "achar", "encontrar", "apagar", "remover", "deletar", "excluir", "ler", "abrir", "mostrar", "rodar", "executar", "testar", "iniciar", "baixar", "instalar", "enviar", "mandar", "explicar", "resumir", "organizar", "investigar", "analisar", "arquivo", "pasta", "projeto", "modelo", "conversa", "codigo", "funcao", "configuracao", "configurar", "memoria", "erro", "falha", "problema", "video", "imagem", "email", "navegador", "internet", "computador", "tela", "janela", "dados", "teste", "documento", "relatorio", "versao", "repositorio", "deploy", "servidor", "renomear", "mover", "copiar", "colar", "salvar", "editar", "listar", "trocar", "substituir", "adicionar", "atualizar", "importar", "exportar", "mudar", "ajudar", "fechar", "desfazer", "rename", "move", "copy", "paste", "save", "edit", "list", "change", "replace", "add", "update", "import", "export", "close", "help", "undo",
];

const SINONIMOS: &[(&str, &[&str])] = &[
    ("criar", &["fazer", "gerar", "montar", "escrever"]),
    ("fazer", &["criar", "gerar", "montar"]),
    ("corrigir", &["consertar", "arrumar", "resolver"]),
    ("consertar", &["corrigir", "arrumar", "resolver"]),
    ("procurar", &["buscar", "pesquisar", "achar", "encontrar"]),
    ("buscar", &["procurar", "pesquisar", "achar"]),
    ("apagar", &["remover", "deletar", "excluir"]),
    ("remover", &["apagar", "deletar", "excluir"]),
    ("ler", &["abrir", "mostrar", "exibir"]),
    ("rodar", &["executar", "testar", "iniciar"]),
    ("executar", &["rodar", "testar"]),
    ("erro", &["falha", "bug", "problema"]),
    ("arquivo", &["ficheiro"]),
    ("pasta", &["diretorio"]),
];

/// Sinônimos de um termo (radicalizados), para expandir buscas.
pub fn sinonimos(termo: &str) -> Vec<String> {
    let n = normalizar(termo);
    for (chave, lista) in SINONIMOS {
        if *chave == n {
            return lista.iter().map(|s| radical(s)).collect();
        }
    }
    vec![]
}

fn distancia(a: &str, b: &str) -> usize {
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    let mut cur = vec![0; b.len() + 1];
    for i in 1..=a.len() {
        cur[0] = i;
        for j in 1..=b.len() {
            let custo = usize::from(a[i - 1] != b[j - 1]);
            cur[j] = (prev[j] + 1).min(cur[j - 1] + 1).min(prev[j - 1] + custo);
        }
        std::mem::swap(&mut prev, &mut cur);
    }
    prev[b.len()]
}

/// Corrige um termo com erro de digitação contra um vocabulário conhecido.
/// Só corrige quando há um candidato claramente próximo (distância 1,
/// ou 2 para palavras com 7+ letras); senão devolve `None` e o termo segue
/// como está, em vez de adivinhar errado.
pub fn corrigir_termo(termo: &str, vocabulario: &[&str]) -> Option<String> {
    let t = normalizar(termo);
    if t.chars().count() < 4 || vocabulario.contains(&t.as_str()) {
        return None;
    }
    let limite = if t.chars().count() >= 7 { 2 } else { 1 };
    let mut melhor: Option<(&str, usize)> = None;
    for v in vocabulario {
        let d = distancia(&t, v);
        if d == 0 || d > limite {
            continue;
        }
        if melhor.map_or(true, |(_, md)| d < md) {
            melhor = Some((v, d));
        }
    }
    melhor.map(|(v, _)| v.to_string())
}

/// Termos da consulta expandidos com sinônimos e correção de typos, para a
/// busca achar mesmo quando o usuário escreveu diferente do documento.
pub fn expandir_busca(consulta: &str) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    for w in normalizar(consulta).split_whitespace() {
        if w.chars().count() < 2 || STOP.contains(&w) {
            continue;
        }
        let r = radical(w);
        if !out.contains(&r) {
            out.push(r);
        }
        for s in sinonimos(w) {
            if !out.contains(&s) {
                out.push(s);
            }
        }
        if let Some(c) = corrigir_termo(w, VOCABULARIO) {
            let rc = radical(&c);
            if !out.contains(&rc) {
                out.push(rc);
            }
        }
    }
    out.truncate(12);
    out
}

/// (forma do verbo no pedido, intenção, grupos de ferramentas sugeridos).
/// Inclui infinitivo e imperativo/presente ("crie", "corrija", "rode"),
/// que é como o usuário de fato escreve.
const VERBOS: &[(&str, &str, &str)] = &[
    ("criar", "criar", "write, edit"),
    ("crie", "criar", "write, edit"),
    ("fazer", "criar", "write, edit"),
    ("faz", "criar", "write, edit"),
    ("faca", "criar", "write, edit"),
    ("gerar", "criar", "write, edit"),
    ("gere", "criar", "write, edit"),
    ("escrever", "criar", "write, edit"),
    ("escreva", "criar", "write, edit"),
    ("montar", "criar", "write, edit"),
    ("corrigir", "corrigir", "read, edit, shell"),
    ("corrija", "corrigir", "read, edit, shell"),
    ("consertar", "corrigir", "read, edit, shell"),
    ("conserte", "corrigir", "read, edit, shell"),
    ("arrumar", "corrigir", "read, edit, shell"),
    ("arrume", "corrigir", "read, edit, shell"),
    ("resolver", "corrigir", "read, edit, shell"),
    ("resolva", "corrigir", "read, edit, shell"),
    ("procurar", "procurar", "read, kb"),
    ("procure", "procurar", "read, kb"),
    ("buscar", "procurar", "read, kb, web"),
    ("busque", "procurar", "read, kb, web"),
    ("pesquisar", "procurar", "read, kb, web"),
    ("pesquise", "procurar", "read, kb, web"),
    ("achar", "procurar", "read, kb"),
    ("encontrar", "procurar", "read, kb"),
    ("ler", "ler", "read"),
    ("leia", "ler", "read"),
    ("abrir", "ler", "read, browser, computer"),
    ("abra", "ler", "read, browser, computer"),
    ("mostrar", "ler", "read"),
    ("mostre", "ler", "read"),
    ("rodar", "executar", "shell"),
    ("rode", "executar", "shell"),
    ("executar", "executar", "shell, code"),
    ("execute", "executar", "shell, code"),
    ("testar", "executar", "shell"),
    ("teste", "executar", "shell"),
    ("iniciar", "executar", "shell"),
    ("apagar", "apagar", "write"),
    ("apague", "apagar", "write"),
    ("remover", "apagar", "write"),
    ("remova", "apagar", "write"),
    ("deletar", "apagar", "write"),
    ("excluir", "apagar", "write"),
    ("baixar", "baixar", "web, shell"),
    ("baixe", "baixar", "web, shell"),
    ("instalar", "baixar", "shell"),
    ("instale", "baixar", "shell"),
    ("enviar", "enviar", "email"),
    ("envie", "enviar", "email"),
    ("explicar", "explicar", "read, kb"),
    ("explique", "explicar", "read, kb"),
    ("resumir", "explicar", "read, kb"),
    ("resuma", "explicar", "read, kb"),
    ("organizar", "organizar", "read, write"),
    ("organize", "organizar", "read, write"),
    ("investigar", "investigar", "read, explore"),
    ("investigue", "investigar", "read, explore"),
    ("analisar", "investigar", "read, explore"),
    ("analise", "investigar", "read, explore"),
    ("renomear", "renomear", "read, edit"),
    ("renomeie", "renomear", "read, edit"),
    ("rename", "renomear", "read, edit"),
    ("mover", "mover", "read, write"),
    ("mova", "mover", "read, write"),
    ("move", "mover", "read, write"),
    ("copiar", "copiar", "read, write"),
    ("copie", "copiar", "read, write"),
    ("copy", "copiar", "read, write"),
    ("colar", "copiar", "read, write"),
    ("cole", "copiar", "read, write"),
    ("paste", "copiar", "read, write"),
    ("salvar", "salvar", "write"),
    ("salve", "salvar", "write"),
    ("save", "salvar", "write"),
    ("editar", "editar", "read, edit"),
    ("edite", "editar", "read, edit"),
    ("edit", "editar", "read, edit"),
    ("listar", "listar", "read"),
    ("liste", "listar", "read"),
    ("list", "listar", "read"),
    ("trocar", "trocar", "read, edit"),
    ("troque", "trocar", "read, edit"),
    ("change", "trocar", "read, edit"),
    ("substituir", "trocar", "read, edit"),
    ("substitua", "trocar", "read, edit"),
    ("replace", "trocar", "read, edit"),
    ("adicionar", "criar", "write, edit"),
    ("adicione", "criar", "write, edit"),
    ("add", "criar", "write, edit"),
    ("atualizar", "editar", "read, edit"),
    ("atualize", "editar", "read, edit"),
    ("update", "editar", "read, edit"),
    ("importar", "baixar", "shell, web"),
    ("importe", "baixar", "shell, web"),
    ("import", "baixar", "shell, web"),
    ("exportar", "criar", "write"),
    ("exporte", "criar", "write"),
    ("export", "criar", "write"),
    ("mudar", "trocar", "read, edit"),
    ("mude", "trocar", "read, edit"),
    ("ajudar", "ajudar", "read"),
    ("ajude", "ajudar", "read"),
    ("help", "ajudar", "read"),
    ("fechar", "fechar", "computer"),
    ("feche", "fechar", "computer"),
    ("close", "fechar", "computer"),
    ("desfazer", "editar", "read, edit"),
    ("desfaca", "editar", "read, edit"),
    ("undo", "editar", "read, edit"),
];

/// Intenções detectadas pelos verbos do pedido, sem repetir.
pub fn intencoes_verbo(texto: &str) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    for w in normalizar(texto).split_whitespace() {
        if let Some((_, intencao, _)) = VERBOS.iter().find(|(forma, _, _)| *forma == w) {
            if !out.contains(&intencao.to_string()) {
                out.push(intencao.to_string());
            }
        }
    }
    out
}

/// Grupos de ferramentas sugeridos pelos verbos do pedido.
pub fn grupos_sugeridos(texto: &str) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    for w in normalizar(texto).split_whitespace() {
        if let Some((_, _, grupos)) = VERBOS.iter().find(|(forma, _, _)| *forma == w) {
            for g in grupos.split(", ") {
                if !out.contains(&g.to_string()) {
                    out.push(g.to_string());
                }
            }
        }
    }
    out
}

const NEGACOES: &[(&str, &str)] = &[
    ("sem internet", "web"),
    ("sem navegador", "browser"),
    ("nao use o navegador", "browser"),
    ("nao use navegador", "browser"),
    ("nao mexa em arquivos", "write"),
    ("nao altere arquivos", "write"),
    ("nao apague", "write"),
    ("sem controle da tela", "computer"),
    ("sem computador", "computer"),
    ("so leitura", "write"),
    ("somente leitura", "write"),
    ("nao rode", "shell"),
    ("nao execute", "shell"),
];

/// O que o usuário proibiu explicitamente ("sem internet", "não mexa em
/// arquivos"...), como ids de grupos de ferramentas.
pub fn negacoes_de(texto: &str) -> Vec<String> {
    let n = normalizar(texto);
    let mut out: Vec<String> = vec![];
    for (_, grupo) in NEGACOES.iter().filter(|(frase, _)| n.contains(frase)) {
        if !out.contains(&grupo.to_string()) {
            out.push(grupo.to_string());
        }
    }
    out
}

const SEPARADORES: &[&str] = &[" e depois ", " depois ", ";", " e entao ", " em seguida ", " e em seguida "];

/// Divide um pedido em intenções sequenciais. " e " só separa quando o trecho
/// seguinte começa com um verbo conhecido ("leia o arquivo e o relatório"
/// continua sendo uma intenção só).
pub fn dividir_intencoes(texto: &str) -> Vec<String> {
    let mut partes = vec![normalizar(texto)];
    for sep in SEPARADORES {
        let mut novas = vec![];
        for p in partes {
            for pedaco in p.split(sep) {
                let pedaco = pedaco.trim();
                if !pedaco.is_empty() {
                    novas.push(pedaco.to_string());
                }
            }
        }
        partes = novas;
    }
    let mut finais = vec![];
    for p in partes {
        let mut resto = p.as_str();
        loop {
            let Some(pos) = resto.find(" e ") else {
                finais.push(resto.trim().to_string());
                break;
            };
            let depois = resto[pos + 3..].trim_start();
            let primeira = depois.split_whitespace().next().unwrap_or("");
            if VERBOS.iter().any(|(forma, _, _)| *forma == primeira) {
                finais.push(resto[..pos].trim().to_string());
                resto = depois;
            } else {
                finais.push(resto.trim().to_string());
                break;
            }
        }
    }
    finais.into_iter().filter(|p| !p.is_empty()).collect()
}

/// Entidades citadas: trechos entre aspas e caminhos/arquivos (com `/` ou
/// extensão). É o que amarra um pedido vago ("isso", "aquilo") a algo concreto.
pub fn entidades_de(texto: &str) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    let mut resto = texto;
    while let Some(a) = resto.find('"') {
        let Some(b) = resto[a + 1..].find('"') else { break };
        let e = resto[a + 1..a + 1 + b].trim();
        if !e.is_empty() {
            out.push(e.to_string());
        }
        resto = &resto[a + 1 + b + 1..];
    }
    for palavra in texto.split_whitespace() {
        let limpa = palavra.trim_matches(|c| matches!(c, ',' | '.' | ';' | ':' | '(' | ')'));
        if (limpa.contains('/') || limpa.contains('\\') || limpa.contains('.'))
            && limpa.len() > 3
            && !out.contains(&limpa.to_string())
        {
            out.push(limpa.to_string());
        }
    }
    out
}

/// Token com cara de código ou identificador: caminho, arquivo com extensão,
/// camelCase, snake_case ou mistura de letra e dígito. É um alvo claro mesmo
/// sem verbo conhecido ("parseConfig", "app.py", "src/main.rs").
pub fn tem_codigo(texto: &str) -> bool {
    texto.split_whitespace().any(|p| {
        let t = p.trim_matches(|c| matches!(c, ',' | '.' | ';' | ':' | '(' | ')' | '"' | '\'' | '`'));
        if t.chars().count() < 2 {
            return false;
        }
        if t.contains('/') || t.contains('\\') || t.contains('.') || t.contains('_') {
            return true;
        }
        // camelCase: maiúscula depois do primeiro caractere ("parseConfig")
        if t.chars().skip(1).any(|c| c.is_uppercase()) && t.chars().any(|c| c.is_lowercase()) {
            return true;
        }
        t.chars().any(|c| c.is_ascii_digit()) && t.chars().any(|c| c.is_alphabetic())
    })
}

/// Palavras de saudação e conversa fiada, já normalizadas.
const SAUDACOES: &[&str] = &[
    "ola", "oi", "boa", "bom", "dia", "tarde", "noite", "tudo", "bem", "beleza", "eai", "vai",
    "obrigado", "obrigada", "valeu", "tchau", "adeus", "hello", "hi", "hey",
    "good", "morning", "afternoon", "evening", "how", "are", "you", "thanks",
    "thank", "bye",
];

/// Saudação ou conversa fiada: todas as palavras significativas do texto são
/// saudação ("olá, tudo bem?"). Não é um pedido — não gera bloco nem pergunta.
pub fn eh_conversa_fiada(texto: &str) -> bool {
    let normalizada = normalizar(texto);
    let significativos: Vec<&str> = normalizada
        .split_whitespace()
        .filter(|w| w.chars().count() >= 2 && !STOP.contains(w))
        .collect();
    !significativos.is_empty() && significativos.iter().all(|w| SAUDACOES.contains(w))
}

/// O entendimento completo de um pedido, com o que falta para agir.
#[derive(Clone, Debug, Default)]
#[allow(dead_code)] // campos expostos pela rota /api/inteligencia
pub struct Analise {
    pub original: String,
    pub normalizada: String,
    /// Idioma das perguntas e do resumo ("pt" ou "en").
    pub lang: String,
    /// Intenções sequenciais ("criar o site" → "publicar").
    pub intencoes: Vec<String>,
    /// Verbos/intenções detectados ("criar", "corrigir", ...).
    pub verbos: Vec<String>,
    pub entidades: Vec<String>,
    /// Grupos de ferramentas que o usuário proibiu.
    pub negacoes: Vec<String>,
    /// Grupos de ferramentas sugeridos pelos verbos.
    pub grupos: Vec<String>,
    /// Perguntas que bloqueiam a ação (sem elas, é melhor perguntar que adivinhar).
    pub perguntas: Vec<String>,
    /// Suposições explícitas quando dá para agir sem perguntar.
    pub suposicoes: Vec<String>,
    /// 0.05..0.95: cai com verbo ausente, pergunta bloqueante e referência vaga.
    pub confianca: f32,
}

impl Analise {
    /// Bloco curto para o modelo conferir o entendimento antes de agir.
    /// Só perguntas, suposições e memória: nada aqui é montado a partir de
    /// termos normalizados (a reescrita normalizada corrompia identificadores
    /// de código — "src/main.rs" virava "src main rs" — e foi removida).
    /// Entidades são citadas verbatim, do texto original.
    pub fn resumo(&self) -> String {
        let en = self.lang == "en";
        let mut out = String::from(if en {
            "Understanding of the request (deterministic — check before acting):\n"
        } else {
            "Entendimento do pedido (determinístico — confira antes de agir):\n"
        });
        out.push_str(&format!("- {}: {:.2}\n", if en { "confidence" } else { "confiança" }, self.confianca));
        if !self.entidades.is_empty() {
            out.push_str(&format!("- {}: {}\n", if en { "entities" } else { "entidades" }, self.entidades.join(", ")));
        }
        if !self.grupos.is_empty() {
            out.push_str(&format!("- {}: {}\n", if en { "suggested tools" } else { "ferramentas sugeridas" }, self.grupos.join(", ")));
        }
        if !self.negacoes.is_empty() {
            out.push_str(&format!("- {}: {}\n", if en { "do not use" } else { "não usar" }, self.negacoes.join(", ")));
        }
        if !self.suposicoes.is_empty() {
            out.push_str(&format!("- {}: {}\n", if en { "assumptions" } else { "suposições" }, self.suposicoes.join(" ")));
        }
        if !self.perguntas.is_empty() {
            out.push_str(&format!("- {}: {}\n", if en { "blocking questions" } else { "perguntas bloqueantes" }, self.perguntas.join(" ")));
        }
        out
    }

    /// O bloco só vale a pena quando agrega algo: confiança baixa, pergunta
    /// real ou memória relevante. Saudação e pedido claro não geram bloco —
    /// o modelo já tem a mensagem original e não precisa de um resumo dela.
    pub fn vale_bloco(&self, tem_memoria: bool) -> bool {
        if self.original.trim().is_empty() || eh_conversa_fiada(&self.normalizada) {
            return false;
        }
        tem_memoria || !self.perguntas.is_empty() || self.confianca < 0.75
    }
}

const VAGO: &[&str] = &["aquilo", "isso", "isto", "la", "ali", "aquele", "aquela", "essa", "esse"];

/// Analisa um pedido: normaliza, corrige typos, separa intenções, detecta
/// negação e decide se dá para agir ou se falta informação bloqueante.
/// Perguntas só para ambiguidade genuína: nunca a genérica quando o texto
/// tem um alvo claro (arquivo, identificador de código, entidade) ou um
/// verbo reconhecível — e nunca para saudação.
pub fn analisar(texto: &str) -> Analise {
    analisar_lang(texto, "pt")
}

/// Como `analisar`, com as perguntas e o resumo no idioma pedido ("pt" ou "en").
pub fn analisar_lang(texto: &str, lang: &str) -> Analise {
    let lang = if lang == "en" { "en" } else { "pt" };
    let en = lang == "en";
    let original = texto.trim().to_string();
    let normalizada = normalizar(texto);
    let intencoes = dividir_intencoes(&normalizada);
    let verbos = intencoes_verbo(&normalizada);
    let grupos = grupos_sugeridos(&normalizada);
    let entidades = entidades_de(texto);
    let negacoes = negacoes_de(texto);
    let vago = VAGO.iter().any(|v| normalizada.split_whitespace().any(|w| w == *v));
    let fiada = eh_conversa_fiada(&normalizada);
    let tem_alvo = !entidades.is_empty() || tem_codigo(texto);
    let mut perguntas: Vec<String> = vec![];
    let mut suposicoes: Vec<String> = vec![];
    if verbos.is_empty() && !tem_alvo && !fiada {
        perguntas.push(if en {
            "What do you want me to do? Describe the action (create, fix, search, run...).".to_string()
        } else {
            "O que você quer que eu faça? Descreva a ação (criar, corrigir, procurar, rodar...).".to_string()
        });
    }
    if (verbos.contains(&"corrigir".to_string()) || verbos.contains(&"apagar".to_string())) && entidades.is_empty() {
        perguntas.push(if en { "In which file or folder?".to_string() } else { "Em qual arquivo ou pasta?".to_string() });
    }
    if verbos.contains(&"procurar".to_string()) && termos(&normalizada).len() < 2 {
        perguntas.push(if en {
            "What to search for, and where (in the project, on the web, in email)?".to_string()
        } else {
            "O que procurar, e onde (no projeto, na web, no email)?".to_string()
        });
    }
    if vago && entidades.is_empty() {
        perguntas.push(if en {
            "What is \"this\"? Tell me the file, the link or the name.".to_string()
        } else {
            "O que é \"isso\"? Me diz o arquivo, o link ou o nome.".to_string()
        });
    }
    if perguntas.is_empty() {
        suposicoes.push(if en {
            "I'll act in the current project/folder.".to_string()
        } else {
            "Vou agir no projeto/pasta atual.".to_string()
        });
        if verbos.contains(&"apagar".to_string()) {
            suposicoes.push(if en {
                "Before deleting anything, I'll ask for your confirmation.".to_string()
            } else {
                "Antes de apagar qualquer coisa, vou pedir sua confirmação.".to_string()
            });
        }
    }
    let mut confianca = 0.9f32;
    if verbos.is_empty() {
        confianca -= 0.25;
    }
    confianca -= 0.15 * perguntas.len() as f32;
    if vago {
        confianca -= 0.15;
    }
    if intencoes.len() > 2 {
        confianca -= 0.1;
    }
    let confianca = confianca.clamp(0.05, 0.95);
    Analise { original, normalizada, lang: lang.to_string(), intencoes, verbos, entidades, negacoes, grupos, perguntas, suposicoes, confianca }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizar_tira_acento_e_caixa() {
        assert_eq!(normalizar("Configuração do ARQUIVO!"), "configuracao do arquivo");
    }

    #[test]
    fn termos_sem_stopwords_e_com_radical() {
        assert_eq!(termos("Configuração das configurações"), vec!["configu", "configu"]);
    }

    #[test]
    fn corrige_typo_e_nao_adivinha() {
        assert_eq!(corrigir_termo("confgurar", VOCABULARIO), Some("configurar".to_string()));
        assert_eq!(corrigir_termo("configurar", VOCABULARIO), None);
        assert_eq!(corrigir_termo("xyzabc", VOCABULARIO), None);
    }

    #[test]
    fn divide_multi_intencao_sem_quebrar_objeto() {
        assert_eq!(dividir_intencoes("crie o arquivo e depois rode os testes").len(), 2);
        assert_eq!(dividir_intencoes("leia o arquivo e o relatorio").len(), 1);
    }

    #[test]
    fn negacao_explicita() {
        assert!(negacoes_de("pesquise sem internet").contains(&"web".to_string()));
        assert!(negacoes_de("nao mexa em arquivos, so leitura").contains(&"write".to_string()));
    }

    #[test]
    fn pedido_vago_tem_baixa_confianca_e_perguntas() {
        let a = analisar("faz aquilo la");
        assert!(a.confianca < 0.75);
        assert!(!a.perguntas.is_empty());
    }

    #[test]
    fn pedido_claro_nao_pergunta_nada() {
        let a = analisar("corrija o erro em src/main.rs");
        assert!(a.verbos.contains(&"corrigir".to_string()));
        assert!(a.entidades.contains(&"src/main.rs".to_string()));
        assert!(a.perguntas.is_empty());
        assert!(a.confianca > 0.8);
    }

    #[test]
    fn expandir_busca_traz_sinonimo() {
        let e = expandir_busca("procurar erro");
        assert!(e.contains(&"buscar".to_string()));
        assert!(e.contains(&"erro".to_string()));
    }

    #[test]
    fn pedido_claro_com_alvo_nao_gera_bloco() {
        // caso 1 do usuário: verbo conhecido + arquivo — nada a perguntar
        let a = analisar("renomeie a variavel contador para total no arquivo app.py");
        assert!(a.verbos.contains(&"renomear".to_string()));
        assert!(a.entidades.contains(&"app.py".to_string()));
        assert!(a.perguntas.is_empty());
        assert!(!a.vale_bloco(false));
    }

    #[test]
    fn rename_em_ingles_nao_gera_bloco() {
        // caso 2 do usuário
        let a = analisar("Rename the function parseConfig to loadConfig in config.ts");
        assert!(a.verbos.contains(&"renomear".to_string()));
        assert!(a.perguntas.is_empty());
        assert!(!a.vale_bloco(false));
    }

    #[test]
    fn criar_site_nao_pede_arquivo() {
        // caso 3 do usuário: "criar" não opera sobre arquivo existente
        let a = analisar("crie um site para a padaria Dona Benta e depois abra no navegador");
        assert!(a.perguntas.is_empty());
        assert!(!a.vale_bloco(false));
    }

    #[test]
    fn saudacao_nao_gera_bloco_nem_com_memoria() {
        // caso 4 do usuário
        let a = analisar("olá, tudo bem?");
        assert!(a.perguntas.is_empty());
        assert!(!a.vale_bloco(false));
        assert!(!a.vale_bloco(true));
    }

    #[test]
    fn pedido_vago_gera_bloco_com_pergunta() {
        let a = analisar("faz aquilo la");
        assert!(!a.perguntas.is_empty());
        assert!(a.vale_bloco(false));
    }

    #[test]
    fn bloco_nunca_corrompe_identificadores() {
        for texto in [
            "corrija o erro em src/main.rs",
            "Rename the function parseConfig to loadConfig in config.ts",
            "renomeie a variavel contador para total no arquivo app.py",
        ] {
            let b = analisar(texto).resumo();
            assert!(!b.contains("pedido entendido"), "{b}");
            assert!(!b.contains("src main rs"), "{b}");
            assert!(!b.contains("parseconfig"), "{b}");
            assert!(!b.contains("loadconfig"), "{b}");
        }
        // a entidade vai verbatim quando existe
        assert!(analisar("corrija o erro em src/main.rs").resumo().contains("src/main.rs"));
    }

    #[test]
    fn perguntas_e_resumo_respeitam_o_idioma() {
        let a = analisar_lang("faz aquilo la", "en");
        assert!(a.perguntas.iter().any(|p| p.contains("What is")));
        assert!(a.resumo().contains("blocking questions"));
        let a = analisar_lang("olá, tudo bem?", "en");
        assert!(!a.vale_bloco(false));
    }
}
