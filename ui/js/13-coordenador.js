/* llama studio - /coordenar: um coordenador que planeja e delega, sem as mãos.
   "/coordenar <objetivo>" liga numa meta (rodadas até o juiz dizer pronto). O coordenador só lê pouco, monta um
   quadro de tarefas (coord_plan) e manda executar (coord_run): cada tarefa vai para um trabalhador com contexto
   próprio (papel pesquisar / implementar / testar / revisar), em paralelo quando não dividem arquivos, espalhados
   pelas APIs da equipe. Toda implementação passa por um revisor independente (outra API, de preferência a do
   auditor) com o pedido e o que mudou; reprovada, volta uma vez ao trabalhador com o motivo.
   O coordenador recebe só os relatórios: o contexto dele fica pequeno mesmo numa tarefa de horas. */
'use strict';

const COORD_STATUS = { fila: 'na fila', rodando: 'rodando', feita: 'feita', reprovada: 'reprovada', falhou: 'falhou', bloqueada: 'bloqueada' };
const COORD_ROLES = ['pesquisar', 'implementar', 'testar', 'revisar'];
/** O que o coordenador pode usar: ler um pouco, pesquisar, lembrar, e o quadro. Nada que escreva ou rode. */
const COORD_KEEP_GROUPS = ['read', 'web', 'history', 'memory', 'kb', 'coord'];
const COORD_TOOLS = new Set(['list_directory', 'read_file', 'search_files', 'web_search', 'web_fetch', 'recall_history', 'memory', 'search_knowledge', 'coord_plan', 'coord_run']);

function coordOn(conv) { return conv?.coord?.status === 'active'; }

/** "/coordenar ..." ou "/coord ...": as mesmas opções da meta (--conferir, --rodadas, --aqui). */
function parseCoord(raw) {
  const m = String(raw || '').trim().match(/^\/(?:coordenar|coord|coordinate)(?=\s|$)/i);
  if (!m) return null;
  return parseGoal(String(raw).trim().replace(/^\/\S+/, '/meta'));
}

function coordStart(conv, g) {
  conv.coord = { text: g.text, at: Date.now(), tasks: [], status: 'active' };
  S.coordView = conv.id; // abre direto no painel da equipe
  const item = goalStart(conv, g);
  const shown = L('Coordenar: {0}', g.text) + (g.check ? '\n' + L('Conferência: o comando `{0}` precisa terminar sem erro.', g.check) : '');
  const how = L('Você é o coordenador: não edita arquivos nem roda comandos, delega. Leia só o necessário para planejar (de preferência mande uma tarefa de pesquisar). Monte com coord_plan um quadro que cubra o objetivo INTEIRO, em tarefas pequenas e verificáveis, cada uma com papel, detalhe completo (o trabalhador não vê esta conversa), dependências e, para implementar, os arquivos que ela pode mexer. Execute com coord_run, leia os relatórios, corrija o plano (tarefas novas ou detalhes melhores para as reprovadas) e rode de novo. Termine com testar e um resumo do que foi feito e do que falta. Ninguém está olhando: não pergunte, decida e siga.');
  // na conversa aparece só o pedido; as instruções vão junto para o modelo (como no /spec)
  return { ...item, content: shown, parts: [{ t: 'text', v: shown }], specNote: how, coord: true };
}

/** Nota no prompt de sistema enquanto a conversa coordena. */
function coordNote(conv) {
  return L('# Modo coordenador\nVocê coordena trabalhadores; você mesmo não tem ferramentas de escrita nem de comandos. Fluxo: pesquisar → planejar → implementar → testar, com revisão independente de cada implementação. Tarefas independentes que não dividem arquivos rodam juntas: prefira várias tarefas pequenas a uma grande. Os relatórios dos trabalhadores são a sua fonte; confira o quadro antes de declarar pronto.')
    + (conv.coord?.text ? '\n' + L('Objetivo: {0}', conv.coord.text) : '');
}

function coordFind(conv, id) { return (conv.coord?.tasks || []).find((t) => t.id === id); }

/** Reflete o quadro na lista de etapas (painel de etapas, Processos e o fim da meta contam por ela). */
function coordSyncTodos(conv) {
  const map = { feita: 'done', rodando: 'in_progress' };
  conv.todos = (conv.coord?.tasks || []).map((t) => ({ text: `${t.id} · ${t.title}`, status: map[t.status] || 'pending' }));
  conv.todosAt = Date.now();
}

function coordBoardText(conv) {
  const ts = conv.coord?.tasks || [];
  if (!ts.length) return L('Quadro vazio.');
  return ts.map((t) => `- [${t.id}] ${t.title} · ${t.role} · ${L(COORD_STATUS[t.status] || t.status)}`
    + (t.deps?.length ? ' · ' + L('depois de {0}', t.deps.join(', ')) : '')
    + (t.files?.length ? ' · ' + t.files.join(', ') : '')
    + (t.why ? ' · ' + t.why : '')).join('\n');
}

/** coord_plan: cria/atualiza tarefas. */
function coordPlan(conv, args) {
  if (!conv.coord) conv.coord = { text: '', at: Date.now(), tasks: [], status: 'active' };
  const tasks = conv.coord.tasks;
  let list = args?.tasks;
  if (typeof list === 'string') { try { list = JSON.parse(list); } catch { list = null; } }
  const rm = (Array.isArray(args?.remove) ? args.remove : []).map(String);
  if (rm.length) conv.coord.tasks = tasks.filter((t) => !rm.includes(t.id));
  const errs = [];
  for (const x of Array.isArray(list) ? list : []) {
    const id = String(x?.id || '').trim().replace(/\s+/g, '-').slice(0, 24);
    if (!id) { errs.push(L('tarefa sem id')); continue; }
    const role = COORD_ROLES.includes(x.role) ? x.role : 'pesquisar';
    const files = (Array.isArray(x.files) ? x.files : []).map(String).map((p) => p.trim()).filter(Boolean);
    if (role === 'implementar' && !files.length) errs.push(L('{0}: implementar precisa de files', id));
    const deps = (Array.isArray(x.deps) ? x.deps : []).map(String).filter((d) => d !== id);
    const old = coordFind(conv, id);
    const detail = String(x.detail || '').trim();
    if (old) {
      const changed = detail && detail !== old.detail;
      Object.assign(old, { title: String(x.title || old.title), role, deps, files, detail: detail || old.detail });
      // detalhe novo numa tarefa que não deu certo (ou que você quer refazer): volta para a fila
      if (changed) { old.status = 'fila'; old.tries = 0; delete old.why; }
    } else conv.coord.tasks.push({ id, title: String(x.title || id), role, deps, files, detail, status: 'fila', tries: 0 });
  }
  // dependência de tarefa que não existe
  for (const t of conv.coord.tasks) for (const d of t.deps || []) if (!coordFind(conv, d)) errs.push(L('{0} depende de {1}, que não existe', t.id, d));
  coordSyncTodos(conv);
  saveConvs(); scheduleRender();
  return { content: (errs.length ? L('Atenção: {0}', errs.join('; ')) + '\n\n' : '') + L('Quadro:') + '\n' + coordBoardText(conv), isError: false };
}

/** Escopos de escrita que se cruzam. */
function coordClash(ws, a, b) {
  const pa = (a.role === 'implementar' ? a.files : []).map((p) => normPath(ws, p));
  const pb = (b.role === 'implementar' ? b.files : []).map((p) => normPath(ws, p));
  return pa.some((x) => pb.some((y) => x === y || x.startsWith(y + '\\') || y.startsWith(x + '\\')));
}

function coordWorkerTask(conv, t, feedback) {
  const head = {
    pesquisar: L('Papel: pesquisador. Investigue e relate; não altere nada.'),
    implementar: L('Papel: implementador. Faça a mudança só nos arquivos permitidos, compile ou teste o que mexeu com run_command e relate o que mudou.'),
    testar: L('Papel: testador. Rode o build e os testes (run_command), confira o comportamento pedido e relate o que passou e o que falhou, com a saída relevante. Não altere arquivos.'),
    revisar: L('Papel: revisor. Confira se o pedido foi cumprido, lendo o código e rodando o que precisar. Não altere arquivos.'),
  }[t.role];
  return [
    head,
    L('Objetivo geral (contexto): {0}', conv.coord?.text || ''),
    L('Sua tarefa [{0}] {1}:\n{2}', t.id, t.title, t.detail),
    feedback ? L('A revisão anterior reprovou o trabalho:\n{0}\nCorrija isso.', feedback) : '',
  ].filter(Boolean).join('\n\n');
}

/** Revisor independente: o pedido + o que mudou; termina com VEREDITO. */
function coordReviewTask(conv, t, report) {
  return [
    L('Papel: revisor independente. Outro agente fez a tarefa abaixo; você confere se ela foi cumprida de verdade. Leia os arquivos alterados, rode build/testes se fizer sentido, procure o que ficou faltando ou quebrado. Não altere arquivos.'),
    L('Objetivo geral: {0}', conv.coord?.text || ''),
    L('Tarefa [{0}] {1}:\n{2}', t.id, t.title, t.detail),
    L('Arquivos que ela podia alterar: {0}', (t.files || []).join(', ')),
    L('Relatório de quem fez:\n{0}', clipText(report, 6000)),
    L('Termine o relatório com uma linha exatamente assim: "VEREDITO: APROVADO" ou "VEREDITO: REPROVADO - <o que precisa corrigir>".'),
  ].join('\n\n');
}

/** API do revisor: a do auditor, se houver e não for a de quem fez; senão outra da equipe. */
function coordReviewerApi(not) {
  const aud = apiFor('auditor');
  if (aud && aud !== not && !apiCooled(aud)) return aud;
  return apiForAll('explorer').find((id) => id !== not && !apiCooled(id)) || not || null;
}

/** coord_run: executa o que estiver pronto, em ondas. */
async function coordRun(args, tctx, tmsg) {
  const conv = tctx.conv;
  const all = conv.coord?.tasks || [];
  if (!all.length) return { content: L('O quadro está vazio: monte as tarefas com coord_plan primeiro.'), isError: true };
  const only = Array.isArray(args?.ids) && args.ids.length ? new Set(args.ids.map(String)) : null;
  // os trabalhadores usam as ferramentas da conversa (o coordenador é que fica sem elas)
  const wctx = { ...tctx, groups: tctx.allGroups || tctx.groups, plan: false };
  tmsg.subs = [];
  const ran = [];
  const sub = (t, label) => {
    const s = { tool_call_id: `${tmsg.tool_call_id}-${t.id}-${tmsg.subs.length}`, agentId: `c${tmsg.subs.length}`, status: 'queued', task: `${label} · [${t.id}] ${t.title}`, files: t.role === 'implementar' ? t.files : [], taskId: t.id, kind: label };
    tmsg.subs.push(s); scheduleRender();
    return s;
  };
  const work = async (t, s, apiId, text) => {
    s.status = 'running'; s.t0 = Date.now(); scheduleRender();
    let r;
    try { r = await runExplorer({ task: text, files: t.role === 'implementar' ? t.files : [], cmd: t.role !== 'pesquisar' }, wctx, s, apiId, tmsg, `[${t.id}]`); }
    catch (e) { if (tctx.signal.aborted) throw e; r = { content: String(e.message || e), isError: true }; }
    s.status = r.isError ? 'error' : 'ok'; s.content = r.content; s.t1 = Date.now(); scheduleRender();
    return r;
  };
  const runTask = async (t, apiId) => {
    t.status = 'rodando'; coordSyncTodos(conv); saveConvs();
    let feedback = '';
    for (;;) {
      t.tries = (t.tries || 0) + 1;
      const s = sub(t, { pesquisar: L('Pesquisa'), implementar: L('Implementação'), testar: L('Teste'), revisar: L('Revisão') }[t.role]);
      const r = await work(t, s, apiId, coordWorkerTask(conv, t, feedback));
      t.report = r.content; t.by = teamBy(s);
      if (r.isError) { t.status = 'falhou'; t.why = clipText(r.content, 160); break; }
      if (t.role !== 'implementar') {
        if (t.role === 'revisar' && /(?:VEREDITO|VERDICT):\s*(?:REPROVADO|REJECTED)/i.test(r.content)) { t.status = 'reprovada'; t.why = clipText(r.content.split(/(?:VEREDITO|VERDICT):\s*(?:REPROVADO|REJECTED)\s*[-:—]?\s*/i)[1] || '', 200); }
        else t.status = 'feita';
        break;
      }
      // revisão independente de toda implementação
      const rs = sub(t, L('Revisão'));
      const rv = await work({ ...t, role: 'revisar' }, rs, coordReviewerApi(apiId), coordReviewTask(conv, t, r.content));
      const verdict = String(rv.content || '');
      t.review = clipText(verdict, 4000); t.reviewBy = teamBy(rs);
      const bad = !rv.isError && /(?:VEREDITO|VERDICT):\s*(?:REPROVADO|REJECTED)/i.test(verdict);
      if (!bad) { t.status = 'feita'; delete t.why; if (rv.isError || !/(?:VEREDITO|VERDICT):\s*(?:APROVADO|APPROVED)/i.test(verdict)) t.why = L('revisão sem veredito'); break; }
      feedback = verdict.split(/(?:VEREDITO|VERDICT):\s*(?:REPROVADO|REJECTED)\s*[-:—]?\s*/i)[1] || verdict;
      if (t.tries >= 2) { t.status = 'reprovada'; t.why = clipText(feedback, 200); break; }
    }
    ran.push(t);
    coordSyncTodos(conv); saveConvs(); scheduleRender();
  };
  for (let wave = 0; wave < 50 && !tctx.signal.aborted; wave++) {
    // dependência que não vai mais acontecer: a tarefa fica bloqueada
    for (const t of all) if (t.status === 'fila' && (t.deps || []).some((d) => ['falhou', 'reprovada', 'bloqueada'].includes(coordFind(conv, d)?.status))) { t.status = 'bloqueada'; t.why = L('depende de uma tarefa que não deu certo'); }
    const ready = all.filter((t) => t.status === 'fila' && (!only || only.has(t.id)) && (t.deps || []).every((d) => coordFind(conv, d)?.status === 'feita'));
    if (!ready.length) break;
    // uma onda: tarefas que não dividem arquivos
    const pick = [];
    for (const t of ready) if (!pick.some((p) => coordClash(tctx.ws, p, t))) pick.push(t);
    tmsg.phase = L('Onda {0}: {1} tarefa(s)', wave + 1, pick.length); scheduleRender();
    await teamRun(pick.length, (i, apiId) => runTask(pick[i], apiId), tctx.signal);
  }
  delete tmsg.phase;
  coordSyncTodos(conv); saveConvs();
  if (tctx.signal.aborted) return { content: 'Cancelado.', isError: true };
  if (!ran.length) return { content: L('Nada para rodar: nenhuma tarefa na fila com as dependências feitas.') + '\n\n' + coordBoardText(conv), isError: false };
  const reports = ran.map((t) => `## [${t.id}] ${t.title} (${t.role} · ${t.by || ''}) — ${L(COORD_STATUS[t.status] || t.status)}\n${clipText(t.report || '', 3500)}`
    + (t.review ? `\n\n**${L('Revisão')} (${t.reviewBy || ''}):** ${clipText(t.review, 1500)}` : '')).join('\n\n---\n\n');
  return { content: reports + '\n\n---\n\n' + L('Quadro:') + '\n' + coordBoardText(conv) + '\n\n' + L('Corrija o plano para o que falhou ou foi reprovado (coord_plan com detalhe novo) e rode de novo; quando tudo estiver feito, teste e resuma.'), isError: false };
}

/** Fim da meta: o modo coordenador acaba junto. */
function coordEnd(conv) { if (conv.coord?.status === 'active') { conv.coord.status = 'done'; conv.coord.endedAt = Date.now(); } }

function coordItems(f) {
  if (f && !'coordenar'.startsWith(f) && !'coord'.startsWith(f)) return [];
  return [{ kind: 'prompt', id: 'coordenar', name: L('Coordenar: planejar e delegar para trabalhadores'), desc: L('Um coordenador divide o objetivo em tarefas e cada trabalhador faz uma, com revisão'), prompt: { id: 'coordenar', title: 'coordenar', text: '/coordenar ' } }];
}

/* ============================================================ painel da equipe
   Na conversa coordenada, o cabeçalho ganha "Conversa | Equipe". A Equipe mostra o quadro ao vivo: cada tarefa com
   o papel, a API que está trabalhando, o passo, o que está fazendo agora, o tempo e a revisão. Clicar abre os passos
   e os relatórios de cada tentativa. */
function coordSubs(conv) {
  const by = new Map();
  for (const m of conv.messages) if (m.role === 'tool' && m.name === 'coord_run') for (const s of m.subs || []) {
    const id = s.taskId || (String(s.task).match(/\[([^\]]+)\]/) || [])[1];
    if (!id) continue;
    if (!by.has(id)) by.set(id, []);
    by.get(id).push(s);
  }
  return by;
}

function coordDur(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? s + ' s' : s < 3600 ? Math.floor(s / 60) + ' min ' + String(s % 60).padStart(2, '0') + ' s' : Math.floor(s / 3600) + ' h ' + Math.floor((s % 3600) / 60) + ' min';
}

function coordShown(conv) { return !!conv?.coord && S.coordView === conv.id; }

/** Chamado a cada desenho da conversa. */
let coordT = 0;
function coordTick() {
  const conv = cur();
  const seg = $('#coord-seg');
  if (!seg) return;
  const has = !!conv?.coord;
  seg.hidden = !has;
  const show = has && coordShown(conv);
  $('#messages').hidden = show;
  $('#coord-view').hidden = !show;
  if (!has) return;
  const run = (conv.coord.tasks || []).filter((t) => t.status === 'rodando').length;
  seg.innerHTML = '';
  seg.append(
    h('button' + (show ? '' : '.on'), { type: 'button', onclick: () => { S.coordView = null; coordTick(); renderMessages(false); } }, L('Conversa')),
    h('button' + (show ? '.on' : ''), { type: 'button', onclick: () => { S.coordView = conv.id; coordTick(); } }, L('Equipe'), run ? h('span.coord-dot', null, String(run)) : null));
  if (show && !coordT) coordT = setTimeout(() => { coordT = 0; drawCoordView(); }, 250);
}
// relógio dos cartões enquanto há gente trabalhando
setInterval(() => { const c = cur(); if (coordShown(c) && (running(c) || c.bg)) drawCoordView(); }, 1000);

function drawCoordView() {
  const conv = cur();
  const box = $('#coord-view');
  if (!box || !conv?.coord || box.hidden) return;
  const co = conv.coord;
  const tasks = co.tasks || [];
  const subs = coordSubs(conv);
  const n = (st) => tasks.filter((t) => st.includes(t.status)).length;
  const done = n(['feita']), bad = n(['reprovada', 'falhou', 'bloqueada']), runN = n(['rodando']);
  const live = running(conv) || !!conv.bg;
  const runMsg = [...conv.messages].reverse().find((m) => m.role === 'tool' && m.name === 'coord_run');
  const phase = live && runMsg?.status === 'running' ? runMsg.phase : '';
  const apis = new Set(); for (const ss of subs.values()) for (const s of ss) if (s.status === 'running' && s.runOn?.api) apis.add(s.runOn.api);

  const head = h('div.cv-head', null,
    h('div.cv-title', null, h('span.cv-ico', { html: svg('layers') }), h('b', { title: co.text }, co.text || conv.title),
      h('span.cv-state.' + (co.status === 'active' ? (live ? 'run' : 'idle') : 'end'), null, co.status === 'active' ? (live ? L('trabalhando') : L('parado')) : L('concluído'))),
    h('div.cv-bar', null, h('i', { style: { width: (tasks.length ? Math.round(done * 100 / tasks.length) : 0) + '%' } })),
    h('div.cv-stats', null,
      h('span', null, L('{0} de {1} feitas', done, tasks.length)),
      runN ? h('span.run', null, L('{0} rodando', runN)) : null,
      bad ? h('span.bad', null, L('{0} com problema', bad)) : null,
      apis.size ? h('span', null, L('APIs: {0}', [...apis].join(', '))) : null,
      phase ? h('span', null, phase) : null,
      h('span.spacer'),
      h('span.muted', null, coordDur((co.endedAt || Date.now()) - co.at))));

  if (!tasks.length) {
    box.replaceChildren(head, h('div.cv-empty', null, live ? [h('span', { html: svg('loader', 'spin') }), ' ', L('O coordenador está montando o plano: {0}', bgStatus(conv))] : L('Ainda sem tarefas.')));
    return;
  }

  const cols = [
    ['fila', L('Na fila'), ['fila']],
    ['run', L('Trabalhando'), ['rodando']],
    ['done', L('Feitas'), ['feita']],
    ['bad', L('Com problema'), ['reprovada', 'falhou', 'bloqueada']],
  ];
  const card = (t) => {
    const ss = subs.get(t.id) || [];
    const s = ss.filter((x) => x.status === 'running').at(-1) || ss.at(-1);
    const lastStep = s?._sub?.at(-1) || s?.sub?.at(-1);
    const now = t.status === 'rodando' && s?.status === 'running';
    const reviews = ss.filter((x) => x.kind === L('Revisão') && x.status !== 'running');
    const rej = t.role === 'implementar' && (t.tries || 0) > 1;
    return h('div.cv-card.r-' + t.role + (now ? '.live' : '') + '.s-' + t.status, { onclick: () => coordTaskModal(conv, t) },
      h('div.cv-top', null, h('span.cv-id', null, t.id), h('b', { title: t.title }, t.title)),
      h('div.cv-meta', null,
        h('span.cv-role', null, L({ pesquisar: 'pesquisa', implementar: 'implementa', testar: 'testa', revisar: 'revisa' }[t.role])),
        now && s.kind ? h('span.cv-kind', null, s.kind) : null,
        s?.runOn?.api ? h('span.cv-api', { title: teamBy(s) }, s.runOn.api) : null,
        now && s.steps ? h('span', null, L('passo {0}', s.steps)) : null,
        s?.t0 ? h('span.muted', null, coordDur((now ? Date.now() : s.t1 || Date.now()) - s.t0)) : null),
      now ? h('div.cv-doing', null, h('span', { html: svg('loader', 'spin') }), ' ', s.doing || lastStep?.summary || L('pensando')) : null,
      t.deps?.length && t.status === 'fila' ? h('div.cv-sub', null, L('depois de {0}', t.deps.join(', '))) : null,
      t.files?.length ? h('div.kb-files', null, t.files.slice(0, 3).map((f) => h('span.kb-file', null, basename(f))), t.files.length > 3 ? h('span.kb-file', null, '+' + (t.files.length - 3)) : null) : null,
      t.status === 'feita' && t.role === 'implementar' && reviews.length ? h('div.cv-rev.ok', null, h('span', { html: svg('check') }), L('revisado por {0}', reviews.at(-1).runOn?.api || '') + (rej ? ' · ' + L('após correção') : '')) : null,
      t.why && t.status !== 'feita' ? h('div.cv-rev.bad', null, h('span', { html: svg('alert') }), t.why) : null);
  };
  const grid = h('div.cv-cols', null, ...cols.map(([k, title, st]) => {
    const list = tasks.filter((t) => st.includes(t.status));
    return h('div.cv-col.c-' + k, null, h('h3', null, title, h('span.proc-n', null, String(list.length))), ...list.map(card));
  }));
  box.replaceChildren(head, grid);
}

/** Detalhe de uma tarefa: pedido, cada tentativa (quem, passos, relatório) e a revisão. */
function coordTaskModal(conv, t) {
  const ss = coordSubs(conv).get(t.id) || [];
  const body = h('div.cv-modal', null,
    h('div.cv-meta', null, h('span.cv-role', null, t.role), h('span', null, L(COORD_STATUS[t.status] || t.status)), t.deps?.length ? h('span', null, L('depois de {0}', t.deps.join(', '))) : null, t.files?.length ? h('span', null, t.files.join(', ')) : null),
    h('div.tool-sec-label', null, L('Pedido')), h('div.md', { html: md(t.detail || '') }),
    ...ss.map((s) => h('div.cv-try', null,
      h('div.tool-sec-label', null, `${s.kind || ''} · ${s.runOn ? teamBy(s) : ''} · ${s.status === 'running' ? L('trabalhando') : s.status === 'error' ? L('falhou') : L('terminou')}${s.t0 ? ' · ' + coordDur((s.t1 || Date.now()) - s.t0) : ''}`),
      (s._sub || s.sub || []).length ? h('div.substeps', null, ...(s._sub || s.sub).map((st) => h('div.substep.s-' + st.status, null, h('span', { html: svg(st.status === 'running' ? 'loader' : st.status === 'error' ? 'alert' : 'check', st.status === 'running' ? 'spin' : '') }), h('span.ss-name', null, st.name), h('span.ss-sub', null, st.summary || '')))) : null,
      s.content ? h('div.md.report', { html: md(s.content) }) : null)));
  modal({ title: `[${t.id}] ${t.title}`, wide: true, body });
}
