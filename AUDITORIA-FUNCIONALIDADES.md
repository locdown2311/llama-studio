# Funcionalidades do Llama Studio

Auditoria da base 5993437 (3.3.181), em 12/12/2026. A ordem abaixo segue as prioridades para o produto. A análise cobre código e testes locais.

## 1. Desempenho dos modelos

- [x] Mapear o painel atual. Em [15-comparar.js](ui/js/15-comparar.js), modelStats soma mensagens, tempos, chamadas, paralelismo, erros, cortes e repetições. O painel em Configurações → API externa descarta modelos com menos de três mensagens. O mesmo [diálogo Vue](frontend/src/ModelStatsDialog.vue) também atende comparações e testes. Preservar esses usos.
- [x] Conferir as fontes. [06-modelo.js](ui/js/06-modelo.js) lê os tokens e a velocidade do servidor. [02-conversas.js](ui/js/02-conversas.js) registra votos e copia mensagens ao criar ramos. [07-agente.js](ui/js/07-agente.js) trata loops e novas tentativas. A configuração de desempenho atualmente selecionada não identifica o perfil usado no passado.
- [x] Ampliar o painel com períodos, comparação de perfis, cobertura das medições, avaliações, repetições e erros de ferramentas.

O painel [Desempenho dos modelos](frontend/src/ModelPerformance.vue) está na busca lateral e em Configurações, nas seções API externa e Economia de tokens. Reabra ou use Atualizar para reler o histórico local. Cada passo corresponde a uma mensagem do modelo. O percentual de sucesso mede resultados de ferramentas conhecidos, sem cancelamentos e recusas reconhecidos. Não mede a qualidade da resposta. Os votos são independentes. As médias usam só as medições disponíveis e os totais de tokens podem ser parciais.

## 2. Caixa de entrada dos robôs

- [x] [17-robos.js](ui/js/17-robos.js) já tem botNotices, botUnread, botMarkSeen, respostas a perguntas e histórico por execução. [15-coordenacao.js](ui/js/15-coordenacao.js) agrega aprovações.
- [x] Unificar pendências e resultados em Robôs com filtros, identificação da origem, leitura individual e abertura da conversa. Testar que uma aprovação respondida em outra janela deixa de aparecer.

## 3. Memória e retomada

- [x] [10-memoria.js](ui/js/10-memoria.js) guarda preferências, [10-projetos.js](ui/js/10-projetos.js) gerencia fontes e [14-investigacao.js](ui/js/14-investigacao.js) mantém o caderno. [13-manual.js](ui/js/13-manual.js) já estuda o projeto.
- [x] Preparar uma retomada com decisões, alterações e próximos passos ligada às mensagens de origem. Permitir correção e descarte. Respeitar a memória desativada e isolar projetos e ramos.

## 4. Revisão de arquivos

- [x] [15-atividade.js](ui/js/15-atividade.js) agrupa mudanças por caminho, carrega diffs e já permite desfazer por arquivo. [13-coordenador.js](ui/js/13-coordenador.js) trata propostas de mudanças das equipes.
- [x] Registrar o que já foi revisado, permitir aceitar individualmente e reabrir a revisão quando o arquivo mudar. Proteger alterações externas ao desfazer. Diferenciar revisão de preparação para commit no Git.

## 5. Diagnóstico de falhas

- [x] [17-robos.js](ui/js/17-robos.js) distingue erros transitórios, tenta novamente e registra lições. [agenda.rs](src/agenda.rs) mantém a última falha e contadores. O Histórico já filtra falhas.
- [x] Relacionar cada erro à etapa, modelo e ferramenta, indicar uma ação específica e permitir repetir com segurança. Não repetir automaticamente operações com efeitos externos.

O diagnóstico usa regras locais, registra etapa, modelo e ferramenta quando disponíveis, e mostra orientações no chat e no histórico de Robôs. O histórico abre o erro de origem se a mensagem ainda existir. Só falhas transitórias conhecidas permitem nova tentativa automática, com bloqueio após ações potencialmente externas. O teste [failures.cjs](tests/interface/failures.cjs) simula falhas de serviço e autenticação e uma escrita interrompida.

## 6. Replanejamento

- [x] [13-coordenador.js](ui/js/13-coordenador.js) tem plano, tarefas, revisão e feedback. [13-orquestrador.js](ui/js/13-orquestrador.js) e [15-coordenacao.js](ui/js/15-coordenacao.js) oferecem retomada. O agente já controla orçamento e repetição.
- [x] Replanejar apenas dependências afetadas, preservar etapas concluídas, mostrar mudanças e limitar tentativas pelo orçamento restante. Testar falhas parciais e cancelamento.

A prévia permite até duas retomadas por tarefa dentro do orçamento. Aplicar mantém a equipe pausada até selecionar **Continuar**. Cobertura em [replan.cjs](tests/interface/replan.cjs).

## 7. Permissões

- [x] [06-modelo.js](ui/js/06-modelo.js) decide aprovações, [07-agente.js](ui/js/07-agente.js) executa a auditoria e [17-robos.js](ui/js/17-robos.js) configura exceções por grupo. [15-processos.js](ui/js/15-processos.js) mostra processos ativos.
- [x] Consolidar permissões efetivas, origem, validade e revogação. Exibir ações sensíveis sem segredos. Abranger automações futuras ao pausar tudo e testar conflitos entre regras.

Em **Processos → Permissões**, selecione a conversa atual ou um robô. Exigir confirmação prevalece sobre a liberação automática, inclusive pelo auditor. A exceção persiste até sua remoção. As últimas 20 ações sensíveis da conversa mostram grupo, horário, decisão e estado, sem argumentos ou resultados. O histórico acompanha a retenção das mensagens.

**Pausar automações** suspende novos disparos da agenda, retornos, novas tentativas, monitoramento, email e Telegram até a retomada. Não interrompe trabalhos em curso. Tarefas vencidas podem iniciar na retomada. A pausa temporária de Robôs continua independente. Testes em [permissions.cjs](tests/interface/permissions.cjs) e [agenda.rs](src/agenda.rs).

## Como interpretar os dados

O histórico local não é um registro de faturamento. Mensagens apagadas, compactadas ou substituídas podem faltar. Um passo com texto ou chamada de ferramenta não comprova a entrega da tarefa. Para avaliar uma otimização, repetir as mesmas tarefas com o mesmo modelo, orçamento e ferramentas, alternar o perfil e revisar as entregas. Comparações entre conversas diferentes são descritivas.
