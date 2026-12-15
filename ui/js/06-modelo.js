/* llama studio - raciocínio, cache dos slots e medidor de contexto */
'use strict';

/* ============================================================ raciocínio por conversa e slot */
/** Nome curto do esforço, para o chip ao lado do modelo. */
const THINK_SHORT = () => ({ off: L('Rápido'), eco: L('Econômico'), sand: L('Equilibrado'), auto: L('Padrão'), on: L('Profundo') });

/* aprovação da tarefa (chip na caixa): writes = só o que muda algo; all = tudo; never = nunca perguntar */
const APPROVE_OPTS = () => [
  ['writes', L('Pedir aprovação'), L('Pergunta antes de criar, editar ou apagar arquivos, rodar comandos e mexer em conectores.')],
  ['all', L('Aprovar tudo'), L('Pergunta antes de qualquer ferramenta, até ler um arquivo.')],
  ['never', L('Sem aprovação'), L('Faz tudo sem perguntar. Use em pastas de teste ou quando você confia na tarefa.')],
];
function approvalOf(c) {
  if (c?.autoApprove) return 'never';
  return c?.approval || S.settings.approval || 'writes';
}
function approveMenu() {
  const c = cur(); const curv = approvalOf(c);
  return { label: L('Aprovação'), blocks: [
    { type: 'head', text: L('Aprovação nesta tarefa') },
    ...APPROVE_OPTS().map(([v, l, d]) => ({ type: 'item', key: v, selected: v === curv, label: l, sub: d,
      icon: v === 'never' ? ('zap' in ICONS ? 'zap' : 'circle') : v === 'all' ? 'unlock' : 'shield',
      run: () => { if (!c) return; c.approval = v; if (v !== 'never') c.autoApprove = false; saveConvs(); updatePickers(); } })),
    { type: 'foot', text: L('O padrão das tarefas novas fica em Configurações › Segurança.') },
  ] };
}

let THINK_OPTS;
localizeData(() => {
  THINK_OPTS = [
    ['eco', L('Econômico'), L('Pensa no começo de cada pedido, quando algo falha e na conferência final; nos outros passos age direto. Gasta bem menos tokens.')],
    ['sand', L('Sanduíche'), L('Pensa forte no planejamento e na conferência final e pouco no meio (APIs: esforço baixo nos passos de execução). Melhor equilíbrio para tarefas longas.')],
    ['auto', L('Padrão do modelo'), L('O modelo decide (como vem no template dele).')],
    ['on', L('Pensar'), L('Raciocina antes de responder. Melhor para tarefas difíceis.')],
    ['off', L('Responder direto'), L('Sem raciocínio: bem mais rápido para pedidos simples.')],
  ];
});
/* ------------------------------------------------------------ modo plano */
// O modelo só investiga e escreve um plano; nada é alterado até o usuário aprovar.
// O aviso vai na mensagem do usuário (e não no prompt de sistema) para não invalidar o cache.
let PLAN_NOTE;
localizeData(() => {
  PLAN_NOTE = L('\n\n[Modo plano] Não altere nada ainda: não escreva nem edite arquivos, não rode comandos e não use ferramentas que mudem algo. ')
    + L('Investigue só com leitura (e subagentes exploradores, se ajudar) e responda com um plano numerado: o que vai mudar, em quais arquivos, em que ordem, os riscos e como verificar. ')
    + L('Termine perguntando se pode executar.');
});
function planOf(c) { return c ? !!c.plan : !!S.draftPlan; }
function togglePlan() {
  const c = cur();
  if (c) { c.plan = !c.plan; saveConvs(); } else S.draftPlan = !S.draftPlan;
  updatePickers();
  toast(planOf(c) ? L('Modo plano: o modelo investiga e propõe um plano, sem alterar nada') : L('Modo plano desligado'));
}
/** A resposta em `b` veio de um pedido em modo plano e o plano ainda não foi executado. */
function planPending(conv, b) {
  if (!conv.plan) return false;
  for (let i = b.start - 1; i >= 0; i--) { const m = conv.messages[i]; if (m.role === 'user' && !m.hidden) return !!m.plan; }
  return false;
}
async function runPlan(conv) {
  conv.plan = false; saveConvs(); updatePickers();
  const text = L('Plano aprovado. Pode executar.');
  await submit(conv, { content: text, parts: [{ t: 'text', v: text }], refs: [] });
}

function thinkDefault() { return S.settings.thinkDefault || 'eco'; }
// o modo de pensar é o que você escolheu (na conversa ou o padrão); nada automático troca. O autoThink das
// conversas antigas (gravado pelos recursos automáticos) é ignorado.
function thinkOf(c) { return (c ? c.think : S.draftThink) || thinkByModel(c).think || thinkDefault(); }
/* Raciocínio por conversa e por modelo: cada conversa guarda o modo (think) e o tamanho (thinkLen) que você
   escolheu, e o de cada modelo que passou por ela (thinkBy). Trocar de modelo guarda o do anterior e traz o do
   novo; conversa nova (ou antiga, sem escolha) começa com o último que você usou naquele modelo. */
function thinkModelKey(c) { return (typeof convModel === 'function' && convModel(c)?.id) || ''; }
function thinkByModel(c) { return S.settings.thinkByModel?.[thinkModelKey(c)] || {}; }
function thinkRemember(c, patch) {
  const k = thinkModelKey(c);
  if (!k) return;
  S.settings.thinkByModel = { ...(S.settings.thinkByModel || {}), [k]: { ...(S.settings.thinkByModel?.[k] || {}), ...patch } };
  store.set('settings', S.settings);
}
/** Troca de modelo (na conversa ou no rascunho): guarda o raciocínio do modelo anterior e traz o do novo. */
function thinkSwap(c, from, to) {
  if (!from || !to || from === to) return;
  const own = c ? c.thinkBy?.[to] : null;
  const next = own || S.settings.thinkByModel?.[to];
  if (c) {
    c.thinkBy = { ...(c.thinkBy || {}), [from]: { think: c.think, len: c.thinkLen } };
    if (next?.think) c.think = next.think;
    if (next?.len) c.thinkLen = next.len;
  } else {
    if (next?.think) S.draftThink = next.think;
    if (next?.len) S.draftThinkLen = next.len;
  }
}
/** Econômico: raciocínio no primeiro passo do pedido, depois de erro ou de mensagem nova; nos outros, direto.
   Só muda o fim do prompt (a abertura da resposta), então não estraga o cache. */
function thinkNow(conv) {
  const t = thinkOf(conv);
  if (t !== 'eco' && t !== 'sand') return t;
  // planejamento, depois de erro/aviso e na conferência final: pensa forte; no meio, direto (eco) ou pouco (sanduíche)
  if (!conv._step || conv._thinkNext) return 'on';
  return t === 'sand' ? 'eco' : 'off';
}
/* Tamanho do raciocínio: quantos tokens o modelo local pode pensar antes de ser obrigado a responder
   (o llama-server fecha o bloco de pensamento e insere a mensagem abaixo). Nas APIs vira o esforço. */
/* Nível de raciocínio: uma escala só para todos os modelos. No modelo local vira um teto de tokens; nas APIs vira
   o reasoning_effort, e o servidor traduz para o que cada modelo aceita (uns vão de "minimal" a "high", outros têm
   "xhigh" e "max", outros escrevem "minimum"/"maximum"): manda o aceito mais próximo e aprende a lista de cada
   modelo na primeira recusa. As chaves antigas (short…max) continuam valendo nas conversas salvas. */
const THINK_LEN = { min: 512, short: 1024, med: 3072, long: 8192, xhigh: 16384, max: 0 };
let THINK_LEN_OPTIONS;
localizeData(() => {
  THINK_LEN_OPTIONS = [['min', L('Mínimo')], ['short', L('Baixo')], ['med', L('Médio')], ['long', L('Alto')], ['xhigh', L('Muito alto')], ['max', L('Máximo')]];
});
const THINK_EFFORT = { min: 'minimal', short: 'low', med: 'medium', long: 'high', xhigh: 'xhigh', max: 'max' };
/** Posição na escala (0 nenhum … 6 máximo), com os nomes que cada provedor usa. Igual ao servidor (remote.rs). */
function effortPos(v) {
  const k = String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const at = { none: 0, off: 0, disabled: 0, minimal: 1, minimum: 1, min: 1, lowest: 1, low: 2, medium: 3, med: 3, mid: 3, moderate: 3, default: 3, normal: 3, high: 4, xhigh: 5, extrahigh: 5, veryhigh: 5, higher: 5, ultra: 5, max: 6, maximum: 6, highest: 6 }[k];
  return at ?? null;
}
/** O valor aceito mais próximo (empate: o menor), escrito como o modelo escreve. */
function effortClosest(want, accepted) {
  const at = effortPos(want);
  if (at == null) return null;
  let best = null;
  for (const v of accepted || []) {
    const p = effortPos(v);
    if (p == null) continue;
    const d = Math.abs(p - at);
    if (!best || d < best.d || (d === best.d && p < best.p)) best = { v, d, p };
  }
  return best?.v ?? null;
}
/** Linha embaixo do slider: o que este nível vira no modelo da conversa. */
function effortNote(c) {
  if (c === undefined) c = typeof cur === 'function' ? cur() : null;
  const len = thinkLen(c);
  const api = typeof mainApiForChat === 'function' ? mainApiForChat(c) : null;
  if (!api) {
    const n = THINK_LEN[len];
    return n ? L('No modelo local: até {0} tokens pensando.', n.toLocaleString()) : L('No modelo local: sem limite.');
  }
  const want = THINK_EFFORT[len];
  const acc = api.efforts || [];
  if (!acc.length) return L('Vai como "{0}". Se o modelo não aceitar, o studio usa o mais próximo e aprende.', want);
  const sent = effortClosest(want, acc) || want;
  return sent === want ? L('Vai como "{0}". Este modelo aceita: {1}.', sent, acc.join(', '))
    : L('Este modelo não tem "{0}": vai como "{1}". Aceita: {2}.', want, sent, acc.join(', '));
}
/** Depois de um pedido com esforço, busca o que o servidor aprendeu sobre o modelo (uma vez por minuto, por API). */
const EFFORT_ASKED = new Map();
async function effortLearn(apiId) {
  const a = S.info?.apis?.find((x) => x.id === apiId);
  if (!a || a.efforts?.length || Date.now() - (EFFORT_ASKED.get(apiId) || 0) < 60000) return;
  EFFORT_ASKED.set(apiId, Date.now());
  try {
    const r = await api('/api/remote/efforts?p=' + encodeURIComponent(apiId));
    if (r?.efforts?.length) { a.efforts = r.efforts; syncThinkLengthControls(); }
  } catch { /* servidor antigo */ }
}
const THINK_STOP_MSG = '\n\nOkay, I have thought about this enough. Now I will write the complete answer for the user.\n';
/** Tamanho do raciocínio da conversa (sem argumento: a aberta, ou o rascunho): o dela, senão o último usado no
 *  modelo dela, senão o padrão. */
function lightThinkBudget(n) { return Math.min(THINK_LEN.short, Math.floor((n || THINK_LEN.med) / 3)); }

function thinkLen(c) {
  if (c === undefined) c = typeof cur === 'function' ? cur() : null;
  for (const v of [c ? c.thinkLen : S.draftThinkLen, thinkByModel(c).len, S.settings.thinkLen]) if (Object.hasOwn(THINK_LEN, v || '')) return v;
  return 'med';
}

function syncThinkLengthControls() {
  const value = thinkLen();
  if (chatHome && chatHome.thinkIndex !== THINK_LEN_OPTIONS.findIndex(([key]) => key === value)) chatHome.thinkIndex = THINK_LEN_OPTIONS.findIndex(([key]) => key === value);
  if (chatHome) { const note = effortNote(); if (chatHome.effortNote !== note) chatHome.effortNote = note; }
}

/** Muda o tamanho na conversa aberta (ou no rascunho) e lembra para o modelo dela. */
function setThinkLen(value) {
  const c = cur();
  if (!Object.hasOwn(THINK_LEN, value) || thinkLen(c) === value) return false;
  if (c) { c.thinkLen = value; saveConvs(); } else S.draftThinkLen = value;
  S.settings.thinkLen = value;
  store.set('settings', S.settings);
  thinkRemember(c, { len: value });
  syncThinkLengthControls();
  return true;
}

/** Os controles Vue da tela inicial e do menu leem a mesma configuração. */
function thinkLengthBlock(place) {
  return liveLabels(() => ({ type: 'slider', id: 'think-length-' + place, label: L('Tamanho do raciocínio'), title: L('Vale para esta conversa, com este modelo.'),
    options: THINK_LEN_OPTIONS.map(([, label]) => label),
    get value() { return chatHome?.thinkIndex ?? THINK_LEN_OPTIONS.findIndex(([key]) => key === thinkLen()); },
    get note() { return chatHome?.effortNote ?? effortNote(); },
    run: (i) => setThinkLen(THINK_LEN_OPTIONS[i][0]),
  }));
}

function requestExtras(conv, recoverLight = false) {
  // sessão estável por conversa (APIs como o OpenCode Go exigem; o servidor só repassa para elas)
  const x = { _session: conv.id };
  const mode = thinkNow(conv);
  const t = recoverLight === 'off' ? 'off' : recoverLight && mode !== 'off' ? 'eco' : mode;
  x._think = t;
  const localLight = t === 'eco' && !mainApiForChat(conv);
  if (t !== 'auto') x.chat_template_kwargs = { enable_thinking: t === 'on' || localLight };
  if (t === 'off') { x.reasoning_budget = 0; x.reasoning_budget_tokens = 0; }
  else if (localLight || t === 'on' || t === 'auto') {
    const len = thinkLen(conv), n = THINK_LEN[len];
    if (localLight) {
      // Sanduíche mantém um teto curto na execução, mesmo com o slider em Sem limite.
      x.reasoning_budget_tokens = lightThinkBudget(n);
      x.reasoning_budget_message = '\n\nI have thought enough for this step. I will use a tool if needed, or answer the user.\n';
    } else if (n) {
      x.reasoning_budget_tokens = n;
      x.reasoning_budget_message = THINK_STOP_MSG;
    }
    if (t === 'on') x._effort = THINK_EFFORT[len];
  }
  if (conv._slot != null) x.id_slot = conv._slot;
  return x;
}
function thinkMenu() {
  const cur0 = thinkOf(cur());
  return { label: L('Raciocínio'), blocks: [
    { type: 'head', text: L('Raciocínio nesta conversa') },
    ...THINK_OPTS.map(([v, l, d]) => ({ type: 'item', key: v, selected: v === cur0, label: l, sub: d,
      icon: v === 'off' ? ('zap' in ICONS ? 'zap' : 'send') : 'brain',
      run: () => { const c = cur(); if (c) { c.think = v; saveConvs(); } else S.draftThink = v; thinkRemember(c, { think: v }); updatePickers(); } })),
  ] };
}

/* ============================================================ cache de cada conversa (slots do llama-server) */
// Cada conversa ganha um slot do servidor. Quando outra conversa precisa do slot, o cache da
// anterior vai para o disco (--slot-save-path) e volta quando ela for usada de novo:
// conversas longas retomam sem reprocessar o histórico inteiro.
S.slots = { ok: true, owner: [], used: [], key: '', started: 0 };
function kvKey() {
  let h = 5381; const str = `${S.model}|${S.nCtx}`;
  for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
function kvFile(c) { return L('{0}-{1}.bin', c.id, kvKey()); }

/** Slot reservado para o auditor e outros pedidos laterais (-1 se não houver). */
function auditSlot() { return S.settings.auditor && S.nSlots >= 2 ? S.nSlots - 1 : -1; }

async function assignSlot(conv) {
  conv._slot = null;
  const sl = S.slots;
  // cada conversa fica presa a um slot mesmo sem guardar cache no disco: sem isso o servidor escolhe o slot
  // e o auditor (ou outra conversa) pode cair em cima do cache dela
  if (!S.nSlots) return;
  const disk = S.settings.kvSave !== false && sl.ok;
  const key = kvKey();
  const started = S.llama?.startedAt || 0;
  if (sl.key !== key || sl.started !== started) { sl.key = key; sl.started = started; sl.owner = []; sl.used = []; }
  const busy = new Set([...S.runs.keys()].filter((id) => id !== conv.id).map((id) => S.convs.find((c) => c.id === id)?._slot).filter((x) => x != null));
  const mine = sl.owner.indexOf(conv.id);
  if (mine >= 0 && !busy.has(mine)) { conv._slot = mine; sl.used[mine] = Date.now(); return; }
  // com o auditor ligado, o último slot é dele: as conversas só usam se todos os outros estiverem ocupados
  const res = auditSlot();
  const pick = (skipRes) => {
    let b = -1;
    for (let k = 0; k < S.nSlots; k++) {
      if (busy.has(k) || (skipRes && k === res)) continue;
      if (!sl.owner[k]) return k;
      if (b < 0 || (sl.used[k] || 0) < (sl.used[b] || 0)) b = k;
    }
    return b;
  };
  let best = pick(true);
  if (best < 0 && res >= 0) best = pick(false);
  if (best < 0) return;
  const prev = sl.owner[best] && sl.owner[best] !== conv.id ? S.convs.find((c) => c.id === sl.owner[best]) : null;
  try {
    if (disk && prev && (prev.ctx?.tokens || 0) >= 3000) {
      conv._waitingModel = true; conv._waitText = L('Guardando o cache da outra conversa...'); scheduleRender();
      await api(`/slots/${best}?action=save`, { filename: kvFile(prev) });
      (prev.kv ||= {})[key] = Date.now();
      api('/api/kvcache/prune', { keep: 6 }).catch(() => {});
    }
    if (disk && conv.kv?.[key]) {
      conv._waitingModel = true; conv._waitText = L('Recuperando o cache desta conversa...'); scheduleRender();
      try { await api(`/slots/${best}?action=restore`, { filename: kvFile(conv) }); }
      catch { delete conv.kv[key]; }
    }
  } catch (e) {
    if (/save.?path|not supported|501|404/i.test(e.message)) sl.ok = false;
  } finally { conv._waitingModel = false; conv._waitText = ''; }
  sl.owner[best] = conv.id; sl.used[best] = Date.now(); conv._slot = best;
  saveConvs();
}

/* ============================================================ medidor de contexto */
/** Tokens por caractere. 1/3.2 é o palpite para texto comum; código e JSON de ferramenta tokenizam
   mais denso, e o erro sempre cai para o mesmo lado (compactar cedo, perdendo conversa). Cada
   conversa aprende a razão real do seu modelo na primeira resposta medida (ver 04-envio.js). */
const TOK_R = 1 / 3.2;
const tokR = (conv) => (conv?.tokR >= 0.1 && conv.tokR <= 1 ? conv.tokR : TOK_R);

/** De onde vêm os tokens fixos de cada pedido (instruções, ferramentas por origem). */
function ctxBreakdown(system, ctxText, catalog, tools, meta, conv) {
  const tk = (x) => Math.ceil((typeof x === 'string' ? x.length : JSON.stringify(x).length) * tokR(conv));
  const parts = {};
  const add = (k, n) => { parts[k] = (parts[k] || 0) + n; };
  // o texto vem do programa, no idioma escolhido
  const skillsAt = Math.max(ctxText.indexOf('O usuário ativou as skills'), ctxText.indexOf('The user turned on the skills'));
  add(L('Instruções'), tk(system) - (catalog ? tk(catalog) : 0) - (skillsAt >= 0 ? tk(ctxText.slice(skillsAt)) : 0));
  if (skillsAt >= 0) add(L('Habilidades'), tk(ctxText.slice(skillsAt)));
  if (catalog) add(L('Catálogo de conectores'), tk(catalog));
  for (const t of tools) {
    const m = meta[t.function.name] || {};
    add(m.source === 'mcp' ? L('Conector ') + m.server : L('Ferramentas internas'), tk(t));
  }
  return Object.entries(parts).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
}

/** Tokens ocupados: a última medida do servidor + estimativa do que entrou depois. */
function ctxUsage(conv) {
  const nCtx = ctxLimit(conv);
  if (!conv) return { used: 0, nCtx, exact: false };
  const settled = !running(conv);
  const m = conv.ctx;
  const est = (from) => Math.ceil(JSON.stringify(conv.messages.slice(from).map((x) => [x.content, x.tool_calls])).length * tokR(conv));
  if (m && m.cut === (conv.compactCut || 0) && m.n <= conv.messages.length) {
    const extra = m.n < conv.messages.length ? est(m.n) : 0;
    return { used: m.tokens + extra, nCtx, exact: !extra && settled };
  }
  if (!conv.messages.length) return { used: 0, nCtx, exact: false };
  return { used: estimateTokens(conv, '', []) + (conv.ctxSys || 0), nCtx, exact: false };
}

function fmtK(n) { return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace('.', ',') + 'k' : String(n); }

function contextMeter() {
  const c = cur();
  const { used, nCtx, exact } = ctxUsage(c);
  const at = compactThreshold();
  const pct = nCtx ? Math.min(100, used / nCtx * 100) : 0;
  const lvl = pct >= at ? 'hi' : pct >= at * 0.75 ? 'mid' : 'lo';
  return nCtx ? {
    // perto do limite (70% ou o ponto de compactar, o que vier antes): o número aparece ao lado do ícone
    near: pct >= Math.min(USAGE_NEAR, at),
    level: lvl, label: L('Contexto'), percent: pct,
    text: used ? (exact ? '' : '~') + Math.round(pct) + '%' : '0%',
    title: L('Contexto: {0} de {1} tokens ({2}%){3}. Clique para detalhes.', used.toLocaleString(LOCALE), nCtx.toLocaleString(LOCALE), pct.toFixed(0), exact ? '' : L(', estimado')),
  } : null;
}

function ctxMenu() {
  const c = cur();
  const { used, nCtx, exact } = ctxUsage(c);
  const at = compactThreshold();
  const pct = nCtx ? used / nCtx * 100 : 0;
  const sys = c?.ctxSys || 0;
  const n = (x) => x.toLocaleString(LOCALE);
  return { label: L('Contexto da conversa'), blocks: [
    { type: 'title', text: L('Contexto da conversa') },
    { type: 'context', pct, at, atLabel: L('Compactação automática'), level: pct >= at ? 'hi' : pct >= at * 0.75 ? 'mid' : 'lo',
      rows: [
        [L('Em uso'), L('{0}{1} tokens ({2}%)', exact ? '' : '~', n(used), pct.toFixed(0))],
        [L('Limite do modelo'), n(nCtx)],
        ...(sys ? [[L('Instruções e ferramentas'), '~' + n(sys)]] : []),
      ],
      parts: (c?.ctxParts || []).slice(0, 7).map(([k, v]) => [k, '~' + n(v)]),
      after: [
        [L('Compacta sozinho em'), S.settings.autoCompact ? `${at}% (${n(Math.round(nCtx * at / 100))})` : 'desligado'],
        ...(c?.compactions ? [[L('Compactações feitas'), String(c.compactions)]] : []),
        ...(c?.cacheLast ? [[L('Último pedido: do cache'), n(c.cacheLast.cache)], [L('Último pedido: lido de novo'), n(c.cacheLast.read)]] : []),
      ],
      why: c?.cacheLast?.why ? L('Releu {0} tokens{1} porque {2}.', n(c.cacheLast.read), c.cacheLast.ms ? L(' em {0}s', Math.round(c.cacheLast.ms / 1000)) : '', c.cacheLast.why) : '',
      note: exact ? L('Medido pelo llama-server na última resposta.') : L('Estimativa: a medida exata chega com a próxima resposta.'),
      compact: { label: L('Compactar agora'), disabled: !c || !c.messages.length, run: () => compactNow(c) } },
  ] };
}


let noProgress = false;
/* ---- API externa (auditor, exploradores, tarefas de fundo) ---- */
/** IDs das APIs externas desta função, na ordem em que ficaram salvas.
   Configurações › API externa: cada função escolhe um provedor (true, do formato antigo, = o primeiro);
   o explorer aceita vários — as subtarefas do multi_explore se distribuem entre eles. */
function apiForAll(role) {
  const apis = (S.info?.apis || []).filter((a) => a.ready);
  const v = S.settings.apiRoles?.[role];
  const ids = Array.isArray(v) ? v : [v === true ? apis[0]?.id : v];
  const out = [...new Set(ids.map((id) => apis.find((a) => a.id === id)?.id).filter(Boolean))];
  // na nuvem não há modelo local: sem escolha, a função usa a primeira API pronta
  if (!out.length && S.info?.cloud && apis.length && role !== 'vision' && role !== 'complete' && role !== 'judge' && role !== 'reviewer' && role !== 'orchestrator') out.push(apis[0].id);
  return out;
}
/** Quantos exploradores a API aguenta ao mesmo tempo (Configurações › API externa; padrão 2). */
function explorerConc(id) { return Math.max(1, Math.min(8, Number(S.settings.explorerConc?.[id]) || 2)); }
/** APIs que falharam há pouco ficam de fora por um minuto (limite do plano, servidor fora). */
const API_COOL = new Map();
function apiCool(id) { API_COOL.set(id, Date.now() + 60000); }
function apiCooled(id) { return (API_COOL.get(id) || 0) > Date.now(); }
/** Quantos segundos um pedido novo nesta API teria de esperar agora: a fila do limite por minuto, um 429
 *  recente do provedor ou o cabeçalho dizendo que os pedidos acabaram. Lido do servidor (no máximo 1 vez por
 *  segundo por API). 0 = livre. */
const API_BUSY = new Map();
async function apiBusySecs(id) {
  if (!id) return 0;
  const hit = API_BUSY.get(id);
  if (hit && Date.now() - hit.at < 1000) return hit.secs;
  let secs = 0;
  try {
    const d = await api('/api/limit-status?id=' + encodeURIComponent(id));
    const hdr = d?.seen?.api;
    secs = Math.max(
      Number(d?.wait_secs) || 0,
      Number(d?.refused?.wait) || 0,
      Number(d?.seen?.r429?.wait) || 0,
      hdr && hdr.req_rem === 0 ? Number(hdr.req_reset) || 0 : 0,
    );
  } catch { /* sem leitura: trata como livre */ }
  API_BUSY.set(id, { at: Date.now(), secs });
  return secs;
}
/** Uma API da equipe livre agora (sem fila), fora as já tentadas; null se todas estão esperando. */
async function explorerFree(tried, conv) {
  if (sameApiMode(conv)) return null;
  for (const id of apiForAll('explorer')) {
    if (tried.has(id) || apiCooled(id)) continue;
    if ((await apiBusySecs(id)) === 0) return id;
  }
  return null;
}
/** A partir de quantos segundos de espera vale trocar de API (perde o cache do provedor, então não por pouco). */
const API_BUSY_MOVE = 10;

/** Próxima API da equipe dos exploradores para assumir uma tarefa: na ordem de preferência, fora as já
    tentadas e as que falharam há pouco. null = só resta o modelo local. */
function explorerNext(tried, conv) {
  if (sameApiMode(conv)) { const m = mainApiForChat(conv)?.id; return m && !tried.has(m) && !apiCooled(m) ? m : null; }
  return apiForAll('explorer').find((id) => !tried.has(id) && !apiCooled(id)) || null;
}
/** /meta (sem /coordenar): todos os subagentes ficam na MESMA API da conversa (ou no modelo local, se ela roda
    nele). Só o /coordenar espalha o trabalho por várias APIs ao mesmo tempo. */
function sameApiMode(conv) {
  return !!(conv && conv.goal?.status === 'active' && !conv.coord);
}
/** As APIs que trabalham para os subagentes desta conversa, na ordem (vazio = modelo local). */
function teamFor(conv) {
  if (sameApiMode(conv)) { const m = mainApiForChat(conv)?.id; return m && !apiCooled(m) ? [m] : []; }
  return apiForAll('explorer').filter((id) => !apiCooled(id));
}
/** Por qual API externa esta função vai (id do provedor), ou null para o modelo local. */
function apiFor(role) {
  return apiForAll(role)[0] || null;
}
/** Abre a conexão com a API antes de precisar dela (no máximo uma vez a cada 6 s por API). */
const API_WARM = new Map();
function apiWarm(pid) {
  if (!pid || Date.now() - (API_WARM.get(pid) || 0) < 6000) return;
  API_WARM.set(pid, Date.now());
  api('/api/remote/warm?p=' + encodeURIComponent(pid), {}).catch(() => {});
}
function apiById(id) { return (S.info?.apis || []).find((a) => a.id === id); }
/** API externa que responde a conversa: o modelo dela (ou o ativo) é um perfil "remote:<id>" da lista de modelos. */
function mainApiForChat(conv = cur()) {
  const m = convModel(conv)?.model || '';
  if (!m.startsWith('remote:')) return null;
  const a = apiById(m.slice(7));
  return a && a.ready ? a : null;
}
/** O provedor é o NVIDIA NIM (40 pedidos por minuto)? */
function isNimApi(a) { return !!a && (a.nim === true || String(a.id || '').trim().toLowerCase() === 'nvidia' || String(a.base || '').toLowerCase().includes('integrate.api.nvidia.com')); }
/** Janela de contexto que vale para a conversa: a do modelo remoto dela, ou a do llama-server. */
function ctxLimit(conv = cur()) { return mainApiForChat(conv)?.context || S.nCtx || 0; }
/** Contagem do dia: pedidos, tokens e falhas (só neste navegador). */
function apiUse(add, pid) {
  const today = new Date().toISOString().slice(0, 10);
  let all = store.get('apiUse2', null);
  if (!all || all.day !== today) all = { day: today, by: {} };
  const u = all.by[pid || '_'] ||= { calls: 0, tokens: 0, fails: 0 };
  if (add) { u.calls += add.calls || 0; u.tokens += add.tokens || 0; u.fails += add.fails || 0; store.set('apiUse2', all); }
  return u;
}
/** Pede pela API externa; se ela falhar (sem internet, limite do plano grátis...), o chamador volta ao modelo local.
 *  _timeout: prazo para o primeiro sinal (inclui a fila do limite por minuto). _idle: com a resposta já chegando,
 *  só corta se ela parar de chegar por esse tempo (uma resposta longa não é cortada no meio). Sem _idle, o
 *  _timeout vale para o pedido inteiro, como antes. */
async function streamApi(messages, tools, msg, signal, onDelta, extra = {}) {
  // prazo: uma API lenta não pode segurar o agente; estourou, o chamador volta para o modelo local
  const { _timeout = 60000, _idle = 0, ...ex } = extra;
  // a vaga de conexão vem antes do prazo: esperar a vez no navegador não é culpa da API (pelo canal, não há fila)
  const release = (await canalOpen()) ? () => {} : await streamSlot(true, signal);
  const ac = new AbortController();
  const onAbort = () => ac.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  let late = false, quiet = false;
  let timer = setTimeout(() => { late = true; ac.abort(); }, _timeout);
  // limite total, para nada ficar pendurado para sempre mesmo chegando aos pinguinhos
  const hardCap = _idle ? setTimeout(() => { late = true; ac.abort(); }, Math.max(_timeout, 600000)) : 0;
  const tick = _idle ? () => { clearTimeout(timer); timer = setTimeout(() => { quiet = true; ac.abort(); }, _idle); onDelta?.(); } : onDelta;
  try {
    await streamRaw(messages, tools, msg, ac.signal, tick, { ...ex, _remote: true, _bg: true, _slotted: true });
    apiUse({ calls: 1, tokens: msg.usage?.total_tokens || 0 }, extra._p);
    msg.via = msg._fallbackModel || apiById(extra._p)?.model || '';
  } catch (e) {
    if (signal?.aborted) throw e;
    if (!e.local) apiUse({ fails: 1 }, extra._p); // servidor local fora não é falha da API
    if (quiet) throw new Error(L('a API {0} parou de responder no meio da resposta ({1} s sem nada chegar)', apiLabel(apiById(extra._p) || {}), Math.round(_idle / 1000)));
    if (late) throw new Error(L('a API {0} não respondeu em {1} s', apiLabel(apiById(extra._p) || {}), Math.round(_timeout / 1000)));
    throw e;
  } finally {
    clearTimeout(timer); clearTimeout(hardCap);
    signal?.removeEventListener('abort', onAbort);
    release();
  }
}

/* Vagas de conexão: o navegador (WebView2/Chrome) abre no máximo 6 conexões ao mesmo tempo com o studio. Cada
   resposta em andamento segura uma até acabar; com 6 abertas (coordenador com vários trabalhadores, exploradores,
   outras conversas), todo o resto (salvar, ferramentas, as outras conversas, até o Parar) fica na fila do
   navegador e parece que todos os modelos travaram. Aqui as respostas usam no máximo 4 vagas (as de fundo, 3),
   e sempre sobram 2 para a interface. Quem espera é a próxima resposta, não a tela. */
/* Canal único (WebSocket /canal): todas as respostas de modelo por uma conexão só, sem o limite de 6 do
   navegador. O servidor faz o pedido a si mesmo e devolve os pedaços em lotes (~40 ms), então dezenas de
   trabalhadores ao mesmo tempo viram poucas mensagens por segundo. Para quem lê, é uma Response comum.
   Sem canal (celular pelo túnel, servidor antigo), volta ao HTTP com as vagas abaixo. */
const CANAL = { ws: null, ready: null, down: 0, next: 1, reqs: new Map(), pingMs: 15000, deadMs: 25000, lastRx: 0, beat: 0 };
/* Batimento: a cada pingMs a página pinga e o servidor responde. Sem nada chegar por deadMs, a conexão morreu sem
   avisar (PC hibernou, rede trocou, servidor travado): o canal é derrubado na hora e quem esperava recebe "conexão
   caiu" e tenta de novo, em vez de ficar pendurado para sempre. O servidor faz o mesmo do lado dele. */
function canalKill(ws, why) {
  if (CANAL.ws === ws) CANAL.ws = null;
  clearInterval(CANAL.beat); CANAL.beat = 0;
  for (const r of [...CANAL.reqs.values()]) r.fail(new TypeError(why || L('o canal com o studio fechou')));
  CANAL.reqs.clear();
  // reabre logo, mas não em laço se o servidor estiver mesmo fora
  CANAL.down = Math.max(CANAL.down, Date.now() + 3000);
  try { ws.close(); } catch { /* já fechou */ }
}
function canalBeat(ws) {
  clearInterval(CANAL.beat);
  CANAL.lastRx = Date.now();
  CANAL.beat = setInterval(() => {
    if (CANAL.ws !== ws) { clearInterval(CANAL.beat); return; }
    if (Date.now() - CANAL.lastRx > CANAL.deadMs) return canalKill(ws, L('o studio parou de responder no canal'));
    try { ws.send(JSON.stringify({ id: CANAL.next++, ping: true })); } catch { canalKill(ws); }
  }, CANAL.pingMs);
}
const CANAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
function canalWanted() {
  if (typeof WebSocket !== 'function' || S.settings.canal === false) return false;
  return CANAL_HOSTS.has(location.hostname) || S.settings.canal === true;
}
function canalOn() { return CANAL.ws?.readyState === 1; }
function canalOpen() {
  if (canalOn()) return Promise.resolve(true);
  if (!canalWanted() || Date.now() < CANAL.down) return Promise.resolve(false);
  if (CANAL.ready) return CANAL.ready;
  CANAL.ready = new Promise((ok) => {
    let ws, opened = false;
    const failOpen = () => { CANAL.down = Date.now() + 30000; CANAL.ready = null; ok(false); };
    try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/canal'); } catch { return failOpen(); }
    const t = setTimeout(() => { try { ws.close(); } catch { /* já fechou */ } }, 3000);
    ws.onopen = () => { clearTimeout(t); opened = true; CANAL.ws = ws; CANAL.ready = null; canalBeat(ws); ok(true); };
    ws.onmessage = (e) => { if (CANAL.ws === ws) CANAL.lastRx = Date.now(); canalMessage(e.data); };
    ws.onclose = () => {
      clearTimeout(t);
      if (CANAL.ws === ws) { CANAL.ws = null; clearInterval(CANAL.beat); CANAL.beat = 0; }
      // caiu no meio: quem estava recebendo vê "conexão caiu" e tenta de novo (pelo canal novo ou pelo HTTP)
      for (const r of [...CANAL.reqs.values()]) r.fail(new TypeError(L('o canal com o studio fechou')));
      CANAL.reqs.clear();
      if (!opened) failOpen();
    };
  });
  return CANAL.ready;
}
function canalMessage(data) {
  let j;
  try { j = JSON.parse(data); } catch { return; }
  if (j.pong) return;
  const r = CANAL.reqs.get(j.id);
  if (!r) return;
  if (j.s != null) r.head(j);
  if (j.d) r.push(j.d);
  if (j.err) r.fail(new TypeError(String(j.err)));
  else if (j.end) r.close();
}
/** Como fetch(path, POST json), mas pelo canal. */
function canalFetch(path, body, signal) {
  return new Promise((ok, no) => {
    if (signal?.aborted) return no(new DOMException('Aborted', 'AbortError'));
    const id = CANAL.next++, enc = new TextEncoder();
    let ctrl, headed = false;
    const cancel = () => { try { CANAL.ws?.send(JSON.stringify({ id, cancel: true })); } catch { /* canal fechado */ } };
    const stream = new ReadableStream({ start(c) { ctrl = c; }, cancel() { cancel(); done(); } });
    const done = () => { CANAL.reqs.delete(id); signal?.removeEventListener('abort', onAbort); };
    const r = {
      head: (j) => { headed = true; ok(new Response(stream, { status: j.s, headers: { 'Content-Type': j.ct || 'text/event-stream', ...(j.ra ? { 'Retry-After': j.ra } : {}) } })); },
      push: (d) => { try { ctrl.enqueue(enc.encode(d)); } catch { /* leitor já saiu */ } },
      close: () => { done(); try { ctrl.close(); } catch { /* já fechado */ } },
      fail: (e) => { done(); if (!headed) no(e); else try { ctrl.error(e); } catch { /* já fechado */ } },
    };
    const onAbort = () => { cancel(); r.fail(new DOMException('Aborted', 'AbortError')); };
    signal?.addEventListener('abort', onAbort, { once: true });
    CANAL.reqs.set(id, r);
    try { CANAL.ws.send(JSON.stringify({ id, path, body })); } catch { r.fail(new TypeError(L('o canal com o studio fechou'))); }
  });
}

const STREAM_GATE = { max: 4, bgMax: 3, used: 0, bg: 0, wait: [] };
function streamSlot(bg, signal) {
  const g = STREAM_GATE;
  return new Promise((ok, no) => {
    if (signal?.aborted) return no(new DOMException('Aborted', 'AbortError'));
    const w = {
      bg,
      fits: () => g.used < g.max && (!bg || g.bg < g.bgMax),
      take: () => {
        signal?.removeEventListener('abort', w.drop);
        g.used++; if (bg) g.bg++;
        let done = false;
        ok(() => { if (done) return; done = true; g.used--; if (bg) g.bg--; streamGateNext(); });
      },
      drop: () => { const i = g.wait.indexOf(w); if (i >= 0) g.wait.splice(i, 1); no(new DOMException('Aborted', 'AbortError')); },
    };
    // quem está esperando passa na frente; as da conversa (primeiro plano) antes das de fundo
    if (w.fits() && !g.wait.some((o) => !o.bg || bg)) return w.take();
    signal?.addEventListener('abort', w.drop, { once: true });
    g.wait.push(w);
  });
}
function streamGateNext() {
  const g = STREAM_GATE;
  for (const w of [...g.wait.filter((x) => !x.bg), ...g.wait.filter((x) => x.bg)]) {
    if (!w.fits()) continue;
    g.wait.splice(g.wait.indexOf(w), 1);
    w.take();
  }
}

// Busca o maior sufixo periódico. A tabela de prefixos (KMP) é calculada
// de trás para frente para obter o início da repetição em tempo linear.
function repeatedSuffix(text) {
  const n = text.length;
  const prefix = new Uint16Array(n);
  let start = -1;
  for (let i = 1, matched = 0; i < n; i++) {
    const ch = text[n - 1 - i];
    while (matched && ch !== text[n - 1 - matched]) matched = prefix[matched - 1];
    if (ch === text[n - 1 - matched]) matched++;
    prefix[i] = matched;
    const size = i + 1, period = size - matched;
    if (size >= 640 && period <= 4096 && size >= 4 * period) start = n - size;
  }
  return start < 0 ? null : { start, period: n - start - prefix[n - start - 1] };
}

// Seis frases quase iguais, com no máximo uma palavra alternando na
// mesma posição. Números, unidades em fórmulas e listas distintas não contam.
function similarReasoning(tail) {
  const end = tail.search(/[.!?。！？\n][^.!?。！？\n]{0,240}$/u);
  if (end < 0) return -1;
  const lines = tail.slice(0, end + 1).split(/[.!?。！？\n]/u);
  const variants = new Set();
  let reference, slot = -1, count = 0, pos = end + 1, start = -1;
  for (let i = lines.length - 2; i >= 0; i--) {
    pos -= lines[i].length + 1;
    const line = lines[i].trim();
    if (!line) continue;
    if (/[\d{}=<>]/u.test(line)) break;
    const words = line.toLowerCase().split(/\s+/);
    if (words.length < 12) break;
    reference ||= words;
    if (words.length !== reference.length) break;
    const diff = words.findIndex((word, k) => word !== reference[k]);
    if (diff >= 0) {
      if (slot !== -1 && slot !== diff) break;
      if (words.some((word, k) => k !== diff && word !== reference[k])) break;
      slot = diff;
      variants.add(reference[slot]).add(words[slot]);
      if (variants.size > 3) break;
    }
    if (++count >= 6 && end - pos >= 880) start = pos;
  }
  return start;
}

function reasoningLoopStart(text) {
  if (!text || text.length < 640) return -1;
  const tail = text.slice(-16384);
  const offset = text.length - tail.length;
  // A pontuação final de uma frase útil pode coincidir com o fim do ciclo.
  const cut = i => i > 0 ? i + (text.slice(i).match(/^[.!?。！？]?\s*/u)?.[0].length || 0) : 0;
  const exact = repeatedSuffix(tail);
  if (exact && tail.slice(exact.start).trim()) {
    // Uma API pode entregar o ciclo inteiro de uma vez, maior que a janela.
    let i = offset + exact.start;
    while (i > 0 && text[i - 1] === text[i - 1 + exact.period]) i--;
    return cut(i);
  }
  if (tail.length < 960) return -1;
  // Normalize só pontuação, caixa, espaços e contadores de tentativas.
  // Conserve as posições originais para cortar sem reescrever o texto útil.
  const pattern = /\b(tentativa|attempt|retry|intento)\s*#?\d+\b|[\s.,!?;:。！？、，…]+/giu;
  const clean = tail.replace(pattern, (_, attempt) => attempt || ' ').toLowerCase();
  const fuzzy = repeatedSuffix(clean);
  if (fuzzy && clean.slice(fuzzy.start).trim()) {
    let i = fuzzy.start;
    for (const match of tail.matchAll(pattern)) {
      if (match.index >= i) break;
      i += match[0].length - (match[1]?.length || 1);
    }
    return cut(offset + i);
  }
  const similar = similarReasoning(tail);
  return similar < 0 ? -1 : cut(offset + similar);
}

function looping(t) { return reasoningLoopStart(t) >= 0; }

/** O servidor local voltou? Testa a cada 2 s por até 90 s. */
let studioDownAt = 0;
async function waitStudio(signal, maxMs = 90000) {
  const t0 = Date.now();
  if (Date.now() - studioDownAt > 30000) { studioDownAt = Date.now(); if (!EXECUTOR) toast(L('O servidor local do studio não respondeu; esperando ele voltar...'), 'err'); }
  while (Date.now() - t0 < maxMs) {
    if (signal?.aborted) return false;
    await new Promise((r) => setTimeout(r, 2000));
    try { const r = await fetch('/', { method: 'HEAD', cache: 'no-store' }); if (r.ok || r.status < 500) return true; } catch { /* ainda fora */ }
  }
  return false;
}

async function streamRaw(messages, tools, msg, signal, onDelta, extra = {}) {
  const { _slotted, ...ex } = extra;
  if (_slotted || (await canalOpen())) return streamRawGo(messages, tools, msg, signal, onDelta, ex);
  const release = await streamSlot(!!ex._bg, signal);
  try { return await streamRawGo(messages, tools, msg, signal, onDelta, ex); } finally { release(); }
}
async function streamRawGo(messages, tools, msg, signal, onDelta, extra = {}) {
  const { _fixed, _remote, _p, _think, _bg, _effort, _thinkCap, _session, ...rest } = extra;
  // return_progress: o llama-server conta quanto do prompt já leu (barra de progresso antes da 1ª palavra)
  const body = { messages, stream: true, ...(_remote ? {} : { cache_prompt: true }), ...rest };
  if (!noProgress && !_remote) body.return_progress = true;
  // O backend escolhe os campos do modo Pensar configurados para este provedor.
  if (_remote && _think && _think !== 'auto') {
    body._think = _think;
    // o servidor traduz o nível para o que o modelo aceita; depois do primeiro pedido, a tela mostra a tradução
    if (_effort) { body._effort = _effort; if (_p) setTimeout(() => effortLearn(_p), 4000); }
  }
  if (_remote && _session) body._session = _session;
  msg._t0 = Date.now(); msg._pp = null;
  if (tools.length) body.tools = tools;
  const st = S.settings;
  if (!_fixed) {
    if (st.temperature !== '' && st.temperature != null) body.temperature = Number(st.temperature);
    if (st.topP !== '' && st.topP != null) body.top_p = Number(st.topP);
    if (st.maxTokens !== '' && st.maxTokens != null && body.max_tokens == null) body.max_tokens = Number(st.maxTokens);
  }

  const url = _remote ? '/remote/v1/chat/completions?p=' + encodeURIComponent(_p || '') + (_bg ? '&bg=1' : '') : '/v1/chat/completions';
  const post1 = () => canalOn() ? canalFetch(url, body, signal) : fetch(url, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', 'X-Studio': '1' },
    body: JSON.stringify(body),
  });
  // "Failed to fetch" aqui não é a API: é o próprio studio (servidor local) que não respondeu (reiniciando,
  // atualizando, PC acordando). Espera ele voltar e manda de novo, sem contar como falha da API.
  const post = async () => {
    for (let i = 0; ; i++) {
      try { return await post1(); }
      catch (e) {
        if (signal?.aborted || !(e instanceof TypeError)) throw e;
        if (i >= 2 || !(await waitStudio(signal))) {
          const err = new Error(L('O llama studio (servidor local) não respondeu: ele pode ter reiniciado, atualizado ou travado. A API não tem culpa; tente de novo em instantes.'));
          err.local = true; throw err;
        }
      }
    }
  };
  let res = await post();
  if (!res.ok) {
    let t = await res.text();
    // servidor que não é o llama.cpp e recusa o campo: tenta de novo sem ele e não manda mais
    if (body.return_progress && res.status >= 400 && res.status < 500 && /return_progress|unrecognized|unknown (field|param)|extra (inputs|fields)/i.test(t)) {
      noProgress = true; delete body.return_progress;
      res = await post();
      if (res.ok) t = null; else t = await res.text();
    }
    if (t != null) {
      let m = t; let waitMs = 0;
      try { const j = JSON.parse(t); m = j.error?.message || j.error || t;
        // Detecta erro de rate limit do NVIDIA NIM e extrai tempo de espera em segundos
        const rateLimitPattern = /Limite do NVIDIA NIM:.+Tente de novo em (\d+)s/;
        const enRateLimitPattern = /NVIDIA NIM limit:.+Retry in (\d+)s/;
        const matchPt = m.match(rateLimitPattern);
        const matchEn = m.match(enRateLimitPattern);
        if (matchPt) waitMs = parseInt(matchPt[1]) * 1000;
        else if (matchEn) waitMs = parseInt(matchEn[1]) * 1000;
        // Também tenta extrair do header Retry-After
        if (waitMs === 0) {
          const retryAfter = res.headers.get('Retry-After');
          if (retryAfter) waitMs = parseInt(retryAfter) * 1000;
        }
        // Armazena o tempo de rate limit na mensagem para a UI exibir
        msg._rateLimitWait = waitMs;
      } catch { /* texto */ }
      if (!_remote && res.status === 502) {
        checkHealth().catch(() => {});
        throw new Error(L('O modelo local ficou indisponível. Verifique a configuração e tente novamente.'));
      }
      throw new Error(_remote ? L('API externa respondeu {0}: {1}', res.status, String(m).slice(0, 600)) : L('llama-server respondeu {0}: {1}', res.status, String(m).slice(0, 600)));
    }
  }
  const fbModel = res.headers?.get('x-studio-fallback-model');
  if (fbModel) msg._fallbackModel = fbModel;
  const reader = res.body.getReader();
  // Estado da leitura pertence a esta conexão. Uma reconexão ou retomada
  // pode reutilizar a mensagem, mas não os contadores nem o texto anterior.
  msg.tool_calls ??= [];
  msg.reasoning ??= '';
  msg.content ??= '';
  const baseReasoning = msg.reasoning.length;
  let nextCheck = 640, lastCheck = 0;
  function checkReasoning(force = false) {
    if (msg.tool_calls.length || signal?.aborted) return;
    const visible = msg.content || '';
    const inline = /^\s*<think>/.test(visible);
    if (!inline && visible.trim()) return;
    const size = msg.reasoning.length - baseReasoning + (inline ? visible.length : 0);
    if (size < 640 || size === lastCheck || (!force && size < nextCheck)) return;
    lastCheck = size;
    nextCheck = size + (size < 4096 ? 192 : size < 16384 ? 384 : 768);
    if (inline && visible.includes('</think>')) return;
    const thought = msg.reasoning.slice(baseReasoning) + (inline ? visible.replace(/^\s*<think>/, '') : '');
    const start = reasoningLoopStart(thought);
    if (start < 0) return;
    msg.reasoning = msg.reasoning.slice(0, baseReasoning) + thought.slice(0, start).trimEnd();
    msg.content = '';
    reader.cancel().catch(() => {});
    const e = new Error(L('O raciocínio entrou em repetição.'));
    e.code = 'LOOP';
    throw e;
  }
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      let j; try { j = JSON.parse(data); } catch { continue; }
      if (j.error) throw new Error(j.error.message || JSON.stringify(j.error));
      if (j.prompt_progress) { msg._pp = j.prompt_progress; onDelta?.(); }
      const d = j.choices?.[0]?.delta;
      const fr = j.choices?.[0]?.finish_reason;
      if (fr) msg.finish = fr;
      if (d) {
        // monitor: tempo até o primeiro sinal (raciocínio, texto ou chamada)
        if (!msg.ttft && (d.reasoning_content || d.reasoning || d.content || d.tool_calls)) msg.ttft = Date.now() - msg._t0;
        if (d.reasoning_content) msg.reasoning += d.reasoning_content;
        else if (typeof d.reasoning === 'string') msg.reasoning += d.reasoning; // OpenRouter, Groq
        if (d.content) msg.content += d.content;
        if (!d.tool_calls?.length && !msg.tool_calls.length) {
          checkReasoning();
          // O limite explícito continua valendo mesmo quando o provedor envia espaços.
          if (_thinkCap && !msg.content.trim() && msg.reasoning.length - baseReasoning > _thinkCap) {
            reader.cancel().catch(() => {});
            const e = new Error(L('O raciocínio passou do tamanho escolhido.'));
            e.code = 'THINKCAP';
            throw e;
          }
        }
        for (const tc of d.tool_calls || []) {
          const idx = tc.index ?? 0;
          const slot = msg.tool_calls[idx] || (msg.tool_calls[idx] = { id: '', type: 'function', function: { name: '', arguments: '' } });
          if (tc.id) slot.id = tc.id;
          if (tc.function?.name && !slot.function.name) slot.function.name = tc.function.name;
          if (tc.function?.arguments) slot.function.arguments += tc.function.arguments;
        }
      }
      if (j.usage) msg.usage = j.usage;
      if (j.timings) { msg.tps = j.timings.predicted_per_second; msg.tokens = j.timings.predicted_n; msg.ctxTokens = (j.timings.prompt_n || 0) + (j.timings.cache_n || 0) + (j.timings.predicted_n || 0); msg.promptN = j.timings.prompt_n || 0; msg.cacheN = j.timings.cache_n || 0; }
      onDelta?.();
    }
  }
  checkReasoning(true);
}

// o navegador interno é do próprio studio (painel ao lado, perfil separado do seu navegador):
// abrir, clicar e rodar JavaScript nele não pede permissão nem passa pelo auditor
function inAppBrowser(info) {
  return info?.source === 'builtin' && info.group === 'browser';
}
// A interface e o executor usam a mesma regra. "explicit" exige uma pessoa,
// mesmo quando o auditor ou um plugin liberaria a ação.
function permissionKey(info) {
  return info.source === 'mcp' ? 'mcp:' + info.server : info.group;
}
function permissionDecision(info, conv) {
  if (conv._transferLimit) return { ask:true, explicit:true, origin:"conversation" };
  const bot = botOf(conv);
  const key = permissionKey(info);
  const decision = (ask, origin, explicit = false) => ({ ask, origin, explicit });
  if (bot) {
    if (conv._dry) return decision(false, 'simulation');
    if (info.group === 'bot') return decision(false, 'internal');
    const rule = bot.rules?.[key] || bot.rules?.[info.group];
    if (rule === 'ask') return decision(true, 'exception', true);
    if (rule === 'auto') return decision(false, 'exception');
    if (bot.approve === 'none') return decision(false, 'profile');
    if (inAppBrowser(info)) return decision(false, 'internal');
    return decision(bot.approve === 'all' || !!info.mutating, 'profile');
  }
  if (info.mutating && key && conv.confirmChanges?.includes(key)) return decision(true, 'exception', true);
  const mode = conv.approval || S.settings.approval;
  const origin = conv.approval ? 'conversation' : 'settings';
  if (conv.autoApprove) return decision(false, 'conversation');
  if (mode === 'never') return decision(false, origin);
  if (autonomous(conv)) return decision(false, 'autonomous');
  if (info.group === 'computer' && (S.settings.trustComputer || conv.trustComputer))
    return decision(false, conv.trustComputer ? 'conversation' : 'settings');
  if (inAppBrowser(info)) return decision(false, 'internal');
  if (mode === 'all') return decision(true, origin);
  if (info.source === 'mcp' && (S.settings.trustedMcp || []).includes(info.server)) return decision(false, 'connector');
  return decision(!!info.mutating, origin);
}
function needsApproval(info, conv) { return permissionDecision(info, conv).ask; }
/* carregamento das ferramentas de cada conector:
   'auto'     sob demanda (catálogo + search_tools); citado no pedido, vai completo só se for pequeno
   'lazy'     sempre sob demanda: o modelo busca e carrega só as que vai usar
   'eager'    sempre completo (todas as ferramentas com os parâmetros) */
let MCP_LOAD;
localizeData(() => {
  MCP_LOAD = [['auto', L('Automático'), L('Sob demanda; citado no pedido, vai completo se tiver até 12 ferramentas visíveis.')], ['lazy', L('Sob demanda'), L('Só o catálogo; o modelo busca e carrega as ferramentas que for usar.')], ['eager', L('Completo'), L('Todas as ferramentas com os parâmetros, sempre. Gasta mais contexto.')]];
});
const EAGER_MAX = 12;
function mcpLoadOf(name) { return S.settings.mcpLoad?.[name] || 'auto'; }
function setMcpLoad(name, v) { S.settings.mcpLoad = { ...(S.settings.mcpLoad || {}), [name]: v }; if (v === 'auto') delete S.settings.mcpLoad[name]; store.set('settings', S.settings); }
function visibleToolCount(name) { const s = S.mcp.find((x) => x.name === name); return s ? s.tools.filter((t) => !(s.hidden || []).includes(t.name)).length : 0; }
/** Quais conectores selecionados vão com as ferramentas completas. */
function eagerList(selected, cited) {
  return selected.filter((n) => {
    const mode = mcpLoadOf(n);
    if (mode === 'eager') return true;
    if (mode === 'lazy') return false;
    return cited.includes(n) && visibleToolCount(n) <= EAGER_MAX;
  });
}
function trustMcp(name, on) {
  const set = new Set(S.settings.trustedMcp || []);
  if (on) set.add(name); else set.delete(name);
  S.settings.trustedMcp = [...set]; store.set('settings', S.settings);
}

function waitApproval(id, signal) {
  return new Promise((resolve) => {
    S.approvals.set(id, resolve);
    signal.addEventListener('abort', () => resolve('deny'), { once: true });
  });
}
