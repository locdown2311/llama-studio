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
    const s = { tool_call_id: `${tmsg.tool_call_id}-${t.id}-${tmsg.subs.length}`, agentId: `c${tmsg.subs.length}`, status: 'queued', task: `${label} · [${t.id}] ${t.title}`, files: t.role === 'implementar' ? t.files : [] };
    tmsg.subs.push(s); scheduleRender();
    return s;
  };
  const work = async (t, s, apiId, text) => {
    s.status = 'running'; scheduleRender();
    let r;
    try { r = await runExplorer({ task: text, files: t.role === 'implementar' ? t.files : [], cmd: t.role !== 'pesquisar' }, wctx, s, apiId, tmsg, `[${t.id}]`); }
    catch (e) { if (tctx.signal.aborted) throw e; r = { content: String(e.message || e), isError: true }; }
    s.status = r.isError ? 'error' : 'ok'; s.content = r.content; scheduleRender();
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
