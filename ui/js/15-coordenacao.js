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

/** Rodapé da lista: alterna entre as de sempre e as arquivadas. */
function coordArchToggle() {
  const n = S.convs.filter((c) => (c.coord || c.goal) && coordArchived(c)).length;
  if (!n && !S.coordArch) return null;
  return h('button.coord-arch-toggle', { type: 'button', onclick: () => { S.coordArch = !S.coordArch; S.coordSel = null; renderCoordPage(); } },
    ic(S.coordArch ? 'x' : 'archive'), S.coordArch ? L('Voltar para as ativas') : L('Arquivadas ({0})', n));
}

function coordArchBtn(sel) {
  if (running(sel) || sel.bg) return null;
  const on = !!sel.coordArchived;
  return h('button.btn.sm', { type: 'button', title: on ? L('Volta para a lista principal') : L('Tira da lista principal; a conversa continua existindo') , onclick: () => coordArchive(sel, !on) }, ic('archive'), on ? L('Desarquivar') : L('Arquivar'));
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
      h('div', null, h('h1', null, L('Equipes e metas')), h('p.lead', null, L('Tudo que trabalha sozinho, de todos os projetos: coordenações (um coordenador divide o objetivo e cada trabalhador faz uma parte, com revisão) e metas (/meta). As que estão rodando aparecem primeiro.'))),
      h('div.page-actions', null, h('button.btn.primary', { type: 'button', onclick: coordNewDialog }, ic('plus'), L('Nova coordenação')))),
      h('div#coord-body.coord-body'));
  }
  const body = $('#coord-body');
  if (!list.length && S.coordArch) {
    body.replaceChildren(h('div.coord-empty', null, h('p', null, L('Nenhuma arquivada.')), coordArchToggle()));
    return;
  }
  if (!list.length) {
    body.replaceChildren(h('div.coord-empty', null,
      h('span.cv-ico', { html: svg('users') }),
      h('p', null, L('Nenhuma coordenação ainda.')),
      h('p.muted.small', null, L('Comece uma aqui ou escreva /coordenar <objetivo> numa conversa.')),
      h('button.btn.primary', { type: 'button', onclick: coordNewDialog }, ic('plus'), L('Nova coordenação')), coordArchToggle()));
    return;
  }
  const side = h('div.coord-list', null, ...list.map((c) => {
    const folder = basename(wsOf(c) || '') || '';
    if (!c.coord) {
      const g = c.goal;
      const td = c.todos || [];
      const dn = td.filter((x) => x.status === 'done').length;
      const [k, label] = coordStateOf(c);
      return h('button.coord-item.is-goal' + (c.id === S.coordSel ? '.on' : ''), { type: 'button', onclick: () => { S.coordSel = c.id; renderCoordPage(); narrowScrollTo('#view-coord .coord-main'); } },
        h('div.ci-top', null, h('span.ci-kind', { html: svg('target' in ICONS ? 'target' : 'flag' in ICONS ? 'flag' : 'check'), title: L('Meta') }), h('b', { title: g.text }, g.text || c.title), h('span.cv-state.' + k, null, label)),
        h('div.cv-bar', null, h('i', { style: { width: (td.length ? Math.round(dn * 100 / td.length) : 0) + '%' } })),
        h('div.ci-sub', null, [L('Meta'), goalRound(g), td.length ? L('etapas {0}/{1}', dn, td.length) : '', folder, fmtStamp(g.at)].filter(Boolean).join(' · ')));
    }
    const ts = c.coord.tasks || [];
    const done = ts.filter((t) => t.status === 'feita').length;
    const [k, label] = coordStateOf(c);
    const runN = ts.filter((t) => t.status === 'rodando').length;
    return h('button.coord-item' + (c.id === S.coordSel ? '.on' : ''), { type: 'button', onclick: () => { S.coordSel = c.id; renderCoordPage(); narrowScrollTo('#view-coord .coord-main'); } },
      h('div.ci-top', null, h('span.ci-kind', { html: svg('users'), title: L('Coordenação') }), h('b', { title: c.coord.text }, c.coord.text || c.title), h('span.cv-state.' + k, null, label)),
      h('div.cv-bar', null, h('i', { style: { width: (ts.length ? Math.round(done * 100 / ts.length) : 0) + '%' } })),
      h('div.ci-sub', null, ts.length ? L('{0} de {1} feitas', done, ts.length) : L('montando o plano'), runN ? ' · ' + L('{0} rodando', runN) : '', folder ? ' · ' + folder : '', ' · ', fmtStamp(c.coord.at)));
  }), coordArchToggle());
  const sel = list.find((c) => c.id === S.coordSel);
  const view = h('div.coord-view.coord-pane');
  const g = sel.goal;
  if (!sel.coord) {
    const acts2 = h('div.coord-acts', null,
      h('button.btn.sm', { type: 'button', onclick: () => { selectConv(sel.id); setView('chat'); } }, ic('chat'), L('Abrir a conversa')),
      g.status === 'active' ? h('button.btn.sm', { type: 'button', onclick: () => { goalStopBtn(sel); setTimeout(renderCoordPage, 600); } }, ic('stop'), L('Parar')) : !running(sel) && !sel.bg ? h('button.btn.sm', { type: 'button', onclick: () => { goalCommand(sel, '/meta continuar'); setTimeout(renderCoordPage, 500); } }, ic('play'), L('Continuar')) : null,
      coordArchBtn(sel));
    body.replaceChildren(side, h('div.coord-main', null, acts2, goalPane(sel)));
    return;
  }
  const acts = h('div.coord-acts', null,
    h('button.btn.sm', { type: 'button', onclick: () => { selectConv(sel.id); S.coordView = null; setView('chat'); } }, ic('chat'), L('Abrir a conversa')),
    sel.coord.status === 'active' && g?.status === 'active' ? h('button.btn.sm', { type: 'button', onclick: () => { goalStopBtn(sel); setTimeout(renderCoordPage, 600); } }, ic('stop'), L('Parar')) : null,
    sel.coord.status !== 'active' && g && !running(sel) && !sel.bg ? h('button.btn.sm', { type: 'button', onclick: () => coordResume(sel) }, ic('play'), L('Continuar')) : null,
    coordArchBtn(sel));
  body.replaceChildren(side, h('div.coord-main', null, acts, view));
  drawCoordView(sel, view);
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
function goalPane(c) {
  const g = c.goal;
  const td = c.todos || [];
  const [k, label] = coordStateOf(c);
  const word = coordLastWord(c);
  return h('div.goal-pane', null,
    h('div.cv-head', null,
      h('div.cv-title', null, h('span.cv-ico', { html: svg('target' in ICONS ? 'target' : 'flag' in ICONS ? 'flag' : 'check') }), h('b', { title: g.text }, g.text)),
      h('div.cv-stats', null, h('span.cv-state.' + k, null, label), h('span', null, goalRound(g)), g.check ? h('span', null, L('conferência: {0}', g.check)) : null, h('span', null, basename(wsOf(c) || '')), h('span.spacer'), h('span.muted', null, coordDur((g.endedAt || Date.now()) - g.at)))),
    g.why && g.status !== 'active' ? h('div.cv-end-why', null, g.why) : null,
    word ? h('div.cv-sec', null, h('div.cv-sec-label', null, L('Última fala')), h('div.md', { html: md(clipText(word, 1200)) })) : null,
    td.length ? h('div.cv-sec', null, h('div.cv-sec-label', null, L('Etapas')), ...td.map((x) => h('div.goal-todo.s-' + x.status, null, h('span', { html: svg(x.status === 'done' ? 'check' : x.status === 'in_progress' ? 'loader' : 'circle' in ICONS ? 'circle' : 'dot' in ICONS ? 'dot' : 'check', x.status === 'in_progress' ? 'spin' : '') }), h('span', null, x.text)))) : null,
    (g.log || []).length ? h('div.cv-sec', null, h('div.cv-sec-label', null, L('Rodadas')), ...g.log.slice(-8).reverse().map((x) => h('div.goal-log', null, h('b', null, L('rodada {0}', x.round)), h('span.muted', null, x.done ? L('pronto') : x.unclear ? L('sem avaliação') : L('falta')), x.check != null ? h('span.muted', null, x.check ? L('conferência passou') : L('conferência falhou')) : null, h('span', null, x.reason)))) : null);
}
