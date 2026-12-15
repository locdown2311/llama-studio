/* llama studio - painel de configurações */
'use strict';

/* ============================================================ configurações */
function renderSettings() {
  const st = S.settings;
  // tudo salva sozinho ao mudar; um aviso discreto confirma
  let saveT = 0;
  const saved = () => { clearTimeout(saveT); saveT = setTimeout(() => toast(L('Salvo')), 250); };
  const put = (patch) => { Object.assign(S.settings, patch); store.set('settings', S.settings); saved(); };
  const item = window.StudioChat.settingsItem;
  let key = 0;
  const indexed = (data) => item({ ...data, key: 'setting-' + ++key });
  const input = (cls, { value, ...attrs }, save) => {
    const [kind, ...classes] = cls.split('.');
    return item({ kind, class: classes.join(' '), value: value ?? '', attrs, save });
  };
  const seg = (options, value, save, extra) => item({ kind: 'segment', options, value, save, ...extra });
  const select = (options, value, save) => item({ kind: 'select', options, value, save });
  const note = (text) => item({ kind: 'note', text });
  const action = (text, icon, run, className = 'btn') => ({ kind: 'button', text, icon: icon ? svg(icon) : null, class: className, run });
  const sw = (title, description, checked, save) => indexed({ kind: 'toggle', title, description, value: !!checked, save });
  const field = (title, control, description) => indexed({ kind: 'field', title, control, description, hidden: false });
  // cada seção é uma subpágina: o menu à esquerda troca qual aparece
  const pages = [];
  const section = (id, title, icon, desc, ...body) => { pages.push({ id, title, icon, desc, body: body.flat().filter(Boolean) }); };
  const group = (title, ...body) => indexed({ kind: 'group', title, children: body.flat().filter(Boolean) });
  const layout = (className, ...children) => item({ kind: 'layout', class: className, children: children.flat().filter(Boolean) });

  // ferramentas
  const groupsBySec = {};
  for (const g of ['web', 'browser', 'computer', 'read', 'edit', 'write', 'shell', 'code', 'history', 'toolsearch', 'explore', 'ask', 'artifact', 'peers', 'schedule', 'todo', 'notebook', 'interface', 'email', 'monitor', 'image']) (groupsBySec[TOOL_INFO[g].sec] ||= []).push(g);
  const toolGrid = layout('tgrid', Object.values(groupsBySec).flat().map((g) => sw(TOOL_INFO[g].title, TOOL_INFO[g].desc, S.settings.tools[g], (v) => { S.settings.tools[g] = v; store.set('settings', S.settings); saveKit(); updatePickers(); saved(); })));

  section('model', L('Modelo'), 'cpu', L('Como o modelo responde em todas as conversas.'),
    field(L('Prompt de sistema'), input('textarea.textarea', { rows: 5, value: st.systemPrompt, placeholder: L('Ex.: Responda sempre em português do Brasil, de forma direta.') }, (x) => put({ systemPrompt: x.value })), L('Vai antes das informações do espaço de trabalho e das habilidades.')),
    group(L('Amostragem'),
      layout('row',
        field(L('Temperatura'), input('input.input', { value: st.temperature, placeholder: L('padrão do servidor'), inputmode: 'decimal' }, (x) => put({ temperature: x.value.trim() }))),
        field(L('Top P'), input('input.input', { value: st.topP, placeholder: L('padrão do servidor'), inputmode: 'decimal' }, (x) => put({ topP: x.value.trim() }))),
        field(L('Máximo de tokens'), input('input.input', { value: st.maxTokens, placeholder: L('sem limite'), inputmode: 'numeric' }, (x) => put({ maxTokens: x.value.trim() }))))),
    group(L('Raciocínio e imagens'),
      field(L('Raciocínio nas conversas novas'), select(THINK_OPTS, thinkDefault(), (x) => { put({ thinkDefault: x.value }); updatePickers(); }), L('Econômico: o modelo pensa no começo de cada pedido, quando algo falha e na conferência final; nos passos seguintes (ler, editar, rodar) age direto. Sanduíche: igual, mas com um pouco de raciocínio no meio. Cada conversa pode mudar pelo botão de raciocínio.')),
      field(L('Tamanho do raciocínio'), seg(THINK_LEN_OPTIONS, thinkLen(), (value) => { if (setThinkLen(value)) saved(); }, {
        label: L('Tamanho do raciocínio'), thinking: true, current: () => THINK_LEN_OPTIONS[chatHome?.thinkIndex]?.[0] ?? thinkLen(),
      }),
        L('Curto ≈ 1 mil tokens, médio ≈ 3 mil, longo ≈ 8 mil e extra longo ≈ 16 mil. No modelo local, o servidor corta o raciocínio ao atingir o limite. Nas APIs, o tamanho define o esforço de raciocínio. Extra longo requer suporte a xhigh ou um mapeamento personalizado do provedor. Se a API continuar pensando sem responder, o studio usa o limite para pedir a resposta direta. Sem limite usa o limite da página Servidor, se houver.')),
      field(L('Enviar imagens ao modelo'), seg([['auto', L('Automático ({0})', S.vision ? L('tem visão') : L('sem visão'))], ['on', L('Sempre')], ['off', L('Nunca')]], st.vision, (v) => put({ vision: v })), L('Capturas de tela e imagens coladas na mensagem.')),
      field(L('Tamanho das imagens para o modelo'), select([['1024', L('Econômico (lado maior até 1024 px)')], ['1568', L('Padrão (até 1568 px)')], ['0', L('Original')]], String(imgMaxSide()), (x) => put({ imgMax: Number(x.value) })),
        L('Imagens arrastadas, coladas e as de analyze_image vão ao modelo reduzidas a esse tamanho, em JPEG: uma captura de tela 4K cai de vários MB para algumas centenas de KB e gasta bem menos contexto. O arquivo original na pasta não muda.'))));

  // 2) Respostas: como o studio responde e conversa com você
  section('replies', L('Respostas'), 'chat', L('Como as respostas chegam e o que vem junto com elas.'),
    group(L('Como responde'),
      sw(L('Respostas enxutas'), L('Pede ao modelo para ir direto ao ponto, sem repetir o pedido nem resumir no fim o que já está na conversa.'), st.concise !== false, (v) => put({ concise: v })),
      field(L('Mensagem enviada durante a resposta'), seg([['next', L('Entra no próximo passo')], ['end', L('Espera a resposta terminar')]], st.followUp === 'end' ? 'end' : 'next', (v) => { put({ followUp: v }); renderComposer(); }),
        L('No próximo passo: o modelo lê a mensagem logo depois da ferramenta que está rodando, sem parar nem recomeçar (vale também para tarefas em segundo plano). Ctrl+Enter faz o contrário do escolhido.')),
      sw(L('Mostrar o raciocínio do modelo'), L('Os blocos de "pensando" aparecem na conversa, recolhidos.'), st.showThinking, (v) => { put({ showThinking: v }); renderMessages(); }),
      sw(L('Visual limpo'), L('Passos de trabalho agrupados em blocos ("6 passos · 4 comandos · pensou 3 vezes") que abrem ao clicar, cada passo dito em português (o comando bruto fica a um clique), coluna da conversa mais estreita, barra lateral com os projetos recentes e menos ícones na caixa de texto.'), st.cleanUI !== false, (v) => { put({ cleanUI: v }); applyTheme(); renderConvList(); renderMessages(false); drawBgBar(); }),
      sw(L('Miniatura de imagem nas respostas'), L('Quando a resposta usou imagens (capa das páginas lidas, miniaturas da pesquisa, imagens analisadas), uma miniatura aparece no canto da resposta; clicar abre todas.'), st.answerThumbs !== false, (v) => { put({ answerThumbs: v }); renderMessages(false); }),
      sw(L('Recolher os passos ao terminar'), L('Quando a resposta termina, as ferramentas usadas viram uma linha ("Trabalhou 2 min · 14 passos · 3 arquivos alterados") que abre ao clicar.'), st.collapseTurns !== false, (v) => { put({ collapseTurns: v }); renderMessages(false); }),
      sw(L('Título automático'), L('Depois da primeira resposta, um modelo escreve um título curto para a conversa (usa a API de segundo plano, se houver). Renomear à mão desliga para aquela conversa.'), st.autoTitle !== false, (v) => put({ autoTitle: v })),
      sw(L('Sugestões de continuação'), L('No fim de cada resposta, 2 ou 3 botões com o próximo pedido provável (um toque envia). Gera com uma resposta curta da API de segundo plano, da API da conversa ou do modelo local.'), st.followups !== false, (v) => put({ followups: v })),
      sw(L('Comparar respostas de vez em quando'), L('Com outra API pronta, 1 em cada ~15 respostas sem ferramentas também é gerada por ela e você escolhe a melhor (no máximo uma vez a cada 10 minutos). O placar fica no menu da conversa.'), st.abAuto !== false, (v) => put({ abAuto: v }))),
    group(L('Aprender com a conversa'),
      field(L('Criar habilidades sozinho'), seg([['off', L('Desligado')], ['ask', L('Perguntar')], ['auto', L('Automático')]], st.autoSkill || 'ask', (v) => put({ autoSkill: v })),
        L('Quando uma tarefa dá certo (alterou arquivos ou usou várias ferramentas), o studio tenta resumir o procedimento numa habilidade. Perguntar: mostra a sugestão na conversa para você revisar; Automático: salva direto (dá para apagar depois).')),
      note(L('A sugestão nunca entra no catálogo do modelo sem você ativar (no modo Perguntar).'))),
    group(L('Ramos'),
      sw(L('Ramo com pasta própria'), L('Ao ramificar uma conversa, o ramo ganha uma pasta só dele, com o git (worktree, se a pasta for de um repositório; senão, uma cópia sem node_modules e afins). O que o ramo mudar não mexe na original; pela faixa do ramo você vê as mudanças e leva para a original. Precisa do Git instalado.'), S.settings.forkWs !== false, (v) => put({ forkWs: v }))),
    group(L('Perguntas com sugestões'),
      field(L('Quanto o modelo pergunta'), seg([['pouco', L('Só o essencial')], ['', L('Equilibrado')], ['muito', L('Sempre que houver dúvida')]], st.askLevel || '', (v) => put({ askLevel: v })),
        L('Só o essencial: pergunta apenas quando errar sairia caro. Sempre que houver dúvida: confirma abordagem, escopo e formato antes de começar tarefas maiores.')),
      note(L('Para desligar as perguntas: Ferramentas → "Perguntar com sugestões", ou numa conversa só pelo menu ⋯ dela.'))),
    group(L('Segundo plano'),
      HUB ? sw(L('Rodar as tarefas em segundo plano'), L('O agente roda no studio (do PC ou da nuvem), não nesta tela: dá para fechar o app ou apagar a tela, e chega uma notificação quando termina. Padrão: ligado no celular.'), bgMode(), (v) => put({ bgTasks: v })) : null,
      field(L('Tarefa em segundo plano sem resposta'), seg([['', L('Esperar')], ['5', '5 min'], ['15', '15 min'], ['60', L('1 hora')]], String(st.askTimeout || ''), (v) => put({ askTimeout: Number(v) || 0 })),
        L('Com o app fechado, depois desse tempo sem resposta a uma pergunta o modelo segue com a opção recomendada e diz qual escolheu.'))));

  section('schedules', L('Tarefas agendadas'), 'clock', L('Pedidos que rodam sozinhos num horário, em segundo plano, com aviso quando terminam.'), { kind: 'schedules', model: schedulesPage() });
  section('memory', L('Memória'), 'bookmark', L('Fatos sobre você e sobre cada projeto que o modelo lembra entre conversas.'),
    sw(L('Usar a memória'), L('O que está guardado entra nas conversas novas.'), memOn(), (v) => put({ memory: v })),
    sw(L('O modelo guarda sozinho'), L('Preferências e fatos duradouros que você contar. Desligado: só quando você pedir ("lembre que...").'), memAuto(), (v) => put({ memoryAuto: v })),
    { kind: 'memory', model: memoryPage() });

  // buscador da pesquisa na web
  const ws0 = S.info.webSearch || {};
  const wsSave = async (patch) => { try { await api('/api/config', { webSearch: patch }); S.info = observeState(await api('/api/state')); saved(); } catch (e) { toast(e.message, 'err'); } };
  const wsKey = input('input.input.mono', { type: 'password', placeholder: ws0.hasKey ? L('(chave guardada; digite para trocar)') : L('chave da API do Brave Search'), autocomplete: 'off' }, (x) => wsSave({ key: x.value.trim() }));
  const wsUrl = input('input.input.mono', { value: ws0.url || '', placeholder: 'http://localhost:8888' }, (x) => wsSave({ url: x.value.trim() }));
  const wsKeyF = field(L('Chave do Brave Search'), wsKey, L('Grátis até 2.000 pesquisas por mês em api-dashboard.search.brave.com. Mais estável que o DuckDuckGo.'));
  const wsUrlF = field(L('Endereço do SearXNG'), wsUrl, L('Um SearXNG seu, com format=json ligado no settings.yml.'));
  const wsShow = (p) => { wsKeyF.hidden = p !== 'brave'; wsUrlF.hidden = p !== 'searxng'; };
  wsShow(ws0.provider || '');
  const webGroup = group(L('Pesquisa na web'),
    field(L('Buscador'), seg([['', L('DuckDuckGo (sem chave)')], ['brave', 'Brave Search'], ['searxng', 'SearXNG']], ws0.provider || '', (v) => { wsShow(v); wsSave({ provider: v }); }), L('Se o buscador escolhido falhar, o studio tenta o DuckDuckGo e depois o Bing.')),
    wsKeyF, wsUrlF,
    sw(L('Conferir as afirmações da pesquisa'), L('Depois de uma resposta que usou a web, outro modelo confere cada afirmação contra as páginas lidas e aponta o que ficou sem fonte. Usa a API do auditor (ou o modelo da conversa).'), st.verifyClaims !== false, (v) => put({ verifyClaims: v })));

  const imgAi = { provider: 'none', ...(st.imageAi || {}) };
  section('tools', L('Ferramentas'), 'hammer', L('O que o modelo pode usar. Também dá para ligar e desligar pela barra do chat.'),
    toolGrid,
    webGroup,
    group(L('Imagens com IA'), { kind: 'image-ai', model: imageAiSettings(imgAi, (value) => put({ imageAi: value })) }, note(L('Vale para o chat, com a ferramenta Imagens ligada. Cada robô escolhe o seu em Robôs › Editar.'))),
    group(L('Limites'),
      layout('row',
        field(L('Passos com ferramentas por resposta'), input('input.input', { value: st.maxSteps, inputmode: 'numeric' }, (x) => put({ maxSteps: Number(x.value) || 40 })), L('Limite base. Se a tarefa está avançando (lista de tarefas, arquivos alterados), o studio dá mais passos sozinho, até 3 vezes isso. Repetições sem resultado novo são interrompidas antes.')),
        field(L('Passos de cada subagente'), input('input.input', { value: st.explorerSteps, inputmode: 'numeric' }, (x) => put({ explorerSteps: Number(x.value) || 20 })))),
      layout('row',
        field(L('Agentes ao mesmo tempo por conversa'), input('input.input', { value: st.agentMax ?? '', placeholder: '4', inputmode: 'numeric' }, (x) => put({ agentMax: Math.min(8, Math.max(0, Math.round(Number(x.value) || 0))) })), L('Vagas para agentes rodando juntos numa conversa (de 1 a 8). Cada agente é uma conversa inteira: mais vagas gastam mais.'))),
      layout('row',
        field(L('Exploradores em paralelo'), input('input.input', { value: st.maxConcurrentExplorers ?? '', placeholder: '3', inputmode: 'numeric' }, (x) => put({ maxConcurrentExplorers: Number(x.value) || 0 }))),
        field(L('Encerrar subagente parado após (min)'), input('input.input', { value: st.subStallMin ?? 15, inputmode: 'numeric' }, (x) => put({ subStallMin: Math.max(0, Number(x.value) || 0) })), L('Sem nenhum passo novo nesse tempo (comando que não termina, API que não responde), o subagente é encerrado e entrega o que já fez. 0 = nunca.'))),
      sw(L('Cursor próprio no controle do PC'), L('O studio age com uma seta verde dele, sem usar o seu mouse e sem tirar sua janela da frente: você continua usando o computador. Jogos e alguns programas ainda precisam do mouse de verdade (o modelo usa quando o clique não funciona, e o seu cursor volta para onde estava).'), st.pcOwnCursor !== false, (v) => put({ pcOwnCursor: v })),
      sw(L('Controle do computador sem pedir permissão'), L('Abrir programas, clicar, mover o mouse e digitar sem confirmar cada ação. Você vê o que acontece na tela; para interromper, use Parar.'), !!st.trustComputer, (v) => put({ trustComputer: v })),
      sw(L('Executar em paralelo'), L('Quando o modelo pede várias coisas de uma vez, o studio roda juntas o que não conflita: leituras e buscas, arquivos diferentes, comandos independentes. Mudar de tipo (escrever e depois rodar) ou mexer no mesmo arquivo espera o anterior.'), st.parallelTools !== false, (v) => put({ parallelTools: v })),
      sw(L('Socorro para modelos que erram ferramentas'), L('Chamada escrita como texto (<tool_call>, [TOOL_CALLS], call:x{…} e outros formatos de modelos locais) vira chamada de verdade; resposta cortada pelo limite continua; "vou pesquisar…" sem chamar nada recebe um empurrão para agir; e, ao parar por limite ou repetição, o modelo ainda escreve a resposta com o que já tem. Ideias e código adaptados do Unsloth Studio.'), st.healCalls !== false, (v) => put({ healCalls: v })),
      sw(L('Perguntar antes de bloquear pastas fora da de trabalho'), L('Quando o agente tenta ler ou gravar fora da pasta de trabalho, aparece um pedido no chat: Permitir (só essa vez), Liberar a pasta nesta conversa ou Negar. Desligado, o acesso é só recusado, como antes.'), st.askOutside !== false, (v) => put({ askOutside: v })),
      sw(L('Modo autônomo sem limites'), L('Em segundo plano e nas metas ninguém está olhando: sem teto de passos (do agente e dos subagentes) e sem pedir aprovação. O auditor, se ligado, continua olhando o que altera algo, e repetições sem resultado novo ainda encerram a vez.'), st.autoUnlimited !== false, (v) => put({ autoUnlimited: v })),
      sw(L('Conferir antes de concluir'), L('Se a resposta mudou arquivos e nada rodou depois, o modelo recebe uma lista para conferir (rodar build/testes, comparar com o pedido) antes de dar a resposta final. Uma vez por resposta.'), st.checkBeforeDone !== false, (v) => put({ checkBeforeDone: v })),
      sw(L('Subagentes podem abrir o navegador'), L('Desligado, os subagentes pesquisam e leem páginas pelo servidor (web_search/web_fetch), sem abrir janela. Ligue se eles precisarem de sites com login ou que dependem de JavaScript.'), st.explorerBrowser === true, (v) => put({ explorerBrowser: v })),
      sw(L('Manual do projeto'), L('O studio guarda fatos duráveis de cada projeto (como rodar, onde fica cada coisa, armadilhas, suas preferências) e o agente lê no começo das conversas. Cresce sozinho depois de tarefas e metas. Ver e editar: menu ⋯ da conversa › Manual do projeto.'), st.manual !== false, (v) => put({ manual: v })),
      sw(L('Estudar o projeto com o PC parado'), L('Depois de 10 minutos sem você mexer e sem nada rodando, uma API de fundo ou da equipe de exploradores estuda o projeto aberto (no máximo uma vez por dia) e preenche o manual. Para assim que você volta.'), st.idleStudy !== false, (v) => put({ idleStudy: v })),
      sw(L('Reaproveitar planos'), L('Meta ou coordenação concluída guarda o plano que deu certo; um objetivo parecido começa com ele como ponto de partida.'), st.planReuse !== false, (v) => put({ planReuse: v })),
      sw(L('Metas longas renovam o contexto'), L('Entre rodadas, se a conversa passar de 120 mil tokens (ou metade do contexto do modelo), o histórico vira um resumo de estado e a meta segue com contexto limpo: mais barato e com menos erro. As mensagens antigas continuam consultáveis.'), st.goalFresh !== false, (v) => put({ goalFresh: v })),
      sw(L('Coordenador: trabalhador por área'), L('Tarefas da mesma área (backend, ui, testes… ou a pasta dos arquivos) vão para a mesma API e chegam sabendo o que os anteriores daquela área leram e fizeram. Menos releitura de arquivos.'), st.coordAreas !== false, (v) => put({ coordAreas: v })),
      sw(L('Coordenador: trabalhadores como agentes reais'), L('No /coordenar, quem implementa e quem testa vira um agente de verdade: uma conversa própria, com todas as ferramentas, conectores e skills, que você pode abrir e acompanhar pelo cartão. Pesquisa e revisão seguem com o explorador, mais leve. Desligado: todos usam o explorador, como antes.'), st.coordAgents !== false, (v) => put({ coordAgents: v })),
      sw(L('Coordenador: evidência visual nos testes'), L('O testador abre o projeto no navegador e tira capturas do que foi pedido funcionando; elas aparecem no cartão da tarefa. Só quando o projeto tem algo que abre no navegador.'), st.coordEvidence !== false, (v) => put({ coordEvidence: v })),
      sw(L('Coordenador: aprovar as mudanças no fim'), L('No /coordenar, as implementações aprovadas pela revisão esperam numa cópia do repositório, e nada entra na sua pasta até você clicar em Aplicar no cartão final da Equipe (dá para ver as mudanças antes). Quem testa trabalha numa cópia com tudo aplicado. Liga as cópias isoladas junto. Também dá para escolher por vez com --aprovar.'), st.coordApprove === true, (v) => put({ coordApprove: v })),
      sw(L('Coordenador: cada implementação numa cópia do repositório'), L('No /coordenar, quem implementa trabalha numa cópia própria (git worktree) feita do estado atual da pasta, e as mudanças aprovadas voltam como patch, sem commit no seu branch. Builds e testes em paralelo não se atrapalham; em projetos que compilam do zero (Rust, C++) cada cópia compila tudo de novo. Também dá para escolher por vez com --isolar ou --junto.'), st.coordIsolate === true, (v) => put({ coordIsolate: v })),
      sw(L('Subagentes podem escrever'), L('O modelo pode dar a um subagente arquivos ou pastas para criar e editar (só eles; dois subagentes não dividem arquivo). Cada alteração passa pelo auditor e pelas suas permissões, com ponto de restauração. Desligado, os subagentes só leem.'), st.subWrite !== false, (v) => put({ subWrite: v })),
      sw(L('Catálogo de skills'), L('O modelo vê uma linha de cada skill instalada (nome e quando usar) e carrega sozinho a que servir com use_skill, sem você precisar ativar. Desligado, só entram as skills que você ativa ou que o pedido cita.'), st.skillCatalog !== false, (v) => put({ skillCatalog: v }))));

  const routing = routingSettings(put);
  section('auto', L('Recursos automáticos'), 'signpost', L('A seleção automática vale por pedido. As regras locais respeitam conectores desligados e mantêm suas escolhas manuais.'), { kind: 'routing', model: routing });

  const economy = economySettings();
  section('economy', L('Economia de tokens'), 'dollar', L('O studio aprende com as conversas anteriores do mesmo projeto para gastar menos nas próximas, sem mexer no modelo. Adaptado do TokenEconomizer (Microsoft Research).'),
    field(L('Perfil de desempenho'), select([['quality', L('Qualidade máxima')], ['balanced', L('Equilibrado')], ['speed', L('Velocidade')]], performanceProfile(), (v) => { put({ performanceProfile: v.value }); renderComposer(); }), L('Qualidade máxima mantém os resultados até o resumo e suspende previsões e a remoção de ferramentas sem uso. Equilibrado respeita seus ajustes. Velocidade encurta resultados de subagentes mais cedo e limita o início da compactação automática a 60% do contexto.')),
    action(L('Desempenho dos modelos'), 'scale', showModelStats, 'btn sm set-action'),
    action(L('Testar contexto A/B (2 pedidos ao modelo atual)'), 'zap', runContextTest, 'btn sm set-action'),
    sw(L('Guardar ferramentas sem uso'), L('Ferramentas que ninguém usa no projeto há {0} pedidos (em 2+ conversas) ou há {1} conversas saem da lista enviada ao modelo. Ele pode trazer de volta quando precisar. Cada ferramenta a menos são centenas de tokens em todo pedido.', TE.pruneP, TE.pruneS), teOn('toolPrune'), (v) => put({ toolPrune: v })),
    sw(L('Juiz de laços'), L('Quando o agente repete a mesma ação ou o mesmo erro, um modelo rápido (a API do auditor ou de fundo) decide se ele travou. Só então ele recebe uma orientação para mudar de rumo; se continuar, a resposta para. Sem juiz, vale o aviso fixo.'), teOn('loopJudge'), (v) => put({ loopJudge: v })),
    sw(L('Aprender fatos do projeto'), L('Correções que o agente faz ("falhou assim, funcionou assado") viram fatos do projeto depois de confirmados em {0} conversas, e entram no começo das próximas. A revisão roda numa API de fundo.', TE.confirm), teOn('microSkills'), (v) => { put({ microSkills: v }); refreshEconomySettings(); }),
    { kind: 'economy', model: economy, search: ['tools', 'facts'].map((name) => ({ key: 'economy-' + name, title: economy.labels[name] })) });

  section('safety', L('Segurança'), 'shield', L('Quando o studio pede sua permissão antes de agir.'),
    field(L('Pedir confirmação antes de'), seg([['writes', L('O que altera algo')], ['all', L('Qualquer ferramenta')], ['never', L('Nunca perguntar')]], st.approval, (v) => put({ approval: v })), L('Arquivos, comandos e ações de conectores que alteram algo. Conectores marcados como confiáveis (escudo no cartão do conector) não perguntam.')),
    action(L('Confiança e carregamento de cada conector'), 'plug', () => setView('mcp'), 'btn sm set-action'));

  section('workflows', L('Workflows'), 'code', L('Scripts JS reutilizáveis que o modelo roda com run_workflow: o corpo fica em dados/workflows e só o nome e os parâmetros entram no contexto.'), { kind: 'workflows', model: workflowSettings() });

  const auditPolicy = input('textarea.textarea.mono', { rows: 10, value: st.auditPolicy || AUDIT_POLICY },
    ({ value }) => put({ auditPolicy: value.trim() === AUDIT_POLICY.trim() ? '' : value }));
  const auditOptions = layout('form',
    sw(L('Ações seguras passam direto'), L('Criar e editar arquivos na pasta (sempre há ponto de restauração) e comandos que só compilam, testam ou leem dentro dela são aprovados sem chamar o modelo: a ação não espera e o cache da conversa não se perde.'), st.auditReversible !== false, (v) => put({ auditReversible: v })),
    sw(L('Confiar numa ferramenta depois de 3 aprovações'), L('Na mesma conversa, uma ferramenta que o auditor já aprovou 3 vezes com risco baixo passa direto, a não ser que os argumentos tenham algo perigoso (apagar, formatar, matar processo...).'), st.auditLearn !== false, (v) => put({ auditLearn: v })),
    sw(L('Auditar também as ferramentas de conectores'), L('Debuggers, bancos de dados e APIs também passam por ele. As que só leem passam direto.'), st.auditMcp, (v) => put({ auditMcp: v })),
    field(L('O auditor aprova sozinho'), select([['baixo', L('Só risco baixo')], ['medio', L('Até risco médio')]], st.auditMax || 'baixo', (x) => put({ auditMax: x.value })), L('Acima disso, ou se ele tiver dúvida, a ação espera você com a análise dele, mesmo em "Nunca perguntar".')),
    field(L('Política do auditor'), auditPolicy, L('Regras que ele segue para decidir. Escreva o que é seguro e o que deve sempre passar por você.')),
    { kind: 'button', class: 'btn sm tw:self-start', text: L('Restaurar a padrão'), run() {
      auditPolicy.value = AUDIT_POLICY;
      store.set('settings', Object.assign(S.settings, { auditPolicy: '' }));
      toast(L('Política padrão restaurada'));
    } });
  auditOptions.hidden = !st.auditor;
  section('auditor', L('Auditor'), 'eye', L('Um subagente que lê cada ação, avalia o risco e aprova sozinho o que é seguro. Funciona até em "Nunca perguntar".'),
    sw(L('Auditor de ações'), L('Um subagente avalia o risco de cada ação e aprova sozinho o que é seguro.'), st.auditor, (v) => { put({ auditor: v }); auditOptions.hidden = !v; }), auditOptions);

  section('context', L('Contexto'), 'brain', L('O que o modelo recebe no começo e o que fazer quando a conversa fica longa demais.'),
    group(L('Pré-leitura'),
      sw(L('Pré-leitura da pasta de trabalho'), L('O modelo recebe um mapa curto da pasta (estrutura, tipos de arquivo, README) no começo da conversa, sem gastar chamadas de ferramenta. Montado sem o modelo.'), st.projMap === true, (v) => put({ projMap: v })),
      sw(L('Resumir a pasta com o modelo'), L('Uma vez por pasta, quando o servidor estiver livre, o modelo escreve um resumo de 6 linhas que vai junto com o mapa.'), st.projSummary === true, (v) => put({ projSummary: v }))),
    group(L('Compactação'),
      sw(L('Compactar automaticamente'), L('Resume a conversa quando passar do limite abaixo{0}.', S.nCtx ? L(' (contexto de {0} tokens)', S.nCtx.toLocaleString(LOCALE)) : ''), st.autoCompact, (v) => put({ autoCompact: v })),
      layout('row',
        field(L('Compactar ao chegar em'), item({ kind: 'range', attrs: { min: 30, max: 95, step: 5 },
          value: Math.max(30, Math.min(95, Number(st.compactAt) || 30)), format: (v) => v + L('% do contexto'),
          save: (x) => put({ compactAt: Number(x.value) }),
        })),
        field(L('O que resumir'), select([['meio', L('O meio (guarda início e fim)')], ['inicio', L('O começo (guarda só o fim)')]], st.compactMode || 'meio', (x) => put({ compactMode: x.value })))),
    group(L('O modelo cuida do contexto'),
      sw(L('Medidor para o modelo'), L('Depois de cada passo, o modelo vê uma linha com o tamanho do contexto, quanto veio do cache, o passo e o tempo. Assim ele decide sozinho quando ler menos ou enxugar.'), st.modelMeter !== false, (v) => put({ modelMeter: v })),
      sw(L('Esquecer resultados (forget)'), L('Cada resultado de ferramenta ganha um número (#N) e o modelo pode trocar os que já aproveitou por uma nota curta, liberando contexto antes da compactação automática.'), st.selfPrune !== false, (v) => put({ selfPrune: v })))));

  // nível do usuário (inferido pelo comportamento, com troca manual): o
  // valor vem do servidor; a escolha manual vence a inferência.
  const nivelBox = layout('', note(L('Carregando...')));
  const nomeNivel = (n) => n === 'iniciante' ? L('Iniciante') : n === 'intermediario' ? L('Intermediário') : n === 'avancado' ? L('Avançado') : n;
  const drawNivel = async () => {
    let n = S.nivel;
    try { n = (await api('/api/nivel')).nivel || n; S.nivel = n; } catch { /* mantém o que há */ }
    const cur0 = n?.manual ? n.atual : 'auto';
    nivelBox.children = [
      seg([['auto', L('Automático')], ['iniciante', L('Iniciante')], ['intermediario', L('Intermediário')], ['avancado', L('Avançado')]], cur0, async (v) => {
        try { S.nivel = (await api('/api/nivel/manual', { nivel: v })).nivel; } catch (e) { toast(e.message, 'err'); }
        drawNivel();
      }),
      note(n ? L('Atual: {0}{1} — o studio infere sozinho pelo que você faz (perguntas simples, edição de código, robôs, metas) e ajusta as perguntas e as explicações. Sua escolha manual sempre vence.', nomeNivel(n.atual), n.manual ? L(' (manual)') : L(' (automático)')) : L('Carregando...')),
    ];
  };
  drawNivel();

  section('look', L('Aparência e idioma'), 'palette', null,
    sw(L('Modo simples'), L('Para quem só quer perguntar: some com as ferramentas, os seletores, o raciocínio e os detalhes técnicos; fica a caixa de mensagem e as respostas. O studio decide o resto sozinho. Dá para voltar aqui a qualquer momento.'), simpleMode(), (v) => { put({ simple: v }); applySimple(); }),
    field(L('Seu nível'), nivelBox, L('O studio observa como você usa (perguntas, código, robôs, metas) e ajusta o quanto pergunta e explica. Escolher um nível aqui desliga a inferência automática.')),
    field(L('Idioma'), seg(STUDIO_LANGUAGES, LANG, setLang)),
    field(L('Animações'), select([['off', L('Desativado')], ['subtle', L('Discreto')], ['fluid', L('Fluido')], ['expressive', L('Expressivo')]],
      st.motion || 'fluid', (x) => { put({ motion: x.value }); applyTheme(); }), L('A opção de reduzir movimento do sistema tem prioridade.')),
    field(L('Densidade'), seg([['comfortable', L('Confortável')], ['compact', L('Compacta')]], st.density || 'comfortable', (v) => { put({ density: v }); applyTheme(); })),
    field(L('Tema'), seg([['auto', L('Automático')], ['dark', L('Escuro')], ['light', L('Claro')]], st.theme, (v) => { put({ theme: v }); applyTheme(); })),
    field(L('Paleta'), seg([['teal', L('Verde-petróleo')], ['cobalt', L('Cobalto')]], st.palette === 'cobalt' ? 'cobalt' : 'teal', (v) => { put({ palette: v }); applyTheme(); }),
      L('Cobalto: azul, leitura em branco, fonte Inter e código sem caixa (inspirada no OpenWorker).')));

  if (S.info.native) section('window', L('Janela'), 'monitor', L('Como a janela do studio usa o sistema.'),
    sw(L('Usar a placa de vídeo para desenhar a janela'), L('Desligado, a janela não ocupa VRAM do modelo. Vale na próxima vez que a janela abrir.'), S.info.windowGpu, async (v) => { await api('/api/config', { windowGpu: v }); S.info.windowGpu = v; saved(); }),
    sw(L('Fechar a janela deixa o studio na bandeja'), L('A janela é destruída e a memória dela volta para o sistema.'), S.info.closeToTray !== false, async (v) => { await api('/api/config', { closeToTray: v }); S.info.closeToTray = v; saved(); }));

  const apis = apiSettings(put, saved);
  section('api', L('API externa'), 'globe', S.info.cloud ? L('Escolha um provedor, informe a chave e selecione um modelo para conversar na nuvem.') : L('Provedores de IA na internet para tirar trabalho do modelo local, cada função no que você escolher. Auditor e exploradores pela API não ocupam slot do llama-server, então a conversa nunca perde o cache por causa deles. Se a API falhar (sem internet, limite do plano grátis), volta para o modelo local.'), { kind: 'apis', model: apis, search: apis.search });

  const sandbox = sandboxSettings();
  section('sandbox', L('Isolamento'), 'box', L('Opcional: os comandos dos agentes rodam num Linux próprio de cada pasta de trabalho (WSL2), que só enxerga essa pasta. O resto do disco e os programas do Windows ficam de fora. Os comandos comuns já vêm instalados, e o que faltar o agente baixa com apk add.'), {
    kind: 'sandbox', model: sandbox, search: ['distro', 'packages', 'enabled', 'network'].map((name) => ({
      key: 'sandbox-' + name, title: sandbox.labels[name], desc: sandbox.labels[name + 'Hint'] || '',
    })),
  });

  section('portable', L('Dados portáteis'), 'cloud', L('Publique uma versão na conta e revise antes de importar em outro dispositivo.'), {
    kind: 'portable', model: portableSettings(), search: [],
  });
  const backup = backupSettings();
  section('backup', L('Backup'), 'archive', L('Uma cópia das conversas, personalidades, projetos, prompts, configurações, habilidades e conectores numa pasta. Use a pasta do Google Drive para computador e ela vai para a nuvem sozinha.'), {
    kind: 'backup', model: backup, search: ['folder', 'every', 'keep', 'keys'].map((name) => ({
      key: 'backup-' + name, title: backup.labels[name], desc: backup.labels[name + 'Hint'] || '',
    })),
  });

  if (!S.info.cloud) {
    const cloud = cloudSettings();
    section('cloud', L('Nuvem'), 'cloud', L('Use este studio pelo celular ou por qualquer navegador. Com o PC ligado, tudo roda aqui (modelo local, ferramentas, arquivos); desligado, sua conta continua na nuvem com as conversas sincronizadas e uma pasta própria, só com as APIs.'), {
      kind: 'cloud', model: cloud, search: ['url', 'email', 'password', 'device', 'code', 'enabled'].map((name) => ({
        key: 'cloud-' + name, title: cloud.labels[name], desc: cloud.labels[name + 'Hint'] || '',
      })),
    });
  }

  section('share', L('Compartilhar'), 'share', L('Exporte suas configurações num arquivo para outra pessoa (ou outro PC) importar. Tokens e chaves dos conectores nunca saem: quem importa preenche os dele.'),
    layout('set-actions', action(L('Exportar configurações'), 'download', exportDialog),
      action(L('Importar um pacote'), 'folderOpen', () => importDialog())));

  section('updates', L('Atualizações'), 'refresh', null, { kind: 'updates', model: updateSettings() });

  if (st.advanced) {
    const esc = st.escalate || {};
    const putEsc = (o) => put({ escalate: { ...(S.settings.escalate || {}), ...o } });
    const msel = select([['', L('Escolha o modelo maior')], ...(S.models.models || []).map((m) => [m.id, L('{0} · contexto {1}', m.name, fmtK(m.context))])], esc.model || '', (x) => putEsc({ model: x.value }));
    section('tests', L('Testes'), 'flask', L('Funções em teste. Podem mudar ou sair nas próximas versões.'),
      group(L('Escalar para um modelo maior'),
        sw(L('Escalar quando o modelo travar'), L('Depois de falhas seguidas de ferramenta, ou da mesma chamada falhando de novo, o studio troca o modelo carregado por um maior e ele continua a tarefa de onde parou.'), esc.on === true, (v) => putEsc({ on: v })),
        field(L('Modelo maior'), msel, L('Carregar leva de segundos a minutos, conforme o tamanho. Não escala se outra conversa estiver usando o servidor, nem em segundo plano ou numa meta.')),
        layout('row',
          field(L('Escalar depois de'), seg([['2', L('2 falhas')], ['3', L('3 falhas')], ['4', L('4 falhas')]], String(esc.after || 3), (v) => putEsc({ after: Number(v) }))),
          field(L('Depois da tarefa'), seg([['voltar', L('Volta ao modelo da conversa')], ['ficar', L('Fica no maior')]], esc.then || 'voltar', (v) => putEsc({ then: v })), L('Voltar troca de novo no próximo pedido.')))),
      group(L('Execução'),
        sw(L('Adiantar leituras'), L('Assim que o modelo termina de escrever uma chamada de leitura (ler arquivo, listar, procurar, buscar na web), ela já roda, sem esperar o resto da resposta. Leituras que pediriam aprovação ou auditoria não são adiantadas. As adiantadas aparecem com ⚡ no tempo.'), st.specTools === true, (v) => put({ specTools: v })),
        sw(L('Prever a próxima leitura'), L('Quando uma ferramenta termina, o studio já roda a leitura que costuma vir depois, enquanto o modelo ainda pensa: depois de uma busca na web, abre as 3 primeiras páginas; depois de procurar arquivos, lê os 3 primeiros. O resultado só é usado se o modelo pedir exatamente aquilo (senão é descartado), e só vale para leituras que não pedem aprovação. As previstas aparecem com 🔮 no tempo.'), st.pasteSpec === true, (v) => put({ pasteSpec: v })),
        sw(L('Conectores só pelo código'), L('As ferramentas dos conectores saem da lista e o modelo as usa dentro do execute_code: várias chamadas num código só, e o resultado bruto fica fora do contexto (só volta o que o código devolver). Com aprovação para alterações, cada execute_code pede a sua.'), st.codeMode === true, (v) => put({ codeMode: v }))),
      // ideia do Freehand (Microsoft Research): para modelos de ponta, menos regras e o modelo no controle
      group(L('Modo do agente nas APIs'),
        field(L('Modo'), seg([['', L('Normal')], ['lean', L('Enxuto')], ['bash', L('Só o terminal')]], st.harness || '', (v) => put({ harness: v })),
          L('Só nas conversas com um modelo de API (não nos robôs). Enxuto: instruções curtas (só o ambiente, sem as regras do studio), o medidor e o forget, e o studio só compacta à beira do limite. Só o terminal: o mesmo, com run_command e os jobs como únicas ferramentas. Funciona melhor com modelos grandes; com modelos menores costuma piorar.'))));
  }

  section('advanced', L('Avançado'), 'sliders', null,
    sw(L('Modo avançado'), L('Mostra a subpágina Testes, com funções experimentais.'), st.advanced === true, (v) => { put({ advanced: v }); renderSettings(); }),
    field(L('Endereço do llama-server'), input('input.input.mono', { value: S.info.llamaUrl || '' }, async (x) => {
      const v = x.value.trim(); if (!v || v === S.info.llamaUrl) return;
      await api('/api/config', { llamaUrl: v }); S.info.llamaUrl = v; checkHealth(); saved();
    }), L('Muda sozinho quando você salva a página Servidor. Ajuste só se o llama-server roda em outro lugar.')),
    { kind: 'notices', model: noticeSettings(), search: [{ key: 'notices', title: L('Avisos recentes') }] });

  SET_PAGES = pages;
  let cur0 = setPage && pages.some((p) => p.id === setPage) ? setPage : (store.get('setPage') || 'model');
  setPage = null;
  if (!pages.some((p) => p.id === cur0)) cur0 = 'model';
  showSetPage(cur0);
}

/* As configurações são um painel só: as subpáginas de ajuste e as páginas de recursos (servidor,
   conectores, habilidades...) ficam no mesmo menu. Os itens da barra lateral são atalhos para elas. */
let SET_EMBED;
localizeData(() => {
  SET_EMBED = [['server', L('Servidor'), 'server'], ['mcp', L('Conectores'), 'plug'], ['plugins', L('Plugins'), 'puzzle'], ['skills', L('Habilidades'), 'sparkles'], ['personas', L('Personalidades'), 'user'], ['tools', L('Utilitários'), 'wrench']];
});
let SET_GROUPS;
localizeData(() => {
  SET_GROUPS = [[L('Conversa'), ['set:model', 'set:replies', 'set:memory', 'set:schedules', 'set:tools', 'set:auto', 'set:context', 'set:economy']], [L('Modelos e recursos'), ['set:api', 'v:server', 'v:mcp', 'v:plugins', 'v:skills', 'set:workflows', 'v:personas', 'v:tools']], [L('Segurança'), ['set:safety', 'set:auditor', 'set:sandbox']], [L('Sistema'), ['set:look', 'set:window', 'set:backup', 'set:portable', 'set:cloud', 'set:share', 'set:updates', 'set:advanced', 'set:tests']]];
});
let SET_PAGES = [];
let setPage = null;
function openSettings(page) { setPage = page; setView('settings'); }
function showSetPage(id) {
  const p = SET_PAGES.find((x) => x.id === id); if (!p) return;
  const scroller = $('#view-settings');
  const previous = store.get('setPage');
  const switching = S.view === 'settings' && previous !== id && settingsNavigation?.active === 'set:' + previous;
  if (switching) paneScroll.set('set:' + previous, scroller.scrollTop);
  store.set('setPage', id);
  window.StudioChat.renderSettingsContent($('#settings-form'), { id: 'set-' + id, title: p.title, description: p.desc, body: p.body });
  if (id === 'economy') refreshEconomySettings();
  scroller.scrollTop = paneScroll.get('set:' + id) || 0;
  if (switching) {
    const forward = SET_PAGES.indexOf(p) > SET_PAGES.findIndex(page => page.id === previous);
    window.StudioChat.slidePane($('#set-pane'), forward, 'settings-switch');
  }
  drawSetNav('set:' + id);
}
const CLOUD_HIDE = ['v:server', 'set:sandbox', 'set:window', 'set:updates', 'set:cloud'];
/* Busca: acha qualquer ajuste pelo nome ou pela descrição, sem ligar para acentos */
const fold = (t) => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
let settingsNavigation;
function setSearchIndex() {
  const out = [];
  for (const p of SET_PAGES) {
    if (S.info.cloud && CLOUD_HIDE.includes('set:' + p.id)) continue;
    out.push({ page: p, title: p.title, desc: p.desc || '' });
    const collect = (entries) => entries.forEach((entry) => {
      if (entry.title && entry.key && !entry.hidden) {
        out.push({ page: p, key: entry.key, title: entry.title, desc: entry.description || '' });
      }
      const hits = typeof entry.search === 'function' ? entry.search() : entry.search;
      for (const hit of hits || []) out.push({ page: p, ...hit });
      if (entry.children) collect(entry.children);
    });
    collect(p.body);
  }
  for (const [id, t] of SET_EMBED) if (!(S.info.cloud && CLOUD_HIDE.includes('v:' + id))) out.push({ view: id, title: t, desc: '' });
  return out;
}
function runSetSearch(q0) {
  const q = fold(q0).trim();
  if (!q) { showSetPage(store.get('setPage') || 'model'); return; }
  if (S.view !== 'settings') setView('settings');
  const words = q.split(/\s+/);
  const hits = setSearchIndex().map((it) => {
    const title = fold(it.title), desc = fold(it.desc);
    if (!words.every((word) => title.includes(word) || desc.includes(word))) return null;
    return { it, score: (words.every((word) => title.includes(word)) ? 2 : 0) + (title.startsWith(words[0]) ? 1 : 0) };
  }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 40);
  const query = q0.trim();
  window.StudioChat.renderSettingsContent($('#settings-form'), {
    title: L('Busca'),
    description: hits.length ? L('{0} resultado(s) para "{1}"', hits.length, query) : L('Nada encontrado para "{0}". Tente outra palavra.', query),
    hits: hits.map(({ it }) => ({
      title: it.title, description: it.desc, where: it.key ? it.page.title : L('Página'),
      open: () => {
        settingsNavigation.query = '';
        if (it.view) { setView(it.view); return; }
        it.prepare?.();
        showSetPage(it.page.id);
        if (!it.key) return;
        const pane = $('#settings-form');
        const target = () => $(`[data-setting="${it.key}"]`, pane);
        const flash = (match) => {
          const el = match.closest('.tcard, .field, .set-group') || match;
          const details = el.closest('details');
          if (details) details.open = true;
          el.scrollIntoView({ block: 'center' });
          el.classList.remove('flash');
          void el.offsetWidth;
          el.classList.add('flash');
          setTimeout(() => el.classList.remove('flash'), 2200);
        };
        const match = target();
        if (match) { flash(match); return; }
        const section = $('#set-' + it.page.id, pane);
        if (!section) return;
        const observer = new MutationObserver(() => {
          const match = target();
          if (!match || !section.contains(match)) return;
          observer.disconnect();
          flash(match);
        });
        observer.observe(section, { childList: true, subtree: true });
        setTimeout(() => observer.disconnect(), 4000);
      },
    })),
  });
  $('#view-settings').scrollTop = 0;
  Object.assign(settingsNavigation, { active: '', query: q0 });
}

function drawSetNav(active) {
  settingsNavigation ||= window.StudioChat.mountSettingsNavigation($('#set-nav'), {
    labels: liveLabels(() => ({ search: L('Buscar nas configurações'), category: L('Categoria das configurações'), results: L('Resultados da busca') })),
    search: runSetSearch,
    openFirstResult: () => $('#settings-form .set-hit')?.click(),
  });
  const groups = SET_GROUPS.map(([label, keys]) => ({
    label,
    items: keys.filter((key) => !S.info.cloud || !CLOUD_HIDE.includes(key)).map((key) => {
      const [kind, id] = key.split(':');
      if (kind === 'v') {
        const [, name, icon] = SET_EMBED.find(([view]) => view === id);
        return { key, label: name, icon: svg(icon), open: () => setView(id) };
      }
      const page = SET_PAGES.find((item) => item.id === id);
      return page && { key, label: page.title, icon: svg(page.icon),
        open: () => { if (S.view !== 'settings') openSettings(id); else showSetPage(id); } };
    }).filter(Boolean),
  })).filter((group) => group.items.length);
  Object.assign(settingsNavigation, { active, groups });
}

/* ------------------------------------------------------------ API externa */
// Provedores compatíveis com OpenAI com plano grátis; o endereço vem pronto e o modelo sai da lista do provedor
let API_PRESETS;
localizeData(() => {
  API_PRESETS = [
  ['groq', 'Groq', 'https://api.groq.com/openai/v1', 'https://console.groq.com/keys'],
  ['gemini', 'Google Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai', 'https://aistudio.google.com/apikey'],
  ['cerebras', 'Cerebras', 'https://api.cerebras.ai/v1', 'https://cloud.cerebras.ai'],
  ['openrouter', 'OpenRouter', 'https://openrouter.ai/api/v1', 'https://openrouter.ai/keys'],
  ['nvidia', 'NVIDIA NIM', 'https://integrate.api.nvidia.com/v1', 'https://build.nvidia.com/settings/api-keys'],
  ['opencode', 'OpenCode Go', 'https://opencode.ai/inference/go/openai/v1', 'https://opencode.ai/auth'],
  ['cloudflare', 'Cloudflare Workers AI', 'https://api.cloudflare.com/client/v4/accounts/ID_DA_CONTA/ai/v1', 'https://dash.cloudflare.com/profile/api-tokens'],
  ['custom', L('Outro (compatível com OpenAI)'), '', ''],
  ['rotation', L('Outro (rotação de chaves)'), '', ''],
];
});
let API_ROLES;
localizeData(() => {
  API_ROLES = [
  ['auditor', L('Auditor'), L('Manda o seu pedido, o que o agente disse e os argumentos da ação (comandos, caminhos).')],
  ['explorer', L('Subagentes exploradores'), L('Manda a tarefa e o que eles leem: trechos de arquivos e páginas.')],
  ['complete', L('Sugestões ao digitar'), L('Completa a frase que você está digitando: aparece em cinza depois do cursor; Tab aceita (no celular, toque na sugestão) e Esc descarta. Manda o fim da conversa e o que você já digitou. Use um modelo rápido e barato.')],
  ['vision', L('Modelos de visão'), L('Olham as imagens para o modelo que não enxerga (imagens anexadas, analyze_image, capturas e quadros de vídeo). Manda as imagens e a pergunta.')],
  ['orchestrator', L('Orquestrador'), L('O modelo forte do /orquestrar: planeja, cria agentes e confere o resultado. Os agentes rodam nos modelos mais simples da equipe de exploradores, em rodízio. Vazio: o modelo da conversa.')],
  ['judge', L('Juiz das metas'), L('Confere a cada rodada se a meta (/meta e /coordenar) foi cumprida. Um modelo diferente do que fez o trabalho costuma ser mais exigente. Se ele falhar, a conferência volta para a API da conversa. Vazio: a API da conversa (no /coordenar, a de tarefas de fundo). Manda o objetivo, o plano e o fim da conversa.')],
  ['reviewer', L('Revisor do /coordenar'), L('Confere cada implementação do /coordenar: lê os arquivos alterados e roda os testes. Nunca é a API de quem fez o trabalho: se for a mesma, ou se falhar, passa para a próxima dos exploradores. Vazio: o primeiro explorador diferente de quem fez. Manda a tarefa, o relatório do trabalhador e o que ele lê.')],
  ['background', L('Tarefas de fundo'), L('Resumo do mapa da pasta, regras aprendidas, habilidades geradas, regras de arrumar pastas e temas de posts.')],
  ['compact', L('Resumo da compactação'), L('Manda a conversa inteira para resumir. Rápido, mas é o que mais expõe e mais gasta.')],
  ['apply', L('Aplicar edições (rascunho)'), L('Junta o rascunho do apply_edit no trecho do arquivo. Prefira um modelo rápido (Bolt, Nemo Light, Flash). Vazio: usa a das tarefas de fundo. Manda o trecho do arquivo e o rascunho.')],
];
});
/** Cartões de API abertos (o resto fica numa linha só). */
const API_OPEN = new Set(store.get('apiOpen', []));
let API_ROLE_SHORT;
localizeData(() => {
  API_ROLE_SHORT = { auditor: L('Auditor'), explorer: L('Exploradores'), vision: L('Visão'), judge: L('Juiz'), reviewer: L('Revisor'), orchestrator: L('Orquestrador'), background: L('Fundo'), compact: L('Resumo'), apply: L('Aplicar'), complete: L('Sugestões') };
});
/** Cloudflare: o endereço leva o ID da conta (https://api.cloudflare.com/client/v4/accounts/<ID>/ai/v1). */
const CF_RE = /^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/([^/]*)\/ai\/v1\/?$/;
const CF_MODELS = ['@cf/moonshotai/kimi-k2.6', '@cf/zai-org/glm-4.7-flash', '@cf/meta/llama-3.1-8b-instruct'];
const presetOf = (base) => CF_RE.test(base || '') ? API_PRESETS.find((p) => p[0] === 'cloudflare') : API_PRESETS.find((p) => p[2] && base && base.replace(/\/+$/, '') === p[2]);
const apiLabel = (a) => a.name || presetOf(a.base)?.[1] || a.base || L('API');

/* ---- parâmetros recomendados por modelo ----
   Como a Unsloth faz: sem parâmetros definidos, cada modelo usa os valores para os quais foi calibrado. O perfil
   aqui é o "preciso": um pouco mais conservador que o do fabricante nos modelos que raciocinam (0.8 / 0.9),
   sem chegar na faixa em que o raciocínio entra em loop. think: como ligar e desligar o raciocínio naquele lugar. */
const NIM_THINK = { on: { chat_template_kwargs: { enable_thinking: true } }, eco: { chat_template_kwargs: { enable_thinking: true } }, off: { chat_template_kwargs: { enable_thinking: false } } };
const ALI_THINK = { on: { enable_thinking: true }, eco: { enable_thinking: true, thinking_budget: 4096 }, off: { enable_thinking: false } };
const REC_PARAMS = [
  // [teste pelo modelo e endereço, parâmetros, nota, raciocínio, contexto]
  [(m) => /gemini/.test(m), { temperature: 1.0 }, 'O Google pede para não mexer na temperatura do Gemini 3 (abaixo de 1.0 ele piora).'],
  [(m) => /gpt-oss/.test(m), { temperature: 1.0, top_p: 1.0 }, 'Recomendação da OpenAI para o gpt-oss.'],
  [(m) => /nemotron.*bolt/.test(m), { temperature: 0.5, top_p: 0.9 }, 'Modelo pequeno e rápido: temperatura baixa ajuda (NVIDIA: 1.0 / 0.95).', (b) => /nvidia\.com/.test(b) ? NIM_THINK : null, 65536],
  [(m) => /nemotron/.test(m), { temperature: 0.8, top_p: 0.9 }, 'NVIDIA recomenda 1.0 / 0.95 (0.6 só para imagens).', (b) => /nvidia\.com/.test(b) ? NIM_THINK : null],
  [(m) => /gemma/.test(m), { temperature: 0.8, top_p: 0.9 }, 'Google recomenda 1.0 / 0.95 / top_k 64.', (b) => /nvidia\.com/.test(b) ? NIM_THINK : null],
  [(m) => /qwen/.test(m), { temperature: 0.8, top_p: 0.9 }, 'Qwen recomenda 1.0 / 0.95 com raciocínio (0.7 / 0.8 sem).', (b) => /aliyuncs|dashscope/.test(b) ? ALI_THINK : /nvidia\.com/.test(b) ? NIM_THINK : null],
  [(m) => /minimax/.test(m), { temperature: 0.8, top_p: 0.9 }, 'MiniMax recomenda 1.0 / 0.95; abaixo de ~0.6 o raciocínio entra em loop.'],
  [(m) => /deepseek/.test(m), { temperature: 0.8, top_p: 0.9 }, 'DeepSeek recomenda 1.0 / 0.95 para agentes.'],
  [(m) => /step-?\d|stepfun/.test(m), { temperature: 0.8, top_p: 0.9 }, 'StepFun recomenda 1.0 / 0.95.'],
  [(m) => /mistral-(large|medium)/.test(m), { temperature: 0.7, top_p: 0.9, reasoning_effort: 'high' }, 'A Mistral recomenda raciocínio alto para a melhor qualidade.'],
  [(m) => /mistral|magistral|devstral|codestral/.test(m), { temperature: 0.7, top_p: 0.9 }, ''],
];
function recFor(a) {
  const m = String(a.model || '').toLowerCase();
  const r = m && REC_PARAMS.find(([t]) => t(m));
  if (!r) return null;
  // Qwen 3.8 e GLM 5.3 são treinados com o raciocínio anterior presente (Fireworks: "Preserved" por padrão)
  return { params: r[1], note: r[2], think: r[3]?.(a.base || '') || null, context: r[4] || 0, preserve: /qwen3\.?8|glm-?5/.test(m) };
}
/** Aplica o recomendado: troca temperatura/top_p (e o que mais a tabela tiver), mantém o resto dos parâmetros. */
function recApply(a, rec) {
  const params = { ...(a.params || {}) };
  delete params.temperature; delete params.top_p;
  Object.assign(params, rec.params);
  const patch = { id: a.id, params };
  if (rec.think && !Object.keys(a.thinkParams || {}).length) patch.thinkParams = rec.think;
  if (rec.context && !a.contextSet) patch.context = rec.context;
  if (rec.preserve && !a.preserveThinking) patch.preserveThinking = true;
  return patch;
}

let apiSettingsQueue = Promise.resolve();
let drawApiSettings;

function apiSettings(put, saved) {
  const state = window.StudioChat.settingsItem({ cards: [], roles: [], choices: [], toggles: [], options: [], count: '', allOpen: false });
  const saveOpen = () => store.set('apiOpen', [...API_OPEN]);

  function save(patch, after) {
    const run = async () => {
      try {
        const data = typeof patch === 'function' ? patch() : patch;
        if (!data) return false;
        await api('/api/config', data);
        S.info = observeState(await api('/api/state'));
        after?.();
        saved();
        drawApiSettings?.();
        return true;
      } catch (error) {
        toast(error.message, 'err');
        return false;
      }
    };
    apiSettingsQueue = apiSettingsQueue.then(run);
    return apiSettingsQueue;
  }

  function role(id, title, description, ready, options) {
    if (id === 'vision') return visionRole(id, title, description, ready);
    if (id !== 'explorer') {
      const configured = S.settings.apiRoles?.[id];
      const selected = configured === true ? ready[0]?.id : configured;
      return {
        id, title, description, value: ready.some((entry) => entry.id === selected) ? selected : '',
        emptyLabel: id === 'complete' ? L('Desligado') : '',
        save: (value) => { put({ apiRoles: { ...(S.settings.apiRoles || {}), [id]: value } }); draw(); },
      };
    }
    const selected = apiForAll('explorer');
    function set(ids) { put({ apiRoles: { ...(S.settings.apiRoles || {}), explorer: ids } }); draw(); }
    return {
      id, title,
      description: description + ' ' + L('As marcadas formam uma equipe: no multi_explore (e nas cenas do app Vídeos) cada uma puxa a próxima tarefa ao terminar a dela, e se uma falhar outra assume do ponto em que parou. O modelo local só entra quando nenhuma responde.'),
      team: {
        entries: selected.map((pid, index) => {
          const entry = apiById(pid);
          return {
            id: pid, title: apiLabel(entry), model: entry.model + (isNimApi(entry) ? ' · ' + L('fila do NIM') : ''),
            concurrency: explorerConc(pid),
            setConcurrency(input) {
              const value = Math.max(1, Math.min(8, parseInt(input.value, 10) || 2));
              input.value = value;
              put({ explorerConc: { ...(S.settings.explorerConc || {}), [pid]: value } });
              draw();
            },
            move(delta) {
              const to = index + delta, ids = [...selected];
              if (to < 0 || to >= ids.length) return;
              [ids[index], ids[to]] = [ids[to], ids[index]];
              set(ids);
            },
            remove: () => set(selected.filter((value) => value !== pid)),
          };
        }),
        options: options.filter((entry) => !selected.includes(entry.id)),
        add: (value) => { if (value) set([...selected, value]); },
        capacity: L('Até {0} exploradores ao mesmo tempo.', selected.reduce((n, pid) => n + explorerConc(pid), 0)),
      },
    };
  }

  /** Modelos de visão: uma fila em ordem de prioridade (como a equipe de exploradores, mas um de cada vez):
   *  a primeira olha; se falhar ou estiver no limite, a próxima. Só as APIs com "Aceita imagens". */
  function visionRole(id, title, description, ready) {
    const seers = ready.filter((entry) => entry.vision);
    const selected = apiForAll('vision').filter((pid) => seers.some((entry) => entry.id === pid));
    function set(ids) { put({ apiRoles: { ...(S.settings.apiRoles || {}), vision: ids } }); draw(); }
    return {
      id, title, description,
      team: {
        empty: seers.length ? L('Sem ordem definida: olha a primeira API com "Aceita imagens" que estiver pronta (as da equipe de exploradores antes).') : L('Nenhuma API marcada com "Aceita imagens".'),
        entries: selected.map((pid, index) => {
          const entry = apiById(pid);
          return {
            id: pid, title: apiLabel(entry), model: entry.model, concurrency: 0,
            move(delta) {
              const to = index + delta, ids = [...selected];
              if (to < 0 || to >= ids.length) return;
              [ids[index], ids[to]] = [ids[to], ids[index]];
              set(ids);
            },
            remove: () => set(selected.filter((value) => value !== pid)),
          };
        }),
        options: seers.filter((entry) => !selected.includes(entry.id)).map((a) => ({ id: a.id, label: apiLabel(a) + ' · ' + a.model })),
        add: (value) => { if (value) set([...selected, value]); },
        capacity: L('Na ordem: se uma falhar ou estiver no limite, a próxima olha. As outras com "Aceita imagens" ficam de reserva no fim.'),
      },
    };
  }

  function draw() {
    const apis = S.info.apis || [];
    const ready = apis.filter((a) => a.ready);
    const options = ready.map((a) => ({ id: a.id, label: apiLabel(a) + ' · ' + a.model }));
    const toggle = (key, title, description, value) => ({
      key, title, description, value, searchKey: 'apis-' + key,
      save: (checked) => { put({ [key]: checked }); draw(); },
    });
    Object.assign(state, {
      cards: apis.map((entry) => describeApiProvider(entry, save, draw, put, saveOpen)),
      options, roles: API_ROLES.map(([id, title, description]) => role(id, title, description, ready, options)),
      count: L('{0} APIs · clique numa para editar', apis.length),
      choices: [{
        key: 'subThink', searchKey: 'apis-subThink', title: L('Raciocínio dos subagentes'),
        description: L('Quanto os subagentes pensam a cada passo. Econômico pensa para planejar a busca (e um pouco depois de um erro) e vai direto ao ler, procurar e relatar: bem mais rápido e barato.'),
        value: subThinkMode(),
        options: [
          { id: 'eco', label: L('Econômico (recomendado)') }, { id: 'low', label: L('Baixo em todos os passos') },
          { id: 'conv', label: L('Igual ao da conversa') }, { id: 'high', label: L('Alto em todos os passos') },
        ],
        save: (value) => { put({ subThink: value }); draw(); },
      }],
      allOpen: apis.length > 0 && apis.every((a) => API_OPEN.has(a.id) || !a.ready),
      toggles: [
        apiFor('explorer') && toggle('exploreMore', L('Delegar mais aos exploradores'), L('Com os exploradores numa API, o modelo é orientado a mandar a investigação para eles (vários em paralelo) em vez de ler tudo sozinho.'), S.settings.exploreMore !== false),
        toggle('apiTools', L('Oferecer as APIs como ferramentas'), L('O modelo da conversa ganha uma ferramenta por API pronta (remote_api_...) para mandar um prompt a ela. Cada uma ocupa contexto em todo pedido; deixe desligado se não usa.'), S.settings.apiTools === true),
      ].filter(Boolean),
    });
  }

  const labels = {
    stats: L('Desempenho dos modelos'), statsHint: L('Erros nas ferramentas, respostas vazias, repetições e tempo de cada modelo, pelas suas conversas.'),
    closeAll: L('Fechar todas'), openAll: L('Abrir todas'), provider: L('Provedor'), another: L('Outra API'),
    add: L('Adicionar uma API...'), providerHint: L('Dá para ter várias e mandar cada função para uma, espalhando os limites dos planos grátis.'),
    incomplete: L('incompleta'), noModel: L('sem modelo'), ping: L('Ping'), pingHint: L('Verificar se a API responde'),
    list: L('Listar modelos'), test: L('Testar'), remove: L('Remover'), params: L('Parâmetros'), apply: L('Aplicar'), applied: L('(em uso)'),
    roles: L('Quem faz cada função'), emptyTeam: L('Nenhuma API na equipe: os exploradores usam o modelo local.'),
    concurrency: L('Exploradores ao mesmo tempo nesta API'), atOnce: L('ao mesmo tempo'), up: L('Subir'), down: L('Descer'),
    addTeam: L('Adicionar uma API à equipe...'), removeTeam: L('Tirar da equipe'), local: S.info.cloud ? L('A primeira API pronta') : L('Modelo local'),
    privacy: L('Planos grátis costumam poder usar o que você manda para treinar modelos (o Gemini grátis avisa isso). Deixe no modelo local o que tiver dado sensível.'),
  };
  drawApiSettings = draw;
  draw();
  return {
    state, labels, presets: API_PRESETS,
    stats: showModelStats,
    icons: { stats: svg('scale'), chevron: svg('chev'), x: svg('x'), ping: svg('refresh'), remove: svg('trash'),
      list: svg('list'), test: svg('zap'), up: svg('chev', 'up'), down: svg('chev', 'down') },
    toggleAll() {
      if (state.allOpen) API_OPEN.clear();
      else (S.info.apis || []).forEach(({ id }) => API_OPEN.add(id));
      saveOpen();
      draw();
    },
    add(preset) {
      const p = API_PRESETS.find(([id]) => id === preset);
      if (!p) return;
      return save(() => {
        let n = 1;
        while (apiById('p' + n)) n++;
        const patch = { id: 'p' + n, base: p[2], name: '' };
        API_OPEN.add(patch.id);
        saveOpen();
        if (preset === 'cloudflare') Object.assign(patch, { name: 'Cloudflare', model: CF_MODELS[0], context: 262144 });
        // NVIDIA NIM: sempre rotação de chaves (40 pedidos por minuto por chave; a segunda chave entra na mesma API)
        if (preset === 'rotation' || preset === 'nvidia') patch.rotate = true;
        return { apiProvider: patch };
      });
    },
    search() {
      return [
        { key: 'api-preset', title: labels.provider, desc: labels.providerHint },
        ...state.toggles.map((item) => ({ key: item.searchKey, title: item.title, desc: item.description })),
        ...state.cards.flatMap((card) => card.search),
      ];
    },
  };
}

function describeApiProvider(a, save, draw, put, saveOpen) {
  const id = a.id;
  const pre = presetOf(a.base);
  const cf = (a.base || '').match(CF_RE);
  const open = API_OPEN.has(id) || !a.ready;
  const presetLink = pre?.[3] ? { url: pre[3], text: L('Pegar uma chave grátis'), icon: svg('external') } : null;
  const set = (data) => save({ apiProvider: { id, ...data } });
  const field = (key, label, value, save, extra) => ({ key, label, value: value ?? '', save, searchKey: 'provider-' + id + '-' + key, ...extra });
  const text = (key, label, hint, placeholder, mono = false) => field(key, label, a[key], (value) => set({ [key]: value.trim() }), { hint, mono, attrs: { placeholder } });
  const num = (key, label, hint, attrs, value, convert) => field(key, label, value, (raw) => set({ [key]: convert(raw) }), { type: 'number', mono: true, attrs, hint });
  const integer = (value) => parseInt(value, 10) || 0;
  const limit = (value) => Math.max(0, integer(value));
  const list = 'api-models-' + id;
  const identity = [
    text('name', L('Nome'), L('Como aparece na lista de modelos. Vazio = id do modelo.'), L('ex.: Groq rápido')),
    !a.rotate && !a.keys ? field('key', L('Chave'), '', (value) => value.trim() ? set({ key: value.trim() }) : false, {
      type: 'password', mono: true, secret: true, link: presetLink, attrs: { autocomplete: 'off', placeholder: a.hasKey ? L('Chave salva (digite para trocar)') : L('Cole a chave da API') },
    }) : null,
  ].filter(Boolean);
  const address = cf ? field('account', L('ID da conta'), cf[1] === 'ID_DA_CONTA' ? '' : cf[1], (value) => {
    const account = value.trim().replace(/[^A-Za-z0-9]/g, '');
    return account && set({ base: 'https://api.cloudflare.com/client/v4/accounts/' + account + '/ai/v1' });
  }, { mono: true, attrs: { placeholder: L('ex.: 0123456789abcdef0123456789abcdef'), spellcheck: false }, hint: L('No painel da Cloudflare: Workers AI › Use REST API (ou a barra lateral da conta). O token precisa da permissão Workers AI.') }) :
    pre ? null : text('base', L('Endereço'), L('O que vem antes de /chat/completions.'), 'https://.../v1', true);
  const modelField = field('model', L('Modelo'), a.model, (raw) => save(() => {
    const current = apiById(id);
    if (!current) return null;
    const model = raw.trim();
    const rec = !Object.keys(current.params || {}).length && recFor({ ...current, model });
    if (rec) toast(L('Usei os parâmetros recomendados para {0}.', model));
    return { apiProvider: rec ? { ...recApply({ ...current, model }, rec), model } : { id, model } };
  }), { mono: true, attrs: { list, placeholder: L('ex.: o id do modelo') } });
  const fallback = text('fallbackModel', L('Modelo de fallback'), L('Se o principal falhar ou a API cair.'), L('ex.: modelo reserva se o principal falhar'), true);
  fallback.attrs.list = list;
  const rows = [
    [fallback,
      num('retries', L('Tentativas'), L('Reenvios em falha temporária (0 a 10).'), { min: 0, max: 10, placeholder: L('1 (padrão)') }, a.retries, (raw) => raw.trim() ? Math.max(0, Math.min(10, integer(raw))) : null),
      num('context', L('Contexto (tokens)'), L('Janela do modelo, para o medidor e a compactação.'), { min: 1024, step: 1024, placeholder: L('131072 (padrão)') }, a.contextSet ? a.context : '', (raw) => integer(raw) >= 1024 ? integer(raw) : 0)],
    [num('rpm', L('Pedidos por minuto'), L('O studio segura a fila antes de bater no limite e mostra o medidor na conversa. Vale para todas as APIs com o mesmo endereço e chave (a mesma conta).'), { min: 0, placeholder: a.nim ? L('40 (NIM)') : L('sem limite') }, a.rpm || '', limit),
      num('rpd', L('Pedidos por dia'), L('Ao acabar, a API para até a meia-noite UTC e o pedido vai para outra API ou para o modelo local. Ex.: OpenRouter grátis, 50 por dia (1000 com créditos).'), { min: 0, placeholder: L('sem limite') }, a.rpd || '', limit)],
  ];
  const toggle = (key, title, description) => ({ key, title, description, value: a[key] === true, searchKey: 'provider-' + id + '-' + key, save: (value) => set({ [key]: value }) });
  const toggles = [
    toggle('vision', L('Aceita imagens'), L('Marque se o modelo enxerga imagens (Gemini, GPT-4o, Llama 4, Qwen-VL...). Aí ele recebe fotos anexadas, capturas de tela e os quadros dos vídeos.')),
    toggle('preserveThinking', L('Raciocínio preservado'), L('O raciocínio de todas as respostas anteriores volta para o modelo, não só o do pedido atual. Deixa conversas longas mais coerentes nos modelos treinados assim (Qwen 3.8, GLM 5.3); gasta mais tokens. Nos outros, deixe desligado.')),
  ];
  const params = describeApiParams(a, field, save);
  const roles = Object.keys(API_ROLE_SHORT).filter((role) => apiForAll(role).includes(id)).map((role) => ({ key: role, text: API_ROLE_SHORT[role], class: 'role' }));
  if (mainApiForChat()?.id === id) roles.unshift({ key: 'main', text: L('Conversa'), class: 'role' });
  const u = apiUse(null, id);
  const usage = L('Hoje: {0} pedidos, {1} tokens, {2} falhas (voltaram para o modelo local).', u.calls, u.tokens.toLocaleString(LOCALE), u.fails);
  const keys = a.keys?.list || [], exhausted = keys.filter((key) => key.wait).length;
  const nim = isNimApi(a);
  const badges = [
    ...roles,
    a.vision && { key: 'images', title: L('Aceita imagens'), icon: svg('image'), text: L('imagens') },
    nim && { key: 'nim', title: L('Fila do NVIDIA NIM (40 pedidos por minuto)'), text: 'NIM' },
    keys.length && { key: 'keys', title: L('Rotação de chaves: {0} esgotada(s) agora', exhausted), text: L('{0} chaves', keys.length) + (exhausted ? L(' · {0} esgotada(s)', exhausted) : '') },
    !nim && a.limited && { key: 'limit', title: L('Limite configurado: a fila segura os pedidos antes do limite'), text: [a.rpm ? L('{0}/min', a.rpm) : '', a.rpd ? L('{0}/dia', a.rpd) : ''].filter(Boolean).join(' · ') || L('limite da conta') },
    u.calls && { key: 'usage', class: 'use', title: usage, text: L('{0} hoje', u.calls) + (u.fails ? ' · ' + u.fails + '×' : '') },
  ].filter(Boolean);
  function show() { API_OPEN.add(id); saveOpen(); draw(); }
  const rotation = a.rotate || a.keys ? apiRotation(a, set) : null;
  const search = [...identity, address, modelField, ...rows.flat(), ...params.rows.flat(), params.extra].filter(Boolean).map((entry) => ({
    key: entry.searchKey, title: entry.label, desc: entry.hint || '', prepare: show,
  }));
  for (const entry of toggles) search.push({ key: entry.searchKey, title: entry.title, desc: entry.description, prepare: show });
  return {
    id, open, title: apiLabel(a), model: a.model, ready: a.ready, identity, address, modelField, rows, toggles, params, usage,
    rotation, badges, search, suggestions: cf ? CF_MODELS : [],
    toggle() {
      if (!a.ready) return;
      if (open) API_OPEN.delete(id);
      else API_OPEN.add(id);
      saveOpen();
      draw();
    },
    list: () => listApiModels(id, !!cf),
    ping: () => pingSettingsApi(id),
    test: (controller, update) => testSettingsApi(id, controller, update),
    async remove() {
      if (!await confirmBox(L('Remover a API {0}? As funções que usam ela voltam para o modelo local.', apiLabel(a)), L('Remover'), true)) return;
      return save({ apiProviderDelete: id }, () => {
        const roles = { ...(S.settings.apiRoles || {}) };
        for (const [role, value] of Object.entries(roles)) {
          if (value === id) roles[role] = '';
          else if (Array.isArray(value)) roles[role] = value.filter((entry) => entry !== id);
        }
        API_OPEN.delete(id);
        saveOpen();
        put({ apiRoles: roles });
      });
    },
  };
}

function describeApiParams(a, field, save) {
  const known = ['temperature', 'top_p', 'max_tokens', 'reasoning_effort', 'reasoning_tokens'];
  const current = a.params || {};
  const other = Object.fromEntries(Object.entries(current).filter(([key]) => !known.includes(key)));
  const patch = (update) => save(() => {
    const provider = apiById(a.id);
    if (!provider) return null;
    const next = { ...(provider.params || {}) };
    update(next);
    return { apiProvider: { id: a.id, params: next } };
  });
  const param = (key, label, extra) => field(key, label, current[key], (raw) => patch((next) => {
    if (!raw.trim()) delete next[key];
    else next[key] = key === 'reasoning_effort' ? raw : Number(raw);
  }), { mono: true, ...extra });
  const numeric = (key, label, placeholder, step) => param(key, label, { type: 'number', attrs: { placeholder, step } });
  const rec = recFor(a);
  const same = rec && Object.entries(rec.params).every(([key, value]) => current[key] === value) && (current.top_p == null || 'top_p' in rec.params)
    && (!rec.preserve || a.preserveThinking) && (!rec.think || Object.keys(a.thinkParams || {}).length > 0);
  return {
    count: Object.keys(current).length,
    recommended: rec ? {
      icon: svg(same ? 'check' : 'sparkles'), active: same, note: rec.note ? L(rec.note) : '',
      text: L('Recomendado para este modelo: {0}', Object.entries(rec.params).map(([key, value]) => key + ' ' + value).join(', ')) +
        (rec.think ? L(' + botão Pensar mapeado') : '') + (rec.preserve ? L(' + raciocínio preservado') : ''),
      apply: () => save(() => {
        const provider = apiById(a.id), recommended = provider && recFor(provider);
        return recommended ? { apiProvider: recApply(provider, recommended) } : null;
      }),
    } : null,
    rows: [
      [numeric('temperature', L('Temperatura'), L('do studio'), 0.05), numeric('top_p', L('Top P'), L('do studio'), 0.01), numeric('max_tokens', L('Máx. de tokens'), L('do studio'), 1)],
      [param('reasoning_effort', L('Esforço de raciocínio'), {
        type: 'select', options: [['', L('automático')], ['low', L('baixo')], ['medium', L('médio')], ['high', L('alto')]], hint: L('Quanto o modelo pensa antes de responder (OpenAI, DeepSeek).'),
      }), numeric('reasoning_tokens', L('Limite de raciocínio (tokens)'), L('sem limite'), 1)],
    ],
    extra: field('extra', L('Outros parâmetros (JSON)'), Object.keys(other).length ? JSON.stringify(other, null, 2) : '', (raw) => {
      let data = {};
      try {
        if (raw.trim()) data = JSON.parse(raw);
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
      } catch {
        toast(L('Os outros parâmetros precisam ser um objeto JSON.'), 'err');
        return false;
      }
      return patch((next) => {
        for (const key of Object.keys(next)) if (!known.includes(key)) delete next[key];
        Object.assign(next, data);
      });
    }, { type: 'textarea', attrs: { rows: 3, spellcheck: false, placeholder: '{"seed": 42}' },
      hint: L('Vão em todo pedido para esta API, por cima dos do studio. Ex.: reasoning_effort, chat_template_kwargs, top_k. Vazio = o studio decide (o auditor usa temperatura 0, por exemplo).') }),
  };
}

function apiRotation(a, set) {
  const format = (s) => s >= 3600 ? L('{0} h', Math.ceil(s / 3600)) : s >= 60 ? L('{0} min', Math.ceil(s / 60)) : L('{0} s', s);
  return {
    title: L('Chaves (rotação)'), empty: L('Nenhuma chave ainda.'), placeholder: L('Cole uma ou mais chaves, uma por linha'),
    addIcon: svg('plus'), removeIcon: svg('trash'), addLabel: L('Adicionar chaves'), removeLabel: L('Remover esta chave'),
    hint: L('O studio usa uma chave até ela acabar (limite do dia, cota, crédito, 429 ou chave recusada) e passa na hora para a próxima. Cada chave tem a sua própria fila e o seu limite do dia. Chave esgotada volta sozinha: no tempo que o provedor pedir, à meia-noite UTC (limite do dia) ou em uma hora (chave recusada).'),
    add: (value) => set({ addKeys: [value], rotate: true }),
    keys: (a.keys?.list || []).map((key, index) => {
      const active = index === a.keys.cur;
      const status = key.wait ? L('esgotada, volta em {0}', format(key.wait)) + (key.why ? ' — ' + key.why : '') : active ? L('em uso') : L('livre');
      return {
        index, tail: key.tail, why: key.why, state: key.wait ? 'off' : active ? 'cur' : '', status,
        remove: async () => {
          if (await confirmBox(L('Remover a chave ••••{0}?', key.tail), L('Remover'), true)) {
            if (apiById(a.id)?.keys?.list?.[index]?.tail === key.tail) await set({ removeKey: index });
          }
        },
      };
    }),
  };
}

async function listApiModels(id, cloudflare) {
  if (cloudflare) {
    toast(L('A Cloudflare não lista modelos pela API: escolha uma das sugestões no campo ou veja o catálogo em developers.cloudflare.com/workers-ai/models.'));
    return null;
  }
  try {
    const { models } = await api('/api/remote/models?p=' + encodeURIComponent(id));
    toast(L('{0} modelos', models.length));
    return models;
  } catch (error) { toast(error.message, 'err'); return null; }
}

async function pingSettingsApi(id) {
  try {
    const result = await api('/api/remote/ping?p=' + encodeURIComponent(id));
    if (result.ok) toast(L('API online'));
    else toast(result.error || L('API offline'), 'err');
    return !!result.ok;
  } catch (error) { toast(error.message, 'err'); return false; }
}

async function testSettingsApi(id, controller, update) {
  const start = performance.now();
  const answer = { content: '', reasoning: '', tool_calls: [] };
  let first = 0;
  let responded = false;
  const publish = () => {
    const elapsed = ((performance.now() - start) / 1000).toFixed(1);
    const signal = (first / 1000).toFixed(1);
    const text = !first ? L('Esperando o primeiro sinal... {0} s', elapsed)
      : answer.content ? L('Respondeu: "{0}" · primeiro sinal em {1} s · total {2} s', answer.content.trim().slice(0, 40), signal, elapsed)
      : L('Pensando ({0} caracteres de raciocínio) · primeiro sinal em {1} s · {2} s', answer.reasoning.length, signal, elapsed);
    update({ text });
  };
  const tick = setInterval(publish, 250);
  publish();
  try {
    await streamApi([{ role: 'user', content: L('Responda só: ok') }], [], answer, controller.signal, () => {
      if (!first && (answer.content || answer.reasoning)) first = performance.now() - start;
      if (!responded && answer.content.trim().length >= 2) { responded = true; controller.abort(); }
    }, { _p: id, _fixed: true, max_tokens: 300, temperature: 0, _timeout: 45000 });
    publish();
  } catch (error) {
    if (responded) publish();
    else if (!controller.signal.aborted) update({ text: error.message, error: true });
  } finally { clearInterval(tick); }
}

/* ------------------------------------------------------------ avisos recentes */
let routeSettingsState, economySettingsState, noticeSettingsState;

function routingSettings(put) {
  routeSettingsState ||= window.StudioChat.settingsItem({ level: '', entries: [] });
  routeSettingsState.provider = S.settings.routeModel || '';
  routeSettingsState.level = S.settings.autoRoute === false ? 'desligado' : (S.settings.autoLevel || 'equilibrado');
  refreshRoutingSettings();
  return {
    state: routeSettingsState, levels: AUTO_LEVELS, levelLabel: L('Recursos automáticos'),
    providerLabel: L('Classificação semântica'),
    providers: [['', L('Desligado')], ...(!S.info.cloud ? [['local', L('Modelo local ativo')]] : []),
      ...(S.info.apis || []).filter(a => a.ready).map(a => [a.id, apiLabel(a)])],
    providerHint: L('Opcional nos modos Equilibrado e Liberal. Sem correspondência, envia parte do pedido e do catálogo ao modelo escolhido. Uma API externa pode cobrar pelo uso. Limite de 3 segundos.'),
    setProvider(id) { put({ routeModel: id }); routeSettingsState.provider = id; },
    title: L('Erros do roteador'),
    hint: L('Frases em que o roteador errou, para virarem teste em tests/rotas (copie a linha e cole no arquivo).'),
    empty: L('Nenhum erro registrado. Expanda os recursos abaixo da mensagem para ajustar ou desfazer a seleção.'),
    copy: L('Copiar como teste'), copyIcon: svg('copy'), remove: L('Apagar'), removeIcon: svg('trash'),
    set(value) { put({ autoLevel: value, autoRoute: value !== 'desligado' }); routeSettingsState.level = value; },
  };
}

function refreshRoutingSettings() {
  if (!routeSettingsState) return;
  routeSettingsState.entries = (S.routeMisses || []).slice(-10).reverse().map((entry, index) => ({
    key: entry.t + ':' + entry.kind + ':' + index, tools: (entry.what || []).join(', '),
    text: (entry.kind === 'faltou' ? L('Faltou: ') : L('Sobrou: ')) + entry.text,
    async copy() {
      const line = '  [' + JSON.stringify(entry.text) + ', ' + JSON.stringify((entry.what || []).filter((x) => TOOL_GROUPS.includes(x))) + '],';
      try { await navigator.clipboard.writeText(line); toast(L('Linha copiada para tests/rotas.')); }
      catch { toast(L('Não consegui copiar.'), 'err'); }
    },
    remove() {
      S.routeMisses = (S.routeMisses || []).filter((value) => value !== entry);
      store.set('rotas', S.routeMisses);
      refreshRoutingSettings();
    },
  }));
}

function economySettings() {
  economySettingsState ||= window.StudioChat.settingsItem({ location: '', tools: '', restore: null, facts: [], empty: '', pending: '' });
  refreshEconomySettings();
  return {
    state: economySettingsState, forgetIcon: svg('trash'),
    labels: { tools: L('Ferramentas guardadas'), restore: L('Restaurar todas'), facts: L('Fatos aprendidos'), forget: L('Esquecer') },
  };
}

function refreshEconomySettings() {
  if (!economySettingsState) return;
  const conv = cur();
  const key = conv ? teKey(conv) : null;
  const state = teGet();
  const history = key ? state.prune[key] : null;
  const project = conv ? projectOf(conv) : null;
  const pruned = conv ? pruneList(conv) : [];
  const seen = (state.ev[key] || []).length;
  Object.assign(economySettingsState, {
    location: project ? L('No projeto {0}', project.name) : L('Na pasta {0}', basename(wsOf(conv) || S.ws.path || '')),
    tools: pruned.length ? pruned.join(', ') : history ? L('nenhuma ({0} pedidos observados; o corte começa em {1})', history.n, TE.pruneMin) : L('nenhuma ainda'),
    restore: pruned.length ? () => {
      const next = teGet();
      delete next.prune[key];
      if (conv) conv.pruned = [];
      teSet(next);
    } : null,
    facts: (state.facts[key] || []).map((fact) => ({
      id: fact.id, text: fact.text, state: (fact.convs || []).length >= TE.confirm ? L('ativo') : L('{0}/{1} conversas', (fact.convs || []).length, TE.confirm),
      forget() {
        const next = teGet();
        next.facts[key] = (next.facts[key] || []).filter((value) => value.id !== fact.id);
        teSet(next);
      },
    })),
    empty: teOn('microSkills') ? L('nenhum ainda (a revisão roda a cada {0} conversas com falhas corrigidas, numa API de fundo)', TE.reviewK) : L('desligado'),
    pending: seen ? L('{0} correções esperando a próxima revisão', seen) : '',
  });
}

function noticeSettings() {
  noticeSettingsState ||= window.StudioChat.settingsItem({ entries: [] });
  refreshNoticeSettings();
  return {
    state: noticeSettingsState,
    title: L('Avisos recentes'), errorsOnly: L('Só erros'), copyText: L('Copiar'), clearText: L('Limpar'),
    empty: L('Nenhum aviso guardado.'), hint: L('Os últimos 60 avisos que apareceram no canto da tela, com a parte do studio que mostrou cada um.'),
    copyIcon: svg('copy'), clearIcon: svg('trash'),
    async copy(entries) {
      const value = entries.map((entry) => new Date(entry.t).toLocaleString(LOCALE) + ' [' + (entry.kind || 'ok') + '] ' + entry.msg + (entry.from ? '  (' + entry.from + ')' : '')).join('\n');
      try { await navigator.clipboard.writeText(value); toast(L('Copiado')); }
      catch { toast(L('Não consegui copiar.'), 'err'); }
    },
    clear() {
      try { localStorage.removeItem(TOAST_LOG_KEY); } catch { /* sem armazenamento */ }
      refreshNoticeSettings();
    },
  };
}

function refreshNoticeSettings() {
  if (!noticeSettingsState) return;
  noticeSettingsState.entries = toastLog().map((entry, index) => ({
    ...entry, time: new Date(entry.t).toLocaleTimeString(LOCALE), key: entry.t + ':' + index,
  })).reverse();
}

/* ------------------------------------------------------------ backup */
/* ------------------------------------------------------------ nuvem (studio-hub) */
function workspaceSyncSummary(r) {
  if (!r) return L('Aguardando sincronização');
  if (r.sleeping) return L('Nuvem em repouso. Sincronize agora para verificar.');
  if (r.error === 'workspace_git') return L('Git indisponível. Confira a instalação e as permissões.');
  if (r.error === 'workspace_limit') return L('A pasta excedeu o limite de 1.200 arquivos ou 16 MiB.');
  if (r.error === 'workspace_changed') return L('Os arquivos mudaram. Sincronize novamente.');
  if (r.error === 'workspace_invalid') return L('Confira a pasta e os nomes dos arquivos.');
  if (r.error) return L('Falha ao sincronizar. Confira a conexão, o Hub e a pasta.');
  if (r.conflicts?.length) return L('Conflitos preservados nos dois lados: {0}', r.conflicts.slice(0, 5).join(', '));
  return L('{0} arquivos · {1} recebidos · {2} enviados', r.files, r.pulled, r.pushed);
}

function syncCenterLabels() {
  return {
    title:L('Central de sincronização'), activity:L('Execuções na última consulta'),
    idle:L('Nenhuma reserva ativa'), index:L('Consultando o Hub…'), items:L('Conferindo dados'), folders:L('Sincronizando pastas'),
    failed:L('Não foi possível concluir a sincronização.'), pending:L('Pendências'), compare:L('Comparar'),
    history:L('Histórico Git'), empty:L('Nenhum arquivo diferente para restaurar.'),
    noVersions:L('Ainda não há checkpoints.'), select:L('Escolha um checkpoint'),
    pc:L('PC'), cloud:L('Cloud'), checkpoint:L('Checkpoint'), close:L('Fechar'), back:L('Voltar'),
    missing:L('Arquivo ou mensagem ausente'), binary:L('Arquivo binário'), truncated:L('Prévia parcial'),
    use:L('Usar esta versão'), apply:L('Aplicar escolha'), restore:L('Restaurar no PC'),
    review:L('Revise as versões antes de confirmar.'), saved:L('Escolha aplicada.'),
    busy:L('Processando…'), retry:L('Tentar novamente'),
    conflict:L('Edições divergentes'), deletion:L('Exclusão com edição pendente. As cópias foram preservadas.'),
    streaming:L('Aguardando o fim da resposta.'), stale:L('O conteúdo mudou. Abra uma nova comparação.'),
    order:L('Ordem de mensagens incompatível. As cópias foram preservadas.'),
    unavailable:L('Não foi possível consultar as versões. Confira a conexão e sincronize novamente.'),
  };
}

function cloudSettings() {
  return {
    labels: {
      loading: L('Carregando...'), url: L('Endereço da nuvem'), urlHint: L('O endereço do seu studio-hub (o mesmo que você abre no celular).'),
      email: L('E-mail da conta'), password: L('Senha'), passwordHint: L('Só para vincular: o PC recebe um token próprio e a senha não fica guardada.'),
      device: L('Nome deste PC'), code: L('Código de duas etapas'), codePlaceholder: L('só se a conta tiver duas etapas'),
      codeHint: L('O código do app autenticador, ou um de recuperação.'),
      link: L('Vincular este PC'), linking: L('Vinculando...'), account: L('Conta'), enabled: L('Receber o chat de outros aparelhos'),
      enabledHint: L('Ligado, quem entra na sua conta usa este PC por inteiro: modelo, ferramentas, comandos e arquivos. Desligue quando não quiser acesso remoto.'),
      folders: L('Pastas sincronizadas'), addFolder: L('Sincronizar esta pasta'), stopFolder: L('Parar sincronização'),
      folderHint: L('Abra uma conversa com caderno ou projeto para escolher uma pasta.'),
      sync: L('Sincronizar agora'), pushApis: L('Enviar minhas APIs para a nuvem'), unlink: L('Desvincular'),
    },
    icons: { cloud: svg('cloud'), sync: svg('refresh') },
    active: () => S.view === 'settings' && !!$('#set-cloud'),
    center:syncCenterLabels(),
    progress:async () => (await api('/api/cloud')).progress,
    async inspect(request) {
      if (request.kind === 'chat') {
        const id = request.id.slice(2);
        if (S.runs.has(id) || S.convs.find(c => c.id === id)?.bg) throw new Error('streaming');
        await uiFlush();
        if (UI.timers.has(request.id)) throw new Error('stale');
      }
      return api('/api/cloud/review', request);
    },
    async applyReview(request) {
      const restore = !!request.rev;
      const question = restore
        ? L('Restaurar {0} no PC? A versão atual ficará no histórico Git e a alteração poderá sincronizar.', request.name)
        : L('Aplicar as versões escolhidas no PC e no Cloud?');
      if (!await confirmBox(question, L('Confirmar'), true)) return false;
      await this.inspect(request);
      if (request.kind === 'chat') await uiPoll(true);
      return true;
    },
    error: (error) => toast(error.message, 'err'),
    async load() {
      const r = await api('/api/cloud');
      const status = r.connected ? '● ' + L('Conectado') + (r.secs != null ? ' · ' + cloudAgo(r.secs) : '')
        : r.enabled ? '● ' + (r.error || L('Conectando...')) : '○ ' + L('Desligado');
      const id = workspaceSyncId(cur());
      const folders = Object.entries(r.folders || {}).map(([key, path]) => {
        const report = r.workspaceReport?.[key];
        return { id:key, path, conflicts:report?.conflicts || [], summary:workspaceSyncSummary(report), warning: !!(report?.error || report?.conflicts?.length) };
      });
      const currentFolder = id && !r.folders?.[id] ? { id, path:wsOf(cur()) } : null;
      const pending = (r.pending || []).map(p => ({ ...p, title:S.convs.find(c => 'c-' + c.id === p.key)?.title || p.key }));
      const active = (r.activeDevices || []).map(d => (d.cloud ? L('Cloud') : d.name || L('PC')) + ' · ' + d.count).join('   ');
      return { ...r, pending, active, folders, currentFolder, hasFolder:!!id, status, deviceText: L('Este PC: {0}', r.device || '-'), poll: r.linked ? (r.progress ? 850 : 5000) : 0,
        requestsText: r.connected ? L('{0} pedidos pelo túnel', r.requests) : '',
        pendingText: r.pendingChats ? L('Conversas com sincronização pendente: {0}. As cópias foram preservadas.', r.pendingChats) : '',
        syncText: r.syncAgo != null ? L('Última sincronização há {0}', cloudAgo(r.syncAgo)) : '',
      };
    },
    async link({ url, email, password, code, device }) {
      await api('/api/cloud/link', { url: url.trim(), email: email.trim(), password, code: code.trim(), device: device.trim() });
      toast(L('PC vinculado à nuvem'));
    },
    async folder(item, on) {
      if (on && !await confirmBox(L('Sincronizar {0} nos dois sentidos? Código, documentos e imagens de até 2 MiB poderão ser enviados e substituídos. Revise dados privados antes de continuar. O histórico Git será mantido.', item.path), L('Sincronizar esta pasta'))) return;
      await uiFlush();
      await api('/api/cloud/workspace', { id:item.id, path:item.path, on }).catch(e => {
        if (e.message.startsWith('workspace_')) throw new Error(workspaceSyncSummary({error:e.message}));
        throw e;
      });
      if (on) await api('/api/cloud/sync', {});
    },
    enable: (on) => api('/api/cloud/enable', { on }),
    async sync() {
      const result = await api('/api/cloud/sync', {});
      if (result.pendingChats) {
        toast(L('Conversas com sincronização pendente: {0}. As cópias foram preservadas.', result.pendingChats), 'err');
        return;
      }
      if (Object.values(result.workspaceReport || {}).some(v => v.error || v.conflicts?.length)) {
        toast(L('Confira as pendências em Pastas sincronizadas.'), 'err');
        return;
      }
      toast(L('Sincronizado: {0} trazidas, {1} enviadas', result.pulled, result.pushed));
    },
    async pushApis() {
      const n = (S.info.apis || []).length;
      if (!n) { toast(L('Nenhuma API configurada neste PC.'), 'err'); return; }
      if (!await confirmBox(L('Enviar as {0} APIs deste PC, com as chaves, para o studio da nuvem? As de mesmo nome lá são substituídas. Se o studio da nuvem estiver ligado, ele reinicia.', n), L('Enviar'))) return;
      const result = await api('/api/cloud/push-apis', {});
      toast(L('{0} APIs enviadas para a nuvem.', result.count));
    },
    async unlink() {
      if (!await confirmBox(L('Desvincular este PC? Ele para de receber o chat de outros aparelhos e de sincronizar. As conversas continuam aqui e na nuvem.'), L('Desvincular'), true)) return;
      await api('/api/cloud/unlink', {});
    },
  };
}
function cloudAgo(s) { return s < 60 ? L('{0} s', s) : s < 3600 ? L('{0} min', Math.floor(s / 60)) : L('{0} h {1} min', Math.floor(s / 3600), Math.floor(s / 60) % 60); }

function backupSettings() {
  const date = (time) => new Date(time * 1000).toLocaleString(LOCALE, { dateStyle: 'short', timeStyle: 'short' });
  return {
    labels: {
      loading: L('Carregando...'), folder: L('Pasta'), folderPlaceholder: L('Escolha uma pasta'), browse: L('Procurar'),
      folderHint: L('Se o Google Drive para computador está instalado, use uma pasta dentro de "Meu Drive" (ex.: G:\\Meu Drive\\Llama Studio).'),
      drive: (path) => L('Usar o Google Drive ({0})', path), every: L('Automático'), keep: L('Manter os últimos'),
      keys: L('Incluir as chaves das APIs e os segredos dos conectores'),
      keysHint: L('Desligado, o backup sai sem chaves (mais seguro na nuvem); ao restaurar, as chaves atuais continuam.'),
      create: L('Fazer backup agora'), list: L('Backups na pasta'), restore: L('Restaurar'),
    },
    icons: { backup: svg('archive'), drive: svg('cloud') },
    intervals: [[0, L('Só quando eu pedir')], [6, L('A cada 6 horas')], [12, L('A cada 12 horas')], [24, L('Uma vez por dia')], [168, L('Uma vez por semana')]],
    async load() {
      const r = await api('/api/backup');
      return { ...r, last: L('Último backup: {0}', r.settings.last ? date(r.settings.last) : L('nunca')),
        backups: r.backups.map((backup) => ({ file: backup.file, detail: fmtSize(backup.size) + ' · ' + date(backup.mtime) })),
      };
    },
    save: (patch) => api('/api/backup/settings', patch),
    browse: (folder) => pickPath({ title: L('Pasta do backup'), mode: 'dir', start: folder || S.info.home }),
    error: (error) => toast(error.message, 'err'),
    async create() {
      const r = await api('/api/backup/now', {});
      toast(L('Backup feito: {0} ({1} arquivos)', r.file, r.files));
    },
    async restore(file) {
      if (!await confirmBox(L('Restaurar {0}? As conversas, personalidades, prompts e configurações voltam para como estavam nesse backup. Antes, o studio guarda uma cópia do estado atual em dados\\backups.', file), L('Restaurar'), true)) return;
      await uiFlush();
      const r = await api('/api/backup/restore', { file });
      toast(L('Restaurado ({0} arquivos). Recarregando...', r.restored));
      setTimeout(() => location.reload(), 900);
    },
  };
}

/* ------------------------------------------------------------ isolamento (Linux no WSL) */
function sandboxSettings() {
  const key = (f) => String(f || '').replace(/[\\/]+$/, '').toLowerCase();
  return {
    labels: {
      loading: L('Carregando...'), windows: L('O isolamento usa o WSL2 e só existe no Windows.'), wslMissing: L('O WSL2 não está instalado.'),
      wslHelp: L('Abra o PowerShell como administrador, rode o comando abaixo e reinicie o PC. Depois volte aqui.'),
      distro: L('Distribuição'), packages: L('Pacotes a mais na preparação'), prepare: L('Preparar (baixa ~150 MB)'), reprepare: L('Preparar de novo'),
      enabled: L('Rodar os comandos dos agentes no Linux isolado'),
      enabledHint: L('Cada pasta de trabalho ganha o Linux dela na primeira vez que um comando roda (alguns segundos). O agente passa a usar comandos Linux, e a pasta aparece como /workspace. As ferramentas de arquivo continuam como estão.'),
      network: L('Sem internet nos comandos'), networkHint: L('Os comandos não acessam a rede (nem o apk add). As APIs e o navegador do studio não mudam.'),
      folders: L('Pastas de trabalho'), managePackages: L('Pacotes'), remove: L('Apagar'), folderIsolation: L('Isolamento nesta pasta'),
    },
    icons: { check: svg('check'), x: svg('x'), alert: svg('alert'), download: svg('download'), loading: svg('loader'), box: svg('box') },
    active: () => S.view === 'settings' && !!$('#set-sandbox'),
    error: (error) => toast(error.message, 'err'),
    save: (patch) => api('/api/sandbox/settings', patch),
    openPackages: (row) => sandboxPackages(row),
    async prepare(ready) {
      if (ready && !await confirmBox(L('Preparar de novo o Linux base? As pastas que já têm o Linux delas continuam com o antigo; para usar o novo, apague-as abaixo.'), L('Preparar'))) return;
      await api('/api/sandbox/prepare', {});
    },
    async remove(row) {
      if (!await confirmBox(L('Apagar o Linux de {0}? O que foi instalado lá dentro se perde (a pasta de trabalho não muda). Ele é recriado no próximo comando.', row.folder || row.name), L('Apagar'), true)) return;
      await api('/api/sandbox/remove', { name: row.name });
    },
    async load() {
      const r = await api('/api/sandbox');
      const distro = r.distro || 'alpine';
      const distros = r.distros_available || [];
      const name = (id) => distros.find((d) => d.id === id)?.name || id;
      const apt = distros.find((d) => d.id === distro)?.pm === 'apt';
      const rows = new Map();
      for (const d of r.distros || []) rows.set(key(d.folder) || d.name, { folder: d.folder, name: d.name });
      for (const folder of [...(r.off || []), S.info.workspace, ...(S.projects || []).map((p) => p.dir)]) {
        if (folder && !rows.has(key(folder))) rows.set(key(folder), { folder });
      }
      const off = new Set((r.off || []).map(key));
      const job = r.job || {};
      return {
        ...r, distro, distros, job, packages: r.packages || '', poll: job.running ? 2000 : 0,
        wslText: L('WSL: {0}', r.wslVersion || L('instalado')),
        baseText: r.ready ? L('Linux base pronto: um arquivo ({0}, {1}), não uma distro do WSL. Cada pasta ganha a sua distro a partir dele no primeiro comando.', r.basePath, fmtSize(r.baseSize)) : L('Linux base ainda não preparado'),
        jobError: job.error ? L('A preparação falhou: {0}', job.error) : '',
        distroHint: distro === 'alpine' ? L('Alpine: a mais leve (~150 MB com os comandos).') : distro === 'kali-linux' ?
          L('Kali Linux: base Debian com os repositórios do Kali; as ferramentas de segurança vêm pelos pacotes (ex.: kali-linux-headless).') :
          L('{0}: maior (algumas centenas de MB), com apt e os pacotes do Debian/Ubuntu.', name(distro)),
        distroDiffers: r.ready && (r.baseDistro || 'alpine') !== distro ?
          L('A base pronta é {0}. Clique em Preparar de novo para usar {1}; as pastas que já têm Linux continuam com o antigo até você apagá-las.', name(r.baseDistro), name(distro)) : '',
        packagesExample: apt ? L('ex.: build-essential default-jdk ffmpeg') : L('ex.: gcc g++ make openjdk17 dotnet8-sdk'),
        packagesHint: apt ? L('Já vêm: {0}. Nomes do apt (packages.debian.org, packages.ubuntu.com, pkg.kali.org).', r.aptPackages) :
          L('Já vêm: {0}. Os nomes são os do Alpine (pkgs.alpinelinux.org).', r.defaultPackages),
        folders: [...rows.entries()].map(([id, row]) => ({ ...row, id, off: off.has(key(row.folder)), detail: off.has(key(row.folder)) ?
          L('isolamento desligado: os comandos rodam no PowerShell') : row.name || L('o Linux é criado no primeiro comando'),
        })),
      };
    },
  };
}

/** Pacotes do Linux de uma pasta: os pedidos (com remover) e a busca no Alpine (com instalar). */
function sandboxPackages(d) {
  const request = (patch) => api('/api/sandbox/packages', { name: d.name, ...patch });
  modal({
    title: L('Pacotes · {0}', d.folder || d.name), wide: true,
    editor: {
      type: 'packages',
      labels: {
        loading: L('Carregando...'), search: L('Procurar pacote (ex.: gcc, openjdk, ffmpeg)'), searching: L('Procurando...'),
        empty: L('Nada encontrado (sem internet, o índice pode estar velho).'), add: L('Instalar'), remove: (name) => L('Remover {0}', name), close: L('Fechar'),
      },
      icons: { add: svg('plus'), remove: svg('x') },
      async load() {
        const result = await request({});
        return { names: result.world || [], summary: L('{0} pacotes instalados no total; estes foram pedidos (o resto são dependências):', result.installed) };
      },
      async search(q) { return (await request({ q })).items || []; },
      confirmRemove: (name) => confirmBox(L('Remover {0} deste Linux?', name), L('Remover'), true),
      command: (name, add) => (add ? 'apk add ' : 'apk del ') + name + '\n' + L('rodando...'),
      async apply(name, add) {
        const result = await request({ add: add ? [name] : [], del: add ? [] : [name] });
        toast(add ? L('Instalado: {0}', name) : L('Removido: {0}', name));
        return result.log || 'ok';
      },
      error: (e) => toast(e.message, 'err'),
    },
  });
}

/* ---- workflows: scripts JS reutilizáveis (dados/workflows/<nome>.mjs) ---- */
function workflowSettings() {
  const error = (e) => toast(e.message, 'err');
  return {
    labels: {
      add: L('Novo workflow'), edit: L('Editar'), remove: L('Apagar'), loading: L('Carregando...'),
      empty: L('Nenhum workflow salvo. Um workflow é um script JS reutilizável que o modelo roda com run_workflow; peça numa conversa: "salve como workflow o que você acabou de fazer".'),
      hint: L('O corpo roda no mesmo worker do execute_code: `await tool(nome, args)`, `console.log` e `return`. Só JavaScript (sem Node/Python). O modelo cria e edita com save_workflow.'),
    },
    icons: { add: svg('plus'), edit: svg('edit'), remove: svg('trash') },
    error,
    async load() {
      const { workflows = [] } = await api('/api/workflows');
      return workflows.map((entry) => ({ ...entry, details: [entry.description,
        entry.params?.length ? L('parâmetros: {0}', entry.params.map((p) => p.name).join(', ')) : '',
        L('{0} linhas', entry.lines),
      ].filter(Boolean).join(' · ') }));
    },
    async edit(entry, refresh) {
      try {
        const item = entry && (entry.text == null ? { ...entry, ...(await api('/api/workflows/get', { name: entry.name })) } : entry);
        formDialog({
          title: item ? L('Editar workflow') : L('Novo workflow'), wide: true, cancel: L('Fechar'),
          values: { name: item?.name || '',
            text: item?.text ?? "---\nname: meu-workflow\ndescription: O que ele faz\nparams:\n  pasta: Pasta onde trabalhar\n---\nconst { entries } = JSON.parse(await tool('list_directory', { path: params.pasta }));\nreturn entries.length + ' itens';" },
          fields: [
            { key: 'name', label: L('Nome'), attrs: { placeholder: 'meu-workflow' } },
            { key: 'text', label: L('Arquivo (frontmatter e corpo)'), type: 'textarea', class: 'mono', attrs: { rows: 16, spellcheck: false } },
          ],
          async save(values) {
            await api('/api/workflows', { name: values.name.trim(), text: values.text });
            refresh();
            toast(L('Workflow salvo.'));
            return true;
          },
        });
      } catch (e) { error(e); }
    },
    async remove(entry, refresh) {
      if (!await confirmBox(L('Apagar o workflow "{0}"?', entry.name), L('Apagar'), true)) return;
      try { await api('/api/workflows/delete', { name: entry.name }); refresh(); }
      catch (e) { error(e); }
    },
  };
}

/* Dados portáteis. A mesma projeção é aplicada antes de publicar e de importar. */
function portableData(kind, item) {
  const invalid = () => { throw new Error(L('Versão inválida ou incompatível.')); };
  if (!item || typeof item !== 'object') invalid();
  const read = (field, optional = false) => {
    const value = item[field] ?? '';
    if (typeof value !== 'string' || (!optional && !value.trim())) invalid();
    return value;
  };
  let data;
  switch (kind) {
    case 'look': {
      data = {};
      const choices = { theme: ['auto','dark','light'], palette: ['teal','cobalt'],
        motion: ['off','subtle','fluid','expressive'], density: ['comfortable','compact'] };
      for (const [key, values] of Object.entries(choices)) {
        if (values.includes(item[key])) data[key] = item[key];
      }
      if (!Object.keys(data).length) invalid();
      break;
    }
    case 'memory': data = { text: read('text'), scope: read('scope') }; break;
    case 'personas': data = { name: read('name'), prompt: read('prompt'),
      color: /^#[a-f0-9]{6}$/i.test(item.color) ? item.color : '#2f9e58' }; break;
    case 'bots': data = { name: read('name'), role: read('role', true), task: read('task') }; break;
    case 'skills': data = { name: read('name'), description: read('description', true), body: read('body') }; break;
    default: invalid();
  }
  if (JSON.stringify(data).length > 100000) invalid();
  const secret = /(?:bearer\s+\S+|(?:api[_ -]?key|token|password|senha|secret|authorization|access_token)["']?\s*[:=]\s*\S|(?:sk-|gh[pousr]_|github_pat_|AIza)[\w-]{12,}|-----BEGIN [\w ]*PRIVATE KEY|https?:\/\/[^/\s]+:[^/\s]+@)/i;
  if (Object.values(data).some(v => secret.test(v))) throw new Error(L('Possível credencial. Remova o segredo antes de publicar.'));
  return data;
}

function portableSettings() {
  const kinds = { look: L('Aparência'), memory: L('Memória'), personas: L('Personalidades'), bots: L('Robôs'), skills: L('Habilidades') };
  const prefix = async () => S.info.cloud ? 'port-' : (await api('/api/cloud')).portablePrefix || '';
  const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join('');
  const invalid = () => { throw new Error(L('Versão inválida ou incompatível.')); };
  function snapshot(key, account) {
    const item = UI.srv[key];
    if (!account || !key.startsWith(account) || !/^[a-f0-9]{32}$/.test(key.slice(account.length)) ||
        item?.del || item?.v?.version !== 1) invalid();
    const { kind, data } = item.v;
    return { key, account, kind, data: portableData(kind, data) };
  }
  return {
    kinds,
    fields: { name: L('Nome'), text: L('Texto'), scope: L('Escopo'), role: L('Função'), task: L('Tarefa'),
      prompt: L('Instruções'), color: L('Cor'), description: L('Descrição'), body: L('Instruções'),
      theme: L('Tema'), palette: L('Paleta'), motion: L('Animações'), density: L('Densidade') },
    labels: {
      loading: L('Carregando…'), link: L('Vincule o PC ao Cloud para trocar versões.'),
      review: L('Revisar'), publish: L('Publicar versão'), apply: L('Aprovar e importar'),
      history: L('Versões da conta'), cancel: L('Cancelar'), remove: L('Excluir versão'),
      empty: L('Nenhuma versão disponível.'), choose: L('Escolha um item'),
      warning: L('Confira o texto e remova segredos. Robôs chegam pausados, sem agenda ou permissões. Habilidades incluem apenas instruções.'),
      hint: L('A aparência substitui as preferências exibidas. Os demais itens são importados como cópias.'),
    },
    active: () => S.view === 'settings' && !!$('#set-portable'),
    error: e => toast(e.message, 'err'),
    async load() {
      const account = await prefix();
      if (!account) return { account, poll: 6000 };
      const options = [{ kind: 'look', id: 'look', label: kinds.look }];
      for (const kind of ['memory','personas','bots','skills']) {
        for (const item of S[kind] || []) {
          options.push({ kind, id: item.id, label: kinds[kind] + ' · ' + String(item.name || item.text || item.id).slice(0, 64) });
        }
      }
      const rows = [];
      for (const [key, item] of Object.entries(UI.srv)) {
        if (!key.startsWith(account) || item.del) continue;
        try {
          const { kind, data } = snapshot(key, account);
          rows.push({ key, t: item.t, date: new Date(item.t).toLocaleString(),
            label: [kinds[kind], data.name || data.text?.slice(0, 64)].filter(Boolean).join(' · ') });
        } catch { /* ignore unknown or unsafe versions */ }
      }
      return { account, options, rows: rows.sort((a,b) => b.t - a.t), poll: 6000 };
    },
    async review(account, { key, kind, id }) {
      if (key) return snapshot(key, account);
      const item = kind === 'look' ? { palette: 'teal', motion: 'fluid', density: 'comfortable', ...S.settings }
        : kind === 'skills' ? await api('/api/skills/get?id=' + encodeURIComponent(id))
        : S[kind].find(x => x.id === id);
      return { account, kind, data: portableData(kind, item) };
    },
    async confirm(draft, remove = false) {
      const { account, key, kind } = draft;
      if (remove && (!key || !await confirmBox(L('Excluir versão'), L('Excluir'), true))) return;
      if (!account || account !== await prefix()) invalid();
      const data = portableData(kind, draft.data);
      if (key && JSON.stringify(snapshot(key, account)) !== JSON.stringify(draft)) invalid();
      if (!key || remove) {
        const dest = key || account + randomId();
        const t = Math.max(Date.now(), (UI.srv[dest]?.t || 0) + 1);
        const record = remove ? { t, del: true } : { t, v: { version: 1, kind, data } };
        const result = await api('/api/ui', { key: dest, ...record });
        if (!result.saved) invalid();
        UI.srv[dest] = record;
        toast(remove ? L('Versão excluída.') : L('Versão salva para sincronização.'));
        return;
      }
      if (kind === 'look') {
        Object.assign(S.settings, data);
        store.set('settings', S.settings);
        applyTheme();
      } else if (kind === 'memory') {
        if (data.scope !== 'global' && !S.projects.some(p => p.id === data.scope)) throw new Error(L('Projeto indisponível neste dispositivo.'));
        if (!S.memory.some(m => m.scope === data.scope && m.text === data.text)) {
          S.memory.push({ ...data, id: 'm' + uid(), ts: Date.now(), conv: null });
          saveMemory();
        }
      } else if (kind === 'personas') {
        S.personas.push(observeState({ ...data, id: uid() }));
        savePersonas();
      } else if (kind === 'bots') {
        S.bots.push({ ...data, id: 'b' + uid(), on: false, approve: 'all', groups: [], mcp: [], rules: {}, when: null, perDay: 24 });
        saveBots();
      } else if (kind === 'skills') {
        await api('/api/skills/save', { ...data, createOnly: true, copyId: randomId(), triggers: '' });
        await loadSkills();
      }
      await uiFlush();
      toast(L('Versão importada.'));
    },
  };
}
