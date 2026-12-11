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
   Substitui o /coordenar (o comando antigo agora abre uma orquestração). */
'use strict';
/** O que o orquestrador usa: ler, pesquisar, lembrar, o registro e os agentes. Nada que escreva ou rode. */
const ORCH_KEEP_GROUPS = ['read', 'web', 'history', 'memory', 'kb', 'coord', 'explore'];
const ORCH_TOOLS = new Set(['list_directory', 'read_file', 'search_files', 'web_search', 'web_fetch', 'recall_history', 'memory', 'search_knowledge', 'orch_ledger', 'orch_finish', 'agent_spawn', 'agent_send', 'agent_wait', 'agent_stop']);
const ORCH_PLAN_STATUS = { pending: 'a fazer', running: 'em andamento', done: 'feito', failed: 'falhou', blocked: 'bloqueado' };
/** Lembretes quando o orquestrador para sem agentes rodando e sem terminar; depois disso, a orquestração pausa. */
const ORCH_NUDGES = 2;
function orchMaxLive() { const v = Number(S.settings.orchMaxLive); return v > 0 ? Math.min(32, v) : 6; }
function orchMaxAgents() { const v = Number(S.settings.orchMaxAgents); return v > 0 ? Math.min(200, v) : 24; }
function orchOn(conv) { return conv?.orch?.status === 'active'; }

/** "/orquestrar <objetivo>" (também /orq, /orchestrate e o antigo /coordenar): as opções da meta (--conferir). */
function parseOrch(raw) {
  const m = String(raw || '').trim().match(/^\/(?:orquestrar|orq|orchestrate|coordenar|coord|coordinate)(?=\s|$)/i);
  if (!m) return null;
  return parseGoal(String(raw).trim().replace(/^\/\S+/, '/meta'));
}
/** "/orquestrar parar|continuar". true se tratou. */
function orchCommand(conv, g) {
  const w = g.text.toLowerCase();
  if (['parar', 'stop', 'cancelar'].includes(w)) {
    if (!conv?.orch) return true;
    conv.orch.status = 'stopped'; conv.orch.endedAt = Date.now();
    for (const a of conv.agents || []) { const c = agentConv(a.id); if (c && AGENT_LIVE.has(agentState(c))) { if (running(c)) stop(c); else api('/api/jobs/answer', { stop: c.id }).catch(() => {}); c.agentOf = { ...c.agentOf, state: 'stopped' }; } }
    if (running(conv)) stop(conv);
    saveConvs(); scheduleRender();
    toast(L('Orquestração parada (os agentes também).'));
    return true;
  }
  if (['continuar', 'continue', 'retomar'].includes(w)) {
    if (!conv?.orch) return true;
    conv.orch.status = 'active'; conv.orch.nudges = 0; delete conv.orch.why;
    saveConvs(); agentWatch();
    toast(L('Orquestração retomada.'));
    return true;
  }
  return false;
}

function orchStart(conv, g) {
  api('/api/nivel/sinal', { sinal: 'coordenacao' }).catch(() => {});
  conv.orch = observeState({ text: g.text, check: g.check || '', at: Date.now(), status: 'active', ledger: { facts: [], guesses: [], plan: [] }, events: [], spawned: 0, nudges: 0 });
  // o orquestrador é o modelo forte: o escolhido em "Orquestrador" (Configurações › API externa), senão o da conversa
  const strong = apiFor('orchestrator');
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
    + '\n' + L('7. Para terminar: confira o resultado (um agente que testa, rodando o que foi pedido) e chame orch_finish com o resumo; depois responda ao usuário.');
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
    + '\n\n' + L('## Registro') + '\n' + orchLedgerText(conv)
    + '\n\n' + L('## Agentes') + '\n' + orchAgentsText(conv)
    + '\n\n' + L('Orçamento: {0} de {1} agentes criados; {2} rodando (até {3} ao mesmo tempo).', conv.orch.spawned || 0, orchMaxAgents(), live, orchMaxLive())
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
    lg.plan = args.plan.slice(0, 40).map((p, i) => ({
      id: String(p?.id || i + 1).slice(0, 12), text: clipText(String(p?.text || '').trim(), 300),
      status: Object.hasOwn(ORCH_PLAN_STATUS, p?.status) ? p.status : 'pending', ...(p?.agent ? { agent: String(p.agent).slice(0, 60) } : {}),
    })).filter((p) => p.text);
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
    if (!r.ok) {
      conv.orch.checkFails = (conv.orch.checkFails || 0) + 1;
      return { content: L('A conferência `{0}` falhou. Saída:\n{1}\n\nCrie um agente para corrigir e tente terminar de novo.', conv.orch.check, clipText((r.out + '\n' + r.err).trim(), 3000)), isError: true };
    }
  }
  conv.orch.status = 'done'; conv.orch.endedAt = Date.now(); conv.orch.summary = clipText(String(args?.summary || ''), 4000);
  (conv.orch.events ||= []).push({ at: Date.now(), kind: 'finish' });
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
  if ((P.orch.spawned || 0) >= orchMaxAgents()) return { err: L('Orçamento esgotado: {0} agentes já criados nesta orquestração. Termine com o que tem (orch_finish) ou peça ao usuário para aumentar o limite.', orchMaxAgents()) };
  const out = { task: orchTaskText(P, args, files), model: null, ws: null, iso: null, extra: '' };
  if (!args.model) out.model = orchWorkerModel(P);
  const clash = files.length && live.some((k) => (k.a.files || []).some((x) => files.some((f) => agentPathHit(x, f))));
  if (clash) {
    const iso = await coordWtOpen({ ...tctx, conv: P, ws: wsOf(P) }, { id: 'a' + ((P.orch.spawned || 0) + 1) }, []);
    if (iso.err) return { err: L('Os arquivos se cruzam com os de um agente que ainda roda, e não deu para criar uma cópia isolada ({0}). Dê outros arquivos ou espere o outro terminar.', iso.err) };
    out.ws = iso.ws; out.iso = { top: iso.top, dir: iso.dir, base: iso.base };
    out.extra = L('Você trabalha numa cópia isolada do repositório (outro agente mexe nos mesmos arquivos ao mesmo tempo). Suas mudanças voltam para a pasta principal quando você terminar.');
  }
  return out;
}

/** Junta a cópia isolada de um agente que terminou. Devolve uma linha para o evento. */
async function orchMerge(P, a) {
  if (!a.iso || a.isoDone) return '';
  const tctx = { conv: P, ws: wsOf(P) };
  const c = agentConv(a.id);
  if (agentState(c) !== 'done') { await coordWtClose(tctx, a.iso); a.isoDone = 'discarded'; return L('A cópia isolada de "{0}" foi descartada (o agente não terminou bem).', a.name); }
  const m = await coordWtMerge(tctx, { ...a.iso }, {});
  if (!m.ok) { a.isoDone = 'kept'; return m.why || L('As mudanças de "{0}" não encaixaram na pasta.', a.name); }
  await coordWtClose(tctx, a.iso);
  a.isoDone = 'merged';
  return m.files?.length ? L('Mudanças de "{0}" trazidas da cópia isolada: {1}.', a.name, m.files.join(', ')) : '';
}

/** Evento: agentes que terminaram. O relatório de cada um volta numa mensagem nova e o orquestrador continua. */
async function orchDeliver(P, done) {
  const notes = [];
  for (const a of done) { const n = await orchMerge(P, a).catch((e) => String(e.message || e)); if (n) notes.push(n); }
  for (const a of done) a.delivered = true;
  const still = (P.agents || []).filter((a) => AGENT_LIVE.has(agentState(agentConv(a.id))));
  const body = (done.length === 1 ? L('Evento: o agente "{0}" terminou.', done[0].name) : L('Evento: {0} agentes terminaram.', done.length)) + '\n\n'
    + done.map((a) => {
      const c = agentConv(a.id);
      return `## ${a.name} (${a.id}) — ${agentStateLabel(agentState(c))}\n\n` + clipText(agentReport(c) || L('(terminou sem relatório)'), 12000);
    }).join('\n\n')
    + (notes.length ? '\n\n' + notes.join('\n') : '')
    + '\n\n' + (still.length ? L('Ainda rodando: {0}.', still.map((a) => a.name).join(', ')) : L('Nenhum agente rodando agora.'))
    + '\n\n' + L('(Mensagem automática do studio. Confira o relatório, atualize o registro (orch_ledger) e decida o próximo passo. Os próximos eventos chegam sozinhos.)');
  (P.orch.events ||= []).push({ at: Date.now(), kind: 'done', agents: done.map((a) => a.name) });
  P.orch.nudges = 0;
  P.messages.push({ role: 'user', content: body, parts: [{ t: 'text', v: body }], refs: [], ts: Date.now(), agentReports: done.map((a) => a.id), orchEvent: true });
  P.updatedAt = Date.now();
  saveConvs();
  if (P.id === S.curId) renderMessages(false);
  (bgMode() ? startBg(P) : runAgent(P)).catch(() => {});
}

/** Um passo do vigia para uma conversa que orquestra (chamado pelo agentWatch a cada 2 s). */
function orchTick(P) {
  if (P._orchBusy || running(P) || P.bg) return;
  const pending = (P.agents || []).filter((a) => !a.delivered && !AGENT_WAITING.has(a.id));
  const done = pending.filter((a) => !AGENT_LIVE.has(agentState(agentConv(a.id))));
  if (done.length) {
    P._orchBusy = true;
    orchDeliver(P, done).catch(() => {}).finally(() => { P._orchBusy = false; });
    return;
  }
  if ((P.agents || []).some((a) => AGENT_LIVE.has(agentState(agentConv(a.id))))) return;
  // nada rodando, o orquestrador parado e sem ter terminado
  const last = P.messages.at(-1);
  if (!last || last.role === 'user') return;
  if (last.role === 'error') { P.orch.status = 'paused'; P.orch.why = L('a última resposta deu erro'); saveConvs(); scheduleRender(); return; }
  if ((P.orch.nudges || 0) >= ORCH_NUDGES) {
    P.orch.status = 'paused'; P.orch.why = L('o orquestrador parou sem terminar e sem agentes rodando');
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
