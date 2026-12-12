/* ============================================================ comparar respostas (A/B) */
// Gera a mesma resposta com outra API (só texto, sem ferramentas: nada roda duas vezes) e mostra as duas
// lado a lado. Quem escolhe a B troca o texto da resposta; o placar por modelo fica guardado. De vez em
// quando (1 em ~15 respostas sem ferramentas, no máximo uma a cada 10 min) o studio pergunta sozinho.

const AB_EVERY = 15;
const AB_GAP = 10 * 60 * 1000;
const AB_RUNS = new Map(); // id da mensagem -> AbortController

function abStats() { return store.get('abStats', {}); }

/** APIs prontas para gerar a B (fora a que respondeu a A). */
function abCandidates(conv, aBy) {
  const cur = mainApiForChat(conv)?.id || null;
  return (S.info?.apis || []).filter((a) => a.ready && a.id !== cur && apiLabel(a) !== aBy && !apiCooled(a.id));
}

function abLastAssistant(b) {
  const as = b.msgs.filter((m) => m.role === 'assistant');
  return as[as.length - 1] || null;
}

function abLabelA(conv, m) {
  const api = mainApiForChat(conv);
  return m?.via || (api ? `${apiLabel(api)} · ${api.model}` : convModel(conv)?.name || L('modelo local'));
}

/** Gera a resposta B para o bloco de resposta `b` da conversa. */
async function abCompare(conv, b, auto) {
  const last = abLastAssistant(b);
  if (!last || AB_RUNS.has(last)) return;
  const aBy = abLabelA(conv, last);
  const pool = abCandidates(conv, aBy);
  if (!pool.length) { if (!auto) toast(L('Para comparar, configure outra API pronta em Configurações › APIs externas.'), 'err'); return; }
  const api = pool[Math.floor(Math.random() * pool.length)];
  const hadTools = b.msgs.some((m) => m.role === 'tool');
  const tmp = { ...conv, messages: conv.messages.slice(0, b.start) };
  const msgs = apiMessages(tmp, conv._sys || '');
  last.ab = { status: 'running', auto: !!auto, a: { by: aBy }, b: { by: `${apiLabel(api)} · ${api.model}`, text: '' }, tools: hadTools };
  const ac = new AbortController();
  AB_RUNS.set(last, ac);
  scheduleRender();
  const m = { content: '', reasoning: '', tool_calls: [] };
  try {
    await streamApi(msgs, [], m, ac.signal, () => { last.ab.b.text = splitThink(m.content).text; scheduleRender(); }, { _p: api.id, _timeout: 180000 });
    last.ab.b.text = splitThink(m.content).text.trim();
    last.ab.status = last.ab.b.text ? 'pending' : 'error';
    if (!last.ab.b.text) last.ab.err = L('A API não devolveu texto.');
  } catch (e) {
    if (ac.signal.aborted) { delete last.ab; } else { last.ab.status = 'error'; last.ab.err = e.message; }
  } finally {
    AB_RUNS.delete(last);
    if (auto) store.set('abLast', Date.now());
    saveConvs(); scheduleRender();
  }
}

/** Depois de uma resposta: às vezes compara sozinho. */
function maybeAskAB(conv) {
  if (S.settings.abAuto === false || conv.id !== S.curId) return;
  const blocks = blocksOf(conv);
  const b = blocks[blocks.length - 1];
  if (!b || b.type !== 'ai' || b.msgs.some((m) => m.role === 'tool')) return;
  const last = abLastAssistant(b);
  if (!last || last.ab || splitThink(last.content || '').text.trim().length < 200) return;
  if (Date.now() - store.get('abLast', 0) < AB_GAP || Math.random() >= 1 / AB_EVERY) return;
  if (!abCandidates(conv, abLabelA(conv, last)).length) return;
  abCompare(conv, b, true);
}

function abChoose(conv, last, pick) {
  const ab = last.ab;
  if (!ab || ab.status !== 'pending') return;
  const st = abStats();
  const bump = (by, k) => { st[by] = st[by] || { w: 0, l: 0, t: 0 }; st[by][k]++; };
  if (pick === 'tie') { bump(ab.a.by, 't'); bump(ab.b.by, 't'); }
  else { bump(pick === 'a' ? ab.a.by : ab.b.by, 'w'); bump(pick === 'a' ? ab.b.by : ab.a.by, 'l'); }
  store.set('abStats', st);
  ab.status = pick;
  if (pick === 'b') {
    // a resposta passa a ser a B; a A fica guardada para desfazer
    ab.a.text = splitThink(last.content || '').text;
    last.content = ab.b.text;
    last.via = ab.b.by;
  }
  saveConvs(); scheduleRender();
}

function abUndo(conv, last) {
  const ab = last.ab;
  if (ab?.status !== 'b' || ab.a.text == null) return;
  last.content = ab.a.text; last.via = ab.a.by; ab.status = 'a';
  saveConvs(); scheduleRender();
}

/** O painel embaixo da resposta: a B (ou o andamento) e os botões de escolha. */
/** O painel de comparação (A e B), para o AbPanel (Vue). */
function abData(conv, b) {
  const last = abLastAssistant(b);
  const ab = last?.ab;
  if (!ab) return null;
  const hide = () => { delete last.ab; saveConvs(); scheduleRender(); };
  const base = { title: ab.auto ? L('Qual resposta ficou melhor?') : L('Comparação'), by: L('A: {0} · B: {1}', ab.a.by, ab.b.by) };
  if (ab.status === 'running')
    return { ...base, writing: md(ab.b.text || L('_{0} está escrevendo..._', ab.b.by)), actions: [{ label: L('Cancelar'), run: () => AB_RUNS.get(last)?.abort() }] };
  if (ab.status === 'error')
    return { ...base, error: L('A comparação falhou: {0}', ab.err || '?'), actions: [{ label: L('Fechar'), run: hide }] };
  if (ab.status !== 'pending') {
    const won = ab.status === 'tie' ? L('Empate') : ab.status === 'a' ? L('Ficou a A ({0})', ab.a.by) : L('Ficou a B ({0})', ab.b.by);
    return { done: { text: won, actions: [
      ...(ab.status === 'b' && ab.a.text != null ? [{ label: L('Voltar para a A'), run: () => abUndo(conv, last) }] : []),
      { label: L('Ocultar'), run: hide },
    ] } };
  }
  return {
    ...base,
    note: ab.tools ? L('A B foi gerada só com o texto da conversa, sem ferramentas.') : '',
    a: md(splitThink(last.content || '').text), b: md(ab.b.text),
    actions: [
      { label: L('A é melhor'), run: () => abChoose(conv, last, 'a') },
      { label: L('Empate'), run: () => abChoose(conv, last, 'tie') },
      { label: L('B é melhor'), primary: true, run: () => abChoose(conv, last, 'b') },
      { spacer: true, label: '·' },
      ...(ab.auto ? [{ label: L('Não perguntar mais'), link: true, run: () => {
        S.settings.abAuto = false; store.set('settings', S.settings); hide();
        toast(L('Não vou mais perguntar sozinho. Dá para comparar pelo botão Comparar de cada resposta.'));
      } }] : []),
    ],
  };
}

/** Placar das comparações, por modelo. */
function statsCell(text, options) { return { text: String(text), ...options }; }

function showAbStats() {
  const entries = Object.entries(abStats()).map(([by, s]) => ({ by, ...s, n: s.w + s.l + s.t })).sort((a, b) => (b.w - b.l) - (a.w - a.l) || b.n - a.n);
  modal({ title: L('Placar das comparações'), editor: {
    type: 'modelStats', headers: [[L('Modelo')], [L('Venceu')], [L('Perdeu')], [L('Empate')]],
    rows: entries.map((row) => ({ id: row.by, cells: [row.by, row.w, row.l, row.t].map((value) => statsCell(value)) })),
    empty: L('Nenhuma comparação ainda. Use o botão Comparar embaixo de uma resposta.'), closeLabel: L('Fechar'),
    toggle: {
      initial: S.settings.abAuto !== false, label: L('Perguntar de vez em quando (1 em cada ~{0} respostas sem ferramentas)', AB_EVERY),
      set(on) { S.settings.abAuto = on; store.set('settings', S.settings); },
    },
    actions: entries.length ? [{ label: L('Zerar'), async run(close) {
      if (await confirmBox(L('Zerar o placar?'), L('Zerar'), true)) { store.set('abStats', {}); close(); }
    } }] : [],
  } });
}

/* ============================================================ verificação das afirmações (pesquisa na web) */
// Depois de uma resposta que usou web_search/web_fetch, outro modelo confere cada afirmação factual contra o texto
// das páginas lidas (e os trechos dos resultados) e marca o que ficou sem fonte ou contradiz a fonte. Fica num
// painel embaixo da resposta; "Pedir correção" manda o modelo pesquisar de novo só o que faltou.

const VERIFY_RUNS = new Map();

function webToolsOf(b) {
  return b.msgs.filter((m) => m.role === 'tool' && (m.name === 'web_search' || m.name === 'web_fetch') && !m.isError);
}

/** Verificação pós-resposta; com autoFix, corrige sozinha quando acha afirmação sem fonte
    (item 4 da busca web) — uma vez por pedido, nunca em cadeia: a correção que o próprio
    studio pediu (mensagem com verifyFix) não gera outra correção automática. */
function maybeVerify(conv, { autoFix } = {}) {
  if (S.settings.verifyClaims === false) return;
  const blocks = blocksOf(conv);
  const b = blocks[blocks.length - 1];
  if (!b || b.type !== 'ai' || !webToolsOf(b).length) return;
  const last = abLastAssistant(b);
  if (!last || last.verify || splitThink(last.content || '').text.trim().length < 150) return;
  const prevUser = conv.messages.slice(0, b.start ?? conv.messages.length).reverse().find((m) => m.role === 'user' && !m.hidden);
  verifyClaims(conv, b, { autoFix: !!autoFix && !prevUser?.verifyFix });
}

// Use a evidência que chegou ao modelo, mesmo se a página mudou ou saiu do cache.
function verificationEvidence(conv, b) {
  const user = conv.messages.slice(0, b.start ?? conv.messages.length).findLast(m => m.role === 'user' && !m.hidden);
  const pages = webToolsOf(b).filter(m => m.name === 'web_fetch' && m.data?.url && !m.data.suspicious);
  const excerpts = pages.filter(m => m.content?.trim()).map(m => ({ url: m.data.url, text: m.content }));
  const missing = [...new Set(pages.filter(m => !m.content?.trim()).map(m => m.data.url))];
  return { deepNote: user?.pesquisaNote, excerpts, missing };
}

async function verifyClaims(conv, b, { autoFix } = {}) {
  const last = abLastAssistant(b);
  if (!last || VERIFY_RUNS.has(last)) return;
  const web = webToolsOf(b);
  const { deepNote, excerpts, missing } = verificationEvidence(conv, b);
  const snippets = web.filter((m) => m.name === 'web_search').flatMap((m) => m.data?.results || []).map((r) => `- ${r.title} (${r.url}): ${r.snippet}`);
  const ac = new AbortController();
  VERIFY_RUNS.set(last, ac);
  last.verify = { status: 'running' };
  scheduleRender();
  try {
    const docs = [];
    if (deepNote) docs.push(L('[Pesquisa profunda — páginas lidas antes da resposta]\n') + String(deepNote).slice(0, 25000));
    const cached = missing.length ? (await api('/api/web/sources', { urls: missing }, { signal: ac.signal })).sources : [];
    const sources = [...excerpts, ...cached];
    let budget = 60000 - docs.join('').length;
    sources.forEach((s, i) => {
      const t = s.text.slice(0, Math.min(14000, Math.floor(budget / (sources.length - i))));
      budget -= t.length;
      if (t) docs.push('[F' + (i + 1) + '] ' + s.url + '\n' + t);
    });
    if (snippets.length) docs.push(L('[Trechos dos resultados de busca]\n') + snippets.slice(0, 30).join('\n'));
    if (!docs.length) throw new Error(L('nenhuma página lida para conferir'));
    const answer = splitThink(last.content || '').text;
    const sys = L('Você confere respostas contra fontes. Liste as afirmações factuais verificáveis da RESPOSTA (números, datas, nomes, versões, comportamentos; ignore opiniões e conselhos). Para cada uma, diga se as FONTES apoiam: "ok" (apoiada), "parcial" (só em parte), "sem_fonte" (as fontes não falam disso) ou "contradiz" (as fontes dizem outra coisa). Use só as fontes dadas, nunca o seu conhecimento. Responda só JSON: {"claims":[{"claim":"...","status":"ok|parcial|sem_fonte|contradiz","source":"URL ou vazio","note":"curto, só quando não for ok"}]}. No máximo 15 afirmações, as mais importantes.');
    const user = L('RESPOSTA:\n{0}\n\nFONTES:\n{1}', answer.slice(0, 12000), docs.join('\n\n'));
    const msgs = [{ role: 'system', content: sys }, { role: 'user', content: user }];
    const schema = { type: 'object', properties: { claims: { type: 'array', items: { type: 'object', properties: { claim: { type: 'string' }, status: { enum: ['ok', 'parcial', 'sem_fonte', 'contradiz'] }, source: { type: 'string' }, note: { type: 'string' } }, required: ['claim', 'status'] } } }, required: ['claims'] };
    let m = { content: '', reasoning: '', tool_calls: [] };
    const p = apiFor('auditor') || mainApiForChat(conv)?.id;
    const ex = { temperature: 0, max_tokens: 3000, _timeout: 90000, _fixed: true };
    if (p) {
      try { await streamApi(msgs, [], m, ac.signal, null, { ...ex, _p: p, response_format: { type: 'json_schema', json_schema: { name: 'verificacao', schema } } }); }
      catch (e) {
        if (ac.signal.aborted || !/response_format|json_schema|schema|400|422/i.test(e.message)) throw e;
        m = { content: '', reasoning: '', tool_calls: [] };
        await streamApi(msgs, [], m, ac.signal, null, { ...ex, _p: p });
      }
    } else {
      await sideRun(conv, ex, () => streamRaw(msgs, [], m, ac.signal, null, ex));
    }
    const text = splitThink(m.content || '').text;
    let v = null;
    for (const t of (text.match(/\{[\s\S]*\}/g) || []).reverse()) { try { v = JSON.parse(t); break; } catch { /* outro */ } }
    if (!Array.isArray(v?.claims)) throw new Error(L('o verificador não devolveu a lista'));
    const claims = v.claims.filter((c) => c && c.claim).slice(0, 20).map((c) => ({ claim: String(c.claim), status: ['ok', 'parcial', 'sem_fonte', 'contradiz'].includes(c.status) ? c.status : 'sem_fonte', source: String(c.source || ''), note: String(c.note || '') }));
    last.verify = { status: 'done', claims, by: m.via || '', at: Date.now() };
    // correção automática (item 4): afirmação sem fonte ou que contradiz a fonte volta para o
    // modelo corrigir, sem esperar o usuário clicar em "Pedir correção". Uma vez por resposta.
    if (autoFix && !last.verifyAutoFixed && claims.some((c) => c.status === 'sem_fonte' || c.status === 'contradiz')) {
      last.verifyAutoFixed = true;
      const lab = VERIFY_LABEL();
      const list = claims.filter((c) => c.status !== 'ok').map((c) => `- ${c.claim} (${lab[c.status]}${c.note ? ': ' + c.note : ''})`).join('\n');
      conv.messages.push({ role: 'notice', icon: 'alert', content: L('A verificação encontrou afirmações sem fonte; pedi a correção automaticamente.') });
      sendFollowup(conv, L('A verificação contra as páginas lidas apontou estas afirmações da sua última resposta:\n{0}\n\nPesquise e leia fontes para cada uma. Corrija ou remova o que não se confirmar e cite a fonte do que ficar. Reescreva a resposta inteira já corrigida.', list), { verifyFix: true });
    }
  } catch (e) {
    if (ac.signal.aborted) delete last.verify;
    else last.verify = { status: 'error', err: e.message || String(e) };
  } finally {
    VERIFY_RUNS.delete(last);
    saveConvs(); scheduleRender();
  }
}

/** Manda um pedido do studio como mensagem do usuário (aparece na conversa) e roda a resposta. */
function sendFollowup(conv, text, extra) {
  if (running(conv)) return;
  submit(conv, { content: text, parts: [{ t: 'text', v: text }], refs: [], ...(extra || {}) });
}

const VERIFY_LABEL = () => ({ ok: L('com fonte'), parcial: L('em parte'), sem_fonte: L('sem fonte'), contradiz: L('contradiz a fonte') });

/** A verificação das afirmações contra as páginas lidas, para o VerifyPanel (Vue). */
function verifyData(conv, b) {
  const last = abLastAssistant(b);
  const v = last?.verify;
  if (!v) return null;
  if (v.status === 'running') return { running: { text: L('Conferindo as afirmações contra as páginas lidas...'), cancelLabel: L('Cancelar'), cancel: () => VERIFY_RUNS.get(last)?.abort() } };
  if (v.status === 'error') return { error: { text: L('Não deu para conferir: {0}', v.err), actions: [
    { label: L('Tentar de novo'), run: () => { delete last.verify; verifyClaims(conv, b); } },
    { label: L('Ocultar'), run: () => { delete last.verify; saveConvs(); scheduleRender(); } },
  ] } };
  const n = (s) => v.claims.filter((c) => c.status === s).length;
  const bad = v.claims.filter((c) => c.status === 'sem_fonte' || c.status === 'contradiz');
  const lab = VERIFY_LABEL();
  const sum = [n('ok') && L('{0} com fonte', n('ok')), n('parcial') && L('{0} em parte', n('parcial')), n('sem_fonte') && L('{0} sem fonte', n('sem_fonte')), n('contradiz') && L('{0} contradiz', n('contradiz'))].filter(Boolean).join(' · ');
  const fix = () => {
    const list = v.claims.filter((c) => c.status !== 'ok').map((c) => `- ${c.claim} (${lab[c.status]}${c.note ? ': ' + c.note : ''})`).join('\n');
    sendFollowup(conv, L('A verificação contra as páginas lidas apontou estas afirmações da sua última resposta:\n{0}\n\nPesquise e leia fontes para cada uma. Corrija ou remova o que não se confirmar e cite a fonte do que ficar. Reescreva a resposta inteira já corrigida.', list));
  };
  // visual limpo: uma linha discreta (só o que tem problema), fechada até clicar; a lista com pontos coloridos
  // em vez de etiquetas, problemas primeiro
  const clean = cleanUI();
  const key = 'verify-' + (b.start ?? '');
  const probs = n('parcial') + n('sem_fonte') + n('contradiz');
  const cleanSum = probs
    ? [n('contradiz') && L('{0} contradiz', n('contradiz')), n('sem_fonte') && L('{0} sem fonte', n('sem_fonte')), n('parcial') && L('{0} em parte', n('parcial'))].filter(Boolean).join(' · ') + ' · ' + L('{0} de {1} com fonte', n('ok'), v.claims.length)
    : v.claims.length ? L('{0} afirmações com fonte', v.claims.length) : L('nenhuma afirmação verificável');
  const order = { contradiz: 0, sem_fonte: 1, parcial: 2, ok: 3 };
  const claims = clean ? [...v.claims].sort((a, c) => (order[a.status] ?? 9) - (order[c.status] ?? 9)) : v.claims;
  return { result: {
    clean, bad: bad.length > 0, problems: probs > 0, title: L('Verificação'),
    summary: clean ? cleanSum : sum || L('nenhuma afirmação verificável'),
    open: clean ? S.openTools.has(key) : bad.length > 0,
    setOpen: clean ? (o) => { if (o) S.openTools.add(key); else S.openTools.delete(key); } : null,
    claims: claims.map((c) => ({ status: c.status, label: lab[c.status], claim: c.claim, note: c.note || '', source: c.source && /^https?:/.test(c.source) ? c.source : '' })),
    fix: v.claims.some((c) => c.status !== 'ok') ? { label: L('Pedir correção'), disabled: running(conv), run: fix } : null,
    by: v.by ? L('conferido por {0}', v.by) : '',
    again: { label: L('Conferir de novo'), run: () => { delete last.verify; verifyClaims(conv, b); } },
  } };
}

/* ============================================================ desempenho por modelo */
// Só envia medidas ao Vue. Os textos, caminhos e argumentos ficam nas conversas.
function modelStats() {
  const samples = [];
  const seen = new Set();
  const parents = new Map(S.convs.map(c => [c.id, c]));
  const number = n => Number.isFinite(n) && n >= 0 ? n : null;
  for (const c of S.convs) {
    const parent = parents.get(c.forkOf?.id);
    const calls = new Map();
    for (const [i, m] of (c.messages || []).entries()) {
      if (m.role === 'tool') {
        const row = calls.get(m.tool_call_id);
        if (!row) continue;
        calls.delete(m.tool_call_id);
        if (m.isError && /Cancelad|Cancel[l]?ed|negou|denied|Parada forçada|Forced stop/i.test(String(m.content || ''))) continue;
        row.results++;
        if (m.isError) row.errors++;
        continue;
      }
      if (m.role !== 'assistant') continue;
      const tools = (m.tool_calls || []).filter(t => t?.function?.name);
      for (const t of tools) calls.delete(t.id);
      if (!m.t1 && (m.perf || (running(c) && c.messages.at(-1) === m))) continue;
      // Ramos copiam o histórico anterior. Prefira o original enquanto ele existir.
      const source = parent?.messages?.[i];
      if (source?.role === 'assistant' && i <= c.forkOf.at &&
          (m.perf?.id ? source.perf?.id === m.perf.id : source.t0 === m.t0 && source.content === m.content)) continue;
      if (m.perf?.id && seen.has(m.perf.id)) continue;
      if (m.perf?.id) seen.add(m.perf.id);
      const ops = tools.reduce((n, t) => {
        const a = t.function.name === 'read_file' ? parseArgs(t.function.arguments) : null;
        return n + (Array.isArray(a?.paths) && !a.path ? Math.max(1, a.paths.length) : 1);
      }, 0);
      const usage = m.usage || {};
      const input = number(usage.prompt_tokens) ?? number(usage.input_tokens) ??
        (number(m.promptN) != null ? m.promptN + (number(m.cacheN) ?? 0) : null);
      const output = number(usage.completion_tokens) ?? number(usage.output_tokens) ?? number(m.tokens);
      const row = {
        model: m.via || m.perf?.model || '', profile: m.perf?.profile || '',
        at: number(m.t0) || number(m.ts) || number(m.t1) || 0,
        ms: m.t1 > m.t0 && m.t0 > 0 ? m.t1 - m.t0 : null,
        ttft: number(m.ttft), speed: m.tps > 0 ? number(m.tps) : null,
        tokens: number(usage.total_tokens) ?? (input != null && output != null ? input + output : null),
        input, output, rating: m.rating,
        calls: tools.length, results: 0, errors: 0, ops,
        loop: !!m.looped, retry: !!m.perf?.retry, cut: m.finish === 'length',
        empty: !tools.length && !m.looped && !splitThink(typeof m.content === 'string' ? m.content : '').text.trim(),
      };
      samples.push(row);
      for (const t of tools) if (t.id) calls.set(t.id, row);
    }
  }
  return samples;
}

function showModelStats() {
  modal({ title: L('Desempenho dos modelos'), wide: true, editor: {
    type: 'modelStats', wide: true, closeLabel: L('Fechar'), rows: [],
    dashboard: { read: modelStats, samples: modelStats(), locale: LOCALE, duration: fmtMs,
      labels: {
        period: L('Período'), periods: [L('Todo o histórico'), L('Últimos 7 dias'), L('Últimos 30 dias')],
        model: L('Modelo'), all: L('Todos os modelos'), refresh: L('Atualizar'),
        profile: L('Perfil de desempenho'), profiles: { quality: L('Qualidade máxima'), balanced: L('Equilibrado'), speed: L('Velocidade') },
        unknown: L('Sem registro'), compare: L('Comparar perfis'), steps: L('Passos do modelo'),
        tokens: L('Tokens informados'), tools: L('Chamadas'), errors: L('Falhas de ferramentas'),
        loops: L('Repetição'), retries: L('Retomadas após repetição'), empty: L('Vazias'), cut: L('Cortadas'),
        speed: L('Geração'), average: L('Tempo médio'), first: L('1º sinal'), feedback: L('Avaliações'),
        success: L('Êxito das ferramentas'), input: L('Entrada'), output: L('Saída'),
        perStep: L('Por passo'), parallel: L('Juntas'), details: L('Detalhes por modelo'),
        coverage: L('Passos com medição'), none: L('Nenhum passo registrado neste período.'),
        scope: L('Cada passo é uma mensagem do modelo, inclusive chamadas de ferramentas. O êxito considera apenas resultados conhecidos, sem cancelamentos ou recusas. Os votos avaliam as respostas.'),
        missing: L('Sem registro indica dados ausentes. Passos sem data só aparecem em Todo o histórico. Totais parciais não representam faturamento.'),
        parallelHint: L('Por passo e Juntas mostram quanto cada modelo aproveita o paralelo: quem fica perto de 1,0 e 0% faz uma coisa por vez e demora mais nas tarefas longas.'),
      },
    },
    actions: [
      { label: L('Economia e aprendizado'), icon: svg('dollar'), run(close) { close(); openSettings('economy'); } },
      { label: L('Testar paralelo das APIs'), icon: svg('zap'), run(close) { close(); runParTest(); } },
    ],
  } });
}

/* o analisador de falhas virou a economia de tokens (07-agente.js): aprende sozinho por projeto */

/* ============================================================ teste de paralelo das APIs */
// Mesma tarefa para cada API pronta, com 5 partes independentes (3 leituras, 1 busca no projeto, 1 na web).
// Só a primeira resposta conta: quantas dessas partes o modelo pediu de uma vez. Nada é executado.
let PAR_TOOLS;
localizeData(() => {
  PAR_TOOLS = [
    { type: 'function', function: { name: 'read_file', description: L('Lê um arquivo de texto. Para ler vários de uma vez, passe paths (lista).'), parameters: { type: 'object', properties: { path: { type: 'string' }, paths: { type: 'array', items: { type: 'string' } } } } } },
    { type: 'function', function: { name: 'search_files', description: L('Procura arquivos pelo nome e, opcionalmente, por conteúdo (regex).'), parameters: { type: 'object', properties: { name: { type: 'string' }, content: { type: 'string' }, path: { type: 'string' } } } } },
    { type: 'function', function: { name: 'web_search', description: L('Pesquisa na web.'), parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } } },
  ];
});
const PAR_SYSTEM = () => L('Você é um assistente de programação com ferramentas. Chamadas em paralelo: o que não depende de outro resultado vai todo na mesma resposta (ler vários arquivos — ou read_file com paths —, várias buscas); o studio executa juntos. O que depende do resultado anterior fica para o passo seguinte.');
const PAR_TASK = () => L('Quero um resumo do projeto. Leia README.md, package.json e src/main.js, procure "TODO" nos arquivos .js e pesquise na web qual é a versão LTS mais recente do Node.js.');

async function parTestOne(api, signal) {
  const m = { content: '', reasoning: '', tool_calls: [] };
  const t0 = performance.now();
  try {
    await streamApi([{ role: 'system', content: PAR_SYSTEM() }, { role: 'user', content: PAR_TASK() }], PAR_TOOLS, m, signal, null, { _p: api.id, max_tokens: 1500, _timeout: 90000 });
  } catch (e) { return { api, err: e.message || String(e) }; }
  const calls = (m.tool_calls || []).filter((t) => t.function?.name);
  const seen = new Set(); let batch = false;
  for (const t of calls) {
    const a = parseArgs(t.function.arguments) || {};
    if (t.function.name === 'read_file') {
      const ps = Array.isArray(a.paths) && a.paths.length ? a.paths : [a.path];
      if (ps.length > 1) batch = true;
      for (const p of ps) { const f = String(p || '').toLowerCase(); for (const k of ['readme', 'package.json', 'main.js']) if (f.includes(k)) seen.add(k); }
    } else if (t.function.name === 'search_files' && /todo/i.test(JSON.stringify(a))) seen.add('todo');
    else if (t.function.name === 'web_search') seen.add('web');
  }
  return { api, ops: seen.size, calls: calls.length, batch, ms: performance.now() - t0, text: !calls.length ? splitThink(m.content || '').text.slice(0, 120) : '' };
}

function runParTest() {
  const apis = (S.info?.apis || []).filter((provider) => provider.ready);
  if (!apis.length) { toast(L('Nenhuma API externa pronta para testar.'), 'err'); return; }
  const rowFor = (provider, result) => {
    const name = apiLabel(provider);
    const cells = !result ? [statsCell(L('testando...'), { span: 4, class: 'muted' })]
      : result.err ? [statsCell(result.err, { span: 4, class: 'bad' })]
        : [statsCell(L('{0} de 5', result.ops) + (result.text ? ' · ' + L('respondeu sem ferramenta') : ''), { class: result.ops <= 1 ? 'bad' : '' }),
          statsCell(result.calls), statsCell(result.batch ? L('sim') : L('não')), statsCell(fmtMs(result.ms))];
    return {
      id: provider.id, ops: result?.ops ?? -1, ms: result?.ms ?? Infinity, leader: result?.ops > 1,
      cells: [statsCell(name, { title: name }), ...cells],
    };
  };
  modal({ title: L('Teste de paralelo das APIs'), wide: true, editor: {
    type: 'modelStats', wide: true, closeLabel: L('Fechar'),
    description: L('Cada API recebe a mesma tarefa com 5 partes independentes (ler 3 arquivos, procurar TODO no projeto, pesquisar na web). Conta quantas ela pediu já na primeira resposta; nada é executado. 5 de 5 = aproveita o paralelo ao máximo.'),
    headers: [[L('API')], [L('Partes no 1º passo')], [L('Chamadas')], [L('Lote de leitura')], [L('Tempo')]],
    rows: apis.map((provider) => rowFor(provider)), order: (a, b) => b.ops - a.ops || a.ms - b.ms,
    load(update, signal) {
      return Promise.all(apis.map(async (provider) => update(rowFor(provider, await parTestOne(provider, signal)))));
    },
  } });
}

// Teste isolado: nenhum histórico, arquivo ou ferramenta do usuário entra no pedido.
function runContextTest() {
  const model = convModel(cur());
  const provider = mainApiForChat(cur());
  if (!provider && (model?.model?.startsWith('remote:') || (model && model.id !== S.models.active))) {
    toast(L('Ative o modelo escolhido antes do teste.'), 'err');
    return;
  }
  const codes = Array.from({ length: 3 }, () => crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0'));
  const filler = 'status=ok\n'.repeat(120);
  const log = codes.map(code => 'ID=' + code).join('\n' + filler);
  const variants = [[L('Completo'), log], [L('Encurtado'), shortenOldResult(log)]];
  const row = (id, cells) => ({ id, cells: [statsCell(id), ...cells] });
  modal({ title: L('Teste A/B de contexto'), wide: true, editor: {
    type: 'modelStats', wide: true, closeLabel: L('Fechar'),
    description: L('Modelo: {0}. Três códigos fictícios ficam no início, meio e fim de um resultado. O corte remove o do meio. Compare quantos chegaram ao modelo e quantos ele devolveu. O cache pode afetar o tempo.', provider ? apiLabel(provider) : model?.name || L('Modelo local')),
    headers: [[L('Contexto')], [L('Códigos enviados')], [L('Códigos recuperados')], [L('Tempo')]],
    rows: variants.map(([id]) => row(id, [statsCell(L('testando...'), { span: 3 })])),
    async load(update, signal) {
      for (const [id, text] of variants) {
        if (signal.aborted) return;
        const messages = [{ role: 'user', content: L('Liste apenas os valores de ID encontrados no registro abaixo, um por linha.') + '\n\n' + text }];
        const m = { content: '', reasoning: '', tool_calls: [] };
        const start = performance.now();
        const options = { _fixed: true, max_tokens: 1024 };
        try {
          if (provider) await streamApi(messages, [], m, signal, null, { ...options, _p: provider.id });
          else await streamRaw(messages, [], m, signal, null, options);
          const answer = splitThink(m.content).text.toLowerCase();
          const sent = codes.filter(code => text.includes(code));
          const found = sent.filter(code => answer.includes(code));
          update(row(id, [statsCell(sent.length + '/3'), statsCell(found.length + '/3'), statsCell(fmtMs(performance.now() - start))]));
        } catch (e) {
          update(row(id, [statsCell(e.message || String(e), { span: 3, class: 'bad' })]));
        }
      }
    },
  } });
}
