/* llama studio - página Coordenação (ícone próprio na barra da esquerda): todas as coordenações, ativas e
   passadas, com o painel da equipe da escolhida ao lado, e um botão para começar uma nova. */
'use strict';

/* Tela "manager": todas as coordenações e metas, de todos os projetos, num lugar só (as que trabalham primeiro). */
function coordConvs() {
  const act = (c) => (c.coord ? c.coord.status === 'active' : c.goal?.status === 'active');
  const at = (c) => (c.coord?.at || c.goal?.at || 0);
  const rank = (c) => (act(c) ? (running(c) || c.bg ? 0 : 1) : 2);
  return S.convs.filter((c) => (c.coord || c.goal) && coordArchived(c) === !!S.coordArch).sort((a, b) => rank(a) - rank(b) || at(b) - at(a));
}

/** Arquivada: some da lista principal (fica em "Arquivadas"). Voltando a trabalhar, reaparece sozinha. */
function coordArchived(c) {
  return !!c.coordArchived && !running(c) && !c.bg;
}

function coordArchive(c, on) {
  if (on) c.coordArchived = Date.now(); else delete c.coordArchived;
  saveConvs();
  S.coordSel = null;
  renderCoordPage();
  toast(on ? L('Arquivada. Ela fica em Arquivadas, embaixo da lista.') : L('Desarquivada.'));
}

function coordArchiveToggleData() {
  const count = S.convs.filter((conv) => (conv.coord || conv.goal) && coordArchived(conv)).length;
  if (!count && !S.coordArch) return [];
  return [coordinationAction('archives', S.coordArch ? L('Voltar para as ativas') : L('Arquivadas ({0})', count),
    S.coordArch ? 'x' : 'archive', () => { S.coordArch = !S.coordArch; S.coordSel = null; renderCoordPage(); },
    { class: 'coord-arch-toggle' })];
}

function coordStateOf(c) {
  if (!c.coord) {
    const g = c.goal;
    if (g.status !== 'active') return g.status === 'done' ? ['end', L('alcançada')] : ['stop', L({ stopped: 'parada', limit: 'limite de rodadas', stuck: 'sem progresso', review: 'para conferir' }[g.status] || 'parada')];
    return running(c) || c.bg ? ['run', L('trabalhando')] : ['idle', L('parada')];
  }
  if (c.coord.status !== 'active') {
    const g = c.goal?.status;
    return g === 'done' ? ['end', L('concluída')] : ['stop', L('parada')];
  }
  return running(c) || c.bg ? ['run', L('trabalhando')] : ['idle', L('parada')];
}

function drawCoordBadge() {
  if (navigation) navigation.badges.coord = S.convs.filter((c) => c.coord?.status === 'active' && (running(c) || c.bg)).length;
}
setInterval(drawCoordBadge, 3000);

let coordPageT = 0;
function coordPageSoon() { if (!coordPageT) coordPageT = setTimeout(() => { coordPageT = 0; renderCoordPage(); }, 400); }
// relógio dos cartões enquanto a escolhida trabalha
setInterval(() => { if (S.view === 'coord' && !document.hidden) { const c = S.convs.find((x) => x.id === S.coordSel); if (c && (running(c) || c.bg)) renderCoordPage(); } }, 1000);

let coordinationPage;
function renderCoordPage() {
  const host = $('#view-coord .page');
  if (!host) return;
  coordinationPage ||= window.StudioChat.mountCoordinationPage(host, {
    labels: {
      title: L('Equipes e metas'), lead: L('Tudo que trabalha sozinho, de todos os projetos: coordenações (um coordenador divide o objetivo e cada trabalhador faz uma parte, com revisão) e metas (/meta). As que estão rodando aparecem primeiro.'),
      create: L('Nova coordenação'), noArchive: L('Nenhuma arquivada.'), empty: L('Nenhuma coordenação ainda.'),
      hint: L('Comece uma aqui ou escreva /coordenar <objetivo> numa conversa.'),
    },
    icons: { add: svg('plus'), team: svg('users') },
    actions: { create: coordNewDialog, select: (id) => { S.coordSel = id; renderCoordPage(); narrowScrollTo('#view-coord .coord-main'); } },
  });
  drawCoordBadge();
  const list = coordConvs();
  const selected = list.find((conv) => conv.id === S.coordSel) || list[0];
  S.coordSel = selected?.id || null;
  Object.assign(coordinationPage, {
    items: list.map(coordinationRow), selected: S.coordSel, archived: !!S.coordArch, archive: coordArchiveToggleData(),
    selectedActions: selected ? coordinationPageActions(selected) : [],
    goal: selected && !selected.coord ? goalPaneData(selected) : null,
    board: selected?.coord ? coordinationData(selected) : null,
  });
}

function coordinationRow(conv) {
  const { coord, goal } = conv;
  const folder = basename(wsOf(conv) || '');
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
  const idle = !running(conv) && !conv.bg;
  const goalActive = conv.goal?.status === 'active';
  const actions = [coordinationAction('open', L('Abrir a conversa'), 'chat', () => {
    selectConv(conv.id);
    if (conv.coord) S.coordView = null;
    setView('chat');
  })];
  if (active && goalActive) actions.push(coordinationAction('stop', L('Parar'), 'stop', () => {
    goalStopBtn(conv);
    if (!conv.coord) setTimeout(renderCoordPage, 600);
  }));
  if (!active && conv.goal && idle) actions.push(coordinationAction('resume', L('Continuar'), 'play', () => {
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
  const goal = h('textarea.textarea', { rows: 4, placeholder: L('Ex.: Implementar o parser de BRES, renderizar a primeira malha e cobrir com testes') });
  const check = h('input.input', { placeholder: L('Opcional, ex.: cargo test') });
  const rounds = h('input.input', { type: 'number', min: 0, max: 1000, placeholder: L('sem limite'), style: { maxWidth: '110px' } });
  const iso = h('input', { type: 'checkbox', checked: S.settings.coordIsolate === true });
  const appr = h('input', { type: 'checkbox', checked: S.settings.coordApprove === true });
  const here = h('input', { type: 'checkbox' });
  // quem coordena: o modelo da conversa nova (escolha um bom de planejamento; ele só planeja e lê relatórios)
  const def = convModel(null)?.id;
  const model = h('select.input', null, ...S.models.models.map((x) => h('option', { value: x.id, selected: x.id === def }, x.name || x.model)));
  const row = (label, el, hint) => h('div.field', null, h('label', null, label), el, hint ? h('small', null, hint) : null);
  const m = modal({
    title: L('Nova coordenação'),
    body: h('div.form', null,
      row(L('Objetivo'), goal, L('O coordenador planeja e delega; quanto mais claro o critério de pronto, melhor.')),
      row(L('Modelo do coordenador'), model, L('Ele só planeja, delega e lê relatórios: vale um modelo bom de raciocínio. Os trabalhadores usam a equipe de exploradores.')),
      row(L('Comando de conferência'), check, L('Precisa terminar sem erro para a coordenação contar como pronta.')),
      row(L('Limite de rodadas'), rounds),
      h('label.kb-on', null, iso, h('span', null, L('Cada implementação numa cópia própria do repositório (git)'))),
      h('label.kb-on', null, appr, h('span', null, L('Só aplicar as mudanças na minha pasta depois que eu aprovar'))),
      h('label.kb-on', null, here, h('span', null, L('Rodar nesta tela (em vez de segundo plano)'))),
      h('p.muted.small', null, L('Pasta: {0} · trabalhadores: a equipe de exploradores · revisor: a API do auditor.', S.ws?.path || ''))),
    foot: [
      h('button.btn', { type: 'button', onclick: () => m.close() }, L('Cancelar')),
      h('button.btn.primary', { type: 'button', onclick: async () => {
        const text = goal.value.trim();
        if (!text) { goal.focus(); return; }
        m.close();
        const c = newConv();
        if (model.value) c.modelId = model.value;
        setView('chat'); selectConv(c.id);
        const g = { text, check: check.value.trim(), here: here.checked, max: goalClamp(rounds.value === '' ? GOAL_MAX : Number(rounds.value)), isolate: iso.checked || appr.checked, approve: appr.checked };
        const item = coordStart(c, g);
        await submit(c, item);
      } }, L('Começar')),
    ],
  });
  setTimeout(() => goal.focus(), 30);
}

/** Painel de uma meta (sem equipe): objetivo, rodada, etapas, o que o juiz disse em cada rodada e a última fala. */
function goalPaneData(conv) {
  const goal = conv.goal;
  const [status, statusLabel] = coordStateOf(conv);
  const word = coordLastWord(conv);
  const otherIcon = 'circle' in ICONS ? 'circle' : 'dot' in ICONS ? 'dot' : 'check';
  return {
    title: goal.text, status, statusLabel, icon: svg('target' in ICONS ? 'target' : 'flag' in ICONS ? 'flag' : 'check'),
    stats: [goalRound(goal), goal.check ? L('conferência: {0}', goal.check) : '', basename(wsOf(conv) || '')].filter(Boolean),
    duration: coordDur((goal.endedAt || Date.now()) - goal.at),
    why: goal.status === 'active' ? '' : goal.why, word: word ? md(clipText(word, 1200)) : '',
    wordTitle: L('Última fala'), tasksTitle: L('Etapas'), roundsTitle: L('Rodadas'),
    tasks: (conv.todos || []).map((task, index) => ({
      id: task.id ?? index, status: task.status, text: task.text,
      icon: svg(task.status === 'done' ? 'check' : task.status === 'in_progress' ? 'loader' : otherIcon, task.status === 'in_progress' ? 'spin' : ''),
    })),
    rounds: (goal.log || []).slice(-8).reverse().map((round) => ({
      id: round.round, title: L('rodada {0}', round.round), status: round.done ? L('pronto') : round.unclear ? L('sem avaliação') : L('falta'),
      check: round.check == null ? '' : round.check ? L('conferência passou') : L('conferência falhou'), reason: round.reason,
    })),
  };
}
