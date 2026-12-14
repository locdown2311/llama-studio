/* llama studio - /meta (/goal): o agente trabalha, confere se chegou no objetivo e continua melhorando até chegar.
   "/meta <objetivo>" na caixa de mensagem liga; opcional "--conferir <comando>" (ex.: npm test) e "--rodadas N".
   A cada fim de resposta: roda o comando de conferência (se houver) e um juiz (API de segundo plano, a da conversa
   ou o modelo local) decide se o objetivo foi alcançado. Se não, manda a próxima rodada com o que falta.
   Para quando chega, quando bate o limite de rodadas, quando você aperta Parar ou quando não há progresso.
   Roda sozinha em segundo plano (o executor): dá para fechar o app; o executor encadeia as rodadas na mesma
   tarefa (executorRun) e conta o progresso na faixa. --aqui roda nesta tela. */
'use strict';

const GOAL_MAX = 0; // 0 = sem limite de rodadas (para quando o juiz diz pronto, quando empaca ou quando você para)
/** "rodada 3 de 10" ou só "rodada 3" (sem limite). */
function goalClamp(n) { n = Math.round(Number(n)); return Number.isFinite(n) && n > 0 ? Math.min(1000, n) : 0; }
function goalRound(g) { return g.max ? L('rodada {0} de {1}', Math.min(g.round + 1, g.max), g.max) : L('rodada {0}', g.round + 1); }

/** "/meta ..." ou "/goal ...": devolve { text, check, max } ou null (não é um comando de meta). */
function parseGoal(raw) {
  const m = String(raw || '').trim().match(/^\/(?:goal|meta)(?:\s+([\s\S]*))?$/i);
  if (!m) return null;
  let text = (m[1] || '').trim();
  let check = '', max = null;
  text = text.replace(/--(?:conferir|check)\s+("([^"]+)"|'([^']+)'|(\S+))/i, (_, a, b, c, d) => { check = b || c || d || ''; return ''; });
  text = text.replace(/--(?:rodadas|max|rounds)\s+(\d+)/i, (_, n) => { max = Number(n); return ''; });
  let here = false;
  text = text.replace(/--(?:aqui|here)\b/i, () => { here = true; return ''; });
  // quem lidera (etapa 6): --lider coordenador|forte leva a meta para a orquestração; Llama (padrão) fica na meta
  let leader = '';
  text = text.replace(/--(?:l[ií]der|leader)\s+(\S+)/i, (_, w) => { leader = /^coord/i.test(w) ? 'coord' : /^(forte|strong|orq)/i.test(w) ? 'strong' : 'llama'; return ''; });
  return { text: text.trim(), check: check.trim(), here, max: goalClamp(max !== null ? max : (S.settings.goalMax ?? GOAL_MAX)), ...(leader ? { leader } : {}) };
}

/** Comandos sobre a meta atual: "/meta" (mostra), "/meta parar", "/meta continuar". true se tratou. */
function goalCommand(conv, raw) {
  const g = parseGoal(raw);
  if (!g) return false;
  const word = g.text.toLowerCase();
  if (!g.text) {
    if (conv?.goal?.status === 'active') toast(L('Meta: {0} · {1}', conv.goal.text, goalState(conv.goal, conv)));
    else goalDialog();
    return true;
  }
  if (['parar', 'stop', 'cancelar'].includes(word)) { if (conv?.goal) goalStopBtn(conv); return true; }
  if (['continuar', 'continue', 'retomar'].includes(word)) {
    if (conv?.goal && !running(conv) && !conv.bg && !conv.goal.checking) {
      const goal = conv.goal;
      goal.status = 'active';
      if (goal.endedAt) goal.pausedMs = (goal.pausedMs || 0) + Date.now() - goal.endedAt;
      delete goal.endedAt; delete goal.why;
      const revision = goal.revision = (goal.revision || 0) + 1;
      // meta de coordenação: o modo coordenador volta junto (sem isso o painel dizia "parado" e o agente seguia
      // com todas as ferramentas, fazendo ele mesmo em vez de delegar)
      if (conv.coord && conv.coord.status !== 'active') { conv.coord.status = 'active'; delete conv.coord.endedAt; }
      saveConvs(); if (typeof coordTick === 'function') coordTick();
      // retoma o espelho salvo (rodada, contadores, plano) antes de mandar a próxima rodada
      carregarMeta(conv).then(() => {
        if (conv.goal !== goal || goal.status !== 'active' || revision !== goal.revision || running(conv) || conv.bg) return;
        if (goal.max && goal.round >= goal.max) goal.max = goal.round + 1;
        submit(conv, { ...goalNext(conv, L('Retomada por você.'), ''), noBg: false, bg: true });
      });
    }
    return true;
  }
  return false;
}

function goalState(g, conv) {
  const t = conv?.todos || [];
  const plan = t.length ? ' · ' + L('etapas {0}/{1}', t.filter((x) => x.status === 'done').length, t.length) : '';
  return { paused: L('pausada'), active: goalRound(g) + plan, done: L('alcançada'), stopped: L('parada'), limit: L('limite de rodadas'), stuck: L('sem progresso'), review: L('para conferir') }[g.status] || g.status;
}

// Metas persistentes (parte 2 item 2): o JS continua sendo a autoridade do
// loop; o Rust é só um espelho durável (plano, rodada, contadores), para a
// meta sobreviver a fechar o app. Falha de rede nunca quebra a meta.
function metaParaSalvar(conv) {
  const g = conv.goal;
  if (!g) return null;
  const statusMap = { paused: 'Travada', active: 'Ativa', done: 'Concluida', stuck: 'Travada', stopped: 'Cancelada', limit: 'Travada', review: 'Travada' };
  // contadores da sequência final de rodadas sem avanço (mais recente primeiro)
  const seq = [];
  for (let i = (g.log || []).length - 1; i >= 0; i--) {
    const e = g.log[i];
    if (e.done || e.unclear) break;
    if (seq.length && e.reason !== seq[0].reason) break;
    seq.push(e);
  }
  let tentativas = 0;
  for (const e of seq) { if (e.sig === seq[0].sig) tentativas++; else break; }
  return {
    id: conv.id,
    objetivo: g.text,
    plano: (conv.todos || []).map((t) => ({ titulo: t.text, feita: t.status === 'done', verificacao: '' })),
    rodada: g.round,
    tentativas_sem_avanco: tentativas,
    ultimo_motivo: seq.length ? (seq[0].reason || '') : '',
    vezes_mesmo_motivo: seq.length,
    status: statusMap[g.status] || 'Ativa',
  };
}

async function salvarMeta(conv) {
  const meta = metaParaSalvar(conv);
  if (!meta) return;
  try { await api('/api/metas/salvar', { meta }); } catch { /* o estado da conversa continua valendo */ }
}

async function criarMeta(conv, g) {
  try {
    const r = await api('/api/metas/criar', { id: conv.id, objetivo: g.text });
    const plano = r?.meta?.plano;
    if (plano?.length && !(conv.todos || []).length) {
      conv.todos = plano.map((e) => ({ text: e.titulo, status: e.feita ? 'done' : 'pending' }));
      saveConvs();
    }
  } catch { /* a meta segue sem o espelho */ }
}

async function carregarMeta(conv) {
  const g = conv.goal;
  if (!g) return;
  try {
    const r = await api('/api/metas/carregar?id=' + encodeURIComponent(conv.id));
    const m = r?.meta;
    if (!m) return;
    if (typeof m.rodada === 'number') g.round = Math.max(g.round, m.rodada);
    g.espelho = { tentativas_sem_avanco: m.tentativas_sem_avanco || 0, vezes_mesmo_motivo: m.vezes_mesmo_motivo || 0, ultimo_motivo: m.ultimo_motivo || '' };
    if (m.plano?.length && !(conv.todos || []).length) {
      conv.todos = m.plano.map((e) => ({ text: e.titulo, status: e.feita ? 'done' : 'pending' }));
      saveConvs();
    }
  } catch { /* segue com o estado da conversa */ }
}

/** Começa uma meta: a primeira rodada é a própria mensagem (com o objetivo dito de forma explícita). */
function goalStart(conv, g) {
  api("/api/nivel/sinal", { sinal: "meta" }).catch(() => {});
  conv.goal = observeState({ text: g.text, check: g.check, ...taskBudget(g), startIndex: conv.messages.length, max: g.max, round: 0, status: 'active', at: Date.now(), log: [] });
  criarMeta(conv, g);
  saveConvs();
  const text = L('Objetivo (trabalhe até alcançar): {0}', g.text)
    + (g.check ? '\n' + L('Conferência: o comando `{0}` precisa terminar sem erro.', g.check) : '')
    + '\n\n' + L('Você trabalha sozinho, em rodadas, até chegar lá: ninguém está olhando, então não pergunte; decida e siga. Comece montando um plano de etapas com update_todos que cubra o objetivo INTEIRO (todas as fases, não só a primeira) e mantenha-o atualizado a cada rodada; não marque como feita uma etapa que só começou. Faça o que for preciso, confira o resultado e diga no fim o que falta, se faltar algo. O studio confere e, se não estiver pronto, pede a próxima rodada.');
  const hint = planHint(conv, g.text);
  return { content: text, parts: [{ t: 'text', v: text }], refs: [], goal: true, bg: !g.here, ...(hint ? { specNote: hint } : {}) };
}

/** Nesta tela (fora do executor): confere e, se faltar, manda a próxima rodada. */
async function goalContinue(conv, aborted) {
  const goal = conv.goal, revision = goal?.revision;
  const next = await goalAfterTurn(conv, aborted);
  if (next) setTimeout(() => { if (conv.goal === goal && goal?.revision === revision && goal?.status === 'active' && !running(conv) && !conv.bg) submit(conv, next); }, 400);
}

/** Fim de uma resposta: confere e decide. Devolve a próxima rodada (mensagem) ou null se acabou. */
async function goalAfterTurn(conv, aborted) {
  const g = conv.goal;
  if (!g || g.status !== 'active') return null;
  if (!aborted && enforceTeamBudget(conv)) return null;
  if (aborted) { goalEnd(conv, 'stopped', L('Parada pelo botão Parar. Para seguir: /meta continuar')); return null; }
  const last = conv.messages.at(-1);
  if (last?.role === 'error' && !last.limit && !last.loop) { goalEnd(conv, 'stopped', L('A resposta terminou com erro: {0}', clipText(last.content, 200))); return null; }
  const revision = g.revision;
  const current = () => !EXEC.running.get(conv.id)?.stopped && conv.goal === g && g.status === 'active' && g.revision === revision;
  g.checking = true;
  try {
    let checkOut = null;
    if (g.check) {
      try {
        // coordenação com aprovação no fim: a sua pasta ainda não tem as mudanças, então confere numa cópia com elas
        const cp = conv.coord?.approve && coordPendingPatches(conv).length ? await coordCheckCopy(conv) : null;
        const r = await api('/api/tools/call', { name: 'run_command', ws: cp?.ws || wsOf(conv), arguments: { command: g.check, timeout: 300 } }).finally(() => cp?.close());
        // só passa com código de saída 0 (a primeira linha do run_command diz qual foi)
        const code = /\[(?:exit code|código de saída) (\S+)/i.exec(r.content || '')?.[1];
        checkOut = { ok: !r.isError && code === '0', text: clipText(r.content || '', 3000) };
      } catch (e) { checkOut = { ok: false, text: e.message }; }
    }
    if (!current()) return null;
    const verdict = await goalJudge(conv, g, checkOut);
    if (!current()) return null;
    const sig = goalProgressSig(conv);
    g.log.push({ round: g.round + 1, done: verdict.done, reason: verdict.reason, unclear: !!verdict.unclear, ...(verdict.why ? { why: verdict.why } : {}), sig, check: checkOut ? checkOut.ok : null, t: Date.now() });
    if (verdict.done && (!checkOut || checkOut.ok)) { goalEnd(conv, 'done', verdict.reason); return null; }
    const prev = g.log.at(-2);
    const prev2 = g.log.at(-3);
    // o juiz não conseguiu avaliar duas vezes seguidas (resposta vazia ou fora do formato): para para você conferir,
    // sem chamar isso de "sem avanço"
    if (verdict.unclear && prev?.unclear) { goalEnd(conv, 'review', L('o juiz não conseguiu avaliar duas vezes seguidas ({0}). Confira o resultado.', verdict.why || L('modelo do juiz'))); return null; }
    // sem progresso de verdade: três rodadas com o mesmo motivo E nada mudou (etapas concluídas, arquivos alterados)
    if (prev && prev2 && !verdict.unclear && [prev, prev2].every((x) => !x.done && !x.unclear && x.reason === verdict.reason && x.sig === sig)) { goalEnd(conv, 'stuck', L('Três rodadas seguidas sem avanço: {0}', verdict.reason)); return null; }
    g.round++;
    if (g.max && g.round >= g.max) { goalEnd(conv, 'limit', L('Chegou ao limite de {0} rodadas. Falta: {1}', g.max, verdict.reason)); return null; }
    await goalHandoff(conv);
    if (!current()) return null;
    return goalNext(conv, verdict.reason, verdict.next, checkOut);
  } catch (e) {
    if (!current()) return null;
    goalEnd(conv, 'stopped', L('Não consegui conferir a meta: {0}', e.message));
    return null;
  } finally {
    if (revision === g.revision) delete g.checking;
    saveConvs();
    salvarMeta(conv);
  }
}

/** Assinatura do progresso: etapas concluídas e arquivos alterados até agora. Mudou = houve avanço. */
function goalProgressSig(conv) {
  const done = (conv.todos || []).filter((t) => t.status === 'done').length;
  const wrote = conv.messages.filter((m) => m.role === 'tool' && m.status === 'ok' && FILE_MUT.has(m.name)).length;
  return done + '/' + (conv.todos || []).length + ':' + wrote;
}

/** O juiz: compara o objetivo com o que foi feito. Resposta curta em JSON. */
async function goalJudge(conv, g, checkOut) {
  const recent = conv.messages.slice(-14).map((m) => {
    if (m.role === 'user') return 'USUÁRIO: ' + clipText(userContent(m), 800);
    if (m.role === 'assistant') return 'ASSISTENTE: ' + clipText(splitThink(typeof m.content === 'string' ? m.content : '').text, 1500) + ((m.tool_calls || []).length ? ' [ferramentas: ' + m.tool_calls.map((t) => t.function?.name).join(', ') + ']' : '');
    if (m.role === 'tool') return 'RESULTADO (' + (m.name || 'ferramenta') + '): ' + clipText(m.content, 400);
    if (m.role === 'error') return 'ERRO: ' + clipText(m.content, 300);
    return '';
  }).filter(Boolean).join('\n');
  const sys = L('Você é o juiz de uma meta. Diga se o OBJETIVO já foi alcançado, olhando o que o assistente fez e o resultado da conferência (se houver). Seja exigente: só "done": true se o objetivo inteiro estiver cumprido e verificado, não só planejado ou prometido. Responda só com JSON: {"done": true|false, "reason": "o que falta (ou por que está pronto), em uma frase", "next": "o próximo passo concreto, em uma frase"}');
  const plan = (conv.todos || []).map((t) => `[${t.status === 'done' ? 'x' : t.status === 'doing' ? '~' : ' '}] ${t.text}`).join('\n');
  const user = L('OBJETIVO:\n{0}\n\nRODADA: {1}\n\n{2}O QUE ACONTECEU (fim da conversa):\n{3}', g.text, goalRound(g),
    (checkOut ? L('CONFERÊNCIA (`{0}`): {1}\n{2}\n\n', g.check, checkOut.ok ? L('passou') : L('falhou'), checkOut.text) : '') + (plan ? L('PLANO DO AGENTE:\n{0}\n\n', plan) : ''), recent);
  // quem julga: o "Juiz das metas" (Configurações › API externa), se houver; depois, na /meta, a própria API da
  // conversa e, no /coordenar, a de fundo e a da conversa. Cada tentativa tem prazo próprio e um prazo "duro" por
  // fora: a meta nunca fica parada em "Conferindo".
  const main = mainApiForChat(conv)?.id;
  const apis = [...new Set([...apiForAll('judge'), ...(sameApiMode(conv) ? [main] : [apiFor('background'), main])].filter(Boolean))];
  const fails = []; // "Ember: resposta vazia" — vai para o aviso se o juiz não conseguir
  const ask = async (p, extra) => {
    const ac = new AbortController();
    g.checking = { api: apiLabel(apiById(p) || {}) || p, at: Date.now() };
    saveConvs();
    const work = (async () => {
      if (p) {
        // sem raciocínio e com folga: um modelo que pensa gastava os 400 tokens pensando e não escrevia o JSON
        const m = { content: '', reasoning: '', tool_calls: [] };
        await streamApi([{ role: 'system', content: sys + extra }, { role: 'user', content: user }], [], m, ac.signal, () => {}, { _p: p, temperature: 0, max_tokens: 1500, _timeout: 75000, _bg: true, _think: 'off' });
        const t = splitThink(m.content || '').text;
        return /\{[\s\S]*\}/.test(t) ? t : t + '\n' + (m.reasoning || '');
      }
      return sideAsk(conv, sys + extra, user, { maxTokens: 800, signal: ac.signal });
    })();
    let timer;
    const hard = new Promise((_, no) => { timer = setTimeout(() => { ac.abort(); no(new Error('prazo')); }, 90000); });
    try { return await Promise.race([work, hard]); } finally { clearTimeout(timer); work.catch(() => {}); }
  };
  const parse = (out) => { try { const j = JSON.parse((String(out).match(/\{[\s\S]*\}/) || [''])[0]); return typeof j.done === 'boolean' ? j : null; } catch { return null; } };
  let j = null;
  const tries = apis.length ? apis.flatMap((p) => [[p, ''], [p, 'fmt']]) : [[null, ''], [null, 'fmt']];
  let lastFmt = false;
  for (const [p, kind] of tries) {
    if (j) break;
    // a segunda tentativa na mesma API só vale se a primeira respondeu fora do formato (não se falhou/demorou)
    if (kind === 'fmt' && !lastFmt) continue;
    try {
      const out = await ask(p, kind ? '\n\n' + L('Sua resposta anterior não veio no formato. Responda APENAS com o objeto JSON, sem texto antes ou depois.') : '');
      j = parse(out);
      lastFmt = !j;
      if (!j) fails.push((apiLabel(apiById(p) || {}) || L('modelo local')) + ': ' + (String(out || '').trim() ? L('resposta fora do formato') : L('resposta vazia')));
    } catch (e) {
      lastFmt = false;
      fails.push((apiLabel(apiById(p) || {}) || L('modelo local')) + ': ' + (e?.message === 'prazo' ? L('não respondeu em 90 s') : clipText(String(e?.message || e), 120)));
    }
  }
  if (!j) return { done: false, unclear: true, why: [...new Set(fails)].join('; '), reason: checkOut && !checkOut.ok ? L('a conferência falhou') : L('o juiz não respondeu no formato esperado'), next: '' };
  return { done: j.done === true, reason: String(j.reason || '').slice(0, 300) || L('sem motivo informado'), next: String(j.next || '').slice(0, 300) };
}

/** A próxima rodada (como mensagem do usuário marcada). */
function goalNext(conv, reason, next, checkOut) {
  const g = conv.goal;
  const text = L('(Meta, {0}) Ainda não está pronto: {1}', goalRound(g), reason)
    + (next ? '\n' + L('Próximo passo sugerido: {0}', next) : '')
    + (checkOut && !checkOut.ok ? '\n\n' + L('Saída da conferência `{0}`:\n{1}', g.check, checkOut.text) : '')
    + '\n\n' + L('Continue melhorando até alcançar o objetivo: {0}', g.text);
  saveConvs();
  return { content: text, parts: [{ t: 'text', v: text }], refs: [], goal: true, noBg: true };
}

function goalEnd(conv, status, why) {
  const g = conv.goal;
  if (!g) return;
  g.status = status; g.endedAt = Date.now(); g.why = why;
  try { if (status === 'done') planSave(conv); manualAfterGoal(conv); } catch { /* aprender é extra */ }
  coordEnd(conv);
  const todos = conv.todos || [];
  const made = todos.length ? ' ' + L('Etapas concluídas: {0} de {1}.', todos.filter((t) => t.status === 'done').length, todos.length) : '';
  conv.messages.push({ role: 'notice', icon: status === 'done' ? 'check' : 'alert', goalEnd: status, content: (status === 'done' ? L('Meta alcançada em {0} rodada(s): {1}', g.round + 1, why) : L('Meta parada ({0}): {1}', goalState(g), why)) + made });
  saveConvs();
  salvarMeta(conv);
  if (conv.id === S.curId) scheduleRender();
  if (status === 'done') toast(L('Meta alcançada: {0}', g.text));
}

/** "/meta" no menu da barra: entra como comando (o usuário completa o objetivo). */
function goalItems(f) {
  if (f && !'meta'.startsWith(f) && !'goal'.startsWith(f)) return [];
  return [{ kind: 'prompt', id: 'meta', name: L('Meta: trabalhar até alcançar um objetivo'), desc: L('O agente trabalha sozinho, em rodadas, até chegar lá'), prompt: { id: 'meta', title: 'meta', text: '', goalForm: true } }];
}

/** A janela para começar uma meta (o mesmo que /meta com os argumentos, sem decorar a sintaxe). */
function goalDialog(fresh = false) {
  const conv0 = fresh === true ? null : cur();
  formDialog({
    title: L('Nova meta'), submit: L('Começar'), icon: svg('play'), submitShortcut: true,
    description: L('O agente trabalha sozinho, em rodadas: monta um plano, faz, confere e continua até alcançar o objetivo. Roda em segundo plano (dá para fechar o app) e avisa quando terminar.'),
    hint: conv0 && !running(conv0) && conv0.messages.length ? L('Começa nesta conversa, com o que ela já tem.') : '',
    values: { goal: '', check: '', minutes: 0, tokens: 0, rounds: S.settings.goalMax ?? GOAL_MAX, here: false },
    fields: [
      { key: 'goal', label: L('Objetivo'), type: 'textarea', attrs: { rows: 4, placeholder: L('Ex.: Deixar o site responsivo no celular e sem erros no console') }, hint: L('Quanto mais concreto, melhor: diga como saber que está pronto.') },
      { key: 'check', label: L('Comando de conferência'), attrs: { placeholder: L('Ex.: npm test   (opcional)'), autocomplete: 'off', spellcheck: false }, hint: L('Opcional. Roda no fim de cada rodada na pasta da conversa; a meta só termina quando ele passar (código 0). Ex.: npm test, cargo build, pytest.') },
      { key: 'rounds', label: L('Máximo de rodadas'), type: 'number', attrs: { min: 0, max: 1000 }, hint: L('0 = sem limite') },
      ...budgetFields(false),
      { key: 'here', label: L('Rodar nesta tela (em vez de segundo plano)'), type: 'checkbox' },
    ],
    async save(values, close) {
      const text = values.goal.trim();
      if (!text) throw new Error(L('Escreva o objetivo.'));
      const conv = fresh === true ? newConv() : cur() || newConv();
      if (running(conv) || conv.bg) throw new Error(L('Espere esta resposta terminar para começar uma meta.'));
      close();
      if (fresh === true) selectConv(conv.id);
      const item = goalStart(conv, { ...taskBudget(values), text, check: values.check.trim(), here: values.here, max: goalClamp(values.rounds === '' ? GOAL_MAX : Number(values.rounds)) });
      await submit(conv, item);
      return true;
    },
  });
}

/** A faixa da meta, acima da caixa de mensagem. */
function goalBarModel(c) {
  // orquestração ativa (líder Coordenador ou Modelo forte): a mesma faixa da Meta
  if (c?.orch?.status === 'active' && typeof metaOf === 'function') {
    return {
      id: 'goalbar', cls: 'goalbar', icon: 'target' in ICONS ? 'target' : 'flag' in ICONS ? 'flag' : 'sparkles', title: c.orch.text,
      text: L('Meta · {0}', metaLeaderLabel(metaOf(c).leader)) + ' · ' + c.orch.text,
      actions: [{ label: L('Ver na aba'), run: () => openAgentsTab('meta') }, { label: L('Pausar'), run: () => orchCommand(c, { text: 'parar' }) }],
    };
  }
  const g = c?.goal;
  if (!g || g.status !== 'active') return null;
  return {
    id: 'goalbar', cls: 'goalbar', icon: 'target' in ICONS ? 'target' : 'flag' in ICONS ? 'flag' : 'sparkles', title: g.text,
    text: (g.checking ? (g.checking.api ? L('Conferindo a meta com {0}...', g.checking.api) : L('Conferindo a meta...')) : L('Meta · {0}', goalState(g, c))) + ' · ' + g.text,
    actions: [{ label: L('Ver na aba'), run: () => openAgentsTab('meta') }, { label: L('Parar a meta'), run: () => goalStopBtn(c) }],
  };
}

/** Parar: rodando em segundo plano, quem para é o executor (ele grava o fim); aqui, para na hora. */
function pauseGoal(c) {
  const g = c.goal;
  if (g?.status !== 'active') return;
  if (c.bg && !EXECUTOR) {
    return api('/api/jobs/answer', { coordAct: { conv: c.id, action: 'pauseGoal' } })
      .then(() => toast(L('Pausa solicitada.'))).catch(e => toast(e.message, 'err'));
  }
  g.status = 'paused';
  g.endedAt = Date.now();
  g.why = L('Pausada por você.');
  const run = EXEC.running.get(c.id);
  if (run) run.stopped = true;
  if (running(c)) stop(c);
  saveConvs(); salvarMeta(c); scheduleRender(); coordPageSoon();
}

function adjustGoal(c) {
  const g = c.goal;
  formDialog({
    title: L('Ajustar meta'), submit: L('Salvar'),
    values: { ...taskBudget(g), goal: g.text, check: g.check || '', rounds: g.max || 0 },
    fields: [
      { key: 'goal', label: L('Objetivo'), type: 'textarea', attrs: { required: true, rows: 4 } },
      { key: 'check', label: L('Comando de conferência'), type: 'text' },
      { key: 'rounds', label: L('Máximo de rodadas'), type: 'number', attrs: { min: 0, max: 1000 }, hint: L('0 = sem limite') },
      ...budgetFields(false),
    ],
    save(values, close) {
      const max = goalClamp(values.rounds);
      if (!values.goal.trim()) throw new Error(L('Escreva o objetivo.'));
      if (max && max <= g.round) throw new Error(L('Reserve pelo menos mais uma rodada ou use 0.'));
      if (c.goal !== g || teamBusy(c) || g.status === 'active') return false;
      Object.assign(g, { ...taskBudget(values), text: values.goal.trim(), check: values.check.trim(), max });
      saveConvs(); salvarMeta(c); close(); renderCoordPage(); return true;
    },
  });
}

function goalStopBtn(c, btn) {
  if (c.bg) { toast(L('Parando a meta...')); return bgStop(c, btn); }
  goalEnd(c, 'stopped', L('Parada por você.'));
  if (running(c)) stop(c);
}
