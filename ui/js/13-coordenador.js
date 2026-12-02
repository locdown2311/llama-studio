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
/** Passos de cada trabalhador (mesmo numa meta sem limite): tarefa grande demais volta cedo e o coordenador divide. */
const COORD_STEPS = { pesquisar: 15, implementar: 40, testar: 20, revisar: 15 };
function coordSteps(role) { const v = Number(S.settings.coordSteps?.[role]); return v > 0 ? v : COORD_STEPS[role] || 20; }
/** O que o coordenador pode usar: ler um pouco, pesquisar, lembrar, e o quadro. Nada que escreva ou rode. */
const COORD_KEEP_GROUPS = ['read', 'web', 'history', 'memory', 'kb', 'coord'];
const COORD_TOOLS = new Set(['list_directory', 'read_file', 'search_files', 'web_search', 'web_fetch', 'recall_history', 'memory', 'search_knowledge', 'coord_plan', 'coord_run']);

function coordOn(conv) { return conv?.coord?.status === 'active'; }

/** "/coordenar ..." ou "/coord ...": as mesmas opções da meta (--conferir, --rodadas, --aqui). */
function parseCoord(raw) {
  const m = String(raw || '').trim().match(/^\/(?:coordenar|coord|coordinate)(?=\s|$)/i);
  if (!m) return null;
  let isolate = S.settings.coordIsolate === true;
  const txt = String(raw).trim().replace(/^\/\S+/, '/meta').replace(/--(?:isolar|isolate)\b/i, () => { isolate = true; return ''; }).replace(/--(?:junto|shared)\b/i, () => { isolate = false; return ''; });
  const g = parseGoal(txt);
  if (g) g.isolate = isolate;
  return g;
}

function coordStart(conv, g) {
  conv.coord = { text: g.text, at: Date.now(), tasks: [], status: 'active', isolate: !!g.isolate, mail: [] };
  S.coordView = conv.id; // abre direto no painel da equipe
  const item = goalStart(conv, g);
  const shown = L('Coordenar: {0}', g.text) + (g.check ? '\n' + L('Conferência: o comando `{0}` precisa terminar sem erro.', g.check) : '');
  const how = L('Você é o coordenador: não edita arquivos nem roda comandos, delega. Leia só o necessário para planejar. Monte com coord_plan um quadro que cubra o objetivo INTEIRO, em tarefas pequenas e verificáveis, cada uma com papel, detalhe completo (o trabalhador não vê esta conversa), dependências e, para implementar, os arquivos que ela pode mexer. Divida bem: cada trabalhador tem poucos passos, então uma tarefa de pesquisar cobre UMA fonte ou pergunta (uma pasta, um formato, um site), nunca \"a pasta inteira e a web\"; prefira de 3 a 8 tarefas pequenas em paralelo a 2 grandes, e diga em cada uma onde procurar e o que trazer no relatório. Execute com coord_run, leia os relatórios (eles dizem o que ficou faltando), corrija o plano com tarefas novas e rode de novo. Termine com testar e um resumo do que foi feito e do que falta. Ninguém está olhando: não pergunte, decida e siga.');
  // na conversa aparece só o pedido; as instruções vão junto para o modelo (como no /spec)
  return { ...item, content: shown, parts: [{ t: 'text', v: shown }], specNote: how + (item.specNote ? '\n\n' + item.specNote : ''), coord: true };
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
    pesquisar: L('Papel: pesquisador. Investigue e relate; não altere nada. Achou algo que outra tarefa da equipe vai precisar (um caminho, um formato, um nome)? Mande já com team_message, sem esperar o fim.'),
    implementar: L('Papel: implementador. Faça a mudança só nos arquivos permitidos, compile ou teste o que mexeu com run_command e relate o que mudou.'),
    testar: L('Papel: testador. Rode o build e os testes (run_command), confira o comportamento pedido e relate o que passou e o que falhou, com a saída relevante. Não altere arquivos.'),
    revisar: L('Papel: revisor. Confira se o pedido foi cumprido, lendo o código e rodando o que precisar. Não altere arquivos.'),
  }[t.role];
  return [
    head,
    L('Objetivo geral (contexto): {0}', conv.coord?.text || ''),
    manualNote(conv),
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
  const work = async (t, s, apiId, text, ctx = wctx, team = t.id) => {
    s.status = 'running'; s.t0 = Date.now(); scheduleRender();
    let r;
    try { r = await runExplorer({ task: text + coordTeamBrief(conv, t) + '\n\n' + L('Você tem até {0} passos. Se não der para terminar, pare antes e diga no relatório o que já tem e o que ficou faltando (o coordenador cria outra tarefa).', coordSteps(t.role)), files: t.role === 'implementar' ? t.files : [], cmd: t.role !== 'pesquisar', team: { conv, id: team }, maxSteps: coordSteps(t.role) }, ctx, s, apiId, tmsg, `[${t.id}]`); }
    catch (e) { if (tctx.signal.aborted) throw e; r = { content: String(e.message || e), isError: true }; }
    s.status = r.isError ? 'error' : 'ok'; s.content = r.content; s.t1 = Date.now(); scheduleRender();
    return r;
  };
  const runTask = async (t, apiId) => {
    t.status = 'rodando'; coordSyncTodos(conv); saveConvs();
    // cópia própria do repositório para quem implementa (com --isolar): build e testes não se atrapalham
    let iso = null;
    if (conv.coord.isolate && t.role === 'implementar') {
      iso = await coordWtOpen(tctx, t);
      if (iso.err) { t.isoNote = iso.err; iso = null; }
    }
    const ctx = iso ? { ...wctx, ws: iso.ws } : wctx;
    try { await runTaskIn(t, apiId, ctx); }
    finally {
      if (iso) {
        let keep = false;
        if (t.status === 'feita') { const m = await coordWtMerge(tctx, iso, t); if (!m.ok) { t.status = 'falhou'; t.why = m.why; keep = !!m.keep; } else t.merged = m.files; }
        if (!keep) await coordWtClose(tctx, iso);
      }
    }
    ran.push(t);
    coordSyncTodos(conv); saveConvs(); scheduleRender();
  };
  const runTaskIn = async (t, apiId, ctx) => {
    let feedback = '';
    for (;;) {
      t.tries = (t.tries || 0) + 1;
      const s = sub(t, { pesquisar: L('Pesquisa'), implementar: L('Implementação'), testar: L('Teste'), revisar: L('Revisão') }[t.role]);
      const r = await work(t, s, apiId, coordWorkerTask(conv, t, feedback), ctx);
      t.report = r.content; t.by = teamBy(s);
      if (r.isError) { t.status = 'falhou'; t.why = clipText(r.content, 160); break; }
      if (t.role !== 'implementar') {
        if (t.role === 'revisar' && /(?:VEREDITO|VERDICT):\s*(?:REPROVADO|REJECTED)/i.test(r.content)) { t.status = 'reprovada'; t.why = clipText(r.content.split(/(?:VEREDITO|VERDICT):\s*(?:REPROVADO|REJECTED)\s*[-:—]?\s*/i)[1] || '', 200); }
        else t.status = 'feita';
        break;
      }
      // revisão independente de toda implementação
      const rs = sub(t, L('Revisão'));
      const rv = await work({ ...t, role: 'revisar' }, rs, coordReviewerApi(apiId), coordReviewTask(conv, t, r.content), ctx, t.id + '-rev');
      const verdict = String(rv.content || '');
      t.review = clipText(verdict, 4000); t.reviewBy = teamBy(rs);
      const bad = !rv.isError && /(?:VEREDITO|VERDICT):\s*(?:REPROVADO|REJECTED)/i.test(verdict);
      if (!bad) { t.status = 'feita'; delete t.why; if (rv.isError || !/(?:VEREDITO|VERDICT):\s*(?:APROVADO|APPROVED)/i.test(verdict)) t.why = L('revisão sem veredito'); break; }
      feedback = verdict.split(/(?:VEREDITO|VERDICT):\s*(?:REPROVADO|REJECTED)\s*[-:—]?\s*/i)[1] || verdict;
      if (t.tries >= 2) { t.status = 'reprovada'; t.why = clipText(feedback, 200); break; }
    }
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
  // parou no meio: o que estava rodando volta para a fila (senão fica "trabalhando" para sempre no painel)
  if (tctx.signal.aborted) for (const t of all) if (t.status === 'rodando') t.status = 'fila';
  coordSyncTodos(conv); saveConvs();
  if (tctx.signal.aborted) return { content: 'Cancelado.', isError: true };
  if (!ran.length) return { content: L('Nada para rodar: nenhuma tarefa na fila com as dependências feitas.') + '\n\n' + coordBoardText(conv), isError: false };
  const reports = ran.map((t) => `## [${t.id}] ${t.title} (${t.role} · ${t.by || ''}) — ${L(COORD_STATUS[t.status] || t.status)}\n${clipText(t.report || '', 3500)}`
    + (t.review ? `\n\n**${L('Revisão')} (${t.reviewBy || ''}):** ${clipText(t.review, 1500)}` : '')
    + (t.isoNote ? `\n\n_${t.isoNote}_` : '')).join('\n\n---\n\n');
  const toMe = (conv.coord.mail || []).filter((x) => x.to === 'coordenador' && !x.read);
  toMe.forEach((x) => { x.read = true; });
  const mailTxt = toMe.length ? '\n\n---\n\n' + L('Mensagens dos trabalhadores para você:') + '\n' + toMe.map((x) => `- [${x.from === 'usuario' ? L('usuário') : x.from}] ${x.text}`).join('\n') : '';
  return { content: reports + mailTxt + '\n\n---\n\n' + L('Quadro:') + '\n' + coordBoardText(conv) + '\n\n' + L('Corrija o plano para o que falhou ou foi reprovado (coord_plan com detalhe novo) e rode de novo; quando tudo estiver feito, teste e resuma.'), isError: false };
}

/** Fim da meta: o modo coordenador acaba junto. */
function coordEnd(conv) {
  if (conv.coord?.status !== 'active') return;
  conv.coord.status = 'done'; conv.coord.endedAt = Date.now();
  for (const t of conv.coord.tasks || []) if (t.status === 'rodando') t.status = 'fila';
  coordSyncTodos(conv);
}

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
  if (S.view === 'coord') coordPageSoon();
}
// relógio dos cartões enquanto há gente trabalhando
setInterval(() => { const c = cur(); if (coordShown(c) && (running(c) || c.bg)) drawCoordView(); }, 1000);

function drawCoordView(conv = cur(), box = $('#coord-view')) {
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
      co.isolate ? h('span', { title: L('Cada implementação trabalha numa cópia própria do repositório (git worktree)') }, L('cópias isoladas')) : null,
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
      now && t.wt ? h('div.cv-sub', null, L('numa cópia própria do repositório')) : null,
      t.status === 'feita' && t.role === 'implementar' && reviews.length ? h('div.cv-rev.ok', null, h('span', { html: svg('check') }), L('revisado por {0}', reviews.at(-1).runOn?.api || '') + (rej ? ' · ' + L('após correção') : '')) : null,
      t.why && t.status !== 'feita' ? h('div.cv-rev.bad', null, h('span', { html: svg('alert') }), t.why) : null);
  };
  const grid = h('div.cv-cols', null, ...cols.map(([k, title, st]) => {
    const list = tasks.filter((t) => st.includes(t.status));
    return h('div.cv-col.c-' + k, null, h('h3', null, title, h('span.proc-n', null, String(list.length))), ...list.map(card));
  }));
  // o seu recado vai em duas cópias (equipe e coordenador): no painel aparece uma só
  const mail = (co.mail || []).filter((x) => !(x.from === 'usuario' && x.to === 'coordenador')).slice(-12).reverse();
  const mailBox = mail.length || co.status === 'active' ? h('div.cv-mail', null, h('h3', null, L('Recados da equipe'), h('span.proc-n', null, String((co.mail || []).length))),
    ...(mail.length ? mail.map((x) => h('div.cv-msg', null, h('span.cv-id', null, x.from === 'usuario' ? L('você') : x.from), h('span.muted', null, '→ ' + x.to), h('span', null, x.text), h('span.muted.cv-when', null, fmtStamp(x.at))))
      : [h('p.muted.small', { style: { margin: 0 } }, L('Nenhum recado até agora. O que você escrever na caixa de mensagem enquanto a equipe trabalha chega a todos.'))])) : null;
  box.replaceChildren(head, grid, ...(mailBox ? [mailBox] : []));
}

/** Detalhe de uma tarefa: pedido, cada tentativa (quem, passos, relatório) e a revisão. */
function coordTaskModal(conv, t) {
  const ss = coordSubs(conv).get(t.id) || [];
  const body = h('div.cv-modal', null,
    h('div.cv-meta', null, h('span.cv-role', null, t.role), h('span', null, L(COORD_STATUS[t.status] || t.status)), t.deps?.length ? h('span', null, L('depois de {0}', t.deps.join(', '))) : null, t.files?.length ? h('span', null, t.files.join(', ')) : null),
    h('div.tool-sec-label', null, L('Pedido')), h('div.md', { html: md(t.detail || '') }),
    ...(() => { const ms = (conv.coord.mail || []).filter((x) => x.from === t.id || x.to === t.id || x.from === t.id + '-rev'); return ms.length ? [h('div.tool-sec-label', null, L('Recados')), ...ms.map((x) => h('div.cv-msg', null, h('span.cv-id', null, x.from), h('span.muted', null, '→ ' + x.to), h('span', null, x.text)))] : []; })(),
    t.merged?.length ? h('div.cv-sub', null, L('Trazido da cópia para a sua pasta: {0}', t.merged.join(', '))) : null,
    ...ss.map((s) => h('div.cv-try', null,
      h('div.tool-sec-label', null, `${s.kind || ''} · ${s.runOn ? teamBy(s) : ''} · ${s.status === 'running' ? L('trabalhando') : s.status === 'error' ? L('falhou') : L('terminou')}${s.t0 ? ' · ' + coordDur((s.t1 || Date.now()) - s.t0) : ''}`),
      (s._sub || s.sub || []).length ? h('div.substeps', null, ...(s._sub || s.sub).map((st) => h('div.substep.s-' + st.status, null, h('span', { html: svg(st.status === 'running' ? 'loader' : st.status === 'error' ? 'alert' : 'check', st.status === 'running' ? 'spin' : '') }), h('span.ss-name', null, st.name), h('span.ss-sub', null, st.summary || '')))) : null,
      s.content ? h('div.md.report', { html: md(s.content) }) : null)));
  modal({ title: `[${t.id}] ${t.title}`, wide: true, body });
}

/* ============================================================ equipe: mensagens entre trabalhadores
   Cada trabalhador recebe team_message: manda um recado para outra tarefa (pelo id), para todos ou para o
   coordenador. O recado entra no próximo passo de quem recebe (se ainda estiver trabalhando) e fica no painel;
   os do coordenador vão junto com os relatórios. */
const COORD_MAIL_TOOL = {
  type: 'function',
  function: {
    name: 'team_message',
    description: L('Manda um recado curto para outro membro da equipe: o id de outra tarefa (quem está fazendo ela recebe no próximo passo), "todos" ou "coordenador". Use para avisar algo que afeta o trabalho do outro (uma interface que você criou ou mudou, um arquivo que ele vai precisar, um problema que achou). Não use para conversa à toa.'),
    parameters: { type: 'object', properties: { to: { type: 'string', description: L('id da tarefa, "todos" ou "coordenador"') }, text: { type: 'string' } }, required: ['to', 'text'] },
  },
};

function coordMail(conv, from, to, text) {
  const co = conv.coord;
  if (!co) return { content: L('Sem equipe.'), isError: true };
  to = String(to || '').trim().replace(/^\[|\]$/g, '');
  text = String(text || '').trim().slice(0, 1500);
  if (!text) return { content: L('Recado vazio.'), isError: true };
  const known = to === 'todos' || to === 'all' || to === 'coordenador' || to === 'coordinator' || coordFind(conv, to);
  if (!known) return { content: L('Não existe a tarefa {0}. Tarefas: {1}', to, (co.tasks || []).map((t) => t.id).join(', ')), isError: true };
  const norm = to === 'all' ? 'todos' : to === 'coordinator' ? 'coordenador' : to;
  (co.mail ||= []).push({ from, to: norm, text, at: Date.now(), seen: [] });
  if (co.mail.length > 200) co.mail.splice(0, co.mail.length - 200);
  saveConvs(); scheduleRender();
  return { content: norm === 'coordenador' ? L('Recado guardado: o coordenador recebe junto com os relatórios.') : L('Recado entregue.'), isError: false };
}

/** Recados novos para este trabalhador (por tarefa; a revisão de uma tarefa recebe os da tarefa também). */
function coordInbox(conv, me) {
  const base = String(me).replace(/-rev$/, '');
  const out = [];
  for (const x of conv.coord?.mail || []) {
    if (x.from === me || x.from === base) continue;
    if (!(x.to === base || x.to === 'todos')) continue;
    if ((x.seen ||= []).includes(me)) continue;
    x.seen.push(me); out.push(x);
  }
  return out.length ? L('Recados da equipe:') + '\n' + out.map((x) => `- [${x.from === 'usuario' ? L('usuário (siga o que ele pedir)') : x.from}] ${x.text}`).join('\n') : '';
}

/** O que o trabalhador sabe da equipe ao começar: quem mais está trabalhando e em quê. */
function coordTeamBrief(conv, t) {
  const others = (conv.coord?.tasks || []).filter((x) => x.id !== t.id && ['rodando', 'fila', 'feita'].includes(x.status));
  if (!others.length) return '';
  return '\n\n' + L('Equipe (outras tarefas): {0}', others.slice(0, 15).map((x) => `[${x.id}] ${x.title} (${x.role}, ${L(COORD_STATUS[x.status] || x.status)}${x.files?.length ? ', ' + x.files.join(', ') : ''})`).join('; '))
    + '\n' + L('Se algo do seu trabalho afetar outra tarefa, avise com team_message.');
}

/* ============================================================ cópia própria do repositório (git worktree)
   Com --isolar, quem implementa trabalha numa worktree feita do estado atual da pasta (inclusive o que ainda não
   foi commitado, via "git stash create"). Aprovada a tarefa, as mudanças voltam para a sua pasta como um patch
   (git apply), sem commit no seu branch. Se não for repositório git, segue na pasta compartilhada. */
async function coordSh(tctx, ws, command) {
  try {
    const r = await api('/api/tools/call', { name: 'run_command', arguments: { command }, ws, run: tctx.conv?.id }, { signal: tctx.signal });
    const txt = String(r.content || '');
    const m = txt.match(/^\[(?:código de saída|exit code) (\S+)/);
    let body = txt.replace(/^\[[^\]]*\]\n?/, '');
    if (/^\((?:sem saída|no output)\)$/.test(body.trim())) body = '';
    const [out, err = ''] = body.split(/\n?\[stderr\]\n/);
    return { ok: !r.isError && (!m || m[1] === '0'), out: out.trim(), err: err.trim() };
  } catch (e) { return { ok: false, out: String(e.message || e) }; }
}
const qp = (p) => '"' + String(p).replace(/"/g, '') + '"';

async function coordWtOpen(tctx, t) {
  const ws = tctx.ws;
  const root = await coordSh(tctx, ws, 'git rev-parse --show-toplevel');
  if (!root.ok || !root.out) return { err: L('Não é um repositório git: a tarefa rodou na pasta compartilhada.') };
  const top = root.out.split('\n').pop().trim();
  const pre = (await coordSh(tctx, ws, 'git rev-parse --show-prefix')).out.split('\n').pop().trim().replace(/[\\/]+$/, '');
  const common = (await coordSh(tctx, ws, 'git rev-parse --path-format=absolute --git-common-dir')).out.split('\n').pop().trim();
  // o estado atual da pasta (arquivos rastreados, com o que não foi commitado); limpo = HEAD
  let base = (await coordSh(tctx, top, 'git stash create')).out.split('\n').pop().trim();
  if (!/^[0-9a-f]{7,40}$/.test(base)) base = (await coordSh(tctx, top, 'git rev-parse HEAD')).out.split('\n').pop().trim();
  if (!/^[0-9a-f]{7,40}$/.test(base)) return { err: L('Repositório sem nenhum commit: a tarefa rodou na pasta compartilhada.') };
  const dir = `${common || top + '/.git'}/studio-wt/${String(tctx.conv.id).slice(-8)}-${t.id}-${Date.now().toString(36)}`;
  const add = await coordSh(tctx, top, `git worktree add --detach ${qp(dir)} ${base}`);
  if (!add.ok) return { err: L('Não consegui criar a cópia (git worktree): {0}. A tarefa rodou na pasta compartilhada.', clipText(add.err || add.out, 200)) };
  t.wt = dir;
  return { top, dir, base, ws: pre ? dir + '/' + pre : dir };
}

/** Traz as mudanças aprovadas da cópia para a pasta (patch). */
async function coordWtMerge(tctx, iso, t) {
  await coordSh(tctx, iso.dir, 'git add -A');
  const st = await coordSh(tctx, iso.dir, `git diff --cached --name-only ${iso.base}`);
  const files = st.out.split('\n').map((x) => x.trim()).filter(Boolean);
  if (!files.length) return { ok: true, files: [] };
  const patch = `${iso.dir}/.studio.patch`;
  const d = await coordSh(tctx, iso.dir, `git diff --cached --binary --output=${qp(patch)} ${iso.base}`);
  if (!d.ok) return { ok: false, why: L('Não consegui gerar o patch: {0}', clipText(d.err || d.out, 160)) };
  const ap = await coordSh(tctx, iso.top, `git apply --whitespace=nowarn ${qp(patch)}`);
  if (!ap.ok) return { ok: false, keep: true, why: L('As mudanças não encaixaram na sua pasta (alguém mexeu nos mesmos arquivos?). A cópia ficou em {0} (patch: .studio.patch).', iso.dir) };
  if (tctx.ws === S.ws.path) for (const f of files) markFresh(f);
  return { ok: true, files };
}

async function coordWtClose(tctx, iso) {
  await coordSh(tctx, iso.top, `git worktree remove --force ${qp(iso.dir)}`);
}

/* ---- você fala com a equipe enquanto ela trabalha ----
   Com a coordenação rodando, o que você manda vira recado para todos os trabalhadores (entra no próximo passo de
   cada um) e para o coordenador (vai junto com os relatórios), em vez de esperar a rodada acabar. Em segundo plano,
   segue pelo mesmo canal das permissões até o executor. */
function coordUserMail(conv, text) {
  text = String(text || '').trim();
  if (!text) return false;
  const add = (c) => { (c.coord.mail ||= []).push({ from: 'usuario', to: 'todos', text, at: Date.now(), seen: [] }, { from: 'usuario', to: 'coordenador', text, at: Date.now(), seen: [] }); saveConvs(); scheduleRender(); };
  if (conv.bg && !EXECUTOR) api('/api/jobs/answer', { mail: { conv: conv.id, text } }).catch(() => {});
  add(conv);
  toast(L('Recado entregue à equipe: cada trabalhador recebe no próximo passo e o coordenador junto com os relatórios.'));
  return true;
}
/** No executor: recado que veio da tela. */
function coordMailIn(x) {
  const c = S.convs.find((y) => y.id === x.conv);
  if (!c?.coord) return;
  if ((c.coord.mail || []).some((m) => m.from === 'usuario' && m.text === x.text && Date.now() - m.at < 60000)) return;
  (c.coord.mail ||= []).push({ from: 'usuario', to: 'todos', text: x.text, at: Date.now(), seen: [] }, { from: 'usuario', to: 'coordenador', text: x.text, at: Date.now(), seen: [] });
  saveConvs();
}

// conversas de antes desta correção: tarefa presa em "rodando" numa coordenação que já acabou
setTimeout(() => { for (const c of S.convs || []) if (c.coord && c.coord.status !== 'active') for (const t of c.coord.tasks || []) if (t.status === 'rodando') t.status = 'fila'; }, 3000);
