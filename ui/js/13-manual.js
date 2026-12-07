/* llama studio - o studio aprende com o uso:
   (1) manual do projeto: itens curtos e duráveis (como rodar, onde fica, armadilhas, preferências, ambiente) que
       crescem por pequenas edições depois de cada tarefa (nunca reescritos de uma vez, para não perder detalhe) e
       entram no contexto do agente e dos trabalhadores;
   (2) estudo ocioso: com o PC parado, uma API de fundo estuda o projeto aberto e preenche o manual;
   (3) planos reaproveitados: meta ou coordenação concluída guarda o plano; um objetivo parecido começa dele;
   (4) passagem de bastão: numa meta longa, entre rodadas, a conversa troca o histórico por um resumo de estado e
       continua com contexto limpo (mais barato e com menos erro do que carregar centenas de milhares de tokens). */
'use strict';

const PB_SECS = { rodar: 'Como rodar', estrutura: 'Onde fica cada coisa', armadilhas: 'Armadilhas', preferencias: 'Preferências', ambiente: 'Ambiente e APIs' };
const PB_MAX = 60;

function pbKey(conv) {
  const p = conv?.projectId;
  if (p) return 'pb-' + p;
  const ws = String((conv ? wsOf(conv) : '') || S.ws?.path || '').toLowerCase().replace(/[\\/]+$/, '');
  return ws ? 'pb-w' + (strHash(ws) >>> 0).toString(36) : '';
}
function pbGet(key) { return key ? store.get(key, null) || { items: [] } : { items: [] }; }
function pbPut(key, pb) { if (key) { pb.at = Date.now(); store.set(key, pb); } }

/** O manual no prompt (congelado por conversa, como os outros textos do sistema, para não estragar o cache). */
function manualNote(conv) {
  if (S.settings.manual === false) return '';
  const pb = pbGet(pbKey(conv));
  if (!pb.items.length) return '';
  let out = L('# Manual do projeto (aprendido em tarefas anteriores; se algo parecer desatualizado, confira antes de confiar)');
  for (const [k, label] of Object.entries(PB_SECS)) {
    const its = pb.items.filter((x) => x.sec === k);
    if (its.length) out += `\n## ${L(label)}\n` + its.map((x) => '- ' + x.text).join('\n');
  }
  return clipText(out, 3500);
}

let PB_SYS;
localizeData(() => {
  PB_SYS = L('Você mantém o MANUAL de um projeto: itens curtos e duráveis que ajudam um agente de IA a trabalhar nele no futuro. ')
    + L('Seções: rodar (como compilar, testar, executar: comandos exatos), estrutura (onde fica cada coisa: caminhos), armadilhas (o que deu errado e como evitar), preferencias (o que o usuário quer ou não quer), ambiente (ferramentas, APIs, sistema). ')
    + L('Leia o manual atual e o registro de uma tarefa e proponha no máximo 6 mudanças pequenas: adicionar um fato novo, corrigir um item que se mostrou errado ou apagar um que não vale mais. ')
    + L('Só fatos verificados no registro e úteis em outras tarefas; nada sobre o andamento desta tarefa, nada óbvio, nada inventado. Prefira corrigir um item a criar outro parecido. Se não houver nada que valha, devolva ops vazio. ')
    + L('Responda só com JSON: {"ops":[{"op":"add","sec":"rodar","text":"..."},{"op":"edit","id":"a1","text":"..."},{"op":"del","id":"b2"}]}');
});

/** Por que o último manualLearn não gravou nada (para o estudo manual poder dizer). */
let PB_WHY = '';

/** Aprende: pequenas edições no manual a partir de um registro (tarefa, meta, estudo).
 *  `apiId`: a API a usar (o estudo passa a mesma que estudou; antes ele estudava com a dos exploradores e
 *  depois desistia calado aqui, porque só procurava a de fundo). */
async function manualLearn(conv, record, why, apiId) {
  PB_WHY = '';
  const key = pbKey(conv);
  if (!key || S.settings.manual === false) { PB_WHY = L('o manual está desligado ou não há pasta'); return 0; }
  const p = apiId || apiFor('background') || apiForAll('explorer').find((id) => !apiCooled(id)) || mainApiForChat(conv)?.id;
  if (!p) { PB_WHY = L('nenhuma API para escrever o manual'); return 0; }
  const pb = pbGet(key);
  const cur = pb.items.map((x) => `[${x.id}] (${x.sec}) ${x.text}`).join('\n') || L('(vazio)');
  const m = { content: '', reasoning: '', tool_calls: [] };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 90000);
  try {
    await streamApi([{ role: 'system', content: PB_SYS }, { role: 'user', content: L('MANUAL ATUAL:\n{0}\n\nREGISTRO ({1}):\n{2}', cur, why, clipText(record, 14000)) }], [], m, ac.signal, () => {}, { _p: p, temperature: 0, max_tokens: 2500, _bg: true, _think: 'off', _timeout: 85000 });
  } catch (e) { PB_WHY = L('a API falhou: {0}', String(e?.message || e).slice(0, 160)); return 0; } finally { clearTimeout(timer); }
  // o JSON pode vir no texto, num bloco ```json, ou (modelo que só "pensou") no raciocínio
  const pickJson = (t) => {
    const txt = String(splitThink(t || '').text || '').replace(/```(?:json)?/gi, '');
    const a = txt.indexOf('{'), b = txt.lastIndexOf('}');
    if (a < 0 || b <= a) return null;
    try { return JSON.parse(txt.slice(a, b + 1)); } catch { return null; }
  };
  const j = pickJson(m.content) || pickJson(m.reasoning);
  if (!j) { PB_WHY = m.content || m.reasoning ? L('a resposta da API não veio no formato esperado') : L('a API respondeu vazio'); return 0; }
  let n = 0;
  const fresh = pbGet(key); // pode ter mudado enquanto pensava
  for (const op of (Array.isArray(j?.ops) ? j.ops : []).slice(0, 6)) {
    const text = String(op.text || '').trim().slice(0, 300);
    if (op.op === 'add' && text && PB_SECS[op.sec] && !fresh.items.some((x) => x.text.toLowerCase() === text.toLowerCase())) {
      fresh.items.push({ id: Math.random().toString(36).slice(2, 6), sec: op.sec, text, at: Date.now(), src: why }); n++;
    } else if (op.op === 'edit' && text) {
      const it = fresh.items.find((x) => x.id === op.id); if (it && !it.pinned) { it.text = text; it.at = Date.now(); n++; }
    } else if (op.op === 'del') {
      const i = fresh.items.findIndex((x) => x.id === op.id && !x.pinned); if (i >= 0) { fresh.items.splice(i, 1); n++; }
    }
  }
  // o mais velho e menos usado sai quando passa do limite
  if (fresh.items.length > PB_MAX) fresh.items.splice(0, fresh.items.length - PB_MAX);
  if (n) pbPut(key, fresh);
  else if (!PB_WHY) PB_WHY = L('o modelo não achou nada novo para o manual');
  return n;
}

/** Fim de uma resposta comum: aprende quando a tarefa teve trabalho de verdade (ou erros), no máximo a cada 20 min. */
function manualAfterTurn(conv) {
  if (EXECUTOR && !conv.goal) return;
  if (S.settings.manual === false || S.settings.manualLearn === false || conv.goal?.status === 'active') return;
  if (Date.now() - (conv._pbAt || 0) < 20 * 60000) return;
  let lu = conv.messages.length - 1;
  while (lu > 0 && !(conv.messages[lu].role === 'user' && !conv.messages[lu].hidden)) lu--;
  const turn = conv.messages.slice(lu);
  const tools = turn.filter((m) => m.role === 'tool').length;
  const errs = turn.filter((m) => (m.role === 'tool' && m.isError) || m.role === 'error').length;
  if (tools < 6 && errs < 2) return;
  conv._pbAt = Date.now();
  manualLearn(conv, transcriptOf({ messages: turn }, 12000), L('uma tarefa')).then((n) => { if (n && !EXECUTOR) toast(L('Manual do projeto: {0} item(ns) aprendido(s) nesta tarefa.', n)); }).catch(() => {});
}

/** Fim de meta ou coordenação: aprende com a meta inteira. */
function manualAfterGoal(conv) {
  if (S.settings.manual === false || S.settings.manualLearn === false) return;
  manualLearn(conv, transcriptOf(conv, 16000), L('uma meta')).catch(() => {});
}

/* ---------------------------------------------------------------- janela do manual */
function manualDialog(conv) {
  const key = pbKey(conv || cur());
  if (!key) { toast(L('Abra uma pasta de projeto primeiro.'), 'err'); return; }
  const sections = Object.entries(PB_SECS).map(([id, label]) => [id, L(label)]);
  const state = window.StudioChat.settingsItem({ groups: [], lastStudy: '' });
  const refresh = () => {
    const manual = pbGet(key);
    state.groups = sections.map(([id, title]) => ({ id, title, items: manual.items.filter((entry) => entry.sec === id) }));
    state.lastStudy = manual.studied ? L('Último estudo do projeto: {0}', fmtStamp(manual.studied)) : L('O projeto ainda não foi estudado.');
  };
  const change = (update) => {
    const manual = pbGet(key);
    update(manual);
    pbPut(key, manual);
    refresh();
  };
  refresh();
  modal({
    title: L('Manual do projeto'), wide: true,
    editor: {
      type: 'manual', state, sections,
      labels: {
        description: L('O agente lê este manual no começo de cada conversa deste projeto. Ele cresce sozinho depois de tarefas e metas (pequenas correções, nunca reescrito de uma vez) e quando o studio estuda o projeto com o PC parado. Itens fixados não são mudados por ele.'),
        edit: (section) => L('Editar item de {0}', section), section: L('Seção'), newItem: L('Novo item'),
        example: L('Novo item, ex.: o build é .\\build.ps1, não cargo build'),
        pin: L('Fixar'), pinned: L('Fixado: o studio não muda'), remove: L('Apagar'),
        add: L('Adicionar'), study: L('Estudar o projeto agora'), close: L('Fechar'),
      },
      icons: { study: svg('search'), pin: svg('pin'), remove: svg('x') },
      add(sec, text) { change((manual) => manual.items.push({ id: uid(), sec, text, at: Date.now(), pinned: true, src: L('você') })); },
      edit(id, input) {
        const manual = pbGet(key), entry = manual.items.find((item) => item.id === id);
        if (!entry) return;
        const text = input.value.trim();
        input.value = text || entry.text;
        if (!text || entry.text === text) return;
        Object.assign(entry, { text, at: Date.now() });
        pbPut(key, manual);
        refresh();
      },
      toggle(id) { change((manual) => { const entry = manual.items.find((item) => item.id === id); if (entry) entry.pinned = !entry.pinned; }); },
      remove(id) { change((manual) => { manual.items = manual.items.filter((entry) => entry.id !== id); }); },
      study: () => studyProject(conv || cur(), true),
    },
  });
}

/* ---------------------------------------------------------------- estudo com o PC parado */
let lastAct = Date.now();
let studying = null;
for (const ev of ['keydown', 'mousedown', 'wheel', 'touchstart']) addEventListener(ev, () => { lastAct = Date.now(); if (studying && !studying.manual) studying.ac.abort(); }, { passive: true, capture: true });

let STUDY_TASK;
localizeData(() => {
  STUDY_TASK = L('Estude este projeto para montar um manual que ajude outros agentes a trabalhar nele. Descubra, com poucas leituras (comece pela raiz, README, arquivos de build e configuração): como compilar, testar e executar (comandos exatos e de onde rodar); a estrutura principal (o que fica em cada pasta, onde está a entrada do programa); dependências e ferramentas exigidas; armadilhas visíveis (avisos no README, scripts especiais, coisas geradas que não se edita). Não leia código a fundo. Relate só fatos que você viu, com caminhos.');
});

async function studyProject(conv, manual = false) {
  if (studying) { if (manual) toast(L('Já estou estudando um projeto.')); return; }
  const ws = (conv && wsOf(conv)) || S.ws?.path;
  const key = pbKey(conv || { projectId: null });
  if (!ws || !key) { if (manual) toast(L('Abra uma pasta de projeto primeiro.'), 'err'); return; }
  const apiId = apiForAll('explorer').find((id) => !apiCooled(id)) || apiFor('background');
  if (!apiId) { if (manual) toast(L('O estudo usa uma API de fundo ou da equipe de exploradores; nenhuma está configurada.'), 'err'); return; }
  const ac = new AbortController();
  // cartão em Processos: o estudo passa a ter onde ser visto e parado — antes rodava numa
  // conversa falsa, sem mensagem em lugar nenhum, e um pedido de permissão dele não tinha
  // onde aparecer. Leitura só dentro do projeto: caminho fora vira "pular", nunca pergunta.
  const entry = { id: 'estudo-' + uid(), title: L('Estudo do projeto: {0}', basename(ws)), startedAt: Date.now(), state: 'running', ac, manual, tmsg: {} };
  (S.studies ||= []).push(entry);
  studying = { ac, manual, entry };
  const fake = { id: 'estudo', messages: [], ws, projectId: conv?.projectId || null, title: L('Estudo do projeto') };
  const tctx = { signal: ac.signal, conv: fake, refs: [], groups: ['read'], allGroups: ['read'], ctxText: '', ws, mcp: [], noAskOutside: true };
  if (manual) toast(L('Estudando o projeto em segundo plano — acompanhe em Processos.'));
  drawProcsBadge();
  try {
    const r = await runExplorer({ task: STUDY_TASK, maxSteps: 14 }, tctx, entry.tmsg, apiId);
    if (ac.signal.aborted) return;
    if (r.isError || !String(r.content || '').trim()) {
      if (manual) toast(L('O estudo não terminou: {0}', clipText(String(r.content || L('o explorador não devolveu relatório')), 200)), 'err');
      return;
    }
    const pb = pbGet(key); pb.studied = Date.now(); pbPut(key, pb);
    const n = await manualLearn(conv || fake, r.content, L('estudo do projeto'), apiId);
    if (n) toast(L('Estudei o projeto: {0} item(ns) no manual.', n));
    else if (manual) toast(L('Estudei o projeto, mas nada entrou no manual: {0}.', PB_WHY), PB_WHY === L('o modelo não achou nada novo para o manual') ? '' : 'err');
  } catch (e) { if (manual && !ac.signal.aborted) toast(L('O estudo falhou: {0}', String(e?.message || e)), 'err'); }
  finally { studying = null; entry.state = 'done'; S.studies = (S.studies || []).filter((s) => s !== entry); drawProcsBadge(); }
}

// a cada minuto: 10 min sem você mexer, nada rodando e o projeto sem estudo há um dia → estuda
setInterval(() => {
  if (EXECUTOR || S.settings.idleStudy === false || S.settings.manual === false || studying) return;
  if (Date.now() - lastAct < 10 * 60000) return;
  if (S.convs.some((c) => running(c) || c.bg)) return;
  const c = cur();
  const key = pbKey(c);
  const pb = pbGet(key);
  if (!key || Date.now() - (pb.studied || 0) < 24 * 3600000) return;
  studyProject(c, false);
}, 60000);

/* ---------------------------------------------------------------- planos reaproveitados */
const PLAN_STOP = new Set('para como com sem uma umas uns que dos das nos nas pelo pela este esta isso aquele fazer faça criar crie quero preciso todo toda todos todas mais muito the and for with from this that make'.split(' '));
function planKw(t) { return new Set(fold(String(t)).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !PLAN_STOP.has(w))); }

/** Meta concluída: guarda o plano que deu certo. */
function planSave(conv) {
  const g = conv.goal;
  if (!g?.text) return;
  const steps = conv.coord?.tasks?.length
    ? conv.coord.tasks.filter((t) => t.status === 'feita').map((t) => `${t.role}: ${t.title}${t.detail ? ' — ' + clipText(t.detail.replace(/\s+/g, ' '), 160) : ''}`)
    : (conv.todos || []).filter((t) => t.status === 'done').map((t) => t.text);
  if (steps.length < 2) return;
  const lib = store.get('plansLib', []);
  lib.push({ text: g.text, steps: steps.slice(0, 25), coord: !!conv.coord, at: Date.now(), key: pbKey(conv), rounds: g.round + 1 });
  store.set('plansLib', lib.slice(-60));
}

/** Objetivo parecido com um já concluído? Devolve a dica com o plano (ou ''). */
function planHint(conv, text) {
  if (S.settings.planReuse === false) return '';
  const kw = planKw(text);
  if (kw.size < 2) return '';
  const key = pbKey(conv);
  let best = null; let bs = 0;
  for (const p of store.get('plansLib', [])) {
    const pk = planKw(p.text);
    const inter = [...kw].filter((w) => pk.has(w)).length;
    const score = inter / (kw.size + pk.size - inter) + (p.key === key ? 0.1 : 0);
    if (score > bs) { bs = score; best = p; }
  }
  if (!best || bs < 0.3) return '';
  return L('Um objetivo parecido já foi concluído antes ("{0}", {1}, em {2} rodada(s)). O plano que deu certo:\n{3}\nUse como ponto de partida e adapte ao pedido atual; não copie o que não se aplica.', best.text, fmtStamp(best.at), best.rounds || 1, best.steps.map((s, i) => `${i + 1}. ${s}`).join('\n'));
}

/* ---------------------------------------------------------------- passagem de bastão nas metas longas */
let HANDOFF_PROMPT;
localizeData(() => {
  HANDOFF_PROMPT = L('Você prepara a passagem de bastão de uma tarefa longa: um agente novo, sem nenhum histórico, vai continuar a partir do seu texto. ')
    + L('Escreva em português, em tópicos: objetivo e critério de pronto; o que já está feito e verificado (com caminhos e comandos exatos); decisões tomadas e por quê; o estado atual (o que funciona, o que está quebrado, erros exatos); arquivos e pastas importantes; o que tentar a seguir, em ordem; o que NÃO repetir (o que já falhou). ')
    + L('Copie EXATOS nomes, caminhos, offsets, valores, mensagens de erro e comandos. Não invente nada. Seja completo nos fatos e breve no texto.');
});

/** Entre rodadas de uma meta: contexto grande demais → resume o estado e continua limpo. */
async function goalHandoff(conv) {
  if (S.settings.goalFresh === false) return false;
  const used = conv.ctx?.tokens || 0;
  const lim = Math.min(Number(S.settings.goalFreshTokens) || 120000, (ctxLimit(conv) || 262144) * 0.5);
  if (used < lim) return false;
  try {
    const ok = await maybeCompact(conv, '', [], new AbortController().signal, true, { handoff: true });
    if (!ok) return false;
    conv.factsNote = undefined; conv.manualNote = undefined; // o cache já foi: o manual entra atualizado
    conv.messages.push({ role: 'notice', icon: 'archive', content: L('Contexto renovado entre rodadas: {0} mil tokens viraram um resumo de estado, e a meta continua com contexto limpo (as mensagens antigas seguem na conversa e podem ser consultadas).', Math.round(used / 1000)) });
    saveConvs();
    return true;
  } catch { return false; }
}
