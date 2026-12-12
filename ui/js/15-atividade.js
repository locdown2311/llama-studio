/* llama studio - histórico da conversa, alterações e telas estreitas */
'use strict';

/* ------------------------------------------------------------ alterações da conversa */
// Arquivos que a conversa alterou, a partir dos pontos de restauração: diff do estado
// original até agora, desfazer por arquivo ou tudo, abrir e ir para a ferramenta.
S.chg = { conv: '', key: '', list: {}, loading: null, error: '', view: null };
function chgKey(c) {
  return JSON.stringify([c.id, c.messages.filter((m) => m.cps?.length && !m.undone).flatMap((m) => m.cps)]);
}
async function refreshChanges(c, force) {
  const key = chgKey(c);
  if (!force && (S.chg.key === key || S.chg.loading?.key === key)) return;
  const request = { key };
  S.chg.loading = request;
  try {
    const list = await api('/api/checkpoints', { conv: c.id });
    if (S.chg.loading !== request || chgKey(c) !== key) return;
    if (S.chg.conv !== c.id) S.chg.view.open.clear();
    Object.assign(S.chg, { list, conv: c.id, key, error: '' });
    S.chg.view.diffs = new Map();
    // ações cujos pontos já foram desfeitos (por arquivo) contam como desfeitas
    let changed = false;
    for (const m of c.messages) if (m.cps?.length && !m.undone && !m.cps.some((id) => list[id])) { m.undone = true; changed = true; }
    const keys = new Set(chgGroups(c).map(g => reviewKey(c, g)));
    const kept = (c.reviewedChanges || []).filter(key => keys.has(key));
    S.chg.view.accepted = new Set(kept);
    if (kept.length !== (c.reviewedChanges || []).length) {
      c.reviewedChanges = kept;
      changed = true;
    }
    if (changed) { saveConvs(); scheduleRender(); S.chg.key = chgKey(c); }
  } catch (error) {
    if (S.chg.loading === request) Object.assign(S.chg, { key, error: error.message || String(error) });
  } finally {
    if (S.chg.loading === request) {
      S.chg.loading = null;
      drawExplorerChanges();
      drawActivitySoon();
    }
  }
}
function chgGroups(c) {
  if (S.chg.conv !== c.id || !c.messages.length) return [];
  const by = new Map();
  for (const [id, v] of Object.entries(S.chg.list)) {
    const p = String(v.path || '');
    if (!by.has(p)) by.set(p, []);
    by.get(p).push({ id, ...v });
  }
  return [...by.entries()].map(([path, items]) => {
    items.sort((a, b) => (a.at || 0) - (b.at || 0));
    return { path, items, first: items[0], last: items[items.length - 1] };
  }).sort((a, b) => (b.last.at || 0) - (a.last.at || 0));
}
/** Diff de linhas (LCS) com trechos de contexto. */
function lineDiff(a, b) {
  const A = a.split('\n'); const B = b.split('\n');
  let pre = 0; while (pre < A.length && pre < B.length && A[pre] === B[pre]) pre++;
  let suf = 0; while (suf < A.length - pre && suf < B.length - pre && A[A.length - 1 - suf] === B[B.length - 1 - suf]) suf++;
  const a2 = A.slice(pre, A.length - suf); const b2 = B.slice(pre, B.length - suf);
  const ops = A.slice(0, pre).map((l) => [' ', l]);
  if (a2.length * b2.length > 4e6) { a2.forEach((l) => ops.push(['-', l])); b2.forEach((l) => ops.push(['+', l])); }
  else {
    const n = a2.length; const m = b2.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a2[i] === b2[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    let i = 0; let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a2[i] === b2[j]) { ops.push([' ', a2[i]]); i++; j++; }
      else if (i < n && (j >= m || dp[i + 1][j] >= dp[i][j + 1])) { ops.push(['-', a2[i]]); i++; }
      else { ops.push(['+', b2[j]]); j++; }
    }
  }
  A.slice(A.length - suf).forEach((l) => ops.push([' ', l]));
  return ops;
}
function chgOwner(c, id) { return c.messages.find((m) => m.role === 'tool' && m.cps?.includes(id)); }
function jumpToTool(c, tmsg) {
  if (!tmsg) return;
  const i = c.messages.indexOf(tmsg);
  const b = blocksOf(c).filter((x) => x.start <= i).pop();
  if (b) { closeDrawers(); jumpTo(b.start, tmsg.tool_call_id); }
}
function reviewKey(c, g) {
  return JSON.stringify([c.id, g.path, g.items.map(item => item.id), g.last.revision]);
}

async function reviewFile(c, group) {
  const key = reviewKey(c, group);
  const accepted = S.chg.view.accepted.has(key);
  await refreshChanges(c, true);
  if (cur()?.id !== c.id || S.chg.loading || S.chg.error || !chgGroups(c).some(g => reviewKey(c, g) === key)) {
    toast(L('O arquivo mudou ou não pôde ser conferido. Revise novamente.'), 'err');
    return;
  }
  const checked = S.chg.view.accepted;
  if (accepted) checked.delete(key);
  else checked.add(key);
  c.reviewedChanges = [...checked];
  saveConvs();
}

async function undoChange(c, g) {
  const ids = [...g.items].reverse().map((x) => x.id);
  try {
    const r = await api('/api/checkpoints/undo', { conv: c.id, ids });
    if (r.errors.length) toast(L('Não consegui desfazer: ') + r.errors.map((x) => x.error).join('; '), 'err');
    else toast(`${basename(g.path)}: ${g.first.existed ? L('voltou ao original') : L('removido (foi criado pela conversa)')}`);
  } catch (e) { toast(L('Erro: ') + e.message, 'err'); }
  if (wsOf(c) === S.ws.path) refreshTree();
  await refreshChanges(c, true);
}
function changeBadgeInfo(status, description) {
  const badges = { new: ['A', L('Novo')], edit: ['M', L('Alterado')], removed: ['D', L('Removido')], conflict: ['!', L('Conflito')] };
  const [mark, label] = badges[status];
  return { kind: status, mark, label: description || label };
}

function checkpointChanges(c, groups, { preview = false } = {}) {
  if (!groups.length) return null;
  const action = (id, icon, label, run) => ({ id, icon: svg(icon), label, run });
  return {
    id: c.id, state: S.chg.view, title: L('Alterações'), icon: svg('filePen'),
    count: groups.length + ' ' + (groups.length === 1 ? L('arquivo') : L('arquivos')),
    loading: L('Carregando...'), undoLabel: L('Desfazer pendentes'),
    progress: (n) => L('{0} de {1} revisados', n, groups.length),
    pending: L('Só pendentes'), accepted: L('Aceito'), accept: L('Aceitar alteração'), reopen: L('Reabrir revisão'),
    hint: L('Aceitar registra a revisão nesta conversa. Não altera o arquivo nem o índice do Git.'),
    refresh: L('Atualizar'), reload: () => refreshChanges(c, true),
    saveSection: (open) => store.set('chgOpen', open),
    badges: {
      new: { ...changeBadgeInfo('new'), icon: svg('plus') },
      edit: { ...changeBadgeInfo('edit'), icon: svg('filePen') },
      removed: { ...changeBadgeInfo('removed'), icon: svg('trash') },
    },
    undoAll: groups.length > 1 ? async () => {
      const pending = groups.filter(g => g.last.verified && !S.chg.view.accepted.has(reviewKey(c, g)));
      if (!pending.length) return;
      if (!(await confirmBox(L('Desfazer as alterações em {0} arquivos? Arquivos criados pela conversa são apagados.', pending.length), L('Desfazer pendentes'), true))) return;
      for (const g of pending) await undoChange(c, g);
    } : null,
    files: groups.map((g) => {
      const diffKey = reviewKey(c, g);
      const rel = relOf(g.path);
      const owner = chgOwner(c, g.last.id);
      return {
        path: g.path, diffKey, name: basename(rel), parent: rel.slice(0, Math.max(0, rel.lastIndexOf('/'))),
        status: g.last.missing ? 'removed' : g.first.existed ? 'edit' : 'new',
        load: () => loadDiff(c, g, diffKey),
        review: g.last.revision ? () => reviewFile(c, g) : null,
        warning: g.last.verified ? '' : g.last.legacy
          ? L('Ponto antigo sem assinatura. O desfazer automático está indisponível.')
          : L('Arquivo alterado fora do Studio ou indisponível. Desfazer bloqueado para proteger suas alterações.'),
        preview: preview ? action('preview', 'eye', L('Abrir arquivo'), () => openOutput({ kind: 'file', path: g.path }, c)) : null,
        undo: g.last.verified && action('undo', 'history', g.first.existed ? L('Desfazer') : L('Remover arquivo'), () => undoChange(c, g)),
        reveal: action('reveal', 'external', L('Mostrar na pasta'), () => api('/api/reveal', { path: g.path, ws: wsOf(c) }).catch((e) => toast(e.message, 'err'))),
        jump: owner ? action('jump', 'chat', L('Ver na conversa'), () => jumpToTool(c, owner)) : null,
      };
    }),
  };
}
async function loadDiff(c, g, key) {
  const cache = S.chg.view.diffs;
  if (S.chg.conv !== c.id || !S.chg.list[g.first.id] || !S.chg.list[g.last.id] || cache.has(key)) return;
  cache.set(key, null);
  try {
    const r = await api('/api/checkpoints/diff', { conv: c.id, id: g.first.id });
    const txt = (x) => (x && typeof x.text === 'string' ? x.text : null);
    let v;
    if (r.error) v = { error:true, note: r.error };
    else if (r.before?.tooBig || r.after?.tooBig) v = { note: L('Arquivo grande demais para mostrar a diferença.') };
    else if (r.before?.binary || r.after?.binary) v = { note: L('Arquivo binário: a diferença não é mostrada.') };
    else if (r.after === null) v = { note: L('O arquivo não existe mais.'), exists: false };
    else if (r.after?.dir || r.before?.dir) v = { note: L('Pasta criada pela conversa.'), dir: true };
    else {
      const a = txt(r.before) ?? ''; const b = txt(r.after) ?? '';
      v = a === b ? { note: L('Sem diferença: o arquivo está igual ao original.') } : { ops: lineDiff(a, b) };
    }
    cache.set(key, v);
  } catch (e) { cache.set(key, { error:true, note: L('Erro: ') + e.message }); }
}

/** Texto de uma mensagem do usuário como ele digitou (etiquetas viram o nome). */
function plainOf(m) {
  if (!m.parts?.length) return m.content || '';
  return m.parts.map((p) => (p.t === 'text' ? p.v : p.t === 'br' ? ' ' : p.name ? `[${p.name}]` : '')).join('');
}

let historyDialog;
let chatHistory;
let historySignature = '';

function historyOffset(el, box) {
  return el.getBoundingClientRect().top - box.getBoundingClientRect().top;
}

function markVisibleHistory() {
  const rail = $('#chat-history-rail');
  const box = $('#messages');
  if (!chatHistory || !rail.offsetWidth || box.hidden) return;
  const visibleTurns = box.querySelectorAll(':scope > [data-kind="user"]');
  const bottom = box.scrollHeight > box.clientHeight && box.scrollHeight - box.scrollTop - box.clientHeight < 8;
  const nearest = [...visibleTurns].findLast((el) => historyOffset(el, box) <= 40) || visibleTurns[0];
  chatHistory.state.active = bottom ? chatHistory.state.turns.at(-1)?.start : Number(nearest?.dataset.start);
}

function drawChatHistory(conv, blocks) {
  chatHeader?.setHasHistory(blocks.length > 0);
  if (!chatHistory) return;
  const turns = blocks.filter((block) => block.type === 'user').map(({ start, msgs: [msg] }, i) => {
    const text = plainOf(msg).replace(/\s+/g, ' ').trim() || L('Mensagem');
    return { start, text: clipText(text, 180), time: msg.ts ? fmtStamp(msg.ts) : '', label: L('Mensagem {0}: {1}', i + 1, clipText(text, 140)) };
  });
  const signature = JSON.stringify([conv?.id, turns]);
  if (signature === historySignature) return;
  historySignature = signature;
  chatHistory.state.turns = turns;
  chatHistory.state.active = null;
}

function initChatHistory() {
  S.chg.view = window.StudioChat.createCheckpointState(store.get('chgOpen', true));
  const rail = $('#chat-history-rail');
  rail.setAttribute('aria-label', L('Histórico da conversa'));
  chatHistory = window.StudioChat.mountChatHistory(rail, {
    jumpTo, onExpand: drawActivity, initialFilter: S.actFilter || 'all',
    labels: liveLabels(() => ({
      details: L('Etapas e alterações'), filter: L('Filtrar atividade'),
      description: L('Os passos do modelo (raciocínio, ferramentas, respostas) desta conversa aparecem aqui conforme ele trabalha.'),
      filters: [
        { id: 'all', label: L('Tudo') }, { id: 'tools', label: L('Ferramentas') },
        { id: 'err', label: L('Erros') }, { id: 'reread', label: L('Releituras') },
      ],
      empty: { all: L('Nada aqui ainda.'), err: L('Nenhum erro nesta conversa.'), reread: L('Nenhuma releitura grande nesta conversa.') },
    })),
  });
  const transcript = $('#messages');
  transcript.addEventListener('scroll', markVisibleHistory, { passive: true });
  new ResizeObserver(markVisibleHistory).observe(transcript);
}

// Ao voltar de outro editor, revalidar os arquivos que estão em revisão.
window.addEventListener('focus', () => {
  const c = cur();
  if (S.view !== 'chat' || !c?.messages.length || S.chg.loading || S.chg.conv !== c.id) return;
  if (historyDialog || (S.ws.explorer === 'changes' && !$('#ws').inert)) refreshChanges(c, true);
});

function openChatHistory() {
  if (historyDialog || !cur()?.messages.length) return;
  if (!S.chg.loading && S.chg.conv === cur().id) refreshChanges(cur(), true);
  historyDialog = modal({
    title: L('Histórico da conversa'), className: 'chat-history-dialog',
    editor: { type: 'history', props: chatHistory.dialog },
    onClose: () => { chatHistory.closeDialog(); historyDialog = null; },
  });
}

function drawActivity() {
  if (!chatHistory?.state.expanded) return;
  const c = cur();
  if (!c?.messages.length) { chatHistory.state.activity = null; return; }
  const blocks = blocksOf(c);
  const n = { tools: 0, err: 0, msTools: 0, msModel: 0, msAudit: 0, re: 0, reTok: 0, api: 0, apiTok: 0, gen: 0 };
  const rows = [];
  blocks.forEach((b, bi) => {
    const stub = { id: String(b.start), start: b.start };
    if (b.type === 'user') {
      const m = b.msgs[0];
      const ai = blocks[bi + 1]?.type === 'ai' ? blocks[bi + 1].msgs.filter((x) => x.role === 'assistant') : [];
      const duration = ai[0]?.t0 && ai.at(-1)?.t1 ? ai.at(-1).t1 - ai[0].t0 : 0;
      rows.push({ ...stub, kind: 'user', time: fmtStamp(m.ts).slice(11), duration: duration > 1500 ? fmtMs(duration) : '',
        text: plainOf(m).replace(/\s+/g, ' ').slice(0, 140) });
      return;
    }
    if (b.type === 'notice') {
      rows.push({ ...stub, kind: 'notice', icon: svg(b.msgs[0].icon || 'arrowUp'), name: L('Studio'), text: b.msgs[0].content, wrap: true });
      return;
    }
    if (b.type === 'error') {
      n.err++;
      rows.push({ ...stub, kind: 'error', errorState: true, classes: 'err', icon: svg('alert'), name: L('Erro'),
        text: String(b.msgs[0].content).slice(0, 200), wrap: true });
      return;
    }
    const live = bi === blocks.length - 1 && running(c);
    const results = new Map(b.msgs.filter((m) => m.role === 'tool').map((m) => [m.tool_call_id, m]));
    b.msgs.filter((m) => m.role === 'assistant').forEach((m, mi) => {
      const id = stub.id + '-' + mi;
      const sp = splitThink(m.content);
      const think = (m.reasoning || '') + (sp.think || '');
      const duration = m.t0 && m.t1 ? m.t1 - m.t0 : 0;
      n.msModel += duration; n.gen += m.tokens || 0;
      const pp = m.pp;
      const read = pp ? Math.max(0, pp.total - pp.cache) : 0;
      const reread = !!(pp && pp.why && read > Math.max(2000, pp.total * 0.3));
      if (reread) { n.re++; n.reTok += read; }
      if (duration || pp) {
        const bits = [];
        if (pp) bits.push(pp.cache ? L('leu {0} novos ({1} do cache)', fmtK(read), fmtK(pp.cache)) : L('leu {0}', fmtK(read)));
        if (think.trim()) bits.push(L('pensou {0} palavras', think.trim().split(/\s+/).length));
        if (m.tokens) bits.push(L('gerou {0}', fmtK(m.tokens)) + (m.tps ? ' · ' + m.tps.toFixed(1) + ' tok/s' : ''));
        rows.push({ ...stub, id: id + '-model', kind: 'model', reread, classes: ['k-model', { reread }],
          icon: svg(reread ? 'refresh' : 'brain'), name: reread ? L('Modelo · releu o contexto') : L('Modelo'), text: bits.join(' · '),
          title: reread ? L('Releu porque {0}', pp.why) : '', why: reread ? L('porque {0}', pp.why) : '',
          status: duration ? fmtMs(duration) : '' });
      }
      const calls = m.tool_calls || [];
      const text = sp.text.trim().replace(/\s+/g, ' ').slice(0, 120);
      if (text && calls.length) rows.push({ ...stub, id: id + '-comment', kind: 'comment', classes: 'k-say', icon: svg('chat'), name: L('Comentário'), text });
      const tools = calls.map((tc, ti) => activityToolRow(tc, results.get(tc.id), live, n, stub.start, id + '-tool-' + ti));
      if (tools.length > 1) rows.push({ id: id + '-parallel', label: L('{0} no mesmo passo', tools.length), items: tools });
      else rows.push(...tools);
      if (text && !calls.length) rows.push({ ...stub, id: id + '-answer', kind: 'answer', classes: 'k-answer', icon: svg('check'), name: L('Resposta'), text });
    });
    if (live) rows.push({ id: stub.id + '-live', kind: 'live', classes: 'k-live', icon: svg('loader', 'spin'),
      name: c._waitingModel ? L('Esperando o modelo') : L('Trabalhando...') });
  });
  const stats = [
    { value: n.tools, label: n.err ? L('ferramentas · {0} com erro', n.err) : L('ferramentas'), classes: n.err ? 'bad' : '' },
    { value: fmtMs(n.msModel), label: L('modelo · {0} ferramentas', fmtMs(n.msTools)) + (n.msAudit ? L(' · {0} auditor', fmtMs(n.msAudit)) : ''),
      title: L('Tempo do modelo lendo e escrevendo; das ferramentas rodando; do auditor decidindo') },
    { value: n.re, label: n.re ? L('releituras · {0} tokens', fmtK(n.reTok)) : L('releituras'), classes: n.re ? 'warn' : '',
      title: L('Vezes em que o servidor teve que reler boa parte da conversa') },
    n.api ? { value: n.api, label: L('usos de API') + (n.apiTok ? ' · ' + fmtK(n.apiTok) : ''), classes: 'api' }
      : { value: fmtK(n.gen), label: L('tokens gerados') },
  ];
  const changes = checkpointChanges(c, chgGroups(c));
  chatHistory.state.activity = { stats, counts: { err: n.err, reread: n.re }, changes, rows };
  if (chgKey(c) !== S.chg.key) refreshChanges(c);
}

function activityToolRow(tc, r, live, n, start, id) {
  const name = tc.function?.name || '?';
  const state = r ? r.status || (r.isError ? 'error' : 'ok') : live ? 'running' : 'error';
  const errorState = state === 'error' || state === 'denied';
  const busy = state === 'running' || state === 'pending' || state === 'audit';
  n.tools++;
  if (errorState) n.err++;
  if (r?.ms) n.msTools += r.ms;
  if (r?.audit && !r.audit.rule) { n.msAudit += r.audit.ms || 0; if (r.audit.via) n.api++; }
  if (r?.runOn?.api) { n.api++; n.apiTok += r.apiTokens || 0; }
  const source = r?.source || (name.includes('__') ? 'mcp' : 'builtin');
  const badges = [];
  if (r?.runOn) badges.push({ id: 'runtime', classes: r.runOn.api ? 'api' : '',
    title: r.runOn.api ? L('Rodou pela API {0} ({1})', r.runOn.api, r.runOn.model) : '',
    text: r.runOn.api ? r.runOn.api + (r.apiTokens ? ' · ' + fmtK(r.apiTokens) : '') : r.runOn.fell ? L('local (API falhou)') : L('local') });
  if (r?.audit) badges.push({ id: 'audit', classes: r.audit.approve ? 'ok' : 'bad', title: r.audit.reason || '', icon: svg('shield'),
    text: r.audit.rule ? L('regra') : (r.audit.risk || '') + (r.audit.via ? ' · API' : r.audit.slot != null ? ' · slot ' + r.audit.slot : '') +
      (r.audit.ms ? ' · ' + fmtMs(r.audit.ms) : '') });
  const subs = r?._sub?.length ? r._sub : r?.sub || [];
  const statusLabels = { error: L('erro'), denied: L('negada'), approval: L('aguarda'), audit: L('auditando') };
  return {
    id, start, toolId: tc.id, kind: 'tool', errorState, classes: ['k-tool', 's-' + state],
    title: name, icon: svg(busy ? 'loader' : toolIcon(name, source), busy ? 'spin' : ''),
    name: source === 'mcp' && name.includes('__') ? name.slice(name.indexOf('__') + 2) : name,
    text: toolSummary(name, parseArgs(tc.function?.arguments)) || '', badges,
    error: errorState && r ? String(r.content || '').split(/[\r\n]+/).map((x) => x.trim()).find(Boolean)?.slice(0, 160) : '',
    subs: subs.length ? { items: subs.slice(0, 8), more: Math.max(subs.length - 8, 0), done: subs.filter((x) => x.status === 'ok').length, total: subs.length } : null,
    status: state === 'ok' ? (r?.ms != null ? fmtMs(r.ms) : '') : statusLabels[state] || '',
  };
}

/* ------------------------------------------------------------ telas estreitas */
// Até 1100 px o painel da direita vira gaveta por cima do chat (fechada por padrão);
// até 860 px a barra lateral também, aberta pelo botão de menu.
const MQ_WS = matchMedia('(max-width: 1100px)');
const MQ_SIDE = matchMedia('(max-width: 860px)');
const MQ_CHAT_HEADER = matchMedia('(max-width: 640px)');
S.wsDrawer = false; S.sideDrawer = false;
let activeDrawer = '';
let drawerReturnFocus;

function fitWsDrawer() {
  if (!S.wsDrawer || !MQ_WS.matches) return;
  const top = $('#composer').getBoundingClientRect().top;
  document.body.style.setProperty('--ws-drawer-height', `${Math.max(0, top - 4)}px`);
}

/** Estado do botão do menu lateral (SideButton, Vue); o contêiner dele muda de lugar com o layout. */
let sideButton = null;
function placeSideButton() {
  const host = $('#side-btn-host');
  const parent = S.view === 'chat' && MQ_CHAT_HEADER.matches ? $('#chat-header') : $('#app');
  if (host.parentElement !== parent) {
    const restoreFocus = document.activeElement?.id === 'side-btn';
    parent.prepend(host);
    if (restoreFocus) $('#side-btn')?.focus({ preventScroll: true });
  }
}

function applyLayout() {
  const narrow = MQ_WS.matches;
  placeSideButton();
  if (!MQ_SIDE.matches) S.sideDrawer = false;
  const drawer = S.sideDrawer ? 'side' : narrow && S.wsDrawer ? 'ws' : '';
  if (drawer && !activeDrawer) drawerReturnFocus = document.activeElement;
  const hid = narrow ? !S.wsDrawer : store.get('wsHidden', false);
  const autoHid = !narrow && document.body.classList.contains('conv-empty') && !document.body.classList.contains('ws-force');
  workspacePanel.hidden = hid;
  workspacePanel.inert = hid || autoHid;
  chatHeader?.setWorkspaceOpen(!hid && !autoHid);
  if (sideButton) sideButton.expanded = S.sideDrawer;
  // no computador a barra pode ficar recolhida (botão no topo dela; o de menu traz de volta)
  document.body.classList.toggle('side-collapsed', !MQ_SIDE.matches && store.get('sideCollapsed', false));
  document.body.classList.toggle('side-open', S.sideDrawer);
  document.body.classList.toggle('ws-drawer', narrow && S.wsDrawer);
  $('#scrim').hidden = !((narrow && S.wsDrawer) || S.sideDrawer);
  fitWsDrawer();

  $('#side').inert = (MQ_SIDE.matches && !S.sideDrawer) || drawer === 'ws';
  const sideBtn = $('#side-btn'); if (sideBtn) sideBtn.inert = !!drawer;
  for (const view of $$('.view')) view.inert = drawer === 'side';
  for (const child of $$('#chat > :not(.composer-wrap)')) child.inert = drawer === 'ws';
  navigation.compact = MQ_SIDE.matches;
  if (drawer !== activeDrawer && !$('#app').inert) {
    if (drawer) $(drawer === 'side' ? '#side-collapse' : '#ws-close').focus({ preventScroll: true });
    else {
      const fallback = activeDrawer === 'side' ? '#side-btn' : '#toggle-ws';
      const target = drawerReturnFocus;
      (target?.getClientRects().length && !target.closest('[inert]') ? target : $(fallback)).focus({ preventScroll: true });
    }
  }
  activeDrawer = drawer;
  drawExplorerChanges();
}
function toggleWs() {
  // na tela inicial o painel fica escondido; o botão mostra só nesta conversa, sem mudar a preferência
  if (!MQ_WS.matches && document.body.classList.contains('conv-empty') && !store.get('wsHidden', false) && !document.body.classList.contains('ws-force')) {
    document.body.classList.add('ws-force'); S._wsForceId = S.curId; applyLayout(); return;
  }
  if (MQ_WS.matches) S.wsDrawer = !S.wsDrawer;
  else store.set('wsHidden', !store.get('wsHidden', false));
  applyLayout();
}
function setSideCollapsed(on) {
  const main = $('.view.active');
  const before = main?.getBoundingClientRect().left;
  store.set('sideCollapsed', on);
  applyLayout();
  if (main && before !== main.getBoundingClientRect().left) {
    window.StudioChat.playMotion(main, [{ transform: 'translateX(' + (on ? 12 : -12) + 'px)' }, { transform: 'none' }],
      { duration: 185, id: 'side-toggle' });
  }
}

/** Arrastar a borda direita da barra muda a largura (200 a 440 px), e ela fica lembrada. */
function initSideResize() {
  const handle = $('#side-resize');
  const w0 = store.get('sideW', 0);
  if (w0) document.documentElement.style.setProperty('--side-w', w0 + 'px');
  handle?.addEventListener('pointerdown', (e) => {
    if (MQ_SIDE.matches) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    document.body.classList.add('side-resizing');
    const move = (ev) => {
      const w = Math.max(200, Math.min(440, Math.round(ev.clientX)));
      document.documentElement.style.setProperty('--side-w', w + 'px');
      store.set('sideW', w);
    };
    const up = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); document.body.classList.remove('side-resizing'); };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
  });
  handle?.addEventListener('dblclick', () => { store.set('sideW', 0); document.documentElement.style.removeProperty('--side-w'); });
}

/** Largura do painel da direita: arraste a borda esquerda (duplo clique volta ao padrão). */
function initWsResize() {
  const handle = $('#ws-resize');
  const drawerResize = new ResizeObserver(fitWsDrawer);
  drawerResize.observe($('#chat'));
  drawerResize.observe($('.composer-wrap'));
  const w0 = store.get('wsW', 0);
  if (w0) document.documentElement.style.setProperty('--ws-w', w0 + 'px');
  handle?.addEventListener('pointerdown', (e) => {
    if (MQ_WS.matches) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    document.body.classList.add('side-resizing');
    const chatMin = parseFloat(getComputedStyle($('#ws')).getPropertyValue('--ws-chat-min'));
    const max = Math.min(Math.round(innerWidth * 0.5), $('#view-chat').clientWidth - chatMin);
    const move = (ev) => {
      const w = Math.max(260, Math.min(max, Math.round(innerWidth - ev.clientX)));
      document.documentElement.style.setProperty('--ws-w', w + 'px');
      store.set('wsW', w);
    };
    const up = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); document.body.classList.remove('side-resizing'); };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
  });
  handle?.addEventListener('dblclick', () => { store.set('wsW', 0); document.documentElement.style.removeProperty('--ws-w'); });
}

function toggleSide(open) { S.sideDrawer = open ?? !S.sideDrawer; if (S.sideDrawer) S.wsDrawer = false; applyLayout(); }
function closeDrawers() { if (S.sideDrawer || S.wsDrawer) { S.sideDrawer = false; S.wsDrawer = false; applyLayout(); } }

function initWsTabs() {
  initScrollFollow();
  setWsTab(store.get('wsTab', 'files') === 'artifact' ? 'files' : store.get('wsTab', 'files'));
}
