/* llama studio - Processos: tudo o que está rodando ou vai rodar, num lugar só. Respostas nesta tela, tarefas e
   metas em segundo plano, comandos em segundo plano (run_command background), transcrições da base de
   conhecimento e tarefas agendadas, com Parar e Ver em cada um. O número no menu é o que está rodando agora. */
'use strict';

const PROCS = { timer: 0, data: null };

function procAgo(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return s >= 3600 ? `${Math.floor(s / 3600)}h${String(Math.floor(s / 60) % 60).padStart(2, '0')}` : s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : L('{0}s', s);
}

async function procsLoad() {
  const [jobs, shell, media, sched] = await Promise.all([
    api('/api/jobs').catch(() => ({ jobs: [] })),
    api('/api/shell/jobs?run=').catch(() => ({ jobs: [] })),
    api('/api/kb/media').catch(() => ({ queued: 0, current: '' })),
    api('/api/schedules/state').catch(() => ({})),
  ]);
  PROCS.data = { jobs: jobs.jobs || [], executor: jobs.executor, shell: shell.jobs || [], media, sched, at: Date.now() };
  return PROCS.data;
}

function procsCount(d) {
  const studies = (S.studies || []).filter((s) => s.state === 'running').length;
  if (!d) return S.runs.size + studies;
  return S.runs.size + studies + d.jobs.filter((j) => j.state === 'queued' || j.state === 'running').length + d.shell.filter((j) => j.state === 'running').length + (d.media.current ? 1 : 0) + (d.media.queued || 0);
}

function drawProcsBadge() {
  const b = $('.nav-item[data-view="procs"]');
  if (!b) return;
  const n = procsCount(PROCS.data);
  let badge = b.querySelector('.nav-badge');
  if (!n) { badge?.remove(); return; }
  if (!badge) { badge = h('span.nav-badge'); b.append(badge); }
  badge.textContent = n;
}

function procRow(icon, title, sub, state, acts) {
  return h('div.proc-row' + (state ? '.st-' + state : ''), null,
    h('span.proc-ico', { html: svg(icon) }),
    h('div.proc-main', null, h('b', { title }, title), sub ? h('span.proc-sub', null, sub) : null),
    h('div.proc-acts', null, ...(acts || [])));
}
const procBtn = (label, fn, cls = '') => h('button.btn.sm' + cls, { type: 'button', onclick: fn }, label);
const openConvBtn = (id) => (S.convs.some((c) => c.id === id) ? procBtn(L('Abrir'), () => { selectConv(id); setView('chat'); }) : null);

async function renderProcsPage() {
  const page = $('#view-procs .page');
  if (!page) return;
  if (!page.firstChild) {
    const seg = h('div.seg#procs-seg', null,
      h('button', { type: 'button', dataset: { v: 'board' }, onclick: () => { store.set('procsView', 'board'); renderProcsPage(); } }, L('Quadro')),
      h('button', { type: 'button', dataset: { v: 'list' }, onclick: () => { store.set('procsView', 'list'); renderProcsPage(); } }, L('Lista')));
    page.append(h('header.page-head', null, h('div', null, h('h1', null, L('Processos')), h('p.lead', null, L('O que está rodando agora e o que vai rodar: respostas, tarefas e metas em segundo plano, comandos, transcrições e tarefas agendadas.'))), h('div.page-actions', null, seg)), h('div#procs-body'));
  }
  const body = $('#procs-body');
  let d;
  try { d = await procsLoad(); } catch (e) { body.innerHTML = ''; body.append(h('p.muted', null, e.message)); return; }
  drawProcsBadge();
  if (S.view !== 'procs') return;
  const view = store.get('procsView', 'board');
  $$('#procs-seg button').forEach((b) => b.classList.toggle('on', b.dataset.v === view));
  if (view === 'board') { body.innerHTML = ''; body.append(procsBoard(d)); return; }
  const out = [];
  const sec = (title, rows, empty) => out.push(h('section.proc-sec', null, h('h3', null, title, rows.length ? h('span.proc-n', null, String(rows.length)) : null), rows.length ? h('div.proc-list', null, rows) : h('p.muted.small', null, empty)));

  // 1. respostas nesta tela
  sec(L('Respondendo nesta tela'), [...S.runs.keys()].map((id) => {
    const c = S.convs.find((x) => x.id === id);
    return procRow('chat', c?.title || id, (c?.goal?.status === 'active' ? (c.goal.max ? L('Meta, rodada {0}/{1}', c.goal.round + 1, c.goal.max) : L('Meta, rodada {0}', c.goal.round + 1)) + ' · ' : '') + (c ? bgStatus(c) : ''), 'running',
      [openConvBtn(id), procBtn(L('Parar'), () => { S.runs.get(id)?.abort(); setTimeout(renderProcsPage, 300); })]);
  }), L('Nenhuma resposta rodando aqui.'));

  // 2. segundo plano
  const live = d.jobs.filter((j) => j.state === 'queued' || j.state === 'running');
  const done = d.jobs.filter((j) => !(j.state === 'queued' || j.state === 'running')).slice(0, 8);
  sec(L('Em segundo plano'), live.map((j) => {
    const c = S.convs.find((x) => x.id === j.conv);
    const quiet = j.state === 'running' && j.pat && Date.now() - j.pat > 90000;
    const isGoal = c?.goal?.status === 'active';
    return procRow(isGoal ? 'zap' : 'cloud', isGoal ? c.goal.text : (j.title || c?.title || j.conv),
      [isGoal ? (j.title || c.title) : '', j.state === 'queued' ? L('Na fila') : (j.progress || L('Rodando')), isGoal && c.todos?.length ? L('etapas {0}/{1}', c.todos.filter((x) => x.status === 'done').length, c.todos.length) : '', procAgo(Date.now() - j.created), quiet ? L('sem notícias há {0} min', Math.round((Date.now() - j.pat) / 60000)) : ''].filter(Boolean).join(' · '),
      quiet ? 'warn' : j.state,
      [openConvBtn(j.conv), procBtn(isGoal ? L('Parar a meta') : L('Parar'), () => { const cc = S.convs.find((x) => x.id === j.conv); if (cc?.goal?.status === 'active') goalStopBtn(cc); else if (cc) bgStop(cc); else api('/api/jobs/answer', { stop: j.conv }); setTimeout(renderProcsPage, 500); })]);
  }), d.executor === false ? L('Nada rodando. (O executor de segundo plano não está aberto agora; ele abre sozinho quando precisa.)') : L('Nada rodando em segundo plano.'));
  if (done.length) {
    out.push(h('details.proc-done', { 'data-k': 'jobs' }, h('summary', null, L('Terminadas recentemente ({0})', done.length)),
      h('div.proc-list', null, done.map((j) => procRow(j.state === 'done' ? 'check' : 'alert', j.title || j.conv,
        (j.state === 'done' ? L('Terminou') : L('Falhou')) + ' · ' + fmtStamp(j.finished || j.created) + (j.note ? ' · ' + j.note : ''), j.state, [openConvBtn(j.conv)])))));
  }

  // 2b. estudo de projeto (só aparece enquanto roda)
  const studies = (S.studies || []).filter((s) => s.state === 'running');
  if (studies.length) sec(L('Estudo de projeto'), studies.map((s) => procRow('search', s.title,
    [L('passo {0}/14', s.tmsg.steps || 0), s.tmsg.doing || '', procAgo(Date.now() - s.startedAt)].filter(Boolean).join(' · '), 'running',
    [procBtn(L('Parar'), () => { s.ac.abort(); setTimeout(renderProcsPage, 300); })])), '');

  // 3. comandos em segundo plano
  const shellLive = d.shell.filter((j) => j.state === 'running');
  const shellDone = d.shell.filter((j) => j.state !== 'running').slice(0, 6);
  const shellRow = (j) => {
    const c = S.convs.find((x) => x.id === j.owner);
    return procRow('terminal', j.cmd, [j.state === 'running' ? L('rodando') : j.state === 'killed' ? L('encerrado') : L('código {0}', j.code ?? '?'), procAgo(j.ms), c ? c.title : '', j.dir].filter(Boolean).join(' · '),
      j.state === 'running' ? 'running' : j.code === 0 ? 'done' : 'error',
      [procBtn(L('Saída'), () => procShellOut(j)), j.state === 'running' ? procBtn(L('Encerrar'), async () => { await api('/api/shell/kill', { id: j.id }).catch((e) => toast(e.message, 'err')); renderProcsPage(); }) : null, c ? openConvBtn(c.id) : null]);
  };
  sec(L('Comandos em segundo plano'), shellLive.map(shellRow), L('Nenhum comando rodando (run_command com background).'));
  if (shellDone.length) out.push(h('details.proc-done', { 'data-k': 'shell' }, h('summary', null, L('Comandos terminados ({0})', shellDone.length)), h('div.proc-list', null, shellDone.map(shellRow))));

  // 4. metas
  const shown = new Set([...S.runs.keys(), ...live.map((j) => j.conv)]);
  const goals = S.convs.filter((c) => c.goal && (c.goal.status === 'active' ? !shown.has(c.id) : Date.now() - (c.goal.endedAt || 0) < 86400000));
  sec(L('Metas'), goals.map((c) => procRow(c.goal.status === 'done' ? 'check' : 'zap', c.goal.text, [c.title, goalState(c.goal, c), c.goal.status !== 'active' && c.goal.why ? c.goal.why : ''].filter(Boolean).join(' · '),
    c.goal.status === 'active' ? 'running' : c.goal.status === 'done' ? 'done' : 'error',
    [openConvBtn(c.id), c.goal.status === 'active' ? procBtn(L('Parar a meta'), () => { goalStopBtn(c); setTimeout(renderProcsPage, 500); }) : null])), shown.size && S.convs.some((c) => c.goal?.status === 'active' && shown.has(c.id)) ? L('As metas rodando aparecem acima.') : L('Nenhuma meta nas últimas 24 horas. Comece uma com /meta.'));

  // 5. transcrições da base de conhecimento
  const mq = d.media || {};
  sec(L('Transcrições da base de conhecimento'), [
    ...(mq.current ? [procRow('mic', mq.current, L('Transcrevendo com o Whisper'), 'running', [])] : []),
    ...(mq.queued ? [procRow('clock', L('{0} na fila', mq.queued), L('Esperando a vez'), 'queued', [])] : []),
  ], L('Nada sendo transcrito.'));

  // 6. tarefas agendadas
  sec(L('Próximas tarefas agendadas'), (S.schedules || []).filter((s) => s.on !== false).map((s) => ({ s, e: d.sched[s.id] || {} })).sort((a, b) => (a.e.next || Infinity) - (b.e.next || Infinity)).map(({ s, e }) =>
    procRow('clock', s.name, [describeWhen(s.when), e.next ? L('próxima: {0}', fmtStamp(e.next)) : '', e.last ? L('última: {0}', fmtStamp(e.last)) : '', e.lastError || ''].filter(Boolean).join(' · '), e.lastError ? 'error' : 'queued',
      [procBtn(L('Rodar agora'), () => schedRunNow(s.id)), e.lastConv ? openConvBtn(e.lastConv) : null])), L('Nenhuma tarefa agendada ligada.'));

  // os detalhes abertos continuam abertos depois de atualizar
  PROCS.open = {};
  body.querySelectorAll('details[data-k]').forEach((x) => { PROCS.open[x.dataset.k] = x.open; });
  out.forEach((x) => { if (x.dataset?.k) x.open = !!PROCS.open[x.dataset.k]; });
  body.innerHTML = '';
  body.append(...out);
}

async function procShellOut(j) {
  let r;
  try { r = await api('/api/shell/output?id=' + encodeURIComponent(j.id) + '&tail=400'); } catch (e) { toast(e.message, 'err'); return; }
  modal({ title: j.cmd.slice(0, 80), wide: true, body: h('pre.proc-out', null, r.out || L('(sem saída)')) });
}

// atualiza a página aberta a cada 2 s e o número do menu a cada 6 s
setInterval(() => {
  if (EXECUTOR || document.hidden) return;
  if (S.view === 'procs') renderProcsPage();
}, 2000);
setInterval(() => {
  if (EXECUTOR || document.hidden || S.view === 'procs') return;
  procsLoad().then(drawProcsBadge).catch(() => {});
}, 6000);

// descrições longas das opções ficam em 2 linhas; o texto inteiro aparece na dica ao passar o mouse
document.addEventListener('mouseover', (e) => {
  const d = e.target.closest?.('.tc-desc');
  if (d && !d.title && d.scrollHeight > d.clientHeight + 2) d.title = d.textContent;
});

/* ------------------------------------------------------------ quadro (kanban) */
// Na fila · Rodando · Precisa de você · Pronto. Cada conversa aparece uma vez, na coluna mais urgente.
function procsBoard(d) {
  const cols = { queue: [], run: [], you: [], done: [] };
  const seen = new Set();
  const convOf = (id) => S.convs.find((x) => x.id === id);
  const filesOf = (c) => {
    if (!c) return [];
    const lastU = c.messages.map((m) => m.role).lastIndexOf('user');
    const ids = new Map(c.messages.slice(lastU + 1).flatMap((m) => m.tool_calls || []).map((t) => [t.id, t]));
    const out = new Set();
    for (const m of c.messages.slice(lastU + 1)) if (m.role === 'tool' && m.status === 'ok' && FILE_MUT.has(m.name)) { const p = parseArgs(ids.get(m.tool_call_id)?.function?.arguments)?.path; if (p) out.add(basename(p)); }
    return [...out];
  };
  const card = (col, o) => {
    if (o.conv) { if (seen.has(o.conv)) return; seen.add(o.conv); }
    const c = o.conv ? convOf(o.conv) : null;
    const files = o.files || filesOf(c);
    cols[col].push(h('div.kb-card' + (o.tone ? '.t-' + o.tone : ''), null,
      h('div.kb-top', null, h('span.kb-ico', { html: svg(o.icon || 'chat') }), h('b', { title: o.title }, o.title)),
      o.sub ? h('div.kb-sub', null, o.sub) : null,
      files.length ? h('div.kb-files', null, files.slice(0, 4).map((f) => h('span.kb-file', null, f)), files.length > 4 ? h('span.kb-file', null, '+' + (files.length - 4)) : null) : null,
      h('div.kb-acts', null, ...(o.acts || []), c ? procBtn(L('Abrir'), () => { selectConv(c.id); setView('chat'); }) : null)));
  };
  const stop = (id) => procBtn(L('Parar'), () => { const c = convOf(id); if (c?.goal?.status === 'active') goalStopBtn(c); else if (c?.bg) bgStop(c); else S.runs.get(id)?.abort(); setTimeout(renderProcsPage, 500); });

  // tarefas dos coordenadores ativos
  for (const c of S.convs) if (c.coord?.status === 'active') for (const t of c.coord.tasks || []) {
    const col = t.status === 'feita' ? 'done' : t.status === 'rodando' ? 'run' : ['reprovada', 'falhou', 'bloqueada'].includes(t.status) ? 'you' : 'queue';
    cols[col].push(h('div.kb-card' + (col === 'run' ? '.t-run' : col === 'you' ? '.t-warn' : ''), null,
      h('div.kb-top', null, h('span.kb-ico', { html: svg('users' in ICONS ? 'users' : 'layers') }), h('b', { title: t.title }, `[${t.id}] ${t.title}`)),
      h('div.kb-sub', null, `${t.role} · ${L(COORD_STATUS[t.status] || t.status)}${t.why ? ' · ' + t.why : ''}`),
      t.files?.length ? h('div.kb-files', null, t.files.slice(0, 4).map((f) => h('span.kb-file', null, basename(f)))) : null,
      h('div.kb-acts', null, procBtn(L('Abrir'), () => { selectConv(c.id); setView('chat'); }))));
  }
  // precisa de você
  for (const id of S.waiting) { const c = convOf(id); if (c) card('you', { conv: id, title: c.title, sub: L('Esperando sua permissão'), icon: 'alert', tone: 'warn' }); }
  for (const c of S.convs) if (c.goal && (c.goal.status === 'review' || c.goal.status === 'stuck')) card('you', { conv: c.id, title: c.goal.text, sub: L('Meta parada: {0}', c.goal.why || ''), icon: 'zap', tone: 'warn' });
  for (const c of S.convs) if (c.spec?.status === 'ready') card('you', { conv: c.id, title: c.spec.title || c.title, sub: L('Especificação pronta para revisar'), icon: 'fileText', tone: 'warn', acts: [procBtn(L('Revisar'), () => { selectConv(c.id); setView('chat'); openArtifact(c.spec.artId); })] });
  // rodando
  for (const id of S.runs.keys()) { const c = convOf(id); if (c) card('run', { conv: id, title: c.goal?.status === 'active' ? c.goal.text : c.title, sub: bgStatus(c), icon: c.goal?.status === 'active' ? 'zap' : 'chat', tone: 'run', acts: [stop(id)] }); }
  for (const j of d.jobs) {
    const c = convOf(j.conv);
    if (j.state === 'running') card('run', { conv: j.conv, title: c?.goal?.status === 'active' ? c.goal.text : (j.title || c?.title || j.conv), sub: (j.progress || L('Rodando')) + ' · ' + procAgo(Date.now() - j.created), icon: 'cloud', tone: 'run', acts: [stop(j.conv)] });
    else if (j.state === 'queued') card('queue', { conv: j.conv, title: j.title || c?.title || j.conv, sub: L('Na fila há {0}', procAgo(Date.now() - j.created)), icon: 'clock', acts: [stop(j.conv)] });
  }
  for (const j of d.shell.filter((x) => x.state === 'running')) card('run', { title: j.cmd, sub: L('comando · {0}', procAgo(j.ms)), icon: 'terminal', tone: 'run', files: [], acts: [procBtn(L('Saída'), () => procShellOut(j)), procBtn(L('Encerrar'), async () => { await api('/api/shell/kill', { id: j.id }).catch(() => {}); renderProcsPage(); })] });
  for (const s of (S.studies || []).filter((x) => x.state === 'running')) card('run', { title: s.title, sub: [L('passo {0}/14', s.tmsg.steps || 0), s.tmsg.doing || '', procAgo(Date.now() - s.startedAt)].filter(Boolean).join(' · '), icon: 'search', tone: 'run', files: [], acts: [procBtn(L('Parar'), () => { s.ac.abort(); setTimeout(renderProcsPage, 300); })] });
  if (d.media?.current) card('run', { title: d.media.current, sub: L('Transcrevendo com o Whisper'), icon: 'mic', tone: 'run', files: [] });
  // na fila
  if (d.media?.queued) card('queue', { title: L('{0} transcrições', d.media.queued), sub: L('Esperando a vez'), icon: 'mic', files: [] });
  for (const s of (S.schedules || []).filter((x) => x.on !== false)) { const e = d.sched[s.id] || {}; if (e.next && e.next - Date.now() < 86400000) card('queue', { title: s.name, sub: L('agendada · {0}', fmtStamp(e.next)), icon: 'clock', files: [], acts: [procBtn(L('Rodar agora'), () => schedRunNow(s.id))] }); }
  // pronto (últimas 24 h)
  const dayAgo = Date.now() - 86400000;
  for (const c of S.convs) {
    const last = [...c.messages].reverse().find((m) => m.role !== 'notice');
    if (last?.role === 'error' && !last.limit && (c.updatedAt || 0) > dayAgo) card('you', { conv: c.id, title: c.title, sub: L('Terminou com erro: {0}', String(last.content || '').slice(0, 90)), icon: 'alert', tone: 'err' });
  }
  for (const j of d.jobs.filter((x) => x.state === 'done' || x.state === 'error')) { if ((j.finished || j.created) < dayAgo) continue; const c = convOf(j.conv); card('done', { conv: j.conv, title: j.title || c?.title || j.conv, sub: (j.state === 'done' ? L('Terminou') : L('Falhou')) + ' · ' + fmtStamp(j.finished || j.created), icon: j.state === 'done' ? 'check' : 'alert', tone: j.state === 'done' ? 'ok' : 'err' }); }
  for (const c of S.convs) if (c.unseen) card('done', { conv: c.id, title: c.title, sub: L('Pronta (você ainda não viu)'), icon: 'check', tone: 'ok' });
  for (const c of S.convs) if (c.goal?.status === 'done' && (c.goal.endedAt || 0) > dayAgo) card('done', { conv: c.id, title: c.goal.text, sub: L('Meta alcançada · {0}', fmtStamp(c.goal.endedAt)), icon: 'check', tone: 'ok' });
  for (const j of d.shell.filter((x) => x.state !== 'running').slice(0, 4)) card('done', { title: j.cmd, sub: j.state === 'killed' ? L('encerrado') : L('código {0}', j.code ?? '?'), icon: 'terminal', tone: j.code === 0 ? 'ok' : 'err', files: [], acts: [procBtn(L('Saída'), () => procShellOut(j))] });

  const col = (k, title, empty) => h('section.kb-col.c-' + k, null,
    h('h3', null, title, cols[k].length ? h('span.proc-n', null, String(cols[k].length)) : null),
    cols[k].length ? h('div.kb-list', null, cols[k]) : h('p.kb-empty', null, empty));
  return h('div.kb-board', null,
    col('queue', L('Na fila'), L('Nada esperando.')),
    col('run', L('Rodando'), L('Nada rodando agora.')),
    col('you', L('Precisa de você'), L('Nada pendente com você.')),
    col('done', L('Pronto'), L('Nada terminado nas últimas 24 h.')));
}
