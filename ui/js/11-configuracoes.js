/* llama studio - painel de configurações */
'use strict';

/* ============================================================ configurações */
function renderSettings() {
  const st = S.settings;
  // tudo salva sozinho ao mudar; um aviso discreto confirma
  let saveT = 0;
  const saved = () => { clearTimeout(saveT); saveT = setTimeout(() => toast(L('Salvo')), 250); };
  const put = (patch) => { Object.assign(S.settings, patch); store.set('settings', S.settings); saved(); };
  const input = (cls, attrs, onSave) => { const x = h(cls, attrs); x.addEventListener('change', () => onSave(x)); return x; };
  const seg = (opts, cur0, set) => {
    let cur1 = cur0;
    const el = h('div.seg', null, opts.map(([v, l]) => h('button', { type: 'button', class: cur1 === v ? 'on' : '', onclick: () => { cur1 = v; set(v); $$('button', el).forEach((b, i) => b.classList.toggle('on', opts[i][0] === v)); } }, l)));
    return el;
  };
  const sw = (title, desc, checked, onChange) => {
    const i = h('input', { type: 'checkbox', checked: !!checked });
    i.addEventListener('change', () => onChange(i.checked));
    return h('label.tcard', null, h('span.tc-main', null, h('span.tc-title', null, title), desc ? h('span.tc-desc', { title: desc }, desc) : null), h('span.switch', null, i, h('span')));
  };
  const field = (label, ctl, hint) => h('div.field', null, h('label', null, label), ctl, hint ? h('small', null, hint) : null);
  // cada seção é uma subpágina: o menu à esquerda troca qual aparece
  const pages = [];
  const section = (id, title, icon, desc, ...body) => { pages.push({ id, title, icon, desc, body: body.flat().filter(Boolean) }); };
  const group = (title, ...body) => h('div.set-group', null, h('div.set-group-title', null, title), ...body.flat().filter(Boolean));

  // ferramentas
  const groupsBySec = {};
  for (const g of ['web', 'browser', 'computer', 'read', 'edit', 'write', 'shell', 'code', 'history', 'toolsearch', 'explore', 'ask', 'artifact', 'peers', 'schedule', 'todo', 'notebook', 'interface', 'email', 'monitor', 'image']) (groupsBySec[TOOL_INFO[g].sec] ||= []).push(g);
  const toolGrid = h('div.tgrid', null, Object.values(groupsBySec).flat().map((g) => sw(TOOL_INFO[g].title, TOOL_INFO[g].desc, S.settings.tools[g], (v) => { S.settings.tools[g] = v; store.set('settings', S.settings); saveKit(); updatePickers(); saved(); })));

  section('model', L('Modelo'), 'cpu', L('Como o modelo responde em todas as conversas.'),
    field(L('Prompt de sistema'), input('textarea.textarea', { rows: 5, value: st.systemPrompt, placeholder: L('Ex.: Responda sempre em português do Brasil, de forma direta.') }, (x) => put({ systemPrompt: x.value })), L('Vai antes das informações do espaço de trabalho e das habilidades.')),
    group(L('Amostragem'),
      h('div.row', null,
        field(L('Temperatura'), input('input.input', { value: st.temperature, placeholder: L('padrão do servidor'), inputmode: 'decimal' }, (x) => put({ temperature: x.value.trim() }))),
        field(L('Top P'), input('input.input', { value: st.topP, placeholder: L('padrão do servidor'), inputmode: 'decimal' }, (x) => put({ topP: x.value.trim() }))),
        field(L('Máximo de tokens'), input('input.input', { value: st.maxTokens, placeholder: L('sem limite'), inputmode: 'numeric' }, (x) => put({ maxTokens: x.value.trim() }))))),
    group(L('Raciocínio e imagens'),
      field(L('Raciocínio nas conversas novas'), (() => { const x = h('select.select', null, THINK_OPTS.map(([v, l]) => h('option', { value: v }, l))); x.value = thinkDefault(); x.addEventListener('change', () => { put({ thinkDefault: x.value }); updatePickers(); }); return x; })(), L('Econômico: o modelo pensa no começo de cada pedido, quando algo falha e na conferência final; nos passos seguintes (ler, editar, rodar) age direto. Sanduíche: igual, mas com um pouco de raciocínio no meio. Cada conversa pode mudar pelo botão de raciocínio.')),
      field(L('Tamanho do raciocínio'), seg([['short', L('Curto')], ['med', L('Médio')], ['long', L('Longo')], ['max', L('Sem limite')]], thinkLen(), (v) => put({ thinkLen: v })),
        L('Quanto o modelo pode pensar antes de ser obrigado a escrever a resposta. Curto ≈ 1 mil tokens, médio ≈ 3 mil, longo ≈ 8 mil. Modelo local: o servidor corta o pensamento nesse ponto e manda responder. APIs: vira o esforço de raciocínio (baixo, médio, alto) e, se o modelo passar do tamanho sem escrever nada, o studio corta e pede a resposta direto, levando o que ele já pensou. Sem limite: vale o limite da página Servidor, se houver.')),
      field(L('Enviar imagens ao modelo'), seg([['auto', L('Automático ({0})', S.vision ? L('tem visão') : L('sem visão'))], ['on', L('Sempre')], ['off', L('Nunca')]], st.vision, (v) => put({ vision: v })), L('Capturas de tela e imagens coladas na mensagem.'))));

  // 2) Respostas: como o studio responde e conversa com você
  section('replies', L('Respostas'), 'chat', L('Como as respostas chegam e o que vem junto com elas.'),
    group(L('Como responde'),
      sw(L('Respostas enxutas'), L('Pede ao modelo para ir direto ao ponto, sem repetir o pedido nem resumir no fim o que já está na conversa.'), st.concise !== false, (v) => put({ concise: v })),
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
      h('small.muted', null, L('A sugestão nunca entra no catálogo do modelo sem você ativar (no modo Perguntar).'))),
    group(L('Ramos'),
      sw(L('Ramo com pasta própria'), L('Ao ramificar uma conversa, o ramo ganha uma pasta só dele, com o git (worktree, se a pasta for de um repositório; senão, uma cópia sem node_modules e afins). O que o ramo mudar não mexe na original; pela faixa do ramo você vê as mudanças e leva para a original. Precisa do Git instalado.'), S.settings.forkWs !== false, (v) => put({ forkWs: v }))),
    group(L('Perguntas com sugestões'),
      field(L('Quanto o modelo pergunta'), seg([['pouco', L('Só o essencial')], ['', L('Equilibrado')], ['muito', L('Sempre que houver dúvida')]], st.askLevel || '', (v) => put({ askLevel: v })),
        L('Só o essencial: pergunta apenas quando errar sairia caro. Sempre que houver dúvida: confirma abordagem, escopo e formato antes de começar tarefas maiores.')),
      h('small.muted', null, L('Para desligar as perguntas: Ferramentas → "Perguntar com sugestões", ou numa conversa só pelo menu ⋯ dela.'))),
    group(L('Segundo plano'),
      HUB ? sw(L('Rodar as tarefas em segundo plano'), L('O agente roda no studio (do PC ou da nuvem), não nesta tela: dá para fechar o app ou apagar a tela, e chega uma notificação quando termina. Padrão: ligado no celular.'), bgMode(), (v) => put({ bgTasks: v })) : null,
      field(L('Tarefa em segundo plano sem resposta'), seg([['', L('Esperar')], ['5', '5 min'], ['15', '15 min'], ['60', L('1 hora')]], String(st.askTimeout || ''), (v) => put({ askTimeout: Number(v) || 0 })),
        L('Com o app fechado, depois desse tempo sem resposta a uma pergunta o modelo segue com a opção recomendada e diz qual escolheu.'))));

  section('schedules', L('Tarefas agendadas'), 'clock', L('Pedidos que rodam sozinhos num horário, em segundo plano, com aviso quando terminam.'), ...schedulesPage());
  section('memory', L('Memória'), 'bookmark', L('Fatos sobre você e sobre cada projeto que o modelo lembra entre conversas.'), ...memoryPage(put));

  // buscador da pesquisa na web
  const ws0 = S.info.webSearch || {};
  const wsSave = async (patch) => { try { await api('/api/config', { webSearch: patch }); S.info = await api('/api/state'); saved(); } catch (e) { toast(e.message, 'err'); } };
  const wsKey = h('input.input.mono', { type: 'password', placeholder: ws0.hasKey ? L('(chave guardada; digite para trocar)') : L('chave da API do Brave Search'), autocomplete: 'off' });
  wsKey.addEventListener('change', () => wsSave({ key: wsKey.value.trim() }));
  const wsUrl = h('input.input.mono', { value: ws0.url || '', placeholder: 'http://localhost:8888' });
  wsUrl.addEventListener('change', () => wsSave({ url: wsUrl.value.trim() }));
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
    group(L('Imagens com IA'), imageAiBox(imgAi, (c) => put({ imageAi: { ...c } })), h('small.muted', null, L('Vale para o chat, com a ferramenta Imagens ligada. Cada robô escolhe o seu em Robôs › Editar.'))),
    group(L('Limites'),
      h('div.row', null,
        field(L('Passos com ferramentas por resposta'), input('input.input', { value: st.maxSteps, inputmode: 'numeric' }, (x) => put({ maxSteps: Number(x.value) || 40 })), L('Limite base. Se a tarefa está avançando (lista de tarefas, arquivos alterados), o studio dá mais passos sozinho, até 3 vezes isso. Repetições sem resultado novo são interrompidas antes.')),
        field(L('Passos de cada subagente'), input('input.input', { value: st.explorerSteps, inputmode: 'numeric' }, (x) => put({ explorerSteps: Number(x.value) || 20 })))),
      h('div.row', null,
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
      sw(L('Coordenador: evidência visual nos testes'), L('O testador abre o projeto no navegador e tira capturas do que foi pedido funcionando; elas aparecem no cartão da tarefa. Só quando o projeto tem algo que abre no navegador.'), st.coordEvidence !== false, (v) => put({ coordEvidence: v })),
      sw(L('Coordenador: aprovar as mudanças no fim'), L('No /coordenar, as implementações aprovadas pela revisão esperam numa cópia do repositório, e nada entra na sua pasta até você clicar em Aplicar no cartão final da Equipe (dá para ver as mudanças antes). Quem testa trabalha numa cópia com tudo aplicado. Liga as cópias isoladas junto. Também dá para escolher por vez com --aprovar.'), st.coordApprove === true, (v) => put({ coordApprove: v })),
      sw(L('Coordenador: cada implementação numa cópia do repositório'), L('No /coordenar, quem implementa trabalha numa cópia própria (git worktree) feita do estado atual da pasta, e as mudanças aprovadas voltam como patch, sem commit no seu branch. Builds e testes em paralelo não se atrapalham; em projetos que compilam do zero (Rust, C++) cada cópia compila tudo de novo. Também dá para escolher por vez com --isolar ou --junto.'), st.coordIsolate === true, (v) => put({ coordIsolate: v })),
      sw(L('Subagentes podem escrever'), L('O modelo pode dar a um subagente arquivos ou pastas para criar e editar (só eles; dois subagentes não dividem arquivo). Cada alteração passa pelo auditor e pelas suas permissões, com ponto de restauração. Desligado, os subagentes só leem.'), st.subWrite !== false, (v) => put({ subWrite: v })),
      sw(L('Catálogo de skills'), L('O modelo vê uma linha de cada skill instalada (nome e quando usar) e carrega sozinho a que servir com use_skill, sem você precisar ativar. Desligado, só entram as skills que você ativa ou que o pedido cita.'), st.skillCatalog !== false, (v) => put({ skillCatalog: v }))));

  const autoCur = st.autoRoute === false ? 'desligado' : (st.autoLevel || 'equilibrado');
  const autoList = h('div.set-choices', null, AUTO_LEVELS.map(([v, l, d]) => {
    const r = h('input', { type: 'radio', name: 'autoLevel', value: v, checked: v === autoCur });
    r.addEventListener('change', () => put({ autoLevel: v, autoRoute: v !== 'desligado' }));
    return h('label.set-choice', null, r, h('span', null, h('b', null, l), h('small', null, d)));
  }));
  const missBox = h('div');
  SET_DRAWS.auto = () => {
    missBox.innerHTML = '';
    const missList = (S.routeMisses || []).slice(-10).reverse();
    if (!missList.length) { missBox.append(h('div.muted.small', null, L('Nenhum erro registrado. No chip "Ativado" da mensagem, o + marca o que faltou ligar; o × marca o que ligou sem precisar.'))); return; }
    for (const x of missList) {
      missBox.append(h('div.eco-fact', null,
        h('span', null, (x.kind === 'faltou' ? L('Faltou: ') : L('Sobrou: ')) + x.text),
        h('small.muted', null, (x.what || []).join(', ')),
        h('button.icon-btn', { type: 'button', title: L('Copiar como teste'), 'aria-label': L('Copiar como teste'), html: svg('copy'), onclick: () => {
          const line = `  ['${String(x.text).replace(/'/g, "\\'")}', [${(x.what || []).filter((w) => TOOL_GROUPS.includes(w)).map((w) => `'${w}'`).join(', ')}]],`;
          navigator.clipboard?.writeText(line).then(() => toast(L('Linha copiada para tests/rotas.')), () => toast(L('Não consegui copiar.'), 'err'));
        } }),
        h('button.icon-btn', { type: 'button', title: L('Apagar'), 'aria-label': L('Apagar'), html: svg('trash'), onclick: () => { S.routeMisses = (S.routeMisses || []).filter((y) => y !== x); store.set('rotas', S.routeMisses); SET_DRAWS.auto(); } })));
    }
  };
  section('auto', L('Recursos automáticos'), 'signpost', L('Pelo pedido, o studio liga sozinho ferramentas, conectores, habilidades e o raciocínio da conversa, sem gastar tokens. Este é o padrão das conversas novas; cada conversa pode mudar pelo botão de placa na barra do chat.'),
    autoList,
    h('h4.set-sub', null, L('Erros do roteador')),
    h('p.muted', null, L('Frases em que o roteador errou, para virarem teste em tests/rotas (copie a linha e cole no arquivo).')),
    missBox);

  {
    const box = h('div');
    const put2 = (o) => { Object.assign(S.settings, o); store.set('settings', S.settings); saved(); };
    const drawEco = () => {
      box.innerHTML = '';
      const c = cur();
      const k = c ? teKey(c) : null;
      const st = teGet();
      const p = k ? st.prune[k] : null;
      const proj = c ? projectOf(c) : null;
      const where = proj ? L('No projeto {0}', proj.name) : L('Na pasta {0}', basename(wsOf(c) || S.ws.path || ''));
      const cut = c ? pruneList(c) : [];
      box.append(h('h4.set-sub', null, where));
      box.append(h('div.field', null, h('label', null, L('Ferramentas guardadas')),
        h('div', null, cut.length ? cut.join(', ') : p ? L('nenhuma ({0} pedidos observados; o corte começa em {1})', p.n, TE.pruneMin) : L('nenhuma ainda')),
        cut.length ? h('button.btn.sm', { type: 'button', onclick: () => { const s2 = teGet(); delete s2.prune[k]; teSet(s2); if (c) c.pruned = []; drawEco(); } }, L('Restaurar todas')) : null));
      const facts = (k && st.facts[k]) || [];
      box.append(h('div.field', null, h('label', null, L('Fatos aprendidos')),
        facts.length ? h('div.eco-facts', null, facts.map((f) => h('div.eco-fact', null,
          h('span', null, f.text), h('small.muted', null, (f.convs || []).length >= TE.confirm ? L('ativo') : L('{0}/{1} conversas', (f.convs || []).length, TE.confirm)),
          h('button.icon-btn', { type: 'button', title: L('Esquecer'), onclick: () => { const s2 = teGet(); s2.facts[k] = (s2.facts[k] || []).filter((x) => x.id !== f.id); teSet(s2); drawEco(); } }, ic('trash')))))
          : h('div.muted', null, teOn('microSkills') ? L('nenhum ainda (a revisão roda a cada {0} conversas com falhas corrigidas, numa API de fundo)', TE.reviewK) : L('desligado')),
        (st.ev[k] || []).length ? h('small', null, L('{0} correções esperando a próxima revisão', st.ev[k].length)) : null));
    };
    drawEco();
    section('economy', L('Economia de tokens'), 'dollar', L('O studio aprende com as conversas anteriores do mesmo projeto para gastar menos nas próximas, sem mexer no modelo. Adaptado do TokenEconomizer (Microsoft Research).'),
      sw(L('Guardar ferramentas sem uso'), L('Ferramentas que ninguém usa no projeto há {0} pedidos (em 2+ conversas) ou há {1} conversas saem da lista enviada ao modelo. Ele pode trazer de volta quando precisar. Cada ferramenta a menos são centenas de tokens em todo pedido.', TE.pruneP, TE.pruneS), teOn('toolPrune'), (v) => put2({ toolPrune: v })),
      sw(L('Juiz de laços'), L('Quando o agente repete a mesma ação ou o mesmo erro, um modelo rápido (a API do auditor ou de fundo) decide se ele travou. Só então ele recebe uma orientação para mudar de rumo; se continuar, a resposta para. Sem juiz, vale o aviso fixo.'), teOn('loopJudge'), (v) => put2({ loopJudge: v })),
      sw(L('Aprender fatos do projeto'), L('Correções que o agente faz ("falhou assim, funcionou assado") viram fatos do projeto depois de confirmados em {0} conversas, e entram no começo das próximas. A revisão roda numa API de fundo.', TE.confirm), teOn('microSkills'), (v) => { put2({ microSkills: v }); drawEco(); }),
      box);
  }

  section('safety', L('Segurança'), 'shield', L('Quando o studio pede sua permissão antes de agir.'),
    field(L('Pedir confirmação antes de'), seg([['writes', L('O que altera algo')], ['all', L('Qualquer ferramenta')], ['never', L('Nunca perguntar')]], st.approval, (v) => put({ approval: v })), L('Arquivos, comandos e ações de conectores que alteram algo. Conectores marcados como confiáveis (escudo no cartão do conector) não perguntam.')),
    h('button.btn.sm', { type: 'button', style: { alignSelf: 'flex-start' }, onclick: () => setView('mcp') }, ic('plug'), L('Confiança e carregamento de cada conector')));

  section('workflows', L('Workflows'), 'code', L('Scripts JS reutilizáveis que o modelo roda com run_workflow: o corpo fica em dados/workflows e só o nome e os parâmetros entram no contexto.'), ...workflowsPage());

  section('auditor', L('Auditor'), 'eye', L('Um subagente que lê cada ação, avalia o risco e aprova sozinho o que é seguro. Funciona até em "Nunca perguntar".'),
    auditorSection());

  section('context', L('Contexto'), 'brain', L('O que o modelo recebe no começo e o que fazer quando a conversa fica longa demais.'),
    group(L('Pré-leitura'),
      sw(L('Pré-leitura da pasta de trabalho'), L('O modelo recebe um mapa curto da pasta (estrutura, tipos de arquivo, README) no começo da conversa, sem gastar chamadas de ferramenta. Montado sem o modelo.'), st.projMap === true, (v) => put({ projMap: v })),
      sw(L('Resumir a pasta com o modelo'), L('Uma vez por pasta, quando o servidor estiver livre, o modelo escreve um resumo de 6 linhas que vai junto com o mapa.'), st.projSummary === true, (v) => put({ projSummary: v }))),
    group(L('Compactação'),
      sw(L('Compactar automaticamente'), L('Resume a conversa quando passar do limite abaixo{0}.', S.nCtx ? L(' (contexto de {0} tokens)', S.nCtx.toLocaleString(LOCALE)) : ''), st.autoCompact, (v) => put({ autoCompact: v })),
      h('div.row', null,
        field(L('Compactar ao chegar em'), (() => { const sl = slider({ min: 30, max: 95, step: 5, fmt: (v) => v + L('% do contexto') }, st.compactAt, { optional: false }); sl.el.addEventListener('change', () => put({ compactAt: Number(sl.get()) })); return sl.el; })()),
        field(L('O que resumir'), (() => { const x = h('select.select', null, h('option', { value: 'meio' }, L('O meio (guarda início e fim)')), h('option', { value: 'inicio' }, L('O começo (guarda só o fim)'))); x.value = st.compactMode || 'meio'; x.addEventListener('change', () => put({ compactMode: x.value })); return x; })()))));

  // nível do usuário (inferido pelo comportamento, com troca manual): o
  // valor vem do servidor; a escolha manual vence a inferência.
  const nivelBox = h('div');
  const nomeNivel = (n) => n === 'iniciante' ? L('Iniciante') : n === 'intermediario' ? L('Intermediário') : n === 'avancado' ? L('Avançado') : n;
  const drawNivel = async () => {
    let n = S.nivel;
    try { n = (await api('/api/nivel')).nivel || n; S.nivel = n; } catch { /* mantém o que há */ }
    const cur0 = n?.manual ? n.atual : 'auto';
    nivelBox.replaceChildren(
      seg([['auto', L('Automático')], ['iniciante', L('Iniciante')], ['intermediario', L('Intermediário')], ['avancado', L('Avançado')]], cur0, async (v) => {
        try { S.nivel = (await api('/api/nivel/manual', { nivel: v })).nivel; } catch (e) { toast(e.message, 'err'); }
        drawNivel();
      }),
      h('small.muted', null, n ? L('Atual: {0}{1} — o studio infere sozinho pelo que você faz (perguntas simples, edição de código, robôs, metas) e ajusta as perguntas e as explicações. Sua escolha manual sempre vence.', nomeNivel(n.atual), n.manual ? L(' (manual)') : L(' (automático)')) : L('Carregando...')),
    );
  };
  drawNivel();

  section('look', L('Aparência e idioma'), 'palette', null,
    sw(L('Modo simples'), L('Para quem só quer perguntar: some com as ferramentas, os seletores, o raciocínio e os detalhes técnicos; fica a caixa de mensagem e as respostas. O studio decide o resto sozinho. Dá para voltar aqui a qualquer momento.'), simpleMode(), (v) => { put({ simple: v }); applySimple(); }),
    field(L('Seu nível'), nivelBox, L('O studio observa como você usa (perguntas, código, robôs, metas) e ajusta o quanto pergunta e explica. Escolher um nível aqui desliga a inferência automática.')),
    field(L('Idioma'), seg([['pt', 'Português (Brasil)'], ['en', 'English']], LANG, (v) => { if (v !== LANG) setLang(v); }), L('Vale para a interface e para o que o modelo recebe (instruções e ferramentas). A tela recarrega.')),
    field(L('Tema'), seg([['auto', L('Automático')], ['dark', L('Escuro')], ['light', L('Claro')]], st.theme, (v) => { put({ theme: v }); applyTheme(); })));

  if (S.info.native) section('window', L('Janela'), 'monitor', L('Como a janela do studio usa o sistema.'),
    sw(L('Usar a placa de vídeo para desenhar a janela'), L('Desligado, a janela não ocupa VRAM do modelo. Vale na próxima vez que a janela abrir.'), S.info.windowGpu, async (v) => { await api('/api/config', { windowGpu: v }); S.info.windowGpu = v; saved(); }),
    sw(L('Fechar a janela deixa o studio na bandeja'), L('A janela é destruída e a memória dela volta para o sistema.'), S.info.closeToTray !== false, async (v) => { await api('/api/config', { closeToTray: v }); S.info.closeToTray = v; saved(); }));

  section('api', L('API externa'), 'globe', S.info.cloud ? L('Escolha um provedor, informe a chave e selecione um modelo para conversar na nuvem.') : L('Provedores de IA na internet para tirar trabalho do modelo local, cada função no que você escolher. Auditor e exploradores pela API não ocupam slot do llama-server, então a conversa nunca perde o cache por causa deles. Se a API falhar (sem internet, limite do plano grátis), volta para o modelo local.'), h('div.api-stats-row', null, h('button.btn.sm', { type: 'button', onclick: () => showModelStats() }, ic('scale'), L('Desempenho dos modelos')), h('small.muted', null, L('Erros nas ferramentas, respostas vazias, repetições e tempo de cada modelo, pelas suas conversas.'))), apiSection(put, field, saved));

  const sb = h('div.backup-box', null, h('div.muted', null, L('Carregando...')));
  drawSandbox(sb);
  section('sandbox', L('Isolamento'), 'box', L('Opcional: os comandos dos agentes rodam num Linux próprio de cada pasta de trabalho (WSL2), que só enxerga essa pasta. O resto do disco e os programas do Windows ficam de fora. Os comandos comuns já vêm instalados, e o que faltar o agente baixa com apk add.'), sb);

  const bk = h('div.backup-box', null, h('div.muted', null, L('Carregando...')));
  drawBackup(bk);
  section('backup', L('Backup'), 'archive', L('Uma cópia das conversas, personalidades, projetos, prompts, configurações, habilidades e conectores numa pasta. Use a pasta do Google Drive para computador e ela vai para a nuvem sozinha.'), bk);

  if (!S.info.cloud) {
    const cl = h('div.backup-box', null, h('div.muted', null, L('Carregando...')));
    drawCloud(cl);
    section('cloud', L('Nuvem'), 'cloud', L('Use este studio pelo celular ou por qualquer navegador. Com o PC ligado, tudo roda aqui (modelo local, ferramentas, arquivos); desligado, sua conta continua na nuvem com as conversas sincronizadas e uma pasta própria, só com as APIs.'), cl);
  }

  section('share', L('Compartilhar'), 'share', L('Exporte suas configurações num arquivo para outra pessoa (ou outro PC) importar. Tokens e chaves dos conectores nunca saem: quem importa preenche os dele.'),
    h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
      h('button.btn', { type: 'button', onclick: exportDialog }, ic('download'), L('Exportar configurações')),
      h('button.btn', { type: 'button', onclick: () => importDialog() }, ic('folderOpen'), L('Importar um pacote'))));

  section('updates', L('Atualizações'), 'refresh', null, updateSection());

  if (st.advanced) {
    const esc = st.escalate || {};
    const putEsc = (o) => put({ escalate: { ...(S.settings.escalate || {}), ...o } });
    const msel = h('select.select', null, h('option', { value: '' }, L('Escolha o modelo maior')), (S.models.models || []).map((m) => h('option', { value: m.id }, L('{0} · contexto {1}', m.name, fmtK(m.context)))));
    msel.value = esc.model || '';
    msel.addEventListener('change', () => putEsc({ model: msel.value }));
    section('tests', L('Testes'), 'flask', L('Funções em teste. Podem mudar ou sair nas próximas versões.'),
      group(L('Escalar para um modelo maior'),
        sw(L('Escalar quando o modelo travar'), L('Depois de falhas seguidas de ferramenta, ou da mesma chamada falhando de novo, o studio troca o modelo carregado por um maior e ele continua a tarefa de onde parou.'), esc.on === true, (v) => putEsc({ on: v })),
        field(L('Modelo maior'), msel, L('Carregar leva de segundos a minutos, conforme o tamanho. Não escala se outra conversa estiver usando o servidor, nem em segundo plano ou numa meta.')),
        h('div.row', null,
          field(L('Escalar depois de'), seg([['2', L('2 falhas')], ['3', L('3 falhas')], ['4', L('4 falhas')]], String(esc.after || 3), (v) => putEsc({ after: Number(v) }))),
          field(L('Depois da tarefa'), seg([['voltar', L('Volta ao modelo da conversa')], ['ficar', L('Fica no maior')]], esc.then || 'voltar', (v) => putEsc({ then: v })), L('Voltar troca de novo no próximo pedido.')))));
  }

  section('advanced', L('Avançado'), 'sliders', null,
    sw(L('Modo avançado'), L('Mostra a subpágina Testes, com funções experimentais.'), st.advanced === true, (v) => { put({ advanced: v }); renderSettings(); }),
    field(L('Endereço do llama-server'), input('input.input.mono', { value: S.info.llamaUrl || '' }, async (x) => {
      const v = x.value.trim(); if (!v || v === S.info.llamaUrl) return;
      await api('/api/config', { llamaUrl: v }); S.info.llamaUrl = v; checkHealth(); saved();
    }), L('Muda sozinho quando você salva a página Servidor. Ajuste só se o llama-server roda em outro lugar.')),
    toastHistory());

  SET_PAGES = pages;
  let cur0 = setPage && pages.some((p) => p.id === setPage) ? setPage : (store.get('setPage') || 'model');
  setPage = null;
  if (!pages.some((p) => p.id === cur0)) cur0 = 'model';
  showSetPage(cur0);
}

/* As configurações são um painel só: as subpáginas de ajuste e as páginas de recursos (servidor,
   conectores, habilidades...) ficam no mesmo menu. Os itens da barra lateral são atalhos para elas. */
const SET_EMBED = [['server', L('Servidor'), 'server'], ['mcp', L('Conectores'), 'plug'], ['plugins', L('Plugins'), 'puzzle'], ['skills', L('Habilidades'), 'sparkles'], ['personas', L('Personalidades'), 'user'], ['tools', L('Utilitários'), 'wrench']];
const SET_GROUPS = [[L('Conversa'), ['set:model', 'set:replies', 'set:memory', 'set:schedules', 'set:tools', 'set:auto', 'set:context', 'set:economy']], [L('Modelos e recursos'), ['set:api', 'v:server', 'v:mcp', 'v:plugins', 'v:skills', 'set:workflows', 'v:personas', 'v:tools']], [L('Segurança'), ['set:safety', 'set:auditor', 'set:sandbox']], [L('Sistema'), ['set:look', 'set:window', 'set:backup', 'set:cloud', 'set:share', 'set:updates', 'set:advanced', 'set:tests']]];
let SET_PAGES = [];
const SET_DRAWS = {};
let setPage = null;
function openSettings(page) { setPage = page; setView('settings'); }
function showSetPage(id) {
  const p = SET_PAGES.find((x) => x.id === id); if (!p) return;
  store.set('setPage', id);
  const f = $('#settings-form'); f.innerHTML = '';
  f.append(h('section.set-sec', { id: 'set-' + id }, h('h2.set-title', null, p.title), p.desc ? h('p.set-desc', null, p.desc) : null, ...p.body));
  SET_DRAWS[id]?.();
  $('#set-pane').scrollTop = 0;
  drawSetNav('set:' + id);
}
const CLOUD_HIDE = ['v:server', 'set:sandbox', 'set:window', 'set:updates', 'set:cloud'];
/* Busca: acha qualquer ajuste pelo nome ou pela descrição, sem ligar para acentos */
const fold = (t) => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
let setSearchBox = null;
function setSearchIndex() {
  const out = [];
  const txt = (el, sel) => el.querySelector(sel)?.textContent || '';
  for (const p of SET_PAGES) {
    if (S.info.cloud && CLOUD_HIDE.includes('set:' + p.id)) continue;
    out.push({ page: p, el: null, title: p.title, desc: p.desc || '' });
    const box = h('div', null, ...p.body); // só para varrer; os nós voltam para p.body ao mostrar a página
    for (const el of box.querySelectorAll('.tcard, .field, .set-group-title')) {
      if (el.matches('.set-group-title')) out.push({ page: p, el, title: el.textContent, desc: '' });
      else if (el.matches('.tcard')) out.push({ page: p, el, title: txt(el, '.tc-title'), desc: txt(el, '.tc-desc') });
      else { const t = el.querySelector(':scope > label')?.textContent; if (t) out.push({ page: p, el, title: t, desc: el.querySelector(':scope > small')?.textContent || '' }); }
    }
  }
  for (const [id, t] of SET_EMBED) if (!(S.info.cloud && CLOUD_HIDE.includes('v:' + id))) out.push({ view: id, title: t, desc: '' });
  return out;
}
function runSetSearch(q0) {
  const q = fold(q0).trim();
  if (!q) { showSetPage(store.get('setPage') || 'model'); return; }
  if (S.view !== 'settings') { setView('settings'); }
  const words = q.split(/\s+/);
  const hits = setSearchIndex().map((it) => {
    const t = fold(it.title), d = fold(it.desc);
    if (!words.every((w) => t.includes(w) || d.includes(w))) return null;
    return { it, score: (words.every((w) => t.includes(w)) ? 2 : 0) + (t.startsWith(words[0]) ? 1 : 0) };
  }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 40);
  const f = $('#settings-form'); f.innerHTML = '';
  const list = h('div.set-results');
  for (const { it } of hits) {
    const where = it.view ? L('Página') : it.el ? it.page.title : L('Página');
    list.append(h('button.set-hit', { type: 'button', onclick: () => {
      setSearchBox.value = '';
      if (it.view) { setView(it.view); return; }
      showSetPage(it.page.id);
      if (it.el) { const el = it.el.closest('.tcard, .field, .set-group') || it.el; el.scrollIntoView({ block: 'center' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 2200); }
    } }, h('span.set-hit-t', null, it.title), h('span.set-hit-w', null, where), it.desc ? h('span.set-hit-d', null, it.desc) : null));
  }
  f.append(h('section.set-sec', null, h('h2.set-title', null, L('Busca')), h('p.set-desc', null, hits.length ? L('{0} resultado(s) para "{1}"', hits.length, q0.trim()) : L('Nada encontrado para "{0}". Tente outra palavra.', q0.trim())), list));
  $('#set-pane').scrollTop = 0;
  $$('button', $('#set-nav')).forEach((b) => b.classList.remove('on'));
  $('.set-nav-select').value = '';
}
function drawSetNav(active) {
  const nav = $('#set-nav');
  const keepSelectFocus = document.activeElement?.classList.contains('set-nav-select');
  const keepSearchFocus = document.activeElement === setSearchBox;
  nav.innerHTML = '';
  if (!setSearchBox) {
    setSearchBox = h('input.input.set-search', { type: 'search', 'aria-label': L('Buscar nas configurações'), placeholder: L('Buscar nas configurações'), autocomplete: 'off', spellcheck: false });
    let t = 0;
    setSearchBox.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => runSetSearch(setSearchBox.value), 120); });
    setSearchBox.addEventListener('keydown', (e) => { if (e.key === 'Escape' && setSearchBox.value) { e.stopPropagation(); setSearchBox.value = ''; runSetSearch(''); } if (e.key === 'Enter') { e.preventDefault(); $('#settings-form .set-hit')?.click(); } });
  }
  nav.append(h('div.set-search-wrap', null, setSearchBox));
  const sections = new Map();
  const select = h('select.select.set-nav-select', { 'aria-label': L('Categoria das configurações') },
    h('option', { value: '', disabled: true }, L('Resultados da busca')));
  for (const [title, keys0] of SET_GROUPS) {
    const keys = S.info.cloud ? keys0.filter((k) => !CLOUD_HIDE.includes(k)) : keys0;
    const items = keys.map((key) => {
      const [kind, id] = key.split(':');
      if (kind === 'v') { const [, t, icon] = SET_EMBED.find(([v]) => v === id); return { key, t, icon, go: () => setView(id) }; }
      const p = SET_PAGES.find((x) => x.id === id);
      return p && { key, t: p.title, icon: p.icon, go: () => { if (S.view !== 'settings') openSettings(id); else showSetPage(id); } };
    }).filter(Boolean);
    if (!items.length) continue;
    const group = h('optgroup', { label: title });
    select.append(group);
    nav.append(h('div.set-nav-group', null, title));
    for (const it of items) {
      sections.set(it.key, it.go);
      group.append(h('option', { value: it.key }, it.t));
      nav.append(h('button', { type: 'button', class: it.key === active ? 'on' : '', dataset: { id: it.key }, onclick: it.go }, ic(it.icon), h('span', null, it.t)));
    }
  }
  select.value = active;
  select.onchange = () => { setSearchBox.value = ''; sections.get(select.value)?.(); };
  nav.append(select);
  if (keepSelectFocus) select.focus();
  if (keepSearchFocus) setSearchBox.focus();
  $('button.on', nav)?.scrollIntoView({ block: 'nearest' });
}

/* ------------------------------------------------------------ API externa */
// Provedores compatíveis com OpenAI com plano grátis; o endereço vem pronto e o modelo sai da lista do provedor
const API_PRESETS = [
  ['groq', 'Groq', 'https://api.groq.com/openai/v1', 'https://console.groq.com/keys'],
  ['gemini', 'Google Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai', 'https://aistudio.google.com/apikey'],
  ['cerebras', 'Cerebras', 'https://api.cerebras.ai/v1', 'https://cloud.cerebras.ai'],
  ['openrouter', 'OpenRouter', 'https://openrouter.ai/api/v1', 'https://openrouter.ai/keys'],
  ['nvidia', 'NVIDIA NIM', 'https://integrate.api.nvidia.com/v1', 'https://build.nvidia.com/settings/api-keys'],
  ['cloudflare', 'Cloudflare Workers AI', 'https://api.cloudflare.com/client/v4/accounts/ID_DA_CONTA/ai/v1', 'https://dash.cloudflare.com/profile/api-tokens'],
  ['custom', L('Outro (compatível com OpenAI)'), '', ''],
  ['rotation', L('Outro (rotação de chaves)'), '', ''],
];
const API_ROLES = [
  ['auditor', L('Auditor'), L('Manda o seu pedido, o que o agente disse e os argumentos da ação (comandos, caminhos).')],
  ['explorer', L('Subagentes exploradores'), L('Manda a tarefa e o que eles leem: trechos de arquivos e páginas.')],
  ['background', L('Tarefas de fundo'), L('Resumo do mapa da pasta, regras aprendidas, habilidades geradas, regras de arrumar pastas e temas de posts.')],
  ['compact', L('Resumo da compactação'), L('Manda a conversa inteira para resumir. Rápido, mas é o que mais expõe e mais gasta.')],
  ['apply', L('Aplicar edições (rascunho)'), L('Junta o rascunho do apply_edit no trecho do arquivo. Prefira um modelo rápido (Bolt, Nemo Light, Flash). Vazio: usa a das tarefas de fundo. Manda o trecho do arquivo e o rascunho.')],
];
/** Cartões de API abertos (o resto fica numa linha só). */
const API_OPEN = new Set(store.get('apiOpen', []));
const API_ROLE_SHORT = { auditor: L('Auditor'), explorer: L('Exploradores'), background: L('Fundo'), compact: L('Resumo'), apply: L('Aplicar') };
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

/** Rotação de chaves: a lista (só o fim de cada uma, como o servidor manda), o estado e como acrescentar. */
function rotKeys(a, save) {
  const list = a.keys?.list || [];
  const fmt = (s) => (s >= 3600 ? L('{0} h', Math.ceil(s / 3600)) : s >= 60 ? L('{0} min', Math.ceil(s / 60)) : L('{0} s', s));
  const rows = list.map((k, i) => h('div.rot-key' + (k.wait ? '.off' : i === a.keys.cur ? '.cur' : ''), null,
    h('span.mono', null, `${i + 1}. ••••${k.tail}`),
    h('span.small' + (k.wait ? '.err' : '.muted'), { title: k.why || '' }, k.wait ? L('esgotada, volta em {0}', fmt(k.wait)) + (k.why ? ` — ${k.why}` : '') : i === a.keys.cur ? L('em uso') : L('livre')),
    h('span.spacer'),
    h('button.icon-btn.sm', { type: 'button', title: L('Remover esta chave'), 'aria-label': L('Remover esta chave'), html: svg('trash'), onclick: async () => {
      if (await confirmBox(L('Remover a chave ••••{0}?', k.tail), L('Remover'), true)) save({ apiProvider: { id: a.id, removeKey: i } });
    } })));
  const ta = h('textarea.textarea.mono', { rows: 3, placeholder: L('Cole uma ou mais chaves, uma por linha'), autocomplete: 'off', spellcheck: false });
  const add = h('button.btn.sm', { type: 'button', onclick: () => {
    const v = ta.value.trim();
    if (!v) return;
    save({ apiProvider: { id: a.id, addKeys: [v], rotate: true } });
    ta.value = '';
  } }, ic('plus'), L('Adicionar chaves'));
  return h('div.field.rot-box', null,
    h('label', null, L('Chaves (rotação)'), list.length ? h('span.muted', null, ` · ${list.length}`) : null),
    rows.length ? h('div.rot-list', null, rows) : h('small.muted', null, L('Nenhuma chave ainda.')),
    ta, h('div.rot-acts', null, add),
    h('small', null, L('O studio usa uma chave até ela acabar (limite do dia, cota, crédito, 429 ou chave recusada) e passa na hora para a próxima. Cada chave tem a sua própria fila e o seu limite do dia. Chave esgotada volta sozinha: no tempo que o provedor pedir, à meia-noite UTC (limite do dia) ou em uma hora (chave recusada).')));
}

function apiSection(put, field, saved) {
  const box = h('div');
  const save = async (patch) => {
    try { await api('/api/config', patch); S.info = await api('/api/state'); saved(); draw(); } catch (e) { toast(e.message, 'err'); }
  };
  const card = (a) => {
    const pre = presetOf(a.base);
    const key = h('input.input.mono', { type: 'password', autocomplete: 'off', placeholder: a.hasKey ? L('Chave salva (digite para trocar)') : L('Cole a chave da API') });
    key.addEventListener('change', () => { if (key.value.trim()) save({ apiProvider: { id: a.id, key: key.value.trim() } }); });
    const base = h('input.input.mono', { value: a.base || '', placeholder: 'https://.../v1' });
    base.addEventListener('change', () => save({ apiProvider: { id: a.id, base: base.value.trim() } }));
    const nome = h('input.input', { value: a.name || '', placeholder: L('ex.: Groq rápido') });
    nome.addEventListener('change', () => save({ apiProvider: { id: a.id, name: nome.value.trim() } }));
    const dl = h('datalist', { id: 'api-models-' + a.id });
    const model = h('input.input.mono', { value: a.model || '', placeholder: L('ex.: o id do modelo'), list: 'api-models-' + a.id });
    model.addEventListener('change', () => {
      const m = model.value.trim();
      // modelo novo sem parâmetros: entra com os recomendados para ele
      const rec = !Object.keys(a.params || {}).length && recFor({ ...a, model: m });
      if (rec) toast(L('Usei os parâmetros recomendados para {0}.', m));
      save({ apiProvider: rec ? { ...recApply({ ...a, model: m }, rec), model: m } : { id: a.id, model: m } });
    });
    const fallbackModel = h('input.input.mono', { value: a.fallbackModel || '', placeholder: L('ex.: modelo reserva se o principal falhar'), list: 'api-models-' + a.id });
    fallbackModel.addEventListener('change', () => save({ apiProvider: { id: a.id, fallbackModel: fallbackModel.value.trim() } }));
    const retries = h('input.input.mono', { type: 'number', min: '0', max: '10', value: a.retries != null ? a.retries : '', placeholder: L('1 (padrão)') });
    const ctxIn = h('input.input.mono', { type: 'number', min: '1024', step: '1024', value: a.contextSet ? a.context : '', placeholder: L('131072 (padrão)') });
    ctxIn.addEventListener('change', () => { const n = parseInt(ctxIn.value, 10); save({ apiProvider: { id: a.id, context: n >= 1024 ? n : 0 } }); });
    // limites da conta: o NIM já vem com 40 por minuto; as outras só com o que a pessoa puser
    const rpmIn = h('input.input.mono', { type: 'number', min: '0', value: a.rpm || '', placeholder: a.nim ? L('40 (NIM)') : L('sem limite') });
    rpmIn.addEventListener('change', () => save({ apiProvider: { id: a.id, rpm: Math.max(0, parseInt(rpmIn.value, 10) || 0) } }));
    const rpdIn = h('input.input.mono', { type: 'number', min: '0', value: a.rpd || '', placeholder: L('sem limite') });
    rpdIn.addEventListener('change', () => save({ apiProvider: { id: a.id, rpd: Math.max(0, parseInt(rpdIn.value, 10) || 0) } }));
    retries.addEventListener('change', () => {
      const v = retries.value.trim();
      save({ apiProvider: { id: a.id, retries: v === '' ? null : Math.max(0, Math.min(10, parseInt(v, 10) || 0)) } });
    });
    const cf = (a.base || '').match(CF_RE);
    const cfAcc = cf ? h('input.input.mono', { value: cf[1] === 'ID_DA_CONTA' ? '' : cf[1], placeholder: L('ex.: 0123456789abcdef0123456789abcdef'), spellcheck: false }) : null;
    cfAcc?.addEventListener('change', () => { const id = cfAcc.value.trim().replace(/[^A-Za-z0-9]/g, ''); if (id) save({ apiProvider: { id: a.id, base: `https://api.cloudflare.com/client/v4/accounts/${id}/ai/v1` } }); });
    if (cf) CF_MODELS.forEach((m) => dl.append(h('option', { value: m })));
    const listBtn = h('button.btn.sm', { type: 'button', onclick: async () => {
      // a Cloudflare não lista modelos pela API: as sugestões já estão no campo, o catálogo tem o resto
      if (cf) { model.focus(); toast(L('A Cloudflare não lista modelos pela API: escolha uma das sugestões no campo ou veja o catálogo em developers.cloudflare.com/workers-ai/models.')); return; }
      listBtn.disabled = true;
      try { const r = await api('/api/remote/models?p=' + encodeURIComponent(a.id)); dl.innerHTML = ''; r.models.forEach((m) => dl.append(h('option', { value: m }))); toast(L('{0} modelos', r.models.length)); model.focus(); }
      catch (e) { toast(e.message, 'err'); }
      listBtn.disabled = false;
    } }, ic('list'), L('Listar modelos'));
    // teste em stream: mostra o tempo correndo, quando chega o primeiro sinal (o modelo pode pensar antes)
    // e para assim que vem a resposta, sem esperar o provedor terminar
    const testOut = h('div.api-test', { hidden: true });
    const test = h('button.btn.sm', { type: 'button', disabled: !a.ready, onclick: async () => {
      test.disabled = true; testOut.hidden = false; testOut.className = 'api-test';
      const t0 = performance.now(); let first = 0, mine = false;
      const m = { content: '', reasoning: '', tool_calls: [] };
      const ac = new AbortController();
      const show = () => {
        const s = ((performance.now() - t0) / 1000).toFixed(1);
        testOut.textContent = !first ? L('Esperando o primeiro sinal... {0} s', s)
          : m.content ? L('Respondeu: "{0}" · primeiro sinal em {1} s · total {2} s', m.content.trim().slice(0, 40), (first / 1000).toFixed(1), s)
          : L('Pensando ({0} caracteres de raciocínio) · primeiro sinal em {1} s · {2} s', m.reasoning.length, (first / 1000).toFixed(1), s);
      };
      const tick = setInterval(show, 250); show();
      let settled = false;
      const onDelta = () => {
        if (!first && (m.content || m.reasoning)) first = performance.now() - t0;
        if (!settled && m.content.trim().length >= 2) { settled = true; mine = true; ac.abort(); }
      };
      try {
        await streamApi([{ role: 'user', content: L('Responda só: ok') }], [], m, ac.signal, onDelta, { _p: a.id, _fixed: true, max_tokens: 300, temperature: 0, _timeout: 45000 });
      } catch (e) {
        if (!mine) { testOut.textContent = e.message; testOut.classList.add('err'); }
      } finally {
        settled = true;
        clearInterval(tick);
        show();
        test.disabled = false;
      }
    } }, ic('zap'), L('Testar'));
    const del = h('button.icon-btn.sm', { type: 'button', title: L('Remover'), 'aria-label': L('Remover'), html: svg('trash'), onclick: async () => {
      if (!(await confirmBox(L('Remover a API {0}? As funções que usam ela voltam para o modelo local.', apiLabel(a)), L('Remover'), true))) return;
      const roles = { ...(S.settings.apiRoles || {}) };
      for (const k in roles) {
        if (roles[k] === a.id) roles[k] = '';
        if (Array.isArray(roles[k])) roles[k] = roles[k].filter((x) => x !== a.id);
      }
      put({ apiRoles: roles }); save({ apiProviderDelete: a.id });
    } });
    // parâmetros deste provedor: vão em todo pedido e ganham dos do studio (temperatura 0 do auditor etc.)
    const prm = { ...(a.params || {}) };
    const num = (k, ph, step) => {
      const i = h('input.input.mono', { type: 'number', step, value: prm[k] ?? '', placeholder: ph });
      i.addEventListener('change', () => { const v = i.value.trim(); if (v === '') delete prm[k]; else prm[k] = Number(v); saveParams(); });
      return i;
    };
    const known = ['temperature', 'top_p', 'max_tokens', 'reasoning_effort', 'reasoning_tokens'];
    const others = Object.fromEntries(Object.entries(prm).filter(([k]) => !known.includes(k)));
    const extra = h('textarea.input.mono', { rows: 3, spellcheck: false, placeholder: '{"seed": 42}' }, Object.keys(others).length ? JSON.stringify(others, null, 2) : '');
    extra.addEventListener('change', () => {
      let o = {};
      if (extra.value.trim()) { try { o = JSON.parse(extra.value); if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error(); } catch { toast(L('Os outros parâmetros precisam ser um objeto JSON.'), 'err'); return; } }
      for (const k of Object.keys(prm)) if (!known.includes(k)) delete prm[k];
      Object.assign(prm, o); saveParams();
    });
    const saveParams = () => save({ apiProvider: { id: a.id, params: prm } });
    const nParams = Object.keys(prm).length;
    const rec = recFor(a);
    const recSame = rec && Object.entries(rec.params).every(([k, v]) => prm[k] === v) && (prm.top_p == null || 'top_p' in rec.params)
      && (!rec.preserve || a.preserveThinking) && (!rec.think || Object.keys(a.thinkParams || {}).length > 0);
    const recRow = rec ? h('div.api-rec.small', null, ic(recSame ? 'check' : 'sparkles'),
      h('span', null, L('Recomendado para este modelo: {0}', Object.entries(rec.params).map(([k, v]) => `${k} ${v}`).join(', ')), rec.think ? L(' + botão Pensar mapeado') : '', rec.preserve ? L(' + raciocínio preservado') : '', rec.note ? h('span.muted', null, ' — ' + L(rec.note)) : null),
      recSame ? h('span.muted', null, L('(em uso)')) : h('button.btn.sm', { type: 'button', onclick: () => save({ apiProvider: recApply(a, rec) }) }, L('Aplicar'))) : null;
    const params = h('details.api-params', nParams ? { open: true } : null,
      h('summary', null, L('Parâmetros') + (nParams ? ` (${nParams})` : '')),
      recRow,
      h('div.api-params-row', null,
        field(L('Temperatura'), num('temperature', L('do studio'), '0.05')),
        field(L('Top P'), num('top_p', L('do studio'), '0.01')),
        field(L('Máx. de tokens'), num('max_tokens', L('do studio'), '1'))),
      h('div.api-params-row', null,
        field(L('Esforço de raciocínio'), (() => {
          const sel = h('select.select', null, h('option', { value: '' }, L('automático')), h('option', { value: 'low' }, L('baixo')), h('option', { value: 'medium' }, L('médio')), h('option', { value: 'high' }, L('alto')));
          sel.value = prm.reasoning_effort || '';
          sel.addEventListener('change', () => { const v = sel.value.trim(); if (v === '') delete prm.reasoning_effort; else prm.reasoning_effort = v; saveParams(); });
          return sel;
        })(), L('Quanto o modelo pensa antes de responder (OpenAI, DeepSeek).')),
        field(L('Limite de raciocínio (tokens)'), num('reasoning_tokens', L('sem limite'), '1'))),
      field(L('Outros parâmetros (JSON)'), extra, L('Vão em todo pedido para esta API, por cima dos do studio. Ex.: reasoning_effort, chat_template_kwargs, top_k. Vazio = o studio decide (o auditor usa temperatura 0, por exemplo).')));
    const u = apiUse(null, a.id);
    const pingBtn = h('button.icon-btn.sm', { type: 'button', title: L('Verificar se a API responde'), 'aria-label': L('Ping'), html: svg('refresh'), onclick: async () => {
      pingBtn.classList.add('spinning');
      try {
        const r = await api('/api/remote/ping?p=' + encodeURIComponent(a.id));
        if (r.ok) { toast(L('API online')); pingBtn.classList.remove('err'); pingBtn.classList.add('ok'); }
        else { toast(r.error || L('API offline'), 'err'); pingBtn.classList.remove('ok'); pingBtn.classList.add('err'); }
      } catch (e) { toast(e.message, 'err'); pingBtn.classList.remove('ok'); pingBtn.classList.add('err'); }
      setTimeout(() => pingBtn.classList.remove('spinning', 'ok', 'err'), 3000);
    } });
    // fechado: uma linha com o essencial (nome, modelo, para que serve, uso de hoje); incompleta abre sozinha
    const open = API_OPEN.has(a.id) || !a.ready;
    const toggle = () => { API_OPEN.has(a.id) || !a.ready ? API_OPEN.delete(a.id) : API_OPEN.add(a.id); store.set('apiOpen', [...API_OPEN]); draw(); };
    const roles = Object.keys(API_ROLE_SHORT).filter((r) => apiForAll(r).includes(a.id)).map((r) => API_ROLE_SHORT[r]);
    if (mainApiForChat() && mainApiForChat().id === a.id) roles.unshift(L('Conversa'));
    const head = h('div.api-head', { onclick: (e) => { if (!e.target.closest('button, a, input, select, label')) toggle(); } },
      h('span.api-chev' + (open ? '.open' : ''), { html: svg('chev') }),
      h('div.api-title', null,
        h('div.api-name', null, h('b', null, apiLabel(a)), a.ready ? null : h('span.tag.off', null, L('incompleta'))),
        h('small.muted.mono', { title: a.model || '' }, a.model || L('sem modelo'))),
      h('div.api-badges', null,
        ...roles.map((r) => h('span.tag.role', null, r)),
        a.vision ? h('span.tag', { title: L('Aceita imagens') }, ic('image'), L('imagens')) : null,
        isNimApi(a) ? h('span.tag', { title: L('Fila do NVIDIA NIM (40 pedidos por minuto)') }, 'NIM') : null,
        a.keys?.list?.length ? h('span.tag', { title: L('Rotação de chaves: {0} esgotada(s) agora', a.keys.list.filter((k) => k.wait).length) }, L('{0} chaves', a.keys.list.length) + (a.keys.list.some((k) => k.wait) ? L(' · {0} esgotada(s)', a.keys.list.filter((k) => k.wait).length) : '')) : null,
        !isNimApi(a) && a.limited ? h('span.tag', { title: L('Limite configurado: a fila segura os pedidos antes do limite') }, [a.rpm ? L('{0}/min', a.rpm) : '', a.rpd ? L('{0}/dia', a.rpd) : ''].filter(Boolean).join(' · ') || L('limite da conta')) : null,
        u.calls ? h('span.tag.use', { title: L('Hoje: {0} pedidos, {1} tokens, {2} falhas (voltaram para o modelo local).', u.calls, u.tokens.toLocaleString(LOCALE), u.fails) }, L('{0} hoje', u.calls) + (u.fails ? ` · ${u.fails}×` : '')) : null),
      h('div.api-acts', null, pingBtn, del));
    if (!open) return h('div.api-card.closed', null, head);
    return h('div.api-card', null,
      head,
      h('div.api-body', null,
        h('div.api-grid', null,
          field(L('Nome'), nome, L('Como aparece na lista de modelos. Vazio = id do modelo.')),
          a.rotate || a.keys ? null : field(L('Chave'), key, pre?.[3] ? h('a.bin-link', { href: pre[3], target: '_blank', rel: 'noopener' }, ic('external'), L('Pegar uma chave grátis')) : null)),
        a.rotate || a.keys ? rotKeys(a, save) : null,
        cf ? field(L('ID da conta'), cfAcc, L('No painel da Cloudflare: Workers AI › Use REST API (ou a barra lateral da conta). O token precisa da permissão Workers AI.')) : pre ? null : field(L('Endereço'), base, L('O que vem antes de /chat/completions.')),
        field(L('Modelo'), h('div.api-model-row', null, model, dl, listBtn, test)),
        testOut,
        h('div.api-grid.three', null,
          field(L('Modelo de fallback'), fallbackModel, L('Se o principal falhar ou a API cair.')),
          field(L('Tentativas'), retries, L('Reenvios em falha temporária (0 a 10).')),
          field(L('Contexto (tokens)'), ctxIn, L('Janela do modelo, para o medidor e a compactação.'))),
        h('div.api-grid', null,
          field(L('Pedidos por minuto'), rpmIn, L('O studio segura a fila antes de bater no limite e mostra o medidor na conversa. Vale para todas as APIs com o mesmo endereço e chave (a mesma conta).')),
          field(L('Pedidos por dia'), rpdIn, L('Ao acabar, a API para até a meia-noite UTC e o pedido vai para outra API ou para o modelo local. Ex.: OpenRouter grátis, 50 por dia (1000 com créditos).'))),
        h('label.tcard.wrap', null, h('span.tc-main', null, h('span.tc-title', null, L('Aceita imagens')),
          h('span.tc-desc', null, L('Marque se o modelo enxerga imagens (Gemini, GPT-4o, Llama 4, Qwen-VL...). Aí ele recebe fotos anexadas, capturas de tela e os quadros dos vídeos.'))),
          h('span.switch', null, h('input', { type: 'checkbox', checked: a.vision === true, onchange: (e) => save({ apiProvider: { id: a.id, vision: e.target.checked } }) }), h('span'))),
        h('label.tcard.wrap', null, h('span.tc-main', null, h('span.tc-title', null, L('Raciocínio preservado')),
          h('span.tc-desc', null, L('O raciocínio de todas as respostas anteriores volta para o modelo, não só o do pedido atual. Deixa conversas longas mais coerentes nos modelos treinados assim (Qwen 3.8, GLM 5.3); gasta mais tokens. Nos outros, deixe desligado.'))),
          h('span.switch', null, h('input', { type: 'checkbox', checked: a.preserveThinking === true, onchange: (e) => save({ apiProvider: { id: a.id, preserveThinking: e.target.checked } }) }), h('span'))),
        params,
        h('small.muted', null, L('Hoje: {0} pedidos, {1} tokens, {2} falhas (voltaram para o modelo local).', u.calls, u.tokens.toLocaleString(LOCALE), u.fails))));
  };
  const draw = () => {
    box.innerHTML = '';
    const apis = S.info.apis || [];
    const add = h('select.select', null, h('option', { value: '' }, L('Adicionar uma API...')), API_PRESETS.map(([id, name]) => h('option', { value: id }, name)));
    add.addEventListener('change', () => {
      const p = API_PRESETS.find((x) => x[0] === add.value); if (!p) return;
      let n = 1; while (apis.some((a) => a.id === 'p' + n)) n++;
      const patch = { id: 'p' + n, base: p[2], name: p[0] === 'custom' ? '' : '' };
      API_OPEN.add(patch.id); store.set('apiOpen', [...API_OPEN]);
      if (p[0] === 'cloudflare') { patch.name = 'Cloudflare'; patch.model = CF_MODELS[0]; patch.context = 262144; }
      if (p[0] === 'rotation') patch.rotate = true;
      save({ apiProvider: patch });
    });
    // por função: modelo local ou uma das APIs (só as prontas)
    const roles = S.settings.apiRoles || {};
    const ready = apis.filter((a) => a.ready);
    const roleRows = API_ROLES.map(([id, title, desc]) => {
      if (id === 'explorer') {
        // o explorer aceita várias APIs: as subtarefas do multi_explore se distribuem entre as marcadas
        const setRole = (ids) => { put({ apiRoles: { ...(S.settings.apiRoles || {}), explorer: ids } }); draw(); };
        const picked = apiForAll('explorer');
        // lista na ordem de preferência: a primeira atende o explore simples e assume quando outra falha
        const move = (i, d) => { const ids = [...picked]; const j = i + d; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; setRole(ids); };
        const rows = picked.map((pid, i) => {
          const a = apiById(pid);
          const conc = h('input.input.mono.team-conc', { type: 'number', min: '1', max: '8', value: explorerConc(pid), title: L('Exploradores ao mesmo tempo nesta API'), 'aria-label': L('Exploradores ao mesmo tempo nesta API') });
          conc.addEventListener('change', () => { const n = Math.max(1, Math.min(8, parseInt(conc.value, 10) || 2)); conc.value = n; put({ explorerConc: { ...(S.settings.explorerConc || {}), [pid]: n } }); });
          return h('div.team-row', null,
            h('span.team-n', null, String(i + 1)),
            h('div.team-name', null, h('b', null, apiLabel(a)), h('small.muted', null, a.model + (isNimApi(a) ? ' · ' + L('fila do NIM') : ''))),
            h('label.team-conc-wrap', { title: L('Exploradores ao mesmo tempo nesta API') }, conc, h('small.muted', null, L('ao mesmo tempo'))),
            h('button.icon-btn.sm', { type: 'button', disabled: i === 0, title: L('Subir'), 'aria-label': L('Subir'), html: svg('chev', 'up'), onclick: () => move(i, -1) }),
            h('button.icon-btn.sm', { type: 'button', disabled: i === picked.length - 1, title: L('Descer'), 'aria-label': L('Descer'), html: svg('chev', 'down'), onclick: () => move(i, 1) }),
            h('button.icon-btn.sm', { type: 'button', title: L('Tirar da equipe'), 'aria-label': L('Tirar da equipe'), html: svg('x'), onclick: () => setRole(picked.filter((x) => x !== pid)) }));
        });
        const rest = ready.filter((a) => !picked.includes(a.id));
        const add = h('select.select', null, h('option', { value: '' }, L('Adicionar uma API à equipe...')), rest.map((a) => h('option', { value: a.id }, `${apiLabel(a)} · ${a.model}`)));
        add.addEventListener('change', () => { if (add.value) setRole([...picked, add.value]); });
        const seats = picked.reduce((n, pid) => n + explorerConc(pid), 0);
        return h('div.api-role.team', null, h('div.api-role-main', null, h('b', null, title),
          h('small.muted', null, desc + ' ' + L('As marcadas formam uma equipe: no multi_explore (e nas cenas do app Vídeos) cada uma puxa a próxima tarefa ao terminar a dela, e se uma falhar outra assume do ponto em que parou. O modelo local só entra quando nenhuma responde.'))),
          h('div.team', null,
            picked.length ? rows : h('div.muted.small', null, L('Nenhuma API na equipe: os exploradores usam o modelo local.')),
            rest.length ? add : null,
            picked.length ? h('small.muted', null, L('Até {0} exploradores ao mesmo tempo.', seats)) : null));
      }
      const cur0 = roles[id] === true ? ready[0]?.id || '' : roles[id] || '';
      const sel = h('select.select', null, h('option', { value: '' }, S.info.cloud ? L('A primeira API pronta') : L('Modelo local')), ready.map((a) => h('option', { value: a.id }, `${apiLabel(a)} · ${a.model}`)));
      sel.value = ready.some((a) => a.id === cur0) ? cur0 : '';
      sel.addEventListener('change', () => put({ apiRoles: { ...(S.settings.apiRoles || {}), [id]: sel.value } }));
      return h('div.api-role', null, h('div.api-role-main', null, h('b', null, title), h('small.muted', null, desc)), sel);
    });
    const allOpen = apis.length && apis.every((a) => API_OPEN.has(a.id) || !a.ready);
    box.append(
      apis.length > 1 ? h('div.api-list-head', null, h('small.muted', null, L('{0} APIs · clique numa para editar', apis.length)), h('span.spacer'),
        h('button.btn.sm.ghost', { type: 'button', onclick: () => { if (allOpen) API_OPEN.clear(); else apis.forEach((a) => API_OPEN.add(a.id)); store.set('apiOpen', [...API_OPEN]); draw(); } }, allOpen ? L('Fechar todas') : L('Abrir todas'))) : '',
      ...apis.map(card),
      field(apis.length ? L('Outra API') : L('Provedor'), add, apis.length ? L('Dá para ter várias e mandar cada função para uma, espalhando os limites dos planos grátis.') : null),
      h('div.field', null, h('label', null, L('Quem faz cada função')), ...roleRows,
        apiFor('explorer')
          ? h(
              'label.tcard',
              null,
              h('span.tc-main', null,
                h('span.tc-title', null, L('Delegar mais aos exploradores')),
                h('span.tc-desc', null, L('Com os exploradores numa API, o modelo é orientado a mandar a investigação para eles (vários em paralelo) em vez de ler tudo sozinho.'))),
              h('span.switch', null, h('input', { type: 'checkbox', checked: S.settings.exploreMore !== false, onchange: (e) => put({ exploreMore: e.target.checked }) }), h('span'))
            )
          : null,
        h('label.tcard', null,
          h('span.tc-main', null,
            h('span.tc-title', null, L('Oferecer as APIs como ferramentas')),
            h('span.tc-desc', null, L('O modelo da conversa ganha uma ferramenta por API pronta (remote_api_...) para mandar um prompt a ela. Cada uma ocupa contexto em todo pedido; deixe desligado se não usa.'))),
          h('span.switch', null, h('input', { type: 'checkbox', checked: S.settings.apiTools === true, onchange: (e) => put({ apiTools: e.target.checked }) }), h('span'))),
        h('small', null, L('Planos grátis costumam poder usar o que você manda para treinar modelos (o Gemini grátis avisa isso). Deixe no modelo local o que tiver dado sensível.'))));
  };
  draw();
  return box;
}

/* ------------------------------------------------------------ avisos recentes */
function toastHistory() {
  const box = h('div.field');
  const draw = () => {
    const errsOnly = box.querySelector('input')?.checked ?? true;
    const log = toastLog().filter((x) => !errsOnly || x.kind === 'err').reverse();
    box.innerHTML = '';
    const only = h('input', { type: 'checkbox', checked: errsOnly, onchange: draw });
    const copy = h('button.btn.sm', { type: 'button', onclick: () => { navigator.clipboard?.writeText(log.map((x) => `${new Date(x.t).toLocaleString(LOCALE)} [${x.kind || 'ok'}] ${x.msg}${x.from ? '  (' + x.from + ')' : ''}`).join('\n')); toast(L('Copiado')); } }, ic('copy'), L('Copiar'));
    const clear = h('button.btn.sm', { type: 'button', onclick: () => { try { localStorage.removeItem(TOAST_LOG_KEY); } catch {} draw(); } }, ic('trash'), L('Limpar'));
    box.append(h('label', null, L('Avisos recentes')),
      h('div.row', null, h('label.chk', null, only, L('Só erros')), h('span.spacer'), copy, clear),
      log.length ? h('div.toast-log', null, log.slice(0, 40).map((x) => h('div.toast-log-item' + (x.kind === 'err' ? '.err' : ''), null,
        h('span.tl-time', null, new Date(x.t).toLocaleTimeString(LOCALE)), h('span.tl-msg', null, x.msg), x.from ? h('span.tl-from', null, x.from) : null)))
        : h('small.muted', null, L('Nenhum aviso guardado.')),
      h('small', null, L('Os últimos 60 avisos que apareceram no canto da tela, com a parte do studio que mostrou cada um.')));
  };
  draw();
  return box;
}
/* ------------------------------------------------------------ backup */
/* ------------------------------------------------------------ nuvem (studio-hub) */
async function drawCloud(box) {
  let r;
  try { r = await api('/api/cloud'); } catch (e) { box.innerHTML = ''; box.append(h('div.err', null, e.message)); return; }
  if (!box.isConnected && box.dataset.drawn) return;
  box.dataset.drawn = '1';
  box.innerHTML = '';
  const call = async (path, body, btn) => {
    if (btn) btn.disabled = true;
    try { await api(path, body || {}); } catch (e) { toast(e.message, 'err'); }
    drawCloud(box);
  };
  if (!r.linked) {
    const url = h('input.input.mono', { value: r.url || '', placeholder: 'https://studio.seudominio.com' });
    const email = h('input.input', { type: 'email', value: r.email || '', autocomplete: 'email' });
    const pass = h('input.input', { type: 'password', autocomplete: 'current-password' });
    const dev = h('input.input', { value: r.device || '', placeholder: L('Nome deste PC') });
    const code = h('input.input.mono', { inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: L('só se a conta tiver duas etapas') });
    const go = h('button.btn.primary', { type: 'button', onclick: async () => {
      go.disabled = true; go.textContent = L('Vinculando...');
      try { await api('/api/cloud/link', { url: url.value.trim(), email: email.value.trim(), password: pass.value, code: code.value.trim(), device: dev.value.trim() }); toast(L('PC vinculado à nuvem')); }
      catch (e) { toast(e.message, 'err'); }
      drawCloud(box);
    } }, ic('cloud'), L('Vincular este PC'));
    box.append(
      field2(L('Endereço da nuvem'), url, L('O endereço do seu studio-hub (o mesmo que você abre no celular).')),
      h('div.row', null, field2(L('E-mail da conta'), email), field2(L('Senha'), pass, L('Só para vincular: o PC recebe um token próprio e a senha não fica guardada.'))),
      h('div.row', null, field2(L('Nome deste PC'), dev), field2(L('Código de duas etapas'), code, L('O código do app autenticador, ou um de recuperação.'))),
      h('div.backup-now', null, go));
    return;
  }
  const state = r.connected
    ? h('span', { style: { color: 'var(--ok)' } }, '● ', L('Conectado'), r.secs != null ? ' · ' + cloudAgo(r.secs) : '')
    : r.enabled ? h('span', { style: { color: r.error ? 'var(--err)' : 'var(--muted)' } }, '● ', r.error || L('Conectando...')) : h('span.muted', null, '○ ', L('Desligado'));
  const on = h('input', { type: 'checkbox', checked: r.enabled });
  on.addEventListener('change', () => call('/api/cloud/enable', { on: on.checked }));
  const sync = h('button.btn', { type: 'button', onclick: async () => {
    sync.disabled = true;
    try { const x = await api('/api/cloud/sync', {}); toast(L('Sincronizado: {0} trazidas, {1} enviadas', x.pulled, x.pushed)); } catch (e) { toast(e.message, 'err'); }
    drawCloud(box);
  } }, ic('refresh'), L('Sincronizar agora'));
  const apis = h('button.btn', { type: 'button', onclick: async () => {
    const n = (S.info.apis || []).length;
    if (!n) { toast(L('Nenhuma API configurada neste PC.'), 'err'); return; }
    if (!(await confirmBox(L('Enviar as {0} APIs deste PC, com as chaves, para o studio da nuvem? As de mesmo nome lá são substituídas. Se o studio da nuvem estiver ligado, ele reinicia.', n), L('Enviar')))) return;
    apis.disabled = true;
    try { const x = await api('/api/cloud/push-apis', {}); toast(L('{0} APIs enviadas para a nuvem.', x.count)); } catch (e) { toast(e.message, 'err'); }
    apis.disabled = false;
  } }, ic('cloud'), L('Enviar minhas APIs para a nuvem'));
  const unlink = h('button.btn', { type: 'button', onclick: async () => {
    if (!(await confirmBox(L('Desvincular este PC? Ele para de receber o chat de outros aparelhos e de sincronizar. As conversas continuam aqui e na nuvem.'), L('Desvincular'), true))) return;
    call('/api/cloud/unlink', {}, unlink);
  } }, L('Desvincular'));
  box.append(
    h('div.field', null, h('label', null, L('Conta')), h('div', null, h('b', null, r.email || '-'), h('span.muted', null, ' · ', r.url)), h('small', null, L('Este PC: {0}', r.device || '-'))),
    h('label.tcard', null, h('span.tc-main', null, h('span.tc-title', null, L('Receber o chat de outros aparelhos')), h('span.tc-desc', null, L('Ligado, quem entra na sua conta usa este PC por inteiro: modelo, ferramentas, comandos e arquivos. Desligue quando não quiser acesso remoto.'))), h('span.switch', null, on, h('span'))),
    h('div.backup-now', null, state, r.connected ? h('small.muted', null, L('{0} pedidos pelo túnel', r.requests)) : null),
    h('div.backup-now', null, sync, apis, unlink, r.syncAgo != null ? h('small.muted', null, L('Última sincronização há {0}', cloudAgo(r.syncAgo))) : null));
  // atualiza o estado enquanto a página estiver aberta
  setTimeout(() => { if (box.isConnected) drawCloud(box); }, 5000);
}
function cloudAgo(s) { return s < 60 ? L('{0} s', s) : s < 3600 ? L('{0} min', Math.floor(s / 60)) : L('{0} h {1} min', Math.floor(s / 3600), Math.floor(s / 60) % 60); }
function field2(label, ctl, hint) { return h('div.field', null, h('label', null, label), ctl, hint ? h('small', null, hint) : null); }

async function drawBackup(box) {
  let r;
  try { r = await api('/api/backup'); } catch (e) { box.innerHTML = ''; box.append(h('div.err', null, e.message)); return; }
  const s = r.settings;
  box.innerHTML = '';
  const set = async (patch) => { try { r = await api('/api/backup/settings', patch); drawBackup(box); } catch (e) { toast(e.message, 'err'); } };
  const folder = h('input.input.mono', { value: s.folder, placeholder: r.detected[0] || L('Escolha uma pasta') });
  folder.addEventListener('change', () => set({ folder: folder.value.trim() }));
  const pick = h('button.btn', { type: 'button', onclick: async () => { const p = await pickPath({ title: L('Pasta do backup'), mode: 'dir', start: s.folder || S.info.home }); if (p) set({ folder: p }); } }, L('Procurar'));
  const drive = r.detected.length && r.detected[0] !== s.folder
    ? h('button.btn.sm', { type: 'button', onclick: () => set({ folder: r.detected[0] }) }, ic('cloud'), L('Usar o Google Drive ({0})', r.detected[0])) : null;
  const every = h('select.select', null, [[0, L('Só quando eu pedir')], [6, L('A cada 6 horas')], [12, L('A cada 12 horas')], [24, L('Uma vez por dia')], [168, L('Uma vez por semana')]].map(([v, l]) => h('option', { value: v }, l)));
  every.value = String(s.everyHours);
  every.addEventListener('change', () => set({ everyHours: Number(every.value) }));
  const keep = h('input.input', { value: s.keep, inputmode: 'numeric', style: { maxWidth: '90px' } });
  keep.addEventListener('change', () => set({ keep: Number(keep.value) || 10 }));
  const keys = h('input', { type: 'checkbox', checked: s.includeKeys });
  keys.addEventListener('change', () => set({ includeKeys: keys.checked }));
  const now = h('button.btn.primary', { type: 'button', disabled: !s.folder, onclick: async () => {
    now.disabled = true; now.textContent = L('Fazendo o backup...');
    try { const x = await api('/api/backup/now', {}); toast(L('Backup feito: {0} ({1} arquivos)', x.file, x.files)); } catch (e) { toast(e.message, 'err'); }
    drawBackup(box);
  } }, ic('archive'), L('Fazer backup agora'));
  const last = s.last ? new Date(s.last * 1000).toLocaleString(LOCALE, { dateStyle: 'short', timeStyle: 'short' }) : L('nunca');
  box.append(
    h('div.field', null, h('label', null, L('Pasta')), h('div', { style: { display: 'flex', gap: '8px' } }, folder, pick),
      h('small', null, L('Se o Google Drive para computador está instalado, use uma pasta dentro de "Meu Drive" (ex.: G:\\Meu Drive\\Llama Studio).')), drive),
    h('div.row', null, h('div.field', null, h('label', null, L('Automático')), every), h('div.field', null, h('label', null, L('Manter os últimos')), keep)),
    h('label.tcard', null, h('span.tc-main', null, h('span.tc-title', null, L('Incluir as chaves das APIs e os segredos dos conectores')), h('span.tc-desc', null, L('Desligado, o backup sai sem chaves (mais seguro na nuvem); ao restaurar, as chaves atuais continuam.'))), h('span.switch', null, keys, h('span'))),
    h('div.backup-now', null, now, h('small.muted', null, L('Último backup: {0}', last)), s.lastError ? h('small.err', null, s.lastError) : null));
  if (r.backups.length) {
    box.append(h('div.set-group-title', null, L('Backups na pasta')), h('div.backup-list', null, r.backups.map((b) => h('div.backup-row', null,
      ic('archive'), h('div.br-main', null, h('b', null, b.file), h('small.muted', null, `${fmtSize(b.size)} · ${new Date(b.mtime * 1000).toLocaleString(LOCALE, { dateStyle: 'short', timeStyle: 'short' })}`)),
      h('button.btn.sm', { type: 'button', onclick: async () => {
        if (!(await confirmBox(L('Restaurar {0}? As conversas, personalidades, prompts e configurações voltam para como estavam nesse backup. Antes, o studio guarda uma cópia do estado atual em dados\\backups.', b.file), L('Restaurar'), true))) return;
        try {
          await uiFlush();
          const x = await api('/api/backup/restore', { file: b.file });
          toast(L('Restaurado ({0} arquivos). Recarregando...', x.restored));
          setTimeout(() => location.reload(), 900);
        } catch (e) { toast(e.message, 'err'); }
      } }, L('Restaurar'))))));
  }
}

/* ------------------------------------------------------------ isolamento (Linux no WSL) */
let SANDBOX_POLL = 0;
async function drawSandbox(box) {
  let r;
  try { r = await api('/api/sandbox'); } catch (e) { box.innerHTML = ''; box.append(h('div.err', null, e.message)); return; }
  if (!box.isConnected && box.dataset.drawn) return;
  box.dataset.drawn = '1';
  box.innerHTML = '';
  const set = async (patch) => { try { await api('/api/sandbox/settings', patch); drawSandbox(box); } catch (e) { toast(e.message, 'err'); } };
  const job = r.job || {};
  clearTimeout(SANDBOX_POLL);
  if (job.running) SANDBOX_POLL = setTimeout(() => { if (box.isConnected) drawSandbox(box); }, 2000);
  const tcard = (title, desc, checked, onchange, disabled) => {
    const cb = h('input', { type: 'checkbox', checked, disabled: !!disabled });
    cb.addEventListener('change', () => onchange(cb.checked));
    return h('label.tcard', null, h('span.tc-main', null, h('span.tc-title', null, title), h('span.tc-desc', null, desc)), h('span.switch', null, cb, h('span')));
  };
  if (!r.windows) { box.append(h('p.muted', null, L('O isolamento usa o WSL2 e só existe no Windows.'))); return; }
  if (!r.wsl) {
    box.append(h('div.vid-warn', null, ic('alert'), h('div', null,
      h('b', null, L('O WSL2 não está instalado.')), ' ',
      L('Abra o PowerShell como administrador, rode o comando abaixo e reinicie o PC. Depois volte aqui.'),
      h('pre.term', null, 'wsl --install --no-distribution'))));
    return;
  }
  const steps = h('div.sb-state', null,
    h('div.sb-line', null, ic('check'), L('WSL: {0}', r.wslVersion || L('instalado'))),
    h('div.sb-line', null, r.ready ? ic('check') : ic('x'), r.ready ? L('Linux base pronto: um arquivo ({0}, {1}), não uma distro do WSL. Cada pasta ganha a sua distro a partir dele no primeiro comando.', r.basePath, fmtSize(r.baseSize)) : L('Linux base ainda não preparado')));
  const distro = h('select.select', null, (r.distros_available || []).map((d) => h('option', { value: d.id }, d.name)));
  distro.value = r.distro || 'alpine';
  distro.addEventListener('change', () => set({ distro: distro.value }));
  const sel = (r.distros_available || []).find((d) => d.id === distro.value);
  const apt = sel?.pm === 'apt';
  const differs = r.ready && (r.baseDistro || 'alpine') !== distro.value;
  const pkgs = h('input.input.mono', { value: r.packages || '', placeholder: distro.value === 'kali-linux' ? L('ex.: kali-linux-headless (as ferramentas do Kali, alguns GB) nmap sqlmap') : apt ? L('ex.: build-essential default-jdk ffmpeg') : L('ex.: gcc g++ make openjdk17 dotnet8-sdk') });
  pkgs.addEventListener('change', () => set({ packages: pkgs.value }));
  const prep = h('button.btn' + (r.ready ? '' : '.primary'), { type: 'button', disabled: job.running, onclick: async () => {
    if (r.ready && !(await confirmBox(L('Preparar de novo o Linux base? As pastas que já têm o Linux delas continuam com o antigo; para usar o novo, apague-as abaixo.'), L('Preparar')))) return;
    try { await api('/api/sandbox/prepare', {}); drawSandbox(box); } catch (e) { toast(e.message, 'err'); }
  } }, ic('download'), r.ready ? L('Preparar de novo') : L('Preparar (baixa ~150 MB)'));
  box.append(...[
    steps,
    job.running ? h('div.sb-job', null, h('span.spin', { html: svg('loader') }), h('span', null, job.step)) : null,
    !job.running && job.error ? h('div.err.small', null, L('A preparação falhou: {0}', job.error)) : null,
    h('div.field', null, h('label', null, L('Distribuição')), distro,
      h('small', null, distro.value === 'alpine' ? L('Alpine: a mais leve (~150 MB com os comandos).') : distro.value === 'kali-linux' ? L('Kali Linux: base Debian com os repositórios do Kali; as ferramentas de segurança vêm pelos pacotes (ex.: kali-linux-headless).') : L('{0}: maior (algumas centenas de MB), com apt e os pacotes do Debian/Ubuntu.', sel?.name || distro.value)),
      differs ? h('small.err', null, L('A base pronta é {0}. Clique em Preparar de novo para usar {1}; as pastas que já têm Linux continuam com o antigo até você apagá-las.', (r.distros_available || []).find((d) => d.id === r.baseDistro)?.name || r.baseDistro, sel?.name || distro.value)) : null),
    h('div.field', null, h('label', null, L('Pacotes a mais na preparação')), pkgs,
      h('small', null, apt ? L('Já vêm: {0}. Nomes do apt (packages.debian.org, packages.ubuntu.com, pkg.kali.org).', r.aptPackages) : L('Já vêm: {0}. Os nomes são os do Alpine (pkgs.alpinelinux.org).', r.defaultPackages))),
    h('div.backup-now', null, prep),
    tcard(L('Rodar os comandos dos agentes no Linux isolado'), L('Cada pasta de trabalho ganha o Linux dela na primeira vez que um comando roda (alguns segundos). O agente passa a usar comandos Linux, e a pasta aparece como /workspace. As ferramentas de arquivo continuam como estão.'), r.enabled, (v) => set({ enabled: v }), !r.ready && !r.enabled),
    tcard(L('Sem internet nos comandos'), L('Os comandos não acessam a rede (nem o apk add). As APIs e o navegador do studio não mudam.'), r.noNet, (v) => set({ noNet: v }))].filter(Boolean));
  // pastas: as que têm Linux, as desligadas e a pasta de trabalho atual
  const key = (f) => String(f || '').replace(/[\\/]+$/, '').toLowerCase();
  const rows = new Map();
  for (const d of r.distros || []) rows.set(key(d.folder) || d.name, { folder: d.folder, name: d.name });
  for (const f of r.off || []) if (!rows.has(key(f))) rows.set(key(f), { folder: f });
  for (const f of [S.info.workspace, ...(S.projects || []).map((p) => p.dir)]) if (f && !rows.has(key(f))) rows.set(key(f), { folder: f });
  const offSet = new Set((r.off || []).map(key));
  if (rows.size) {
    box.append(h('div.set-group-title', null, L('Pastas de trabalho')), h('div.backup-list', null, [...rows.values()].map((d) => {
      const isOff = d.folder && offSet.has(key(d.folder));
      const sw = h('input', { type: 'checkbox', checked: !isOff, disabled: !d.folder, title: L('Isolamento nesta pasta') });
      sw.addEventListener('change', () => set({ folder: d.folder, off: !sw.checked }));
      return h('div.backup-row', null,
        ic('box'),
        h('div.br-main', null, h('b', null, d.folder || d.name),
          h('small.muted', null, isOff ? L('isolamento desligado: os comandos rodam no PowerShell') : d.name ? d.name : L('o Linux é criado no primeiro comando'))),
        d.name ? h('button.btn.sm', { type: 'button', onclick: () => sandboxPackages(d) }, ic('download'), L('Pacotes')) : null,
        d.name ? h('button.btn.sm', { type: 'button', onclick: async () => {
          if (!(await confirmBox(L('Apagar o Linux de {0}? O que foi instalado lá dentro se perde (a pasta de trabalho não muda). Ele é recriado no próximo comando.', d.folder || d.name), L('Apagar'), true))) return;
          try { await api('/api/sandbox/remove', { name: d.name }); drawSandbox(box); } catch (e) { toast(e.message, 'err'); }
        } }, L('Apagar')) : null,
        h('label.switch', { title: L('Isolamento nesta pasta') }, sw, h('span')));
    })));
  }
}

/** Pacotes do Linux de uma pasta: os pedidos (com remover) e a busca no Alpine (com instalar). */
async function sandboxPackages(d) {
  const list = h('div.pkg-list', null, h('div.muted', null, L('Carregando...')));
  const results = h('div.pkg-list');
  const log = h('pre.term.pkg-log', { hidden: true });
  const qIn = h('input.input', { type: 'search', placeholder: L('Procurar pacote (ex.: gcc, openjdk, ffmpeg)') });
  let busy = false;
  const run = async (add, del) => {
    if (busy) return; busy = true;
    log.hidden = false; log.textContent = (add.length ? 'apk add ' + add.join(' ') : 'apk del ' + del.join(' ')) + '\n' + L('rodando...');
    try { const x = await api('/api/sandbox/packages', { name: d.name, add, del }); log.textContent = x.log || 'ok'; toast(add.length ? L('Instalado: {0}', add.join(', ')) : L('Removido: {0}', del.join(', '))); await load(); }
    catch (e) { log.textContent += '\n' + e.message; toast(e.message, 'err'); }
    finally { busy = false; }
  };
  const load = async () => {
    try {
      const x = await api('/api/sandbox/packages', { name: d.name });
      list.innerHTML = '';
      list.append(h('small.muted', null, L('{0} pacotes instalados no total; estes foram pedidos (o resto são dependências):', x.installed)));
      list.append(h('div.pkg-chips', null, x.world.map((p) => h('span.pkg-chip', null, p, h('button.icon-btn.sm', { title: L('Remover {0}', p), 'aria-label': L('Remover {0}', p), html: svg('x'), onclick: async () => { if (await confirmBox(L('Remover {0} deste Linux?', p), L('Remover'), true)) run([], [p]); } })))));
    } catch (e) { list.innerHTML = ''; list.append(h('div.err', null, e.message)); }
  };
  let t = 0;
  qIn.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      const q = qIn.value.trim();
      results.innerHTML = '';
      if (q.length < 2) return;
      results.append(h('div.muted', null, L('Procurando...')));
      try {
        const x = await api('/api/sandbox/packages', { name: d.name, q });
        results.innerHTML = '';
        if (!x.items.length) results.append(h('div.muted', null, L('Nada encontrado (sem internet, o índice pode estar velho).')));
        for (const it of x.items) results.append(h('div.pkg-row', null, h('div.pr-main', null, h('b', null, it.name), h('small.muted', null, `${it.version} · ${it.desc}`)), h('button.btn.sm', { onclick: () => run([it.name], []) }, ic('plus'), L('Instalar'))));
      } catch (e) { results.innerHTML = ''; results.append(h('div.err', null, e.message)); }
    }, 350);
  });
  const m = modal({
    title: L('Pacotes · {0}', d.folder || d.name), wide: true,
    body: h('div.pkg-box', null, list, qIn, results, log),
    foot: [h('span.spacer'), h('button.btn', { onclick: () => m.close() }, L('Fechar'))],
  });
  load();
}

/* ---- workflows: scripts JS reutilizáveis (dados/workflows/<nome>.mjs) ---- */
function workflowsPage() {
  const list = h('div.sched-list');
  const draw = async () => {
    list.innerHTML = '';
    let w = [];
    try { w = (await api('/api/workflows')).workflows || []; } catch { /* sem servidor */ }
    if (!w.length) { list.append(h('div.muted.small', null, L('Nenhum workflow salvo. Um workflow é um script JS reutilizável que o modelo roda com run_workflow; peça numa conversa: "salve como workflow o que você acabou de fazer".'))); return; }
    for (const x of w) {
      list.append(h('div.sched-item', null,
        h('div.sched-main', null,
          h('div.sched-name', null, x.name),
          h('div.sched-sub.muted', null, [x.description, (x.params || []).length ? L('parâmetros: {0}', x.params.map((p) => p.name).join(', ')) : '', L('{0} linhas', x.lines)].filter(Boolean).join(' · '))),
        h('div.sched-acts', null,
          h('button.icon-btn.sm', { type: 'button', title: L('Editar'), 'aria-label': L('Editar'), html: svg('edit'), onclick: () => editWorkflow(x) }),
          h('button.icon-btn.sm', { type: 'button', title: L('Apagar'), 'aria-label': L('Apagar'), html: svg('trash'), onclick: async () => {
            if (!(await confirmBox(L('Apagar o workflow "{0}"?', x.name), L('Apagar'), true))) return;
            try { await api('/api/workflows/delete', { name: x.name }); draw(); } catch (e) { toast(e.message, 'err'); }
          } }))));
    }
  };
  const editWorkflow = async (x) => {
    // a lista vem sem o texto (fica leve): busca o arquivo inteiro antes de abrir o editor
    if (x && x.text == null) {
      try { x = { ...x, ...(await api('/api/workflows/get', { name: x.name })) }; } catch (e) { toast(e.message, 'err'); return; }
    }
    const name = h('input.input', { value: x?.name || '', placeholder: 'meu-workflow' });
    const ta = h('textarea.textarea', { rows: 16, spellcheck: 'false' }, x ? x.text : "---\nname: meu-workflow\ndescription: O que ele faz\nparams:\n  pasta: Pasta onde trabalhar\n---\nconst { entries } = JSON.parse(await tool('list_directory', { path: params.pasta }));\nreturn entries.length + ' itens';");
    let m;
    m = modal({ title: x ? L('Editar workflow') : L('Novo workflow'), wide: true, body: h('div', null, h('div.field', null, h('label', null, L('Nome')), name), h('div.field', null, h('label', null, L('Arquivo (frontmatter e corpo)')), ta)), foot: [
      h('button.btn', { onclick: () => m.close() }, L('Fechar')),
      h('button.btn.primary', { onclick: async () => {
        try { await api('/api/workflows', { name: name.value.trim(), text: ta.value }); m.close(); draw(); toast(L('Workflow salvo.')); } catch (e) { toast(e.message, 'err'); }
      } }, L('Salvar')),
    ] });
  };
  draw();
  return [h('div.page-actions', null, h('button.btn.primary', { type: 'button', onclick: () => editWorkflow(null) }, ic('plus'), L('Novo workflow'))), list,
    h('small.muted', null, L('O corpo roda no mesmo worker do execute_code: `await tool(nome, args)`, `console.log` e `return`. Só JavaScript (sem Node/Python). O modelo cria e edita com save_workflow.'))];
}
