/* llama studio - página Coordenação (ícone próprio na barra da esquerda): todas as coordenações, ativas e
   passadas, com o painel da equipe da escolhida ao lado, e um botão para começar uma nova. */
'use strict';

/* Tela "manager": todas as coordenações e metas, de todos os projetos, num lugar só (as que trabalham primeiro). */
function teamBusy(c) {
  return !!(running(c) || c.bg || c.goal?.checking || (c.agents || []).some(a => AGENT_LIVE.has(agentState(agentConv(a.id)))));
}

function coordConvs() {
  const act = (c) => (c.orch ? c.orch.status === 'active' : c.coord ? c.coord.status === 'active' : c.goal?.status === 'active');
  const at = (c) => (c.orch?.at || c.coord?.at || c.goal?.at || 0);
  const rank = (c) => (act(c) ? (teamBusy(c) ? 0 : 1) : 2);
  return S.convs.filter((c) => (c.orch || c.coord || c.goal) && !c.agentOf && coordArchived(c) === !!S.coordArch).sort((a, b) => rank(a) - rank(b) || at(b) - at(a));
}

/** Arquivada: some da lista principal (fica em "Arquivadas"). Voltando a trabalhar, reaparece sozinha. */
function coordArchived(c) {
  return !!c.coordArchived && !teamBusy(c);
}

function coordArchive(c, on) {
  if (on && teamBusy(c)) return;
  if (on) c.coordArchived = Date.now(); else delete c.coordArchived;
  saveConvs();
  S.coordSel = null;
  renderCoordPage();
  toast(on ? L('Arquivada. Ela fica em Arquivadas, embaixo da lista.') : L('Desarquivada.'));
}

function coordArchiveToggleData() {
  const count = S.convs.filter((conv) => (conv.orch || conv.coord || conv.goal) && coordArchived(conv)).length;
  if (!count && !S.coordArch) return [];
  return [coordinationAction('archives', S.coordArch ? L('Voltar para as ativas') : L('Arquivadas ({0})', count),
    S.coordArch ? 'x' : 'archive', () => { S.coordArch = !S.coordArch; S.coordSel = null; renderCoordPage(); },
    { class: 'coord-arch-toggle' })];
}

function coordStateOf(c) {
  if (c.orch) return orchStateOf(c);
  if (!c.coord) {
    const g = c.goal;
    if (g.status !== 'active') return g.status === 'done' ? ['end', L('alcançada')] : ['stop', L({ paused: 'pausada', stopped: 'parada', limit: 'limite de rodadas', stuck: 'sem progresso', review: 'para conferir' }[g.status] || 'parada')];
    return running(c) || c.bg ? ['run', L('trabalhando')] : ['idle', L('parada')];
  }
  if (c.coord.status !== 'active') {
    const g = c.goal?.status;
    return g === 'done' ? ['end', L('concluída')] : ['stop', L('parada')];
  }
  return running(c) || c.bg ? ['run', L('trabalhando')] : ['idle', L('parada')];
}

function drawCoordBadge() {
  if (navigation) navigation.badges.coord = S.convs.filter(c => !c.agentOf && (c.coord || c.orch || c.goal) && teamBusy(c)).length;
}
setInterval(drawCoordBadge, 3000);

let coordPageT = 0;
function coordPageSoon() { if (!coordPageT) coordPageT = setTimeout(() => { coordPageT = 0; renderCoordPage(); }, 400); }
// relógio dos cartões enquanto a escolhida trabalha
setInterval(() => { if (S.view === 'coord' && !document.hidden) { const c = S.convs.find((x) => x.id === S.coordSel); if (c && (running(c) || c.bg || (c.orch && (c.agents || []).some((a) => AGENT_LIVE.has(agentState(agentConv(a.id))))))) renderCoordPage(); } }, 1000);

let coordinationPage;
function renderCoordPage() {
  const host = $('#view-coord .page');
  if (!host) return;
  coordinationPage ||= window.StudioChat.mountCoordinationPage(host, {
    labels: liveLabels(() => ({
      title: L('Equipes e metas'), lead: '',
      newGoal: L('Nova meta'), search: L('Buscar objetivo ou projeto'), waiting: L('Aguardando'), noMatch: L('Nenhum resultado para este filtro.'),
      filters: [['all', L('Todas')], ['run', L('Executando')], ['wait', L('Aguardando')], ['end', L('Concluídas')], ['stop', L('Interrompidas')]],
      create: L('Nova orquestração'), noArchive: L('Nenhuma arquivada.'), empty: L('Nenhuma equipe ou meta ainda.'),
      hint: L('Use uma meta para trabalhar em rodadas ou uma orquestração para dividir o trabalho entre agentes.'),
    })),
    icons: { add: svg('plus'), team: svg('users') },
    actions: { create: orchNewDialog, goal: () => goalDialog(true), select: (id, scroll = true) => { S.coordSel = id; renderCoordPage(); if (scroll) narrowScrollTo('#view-coord .coord-main'); } },
  });
  drawCoordBadge();
  const list = coordConvs();
  const selected = list.find((conv) => conv.id === S.coordSel) || list[0];
  S.coordSel = selected?.id || null;
  Object.assign(coordinationPage, {
    items: list.map(c => {
      const row = c.orch ? orchRow(c) : coordinationRow(c);
      const waiting = [c, ...(c.agents || []).map(a => agentConv(a.id))].some(x => x?.messages.some(m => m.status === 'approval'));
      const project = S.projects?.find?.(p => p.id === c.projectId)?.name || '';
      return { ...row, project, waiting, filter: waiting || row.status === 'idle' ? 'wait' : row.status };
    }), selected: S.coordSel, archived: !!S.coordArch, archive: coordArchiveToggleData(),
    selectedActions: selected ? (selected.orch ? orchPageActions(selected) : coordinationPageActions(selected)) : [],
    orch: selected?.orch ? orchPaneData(selected) : null,
    goal: selected && !selected.orch && !selected.coord ? goalPaneData(selected) : null,
    board: selected?.coord && !selected.orch ? coordinationData(selected) : null,
  });
}

function teamFolder(conv) {
  return conv.privateWorkspace ? '' : basename(wsOf(conv) || '');
}

function coordinationRow(conv) {
  const { coord, goal } = conv;
  const folder = teamFolder(conv);
  const [status, statusLabel] = coordStateOf(conv);
  const tasks = coord?.tasks || conv.todos || [];
  const done = tasks.filter((item) => item.status === (coord ? 'feita' : 'done')).length;
  const working = coord ? tasks.filter((item) => item.status === 'rodando').length : 0;
  const items = coord ? [
    tasks.length ? L('{0} de {1} feitas', done, tasks.length) : L('montando o plano'),
    working ? L('{0} rodando', working) : '', folder, fmtStamp(coord.at),
  ] : [L('Meta'), goalRound(goal), tasks.length ? L('etapas {0}/{1}', done, tasks.length) : '', folder, fmtStamp(goal.at)];
  const goalIcon = 'target' in ICONS ? 'target' : 'flag' in ICONS ? 'flag' : 'check';
  return {
    id: conv.id, status, statusLabel, goal: !coord, title: coord?.text || goal?.text || conv.title,
    kind: coord ? L('Coordenação') : L('Meta'), icon: svg(coord ? 'users' : goalIcon),
    progress: (tasks.length ? Math.round(done * 100 / tasks.length) : 0) + '%',
    description: items.filter(Boolean).join(' · '),
  };
}

function coordinationPageActions(conv) {
  const active = conv.coord ? conv.coord.status === 'active' : conv.goal.status === 'active';
  const idle = !teamBusy(conv);
  const goalActive = conv.goal?.status === 'active';
  const actions = [coordinationAction('open', L('Abrir a conversa'), 'chat', () => {
    selectConv(conv.id);
    if (conv.coord) S.coordView = null;
    setView('chat');
  })];
  if (active && goalActive && !conv.coord && conv.bg?.state !== 'queued') {
    actions.push(coordinationAction('pause', L('Pausar'), 'clock', () => pauseGoal(conv)));
  }
  if (!active && idle && !conv.coord && conv.goal.status !== 'done') {
    actions.push(coordinationAction('adjust', L('Ajustar meta'), 'edit', () => adjustGoal(conv)));
  }
  if (active && goalActive) actions.push(coordinationAction('stop', L('Parar'), 'stop', () => {
    goalStopBtn(conv);
    if (!conv.coord) setTimeout(renderCoordPage, 600);
  }));
  if (!active && conv.goal && idle && conv.goal.status !== 'done') actions.push(coordinationAction('resume', conv.goal.max && conv.goal.round >= conv.goal.max ? L('Continuar por mais uma rodada') : L('Continuar'), 'play', () => {
    if (conv.coord) coordResume(conv);
    else { goalCommand(conv, '/meta continuar'); setTimeout(renderCoordPage, 500); }
  }));
  if (idle) {
    const archived = !!conv.coordArchived;
    actions.push(coordinationAction('archive', archived ? L('Desarquivar') : L('Arquivar'), 'archive', () => coordArchive(conv, !archived),
      { title: archived ? L('Volta para a lista principal') : L('Tira da lista principal; a conversa continua existindo') }));
  }
  return actions;
}

/** Retoma uma coordenação parada: volta o modo coordenador e manda a próxima rodada. */
function coordResume(c) {
  goalCommand(c, '/meta continuar');
  setTimeout(renderCoordPage, 500);
}

/** Começar uma coordenação sem decorar a sintaxe. */
function coordNewDialog() {
  const models = S.models.models;
  const current = convModel(null)?.id;
  const modelId = models.some((model) => model.id === current) ? current : models[0]?.id || '';
  formDialog({
    title: L('Nova coordenação'), submit: L('Começar'),
    values: { goal: '', modelId, check: '', rounds: '', isolate: S.settings.coordIsolate === true, approve: S.settings.coordApprove === true, here: false },
    fields: [
      { key: 'goal', label: L('Objetivo'), type: 'textarea', hint: L('O coordenador planeja e delega; quanto mais claro o critério de pronto, melhor.'),
        attrs: { rows: 4, required: true, placeholder: L('Ex.: Implementar o parser de BRES, renderizar a primeira malha e cobrir com testes') } },
      { key: 'modelId', label: L('Modelo do coordenador'), type: 'select', options: models.map((model) => [model.id, model.name || model.model]),
        hint: L('Ele só planeja, delega e lê relatórios: vale um modelo bom de raciocínio. Os trabalhadores usam a equipe de exploradores.') },
      { key: 'check', label: L('Comando de conferência'), hint: L('Precisa terminar sem erro para a coordenação contar como pronta.'),
        attrs: { placeholder: L('Opcional, ex.: cargo test') } },
      { key: 'rounds', label: L('Limite de rodadas'), type: 'number', attrs: { min: 0, max: 1000, placeholder: L('sem limite') } },
      { key: 'isolate', type: 'checkbox', label: L('Cada implementação numa cópia própria do repositório (git)') },
      { key: 'approve', type: 'checkbox', label: L('Só aplicar as mudanças na minha pasta depois que eu aprovar') },
      { key: 'here', type: 'checkbox', label: L('Rodar nesta tela (em vez de segundo plano)') },
    ],
    hint: L('Pasta: {0} · trabalhadores: a equipe de exploradores · revisor: a API do auditor.', S.ws?.path || ''),
    async save(values, close) {
      const text = values.goal.trim();
      if (!text) return false;
      const goal = {
        text, check: values.check.trim(), here: values.here,
        max: goalClamp(values.rounds === '' ? GOAL_MAX : Number(values.rounds)),
        isolate: values.isolate || values.approve, approve: values.approve,
      };
      close();
      const conversation = newConv();
      if (values.modelId) conversation.modelId = values.modelId;
      setView('chat'); selectConv(conversation.id);
      await submit(conversation, coordStart(conversation, goal));
      return true;
    },
  });
}

/** Painel de uma meta (sem equipe): objetivo, rodada, etapas, o que o juiz disse em cada rodada e a última fala. */
function goalPaneData(conv) {
  const goal = conv.goal;
  const [status, statusLabel] = coordStateOf(conv);
  const word = coordLastWord(conv);
  const otherIcon = 'clock';
  return {
    title: goal.text, status, statusLabel, icon: svg('target' in ICONS ? 'target' : 'flag' in ICONS ? 'flag' : 'check'),
    stats: [goalRound(goal), goal.check ? L('conferência: {0}', goal.check) : '', teamFolder(conv)].filter(Boolean),
    duration: coordDur(Math.max(0, (goal.endedAt || Date.now()) - goal.at - (goal.pausedMs || 0))),
    progress: L('{0} de {1} etapas concluídas', (conv.todos || []).filter(t => t.status === 'done').length, (conv.todos || []).length),
    checking: goal.checking ? L('Conferindo a meta...') : '',
    latest: goal.log?.at(-1)?.reason || '', verdict: L('Última avaliação'),
    why: goal.status === 'active' ? '' : goal.why, word: word ? md(clipText(word, 1200)) : '',
    wordTitle: L('Última fala'), tasksTitle: L('Etapas'), roundsTitle: L('Rodadas'),
    tasks: (conv.todos || []).map((task, index) => ({
      id: task.id ?? index, status: task.status, text: task.text,
      icon: svg(task.status === 'done' ? 'check' : goal.status === 'active' && task.status === 'in_progress' ? 'loader' : otherIcon, goal.status === 'active' && task.status === 'in_progress' ? 'spin' : ''),
    })),
    rounds: (goal.log || []).slice(-8).reverse().map((round, index) => ({
      id: round.t || index, title: L('rodada {0}', round.round), status: round.done && round.check !== false ? L('pronto') : round.unclear ? L('sem avaliação') : L('falta'),
      check: round.check == null ? '' : round.check ? L('conferência passou') : L('conferência falhou'), reason: round.reason,
    })),
  };
}
