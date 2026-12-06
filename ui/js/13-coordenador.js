/* llama studio - /coordenar: um coordenador que planeja e delega, sem as mãos.
   "/coordenar <objetivo>" liga numa meta (rodadas até o juiz dizer pronto). O coordenador só lê pouco, monta um
   quadro de tarefas (coord_plan) e manda executar (coord_run): cada tarefa vai para um trabalhador com contexto
   próprio (papel pesquisar / implementar / testar / revisar), em paralelo quando não dividem arquivos, espalhados
   pelas APIs da equipe. Toda implementação passa por um revisor independente (outra API, de preferência a do
   auditor) com o pedido e o que mudou; reprovada, volta uma vez ao trabalhador com o motivo.
   O coordenador recebe só os relatórios: o contexto dele fica pequeno mesmo numa tarefa de horas. */
'use strict';

const COORD_STATUS = { fila: 'na fila', rodando: 'rodando', feita: 'feita', reprovada: 'reprovada', falhou: 'falhou', bloqueada: 'bloqueada', cancelada: 'cancelada' };
const COORD_ACS = new Map(); // conv:tarefa -> AbortController do trabalhador
const COORD_ROLES = ['pesquisar', 'implementar', 'testar', 'revisar'];
/** Passos de cada trabalhador (mesmo numa meta sem limite): tarefa grande demais volta cedo e o coordenador divide. */
const COORD_STEPS = { pesquisar: 15, implementar: 40, testar: 20, revisar: 15 };
function coordSteps(role) { const v = Number(S.settings.coordSteps?.[role]); return v > 0 ? v : COORD_STEPS[role] || 20; }
/** O que o coordenador pode usar: ler um pouco, pesquisar, lembrar, e o quadro. Nada que escreva ou rode. */
const COORD_KEEP_GROUPS = ['read', 'web', 'history', 'memory', 'kb', 'coord'];
const COORD_TOOLS = new Set(['list_directory', 'read_file', 'search_files', 'web_search', 'web_fetch', 'recall_history', 'memory', 'search_knowledge', 'coord_plan', 'coord_run']);

function coordOn(conv) {
  // meta de coordenação retomada por um caminho que não religou o coordenador: religa (só a meta encerra o modo)
  if (conv?.coord && conv.coord.status !== 'active' && conv.goal?.status === 'active') { conv.coord.status = 'active'; delete conv.coord.endedAt; }
  return conv?.coord?.status === 'active';
}

/** "/coordenar ..." ou "/coord ...": as mesmas opções da meta (--conferir, --rodadas, --aqui). */
function parseCoord(raw) {
  const m = String(raw || '').trim().match(/^\/(?:coordenar|coord|coordinate)(?=\s|$)/i);
  if (!m) return null;
  let isolate = S.settings.coordIsolate === true;
  let approve = S.settings.coordApprove === true;
  const txt = String(raw).trim().replace(/^\/\S+/, '/meta').replace(/--(?:isolar|isolate)\b/i, () => { isolate = true; return ''; }).replace(/--(?:junto|shared)\b/i, () => { isolate = false; approve = false; return ''; }).replace(/--(?:aprovar|approve)\b/i, () => { approve = true; return ''; });
  const g = parseGoal(txt);
  // aprovar no fim só existe com cópias isoladas (é nelas que as mudanças esperam)
  if (g) { g.approve = approve; g.isolate = isolate || approve; }
  return g;
}

function coordStart(conv, g) {
  api("/api/nivel/sinal", { sinal: "coordenacao" }).catch(() => {});
  conv.coord = { text: g.text, at: Date.now(), tasks: [], status: 'active', isolate: !!g.isolate, approve: !!g.approve, mail: [] };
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
      Object.assign(old, { title: String(x.title || old.title), role, deps, files, detail: detail || old.detail, area: coordAreaOf(x, files) || old.area });
      // detalhe novo numa tarefa que não deu certo (ou que você quer refazer): volta para a fila
      if (changed) { old.status = 'fila'; old.tries = 0; delete old.why; }
    } else conv.coord.tasks.push({ id, title: String(x.title || id), role, deps, files, detail, area: coordAreaOf(x, files), status: 'fila', tries: 0 });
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
    testar: L('Papel: testador. Rode o build e os testes (run_command), confira o comportamento pedido e relate o que passou e o que falhou, com a saída relevante. Não altere arquivos.') + (S.settings.coordEvidence !== false ? ' ' + L('Se o projeto tem interface que abre no navegador (página, app web, jogo web), suba-o se preciso (run_command com o servidor em segundo plano), abra com browser_navigate e tire browser_screenshot do que foi pedido funcionando: a captura vai para o cartão como evidência. Cite no relatório o que cada captura mostra.') : ''),
    revisar: L('Papel: revisor. Confira se o pedido foi cumprido, lendo o código e rodando o que precisar. Não altere arquivos.'),
  }[t.role];
  return [
    head,
    L('Objetivo geral (contexto): {0}', conv.coord?.text || ''),
    manualNote(conv),
    L('Sua tarefa [{0}] {1}:\n{2}', t.id, t.title, t.detail),
    feedback ? L('A revisão anterior reprovou o trabalho:\n{0}\nCorrija isso.', feedback) : '',
    t.userFix ? L('O usuário viu o resultado anterior e pediu esta correção (prioridade): {0}', t.userFix) + (t.report ? '\n' + L('Relatório anterior: {0}', clipText(t.report, 1500)) : '') : '',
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
    try { r = await runExplorer({ task: text + coordAreaMemory(conv, t) + coordTeamBrief(conv, t) + '\n\n' + L('Você tem até {0} passos. Se não der para terminar, pare antes e diga no relatório o que já tem e o que ficou faltando (o coordenador cria outra tarefa).', coordSteps(t.role)), files: t.role === 'implementar' ? t.files : [], cmd: t.role !== 'pesquisar', team: { conv, id: team }, maxSteps: coordSteps(t.role), evidence: t.role === 'testar' && S.settings.coordEvidence !== false }, ctx, s, apiId, tmsg, `[${t.id}]`); }
    catch (e) { if (ctx.signal.aborted) throw e; r = { content: String(e.message || e), isError: true }; }
    s.status = r.isError ? 'error' : 'ok'; s.content = r.content; s.t1 = Date.now(); scheduleRender();
    if (s.shots?.length) t.shots = [...(t.shots || []), ...s.shots].slice(-8);
    if (t.area && team === t.id) ((conv.coord.areas ||= {})[t.area] ||= {}).api = apiId;
    return r;
  };
  const runTask = async (t, apiId) => {
    t.status = 'rodando'; coordSyncTodos(conv); saveConvs();
    // cópia própria do repositório para quem implementa (com --isolar): build e testes não se atrapalham
    let iso = null;
    const approve = !!conv.coord.approve;
    // com aprovação no fim, a sua pasta ainda não tem nada: quem testa também trabalha numa cópia, com as mudanças
    // feitas até aqui aplicadas
    if ((conv.coord.isolate && t.role === 'implementar') || (approve && t.role === 'testar')) {
      iso = await coordWtOpen(tctx, t, approve ? coordPendingPatches(conv) : []);
      if (iso.err) { t.isoNote = iso.err; iso = null; }
    }
    // cada tarefa tem o próprio "parar" (você pode cancelar uma só pelo cartão)
    const tac = new AbortController();
    const onStop = () => tac.abort();
    tctx.signal.addEventListener('abort', onStop);
    COORD_ACS.set(conv.id + ':' + t.id, tac);
    const ctx = { ...(iso ? { ...wctx, ws: iso.ws } : wctx), signal: tac.signal };
    try { await runTaskIn(t, apiId, ctx); if (t.status === 'feita') delete t.userFix; }
    catch (e) { if (tctx.signal.aborted) throw e; }
    finally {
      tctx.signal.removeEventListener('abort', onStop);
      COORD_ACS.delete(conv.id + ':' + t.id);
      if (tac.signal.aborted && !tctx.signal.aborted) { t.status = 'cancelada'; t.why = L('cancelada por você'); }
    }
    // fecha a cópia (com a mudança aprovada já trazida para a sua pasta)
    {
      if (iso) {
        let keep = false;
        if (t.status === 'feita' && t.role === 'implementar' && approve) {
          // espera você: o patch fica guardado e a cópia continua aberta até aplicar ou descartar no cartão final
          const p = await coordWtPatch(tctx, iso);
          if (!p.ok) { t.status = 'falhou'; t.why = p.why; }
          else if (p.files.length) { t.pending = { top: iso.top, dir: iso.dir, patch: p.patch, files: p.files }; keep = true; }
        } else if (t.status === 'feita' && t.role === 'implementar') { const m = await coordWtMerge(tctx, iso, t); if (!m.ok) { t.status = 'falhou'; t.why = m.why; keep = !!m.keep; } else t.merged = m.files; }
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
  // sem ondas: cada tarefa começa assim que as dependências dela terminam e há uma vaga numa API da equipe
  // (antes, a próxima onda esperava a mais lenta da atual, mesmo com tarefas já liberadas)
  const inflight = new Map(); // tarefa -> { p, api }
  const pickApi = (t) => {
    const team = apiForAll('explorer').filter((id) => !apiCooled(id));
    if (!team.length) return inflight.size ? undefined : null; // sem equipe: o modelo local, uma por vez
    const used = (id) => [...inflight.values()].filter((x) => x.api === id).length;
    // a área continua com quem já trabalhou nela (mesmo modelo e o cache do prompt quente)
    const prev = t?.area && S.settings.coordAreas !== false && conv.coord.areas?.[t.area]?.api;
    if (prev && team.includes(prev) && used(prev) < explorerConc(prev)) return prev;
    let best;
    for (const id of team) if (used(id) < explorerConc(id) && (best === undefined || used(id) < used(best))) best = id;
    return best;
  };
  const tasksNow = () => conv.coord.tasks; // você pode reordenar, editar ou refazer pelo painel enquanto roda
  for (let guard = 0; guard < 500 && !tctx.signal.aborted; guard++) {
    for (const t of tasksNow()) if (t.status === 'fila' && (t.deps || []).some((d) => ['falhou', 'reprovada', 'bloqueada', 'cancelada'].includes(coordFind(conv, d)?.status))) { t.status = 'bloqueada'; t.why = L('depende de uma tarefa que não deu certo'); }
    for (const t of tasksNow()) {
      if (t.status !== 'fila' || inflight.has(t) || (only && !only.has(t.id))) continue;
      if (!(t.deps || []).every((d) => coordFind(conv, d)?.status === 'feita')) continue;
      if ([...inflight.keys()].some((o) => coordClash(tctx.ws, o, t))) continue;
      const api = pickApi(t);
      if (api === undefined) break;
      const p = runTask(t, api).catch(() => {}).finally(() => { inflight.delete(t); scheduleRender(); });
      inflight.set(t, { p, api });
    }
    const queued = tasksNow().filter((t) => t.status === 'fila' && (!only || only.has(t.id))).length;
    tmsg.phase = L('{0} trabalhando · {1} na fila', inflight.size, queued); scheduleRender();
    if (!inflight.size) break;
    // acorda quando alguma termina (ou a cada 2 s, para pegar mudanças feitas por você no painel)
    await Promise.race([...[...inflight.values()].map((x) => x.p), new Promise((r) => setTimeout(r, 2000))]);
  }
  if (tctx.signal.aborted) await Promise.allSettled([...inflight.values()].map((x) => x.p));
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
  $('#chat-transcript').hidden = show;
  $('#messages').hidden = show;
  $('#coord-view').hidden = !show;
  // na Equipe, a faixa do coordenador já diz tudo: some com as barras e a lista de etapas de baixo
  $('.composer-wrap')?.classList.toggle('coord-mode', show);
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

/** O que o coordenador está fazendo agora. */
function coordPhase(conv) {
  const co = conv.coord;
  if (!co) return ['', ''];
  const ts = co.tasks || [];
  const done = ts.filter((t) => t.status === 'feita').length;
  if (co.status !== 'active') return ['end', conv.goal?.status === 'done' ? L('concluído') : L('parado')];
  if (conv.goal?.checking) return ['check', L('conferindo se o objetivo foi alcançado')];
  if (!(running(conv) || conv.bg)) return ['idle', L('parado')];
  const run = [...conv.messages].reverse().find((m) => m.role === 'tool' && m.name === 'coord_run');
  if (run?.status === 'running') return ['wait', L('Esperando a equipe · {0} de {1} feitas', done, ts.length)];
  if (!ts.length) return ['plan', L('planejando')];
  const lastTool = [...conv.messages].reverse().find((m) => m.role === 'tool');
  if (lastTool?.name === 'coord_run') return ['read', L('lendo os relatórios e decidindo o próximo passo')];
  return ['plan', L('planejando')];
}

/** Última decisão do coordenador: o último texto dele (ou o último plano). */
function coordLastWord(conv) {
  for (let i = conv.messages.length - 1; i >= 0; i--) {
    const m = conv.messages[i];
    if (m.role === 'user' && !m.hidden) break;
    if (m.role === 'assistant') { const t = splitThink(m.content || '').text.trim(); if (t) return t.replace(/\s+/g, ' '); }
  }
  return '';
}

function drawCoordView(conv = cur(), box = $('#coord-view')) {
  if (!box || !conv?.coord || box.hidden) return;
  const co = conv.coord;
  const tasks = co.tasks || [];
  const subs = coordSubs(conv);
  const n = (st) => tasks.filter((t) => st.includes(t.status)).length;
  const done = n(['feita']), bad = n(['reprovada', 'falhou', 'bloqueada', 'cancelada']), runN = n(['rodando']);
  const live = running(conv) || !!conv.bg;
  const apis = new Set(); for (const ss of subs.values()) for (const s of ss) if (s.status === 'running' && s.runOn?.api) apis.add(s.runOn.api);
  const [pk, ptext] = coordPhase(conv);
  const word = coordLastWord(conv);
  const g = conv.goal;

  // faixa do coordenador: o que ele está fazendo, a última decisão e o parar (substitui as barras de baixo)
  const strip = h('div.cv-boss.p-' + pk, null,
    h('span.cv-ico', { html: svg(live && pk !== 'idle' ? 'loader' : 'users', live && pk !== 'idle' ? 'spin' : '') }),
    h('div.cv-boss-main', null,
      h('div', null, h('b', null, L('Coordenador')), ' · ', h('span', null, ptext), g ? h('span.muted', null, ' · ' + L('rodada {0}', (g.round || 0) + 1)) : null),
      word ? h('div.cv-boss-word', { title: word }, word) : null),
    h('span.spacer'),
    co.status === 'active' && g?.status === 'active' ? h('button.btn.sm', { type: 'button', onclick: (e) => goalStopBtn(conv, e.currentTarget) }, ic('stop'), L('Parar')) : null);

  const head = h('div.cv-head', null,
    h('div.cv-title', null, h('span.cv-ico', { html: svg('layers') }), h('b', { title: co.text }, co.text || conv.title)),
    h('div.cv-bar', null, h('i', { style: { width: (tasks.length ? Math.round(done * 100 / tasks.length) : 0) + '%' } })),
    h('div.cv-stats', null,
      h('span', null, L('{0} de {1} feitas', done, tasks.length)),
      runN ? h('span.run', null, L('{0} rodando', runN)) : null,
      bad ? h('span.bad', null, L('{0} com problema', bad)) : null,
      apis.size ? h('span', null, L('APIs: {0}', [...apis].join(', '))) : null,
      co.isolate ? h('span', { title: L('Cada implementação trabalha numa cópia própria do repositório (git worktree)') }, L('cópias isoladas')) : null,
      h('span.spacer'),
      h('span.muted', null, coordDur((co.endedAt || Date.now()) - co.at))),
    strip);

  if (!tasks.length) {
    box.replaceChildren(head, coordMailBox(conv));
    return;
  }

  const cols = [
    ['fila', L('Na fila'), ['fila']],
    ['run', L('Trabalhando'), ['rodando']],
    ['done', L('Feitas'), ['feita']],
    ['bad', L('Com problema'), ['reprovada', 'falhou', 'bloqueada', 'cancelada']],
  ].filter(([k, , st]) => k !== 'bad' || tasks.some((t) => st.includes(t.status))); // coluna de problema só quando há
  const depLabel = (t) => (t.deps || []).map((d) => { const x = coordFind(conv, d); return x?.status === 'feita' ? null : `${d} (${L(COORD_STATUS[x?.status] || 'na fila')})`; }).filter(Boolean);
  const card = (t, compact) => {
    const ss = subs.get(t.id) || [];
    const s = ss.filter((x) => x.status === 'running').at(-1) || ss.at(-1);
    const steps = s?._sub || s?.sub || [];
    const now = t.status === 'rodando' && s?.status === 'running';
    const reviews = ss.filter((x) => x.kind === L('Revisão') && x.status !== 'running');
    const rej = t.role === 'implementar' && (t.tries || 0) > 1;
    const waits = t.status === 'fila' ? depLabel(t) : [];
    const acts = coordCardActs(conv, t);
    if (compact) return h('div.cv-card.compact.r-' + t.role, { onclick: () => coordTaskModal(conv, t) },
      h('div.cv-top', null, h('span.cv-id', null, t.id), h('b', { title: t.title }, t.title),
        t.role === 'implementar' && reviews.length ? h('span.cv-okmark', { html: svg('check'), title: L('revisado por {0}', reviews.at(-1).runOn?.api || '') }) : null,
        t.shots?.length ? h('span.cv-okmark', { html: svg('image' in ICONS ? 'image' : 'eye' in ICONS ? 'eye' : 'file'), title: L('{0} captura(s) de evidência', t.shots.length) }) : null,
        s?.t0 ? h('span.muted.cv-dur', null, coordDur((s.t1 || Date.now()) - (ss[0]?.t0 || s.t0))) : null), acts);
    return h('div.cv-card.r-' + t.role + (now ? '.live' : '') + '.s-' + t.status, { onclick: () => coordTaskModal(conv, t) },
      h('div.cv-top', null, h('span.cv-id', null, t.id), h('b', { title: t.title }, t.title)),
      h('div.cv-meta', null,
        h('span.cv-role', null, L({ pesquisar: 'pesquisa', implementar: 'implementa', testar: 'testa', revisar: 'revisa' }[t.role])),
        now && s.kind ? h('span.cv-kind', null, s.kind) : null,
        s?.runOn?.api ? h('span.cv-api', { title: teamBy(s) }, s.runOn.api) : null,
        now && s.steps ? h('span', null, L('passo {0}', s.steps)) : null,
        s?.t0 ? h('span', null, coordDur((now ? Date.now() : s.t1 || Date.now()) - s.t0)) : null),
      now ? h('div.cv-log', null, ...steps.slice(-3).map((x, i, a) => h('div.cv-step' + (i === a.length - 1 ? '.cur' : ''), null,
        h('span', { html: svg(x.status === 'running' ? 'loader' : x.status === 'error' ? 'alert' : 'check', x.status === 'running' ? 'spin' : '') }),
        h('span', null, (x.name || '') + (x.summary ? ' · ' + x.summary : '')))),
        !steps.length ? h('div.cv-step.cur', null, h('span', { html: svg('loader', 'spin') }), h('span', null, s.doing || L('pensando'))) : null) : null,
      t.status === 'fila' ? h('div.cv-sub', null, waits.length ? L('esperando {0}', waits.join(', ')) : coordQueueWhy(conv, t)) : null,
      now && t.wt ? h('div.cv-sub', null, L('numa cópia própria do repositório')) : null,
      t.files?.length ? h('div.kb-files', null, t.files.slice(0, 3).map((f) => h('span.kb-file', null, basename(f))), t.files.length > 3 ? h('span.kb-file', null, '+' + (t.files.length - 3)) : null) : null,
      t.status === 'feita' && t.role === 'implementar' && reviews.length ? h('div.cv-rev.ok', null, h('span', { html: svg('check') }), L('revisado por {0}', reviews.at(-1).runOn?.api || '') + (rej ? ' · ' + L('após correção') : '')) : null,
      t.why && t.status !== 'feita' ? h('div.cv-rev.bad', null, h('span', { html: svg('alert') }), t.why) : null,
      t.shots?.length ? coordShots(conv, t, 3) : null,
      t.area ? h('div.cv-sub', null, L('área: {0}', t.area)) : null,
      acts);
  };
  const grid = h('div.cv-cols', { style: { gridTemplateColumns: cols.map(([k]) => k === 'done' ? 'minmax(0, .8fr)' : 'minmax(0, 1fr)').join(' ') } }, ...cols.map(([k, title, st]) => {
    const list = tasks.filter((t) => st.includes(t.status));
    return h('div.cv-col.c-' + k, null, h('h3', null, title, h('span.proc-n', null, String(list.length))), ...list.map((t) => card(t, k === 'done')));
  }));
  box.replaceChildren(...[head, coordEndCard(conv), grid, coordMailBox(conv)].filter(Boolean));
}

/** Recados: cartões com quem mandou (cor do papel), para quem e quando; duas linhas, clique abre e continua aberto
    (o painel redesenha a cada segundo, então o "aberto" fica guardado aqui). Os seus em destaque. */
const COORD_MAIL_OPEN = new Set();
function coordMailBox(conv) {
  const co = conv.coord;
  const mail = (co.mail || []).filter((x) => !(x.from === 'usuario' && x.to === 'coordenador')).slice(-15).reverse();
  if (!mail.length && co.status !== 'active') return h('span');
  const task = (id) => coordFind(conv, String(id).replace(/-rev$/, ''));
  const name = (id) => { if (id === 'usuario') return L('você'); if (id === 'todos') return L('todos'); if (id === 'coordenador') return L('coordenador'); const t = task(id); return t ? t.title : id; };
  const bubble = (x) => {
    const k = x.at + '|' + x.from + '|' + x.to;
    const me = x.from === 'usuario';
    const t = task(x.from);
    const long = String(x.text).length > 160 || String(x.text).split('\n').length > 2;
    const el = h('div.cv-msg' + (me ? '.me' : '') + (COORD_MAIL_OPEN.has(k) ? '.open' : '') + (long ? '.long' : ''), {
      onclick: () => { if (!long) return; if (COORD_MAIL_OPEN.has(k)) COORD_MAIL_OPEN.delete(k); else COORD_MAIL_OPEN.add(k); el.classList.toggle('open', COORD_MAIL_OPEN.has(k)); const mo = el.querySelector('.cv-more'); if (mo) mo.textContent = COORD_MAIL_OPEN.has(k) ? L('mostrar menos') : L('mostrar mais'); },
    },
      h('span.cv-av' + (t ? '.r-' + t.role : ''), { title: me ? L('você') : x.from }, me ? L('eu') : String(x.from).replace(/-rev$/, '')),
      h('div.cv-bub', null,
        h('div.cv-msg-head', null,
          h('b.cv-who', { title: name(x.from) }, me ? L('você') : `${name(x.from)}${/-rev$/.test(x.from) ? ' · ' + L('revisão') : ''}`),
          h('span.cv-to', null, h('span', null, '→'), x.to === 'todos' ? L('todos') : x.to === 'coordenador' ? L('coordenador') : `${x.to} · ${name(x.to)}`),
          h('span.spacer'),
          h('span.cv-when', null, fmtStamp(x.at))),
        h('div.cv-msg-text', null, x.text),
        long ? h('span.cv-more', null, COORD_MAIL_OPEN.has(k) ? L('mostrar menos') : L('mostrar mais')) : null));
    return el;
  };
  return h('div.cv-mail', null, h('h3', null, L('Recados da equipe'), h('span.proc-n', null, String(mail.length))),
    ...(mail.length ? mail.map(bubble)
      : [h('p.muted.small', { style: { margin: 0 } }, L('Nenhum recado até agora. O que você escrever na caixa de mensagem enquanto a equipe trabalha chega a todos.'))]));
}

/* ---- ações nos cartões ----
   Na fila: passar na frente, editar o pedido, cancelar. Trabalhando: recado só para ele, cancelar.
   Com problema ou feita: refazer. Em segundo plano, a ação vai pelo canal das permissões até o executor. */
function coordCardActs(conv, t) {
  if (conv.coord?.status !== 'active') return null;
  const b = (icon, title, fn) => h('button.icon-btn.sm', { type: 'button', title, onclick: (e) => { e.stopPropagation(); fn(); } }, ic(icon));
  const list = [];
  if (t.status === 'fila') {
    list.push(b('arrow-up' in ICONS ? 'arrow-up' : 'up', L('Passar na frente'), () => coordAct(conv, { act: 'front', task: t.id })));
    list.push(b('edit' in ICONS ? 'edit' : 'pencil', L('Editar o pedido'), () => coordEditDialog(conv, t)));
    list.push(b('x', L('Cancelar'), () => coordAct(conv, { act: 'cancel', task: t.id })));
  } else if (t.status === 'rodando') {
    list.push(b('chat', L('Recado só para este trabalhador'), () => coordMsgDialog(conv, t)));
    list.push(b('stop', L('Cancelar'), () => coordAct(conv, { act: 'cancel', task: t.id })));
  } else list.push(b('refresh' in ICONS ? 'refresh' : 'undo', L('Refazer'), () => coordAct(conv, { act: 'redo', task: t.id })));
  return h('div.cv-acts', null, ...list);
}

function coordAct(conv, x) {
  if (conv.bg && !EXECUTOR) api('/api/jobs/answer', { coordAct: { ...x, conv: conv.id } }).catch(() => {});
  coordActApply(conv, x);
}
function coordActIn(x) { const c = S.convs.find((y) => y.id === x.conv); if (c?.coord) coordActApply(c, x); }
function coordActApply(conv, x) {
  const ts = conv.coord.tasks;
  const t = coordFind(conv, x.task);
  if (!t) return;
  if (x.act === 'front') { ts.splice(ts.indexOf(t), 1); const i = ts.findIndex((y) => y.status === 'fila'); ts.splice(i < 0 ? ts.length : i, 0, t); }
  else if (x.act === 'cancel') {
    const ac = COORD_ACS.get(conv.id + ':' + t.id);
    if (ac) ac.abort(); else { t.status = 'cancelada'; t.why = L('cancelada por você'); }
  } else if (x.act === 'redo') { t.status = 'fila'; t.tries = 0; delete t.why; }
  else if (x.act === 'edit' && x.detail) { t.detail = String(x.detail); if (t.status !== 'rodando') { t.status = 'fila'; t.tries = 0; delete t.why; } }
  else if (x.act === 'mail' && x.text) (conv.coord.mail ||= []).push({ from: 'usuario', to: t.id, text: String(x.text), at: Date.now(), seen: [] });
  else if (x.act === 'fix' && x.text) {
    t.status = 'fila'; t.tries = 0; delete t.why; t.userFix = String(x.text);
    (conv.coord.mail ||= []).push({ from: 'usuario', to: 'coordenador', text: L('Pedi correção em [{0}] {1}: {2}', t.id, t.title, x.text), at: Date.now(), seen: [] });
  }
  coordSyncTodos(conv); saveConvs(); scheduleRender(); if (S.view === 'coord') coordPageSoon();
}

function coordEditDialog(conv, t) {
  const ta = h('textarea.textarea', { rows: 8 }, t.detail || '');
  const m = modal({ title: L('Editar o pedido de [{0}] {1}', t.id, t.title), wide: true, body: h('div.form', null, ta),
    foot: [h('button.btn', { type: 'button', onclick: () => m.close() }, L('Cancelar')),
      h('button.btn.primary', { type: 'button', onclick: () => { coordAct(conv, { act: 'edit', task: t.id, detail: ta.value }); m.close(); } }, L('Salvar'))] });
}

function coordMsgDialog(conv, t) {
  const ta = h('textarea.textarea', { rows: 3, placeholder: L('Ex.: use a função X em vez de reescrever') });
  const m = modal({ title: L('Recado para [{0}] {1}', t.id, t.title), body: h('div.form', null, ta, h('small.muted', null, L('Ele recebe no próximo passo.'))),
    foot: [h('button.btn', { type: 'button', onclick: () => m.close() }, L('Cancelar')),
      h('button.btn.primary', { type: 'button', onclick: () => { const v = ta.value.trim(); if (v) coordAct(conv, { act: 'mail', task: t.id, text: v }); m.close(); } }, L('Mandar'))] });
  setTimeout(() => ta.focus(), 30);
}

/** Detalhe de uma tarefa: pedido, cada tentativa (quem, passos, relatório) e a revisão. */
/* Detalhe de uma tarefa: primeiro o que importa (situação, resultado, veredito da revisão), depois o pedido e os
   recados, e por fim cada tentativa como um bloco fechado com o resumo dos passos ("12 passos · 5 leituras · 2
   edições"); o passo a passo, em português, fica a um clique. Atualiza sozinho enquanto a tarefa roda. */
const COORD_MODAL_OPEN = new Set();
let COORD_MODAL_DRAW = null;
/** Recria o conteúdo do modal da tarefa preservando a rolagem: a do corpo e a de cada lista
   de passos (`.cv-steps`, uma por tentativa). Sem isso, o redesenho de 1,5 s enquanto a tarefa
   roda jogava a lista de passos de volta para o começo. */
function coordRebuild(box, conv, t) {
  const body = box.closest('.modal-body');
  const keepScroll = body?.scrollTop;
  const keepSteps = [...box.querySelectorAll('.cv-steps')].map((el) => el.scrollTop);
  box.replaceChildren(...coordTaskBody(conv, t).filter(Boolean));
  if (keepScroll != null && body) body.scrollTop = keepScroll;
  [...box.querySelectorAll('.cv-steps')].forEach((el, i) => { if (keepSteps[i] != null) el.scrollTop = keepSteps[i]; });
}

function coordTaskModal(conv, t) {
  const box = h('div.cv-modal');
  const draw = () => coordRebuild(box, conv, t);
  draw();
  let timer = null;
  COORD_MODAL_DRAW = draw;
  const m = modal({ title: `${t.id} · ${t.title}`, wide: true, body: box, foot: coordCardActs(conv, t), onClose: () => { clearInterval(timer); if (COORD_MODAL_DRAW === draw) COORD_MODAL_DRAW = null; } });
  // enquanto roda, os passos e o relatório chegam: redesenha (o que você abriu continua aberto)
  timer = setInterval(() => { if (!m.el.isConnected) return clearInterval(timer); if (t.status === 'rodando' || running(conv)) draw(); }, 1500);
}

function coordStepCounts(steps) {
  const c = { n: 0, read: 0, edit: 0, cmd: 0, web: 0, err: 0, msg: 0 };
  for (const st of steps || []) {
    c.n++;
    const n = st.name || '';
    if (st.status === 'error') c.err++;
    if (/^(read_file|list_directory|search_files|recall_history)$/.test(n)) c.read++;
    else if (/^(write_file|edit_file|apply_patch|delete_file|move_file|create_directory)$/.test(n)) c.edit++;
    else if (n === 'run_command') c.cmd++;
    else if (/^web_/.test(n)) c.web++;
    else if (n === 'team_message') c.msg++;
  }
  const p = (k, one, many) => (c[k] ? (c[k] === 1 ? L(one) : L(many, c[k])) : '');
  return [c.n === 1 ? L('1 passo') : L('{0} passos', c.n), p('read', '1 leitura', '{0} leituras'), p('edit', '1 edição', '{0} edições'), p('cmd', '1 comando', '{0} comandos'), p('web', '1 página', '{0} páginas'), p('msg', '1 recado', '{0} recados'), p('err', '1 erro', '{0} erros')].filter(Boolean).join(' · ');
}

function coordTaskBody(conv, t) {
  const ss = coordSubs(conv).get(t.id) || [];
  const isRev = (s) => s.kind === L('Revisão') || /-rev/.test(String(s.tool_call_id || ''));
  const work = ss.filter((s) => !isRev(s));
  const revs = ss.filter(isRev);
  const last = work.filter((s) => s.content).at(-1);
  const rev = revs.filter((s) => s.content).at(-1);
  const t0 = ss[0]?.t0, t1 = ss.at(-1)?.t1 || (t.status === 'rodando' ? Date.now() : ss.at(-1)?.t0);
  const keyOpen = (k) => COORD_MODAL_OPEN.has(t.id + ':' + k);
  const det = (k, cls, summary, ...kids) => h('details.' + cls, { open: keyOpen(k), ontoggle: (e) => { const id = t.id + ':' + k; if (e.target.open) COORD_MODAL_OPEN.add(id); else COORD_MODAL_OPEN.delete(id); } }, h('summary', null, ...[].concat(summary)), ...kids);
  const status = h('span.cv-pill.s-' + t.status, null, L(COORD_STATUS[t.status] || t.status));
  const verdict = rev ? (/(?:VEREDITO|VERDICT):\s*(?:REPROVADO|REJECTED)/i.test(rev.content) ? 'bad' : /(?:VEREDITO|VERDICT):\s*(?:APROVADO|APPROVED)/i.test(rev.content) ? 'ok' : '') : '';
  const clipMd = (k, text, max = 1400) => {
    const s = String(text || '').trim();
    if (s.length <= max) return h('div.md', { html: md(s) });
    return keyOpen(k)
      ? h('div', null, h('div.md', { html: md(s) }), h('button.link.small', { type: 'button', onclick: () => { COORD_MODAL_OPEN.delete(t.id + ':' + k); coordRedraw(); } }, L('mostrar menos')))
      : h('div', null, h('div.md.cv-clip', { html: md(s.slice(0, max) + '…') }), h('button.link.small', { type: 'button', onclick: () => { COORD_MODAL_OPEN.add(t.id + ':' + k); coordRedraw(); } }, L('mostrar tudo')));
  };
  const coordRedraw = () => { const b = document.querySelector('.modal .cv-modal'); if (b) coordRebuild(b, conv, t); };
  const mail = (conv.coord.mail || []).filter((x) => x.from === t.id || x.to === t.id || x.from === t.id + '-rev');
  const nowSub = work.find((s) => s.status === 'running') || revs.find((s) => s.status === 'running');
  const stepRow = (st) => h('div.cv-step-row.s-' + st.status, { title: st.name },
    h('span.cv-step-ico', { html: svg(st.status === 'running' ? 'loader' : st.status === 'error' ? 'alert' : 'check', st.status === 'running' ? 'spin' : '') }),
    h('span.cv-step-verb', null, toolVerb(st.name) || st.name),
    h('span.cv-step-sum', null, cleanSummary(st.name, st.summary || '')));
  return [
    // situação
    h('div.cv-sum', null, status,
      h('span.cv-role', null, L({ pesquisar: 'pesquisa', implementar: 'implementa', testar: 'testa', revisar: 'revisa' }[t.role] || t.role)),
      t.by ? h('span', null, t.by) : null,
      t0 ? h('span', null, coordDur((t1 || Date.now()) - t0)) : null,
      (t.tries || 0) > 1 ? h('span', null, L('{0} tentativas', t.tries)) : null,
      t.deps?.length ? h('span', null, L('depois de {0}', t.deps.join(', '))) : null),
    t.files?.length ? h('div.cv-end-files', null, ...t.files.map((f) => h('span.kb-file', { title: f }, f))) : null,
    t.why && t.status !== 'feita' ? h('div.cv-rev.bad', null, h('span', { html: svg('alert') }), t.why) : null,
    nowSub ? h('div.cv-now', null, h('span', { html: svg('loader', 'spin') }), h('span', null, `${nowSub.kind || ''} · ${(nowSub._sub || nowSub.sub || []).at(-1)?.name ? (toolVerb((nowSub._sub || nowSub.sub).at(-1).name) || (nowSub._sub || nowSub.sub).at(-1).name) + ' ' + cleanSummary('', (nowSub._sub || nowSub.sub).at(-1).summary || '') : nowSub.doing || L('pensando')}`)) : null,
    t.merged?.length ? h('div.cv-rev.ok', null, h('span', { html: svg('check') }), L('Trazido para a sua pasta: {0}', t.merged.join(', '))) : null,
    t.pending ? h('div.cv-rev', null, h('span', { html: svg('clock' in ICONS ? 'clock' : 'alert') }), L('Esperando você aplicar (cartão final da Equipe): {0}', t.pending.files.join(', '))) : null,
    // resultado e revisão
    last ? h('div.cv-sec', null, h('div.cv-sec-label', null, L('Resultado')), clipMd('res', last.content)) : null,
    rev ? h('div.cv-sec.cv-verdict' + (verdict ? '.v-' + verdict : ''), null,
      h('div.cv-sec-label', null, verdict === 'ok' ? L('Revisão: aprovado') : verdict === 'bad' ? L('Revisão: reprovado') : L('Revisão'), rev.runOn ? h('span.muted', null, ' · ' + teamBy(rev)) : null),
      clipMd('rev', rev.content, 600)) : null,
    t.shots?.length ? h('div.cv-sec', null, h('div.cv-sec-label', null, L('Evidência')), coordShots(conv, t, 8)) : null,
    coordCommentBox(conv, t),
    // pedido e recados
    det('ped', 'cv-sec.cv-fold', [h('span.cv-sec-label', null, L('Pedido')), h('span.muted.cv-fold-sum', null, clipText(String(t.detail || '').replace(/\s+/g, ' '), 140))], h('div.md', { html: md(t.detail || '') })),
    mail.length ? det('mail', 'cv-sec.cv-fold', [h('span.cv-sec-label', null, L('Recados')), h('span.muted.cv-fold-sum', null, String(mail.length))],
      ...mail.map((x) => h('div.cv-mrow', null, h('span.cv-id', null, x.from === 'usuario' ? L('você') : x.from), h('span.muted', null, '→ ' + (x.to === 'todos' ? L('todos') : x.to)), h('span', null, x.text)))) : null,
    // tentativas
    ss.length ? h('div.cv-sec-label.cv-tries-label', null, L('Tentativas')) : null,
    ...ss.map((s, i) => {
      const steps = s._sub || s.sub || [];
      return det('try' + i, 'cv-try' + (s.status === 'running' ? '.live' : s.status === 'error' ? '.err' : ''),
        [h('span.cv-step-ico', { html: svg(s.status === 'running' ? 'loader' : s.status === 'error' ? 'alert' : 'check', s.status === 'running' ? 'spin' : '') }),
          h('b', null, s.kind || ''), h('span.muted', null, [s.runOn ? teamBy(s) : '', s.t0 ? coordDur((s.t1 || Date.now()) - s.t0) : '', steps.length ? coordStepCounts(steps) : ''].filter(Boolean).join(' · '))],
        steps.length ? h('div.cv-steps', null, ...steps.map(stepRow)) : null,
        s.content && s !== last && s !== rev ? h('div.cv-try-rep', null, clipMd('rep' + i, s.content, 800)) : null);
    }),
  ];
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

async function coordWtOpen(tctx, t, patches = []) {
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
  // mudanças aprovadas pela revisão mas que ainda esperam você: entram na cópia e viram a base dela, para o patch
  // desta tarefa trazer só o que ela mesma fez
  if (patches.length) {
    const bad = [];
    for (const p of patches) { const ap = await coordSh(tctx, dir, `git apply --whitespace=nowarn ${qp(p)}`); if (!ap.ok) bad.push(p); }
    await coordSh(tctx, dir, 'git add -A');
    await coordSh(tctx, dir, 'git -c user.email=studio@local -c user.name=studio commit -q --no-verify -m "studio: mudancas pendentes"');
    const nb = (await coordSh(tctx, dir, 'git rev-parse HEAD')).out.split('\n').pop().trim();
    if (/^[0-9a-f]{7,40}$/.test(nb)) base = nb;
    if (bad.length) t.isoNote = L('{0} mudança(s) pendente(s) não encaixaram nesta cópia.', bad.length);
  }
  return { top, dir, base, ws: pre ? dir + '/' + pre : dir };
}

/** O que a tarefa mudou na cópia, como patch (sem trazer). */
async function coordWtPatch(tctx, iso) {
  await coordSh(tctx, iso.dir, 'git add -A');
  const st = await coordSh(tctx, iso.dir, `git diff --cached --name-only ${iso.base}`);
  const files = st.out.split('\n').map((x) => x.trim()).filter(Boolean).filter((f) => f !== '.studio.patch');
  if (!files.length) return { ok: true, files: [] };
  const patch = `${iso.dir}/.studio.patch`;
  const d = await coordSh(tctx, iso.dir, `git diff --cached --binary --output=${qp(patch)} ${iso.base} -- . ":(exclude).studio.patch"`);
  if (!d.ok) return { ok: false, why: L('Não consegui gerar o patch: {0}', clipText(d.err || d.out, 160)) };
  return { ok: true, files, patch };
}

/** Traz as mudanças aprovadas da cópia para a pasta (patch). */
async function coordWtMerge(tctx, iso, t) {
  const pp = await coordWtPatch(tctx, iso);
  if (!pp.ok || !pp.files.length) return pp;
  const { files, patch } = pp;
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

/* ============================================================ fim da coordenação
   Cartão de encerramento no painel da Equipe (o que foi feito, o que deu problema, arquivos, tempo e o resumo do
   coordenador) e, com --aprovar, as mudanças esperando você: nada entra na sua pasta até "Aplicar". */
function coordPendingPatches(conv) { return (conv.coord?.tasks || []).filter((t) => t.pending?.patch).map((t) => t.pending.patch); }

const COORD_APPLYING = new Set();
async function coordApply(conv, accept) {
  const co = conv.coord;
  const list = (co?.tasks || []).filter((t) => t.pending);
  if (!list.length || COORD_APPLYING.has(conv.id)) return;
  COORD_APPLYING.add(conv.id); drawCoordView(conv);
  const tctx = { conv, signal: new AbortController().signal };
  const failed = [];
  try {
    for (const t of list) {
      const p = t.pending;
      if (accept) {
        let ap = await coordSh(tctx, p.top, `git apply --whitespace=nowarn ${qp(p.patch)}`);
        // já está na pasta (você aplicou à mão, ou os arquivos já tinham esse conteúdo)
        if (!ap.ok && (await coordSh(tctx, p.top, `git apply --reverse --check --whitespace=nowarn ${qp(p.patch)}`)).ok) ap = { ok: true };
        if (!ap.ok) { failed.push(t.id); t.why = L('As mudanças não encaixaram na sua pasta. A cópia ficou em {0} (patch: .studio.patch).', p.dir); continue; }
        t.merged = p.files;
        for (const f of p.files) markFresh(f);
      } else t.discarded = p.files;
      await coordSh(tctx, p.top, `git worktree remove --force ${qp(p.dir)}`);
      delete t.pending;
    }
    co.applied = { at: Date.now(), accept, failed };
    toast(accept ? (failed.length ? L('Apliquei parte das mudanças; {0} não encaixaram.', failed.join(', ')) : L('Mudanças aplicadas na sua pasta.')) : L('Mudanças descartadas.'), failed.length ? 'err' : '');
    if (accept) renderTree().catch(() => {});
  } finally {
    COORD_APPLYING.delete(conv.id);
    saveConvs(); drawCoordView(conv);
  }
}

async function coordShowDiff(conv) {
  const list = (conv.coord?.tasks || []).filter((t) => t.pending);
  const parts = [];
  for (const t of list) {
    const r = await api('/api/tools/call', { name: 'read_file', arguments: { path: t.pending.patch, limit: 4000 }, ws: t.pending.top, allow: [t.pending.dir] }).catch((e) => ({ content: e.message }));
    parts.push(`## [${t.id}] ${t.title}\n\n\`\`\`diff\n${String(r.content || '').replace(/^\s*\d+\t/gm, '')}\n\`\`\``);
  }
  modal({ title: L('Mudanças esperando você'), wide: true, body: h('div.md', { html: md(parts.join('\n\n')) }) });
}

function coordEndCard(conv) {
  const co = conv.coord;
  const tasks = co.tasks || [];
  const g = conv.goal;
  const ended = co.status !== 'active';
  const pend = tasks.filter((t) => t.pending);
  const idle = !running(conv) && !conv.bg && tasks.length && !tasks.some((t) => ['fila', 'rodando'].includes(t.status));
  if (!ended && !pend.length && !idle) return null;
  const done = tasks.filter((t) => t.status === 'feita');
  const bad = tasks.filter((t) => ['reprovada', 'falhou', 'bloqueada', 'cancelada'].includes(t.status));
  const files = [...new Set(tasks.flatMap((t) => t.merged || []))];
  const pfiles = [...new Set(pend.flatMap((t) => t.pending.files))];
  const st = g?.status;
  const title = !ended ? L('Rodada terminada') : st === 'done' ? L('Coordenação concluída') : st === 'stuck' ? L('Parou sem avanço') : st === 'limit' ? L('Chegou ao limite de rodadas') : st === 'review' ? L('Terminou: confira o resultado') : L('Coordenação parada');
  const ok = ended && st === 'done' && !bad.length;
  const word = coordLastWord(conv);
  const busy = COORD_APPLYING.has(conv.id);
  return h('div.cv-end' + (ok ? '.ok' : bad.length || (ended && st !== 'done') ? '.warn' : ''), null,
    h('div.cv-end-head', null,
      h('span.cv-ico', { html: svg(ok ? 'check' : bad.length || (ended && st !== 'done') ? 'alert' : 'flag' in ICONS ? 'flag' : 'check') }),
      h('b', null, title),
      h('span.muted', null, [L('{0} feitas', done.length), bad.length ? L('{0} com problema', bad.length) : '', g?.round ? L('{0} rodadas', g.round + 1) : '', coordDur((co.endedAt || Date.now()) - co.at)].filter(Boolean).join(' · '))),
    ended && g?.why && st !== 'done' ? h('div.cv-end-why', null, g.why) : null,
    word ? h('details.cv-end-sum', null, h('summary', null, clipText(word, 220)), word.length > 220 ? h('div.md', { html: md(word) }) : null) : null,
    bad.length ? h('div.cv-end-list', null, ...bad.map((t) => h('div.cv-end-bad', { onclick: () => coordTaskModal(conv, t) }, h('span.cv-id', null, t.id), h('span', null, t.title), h('span.muted', null, ' · ' + L(COORD_STATUS[t.status] || t.status) + (t.why ? ': ' + clipText(t.why, 120) : ''))))) : null,
    files.length ? h('div.cv-end-files', null, h('span.muted', null, L('Alterados na sua pasta:')), ...files.slice(0, 12).map((f) => h('span.kb-file', { title: f }, basename(f))), files.length > 12 ? h('span.kb-file', null, '+' + (files.length - 12)) : null) : null,
    pend.length ? h('div.cv-end-pend', null,
      h('div', null, h('b', null, L('{0} mudança(s) esperando você', pend.length)), h('span.muted', null, ' · ' + L('{0} arquivo(s), revisadas pela equipe e ainda fora da sua pasta', pfiles.length))),
      h('div.cv-end-files', null, ...pfiles.slice(0, 12).map((f) => h('span.kb-file', { title: f }, basename(f))), pfiles.length > 12 ? h('span.kb-file', null, '+' + (pfiles.length - 12)) : null),
      h('div.row', null,
        h('button.btn.primary.sm', { type: 'button', disabled: busy || running(conv), onclick: () => coordApply(conv, true) }, ic('check'), busy ? L('Aplicando...') : L('Aplicar na minha pasta')),
        h('button.btn.sm', { type: 'button', disabled: busy, onclick: () => coordShowDiff(conv) }, ic('eye' in ICONS ? 'eye' : 'file'), L('Ver mudanças')),
        h('button.btn.sm.danger', { type: 'button', disabled: busy || running(conv), onclick: () => { if (confirm(L('Descartar as mudanças da equipe? As cópias serão apagadas.'))) coordApply(conv, false); } }, ic('trash'), L('Descartar')))) : null,
    co.applied && !pend.length ? h('div.cv-end-why', null, co.applied.accept ? L('Aplicado na sua pasta em {0}.', fmtStamp(co.applied.at)) : L('Descartado em {0}.', fmtStamp(co.applied.at))) : null);
}

/** Cópia temporária com as mudanças que esperam aprovação (para a conferência da meta). */
async function coordCheckCopy(conv) {
  const tctx = { conv, ws: wsOf(conv), signal: new AbortController().signal };
  const t = { id: 'check' };
  const iso = await coordWtOpen(tctx, t, coordPendingPatches(conv));
  if (iso.err) return null;
  return { ws: iso.ws, close: () => coordWtClose(tctx, iso) };
}

/** Por que uma tarefa pronta ainda não começou (antes dizia sempre "esperando uma vaga", mesmo sem nada rodando). */
function coordQueueWhy(conv, t) {
  const runMsg = conv.messages.findLast?.((m) => m.role === 'tool' && m.name === 'coord_run' && m.phase);
  if (!runMsg || !running(conv) && !conv.bg) return conv.coord?.status === 'active' && (running(conv) || conv.bg)
    ? L('pronta; começa quando o coordenador mandar a equipe trabalhar')
    : L('pronta; a equipe não está rodando');
  const team = apiForAll('explorer');
  if (team.length && team.every((id) => apiCooled(id))) return L('pronta; as APIs da equipe estão em pausa (limite de uso)');
  const busy = (conv.coord.tasks || []).filter((x) => x.status === 'rodando');
  if (busy.some((x) => coordClash(wsOf(conv), x, t))) return L('pronta; esperando {0} soltar os mesmos arquivos', busy.filter((x) => coordClash(wsOf(conv), x, t)).map((x) => x.id).join(', '));
  return L('pronta; esperando uma vaga (todas as APIs da equipe ocupadas)');
}

/* ---- trabalhador por área ----
   Tarefas da mesma área (dada pelo coordenador ou tirada da pasta dos arquivos) vão para a mesma API e chegam
   com a memória do que os anteriores daquela área leram e fizeram: menos releitura, mais continuidade. */
function coordAreaOf(x, files) {
  const a = String(x?.area || '').trim().toLowerCase().slice(0, 40);
  if (a) return a;
  const f = (files || [])[0];
  if (!f) return '';
  const parts = String(f).replace(/\\/g, '/').split('/').filter(Boolean);
  return parts.length > 1 ? parts.slice(0, Math.min(2, parts.length - 1)).join('/') : '';
}

function coordAreaMemory(conv, t) {
  if (!t.area || S.settings.coordAreas === false) return '';
  const prev = (conv.coord.tasks || []).filter((x) => x !== t && x.area === t.area && ['feita', 'reprovada', 'falhou'].includes(x.status) && x.report);
  if (!prev.length) return '';
  const subs = coordSubs(conv);
  const read = new Set();
  for (const x of prev) for (const s of subs.get(x.id) || []) for (const st of s.sub || s._sub || []) if (/^(read_file|list_directory|search_files)$/.test(st.name) && st.summary) read.add(st.summary);
  const lines = prev.slice(-4).map((x) => `- [${x.id}] ${x.title} (${L(COORD_STATUS[x.status] || x.status)}): ${clipText(String(x.report).replace(/\s+/g, ' '), 700)}`);
  return '\n\n' + L('Você continua o trabalho da área "{0}". O que já foi feito nela:\n{1}', t.area, lines.join('\n'))
    + (read.size ? '\n' + L('Já lido nesta área (releia só se precisar do conteúdo exato): {0}', [...read].slice(-25).join(', ')) : '');
}

/* ---- evidência ---- capturas que o testador tirou, no cartão e no detalhe; clicar abre o visualizador */
const COORD_SHOT_LOADING = new Set();
function coordShots(conv, t, max) {
  const ws = wsOf(conv);
  const items = (t.shots || []).slice(-max).map((p) => {
    const d = S.imgData.get(p);
    // uma carga por imagem (loadImg devolve na hora enquanto carrega: redesenhar daí virava um laço)
    if (d === undefined && !COORD_SHOT_LOADING.has(p)) { COORD_SHOT_LOADING.add(p); loadImg(p, ws).catch(() => {}).finally(() => { COORD_SHOT_LOADING.delete(p); if (!S.imgData.has(p)) S.imgData.set(p, null); if (S.view === 'coord') coordPageSoon(); else drawCoordView(); COORD_MODAL_DRAW?.(); }); }
    return { p, d };
  });
  const ready = items.filter((x) => x.d);
  return h('div.cv-shots', { onclick: (e) => e.stopPropagation() }, ...items.map(({ p, d }) => d
    ? h('img.cv-shot', { src: d, alt: '', title: basename(p), onclick: () => imgGallery(ready.map((x) => ({ src: x.d, path: x.p, title: basename(x.p) })), Math.max(0, ready.findIndex((x) => x.p === p))) })
    : h('span.cv-shot.wait', { title: basename(p) })));
}

/* ---- comentar no cartão ----
   Rodando: o comentário chega ao trabalhador no próximo passo. Terminada: a tarefa volta para a fila com o seu
   comentário como correção (e o coordenador fica sabendo). */
const COORD_COMMENT_TA = new Map();
function coordCommentBox(conv, t) {
  if (conv.coord?.status !== 'active' || !['rodando', 'feita', 'reprovada', 'falhou', 'bloqueada', 'cancelada'].includes(t.status)) return null;
  const now = t.status === 'rodando';
  // o detalhe redesenha a cada 1,5 s enquanto roda: o campo é o mesmo elemento, para não perder o que você digita
  const key = conv.id + ':' + t.id + ':' + (now ? 'c' : 'f');
  let ta = COORD_COMMENT_TA.get(key);
  if (!ta) { ta = h('textarea.textarea.cv-comment', { rows: 2, placeholder: now ? L('Comentário para quem está fazendo (chega no próximo passo)') : L('O que corrigir? A tarefa volta para a fila com isso') }); COORD_COMMENT_TA.set(key, ta); }
  const send = () => {
    const v = ta.value.trim();
    if (!v) return;
    coordAct(conv, { act: now ? 'mail' : 'fix', task: t.id, text: v });
    ta.value = '';
    toast(now ? L('Comentário entregue a {0}.', t.id) : L('{0} volta para a fila com a sua correção.', t.id));
  };
  ta.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } };
  return h('div.cv-sec', null, h('div.cv-sec-label', null, now ? L('Comentar') : L('Pedir correção')),
    h('div.cv-comment-row', null, ta, h('button.btn.sm' + (now ? '' : '.primary'), { type: 'button', onclick: send }, ic(now ? 'chat' : 'refresh' in ICONS ? 'refresh' : 'undo'), now ? L('Mandar') : L('Corrigir'))));
}
