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

## Integração (v2 parte 1 — feita neste branch)

1. ✅ `bloco_inteligencia` no envio: rota `POST /api/inteligencia`
   (`{texto, projeto}` → `{bloco, resumo, confianca, perguntas,
   suposicoes, memoria}`); `runAgent` chama a rota e guarda o bloco como
   nota da mensagem (`inteligenciaNote`), que entra no payload junto com
   `skillNote`/`hookNote`/`catalogNote` — sem tocar no prompt de sistema
   (que precisa ficar estável para o cache).
2. ✅ `entender::expandir_busca` na busca da base de conhecimento
   (`kb.rs`): `search_knowledge` agora acha com sinônimos e typos.
3. ✅ Warnings de código morto limpos com `#[allow(dead_code)]` pontual
   no que ainda aguarda ligação (`automacao`, `registrar`/`consolidar`).

## Parte 2 — feita neste branch

1. ✅ Registrar episódios ao fim da compactação: `registrarEpisodios`
   (`ui/js/07-agente.js`, gancho em `maybeCompact`) classifica o trecho
   arquivado (correção 0.9, erro 0.8, conquista 0.7, no máximo 3 por
   compactação) e envia em lote para `POST /api/memoria/registrar`
   (fire-and-forget, com `consolidar()` antes de salvar).
2. ✅ Metas persistentes no `/meta` (nível 1 = espelho): rotas
   `POST /api/metas/criar|salvar` e `GET /api/metas/carregar`; o JS cria
   em `goalStart`, salva no fim de cada rodada e no `goalEnd`, e carrega
   no `/meta continuar` e no `executorRun`. O JS é a autoridade do loop;
   o Rust é espelho. Nível 2 (replanejar via `registrar_rodada`) fica
   para depois.
3. ✅ Casos de prompts ruins em `tests/rotas/prompts-ruins.mjs` (8 casos
   medidos com o roteador real).
4. ✅ "Entendi assim" na interface: `runAgent` guarda o objeto
   estruturado (`inteligencia`) e `renderUser` mostra o bloco sob a
   mensagem quando a confiança é < 0.75 ou há perguntas, com "Está certo"
   e "Corrigir" (reusa o Editar existente).

## Revisão do bloco "Entendimento do pedido"

Problema (teste do usuário, 03/12/2026): o bloco ia em toda mensagem e
atrapalhava pedidos claros — pergunta bloqueante genérica, reescrita
normalizada corrompendo identificadores (`src/main.rs` → `src main rs`),
sempre em português e custo em toda mensagem, inclusive robôs.

1. Gating: a rota só devolve bloco não-vazio quando ele agrega valor
   (`Analise::vale_bloco`): nunca para saudação/conversa fiada; sem bloco
   quando confiança ≥ 0.75, sem perguntas e sem memória relevante; com
   bloco quando a confiança é baixa, há perguntas reais ou há memória.
   Sem bloco, o JS não grava nota nem objeto para a interface.
2. Sem pergunta genérica quando há alvo claro (arquivo, identificador de
   código, entidade) ou verbo reconhecível; "Em qual arquivo ou pasta?"
   só para `corrigir`/`apagar` (não para `criar`). Verbos ampliados PT/EN
   (renomear/rename, mover/move, copiar/copy, salvar/save, editar/edit...).
3. Sem reescrita: a linha "pedido entendido" saiu do bloco e da interface
   (o "Entendi assim" agora mostra só perguntas ou suposições). Nada no
   bloco é montado a partir de termos normalizados; entidades vão verbatim.
4. Idioma: `POST /api/inteligencia` aceita `lang` ("pt"/"en", padrão pt);
   o JS envia `LANG` da interface.
5. Robôs: `runAgent` não chama a rota quando a conversa é de robô
   (mensagens do Telegram chegam por conversas de robô, então também ficam fora).
6. Decisão do usuário (03/12/2026): o botão "Corrigir" do "Entendi assim"
   mantém o Editar (`editFrom`, apaga as mensagens seguintes); a alternativa
   (correção como nova mensagem, sem apagar nada) foi descartada.

## Primeira vitória — feita neste branch

- Passo novo nos "Primeiros passos" (`ui/js/02-conversas.js`): "Ver o
  studio explicar sua pasta" — um clique abre uma conversa nova com um
  pedido pronto e só de leitura (o studio explica a pasta de trabalho) e
  envia. Sem modelo, leva para escolher um; sem pasta, leva para escolher
  uma.
- O passo só aparece para quem ainda não teve resposta do modelo; quem já
  usa o studio não o vê (a vitória por conta própria conta). Respeita
  "Dispensar" e some quando tudo termina, como os outros passos.
- Quando a conversa guiada recebe a primeira resposta com texto
  (`finishRun` em `ui/js/07-agente.js`), o passo é marcado como feito
  (`store firstWinDone`) e aparece a celebração ("Primeira vitória!").

## Nível do usuário — feito neste branch

- Inferência em `src/nivel.rs`: cada pedido e cada ação rende sinais
  (pergunta de conceito puxa para iniciante; edição de código, comandos,
  robôs, metas, coordenação e correções puxam para avançado). Guardado em
  `dados/memoria/nivel.json` (global: o nível é do usuário, não do projeto).
- Histerese: subir exige 5 pontos (intermediário) e 12 (avançado); descer
  só com 9 ou menos (de avançado) e 2 ou menos (de intermediário), no
  máximo um nível por reavaliação. Pontos com teto e piso (-20..30).
- Aplicação: (1) quando o nível muda, o studio sugere o Modo simples —
  ligar para iniciante, desligar para avançado (sugestão, nunca imposição);
  (2) `POST /api/inteligencia` devolve o nível e adapta a nota por mensagem
  com uma linha de tratamento (simples e com perguntas para iniciante,
  direto para avançado; nada para intermediário) — sem tocar no gating do
  bloco nem no prompt de sistema; (3) Configurações › Aparência mostra o
  nível atual e a troca manual (`POST /api/nivel/manual`, "auto" volta à
  inferência). A escolha manual sempre vence.
- Sinais explícitos da interface (`POST /api/nivel/sinal`, fire-and-forget):
  robô criado, meta iniciada, coordenação iniciada, mensagem editada
  (correção). Os sinais do texto do pedido são derivados da análise em
  `sinais_da_analise` e registrados dentro da própria `/api/inteligencia`.

## Busca web — feita neste branch

- **Fallback em tiers + Wikipedia** (`src/web.rs::search`): tier 0 é o
  provedor configurado (Brave com chave ou SearXNG próprio); tier 1 é
  DuckDuckGo + Bing em paralelo; tier 2, só se tudo falhar ou vier fraco,
  é a API da Wikipedia (só texto, quase nunca bloqueia). Cada motor tem no
  máximo 10 s (`ENGINE_TIMEOUT`); a desduplicação por URL (`merge`) vale
  entre os tiers, e o campo `engine` da resposta lista os motores que
  contribuíram. Quando só a Wikipedia responde, o texto avisa que os
  resultados são enciclopédicos.
- **Empurrar o modelo a ler a página**: o texto que `search` devolve e
  a descrição da ferramenta `web_search` (`src/tools.rs`) agora dizem
  com todas as letras que os trechos não bastam — é para ler as páginas
  com `web_fetch` e responder com base no conteúdo lido, citando as
  fontes. Sem mudar o comportamento da busca em si.
- **Pesquisa profunda** (`ui/js/07-agente.js`): gatilho manual
  ("pesquisa profunda", "pesquise a fundo", "deep research") ou
  automático (comparação: "vs", "comparar", "prós e contras", "qual é
  melhor"...). Antes da resposta, o modelo planeja 2–4 sub-perguntas
  (`sideAsk`), cada uma é buscada com `web_search` e as 2–3 melhores
  páginas são lidas com `web_fetch`; o material vai como nota
  (`pesquisaNote`) na mensagem do usuário, incluída em `apiMessages`.
  Tetos: 4 sub-perguntas, 3 páginas cada, 24 mil caracteres no total;
  qualquer falha só reduz o material, nunca trava a conversa.
- **Verificar antes de concluir** (`ui/js/15-comparar.js`,
  `ui/js/07-agente.js`): quando o turno usou a web, a checagem de
  afirmações que já existia agora pode corrigir sozinha — se achar
  afirmação sem fonte ou que contradiz a fonte, o studio manda a
  correção como pedido seguinte, sem esperar o usuário clicar em "Pedir
  correção" (uma vez por resposta; a correção pedida pelo studio não
  gera outra, para não entrar em cadeia). O painel pós-resposta continua
  existindo. A nota da pesquisa profunda entra como fonte da checagem.
- **Reranking com mais sinais** (`src/web.rs::relevance`, `ordenar`):
  bônus de autoridade (+0,1 para Wikipedia, GitHub, docs oficiais) e de
  recência (+0,1 quando a pergunta pede atualidade e o resultado menciona
  o ano atual/anterior; `current_year()` sem dependência externa). O
  corte de 0,34 continua quando há 3+ bons, mas pergunta de nicho fica
  com os 3 melhores mesmo abaixo do corte (antes ficava com todos os
  fracos). O ranking virou a função pura `ordenar`, com testes.
- **Leitura que não entra em loop** (`src/web.rs::fetch`, `src/browser.rs`): a leitura
  direta continua primeiro (rápida, resolve a maioria). Se vier vazia, 403/429/503 ou
  com marcas de desafio no HTML (`eh_desafio`: cf-chl, challenge-platform, "Just a
  moment", "Enable JavaScript"... — só dispara se o texto extraído for curto, para
  não confundir página normal que menciona "cloudflare" no rodapé), o studio abre a
  página no Edge sem janela: instância própria (`Browser::fetch_headless`, porta 9334,
  perfil `navegador-fetch`, para não roubar a janela do usuário), espera o texto ficar
  substancial (até ~8 s) e devolve no mesmo formato, transparente para o modelo. Os
  cookies ficam no perfil: depois que um site libera uma vez, as próximas visitas
  passam direto. Se o navegador também falhar, o erro é terminal ("use os trechos ou
  outra fonte"). Página de resultados de busca continua recusada na hora — o conteúdo
  está nos trechos do `web_search`. A ideia do erro terminal veio do Unsloth; os
  marcadores de desafio, do classificador do MiniMax.

## Segurança

Nada aqui mexe no auditor, nos checkpoints, nas aprovações ou no
`main`. Branch experimental: nada vai para a `main` sem revisão.
