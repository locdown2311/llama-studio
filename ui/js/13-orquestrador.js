/* llama studio - /orquestrar: um modelo forte planeja e coordena agentes completos.
   Inspirado no sistema de pesquisa da Anthropic (orquestrador e trabalhadores) e nos registros do Magentic-One:
   - o orquestrador não edita nem roda comandos: lê pouco, planeja, delega e confere;
   - cada agente é uma conversa completa (agent_spawn: todas as ferramentas, conversa própria, até terminar), num
     modelo mais simples (a equipe de exploradores), com contrato: objetivo, entregável, fontes, limites e conferência;
   - esforço proporcional (1 agente para o simples, 2 a 4 para partes independentes, mais para o grande);
   - plano fora do contexto: o registro (orch_ledger: fatos, palpites, plano) volta no prompt a cada vez;
   - por eventos, não em ondas: o orquestrador cria os agentes e para; o studio o acorda quando um termina (com o
     relatório) e quando nada mais está rodando sem ele ter terminado;
   - dois agentes nos mesmos arquivos: o segundo trabalha numa cópia isolada (git worktree) e as mudanças voltam
     para a pasta quando ele termina;
   - fim só com orch_finish, sem agente rodando e com o comando de conferência (--conferir) passando.
   Fase 2: juiz de progresso por agente (sem atividade há minutos, ou repetindo a mesma chamada: evento "travado",
   mesmo com o orquestrador esperando), disjuntor (o mesmo agente recriado de novo e de novo, ou falhas seguidas:
   pausa e espera você) e o painel na página Coordenação (registro, agentes e linha do tempo).
   Fase 3: revisão independente antes de juntar a cópia isolada (outro agente, noutra API, lê o que mudou na cópia
   e dá o veredito; reprovada, as mudanças não entram e o orquestrador decide) e retomar o que o reinício (ou um
   executor que caiu) interrompeu: agentes que ficaram "rodando" sem ninguém rodando voltam a trabalhar, e o
   orquestrador parado no meio acorda com "você estava aqui".
   Fase 4: equipe (estilo agent teams do Claude Code): lista de tarefas compartilhada no servidor (orch_tasks; os
   agentes pegam com trava, team_claim, e marcam, team_done) e mensagens entre agentes e com o orquestrador
   (team_message; chegam entre os passos de quem recebe). Agente com pool: true trabalha na lista até acabar.
   E um juiz por modelo (opcional, ligado): de tempos em tempos pergunta a um modelo de fundo se cada agente que
   anda está indo na direção do pedido; "desviou" vira evento como o de travado.
   Substitui o /coordenar (o comando antigo agora abre uma orquestração). */
'use strict';
/** O que o orquestrador usa: ler, pesquisar, lembrar, o registro e os agentes. Nada que escreva ou rode. */
const ORCH_KEEP_GROUPS = ['read', 'web', 'history', 'memory', 'kb', 'coord', 'explore'];
const ORCH_TOOLS = new Set(['list_directory', 'read_file', 'search_files', 'web_search', 'web_fetch', 'recall_history', 'memory', 'search_knowledge', 'orch_ledger', 'orch_tasks', 'team_board', 'orch_finish', 'agent_spawn', 'agent_send', 'agent_wait', 'agent_stop', 'agent_list']);
const ORCH_PLAN_STATUS = { pending: 'a fazer', running: 'em andamento', done: 'feito', failed: 'falhou', blocked: 'bloqueado' };
/** Lembretes quando o orquestrador para sem agentes rodando e sem terminar; depois disso, a orquestração pausa. */
const ORCH_NUDGES = 2;
function orchMaxLive() { const v = Number(S.settings.orchMaxLive); return v > 0 ? Math.min(32, v) : 6; }
function orchMaxAgents(conv) { const v = Number(conv?.orch?.agentLimit || S.settings.orchMaxAgents); return v > 0 ? Math.min(200, v) : 24; }
function orchOn(conv) { return conv?.orch?.status === 'active'; }
/** Minutos sem nenhuma atividade para o juiz dizer que um agente travou. */
function orchStallMs() { const v = Number(S.settings.orchStallMin); return (v > 0 ? v : 8) * 60000; }
/** Quantas vezes a mesma chamada (ferramenta e argumentos) seguida conta como laço. */
const ORCH_LOOP = 4;
/** Disjuntor: agentes com o mesmo nome criados mais que isto, ou falhas seguidas, pausam a orquestração. */
const ORCH_BREAKER = 3;
/** Linha do tempo da orquestração (painel): criou, terminou, travou, disjuntor, pausa, retomada, fim. */
function orchEvent(P, kind, text) {
  if (S.view === 'coord') coordPageSoon();
  const ev = P.orch.events ||= [];
  ev.push({ at: Date.now(), kind, text: clipText(String(text || ''), 300) });
  if (ev.length > 200) ev.splice(0, ev.length - 200);
}
/** Disjuntor: pausa e avisa. A sua próxima mensagem (ou /orquestrar continuar) retoma. */
function orchTrip(P, why) {
  P.orch.status = 'paused'; P.orch.why = L('disjuntor: {0}', why); P.orch.fails = 0;
  orchEvent(P, 'breaker', P.orch.why);
  saveConvs(); scheduleRender();
  if (P.id === S.curId) toast(L('Orquestração pausada pelo disjuntor: {0}. Mande uma mensagem com a sua decisão para retomar.', why), 'err');
}

/** "/orquestrar <objetivo>" (também /orq, /orchestrate e o antigo /coordenar): as opções da meta (--conferir). */
function parseOrch(raw) {
  const m = String(raw || '').trim().match(/^\/(orquestrar|orq|orchestrate|coordenar|coord|coordinate)(?=\s|$)/i);
  if (!m) return null;
  const g = parseGoal(String(raw).trim().replace(/^\/\S+/, '/meta'));
  // atalhos da Meta (etapa 6): /coordenar = líder que só planeja e delega; /orquestrar = modelo forte
  return g && { ...g, leader: /^coord/i.test(m[1]) ? 'coord' : 'strong' };
}
/** "/orquestrar parar|continuar". true se tratou. */
function orchCommand(conv, g) {
  const w = g.text.toLowerCase();
  if (['parar', 'stop', 'cancelar'].includes(w)) {
    if (!conv?.orch) return true;
    conv.orch.status = 'stopped'; conv.orch.endedAt = Date.now();
    orchEvent(conv, 'pause', L('parada por você'));
    for (const a of conv.agents || []) { const c = agentConv(a.id); if (c && AGENT_LIVE.has(agentState(c))) { if (running(c)) stop(c); else { api('/api/jobs/answer', { stop: c.id }).catch(() => {}); if (c.bg?.state === 'queued') c.bg = null; } c.agentOf = { ...c.agentOf, state: 'stopped' }; } }
    if (EXEC.running.has(conv.id)) EXEC.running.get(conv.id).stopped = true;
    if (running(conv)) stop(conv);
    orchCleanup(conv).catch(() => {});
    saveConvs(); scheduleRender();
    toast(L('Orquestração parada (os agentes também).'));
    return true;
  }
  if (['continuar', 'continue', 'retomar'].includes(w)) {
    if (!conv?.orch) return true;
    orchResume(conv);
    toast(L('Orquestração retomada.'));
    return true;
  }
  return false;
}

/** Volta a orquestrar (mensagem sua, ou /orquestrar continuar): zera lembretes e o disjuntor. */
function orchResume(conv, retry = true) {
  if (!conv?.orch || conv.orch.status === 'active') return;
  if (conv.orch.endedAt) conv.orch.pausedMs = (conv.orch.pausedMs || 0) + Date.now() - conv.orch.endedAt;
  conv.orch.status = 'active'; conv.orch.nudges = 0; conv.orch.fails = 0; delete conv.orch.why; delete conv.orch.endedAt;
  if (retry && conv.messages.at(-1)?.role === 'error') {
    conv.messages.push({ role: 'user', hidden: true, note: true, content: L('Retome a orquestração após o erro e confira o que falta.'), ts: Date.now() });
    if (!running(conv) && !conv.bg) (bgMode() ? startBg(conv) : runAgent(conv)).catch(() => {});
  }
  orchEvent(conv, 'resume', L('retomada'));
  saveConvs(); agentWatch();
}

function orchStart(conv, g) {
  api('/api/nivel/sinal', { sinal: 'coordenacao' }).catch(() => {});
  conv.orch = observeState({ text: g.text, check: g.check || '', leader: g.leader === 'coord' ? 'coord' : 'strong', ...taskBudget(g), startIndex: conv.messages.length, at: Date.now(), status: 'active', ledger: { facts: [], guesses: [], plan: [] }, events: [], spawned: 0, nudges: 0 });
  orchEvent(conv, 'start', L('começou: {0}', g.text));
  // o orquestrador é o modelo forte: o escolhido em "Orquestrador" (Configurações › API externa), senão o da conversa;
  // com líder "Coordenador" (aba Agentes) quem lidera é o modelo da conversa, que só planeja e delega
  const strong = g.leader === 'coord' ? null : apiFor('orchestrator');
  const sm = strong ? (S.models.models || []).find((m) => m.model === 'remote:' + strong) : null;
  if (sm) conv.modelId = sm.id;
  saveConvs();
  agentWatch();
  const shown = L('Orquestrar: {0}', g.text) + (g.check ? '\n' + L('Conferência: o comando `{0}` precisa terminar sem erro.', g.check) : '');
  return { content: shown, parts: [{ t: 'text', v: shown }], refs: [], specNote: orchHow(), orch: true };
}

/** Como orquestrar (vai junto com o pedido, como no /spec). */
function orchHow() {
  return L('Você é o orquestrador: um modelo forte que planeja e delega a agentes completos (modelos mais simples, cada um com conversa e ferramentas próprias). Você não edita arquivos nem roda comandos.')
    + '\n' + L('1. Entenda o pedido e leia só o necessário para planejar.')
    + '\n' + L('2. Esforço proporcional: tarefa simples = 1 agente; partes independentes ou comparação = 2 a 4; trabalho grande = mais, até {0} ao mesmo tempo. Não crie agentes para o que é trivial.', orchMaxLive())
    + '\n' + L('3. Registre com orch_ledger os fatos verificados, os palpites e o plano (passos com estado). Atualize a cada evento: é a sua memória.')
    + '\n' + L('4. Crie agentes com agent_spawn, cada um com objetivo, entregável (o que devolver, em que formato), por onde começar, limites (arquivos que pode alterar, o que não fazer) e como conferir. O agente não vê esta conversa: pedido vago vira trabalho duplicado.')
    + '\n' + L('5. Crie os agentes independentes juntos, na mesma resposta, e encerre a vez. O studio acorda você quando um agente terminar, com o relatório. Não fique esperando com agent_wait.')
    + '\n' + L('6. A cada evento: confira o relatório, atualize o registro e decida: próximos agentes, um agente de correção, agent_send para corrigir o rumo de quem ainda roda.')
    + '\n' + L('7. Para terminar: confira o resultado (um agente que testa, rodando o que foi pedido) e chame orch_finish com o resumo; depois responda ao usuário.')
    + '\n' + L('Muitas tarefas parecidas? Ponha no quadro da equipe (team_board, com dependências e arquivos; orch_tasks faz o mesmo) e crie alguns agentes com pool: true: eles pegam uma de cada vez até acabar. Os agentes trocam recados entre si e com você (team_message); os recados para você chegam como evento.');
}

function orchLedgerText(conv) {
  const lg = conv.orch?.ledger || {};
  const out = [];
  if (lg.facts?.length) out.push(L('Fatos:') + '\n' + lg.facts.map((x) => '- ' + x).join('\n'));
  if (lg.guesses?.length) out.push(L('Palpites:') + '\n' + lg.guesses.map((x) => '- ' + x).join('\n'));
  if (lg.plan?.length) out.push(L('Plano:') + '\n' + lg.plan.map((p) => `- [${p.id}] ${p.text} · ${L(ORCH_PLAN_STATUS[p.status] || p.status)}` + (p.agent ? ' · ' + p.agent : '')).join('\n'));
  return out.join('\n\n') || L('(registro vazio: comece com orch_ledger)');
}
function orchAgentsText(conv) {
  const list = conv.agents || [];
  if (!list.length) return L('(nenhum agente ainda)');
  return list.map((a) => {
    const c = agentConv(a.id);
    return `- ${a.name} (${a.id}) · ${agentStateLabel(agentState(c))}` + (c ? ' · ' + (convModel(c)?.name || '') : '') + (a.iso ? ' · ' + L('cópia isolada') : '');
  }).join('\n');
}
/** Nota no prompt de sistema enquanto a conversa orquestra: o registro e os agentes voltam a cada vez. */
function orchNote(conv) {
  const live = (conv.agents || []).filter((a) => AGENT_LIVE.has(agentState(agentConv(a.id)))).length;
  return L('# Modo orquestrador') + '\n' + L('Objetivo: {0}', conv.orch.text)
    + teamReplanNote(conv.orch)
    + '\n\n' + L('## Registro') + '\n' + orchLedgerText(conv)
    + '\n\n' + L('## Agentes') + '\n' + orchAgentsText(conv)
    + (conv.orch.board?.length ? '\n\n' + L('## Tarefas da equipe') + '\n' + teamBoardText(conv.orch.board) : '')
    + '\n\n' + L('Orçamento: {0} de {1} agentes criados; {2} rodando (até {3} ao mesmo tempo).', conv.orch.spawned || 0, orchMaxAgents(conv), live, orchMaxLive())
    + '\n' + L('Você só tem ferramentas de leitura, o registro e os agentes. Crie os agentes e encerre a vez; os relatórios chegam sozinhos.');
}

/** Plano do registro na lista de progresso da conversa (o cartão Progresso). */
function orchSyncTodos(conv) {
  const map = { done: 'done', running: 'in_progress' };
  conv.todos = (conv.orch?.ledger?.plan || []).map((p) => ({ text: `${p.id} · ${p.text}`, status: map[p.status] || 'pending' }));
  conv.todosAt = Date.now();
}

/** orch_ledger: troca as partes que vierem (fatos, palpites, plano). */
function orchLedger(args, tctx) {
  const conv = tctx.conv;
  if (!conv.orch) return { content: L('Só no modo orquestrador (/orquestrar).'), isError: true };
  const lg = conv.orch.ledger ||= { facts: [], guesses: [], plan: [] };
  const strs = (v) => (Array.isArray(v) ? v : []).map((x) => clipText(String(x || '').trim(), 400)).filter(Boolean).slice(0, 40);
  if (Array.isArray(args?.facts)) lg.facts = strs(args.facts);
  if (Array.isArray(args?.guesses)) lg.guesses = strs(args.guesses);
  if (Array.isArray(args?.plan)) {
    const incoming = args.plan.slice(0, 40).map((p, i) => ({
      id: String(p?.id || i + 1).slice(0, 12), text: clipText(String(p?.text || '').trim(), 300),
      status: Object.hasOwn(ORCH_PLAN_STATUS, p?.status) ? p.status : 'pending', ...(p?.agent ? { agent: String(p.agent).slice(0, 60) } : {}),
    })).filter((p) => p.text);
    if (conv.orch.replans?.length) {
      // Uma atualização parcial não deve apagar etapas reabertas nem reordenar entregas.
      const plan = new Map((lg.plan || []).map(t => [t.id, t]));
      for (const step of incoming) {
        if (plan.get(step.id)?.status !== 'done') plan.set(step.id, step);
      }
      lg.plan = Array.from(plan.values()).slice(0, 40);
    } else lg.plan = incoming;
  }
  conv.orch.ledger = { ...lg };
  orchSyncTodos(conv); saveConvs(); scheduleRender();
  return { content: L('Registro atualizado.') + '\n\n' + orchLedgerText(conv) };
}

/** orch_finish: fim da orquestração (sem agente rodando e com a conferência passando). */
async function orchFinish(args, tctx) {
  const conv = tctx.conv;
  if (!conv.orch) return { content: L('Só no modo orquestrador (/orquestrar).'), isError: true };
  const live = (conv.agents || []).filter((a) => AGENT_LIVE.has(agentState(agentConv(a.id))));
  if (live.length) return { content: L('Ainda há agentes rodando ({0}). Espere os relatórios (chegam sozinhos) ou pare com agent_stop.', live.map((a) => a.name).join(', ')), isError: true };
  if (conv.orch.check) {
    const r = await coordSh({ ...tctx, conv }, wsOf(conv), conv.orch.check);
    if (conv.orch.status !== 'active') return { isError: true, content: L('Orquestração pausada.') };
    if (!r.ok) {
      conv.orch.checkFails = (conv.orch.checkFails || 0) + 1;
      orchEvent(conv, 'check', L('a conferência `{0}` falhou', conv.orch.check));
      return { content: L('A conferência `{0}` falhou. Saída:\n{1}\n\nCrie um agente para corrigir e tente terminar de novo.', conv.orch.check, clipText((r.out + '\n' + r.err).trim(), 3000)), isError: true };
    }
  }
  conv.orch.status = 'done'; conv.orch.endedAt = Date.now(); conv.orch.summary = clipText(String(args?.summary || ''), 4000);
  orchCleanup(conv).catch(() => {});
  orchEvent(conv, 'finish', L('terminou: {0}', conv.orch.summary || L('sem resumo')));
  saveConvs(); scheduleRender();
  return { content: L('Orquestração encerrada. Agora responda ao usuário com o resultado: o que foi feito, como foi conferido e o que ficou de fora.') };
}

/** Modelo do próximo agente: a equipe de exploradores (modelos mais simples), em rodízio, sem a do orquestrador. */
function orchWorkerModel(P) {
  const own = String(convModel(P)?.model || '').replace(/^remote:/, '');
  const models = S.models.models || [];
  const team = apiForAll('explorer').filter((id) => id !== own && !apiCooled(id) && models.some((m) => m.model === 'remote:' + id));
  if (!team.length) return null;
  const id = team[(P.orch.spawned || 0) % team.length];
  return models.find((m) => m.model === 'remote:' + id) || null;
}

/** O pedido do agente no contrato do orquestrador (objetivo, entregável, por onde começar, limites, conferência). */
function orchTaskText(P, args, files) {
  return [
    L('Objetivo: {0}', String(args.task || '').trim()),
    args.deliverable ? L('Entregável (o que devolver no relatório, e em que formato): {0}', String(args.deliverable).trim()) : '',
    args.sources ? L('Por onde começar: {0}', String(args.sources).trim()) : '',
    files.length ? L('Limites: só altere {0}.', files.join(', ')) : L('Limites: não altere arquivos que não sejam necessários para o objetivo.'),
    args.limits ? String(args.limits).trim() : '',
    args.check ? L('Como conferir antes de terminar: {0}', String(args.check).trim()) : '',
    L('Contexto (o objetivo geral, de um orquestrador que coordena vários agentes): {0}', P.orch.text),
  ].filter(Boolean).join('\n\n');
}

/** agent_spawn no modo orquestrador: contrato, orçamento, modelo da equipe e cópia isolada quando os arquivos se
 *  cruzam com os de um agente ainda rodando. Devolve { err } ou { task, model, ws, iso, extra }. */
async function orchSpawnPrep(P, args, tctx, files, live) {
  if (!String(args.deliverable || '').trim()) return { err: L('No modo orquestrador, passe deliverable: o que o agente devolve no relatório (e em que formato). Diga também como conferir (check).') };
  const key = (s) => String(s || '').trim().toLowerCase();
  const again = (P.agents || []).filter((a) => key(a.name) === key(args.name)).length;
  if (args.name && again >= ORCH_BREAKER) {
    orchTrip(P, L('o agente "{0}" já foi criado {1} vezes', args.name, again));
    return { err: L('Disjuntor: "{0}" já foi criado {1} vezes e o trabalho não fechou. A orquestração foi pausada para o usuário decidir; termine a vez explicando o que travou e o que você sugere.', args.name, again) };
  }
  if ((P.orch.spawned || 0) >= orchMaxAgents(P)) return { err: L('Orçamento esgotado: {0} agentes já criados nesta orquestração. Termine com o que tem (orch_finish) ou peça ao usuário para aumentar o limite.', orchMaxAgents(P)) };
  const out = { task: orchTaskText(P, args, files), model: null, ws: null, iso: null, extra: teamNote(args.pool), team: P.id };
  if (args.pool) out.task += '\n\n' + teamPoolNote();
  if (!args.model) out.model = orchWorkerModel(P);
  const clash = files.length && live.some((k) => (k.a.files || []).some((x) => files.some((f) => agentPathHit(x, f))));
  if (clash) {
    const iso = await coordWtOpen({ ...tctx, conv: P, ws: wsOf(P) }, { id: 'a' + ((P.orch.spawned || 0) + 1) }, []);
    if (iso.err) return { err: L('Os arquivos se cruzam com os de um agente que ainda roda, e não deu para criar uma cópia isolada ({0}). Dê outros arquivos ou espere o outro terminar.', iso.err) };
    out.ws = iso.ws; out.iso = { top: iso.top, dir: iso.dir, base: iso.base };
    out.extra = L('Você trabalha numa cópia isolada do repositório (outro agente mexe nos mesmos arquivos ao mesmo tempo). Suas mudanças voltam para a pasta principal quando você terminar.') + ' ' + out.extra;
  }
  return out;
}

/** Junta a cópia isolada de um agente que terminou. Devolve uma linha para o evento. */
async function orchMerge(P, a) {
  if (!a.iso || a.isoDone) return '';
  const tctx = { conv: P, ws: wsOf(P) };
  const c = agentConv(a.id);
  if (agentState(c) !== 'done') { await coordWtClose(tctx, a.iso); a.isoDone = 'discarded'; return L('A cópia isolada de "{0}" foi descartada (o agente não terminou bem).', a.name); }
  if (a.reviewed && !a.reviewed.ok) return L('A revisão reprovou o trabalho de "{0}": {1}. As mudanças ficaram na cópia isolada (não entraram na pasta). Mande agent_send para "{0}" corrigir (ele continua na mesma cópia) ou agent_stop para descartar.', a.name, a.reviewed.why || L('sem motivo'));
  const m = await coordWtMerge(tctx, { ...a.iso }, {});
  if (!m.ok) { a.isoDone = 'kept'; return m.why || L('As mudanças de "{0}" não encaixaram na pasta.', a.name); }
  await coordWtClose(tctx, a.iso);
  a.isoDone = 'merged';
  return m.files?.length ? L('Mudanças de "{0}" trazidas da cópia isolada: {1}.', a.name, m.files.join(', ')) : '';
}

/** Evento: agentes que terminaram (e os que o juiz achou travados). O relatório de cada um volta numa mensagem
 *  nova e o orquestrador continua. Falhas seguidas demais: o disjuntor pausa em vez de acordar o orquestrador. */
async function orchDeliver(P, done, stuck = [], mail = []) {
  const notes = [];
  for (const a of done) {
    if (P.orch.status !== 'active') return;
    const note = await orchMerge(P, a).catch(e => String(e.message || e));
    if (note) notes.push(note);
  }
  if (P.orch.status !== 'active') return;
  for (const a of done) {
    a.delivered = true;
    const st = agentState(agentConv(a.id));
    P.orch.fails = st === 'done' ? 0 : (P.orch.fails || 0) + 1;
    orchEvent(P, st === 'done' ? 'done' : 'fail', L('"{0}" {1}', a.name, agentStateLabel(st)));
  }
  for (const s of stuck) s.a.stuckSent = s.sig;
  if (mail.length) { P.orch.mailSeen = Math.max(P.orch.mailSeen || 0, ...mail.map((m) => m.id)); orchEvent(P, 'mail', L('{0} mensagem(ns) dos agentes', mail.length)); }
  if ((P.orch.fails || 0) >= ORCH_BREAKER) {
    saveConvs();
    orchTrip(P, L('{0} agentes seguidos terminaram com erro ou parados', P.orch.fails));
    return;
  }
  const still = (P.agents || []).filter((a) => AGENT_LIVE.has(agentState(agentConv(a.id))));
  const head = done.length
    ? (done.length === 1 ? L('Evento: o agente "{0}" terminou.', done[0].name) : L('Evento: {0} agentes terminaram.', done.length))
    : stuck.length ? (stuck.length === 1 ? L('Evento: o agente "{0}" parece travado.', stuck[0].a.name) : L('Evento: {0} agentes parecem travados.', stuck.length))
    : L('Evento: mensagens dos agentes.');
  const body = head + '\n\n'
    + done.map((a) => {
      const c = agentConv(a.id);
      return `## ${a.name} (${a.id}) — ${agentStateLabel(agentState(c))}\n\n` + clipText(agentReport(c) || L('(terminou sem relatório)'), 12000);
    }).join('\n\n')
    + (stuck.length ? (done.length ? '\n\n' : '') + stuck.map((s) => `## ${s.a.name} (${s.a.id}) — ` + L('parece travado: {0}', s.why) + '\n\n' + L('Ainda rodando. Decida: agent_send com uma orientação concreta, agent_stop e criar outro com um pedido melhor, ou deixar seguir.')).join('\n\n') : '')
    + (mail.length ? '\n\n' + L('## Mensagens para você') + '\n' + mail.map((m) => `- ${m.from}${m.to === 'todos' ? ' → ' + L('todos') : ''}: ${clipText(m.text, 1500)}`).join('\n') : '')
    + (notes.length ? '\n\n' + notes.join('\n') : '')
    + '\n\n' + (still.length ? L('Ainda rodando: {0}.', still.map((a) => a.name).join(', ')) : L('Nenhum agente rodando agora.'))
    + '\n\n' + L('(Mensagem automática do studio. Confira o relatório, atualize o registro (orch_ledger) e decida o próximo passo. Os próximos eventos chegam sozinhos.)');
  P.orch.nudges = 0;
  P.messages.push({ role: 'user', content: body, parts: [{ t: 'text', v: body }], refs: [], ts: Date.now(), agentReports: done.map((a) => a.id), orchEvent: true });
  P.updatedAt = Date.now();
  saveConvs();
  if (P.id === S.curId) renderMessages(false);
  (bgMode() ? startBg(P) : runAgent(P)).catch(() => {});
}

/** Um passo do vigia para uma conversa que orquestra (chamado pelo agentWatch a cada 2 s). */
function orchTick(P) {
  // o juiz olha os agentes mesmo com o orquestrador ocupado; o evento sai quando ele ficar livre
  if (enforceTeamBudget(P)) return;
  const stuck = orchJudge(P);
  if (P._orchBusy || running(P) || P.bg || P.orch.status !== 'active') return;
  orchRecoverAgents(P);
  teamPoll(P);
  const mail = P._orchMail || [];
  const pending = (P.agents || []).filter((a) => !a.delivered && !AGENT_WAITING.has(a.id));
  // cópia isolada que terminou bem: só vira evento depois da revisão (ela começa aqui e roda como agente)
  const done = pending.filter((a) => !AGENT_LIVE.has(agentState(agentConv(a.id))) && orchReviewGate(P, a));
  if (done.length || stuck.length || mail.length) {
    P._orchBusy = true;
    P._orchMail = [];
    orchDeliver(P, done, stuck, mail).catch(() => {}).finally(() => { P._orchBusy = false; });
    return;
  }
  if ((P.agents || []).some((a) => AGENT_LIVE.has(agentState(agentConv(a.id))))) return;
  // nada rodando, o orquestrador parado e sem ter terminado
  const last = P.messages.at(-1);
  if (!last) return;
  if (last.role === 'user') { orchRecoverSelf(P); return; }
  if (last.role === 'error') { P.orch.status = 'paused'; P.orch.why = L('a última resposta deu erro'); orchEvent(P, 'pause', P.orch.why); saveConvs(); scheduleRender(); return; }
  if ((P.orch.nudges || 0) >= ORCH_NUDGES) {
    P.orch.status = 'paused'; P.orch.why = L('o orquestrador parou sem terminar e sem agentes rodando');
    orchEvent(P, 'pause', P.orch.why);
    saveConvs(); scheduleRender();
    if (P.id === S.curId) toast(L('Orquestração pausada: {0}. Mande uma mensagem ou /orquestrar continuar.', P.orch.why), 'err');
    return;
  }
  P.orch.nudges = (P.orch.nudges || 0) + 1;
  const note = L('(Nota do studio: nenhum agente está rodando e a orquestração não terminou. Crie os próximos agentes, ou confira e termine com orch_finish.)');
  P.messages.push({ role: 'user', hidden: true, note: true, content: note, ts: Date.now() });
  saveConvs();
  (bgMode() ? startBg(P) : runAgent(P)).catch(() => {});
}

function orchItems(f) {
  if (f && !['orquestrar', 'coordenar', 'orq'].some((w) => w.startsWith(f))) return [];
  return [{ kind: 'prompt', id: 'orquestrar', name: L('Orquestrar: um modelo forte coordena agentes'), desc: L('Planeja, cria agentes completos para cada parte, acompanha os relatórios e confere o resultado'), prompt: { id: 'orquestrar', title: 'orquestrar', text: '/orquestrar ' } }];
}

/* ============================================================ juiz de progresso por agente
   Olha cada agente que ainda roda: sem nenhuma atividade (mensagem nova ou texto crescendo) há orchStallMin minutos,
   ou repetindo a mesma chamada (ferramenta e argumentos) ORCH_LOOP vezes seguidas, ele está travado. Vira evento
   uma vez por travada (se o agente voltar a andar e travar de novo, vira outro). */
const ORCH_SEEN = new Map(); // id do agente -> { sig, at }
function orchAgentSig(c) {
  const last = c.messages.at(-1);
  return c.messages.length + ':' + String(last?.content || '').length + ':' + (last?.tool_calls?.length || 0);
}
function orchLoopOf(c) {
  const calls = [];
  for (const m of c.messages) for (const tc of m.role === 'assistant' ? m.tool_calls || [] : []) calls.push((tc.function?.name || '') + ' ' + (tc.function?.arguments || ''));
  if (calls.length < ORCH_LOOP) return '';
  const tail = calls.slice(-ORCH_LOOP);
  return tail.every((x) => x === tail[0]) ? tail[0].split(' ')[0] : '';
}
/** Devolve [{ a, sig, why }] dos agentes travados que ainda não viraram evento. */
function orchJudge(P) {
  const out = [];
  const now = Date.now();
  for (const a of P.agents || []) {
    const c = agentConv(a.id);
    if (!c || !AGENT_LIVE.has(agentState(c)) || agentState(c) === 'queued') continue;
    const sig = orchAgentSig(c);
    const seen = ORCH_SEEN.get(a.id);
    if (!seen || seen.sig !== sig) { ORCH_SEEN.set(a.id, { sig, at: now }); }
    const loop = orchLoopOf(c);
    const idle = now - (ORCH_SEEN.get(a.id).at) >= orchStallMs();
    orchLlmJudge(P, a, c);
    const drift = a.drift && !a.driftSent ? a.drift : null;
    if (!loop && !idle && !drift) continue;
    if (a.stuckSent === sig && !drift) continue;
    if (drift) a.driftSent = true;
    const why = loop ? L('repetiu a mesma chamada ({0}) {1} vezes seguidas', loop, ORCH_LOOP) : idle ? L('sem nenhuma atividade há {0}', fmtMs(now - ORCH_SEEN.get(a.id).at)) : L('o juiz acha que desviou: {0}', drift.why);
    if (a.stuckSig !== sig) { a.stuckSig = sig; orchEvent(P, 'stuck', L('"{0}" parece travado: {1}', a.name, why)); }
    out.push({ a, sig, why });
  }
  return out;
}

/* ============================================================ painel (página Coordenação) */
function orchStateOf(c) {
  const o = c.orch;
  if (o.status === 'done') return ['end', L('concluída')];
  if (o.status === 'stopped') return ['stop', L('parada')];
  if (o.status === 'paused') return ['stop', L('pausada')];
  const live = (c.agents || []).some((a) => AGENT_LIVE.has(agentState(agentConv(a.id))));
  return running(c) || c.bg || live ? ['run', L('trabalhando')] : ['idle', L('esperando')];
}
function orchRow(conv) {
  const o = conv.orch;
  const plan = o.ledger?.plan || [];
  const done = plan.filter((p) => p.status === 'done').length;
  const live = (conv.agents || []).filter((a) => AGENT_LIVE.has(agentState(agentConv(a.id)))).length;
  const [status, statusLabel] = orchStateOf(conv);
  return {
    id: conv.id, status, statusLabel, goal: false, title: o.text || conv.title, kind: L('Orquestração'), icon: svg('users'),
    progress: (plan.length ? Math.round(done * 100 / plan.length) : 0) + '%',
    description: [plan.length ? L('{0} de {1} passos', done, plan.length) : L('montando o plano'), L('{0} agentes', (conv.agents || []).length), live ? L('{0} rodando', live) : '', teamFolder(conv), fmtStamp(o.at)].filter(Boolean).join(' · '),
  };
}
function teamTokens(conv, start = 0) {
  return (conv?.messages || []).slice(start).reduce((sum, m) => sum + (m.role === 'assistant'
    ? (m.usage?.total_tokens || ((m.usage?.input_tokens ?? m.promptN ?? 0) + (m.usage?.output_tokens ?? m.tokens ?? 0)))
    : (m.apiTokens || 0)), 0);
}

function rosterAgent(a) {
  const child = agentConv(a.id);
  const row = agentCardRow(a.id);
  const info = child?.agentOf;
  const state = agentState(child);
  const tokens = teamTokens(child);
  const calls = new Map();
  const files = new Set();
  for (const m of child?.messages || []) {
    if (m.role === 'assistant') for (const call of m.tool_calls || []) calls.set(call.id, call.function);
    if (m.role !== 'tool' || m.status !== 'ok' || !FILE_MUT.has(m.name)) continue;
    const path = parseArgs(calls.get(m.tool_call_id)?.arguments || '{}')?.path;
    if (path) files.add(path);
  }
  return { ...row, model: child ? convModel(child)?.name || '' : '', tokens, files: [...files],
    tokensLabel: tokens ? L('{0} tokens', tokens) : '',
    clock: info?.ts && AGENT_LIVE.has(state) ? { start: info.ts, format: coordDur } : null,
    duration: info?.ts && (info.finished || AGENT_LIVE.has(state)) ? coordDur((info.finished || Date.now()) - info.ts) : '',
    stateLabel: row.asking ? L('Aguardando aprovação') : state === 'running' ? L('Executando') : agentStateLabel(state),
    report: info?.report || '' };
}

function orchPaneData(conv) {
  const o = conv.orch;
  const approvals = approvalQueue(conv);
  const [status, statusLabel] = approvals.length ? ['stop', L('Aguardando aprovação')] : orchStateOf(conv);
  const other = 'clock';
  const icon = (st) => svg(st === 'done' ? 'check' : st === 'running' ? 'loader' : st === 'failed' ? 'alert' : other, st === 'running' ? 'spin' : '');
  const agents = conv.agents || [];
  const live = agents.filter((a) => AGENT_LIVE.has(agentState(agentConv(a.id)))).length;
  const t = (at) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return {
    approvals,
    finished: o.status === 'done', check: o.check,
    ...teamObjective(conv, o.text), status, statusLabel, icon: svg('users'),
    stats: [L('{0} de {1} agentes', o.spawned || 0, orchMaxAgents(conv)), live ? L('{0} rodando', live) : '', o.check ? L('conferência: {0}', o.check) : '', convModel(conv)?.name || '', teamFolder(conv)].filter(Boolean),
    clock: teamClock(o),
    duration: coordDur((o.endedAt || Date.now()) - o.at - (o.pausedMs || 0)),
    why: o.status === 'active' ? '' : o.why || '', summary: o.summary ? md(clipText(o.summary, 2000)) : '',
    plan: (o.ledger?.plan || []).map((p) => ({ ...p, icon: icon(p.status) })),
    facts: o.ledger?.facts || [], guesses: o.ledger?.guesses || [],
    budget: budgetLabel(conv),
    root: convModel(conv)?.name || conv.title,
    agents: agents.map((a) => {
      const r = rosterAgent(a);
      r.controls = agentControls(conv, a);
      const tags = [a.iso ? L('cópia isolada') : '', a.reviewed ? (a.reviewed.ok ? L('revisão aprovou') : L('revisão reprovou')) : '', a.isoDone === 'merged' ? L('juntado') : ''].filter(Boolean);
      return tags.length ? { ...r, task: r.task + ' · ' + tags.join(' · ') } : r;
    }).filter(Boolean).sort((a, b) => Number(b.asking) - Number(a.asking)),
    agentsNote: agents.length ? L('{0} criados · {1} rodando', agents.length, live) : '',
    events: (o.events || []).slice(-60).reverse().map((e, i) => ({ id: e.at + ':' + i, kind: e.kind, time: t(e.at), text: e.text || e.kind })),
    board: (o.board || []).map((b) => ({ id: b.id, title: b.title, status: b.status === 'done' ? 'done' : b.status === 'claimed' ? 'running' : b.status === 'blocked' ? 'failed' : 'pending', icon: icon(b.status === 'done' ? 'done' : b.status === 'claimed' ? 'running' : b.status === 'blocked' ? 'failed' : 'pending'), owner: b.owner || '', deps: b.deps?.length ? L('depois de {0}', b.deps.join(', ')) : '' })),
    mail: (o.mailLog || []).slice(-20).reverse().map((m) => ({ id: m.id, time: t(m.at), from: m.from, to: m.to, text: m.text })),
    icons: menuIcons(),
    labels: {
      delivery: L('Balanço da entrega'), checked: L('Conferência aprovada'), pending: L('Etapas em aberto'), approvals: L('Aprovações pendentes'), root: L('Orquestrador'), cards: L('Cartões'), tree: L('Hierarquia'), compare: L('Comparar'), details: L('Passos e relatório'), files: L('Arquivos alterados'),
      columns: [L('Agente'), L('Modelo'), L('Tempo'), L('Tokens'), L('Arquivos')],
      board: L('Tarefas da equipe'), mail: L('Recados'), summary: L('Resumo'), plan: L('Plano'), noPlan: L('O orquestrador ainda não montou o plano.'), facts: L('Fatos'), guesses: L('Palpites'), agents: L('Agentes'), noAgents: L('Nenhum agente ainda.'), events: L('Linha do tempo') },
  };
}
function orchPageActions(conv) {
  const o = conv.orch;
  const actions = [coordinationAction('open', L('Abrir a conversa'), 'chat', () => { selectConv(conv.id); setView('chat'); })];
  if (o.status !== 'done' && !running(conv) && !conv.bg) actions.push(coordinationAction('budget', L('Limites'), 'clock', () => teamBudgetDialog(conv)));
  if (o.status === 'active') actions.push(coordinationAction('pause', L('Pausar'), 'clock', () => pauseTeam(conv)));
  if (o.status === 'active') actions.push(coordinationAction('stop', L('Parar'), 'stop', () => { if (conv.bg && !EXECUTOR) return api('/api/jobs/answer', { coordAct: { conv: conv.id, action: 'stopTeam' } }); orchCommand(conv, { text: 'parar' }); setTimeout(renderCoordPage, 300); }));
  else if (o.status !== 'done' && !teamBusy(conv)) actions.push(coordinationAction('resume', L('Continuar'), 'play', () => {
    orchResume(conv);
    if (!running(conv) && !conv.bg) orchTick(conv);
    setTimeout(renderCoordPage, 300);
  }));
  if (teamReplanAvailable(conv)) actions.push(coordinationAction('replan', L('Replanejar'), 'refresh', () => showTeamReplan(conv)));
  if (!teamBusy(conv)) {
    const archived = !!conv.coordArchived;
    actions.push(coordinationAction('archive', archived ? L('Desarquivar') : L('Arquivar'), 'archive', () => coordArchive(conv, !archived)));
  }
  return actions;
}
/** Começar uma orquestração sem decorar a sintaxe (botão da página Coordenação). */
function orchNewDialog() {
  const models = S.models.models;
  const strong = apiFor('orchestrator');
  const strongModel = strong ? models.find((m) => m.model === 'remote:' + strong) : null;
  const current = strongModel?.id || convModel(null)?.id;
  const modelId = models.some((model) => model.id === current) ? current : models[0]?.id || '';
  formDialog({
    title: L('Nova orquestração'), submit: L('Começar'),
    values: { goal: '', modelId, check: '', minutes: 0, tokens: 0, agentLimit: orchMaxAgents() },
    fields: [
      { key: 'goal', label: L('Objetivo'), type: 'textarea', hint: L('O orquestrador planeja, cria um agente para cada parte e confere; quanto mais claro o critério de pronto, melhor.'),
        attrs: { rows: 4, required: true, placeholder: L('Ex.: portar o jogo para PC, com os testes passando') } },
      { key: 'modelId', label: L('Modelo do orquestrador'), type: 'select', options: models.map((model) => [model.id, model.name || model.model]),
        hint: L('Ele só planeja, delega e lê relatórios: vale o seu modelo mais forte. Os agentes usam a equipe de exploradores.') },
      { key: 'check', label: L('Comando de conferência'), hint: L('Precisa terminar sem erro para a orquestração terminar.'), attrs: { placeholder: L('Opcional, ex.: cargo test') } },
      ...budgetFields(true),
    ],
    hint: L('Pasta: {0} · agentes: a equipe de exploradores, em rodízio.', S.ws?.path || ''),
    async save(values, close) {
      const text = values.goal.trim();
      if (!text) return false;
      close();
      const conversation = newConv();
      setView('chat'); selectConv(conversation.id);
      const item = orchStart(conversation, { ...taskBudget(values), text, check: values.check.trim() });
      if (values.modelId) conversation.modelId = values.modelId;
      await submit(conversation, item);
      return true;
    },
  });
}

/* ============================================================ revisão antes de juntar a cópia isolada */
function orchReviewOn() { return S.settings.orchReview !== false; }
/** true quando o agente já pode virar evento: sem cópia, já juntado, revisão desligada, ou revisão pronta. */
function orchReviewGate(P, a) {
  if (!a.iso || a.isoDone || !orchReviewOn() || agentState(agentConv(a.id)) !== 'done' || a.reviewed) return true;
  if (!a.reviewer) { a.reviewer = 'starting'; orchReviewStart(P, a).catch((e) => { a.reviewed = { ok: true, why: L('a revisão não começou ({0})', String(e.message || e)) }; }); return false; }
  if (a.reviewer === 'starting') return false;
  const r = agentConv(a.reviewer);
  if (r && AGENT_LIVE.has(agentState(r))) return false;
  const text = String(agentReport(r) || '');
  const bad = /(?:VEREDITO|VERDICT):\s*(?:REPROVADO|REJECTED)/i.test(text);
  const good = /(?:VEREDITO|VERDICT):\s*(?:APROVADO|APPROVED)/i.test(text);
  const why = bad ? clipText((text.split(/(?:VEREDITO|VERDICT):\s*(?:REPROVADO|REJECTED)\s*[-:—]?\s*/i)[1] || '').trim(), 400) : good ? '' : L('revisão sem veredito');
  a.reviewed = { ok: !bad, why, by: a.reviewer };
  orchEvent(P, 'review', bad ? L('revisão reprovou "{0}": {1}', a.name, why) : L('revisão aprovou "{0}"', a.name) + (why ? ' (' + why + ')' : ''));
  saveConvs();
  return true;
}
/** Revisor independente: um agente só de leitura (e comandos, para rodar testes) na cópia, noutra API. */
async function orchReviewStart(P, a) {
  const c = agentConv(a.id);
  const own = String(convModel(c)?.model || '').replace(/^remote:/, '');
  // nem a API de quem fez (revisão independente) nem a do orquestrador (o modelo forte fica para coordenar)
  const boss = String(convModel(P)?.model || '').replace(/^remote:/, '');
  const order = [...new Set([...apiForAll('reviewer'), ...apiForAll('explorer'), apiFor('auditor')].filter(Boolean))];
  const rid = order.find((id) => id !== own && id !== boss && !apiCooled(id)) || coordReviewerApi(own);
  const model = rid ? (S.models.models || []).find((m) => m.model === 'remote:' + rid) || null : null;
  const asked = clipText(String(c?.messages.find((m) => m.role === 'user')?.content || '').split('\n\n(Você é um agente')[0], 4000);
  const task = [
    L('Papel: revisor independente. Outro agente fez o trabalho abaixo numa cópia isolada do repositório (esta pasta). Confira se o pedido foi cumprido de verdade: veja o que mudou (git status, git diff), leia os arquivos alterados, rode build e testes se fizer sentido, procure o que ficou faltando ou quebrado. Não altere arquivos.'),
    L('Objetivo geral: {0}', P.orch.text),
    L('O pedido que o agente recebeu:\n{0}', asked),
    L('Relatório de quem fez:\n{0}', clipText(agentReport(c) || '', 6000)),
    L('Termine o relatório com uma linha exatamente assim: "VEREDITO: APROVADO" ou "VEREDITO: REPROVADO - <o que precisa corrigir>".'),
  ].join('\n\n');
  const rev = agentCreate(P, { task, name: L('revisão · {0}', a.name), ws: wsOf(c), groups: ['read', 'shell'], model, delivered: true });
  rev.agentOf = { ...rev.agentOf, review: a.id };
  a.reviewer = rev.id;
  orchEvent(P, 'review', L('revisão de "{0}" começou', a.name) + (model ? ' · ' + model.name : ''));
  saveConvs();
  await agentStart(rev);
}
/** Fim da orquestração: cópias isoladas que sobraram (reprovadas, ou de agentes parados) são descartadas. */
async function orchCleanup(P) {
  for (const a of P.agents || []) {
    if (!a.iso || a.isoDone) continue;
    if (AGENT_LIVE.has(agentState(agentConv(a.id)))) continue;
    await coordWtClose({ conv: P, ws: wsOf(P) }, a.iso).catch(() => {});
    a.isoDone = 'discarded';
  }
  saveConvs();
}

/* ============================================================ retomar
   Agente "rodando" que ninguém roda (o studio reiniciou com ele nesta página, ou o executor caiu): depois de um
   tempo de folga, volta a trabalhar uma vez, na mesma conversa (com todo o contexto); se cair de novo, conta como
   parado. O orquestrador parado no meio (a última mensagem é um evento ou um lembrete, e nada roda) acorda com uma
   nota "você estava aqui". */
const ORCH_ORPHAN = new Map(); // id -> desde quando parece órfão
function orchOrphanMs() { const v = Number(S.settings.orchOrphanMs); return v > 0 ? v : 15000; }
function orchOrphan(c) {
  if (!c || running(c)) return false;
  if (c.bg?.state === 'running' || c.bg?.state === 'queued') return false;
  return AGENT_LIVE.has(c.agentOf?.state || 'queued');
}
function orchRecoverAgents(P) {
  const now = Date.now();
  for (const a of P.agents || []) {
    const c = agentConv(a.id);
    if (!orchOrphan(c)) { ORCH_ORPHAN.delete(a.id); continue; }
    if (!ORCH_ORPHAN.has(a.id)) { ORCH_ORPHAN.set(a.id, now); continue; }
    if (now - ORCH_ORPHAN.get(a.id) < orchOrphanMs()) continue;
    ORCH_ORPHAN.delete(a.id);
    if ((a.restarts || 0) >= 1) {
      c.agentOf = { ...c.agentOf, state: 'stopped', report: L('(Interrompido duas vezes: o studio reiniciou ou o executor caiu no meio do trabalho.)') + '\n\n' + (agentReport({ ...c, agentOf: null }) || ''), finished: now };
      orchEvent(P, 'fail', L('"{0}" foi interrompido de novo e ficou parado', a.name));
      saveConvs();
      continue;
    }
    a.restarts = (a.restarts || 0) + 1;
    c.messages.push({ role: 'user', hidden: true, note: true, content: L('(Nota do studio: o trabalho foi interrompido no meio (o studio reiniciou). Continue de onde parou, conferindo o que já fez.)'), ts: now });
    orchEvent(P, 'recover', L('"{0}" foi interrompido e voltou a trabalhar', a.name));
    agentStart(c).catch(() => {});
  }
}
function orchRecoverSelf(P) {
  const now = Date.now();
  const key = 'self:' + P.id;
  if (!ORCH_ORPHAN.has(key)) { ORCH_ORPHAN.set(key, now); return; }
  if (now - ORCH_ORPHAN.get(key) < orchOrphanMs()) return;
  ORCH_ORPHAN.delete(key);
  const plan = (P.orch.ledger?.plan || []).filter((p) => p.status !== 'done').map((p) => p.text).slice(0, 6);
  P.messages.push({ role: 'user', hidden: true, note: true, ts: now, content: L('(Nota do studio: a orquestração foi interrompida no meio (o studio reiniciou ou a resposta caiu). Você estava aqui: {0}. Confira os eventos acima e o registro, e continue de onde parou.)', plan.length ? L('faltam {0}', plan.join('; ')) : L('sem passos abertos no plano')) });
  orchEvent(P, 'recover', L('o orquestrador foi interrompido e voltou'));
  saveConvs();
  (bgMode() ? startBg(P) : runAgent(P)).catch(() => {});
}
// depois de reiniciar, o vigia volta sozinho para as orquestrações ativas
if (!EXECUTOR) setInterval(() => { if (S.convs?.some((c) => c.orch?.status === 'active')) agentWatch(); }, 5000);

/* ============================================================ equipe: lista compartilhada e mensagens (fase 4) */
const TEAM_TOOL_NAMES = new Set(['team_tasks', 'team_claim', 'team_done', 'team_message']);
function teamApi(team, op, extra = {}) { return api('/api/team', { team, op, ...extra }); }
function teamBoardText(tasks) {
  const st = { open: L('aberta'), claimed: L('com alguém'), done: L('feita'), blocked: L('bloqueada') };
  return (tasks || []).map((t) => `- [${t.id}] ${t.title || ''} · ${st[t.status] || t.status}` + (t.owner ? ' · ' + t.owner : '') + (t.deps?.length ? ' · ' + L('depois de {0}', t.deps.join(', ')) : '') + (t.files?.length ? ' · ' + t.files.join(', ') : '') + (t.result ? ' · ' + clipText(t.result, 160) : '')).join('\n') || L('(lista vazia)');
}
/** Nota no pedido de cada agente da equipe: as ferramentas dela. lead: quem coordena ("orquestrador" no /orquestrar;
 *  fora dele, a conversa principal, o "líder"). */
function teamNote(pool, lead = 'orquestrador') {
  return lead === 'orquestrador'
    ? L('Você faz parte de uma equipe coordenada por um orquestrador. Ferramentas da equipe: team_tasks (ver a lista de tarefas), team_claim (pegar uma), team_done (marcar feita ou bloqueada, com o resultado) e team_message (recado para outro agente pelo nome, para "todos" ou para "orquestrador": use para avisar o que outro precisa saber, ou para perguntar ao orquestrador). Recados chegam sozinhos entre os seus passos.')
    : L('Você faz parte da equipe desta conversa, coordenada pela conversa principal (o líder). Ferramentas da equipe: team_tasks (ver o quadro de tarefas), team_claim (pegar uma), team_done (marcar feita ou bloqueada, com o resultado e como conferiu) e team_message (recado para outro agente pelo nome, para "todos" ou para "líder"). Recados chegam sozinhos entre os seus passos.');
}
/** Agente com pool: true trabalha no quadro até acabar. */
function teamPoolNote() {
  return L('Modo lista: trabalhe na lista de tarefas da equipe. Pegue uma com team_claim, faça, confira e marque com team_done (com o resultado, ou status blocked e o motivo); repita até team_claim dizer que não há mais nada para você. Então termine com o relatório de todas as que fez.');
}
const TEAM_LEAD_NAMES = new Set(['líder', 'lider', 'orquestrador']);
/** Ferramentas da equipe para os agentes (definidas aqui; não vêm do servidor). */
function teamToolDefs() {
  const obj = (props, req = []) => ({ type: 'object', properties: props, ...(req.length ? { required: req } : {}) });
  return [
    { type: 'function', function: { name: 'team_tasks', description: L('Equipe: mostra a lista de tarefas compartilhada (estado, quem pegou, dependências, arquivos).'), parameters: obj({}) } },
    { type: 'function', function: { name: 'team_claim', description: L('Equipe: pega uma tarefa da lista (a pedida, ou a próxima livre: aberta, com as dependências feitas e sem arquivos em comum com a de outro agente). Devolve o detalhe dela.'), parameters: obj({ id: { type: 'string', description: L('Opcional: a tarefa que você quer') } }) } },
    { type: 'function', function: { name: 'team_done', description: L('Equipe: marca uma tarefa sua como feita (done) ou bloqueada (blocked), com o resultado ou o motivo. open devolve à lista. Para done, confira antes (rode o teste, abra o arquivo, veja a saída) e diga em check como conferiu.'), parameters: obj({ id: { type: 'string' }, status: { type: 'string', enum: ['done', 'blocked', 'open'] }, result: { type: 'string' }, check: { type: 'string', description: L('Como você conferiu que está feita: o comando e o resultado, o arquivo que abriu, a saída que viu') } }, ['id', 'result']) } },
    { type: 'function', function: { name: 'team_message', description: L('Equipe: manda um recado para outro agente (pelo nome), para "todos" ou para "orquestrador". Chega entre os passos de quem recebe.'), parameters: obj({ to: { type: 'string' }, text: { type: 'string' } }, ['to', 'text']) } },
  ];
}
async function teamTool(name, args, tctx) {
  const c = tctx.conv, team = c.agentOf.team, who = c.agentOf.name;
  try {
    if (name === 'team_tasks') return { content: teamBoardText((await teamApi(team, 'list')).tasks) };
    if (name === 'team_claim') {
      // a tarefa pedida já está com ele (a da delegação, criada em nome dele): não é "nada para pegar"
      if (args.id) {
        const mine = ((await teamApi(team, 'list')).tasks || []).find((t) => t.id === String(args.id) && t.status === 'claimed' && String(t.owner).toLowerCase() === String(who).toLowerCase());
        if (mine) return { content: L('A tarefa [{0}] já é sua: não precisa pegar. Trabalhe nela e, ao terminar, marque com team_done (com check).', mine.id) + (mine.detail ? '\n\n' + mine.detail : '') };
      }
      const r = await teamApi(team, 'claim', { who, ...(args.id ? { id: String(args.id) } : {}) });
      if (!r.task) return { content: L('Nada para pegar agora: {0}.', r.none || '') };
      const t = r.task;
      return { content: L('Tarefa [{0}] {1} é sua.', t.id, t.title) + '\n\n' + (t.detail || '') + (t.files?.length ? '\n\n' + L('Arquivos: {0}', t.files.join(', ')) : '') + '\n\n' + L('Quando terminar: team_done com o resultado.') };
    }
    if (name === 'team_done') {
      const status = args.status || 'done';
      const check = String(args.check || '').trim();
      // feita sem dizer como conferiu não vale: volta para o agente verificar (é o que separa "fiz" de "está feito")
      if (status === 'done' && check.replace(/[^\p{L}\p{N}]/gu, '').length < 8)
        return { content: L('Antes de marcar [{0}] como feita, confira: rode o teste ou o comando, abra o arquivo, veja a saída. Depois chame team_done de novo dizendo em check como conferiu. Se não der para conferir, diga por quê em check, ou marque blocked com o motivo.', String(args.id || '')), isError: true };
      const result = String(args.result || '') + (check ? '\n' + L('Como conferiu: {0}', check) : '');
      const r = await teamApi(team, 'done', { who, id: String(args.id || ''), status, result });
      // nada mais para ele: nenhuma na mão; e, se é de lista, o quadro inteiro concluído (uma tarefa pode estar só
      // esperando a dependência que outro agente faz). Aí a próxima resposta é só o relatório
      const board = (await teamApi(team, 'list').catch(() => ({}))).tasks || [];
      const holds = board.some((t) => t.status === 'claimed' && String(t.owner).toLowerCase() === String(who).toLowerCase());
      const more = c.agentOf.pool && board.some((t) => t.status === 'open' || t.status === 'claimed');
      if (status !== 'open' && !holds && !more) {
        c.agentOf = { ...c.agentOf, finalOnly: true };
        return { content: L('Tarefa [{0}] marcada: {1}.', r.task.id, r.task.status) + '\n\n' + L('Não há mais tarefa para você no quadro. Escreva agora só o relatório final (o que fez, arquivos, como conferiu), sem ferramentas: depois disso você fica ocioso até haver nova demanda.') };
      }
      return { content: L('Tarefa [{0}] marcada: {1}.', r.task.id, r.task.status) };
    }
    if (name === 'team_message') {
      const to = String(args.to || '').trim();
      await teamApi(team, 'send', { from: who, to, text: String(args.text || '') });
      return { content: L('Recado entregue a {0}.', to) };
    }
  } catch (e) { return { content: String(e.message || e), isError: true }; }
  return { content: L('Ferramenta desconhecida.'), isError: true };
}
/** Recados novos para este agente (entram como nota antes do próximo passo). */
async function teamInbox(conv) {
  const team = conv.agentOf?.team;
  if (!team) return [];
  try {
    const r = await teamApi(team, 'inbox', { to: conv.agentOf.name, since: conv.agentOf.mailSeen || 0 });
    if (!r.mail?.length) return [];
    conv.agentOf = { ...conv.agentOf, mailSeen: Math.max(...r.mail.map((m) => m.id)) };
    return r.mail.map((m) => L('(Recado de {0} pela equipe: {1})', m.from, m.text));
  } catch { return []; }
}
/** Orquestrador: lista e recados (a cada ~3 s, do vigia). Recados para ele viram evento quando ele estiver livre. */
function teamPoll(P) {
  if (P._teamBusy || Date.now() - (P._teamAt || 0) < 3000) return;
  P._teamBusy = true; P._teamAt = Date.now();
  Promise.all([teamApi(P.id, 'list'), teamApi(P.id, 'log', { since: 0 })]).then(([b, l]) => {
    const tasks = b.tasks || [], log = (l.mail || []).slice(-40);
    if (JSON.stringify(tasks) !== JSON.stringify(P.orch.board || [])) { P.orch.board = tasks; saveConvs(); }
    if (log.length !== (P.orch.mailLog || []).length || log.at(-1)?.id !== P.orch.mailLog?.at(-1)?.id) { P.orch.mailLog = log; saveConvs(); }
    const seen = P.orch.mailSeen || 0;
    P._orchMail = log.filter((m) => m.id > seen && (m.to === 'orquestrador' || m.to === 'todos') && m.from !== 'orquestrador');
  }).catch(() => {}).finally(() => { P._teamBusy = false; });
}
/** Recados novos para o líder (a conversa principal, fora do /orquestrar): entram como nota antes do próximo passo.
 *  "orquestrador" também vale, para quem aprendeu o nome numa orquestração. */
async function teamLeadInbox(P) {
  if (!P?.team || P.orch || P.agentOf) return [];
  try {
    const r = await teamApi(P.id, 'log', { since: P.team.mailSeen || 0 });
    const mail = (r.mail || []).filter((m) => (TEAM_LEAD_NAMES.has(String(m.to).toLowerCase()) || m.to === 'todos') && !TEAM_LEAD_NAMES.has(String(m.from).toLowerCase()));
    const last = Math.max(P.team.mailSeen || 0, ...(r.mail || []).map((m) => m.id));
    if (last !== (P.team.mailSeen || 0)) P.team = { ...P.team, mailSeen: last };
    return mail.map((m) => L('(Recado de {0} pela equipe: {1})', m.from, m.text));
  } catch { return []; }
}

/* ------------------------------------------------------------ equipe da conversa: ocioso e acordado (etapa 2)
   Um colega da equipe que termina não sai: fica ocioso. O vigia (agentWatch → teamTick, a cada ~3 s) lê o quadro e
   os recados; se há tarefa livre (aberta, com as dependências feitas) e um colega de lista (pool) ocioso, ou um
   recado novo para um colega ocioso, ele volta a trabalhar com todo o contexto. O relatório só vai ao líder quando a
   equipe fica sem trabalho, para a conversa principal não acordar a cada tarefa. */
const TEAM_WAKE_MAX = 12;   // vezes que um colega acorda sozinho (depois disso, só chamado)
const TEAM_POLL_MS = 2500;
function teamClaimable(board) {
  const done = new Set((board || []).filter((t) => t.status === 'done').map((t) => t.id));
  return (board || []).filter((t) => t.status === 'open' && (t.deps || []).every((d) => done.has(d)));
}
/** Os colegas da equipe desta conversa (pausados e removidos da barra ficam de fora). */
function teamMembers(P) {
  return (P.agents || []).map((a) => ({ a, c: agentConv(a.id) }))
    .filter(({ a, c }) => c?.agentOf?.team === P.id && !a.detached && !P.agentRoster?.some((r) => r.id === a.targetId && r.paused));
}
/** Ocioso: terminou bem a última rodada e não está na fila nem rodando. */
function teamIdle(c) { return agentState(c) === 'done' && !running(c) && !c.bg; }
function teamMailFor(c, mail) {
  const me = String(c.agentOf.name || '').toLowerCase();
  return (mail || []).filter((m) => m.id > (c.agentOf.mailSeen || 0) && String(m.from).toLowerCase() !== me && (String(m.to).toLowerCase() === me || m.to === 'todos'));
}
/** Uma passada do vigia. Devolve true quando a equipe ainda tem trabalho a distribuir (o relatório ao líder espera). */
function teamTick(P) {
  if (!P.team || P.orch || P.agentOf || teamModeOff(P)) return false;
  const members = teamMembers(P);
  if (!members.length) return false;
  if (!P._teamBusy && Date.now() - (P._teamAt || 0) >= TEAM_POLL_MS) {
    P._teamBusy = true;
    Promise.all([teamApi(P.id, 'list'), teamApi(P.id, 'log', { since: 0 })]).then(([b, l]) => {
      const board = b.tasks || [];
      // só troca quando mudou: o quadro na tela (e a barra) acompanham pela reatividade
      if (JSON.stringify(board) !== JSON.stringify(P.team.board || [])) P.team = { ...P.team, board, ts: Date.now() };
      P._teamMail = l.mail || [];
    }).catch(() => {}).finally(() => { P._teamBusy = false; P._teamAt = Date.now(); });
  }
  if (!P._teamAt) return true; // a primeira leitura ainda não voltou: espera antes de entregar relatórios
  const board = P.team.board || [];
  let free = teamClaimable(board).length;
  const live = (P.agents || []).filter((x) => AGENT_LIVE.has(agentState(agentConv(x.id)))).length;
  let woke = false;
  for (const { a, c } of members) {
    if (!teamIdle(c) || (c.agentOf.wakes || 0) >= TEAM_WAKE_MAX || live + (woke ? 1 : 0) >= agentMax()) continue;
    // recado só acorda se ainda há trabalho no quadro (sem trabalho pendente, ninguém gasta tokens à toa)
    const pending = board.some((t) => t.status === 'open' || t.status === 'claimed');
    const mail = pending ? teamMailFor(c, P._teamMail) : [];
    const work = c.agentOf.pool && free > 0;
    if (!mail.length && !work) continue;
    if (work) free--;
    teamWake(P, a, c, work ? teamClaimable(board).length : 0, mail);
    woke = true;
  }
  // ainda há o que distribuir: tarefa livre e alguém de lista que pode pegar
  return woke || (teamClaimable(board).length > 0 && members.some(({ c }) => c.agentOf.pool && (AGENT_LIVE.has(agentState(c)) || (c.agentOf.wakes || 0) < TEAM_WAKE_MAX)));
}
/** Acorda um colega ocioso, com todo o contexto que já tinha. */
function teamWake(P, a, c, open, mail) {
  const why = [open ? L('Há {0} tarefa(s) livre(s) no quadro.', open) : '', ...mail.map((m) => L('(Recado de {0} pela equipe: {1})', m.from, m.text))].filter(Boolean).join('\n');
  const text = L('(Nota do studio: você estava ocioso na equipe e voltou a trabalhar.)') + '\n' + why + '\n' + L('Pegue com team_claim, faça, confira e marque com team_done (com check); quando não houver mais nada para você, termine com o relatório.');
  c.messages.push({ role: 'user', content: text, parts: [{ t: 'text', v: text }], refs: [], ts: Date.now() });
  const seen = Math.max(c.agentOf.mailSeen || 0, ...mail.map((m) => m.id));
  c.agentOf = agentActivation({ ...c.agentOf, state: 'queued', checking: false, report: '', finished: null, ts: Date.now(), wakes: (c.agentOf.wakes || 0) + 1, mailSeen: seen, finalOnly: false },
    open ? 'tarefa livre' : 'recado', open ? L('{0} tarefa(s) livre(s) no quadro', open) : mail.map((m) => m.from).join(', '));
  a.delivered = false;
  saveConvs();
  agentStart(c).catch(() => {});
}
/** Registro de cada ativação do agente (por que começou a gastar tokens): pedido, retomada, tarefa livre ou recado. */
function agentActivation(of, why, detail = '') {
  return { ...of, activations: [...(of.activations || []), { at: Date.now(), why, ...(detail ? { detail: clipText(String(detail), 120) } : {}) }].slice(-20) };
}
/** Fim do quadro: tudo feito ou bloqueado. Quem ainda roda sem tarefa na mão recebe a ordem de só relatar. */
function teamBoardFinished(P) {
  const board = P.team?.board || [];
  return board.length > 0 && board.every((t) => t.status === 'done' || t.status === 'blocked');
}
/** Pausar um agente da barra alcança todas as instâncias dele: o que está rodando para, e as tarefas dele no quadro
 *  voltam a ficar livres (ninguém fica "com" uma tarefa parada). */
async function rosterPauseStop(P, targetId) {
  const list = (P.agents || []).filter((a) => a.targetId === targetId && !a.detached);
  for (const a of list) await agentStopOne(P, a, 'pausa', L('Devolvida: o agente foi pausado.'));
  saveConvsNow(true);
}
/** O quadro da equipe na conversa (etapa 3): lido do quadro reativo (conv.team.board). No /orquestrar quem mostra é
 *  o painel da orquestração. */
function teamBoardModel() { return teamBoardModelFor(cur(), true); }
/** O mesmo quadro para qualquer conversa (a da tela, ou a escolhida na tela Equipes). */
function teamBoardModelFor(c, compact = false) {
  const board = c && !c.orch && !c.agentOf ? c.team?.board : null;
  if (!board?.length) return null;
  const done = board.filter((t) => t.status === 'done').length;
  const by = new Map(board.map((t) => [t.id, t]));
  const label = { open: L('aberta'), done: L('feita'), blocked: L('bloqueada') };
  const members = (c.agents || []).map(a => agentConv(a.id)).filter(k => k?.agentOf?.parent === c.id);
  const finished = done === board.length && !members.some(k => AGENT_LIVE.has(agentState(k)));
  const byOwner = new Map();
  for (const child of members) {
    const key = child.agentOf.name.toLowerCase();
    if (!byOwner.has(key) || AGENT_LIVE.has(agentState(child))) byOwner.set(key, child);
  }
  const owners = [...new Set(board.map(t => t.owner).filter(Boolean))];
  const summary = finished && compact ? owners.map(name => {
    const child = byOwner.get(name.toLowerCase());
    const count = board.filter(t => t.owner === name).length;
    const edits = child?.messages.filter(m => m.role === 'tool' && !m.undone && !m.isError &&
      (!m.status || m.status === 'ok') && (m.cps?.length || FILE_MUT.has(m.name))) || [];
    const ids = new Set(edits.map(m => m.tool_call_id));
    const paths = new Set();
    for (const m of child?.messages || []) for (const call of m.tool_calls || []) {
      if (!ids.has(call.id) || !['write_file', 'edit_file', 'apply_edit'].includes(call.function?.name)) continue;
      const path = parseArgs(call.function.arguments)?.path;
      if (path) paths.add(path);
    }
    return { name, count: count === 1 ? L('1 tarefa') : L('{0} tarefas', count),
      files: paths.size === 1 ? L('1 arquivo') : paths.size ? L('{0} arquivos', paths.size) : '',
      changes: edits.some(m => m.cps?.length) ? L('Ver mudanças') : '',
      review() {
        if (!child || !agentConv(child.id)) return;
        selectConv(child.id);
        if (workspacePanel.inert || workspacePanel.hidden) toggleWs();
        setWsTab('results');
      } };
  }) : [];
  const started = members.map(k => k.createdAt).filter(Boolean);
  const ended = members.map(k => k.agentOf.finished).filter(Boolean);
  const elapsed = started.length && ended.length ? Math.max(...ended) - Math.min(...started) : 0;
  return {
    compact, finished, summary, duration: finished && elapsed > 0 ? fmtMs(elapsed) : '',
    history: L('Ver histórico'), hideHistory: L('Ocultar histórico'),
    doneLabel: done === 1 ? L('1 tarefa concluída') : L('{0} tarefas concluídas', done),
    key: c.id, title: finished && compact ? L('Trabalho concluído') : L('Quadro da equipe'), progress: L('{0} de {1} feitas', done, board.length), done, total: board.length,
    expand: L('Mostrar o quadro'), collapse: L('Recolher o quadro'),
    // o mesmo pedido para todos (ex.: competição): o título aparece uma vez em cima e cada linha mostra o dono
    shared: board.length > 1 && board.every((t) => (t.title || '') === (board[0].title || '')) ? board[0].title || '' : '',
    tasks: board.map((t) => {
      const child = t.owner && byOwner.get(t.owner.toLowerCase());
      const activity = child && t.status === 'claimed' && AGENT_LIVE.has(agentState(child)) ? agentActivity(child).text : '';
      const checked = t.status === 'done' && /Como conferiu:|How it was checked:/.test(t.result || '');
      const waiting = t.status === 'open' && (t.deps || []).some((d) => by.get(d)?.status !== 'done');
      return {
        id: t.id, title: (board.length > 1 && board.every((x) => (x.title || '') === (board[0].title || '')) ? t.owner || L('livre') : t.title) || L('Tarefa'), status: t.status, checked, activity, owner: t.owner,
        waiting,
        label: t.status === 'claimed' ? L('com {0}', t.owner || '?') : label[t.status] || t.status,
        note: checked ? L('conferida') : t.status === 'blocked' ? clipText(t.result || '', 80) : waiting ? L('depois de {0}', t.deps.map(id => by.get(id)?.title || L('Tarefa')).join(', ')) : t.status === 'open' ? L('livre') : '',
        detail: [t.detail, t.result].filter(Boolean).join('\n\n') || t.title || '',
      };
    }),
  };
}

/* ------------------------------------------------------------ toda delegação vira tarefa no quadro
   O líder nem sempre escreve o quadro (modelos tendem a só delegar com agent_spawn). Então cada pedido a um agente,
   fora do /orquestrar e do /coordenar, entra no quadro já em nome dele: o quadro aparece sempre que há trabalho
   delegado, a pílula mostra a tarefa, e quando o agente termina sem marcar, o studio marca por ele. */
/* Equipe como modo da conversa (etapa 5). "Ajuda" escolhida na aba Agentes desliga a equipe: sem quadro automático,
   sem team_board para o líder e sem acordar ninguém. Ligada (Equipe), ou com um quadro já criado (sem escolha feita),
   delegar vira tarefa no quadro e colegas de lista pegam tarefas livres. */
function teamModeOff(P) { return P?.agentMode === 'help'; }
function teamModeOn(P) { return !!P && !P.agentOf && (P.agentMode === 'team' || (!teamModeOff(P) && !!P.team?.board?.length)); }
async function teamAutoTask(P, name, assignment, part = '') {
  if (!P || P.orch || P.coord || P.agentOf || !teamModeOn(P)) return null;
  const board = P.team?.board || [];
  let n = board.length + 1;
  while (board.some((t) => t.id === 'd' + n)) n++;
  const id = 'd' + n;
  const raw = String(part || '').trim() || String(assignment || '').split('\n').map((l) => l.replace(/^[#>*\-\s]+/, '').trim()).find(Boolean) || name;
  // "O @Inkling implementa: em player.gd…" vira "Implementa: em player.gd…" (o nome já aparece em "com Inkling")
  const own = '@' + name;
  let first = raw.split(own).join(' ').replace(/^\s*(?:o|a|e|the)\s+(?=\S)/i, '').replace(/^[\s,:;\-]+/, '').replace(/\s+/g, ' ').trim() || raw;
  first = first.charAt(0).toUpperCase() + first.slice(1);
  if (first.length > 90) first = first.slice(0, 89).replace(/\s+\S*$/, '') + '…';
  try {
    const r = await teamApi(P.id, 'upsert', { tasks: [{ id, title: first, detail: String(assignment || '').slice(0, 8000), status: 'claimed', owner: name }] });
    P.team = { ...(P.team || {}), board: r.tasks || [], ts: Date.now() };
    saveConvs();
    return id;
  } catch { return null; }
}
/** Nota no pedido do agente: qual é a tarefa dele no quadro. */
function teamAutoNote(id) {
  return L('Sua tarefa no quadro da equipe é [{0}] e já está em seu nome (não use team_claim nela). Quando terminar, confira e marque com team_done (id {0}, com check dizendo como conferiu).', id);
}
/** Fim da rodada de um agente: se a tarefa automática dele ainda está com ele, o studio marca (feita sem o visto de
 *  conferida, ou bloqueada se deu erro), e o quadro da conversa acompanha. */
function teamAutoClose(c, state) {
  const id = c.agentOf?.autoTask;
  const P = c.agentOf?.parent && S.convs.find((x) => x.id === c.agentOf.parent);
  if (!id || !P?.team || state === 'stopped') return;
  const task = (P.team.board || []).find((t) => t.id === id);
  (async () => {
    const list = (await teamApi(P.id, 'list')).tasks || [];
    const now = list.find((t) => t.id === id);
    if (now?.status === 'claimed' && String(now.owner).toLowerCase() === String(c.agentOf.name).toLowerCase()) {
      // sem o agente marcar (e dizer como conferiu), a tarefa não vira "feita": fica bloqueada, com o motivo à vista
      const report = String(c.agentOf.report || '').replace(/\s+/g, ' ').trim();
      const limited = c.messages.some((m) => m.role === 'error' && m.limit);
      const why = state !== 'done' ? L('deu erro') : limited ? L('parou no limite de passos sem marcar a tarefa') : L('terminou sem marcar a tarefa');
      await teamApi(P.id, 'done', { who: c.agentOf.name, id, status: 'blocked', result: clipText(why + (report ? ': ' + report : ''), 600) });
    }
    P.team = { ...P.team, board: (await teamApi(P.id, 'list')).tasks || [], ts: Date.now() };
    saveConvs();
  })().catch(() => {});
  void task;
}

/** As tarefas do quadro que estão com este agente (para não encerrar com uma na mão). */
async function teamHeldBy(c) {
  if (!c.agentOf?.team) return [];
  try { return ((await teamApi(c.agentOf.team, 'list')).tasks || []).filter((t) => t.status === 'claimed' && String(t.owner).toLowerCase() === String(c.agentOf.name).toLowerCase()); }
  catch { return []; }
}

/* ------------------------------------------------------------ passar a vez (etapa 4, estilo Swarm)
   Um agente da barra assume a conversa principal: a personalidade e o modelo dele entram no lugar dos do líder, com o
   mesmo histórico, e ele conversa direto com o usuário até devolver (agent_handoff to "líder", ou o botão Devolver).
   O estado fica na conversa (conv.handoff, reativo): a faixa "Falando com…" e a pílula da barra acompanham sozinhas. */
/** Passa a vez. Com defer (pela ferramenta, no meio da resposta do líder), a personalidade e o modelo só trocam quando
 *  a resposta do líder termina (handoffKick): a frase final dele ainda é dele. */
function handoffTo(P, target, why = '', defer = false) {
  const prev = P.handoff?.prev || { personaId: P.personaId ?? null, modelId: P.modelId ?? null };
  const modelId = target.model?.id || (target.persona?.agent?.on ? target.persona.agent.modelId : null) || null;
  P.handoff = { targetId: target.id, name: target.name, prev, since: Date.now(), personaId: target.persona?.id || null, modelId, ...(why ? { why: clipText(why, 300) } : {}), ...(defer ? { pending: true } : {}) };
  if (!defer) handoffApply(P);
  else saveConvs();
}
function handoffApply(P) {
  const h = P.handoff;
  if (!h) return;
  if (h.personaId) P.personaId = h.personaId;
  if (h.modelId) P.modelId = h.modelId;
  P.handoff = { ...h, pending: false };
  P.messages.push({ role: 'notice', content: L('A vez agora é de {0}.', h.name), ts: Date.now() });
  saveConvs();
}
function handoffBack(P) {
  if (!P.handoff) return '';
  const { prev, name } = P.handoff;
  if (!P.handoff.pending) { P.personaId = prev.personaId; P.modelId = prev.modelId; }
  P.handoff = null;
  P.messages.push({ role: 'notice', content: L('{0} devolveu a vez ao líder.', name), ts: Date.now() });
  saveConvs();
  return name;
}
/** Quando a resposta atual terminar, quem ficou com a vez responde (como a passagem do Swarm, no mesmo pedido). */
function handoffKick(P, note) {
  const t0 = Date.now();
  const tick = () => {
    if (running(P) || P.bg) { if (Date.now() - t0 < 120000) setTimeout(tick, 250); return; }
    if (P.handoff?.pending) handoffApply(P);
    P.messages.push({ role: 'user', hidden: true, note: true, content: note, ts: Date.now() });
    saveConvs();
    (bgMode() ? startBg(P) : runAgent(P)).catch(() => {});
  };
  setTimeout(tick, 250);
}
async function agentHandoff(args, tctx) {
  const P = tctx.conv;
  const no = (t, ...a) => ({ content: L(t, ...a), isError: true });
  if (P.agentOf) return no('Agentes não passam a vez: só a conversa principal.');
  if (P.orch || P.coord) return no('No /orquestrar e no /coordenar a vez não muda.');
  const to = String(args.to || '').trim();
  if (!to) return no('Passe to: o nome do agente, ou "líder" para devolver.');
  const why = String(args.reason || '').trim();
  if (TEAM_LEAD_NAMES.has(to.toLowerCase())) {
    if (!P.handoff) return { content: L('A vez já é do líder.') };
    const name = handoffBack(P);
    handoffKick(P, L('(Nota do studio: {0} devolveu a vez a você, o líder{1}. Continue a conversa a partir daqui.)', name, why ? ': ' + why : ''));
    return { content: L('Vez devolvida ao líder. Encerre a sua resposta agora em uma frase; o líder continua.') };
  }
  const target = resolveAgentTarget(to);
  if (target.error) return { content: target.error, isError: true };
  if (!target.id || target.unavailable) return no('Agente indisponível. Escolha uma personalidade ou modelo pelo menu @.');
  if (P.agentRoster?.some((r) => r.id === target.id && r.paused)) return no('Retome o agente pausado antes de passar a vez a ele.');
  if (P.handoff?.targetId === target.id) return { content: L('{0} já está com a vez.', target.name) };
  handoffTo(P, target, why, true);
  handoffKick(P, L('(Nota do studio: o líder passou a vez a você, {0}{1}. Responda ao último pedido do usuário e siga conversando direto com ele. Quando terminar, ou se o assunto sair da sua função, devolva com agent_handoff to: "líder".)', target.name, why ? ' — ' + why : ''));
  return { content: L('A vez agora é de {0}. Encerre a sua resposta em uma frase; {0} responde em seguida.', target.name) };
}
/** Botão da barra: passar a vez a um agente (a próxima mensagem do usuário já vai para ele) ou devolver ao líder. */
function handoffToggleUi(P, targetId) {
  if (!P || running(P)) return;
  if (P.handoff?.targetId === targetId) { handoffBack(P); return; }
  const target = resolveAgentTarget(targetId);
  if (target.id && !target.unavailable) handoffTo(P, target);
}
/** A faixa acima da caixa enquanto um agente está com a vez. */
function handoffBarModel() {
  const c = cur();
  if (!c?.handoff || c.agentOf) return null;
  return {
    id: 'handoffbar', cls: 'handoffbar', icon: 'robot',
    text: L('Falando com {0}', c.handoff.name), title: L('{0} está com a vez nesta conversa: responde com a personalidade e o modelo dele, até devolver ao líder.', c.handoff.name),
    actions: [{ label: L('Devolver ao líder'), run: () => { if (!running(c)) handoffBack(c); } }],
  };
}

/** team_board: o líder (a conversa principal) mexe no quadro da equipe desta conversa. No /orquestrar é o orch_tasks. */
async function teamBoard(args, tctx) {
  const P = tctx.conv;
  if (P.agentOf) return { content: L('Agentes usam team_tasks, team_claim e team_done; o quadro é de quem os chamou.'), isError: true };
  if (P.orch) return orchTasks(args, tctx);
  try {
    let r;
    if (Array.isArray(args.remove) && args.remove.length) r = await teamApi(P.id, 'remove', { ids: args.remove.map(String) });
    if (Array.isArray(args.add) && args.add.length) r = await teamApi(P.id, 'upsert', { tasks: args.add });
    if (!r) r = await teamApi(P.id, 'list');
    // salvo na conversa (reativa): o quadro aparece na tela e os agentes chamados daqui entram na equipe
    P.team = { ...(P.team || {}), board: r.tasks || [], ts: Date.now() };
    // o líder montou um quadro: a conversa passa ao modo Equipe (a aba mostra o quadro)
    if (!P.agentMode) P.agentMode = 'team';
    saveConvs();
    // colegas ociosos acordam com tarefa nova: o vigia pode ter desligado quando a equipe ficou sem trabalho
    if (teamMembers(P).length) { P._teamAt = 0; agentWatch(); }
    const open = P.team.board.filter((t) => t.status === 'open').length;
    return { content: L('Quadro da equipe:') + '\n' + teamBoardText(P.team.board) + (open ? '\n\n' + L('{0} tarefa(s) aberta(s). Chame agentes com agent_spawn pool: true (ou os da barra) para pegarem; os recados deles para você chegam como "líder".', open) : '') };
  } catch (e) { return { content: String(e.message || e), isError: true }; }
}

/** orch_tasks: o orquestrador mexe na lista. */
async function orchTasks(args, tctx) {
  const P = tctx.conv;
  if (!P.orch) return { content: L('Só no modo orquestrador (/orquestrar).'), isError: true };
  try {
    let r;
    const preserveDone = !!P.orch.replans?.length;
    if (Array.isArray(args.remove) && args.remove.length) r = await teamApi(P.id, 'remove', { ids: args.remove.map(String), preserveDone });
    if (Array.isArray(args.add) && args.add.length) r = await teamApi(P.id, 'upsert', { tasks: args.add, preserveDone });
    if (!r) r = await teamApi(P.id, 'list');
    P.orch.board = r.tasks || [];
    if (args.add?.length) orchEvent(P, 'tasks', L('lista da equipe: {0} tarefa(s)', P.orch.board.length));
    saveConvs(); scheduleRender();
    return { content: L('Lista da equipe:') + '\n' + teamBoardText(P.orch.board) };
  } catch (e) { return { content: String(e.message || e), isError: true }; }
}

/* ============================================================ juiz por modelo (opcional)
   A regra de "parado" e "em laço" não pega o agente que anda na direção errada. De tempos em tempos (orchJudgeMin,
   padrão 6 min, e só depois de pelo menos 6 passos novos), um modelo de fundo lê o pedido do agente e os últimos
   passos e responde PROGRESSO ou DESVIO. Desvio vira evento "parece travado" com o motivo. Desliga com
   orchLlmJudge: false. */
function orchLlmJudgeOn() { return S.settings.orchLlmJudge !== false; }
function orchJudgeMs() { const v = Number(S.settings.orchJudgeMin); return (v > 0 ? v : 6) * 60000; }
function orchLlmJudge(P, a, c) {
  if (!orchLlmJudgeOn() || a._judging || typeof sideAsk !== 'function') return;
  const steps = c.messages.filter((m) => m.role === 'tool').length;
  if (steps - (a.judgedSteps || 0) < 6 || Date.now() - (a.judgedAt || a.ts || 0) < orchJudgeMs()) return;
  a._judging = true; a.judgedSteps = steps; a.judgedAt = Date.now();
  const asked = clipText(String(c.messages.find((m) => m.role === 'user')?.content || '').split('\n\n(Você é um agente')[0], 3000);
  const calls = new Map();
  for (const m of c.messages) for (const tc of m.role === 'assistant' ? m.tool_calls || [] : []) calls.set(tc.id, tc);
  const recent = c.messages.filter((m) => m.role === 'tool').slice(-12).map((m) => { const tc = calls.get(m.tool_call_id); return '- ' + (m.name || tc?.function?.name || '') + ' ' + clipText(tc?.function?.arguments || '', 160) + ' → ' + clipText(String(m.content || ''), 200).replace(/\s+/g, ' '); }).join('\n');
  const said = clipText(splitThink(String(c.messages.findLast((m) => m.role === 'assistant' && m.content)?.content || '')).text, 800);
  const sys = L('Você avalia se um agente está avançando no pedido dele. Responda numa linha só: "PROGRESSO" se os passos recentes levam ao pedido, ou "DESVIO: <o que está errado, curto>" se ele está fazendo outra coisa, girando em volta do mesmo ponto sem avançar, ou insistindo numa abordagem que não funciona.');
  const user = L('Pedido do agente:\n{0}\n\nÚltimos passos:\n{1}\n\nÚltima fala:\n{2}', asked, recent, said);
  sideAsk(c, sys, user, { maxTokens: 120, timeout: 60000 }).then((r) => {
    const m = String(r || '').match(/DESVIO\s*:?\s*(.*)/i);
    if (m) { a.drift = { why: clipText(m[1].trim() || L('fora do pedido'), 300), sig: orchAgentSig(c) }; saveConvs(); }
  }).catch(() => {}).finally(() => { a._judging = false; });
}

/* ============================================================ aba Agentes (motor único, etapa 4)
   O painel da direita ganha a aba Agentes: os agentes da conversa numa lista viva (o que cada um faz, passos, Parar,
   Recado, Continuar, Abrir), as vagas e o modo da conversa (Ajuda, Equipe, Meta). Tudo derivado das conversas
   reativas; o Vue (WorkspaceAgents.vue) só desenha. Equipe e Meta reusam o quadro e a meta que já existem. */
const AGENT_PANEL_MODES = ['help', 'team', 'meta'];
function agentPanelMode(P) {
  if (AGENT_PANEL_MODES.includes(P.agentMode)) return P.agentMode;
  if (metaOf(P)?.phase === 'active') return 'meta';
  return P.team?.board?.length ? 'team' : 'help';
}
function agentPanelText(c, st, res, act) {
  if (AGENT_LIVE.has(st)) return act?.text || (st === 'queued' ? L('na fila') : L('trabalhando'));
  if (st === 'done') {
    if (res?.pending) return L('Pendências: {0}', clipText(res.pending, 90));
    const names = (res?.files || []).map((p) => String(p).split(/[\\/]/).pop());
    return names.length ? L('arquivos: {0}', names.slice(0, 3).join(', ') + (names.length > 3 ? ' +' + (names.length - 3) : '')) : L('sem mudanças em arquivos');
  }
  return st === 'error' ? clipText(String(c?.messages?.findLast((m) => m.role === 'error')?.content || ''), 90) : '';
}
function agentPanelRow(P, a, depth) {
  const c = agentConv(a.id), st = agentState(c), live = AGENT_LIVE.has(st);
  const res = live ? null : agentResultOf(c);
  const act = live && c ? agentActivity(c) : null;
  const steps = c ? c.messages.filter((m) => m.role === 'assistant' && m.tool_calls?.length).length : 0;
  const ask = c?.messages?.findLast((m) => m.role === 'user' && !m.hidden && !m.note);
  const sendTo = async (text) => {
    const r = await runAgentSend({ conv: P }, { id: a.id, message: text }, null);
    toast(r.content, r.isError ? 'err' : undefined);
    saveConvs(); AGENTS_TICK.n++;
  };
  return {
    id: a.id, name: a.name, profile: c?.agentOf?.profile || '', state: st, live, waiting: !!act?.asking,
    stateLabel: { running: L('trabalhando'), queued: L('na fila'), done: L('terminou'), error: L('deu erro'), stopped: L('parado'), gone: L('apagado') }[st] || st,
    task: clipText(String(ask?.content || '').split('\n')[0].trim(), 80),
    text: agentPanelText(c, st, res, act), steps, stepsLabel: steps ? agentStepsLabel(steps) : '',
    max: live ? Math.max(1, Number(S.settings.maxSteps) || 40) : 0, limit: !!res?.limit,
    kids: depth < 2 ? (c?.agents || []).filter((k) => !k.detached).map((k) => agentPanelRow(c, k, depth + 1)) : [],
    level: c ? agentLevelOf(c) : '', levelUp: c?.agentOf?.levelUp ? L('subiu de {0} para {1}', agentLevelLabel(c.agentOf.levelUp.from).toLowerCase(), agentLevelLabel(c.agentOf.levelUp.to).toLowerCase()) : '',
    setLevel: c ? (lv) => { agentSetLevel(c, lv); saveConvs(); AGENTS_TICK.n++; } : null,
    open: c ? () => selectConv(a.id) : null,
    stop: live ? async () => { await agentStopOne(P, a, 'parado', L('Devolvida: o agente foi parado.')); saveConvsNow(true); AGENTS_TICK.n++; } : null,
    send: c && st !== 'queued' ? sendTo : null,
    cont: !live && res?.limit ? () => sendTo('continue') : null,
    proof: agentProofView(c, res),
  };
}
function agentsPanelModel() {
  void AGENTS_TICK.n;
  const P = cur();
  const labels = {
    modes: L('Modo'), help: L('Ajuda'), team: L('Equipe'), meta: L('Meta'), call: L('Chamar agente'), send: L('Mandar recado'),
    stop: L('Parar'), cont: L('Continuar'), open: L('Abrir'), level: L('Pensamento'), sendNow: L('Enviar'), cancel: L('Cancelar'),
    empty: L('Nenhum agente nesta conversa ainda. Peça no chat (o Llama chama ajuda quando vale a pena) ou chame um agente.'),
    helpHint: L('O Llama chama agentes sozinho quando a tarefa tem partes independentes. Para escolher, escreva @ e o nome.'),
    teamHint: L('Na Equipe, o Llama divide o pedido em tarefas num quadro e chama colegas para pegar cada uma; quem é de lista pega sozinho as tarefas que ficam livres. Em Ajuda, a equipe fica desligada.'),
    teamEmpty: L('O quadro aparece aqui quando o Llama dividir o próximo pedido.'),
    metaHint: L('O Llama continua sozinho até cumprir o objetivo. A cada rodada um juiz confere.'),
    goal: L('Objetivo'), goalPlaceholder: L('Ex.: Login com Google funcionando, com testes passando'), leader: L('Quem lidera'),
    rounds: L('Rodadas'), check: L('Conferir com (opcional)'), checkPlaceholder: 'npm test', start: L('Começar'),
    pause: L('Pausar'), adjust: L('Ajustar'), end: L('Encerrar'), resume: L('Continuar'), fresh: L('Nova meta'), judge: L('Juiz'), childOf: L('Esta é a conversa de um agente.'), back: L('Voltar à conversa-mãe'),
    groupWaiting: L('Esperando você'), groupWorking: L('Trabalhando'), groupStopped: L('Parados'), search: L('Buscar agentes'),
    noMatch: L('Nenhum agente com esse nome.'), tasksBlocked: L('Bloqueadas'), tasksClaimed: L('Em andamento'), tasksOpen: L('A fazer'), tasksDone: L('Feitas'),
    more: L('Detalhes'), reply: L('Responder'), seeBoard: L('Ver o quadro'), tasksEmpty: L('O quadro aparece aqui quando o Llama dividir um pedido em tarefas.'),
  };
  if (!P) return null;
  if (P.agentOf) {
    const mother = agentConv(P.agentOf.parent);
    return { key: P.id, child: true, labels, text: L('Agente de "{0}": {1}.', mother?.title || '?', agentStateLabel(agentState(P))), back: mother ? () => selectConv(mother.id) : null };
  }
  const mode = agentPanelMode(P);
  const max = orchOn(P) ? orchMaxLive() : agentMax();
  const rows = (P.agents || []).filter((a) => !a.detached).map((a) => agentPanelRow(P, a, 0));
  const order = (r) => r.waiting ? 0 : r.state === 'running' ? 1 : r.state === 'queued' ? 2 : 3;
  rows.sort((x, y) => order(x) - order(y));
  const used = rows.filter((r) => r.live).length;
  const team = teamBoardModelFor(P, true);
  return {
    key: P.id, mode, labels,
    modes: AGENT_PANEL_MODES.map((id) => ({ id, label: labels[id] })),
    levels: AGENT_LEVELS.map((id) => ({ id, label: agentLevelLabel(id) })),
    setMode: (m) => { if (!AGENT_PANEL_MODES.includes(m)) return; P.agentMode = m; saveConvs(); AGENTS_TICK.n++; },
    slots: { used, max, label: L('{0} de {1} vagas em uso', used, max), pct: Math.min(100, Math.round(100 * used / max)) },
    rows, live: used,
    // quem espera você (pergunta ou aprovação): a aba fica laranja com esse número no lugar dos que trabalham
    waiting: rows.filter((r) => r.waiting).length,
    waitingLabel: L('{0} esperando você', rows.filter((r) => r.waiting).length),
    call: () => { focusEditor(); document.execCommand('insertText', false, '@'); checkMention(); },
    team,
    // o quadro mora na aba Tarefas; na Equipe, a aba Agentes mostra um resumo que leva até ele
    board: team ? { label: L('{0} de {1} tarefas feitas', team.done, team.total), open: () => setWsTab('tasks') } : null,
    tasksOpen: team ? Math.max(0, team.total - team.done) : 0,
    meta: agentPanelMeta(P, labels),
  };
}
/* Meta unificada (etapa 6): meta (/meta, líder Llama) e orquestração (líder Coordenador ou Modelo forte) aparecem com
   as mesmas quatro fases: ativa, pausada (por você), bloqueada (parou por um problema, com o motivo) e concluída. */
const META_PHASES = ['active', 'paused', 'blocked', 'done'];
function metaOf(c) {
  const o = c?.orch, g = c?.goal;
  if (o) {
    const phase = o.status === 'active' ? 'active' : o.status === 'done' ? 'done' : o.status === 'stopped' ? 'paused' : o.why ? 'blocked' : 'paused';
    return { kind: 'orch', leader: o.leader === 'coord' ? 'coord' : 'strong', phase, text: o.text, why: o.why || (o.status === 'stopped' ? L('Parada por você.') : ''), summary: o.summary || '' };
  }
  if (g) {
    const phase = g.status === 'active' ? 'active' : g.status === 'done' ? 'done' : ['limit', 'stuck', 'review'].includes(g.status) ? 'blocked' : 'paused';
    const why = g.why || (phase === 'blocked' ? goalState(g, c) : '');
    return { kind: 'goal', leader: 'llama', phase, text: g.text, why, summary: '' };
  }
  return null;
}
function metaPhaseLabel(phase) { return { active: L('Ativa'), paused: L('Pausada'), blocked: L('Bloqueada'), done: L('Concluída') }[phase] || phase; }
function metaLeaderLabel(leader) { return { llama: L('líder: Llama'), coord: L('líder: Coordenador'), strong: L('líder: modelo forte') }[leader] || ''; }

/* Faixa dos agentes acima da caixa (etapa 8): uma linha só no lugar dos cartões presos, do quadro e da atividade
   nas pílulas. Quantos trabalham, há quanto tempo, as tarefas do quadro e quem espera aprovação; tocar abre a aba. */
function agentsStripSummary(P, groups = []) {
  void AGENTS_TICK.n;
  // os agentes da conversa: os da lista dela e os que as ferramentas lançaram (como "está ajudando")
  const ids = new Set((P?.agents || []).filter((a) => !a.detached).map((a) => a.id));
  for (const m of P?.messages || []) if (m.role === 'tool') { for (const id of m.agents || []) ids.add(id); for (const s of m.subs || []) if (s.conv) ids.add(s.conv); }
  const live = [...ids].map((id) => agentConv(id)).filter((c) => c?.agentOf?.parent === P.id && AGENT_LIVE.has(agentState(c)));
  const rows = live.map((c) => { const act = agentActivity(c); return { id: c.id, name: c.agentOf.name, text: act.text || '', waiting: !!act.asking, open: () => selectConv(c.id) }; });
  // exploradores e coordenação (cartões que não são agentes da conversa): um item por cartão ao vivo
  for (const g of groups) if (g.live && g.kind !== L('Agentes')) rows.push({ id: g.key, name: clipText(g.title || g.kind || '', 40), text: g.now || '', waiting: false, open: null, t0: g.t0 });
  if (!rows.length) return null;
  const waiting = rows.find((r) => r.waiting);
  const board = teamModeOn(P) && P.team?.board?.length ? P.team.board : null;
  const done = board ? board.filter((t) => t.status === 'done').length : 0;
  return {
    key: P.id, rows,
    started: Math.min(...live.map((c) => c.agentOf?.ts || c.createdAt || Date.now()), ...rows.map((r) => r.t0 || Date.now())),
    title: rows.length === 1 ? rows[0].name : L('{0} agentes trabalhando', rows.length),
    detail: waiting ? L('{0} aguarda sua aprovação', waiting.name) : rows.length === 1 ? rows[0].text : '',
    tip: rows.map((r) => r.name + (r.text ? ': ' + r.text : '')).join('\n'),
    tasks: board ? L('{0} de {1} tarefas', done, board.length) : '',
    approve: waiting ? { label: L('Aprovar'), run: waiting.open } : null,
    open: () => openAgentsTab(board ? 'team' : 'help'),
    openLabel: L('Ver na aba Agentes'),
  };
}

/** Abre o painel da direita na aba Agentes, no modo pedido (o menu "+" e a faixa da meta usam). */
function openAgentsTab(mode) {
  const P = cur();
  if (P && !P.agentOf && AGENT_PANEL_MODES.includes(mode)) { P.agentMode = mode; saveConvs(); AGENTS_TICK.n++; }
  if (workspacePanel.inert || workspacePanel.hidden) toggleWs();
  setWsTab('agents');
}

/** A parte da Meta na aba: a meta (ou orquestração) em andamento, ou o formulário para começar uma. */
function agentPanelMeta(P, labels) {
  const g = P.goal, o = P.orch, meta = metaOf(P);
  const base = meta && !P._metaNew && { running: true, kind: meta.kind, phase: meta.phase, phaseLabel: metaPhaseLabel(meta.phase), leader: metaLeaderLabel(meta.leader), text: meta.text, why: meta.why, summary: meta.summary,
    fresh: meta.phase !== 'active' ? () => { P._metaNew = true; AGENTS_TICK.n++; } : null };
  if (base && meta.kind === 'orch') {
    return { ...base, round: L('{0} agentes criados', o.spawned || 0), judge: [],
      pause: meta.phase === 'active' ? () => orchCommand(P, { text: 'parar' }) : null,
      resume: meta.phase === 'paused' || meta.phase === 'blocked' ? () => orchCommand(P, { text: 'continuar' }) : null,
      end: meta.phase === 'active' ? () => orchCommand(P, { text: 'parar' }) : null };
  }
  if (base && meta.kind === 'goal') {
    const judge = P.messages.filter((m) => m.goal && m.role === 'user').slice(-2).reverse()
      .map((m) => ({ id: m.ts || m.content.length, text: clipText(String(m.content).split('\n')[0].replace(/^\(Meta, [^)]*\)\s*/, ''), 140) }));
    return { ...base, round: goalState(g, P), max: g.max || 0, done: Math.min(g.round || 0, g.max || 0), judge,
      pause: meta.phase === 'active' ? () => pauseGoal(P) : null,
      resume: meta.phase === 'paused' || meta.phase === 'blocked' ? () => goalCommand(P, '/meta continuar') : null,
      adjust: meta.phase !== 'active' && meta.phase !== 'done' ? () => adjustGoal(P) : null,
      end: meta.phase === 'active' ? () => goalStopBtn(P) : null };
  }
  const strong = apiFor('orchestrator');
  return {
    running: false,
    leaders: [
      { id: 'llama', label: L('Llama'), hint: L('faz o trabalho e chama ajuda') },
      { id: 'coord', label: L('Coordenador'), hint: L('só planeja e delega') },
      { id: 'strong', label: L('Modelo forte'), hint: strong ? L('outro modelo lidera') : L('configure em APIs › Orquestrador'), disabled: !strong },
    ],
    rounds: S.settings.goalMax ?? GOAL_MAX,
    start: async ({ text, leader, rounds, check }) => {
      text = String(text || '').trim();
      if (!text) { toast(L('Escreva o objetivo.'), 'err'); return false; }
      if (running(P) || P.bg) { toast(L('Espere esta resposta terminar para começar uma meta.'), 'err'); return false; }
      const g0 = { text, check: String(check || '').trim(), max: goalClamp(rounds === '' || rounds == null ? GOAL_MAX : Number(rounds)), here: false };
      const item = leader === 'llama' ? goalStart(P, g0) : orchStart(P, { ...g0, leader });
      delete P._metaNew;
      await submit(P, item);
      AGENTS_TICK.n++;
      return true;
    },
  };
}
