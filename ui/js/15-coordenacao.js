/* llama studio - página Coordenação (ícone próprio na barra da esquerda): todas as coordenações, ativas e
   passadas, com o painel da equipe da escolhida ao lado, e um botão para começar uma nova. */
'use strict';

/* Tela "manager": todas as coordenações e metas, de todos os projetos, num lugar só (as que trabalham primeiro). */
function teamBusy(c) {
  return !!(running(c) || c.bg || c.goal?.checking || (c.agents || []).some(a => AGENT_LIVE.has(agentState(agentConv(a.id)))));
}

/** Equipe de conversa (etapa 5): uma conversa comum com quadro de equipe (team_board), sem orquestração nem meta. */
function teamOnly(c) { return !!c.team?.board?.length && !c.orch && !c.coord && !c.goal; }

function coordConvs() {
  const act = (c) => (c.orch ? c.orch.status === 'active' : c.coord ? c.coord.status === 'active' : c.goal ? c.goal.status === 'active' : teamBusy(c) || c.team.board.some((t) => t.status !== 'done'));
  const at = (c) => (c.orch?.at || c.coord?.at || c.goal?.at || c.team?.ts || 0);
  const rank = (c) => (act(c) ? (teamBusy(c) ? 0 : 1) : 2);
  return S.convs.filter((c) => (c.orch || c.coord || c.goal || teamOnly(c)) && !c.agentOf && coordArchived(c) === !!S.coordArch).sort((a, b) => rank(a) - rank(b) || at(b) - at(a));
}

/** Linha da equipe de conversa na lista da tela Equipes. */
function teamRow(c) {
  const board = c.team.board;
  const done = board.filter((t) => t.status === 'done').length;
  const members = (c.agents || []).filter((a) => agentConv(a.id)?.agentOf?.team === c.id).length;
  const busy = teamBusy(c);
  const [status, statusLabel] = busy ? ['run', L('trabalhando')] : done === board.length ? ['end', L('concluída')] : ['idle', L('esperando')];
  const first = c.messages.find((m) => m.role === 'user' && !m.hidden)?.content || c.title;
  return {
    id: c.id, status, statusLabel, goal: false, title: String(first || c.title), kind: L('Equipe'), icon: svg('users'),
    progress: Math.round(done * 100 / board.length) + '%',
    description: [L('{0} de {1} feitas', done, board.length), members ? L('{0} agente(s)', members) : '', teamFolder(c), fmtStamp(c.team.ts)].filter(Boolean).join(' · '),
  };
}
function teamPageActions(c) {
  return [coordinationAction('open', L('Abrir a conversa'), 'chat', () => { selectConv(c.id); setView('chat'); })];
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
function teamClock(task) {
  return task.at && task.status === 'active' ? { start: task.at + (task.pausedMs || 0), format: coordDur } : null;
}

// Os relógios são locais. Só reconstruir o painel quando o estado de trabalho mudar.
// Mensagens são rasas, por isso as transições de ferramenta também notificam explicitamente.
window.StudioChat.watchState(() => {
  if (S.view !== 'coord') return null;
  return S.convs.filter(c => c.goal || c.orch || c.coord || c.agentOf).map(c => [
    c.id, c.goal?.status, c.goal?.checking, c.goal?.round, c.orch?.status, c.orch?.ledger,
    c.orch?.board, c.orch?.mailLog, c.agents, c.agentOf, c.todos, c.bg?.state,
    running(c), S.waiting.has(c.id), c.messages.length, c.coordArchived,
  ]);
}, value => { if (value) coordPageSoon(); });
// O quadro legado calcula tempos na própria projeção.
setInterval(() => {
  if (S.view !== 'coord' || document.hidden) return;
  const selected = agentConv(S.coordSel);
  if (selected?.coord && !selected.orch && teamBusy(selected)) coordPageSoon();
}, 1000);

let coordinationPage;
function renderCoordPage() {
  const host = $('#view-coord .page');
  if (!host || S.view !== 'coord') return;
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
      const row = c.orch ? orchRow(c) : teamOnly(c) ? teamRow(c) : coordinationRow(c);
      const waiting = [c, ...(c.agents || []).map(a => agentConv(a.id))].some(x => x && (S.waiting.has(x.id) || (x.bg || running(x)) && x.messages.some(m => m.status === 'approval')));
      const project = S.projects.find(p => p.id === c.projectId)?.name || '';
      return { ...row, shortTitle: teamTitle(c, row.title), project, waiting, filter: waiting || row.status === 'idle' ? 'wait' : row.status };
    }), selected: S.coordSel, archived: !!S.coordArch, archive: coordArchiveToggleData(),
    selectedActions: selected ? (selected.orch ? orchPageActions(selected) : teamOnly(selected) ? teamPageActions(selected) : coordinationPageActions(selected)) : [],
    orch: selected?.orch ? orchPaneData(selected) : null,
    goal: selected && !selected.orch && !selected.coord && selected.goal ? goalPaneData(selected) : null,
    // equipe de conversa: o mesmo quadro da conversa, lido na hora (o getter acompanha conv.team pela reatividade)
    team: selected && teamOnly(selected) ? { get model() { return teamBoardModelFor(selected); }, icons: { list: svg('list'), down: svg('down'), check: svg('check') } } : null,
    board: selected?.coord && !selected.orch ? coordinationData(selected) : null,
  });
}

// Só a apresentação é abreviada. Busca, retomada e avaliação usam o texto original.
function teamTitle(conv, objective) {
  const raw = String(objective || conv.title || '').trim();
  const clean = value => value.replace(/^#{1,6}\s+/, '').replace(/\*\*|__|\x60/g, '').replace(/\s+/g, ' ').trim();
  const first = clean(raw.split(/\n|\s+#{1,6}\s+/, 1)[0]);
  if (first && first.length <= 80) return first;
  const named = first.match(/\b(?:chamad[oa]|intitulad[oa]|named|called)\s+["“«']([^"”»'\n]{2,60})["”»']/iu);
  if (named) return named[1];
  const title = clean(String(conv.title || ''));
  if (conv.titled && title && title.length <= 80 && title !== L('Nova tarefa')) return title;
  const sentence = first.split(/(?<=[.!?。！？])(?:\s+|(?=[\u3400-\u9fff]))/, 1)[0] || clean(raw);
  const chars = Array.from(sentence);
  if (chars.length <= 80) return sentence;
  const part = chars.slice(0, 76).join('');
  const boundary = part.lastIndexOf(' ');
  return (boundary > 45 ? part.slice(0, boundary) : part).trimEnd() + '…';
}

function teamObjective(conv, raw) {
  const title = teamTitle(conv, raw);
  return { title, objective: raw && raw !== title ? raw : '', expandLabel: L('Ver objetivo completo'),
    collapseLabel: L('Ocultar objetivo'), sourceLabel: L('Texto original'), formattedLabel: L('Formatado'),
    formatObjective: text => {
      try { return mdParse(text, true); } catch { return mdPlain(text); }
    } };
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
  if (teamReplanAvailable(conv)) {
    actions.push(coordinationAction('replan', L('Replanejar'), 'refresh', () => showTeamReplan(conv)));
    if (replanLimit(conv)) actions.push(coordinationAction('adjust', L('Ajustar meta'), 'edit', () => adjustGoal(conv)));
  }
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
    budget: budgetLabel(conv), ...teamObjective(conv, goal.text), status, statusLabel, icon: svg('target' in ICONS ? 'target' : 'flag' in ICONS ? 'flag' : 'check'),
    stats: [goalRound(goal), goal.check ? L('conferência: {0}', goal.check) : '', teamFolder(conv)].filter(Boolean),
    clock: teamClock(goal),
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


// Limites cumulativos por tarefa. O uso informado pelo modelo chega ao fim de cada pedido.
function taskBudget(values) {
  return { minutes: Math.max(0, Math.floor(+values.minutes || 0)), tokens: Math.max(0, Math.floor(+values.tokens || 0)),
    agentLimit: Math.min(200, Math.max(0, Math.floor(+values.agentLimit || 0))) };
}
function budgetFields(team) {
  return [
    { key: 'minutes', label: L('Tempo máximo em minutos'), type: 'number', attrs: { min: 0 }, hint: L('0 = sem limite') },
    { key: 'tokens', label: L('Limite de tokens'), type: 'number', attrs: { min: 0 },
      hint: L('Conferido entre pedidos com o uso informado pelos modelos. Use 0 para não limitar.') },
    ...(team ? [{ key: 'agentLimit', label: L('Máximo de agentes de trabalho'), type: 'number', attrs: { min: 1, max: 200 } }] : []),
  ];
}
function teamBudgetDialog(conv) {
  const o = conv.orch;
  formDialog({ title: L('Limites'), values: { ...taskBudget(o), agentLimit: orchMaxAgents(conv) }, fields: budgetFields(true),
    save(values, close) {
      if (conv.orch !== o || conv.bg || running(conv)) return false;
      Object.assign(o, taskBudget(values)); saveConvs(); close(); renderCoordPage(); return true;
    } });
}
function teamUsage(c) {
  const task = c.orch && c.goal?.status !== 'active' ? c.orch : c.goal || c.orch;
  const elapsed = Math.max(0, (task.endedAt || Date.now()) - task.at - (task.pausedMs || 0));
  const tokens = task.tokens ? teamTokens(c, task.startIndex || 0) + (c.agents || []).reduce((sum, a) => sum + teamTokens(agentConv(a.id)), 0) : 0;
  return { elapsed, tokens };
}
function budgetLabel(c) {
  const task = c.orch || c.goal;
  const usage = teamUsage(c);
  return [task.minutes ? L('Limite de {0} min', task.minutes) : '', task.tokens ? L('{0} de {1} tokens', usage.tokens, task.tokens) : ''].filter(Boolean).join(' · ');
}
function enforceTeamBudget(c) {
  const task = c.orch?.status === 'active' ? c.orch : c.goal;
  if (task?.status !== 'active' || (!task.minutes && !task.tokens)) return false;
  const { elapsed, tokens } = teamUsage(c);
  if (!(task.minutes && elapsed >= task.minutes * 60000) && !(task.tokens && tokens >= task.tokens)) return false;
  const why = L('Limite de execução atingido. Ajuste os limites para continuar.');
  if (task === c.orch) pauseTeam(c, why);
  else goalEnd(c, 'paused', why);
  return true;
}
function pauseTeam(c, why = L('Pausada por você.')) {
  if (c.orch?.status !== 'active') return;
  if (c.bg && !EXECUTOR) return api('/api/jobs/answer', { coordAct: { conv: c.id, action: 'pauseTeam', why } }).catch(e => toast(e.message, 'err'));
  Object.assign(c.orch, { status: 'paused', endedAt: Date.now(), why });
  orchEvent(c, 'pause', why);
  if (running(c)) stop(c);
  const job = EXEC.running.get(c.id);
  if (job) job.stopped = true;
  runAgentStop({ conv: c }, {}).catch(e => toast(e.message, 'err'));
  saveConvs(); coordPageSoon();
}

function agentControls(parent, a) {
  const child = agentConv(a.id);
  if (!child || parent.orch.status !== 'active' || a.isoDone || (a.reviewer && !a.reviewed) || child.agentOf?.review) return [];
  const state = agentState(child);
  const live = AGENT_LIVE.has(state);
  const actions = [];
  if (state !== 'queued') actions.push(coordinationAction('send', live ? L('Orientar') : L('Repetir'), 'chat', () => {
    const models = S.models.models || [];
    formDialog({
      title: a.name, submit: live ? L('Enviar') : L('Repetir'),
      values: { message: live ? '' : L('Repita a tarefa original, confira o resultado e entregue um novo relatório.'), model: child.modelId || '' },
      fields: [
        { key: 'message', label: L('Orientação'), type: 'textarea', attrs: { required: true, rows: 3 } },
        ...(!live ? [{ key: 'model', label: L('Modelo'), type: 'select', options: [['', L('Padrão')], ...models.map(m => [m.id, m.name || m.model])] }] : []),
      ],
      async save(values, close) {
        if (!values.message.trim() || agentConv(a.id) !== child || parent.orch.status !== 'active' || agentState(child) !== state || a.isoDone) throw new Error(L('O estado mudou. Abra o agente novamente.'));
        if (!live) {
          const busy = (parent.agents || []).filter(other => AGENT_LIVE.has(agentState(agentConv(other.id))));
          if (busy.length >= orchMaxLive() || (!a.iso && busy.some(other => !other.iso && (a.files || []).some(path => other.files?.some(f => agentPathHit(path, f)))))) {
            throw new Error(L('Espere os agentes que estão usando os mesmos recursos.'));
          }
        }
        if (!live) child.modelId = values.model || null;
        const r = await runAgentSend({ conv: parent }, { id: a.id, message: values.message.trim() });
        if (r.isError) throw new Error(r.content);
        close(); toast(r.content); coordPageSoon(); return true;
      },
    });
  }));
  if (live) actions.push(coordinationAction('stop', L('Parar'), 'stop', async () => {
    await runAgentStop({ conv: parent }, { id: a.id }); coordPageSoon();
  }));
  return actions;
}

function approvalQueue(parent) {
  const requests = [];
  for (const child of [parent, ...(parent.agents || []).map(a => agentConv(a.id))]) {
    if (!child || (!child.bg && !S.approvals.size)) continue;
    for (const m of child.messages) {
      if (m.role !== 'tool' || m.status !== 'approval') continue;
      const id = m.tool_call_id;
      const tc = child.messages.findLast(x => x.tool_calls?.some(t => t.id === id))?.tool_calls.find(t => t.id === id);
      if (!tc || !id || (!S.approvals.has(id) && !child.bg)) continue;
      const local = S.approvals.get(id);
      if (local && S.convs.some(other => other !== child && other.messages.some(t => t.status === 'approval' && t.tool_call_id === id))) continue;
      const args = tc.function.arguments;
      const answer = async decision => {
        if (tc.function.arguments !== args || S.approvals.get(id) !== local) return;
        if (agentConv(child.id) !== child || m.status !== 'approval' || !child.messages.includes(m)) return;
        const fn = S.approvals.get(id);
        if (fn) { S.approvals.delete(id); fn(decision); }
        else if (child.bg) await api('/api/jobs/answer', { id, a: decision });
        coordPageSoon();
      };
      requests.push({ key: child.id + ':' + id, name: child.agentOf?.name || child.title, tool: tc.function.name,
        args: tc.function.arguments, workspace: wsOf(child), risk: m.audit?.reason || '', actions: [
          coordinationAction('deny', L('Negar'), 'x', () => answer('deny')),
          coordinationAction('allow', L('Permitir uma vez'), 'check', () => answer('allow')),
        ] });
    }
  }
  return requests;
}

// Replanejamento assistido. Apenas prepara o próximo plano, sem iniciar agentes.
function teamReplanAvailable(c) {
  const team = c.orch || c.coord;
  if (!team || team.status === 'active' || (c.orch && team.status === 'done') || teamBusy(c) || c._orchBusy || c._teamBusy) return false;
  return c.orch
    ? !(team.board || []).some(t => t.status === 'claimed') && ((team.board || []).some(t => t.status === 'blocked') ||
      (team.ledger?.plan || []).some(t => ['failed','blocked'].includes(t.status)))
    : c.goal && !['active','done'].includes(c.goal.status) &&
      team.tasks.some(t => ['falhou','reprovada','bloqueada'].includes(t.status));
}

function replanLimit(c) {
  const task = c.orch || c.goal;
  const usage = teamUsage(c);
  if ((task.minutes && usage.elapsed >= task.minutes * 60000) ||
      (task.tokens && usage.tokens >= task.tokens) ||
      (!c.orch && task.max && task.round >= task.max) ||
      (c.orch && (task.spawned || 0) >= orchMaxAgents(c))) {
    return L('Limite de execução atingido. Ajuste os limites para continuar.');
  }
  return '';
}

function teamReplanPreview(c) {
  const team = c.orch || c.coord;
  const groups = c.orch ? [['board', team.board || []], ['plan', team.ledger?.plan || []]] : [['coord', team.tasks]];
  const retry = [], kept = [], skipped = [];
  for (const [scope, tasks] of groups) {
    const done = t => ['done','feita'].includes(t.status);
    const queued = t => ['open','pending','fila'].includes(t.status);
    const failed = t => ['falhou','reprovada','failed','blocked','bloqueada'].includes(t.status);
    const title = t => '[' + t.id + '] ' + (t.title || t.text || t.id);
    const ready = new Set(tasks.filter(done).map(t => t.id));
    const used = new Set();
    const affected = new Set();
    const duplicates = new Set();
    for (const t of tasks) {
      if (used.has(t.id)) duplicates.add(t.id);
      used.add(t.id);
      if (done(t)) kept.push(title(t));
    }
    // Ordenação topológica. Ciclos, dependências ausentes e cancelamentos
    // nunca liberam seus dependentes. A fila independente fica como está.
    for (let pass = 0; pass < tasks.length; pass++) {
      let changed = false;
      for (const t of tasks) {
        const deps = t.deps || [];
        if (ready.has(t.id) || duplicates.has(t.id) || !deps.every(id => ready.has(id) && !duplicates.has(id))) continue;
        const key = scope + ':' + t.id;
        const attempt = (team.replans || []).filter(r => r.keys.includes(key)).length + 1;
        if (failed(t)) {
          if (t.pending || attempt > 2 || (t.status === 'bloqueada' && !deps.length)) continue;
          retry.push({ key, scope, id:t.id, title:title(t), deps, attempt,
            reason:clipText(t.why || t.result || t.review || '', 220) });
          affected.add(t.id);
        } else if (!queued(t)) continue;
        ready.add(t.id);
        changed = true;
      }
      if (!changed) break;
    }
    for (const t of tasks) if (failed(t) && !affected.has(t.id)) skipped.push(title(t));
  }
  const snapshot = JSON.stringify([team.status, groups, team.replans?.length]);
  return { retry, kept, skipped, snapshot };
}

function teamReplanNote(team) {
  const plan = team.replans?.at(-1);
  if (!plan) return '';
  return '\n' + L('Replanejamento: priorize {0}. Preserve as tarefas concluídas. Confira os efeitos das tentativas anteriores antes de repetir ações.', plan.keys.join(', '))
    + (plan.guidance ? '\n' + plan.guidance : '');
}

function showTeamReplan(c) {
  if (!teamReplanAvailable(c)) return;
  const team = c.orch || c.coord;
  const plan = teamReplanPreview(c);
  const stale = L('O plano mudou. Reabra o replanejamento para conferir.');
  const valid = () => S.convs.includes(c) && (c.orch || c.coord) === team && teamReplanAvailable(c) &&
    teamReplanPreview(c).snapshot === plan.snapshot;
  const labels = {
    retry:L('Voltam para a fila'), kept:L('Concluídas e preservadas'), skipped:L('Exigem revisão manual'),
    attempt:L('Tentativa'), deps:L('Depende de'), guidance:L('Orientação para a próxima tentativa (opcional)'),
    hint:L('Confira possíveis alterações da tentativa anterior. Aplicar atualiza o plano. Use Continuar para executar.'),
    manual:L('Confira dependências, cancelamentos ou o limite de duas retomadas por tarefa.'),
    apply:L('Aplicar plano'), cancel:L('Cancelar'),
  };
  modal({ title:L('Replanejar'), editor: {
    type:'teamReplan', labels, ...plan, limit:replanLimit(c), budget:budgetLabel(c),
    async apply(guidance, close) {
      if (!valid() || !plan.retry.length) return stale;
      if (replanLimit(c)) return replanLimit(c);
      const board = plan.retry.filter(t => t.scope === 'board');
      if (board.length) {
        const r = await teamApi(c.id, 'replan', { expected:team.board, ids:board.map(t => t.id) });
        if (!valid()) { if (c.orch === team) { team.board = r.tasks; saveConvs(); } return stale; }
        team.board = r.tasks;
      }
      const record = { at:Date.now(), keys:plan.retry.map(t => t.key), guidance:guidance.trim().slice(0, 800) };
      (team.replans ||= []).push(record);
      for (const item of plan.retry) {
        if (item.scope === 'coord') {
          const t = coordFind(c, item.id);
          t.status = 'fila';
          t.tries = 0;
          t.replanReason = item.reason;
          delete t.why;
        } else if (item.scope === 'plan') {
          const t = team.ledger.plan.find(t => t.id === item.id);
          t.status = 'pending';
          delete t.agent;
        }
      }
      const summary = L('Replanejamento aplicado. Na fila: {0}. Concluídas preservadas: {1}.', plan.retry.map(t => t.id).join(', '), plan.kept.length);
      if (c.orch) { orchSyncTodos(c); orchEvent(c, 'replan', summary); }
      else coordSyncTodos(c);
      c.messages.push({ role:'notice', icon:'refresh', content:summary, ts:Date.now() });
      saveConvs(); close(); scheduleRender(); renderCoordPage();
      toast(summary);
      return '';
    },
  } });
}
