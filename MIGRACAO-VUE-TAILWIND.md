# Migração da interface para Vue 3 e Tailwind

## Integrado à main

- [x] Cabeçalho, menus do cabeçalho e caixa de mensagem em modo compacto ([3.3.61, PR #52](https://github.com/locdown2311/llama-studio/pull/52)).
- [x] Balões do usuário e do assistente, blocos de código e ações das mensagens ([3.3.62, PR #53](https://github.com/locdown2311/llama-studio/pull/53) e [3.3.63, PR #54](https://github.com/locdown2311/llama-studio/pull/54)).
- [x] Histórico da conversa e indicadores de execução das ferramentas ([3.3.64, PR #55](https://github.com/locdown2311/llama-studio/pull/55)).
- [x] Navegação lateral e espaço de trabalho ([3.3.65, PR #56](https://github.com/locdown2311/llama-studio/pull/56)).
- [x] Controles do navegador interno e diffs de checkpoints ([3.3.66, PR #57](https://github.com/locdown2311/llama-studio/pull/57)).
- [x] Menus da caixa de mensagem, incluindo anexos, modelo, raciocínio, conectores, habilidade, personalidade, aprovação, automático, pasta, menções e medidores ([3.3.67, PR #58](https://github.com/locdown2311/llama-studio/pull/58)).
- [x] Fila de mensagens, progresso do plano, avisos de limite e de modelo, e faixas de segundo plano, meta, especificação e ramo ([3.3.68, PR #59](https://github.com/locdown2311/llama-studio/pull/59)).
- [x] Lista de mensagens, estados de erro e aviso, compactação e controles de rolagem ([3.3.69, PR #60](https://github.com/locdown2311/llama-studio/pull/60)).
- [x] Estrutura das perguntas e respostas completas ([3.3.70, PR #61](https://github.com/locdown2311/llama-studio/pull/61) e [3.3.71, PR #62](https://github.com/locdown2311/llama-studio/pull/62)).
- [x] Linha do tempo, cartão de ferramenta e seu conteúdo ([3.3.73, PR #64](https://github.com/locdown2311/llama-studio/pull/64), [3.3.74, PR #65](https://github.com/locdown2311/llama-studio/pull/65) e [3.3.75, PR #66](https://github.com/locdown2311/llama-studio/pull/66)).
- [x] Perguntas do modelo, links da pesquisa e selo do local de execução ([3.3.76, PR #67](https://github.com/locdown2311/llama-studio/pull/67)).
- [x] Comparação, verificação, espera pela leitura do contexto e cartões de prévia de página e artefato na resposta ([3.3.77, PR #68](https://github.com/locdown2311/llama-studio/pull/68)).

- [x] Tela inicial reativa com boas-vindas, sugestões, pasta de trabalho, indicação Local/Nuvem e tamanho do raciocínio ([3.3.78, PR #69](https://github.com/locdown2311/llama-studio/pull/69)).

## Lote integrado no PR #70

- [x] Lista Primeiros passos, com progresso, expansão e dispensa persistente.
- [x] Diálogo de configuração inicial, com estados reativos de progresso, erro, nova tentativa e modelo pronto.
- [x] Validação no Chromium a 320 px, incluindo foco, reabertura durante a instalação e preservação do primeiro rascunho.
- [x] Estrutura compartilhada de diálogos, confirmação, entrada de texto e notificações.
- [x] Prévia de artefatos no espaço de trabalho e na modal da nuvem, com versões e sandbox preservados.
- [x] Galeria de Artefatos, Personalidades, Habilidades, Conectores, Agenda e Publicação.
- [x] Navegação e busca de Configurações, incluindo o seletor móvel.

## Lote integrado no PR #71

- [x] Catálogo e gerenciamento de Plugins e lojas, incluindo filtros e detalhes.
- [x] Utilitários, níveis dos programas, apps opcionais, regras de pastas e histórico de execuções.

## Lote integrado no PR #72

- [x] Processos em quadro e lista, com atualização de cartões e detalhes preservados.
- [x] Coordenação e metas, com painel da equipe reaproveitado na conversa.

## Lote integrado no PR #73

- [x] Servidor, com catálogo de motores e modelos, downloads, log incremental, limite NIM e formulário de configuração.

## Lote integrado no PR #74

- [x] Tela de Robôs, com modelos, seleção, arraste, pedidos, resultados, histórico e caderno.

## Lote integrado no PR #75

- [x] Tela de Vídeos, com projetos, renderização, prévia, mídia e legendas.
- [x] Validação da prévia durante a renderização e da preservação do rascunho entre atualizações.

## Lote integrado no PR #76

- [x] Campos, seletores, interruptores e opções de Modelo, Respostas, Contexto, Ferramentas, Aparência, Janela, Segurança, Avançado e Testes.
- [x] Lista e edição de Memória e lista de Tarefas agendadas em Vue.
- [x] Busca pelos campos reativos, com destaque ao abrir o resultado.

## Lote integrado no PR #77

- [x] Editores de Personalidades, posts da Agenda, tarefas agendadas e legendas de Vídeos.

## Lote integrado no PR #78 · 3.3.79

- [x] Markdown da resposta e da linha do tempo em Vue, com streaming e prévias abertas preservados.

## Lote integrado no PR #79 · 3.3.80

- [x] Auditor, Atualizações, Backup, Nuvem, Isolamento e Workflows com estado reativo.
- [x] Editor de Workflows em Vue.

## Lote integrado no PR #80 · 3.3.81

- [x] Cadastro, configuração, teste, rotação de chaves e distribuição das funções pelas APIs externas em Vue.
- [x] Controle de concorrência e ordem da equipe de exploradores, com formulários adaptados ao celular.

## Lote integrado no PR #81 · 3.3.82

- [x] Recursos automáticos, economia de tokens, avisos recentes e Imagens com IA em Vue.
- [x] Diálogo de gerenciamento de pacotes do Isolamento, com busca e progresso reativos.
- [x] Configurações renderizadas a partir dos modelos Vue, com busca pelos dados dos campos.

## Lote integrado no PR #82 · 3.3.83

- [x] Gerenciadores e editores de etiquetas e prompts, incluindo preenchimento de variáveis por teclado.
- [x] Formulários de nova meta, conectores MCP e regras de pastas em Vue, com rascunhos preservados ao trocar o tipo de conector.
- [x] Nome e ações dos conectores em duas linhas em telas estreitas.

## Lote integrado no PR #84 · 3.3.84

- [x] Edição de projetos, fontes da base de conhecimento, manual e cartões do caderno em Vue.

## Lote de perfis de modelo do PR #85 · 3.3.85

- [x] Editor de perfis locais em Vue, com sliders e edição de argumentos em controles visuais ou texto.

## Lote integrado no PR #86 · 3.3.86

- [x] Editor de Habilidades e ferramentas em Vue, com parâmetros, código, edição JSON e resultado de teste reativos.
- [x] Integração na `main` do editor de perfis de modelo do PR #85.

## Lote integrado no PR #87 · 3.3.87

- [x] Editor de Robôs em Vue, incluindo gatilhos, agrupamento de ferramentas, regras, limites, avisos e encaminhamentos.
- [x] Teste a 320 px com preservação do gatilho de pasta, validação das regras implícitas e normalização das palavras-chave.

## Lote integrado no PR #88 · 3.3.88

- [x] Diálogos reativos de contas de e-mail, incluindo Gmail, IMAP e Outlook, e de conexão e pareamento do Telegram.

## Lote integrado no PR #89 · 3.3.89

- [x] Seletor de caminhos, formulário de commit e correções de recursos automáticos em Vue.
- [x] Formulários de edição do pedido e de recado da Coordenação em Vue.

## Lote integrado no PR #90 · 3.3.90

- [x] Migrar a seleção de conteúdo e habilidades na exportação, a importação com resolução de conflitos e credenciais e os respectivos resultados.
- [x] Migrar a prévia de organização de pastas e o comando de mover arquivos, com estado de execução reativo.

## Lote integrado no PR #91 · 3.3.91

- [x] Migrar a busca no Hugging Face, a seleção de arquivos e projetor de visão, e a configuração do token.
- [x] Migrar o benchmark com progresso, cancelamento e resultados, e os diálogos de atualização e reinício.

## Lote integrado no PR #92 · 3.3.92

- [x] Migrar o catálogo com filtro, estados de carregamento e instalação, e atualização da lista de plugins instalados.
- [x] Migrar a confirmação de permissões e reutilizar a exibição de comandos na página de Plugins.

## Lote integrado no PR #93 · 3.3.93

- [x] Migrar a criação de coordenações, incluindo modelo, limite de rodadas, execução e aprovação.
- [x] Migrar os detalhes das tarefas, mantendo rascunhos, seções abertas e rolagem durante a atualização de passos.
- [x] Migrar a revisão de mudanças pendentes, com carregamento e nova tentativa por tarefa.

## Lote integrado no PR #94 · 3.3.94

- [x] Migrar as sugestões de regras, o progresso da criação de habilidades e o mapa da pasta.
- [x] Migrar a criação, busca e gerenciamento de assinaturas no Caderno.
- [x] Migrar o placar, as estatísticas de modelos e o teste de paralelo das APIs com resultados progressivos.

## Lote integrado no PR #95 · 3.3.95

- [x] Migrar a resolução de anexos, as prévias de páginas, a revisão de ramificações e a saída de processos.
- [x] Integrar histórico, artefatos, modelos de robôs e configuração inicial diretamente ao diálogo Vue.

## Fechamento

- [x] Remover a montagem intermediária de diálogos e o componente `LegacyContent`.
- [x] Consolidar o layout do detalhe de tarefas e remover os seletores antigos identificados na migração dos diálogos.
- [x] Consolidar os estilos compartilhados de corpo e rodapé dos diálogos e remover os seletores obsoletos da interface anterior.
- [x] Validar foco, streaming, rolagem e movimento reduzido no executável Windows com WebView2 e um modelo HTTP simulado.
- [x] Cobrir as chaves literais de tradução em inglês no CI e verificar a troca português → inglês → português, incluindo o singular e plural dos recados, no Chromium a 320 px. A troca de idioma também foi testada no executável Windows.
- [ ] Repetir a validação móvel em um celular físico. A suíte do Chromium cobre a interface móvel simulada.

## Complementos de reatividade

- [x] Renderizar o estado do servidor e o aviso de atualização na barra lateral Vue.
- [x] Migrar a tela de carregamento do modelo, incluindo progresso, log, falha e nova tentativa.
- [x] Trocar o idioma na configuração inicial e em Aparência sem recarregar a interface, usando o catálogo compartilhado.

Os componentes ficam em `frontend/src`. O bundle é gerado com `npm --prefix frontend run build`. A suíte de interface roda com `node tests/interface/run.cjs` e usa o Chromium do Playwright.
