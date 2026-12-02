/* llama studio - página Coordenação (ícone próprio na barra da esquerda): todas as coordenações, ativas e
   passadas, com o painel da equipe da escolhida ao lado, e um botão para começar uma nova. */
'use strict';

function coordConvs() {
  const rank = (c) => (c.coord.status === 'active' ? (running(c) || c.bg ? 0 : 1) : 2);
  return S.convs.filter((c) => c.coord).sort((a, b) => rank(a) - rank(b) || (b.coord.at || 0) - (a.coord.at || 0));
}

function coordStateOf(c) {
  if (c.coord.status !== 'active') {
    const g = c.goal?.status;
    return g === 'done' ? ['end', L('concluída')] : ['stop', L('parada')];
  }
  return running(c) || c.bg ? ['run', L('trabalhando')] : ['idle', L('parada')];
}

function drawCoordBadge() {
  const b = $('.nav-item[data-view="coord"]');
  if (!b) return;
  const n = S.convs.filter((c) => c.coord?.status === 'active' && (running(c) || c.bg)).length;
  let badge = b.querySelector('.nav-badge');
  if (!n) { badge?.remove(); return; }
  if (!badge) { badge = h('span.nav-badge'); b.append(badge); }
  badge.textContent = n;
}
setInterval(drawCoordBadge, 3000);

let coordPageT = 0;
function coordPageSoon() { if (!coordPageT) coordPageT = setTimeout(() => { coordPageT = 0; renderCoordPage(); }, 400); }
// relógio dos cartões enquanto a escolhida trabalha
setInterval(() => { if (S.view === 'coord' && !document.hidden) { const c = S.convs.find((x) => x.id === S.coordSel); if (c && (running(c) || c.bg)) renderCoordPage(); } }, 1000);

function renderCoordPage() {
  const page = $('#view-coord .page');
  if (!page) return;
  drawCoordBadge();
  const list = coordConvs();
  if (!S.coordSel || !list.some((c) => c.id === S.coordSel)) S.coordSel = list[0]?.id || null;
  if (!page.firstChild) {
    page.append(h('header.page-head', null,
      h('div', null, h('h1', null, L('Coordenação')), h('p.lead', null, L('Um coordenador divide o objetivo em tarefas e cada trabalhador faz uma, em paralelo, com revisão independente. Aqui ficam todas as coordenações e o andamento da equipe de cada uma.'))),
      h('div.page-actions', null, h('button.btn.primary', { type: 'button', onclick: coordNewDialog }, ic('plus'), L('Nova coordenação')))),
      h('div#coord-body.coord-body'));
  }
  const body = $('#coord-body');
  if (!list.length) {
    body.replaceChildren(h('div.coord-empty', null,
      h('span.cv-ico', { html: svg('users') }),
      h('p', null, L('Nenhuma coordenação ainda.')),
      h('p.muted.small', null, L('Comece uma aqui ou escreva /coordenar <objetivo> numa conversa.')),
      h('button.btn.primary', { type: 'button', onclick: coordNewDialog }, ic('plus'), L('Nova coordenação'))));
    return;
  }
  const side = h('div.coord-list', null, ...list.map((c) => {
    const ts = c.coord.tasks || [];
    const done = ts.filter((t) => t.status === 'feita').length;
    const [k, label] = coordStateOf(c);
    const runN = ts.filter((t) => t.status === 'rodando').length;
    return h('button.coord-item' + (c.id === S.coordSel ? '.on' : ''), { type: 'button', onclick: () => { S.coordSel = c.id; renderCoordPage(); } },
      h('div.ci-top', null, h('b', { title: c.coord.text }, c.coord.text || c.title), h('span.cv-state.' + k, null, label)),
      h('div.cv-bar', null, h('i', { style: { width: (ts.length ? Math.round(done * 100 / ts.length) : 0) + '%' } })),
      h('div.ci-sub', null, ts.length ? L('{0} de {1} feitas', done, ts.length) : L('montando o plano'), runN ? ' · ' + L('{0} rodando', runN) : '', ' · ', fmtStamp(c.coord.at)));
  }));
  const sel = list.find((c) => c.id === S.coordSel);
  const view = h('div.coord-view.coord-pane');
  const g = sel.goal;
  const acts = h('div.coord-acts', null,
    h('button.btn.sm', { type: 'button', onclick: () => { selectConv(sel.id); S.coordView = null; setView('chat'); } }, ic('chat'), L('Abrir a conversa')),
    sel.coord.status === 'active' && g?.status === 'active' ? h('button.btn.sm', { type: 'button', onclick: () => { goalStopBtn(sel); setTimeout(renderCoordPage, 600); } }, ic('stop'), L('Parar')) : null,
    sel.coord.status !== 'active' && g && !running(sel) && !sel.bg ? h('button.btn.sm', { type: 'button', onclick: () => coordResume(sel) }, ic('play'), L('Continuar')) : null);
  body.replaceChildren(side, h('div.coord-main', null, acts, view));
  drawCoordView(sel, view);
}

/** Retoma uma coordenação parada: volta o modo coordenador e manda a próxima rodada. */
function coordResume(c) {
  c.coord.status = 'active'; delete c.coord.endedAt;
  if (c.goal) { c.goal.status = 'active'; if (c.goal.max) c.goal.round = Math.min(c.goal.round, c.goal.max - 1); }
  saveConvs();
  submit(c, { ...goalNext(c, L('Retomada por você.'), ''), noBg: false, bg: true });
  setTimeout(renderCoordPage, 500);
}

/** Começar uma coordenação sem decorar a sintaxe. */
function coordNewDialog() {
  const goal = h('textarea.textarea', { rows: 4, placeholder: L('Ex.: Implementar o parser de BRES, renderizar a primeira malha e cobrir com testes') });
  const check = h('input.input', { placeholder: L('Opcional, ex.: cargo test') });
  const rounds = h('input.input', { type: 'number', min: 0, max: 1000, placeholder: L('sem limite'), style: { maxWidth: '110px' } });
  const iso = h('input', { type: 'checkbox', checked: S.settings.coordIsolate === true });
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
        const g = { text, check: check.value.trim(), here: here.checked, max: goalClamp(rounds.value === '' ? GOAL_MAX : Number(rounds.value)), isolate: iso.checked };
        const item = coordStart(c, g);
        await submit(c, item);
      } }, L('Começar')),
    ],
  });
  setTimeout(() => goal.focus(), 30);
}
