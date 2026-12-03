# Inteligência v1 — experimento (`experimento/inteligencia-v1`)

Objetivo: uso mais esperto das ferramentas, memória melhor, automação
melhor — e entender até o pior dos prompts. Sem dependência nova, sem
embeddings, sem gastar tokens: tudo determinístico, em milissegundos.

## O que já existia (não reinventado)

- Roteador automático por palavras com voto ponderado, negação e aprendizado
  com erros (`tests/rotas/`, `dados/ui/rotas.json`).
- Memória de fatos global/por projeto; base de conhecimento com BM25.
- `/meta`: objetivo em rodadas com juiz e conferência por comando.

## O que entrou nesta v1

### 1. Entender o pior prompt — `src/entender.rs`
- Normalização PT/EN (sem acento, minúsculo) e radical curto de 7 letras,
  as mesmas regras da base de conhecimento.
- Correção de typos por distância de edição contra um vocabulário conhecido
  (`confgurar` → `configurar`); sem candidato claro, não adivinha.
- Sinônimos para expandir buscas (`procurar` → `buscar`, `pesquisar`...).
- Verbos no infinitivo e no imperativo (`crie`, `corrija`, `rode`) com os
  grupos de ferramentas sugeridos.
- Multi-intenção: `crie o arquivo e depois rode os testes` vira 2 intenções;
  `leia o arquivo e o relatório` continua sendo 1.
- Negação explícita (`sem internet`, `não mexa em arquivos`, `só leitura`).
- `analisar()` devolve confiança (0.05–0.95), perguntas bloqueantes e
  suposições explícitas. Pedido vago (`faz aquilo la`) → confiança < 0.5 e
  perguntas; pedido claro (`corrija o erro em src/main.rs`) → age direto.
- `resumo()` gera o bloco "Entendimento do pedido" para o modelo conferir
  antes de agir.

### 2. Memória melhor — `src/memoria.rs`
- Memória episódica por projeto (e global): o que foi feito, o que deu
  errado, o que o usuário corrigiu. Fica em `dados/memoria/<projeto>.json`.
- Ranqueamento na lembrança: léxico (0.55) + importância (0.25) + recência
  com meia-vida de 30 dias (0.20) + uso. Lembrar conta como uso.
- Duplicado não duplica: reforça importância e uso. Consolidação funde
  duplicados e poda até 200 episódios, tirando os de menor valor.
- `contexto()` devolve o bloco pronto para o prompt, vazio quando nada é
  relevante. Projetos são isolados entre si.

### 3. Automação melhor — `src/automacao.rs`
- `Meta` persistente: o plano inicial sai do objetivo dividido em etapas;
  o estado é salvo em `dados/metas/<id>.json` para retomar depois.
- Trava detectada: 3 rodadas sem avanço ou o mesmo motivo 2 vezes →
  `precisa_replanejar()`; `replanejar()` mantém o que já foi feito.
- Verificação além do código de saída: `verificar_arquivo_existe` e
  `verificar_conteudo` (com `Err` distinto de "não achou").

### 4. Fachada — `src/inteligencia.rs`
- `bloco_inteligencia(app, projeto, texto)` junta o resumo do entendimento
  com a memória relevante num bloco só.

## Testes

Testes unitários em Rust dentro de cada módulo (8 em `entender`, 6 em
`memoria`, 5 em `automacao`):

```
cargo test entender memoria automacao
```

O CI do repositório roda `cargo check --locked` no Windows em PRs, o que
valida a compilação desta branch.

## Próximos passos (v2, fora desta v1)

1. Chamar `bloco_inteligencia` ao montar o prompt da conversa.
2. Registrar episódios ao fim da compactação (`memoria::registrar` com
   origem `Correcao`/`Erro`/`Conquista`) e ligar `contexto_para_prompt`.
3. Ligar `automacao::carregar`/`salvar` ao loop do `/meta` para a meta
   sobreviver a fechar o app.
4. Usar `entender::expandir_busca` na busca da base de conhecimento
   (`kb.rs`), para o `search_knowledge` achar com sinônimos e typos.
5. Casos de prompts ruins em `tests/rotas/` para o roteador JS acompanhar.

## Segurança

Nada aqui mexe no auditor, nos checkpoints, nas aprovações ou no
`main`. Branch experimental: nada vai para a `main` sem revisão.
