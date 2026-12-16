/* llama studio - Mesa Redonda (Fases 1-5)
   A Mesa usa a mesma conversa, as mesmas permissões e a fila do Studio. */
'use strict';

let mesaApp = null;
let mesaTimer = null;
const mesaDrafts = new Map();
const mesaSecrets = /(?:sk-|nvapi-|gh[pousr]_|github_pat_|AIza|xox[baprs]-)[\w.-]{12,}|(?:bearer\s+|(?:api[_ -]?key|token|chave)\s*[:=]\s*["']?)[\w.=-]{12,}/gi;
function mesaClean(text) { return text.replace(mesaSecrets, L('[chave removida]')); }
function mesaDraft(text) {
  if (text) mesaDrafts.set(S.curId, mesaClean(text));
  else mesaDrafts.delete(S.curId);
}
function unmountMesa() {
  clearInterval(mesaTimer);
  mesaTimer = null;
  mesaApp?.unmount();
  mesaApp = null;
}
// Preserve the selected agent ID even when names contain spaces or coincide.
function mesaParts(text, selected = []) {
  const parts = [];
  let start = 0;
  for (const match of text.matchAll(/(^|\s)@/gu)) {
    const i = match.index + match[1].length;
    if (i < start) continue;
    const agent = selected.find(a => {
      const end = i + a.name.length + 1;
      return text.startsWith(a.name, i+1) && (end === text.length || /[\s,:;.!?]/.test(text[end]));
    });
    if (!agent) continue;
    if (i > start) parts.push({ t:'text', v:text.slice(start,i) });
    parts.push({ t:'pill', kind:'agent', id:agent.id, name:agent.name });
    start = i + agent.name.length + 1;
  }
  if (start < text.length) parts.push({ t:'text', v:text.slice(start) });
  return parts;
}
function mesaSend(text, selected = [], tool = null) {
  if (!text.trim() || text !== mesaClean(text)) return false;
  const parts = mesaParts(text, selected);
  if (tool) parts.unshift({ t:'pill', kind:tool.kind, id:tool.id, name:tool.name }, { t:'text', v:' ' });
  const source = { parts, accepted:false };
  send(false, source).catch(error => toast(error.message, 'err'));
  mesaApp?.refresh();
  return source.accepted;
}
let mesaRunSince = 0;
let mesaLastApplied = null;

function mesaModel() {
  const c = cur();
  const panel = typeof agentsPanelModel === 'function' ? agentsPanelModel() : null;
  const rows = panel?.rows || [];
  const agents = rows.map((r) => ({
    id: r.id,
    name: r.name,
    role: r.profile || L('agente'),
    stateLabel: r.waiting ? L('esperando você') : r.stateLabel,
    waiting: !!r.waiting,
    live: !!r.live,
    task: r.task || '',
  }));
  const lastAssistant = c?.messages?.findLast((m) => m.role === 'assistant' && String(m.content || '').trim());
  const resultText = lastAssistant
    ? (typeof splitThink === 'function' ? splitThink(String(lastAssistant.content)).text : String(lastAssistant.content)).trim()
    : '';
  const pending = new Set([...rows.filter(r => r.waiting).map(r => r.id), ...(S.waiting || [])]);
  const waiting = pending.size;
  const runningCount = rows.filter((r) => r.live).length + (c && running(c) ? 1 : 0);
  const postits = [];
  const meta = typeof metaOf === 'function' && c ? metaOf(c) : null;
  if (meta?.text) postits.push(meta.text);
  const isRunning = !!(c && running(c));
  if (isRunning && !mesaRunSince) mesaRunSince = Date.now();
  if (!isRunning) mesaRunSince = 0;
  let costToday = 0, apiFails = 0;
  const all = store.get('apiUse2', null);
  if (all?.day === new Date().toISOString().slice(0, 10)) {
    for (const u of Object.values(all.by || {})) {
      costToday += Number(u.tokens) || 0;
      apiFails += Number(u.fails) || 0;
    }
  }
  const mentionables = (typeof mentionItems === 'function' ? mentionItems('') : [])
    .filter((it) => it.kind === 'agent').map((it) => ({ id: it.id, name: it.name, desc: it.desc || '' }));
  return {
    title: c?.title || L('Mesa'),
    mentionables,
    progress: {
      running: isRunning,
      since: mesaRunSince,
      costLabel: costToday ? L('{0} tokens hoje', costToday.toLocaleString(LOCALE)) : '',
    },
    apiNotice: apiFails ? L('Falhas de API hoje: {0}. Confira o provedor em Configurações.', apiFails) : '',
    quickReplies: !isRunning && /\?\s*$/.test(resultText) ? [L('Sim'), L('Não')] : [],
    agents,
    result: {
      title: c?.title || L('O que vamos fazer hoje?'),
      text: resultText.slice(0, 900),
    },
    cards: (S.refs || []).map((r) => r.name || r.path || '').filter(Boolean).slice(0, 6),
    postits: postits.slice(0, 3),
    live: {
      waiting,
      waitingLabel: L('{0} esperando você', waiting),
      running: runningCount,
      runningLabel: L('{0} trabalhando', runningCount),
      robots: (S.bots || []).filter((b) => b.on !== false).length,
      robotsLabel: L('{0} robôs ativos', (S.bots || []).filter((b) => b.on !== false).length),
      waitingItems: [...pending].map(id => ({ id, name:rows.find(r => r.id === id)?.name ||
        S.convs.find(x => x.id === id)?.title || L('Conversa') })),
      runningItems: rows.filter((r) => r.live).map((r) => ({ id: r.id, name: r.name, stateLabel: r.stateLabel })),
    },
    draft: mesaDrafts.get(S.curId) || '',
    providers: (S.info?.apis || []).filter(a => !a.hasKey && !a.rotate && !a.keys)
      .map(a => ({ id:a.id, name:a.name || a.id, base:a.base })),
    backstage: {
      convs: (S.convs || []).filter((x) => x.messages?.length)
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 30)
        .map((x) => ({ id: x.id, title: String(x.title || L('Conversa')).slice(0, 70) })),
      rules: memFor(c).map((m) => ({ id: m.id, text: m.text })),
      costLabel: costToday ? L('{0} tokens hoje', costToday.toLocaleString(LOCALE)) : '',
      settings: {
        approval: S.settings.approval || 'writes',
        maxSteps: S.settings.maxSteps || 40,
        memory: S.settings.memory !== false,
      },
    },
  };
}

function renderMesa() {
  const host = $('#mesa-page');
  if (!host) return;
  unmountMesa();
  mesaApp = window.StudioChat.mountMesa(host, {
    model: mesaModel,
    labels: liveLabels(() => ({
      back: L('Studio clássico'),
      agent: L('agente'),
      emptySeat: L('lugar vago'),
      emptyResult: L('Fale com a mesa para começar. O resultado aparece aqui no centro.'),
      pointHint: L('Apontar: falar sobre este resultado'),
      changing: L('mudando'),
      clearAnchor: L('Limpar apontamento'),
      nothingWaiting: L('Nada esperando você'),
      placeholder: L('Fale com a mesa…'),
      send: L('Enviar'),
      you: L('Você'),
      youInitial: L('V'),
      extraTitle: L('Mais agentes na conversa'),
      stop: L('Parar'),
      callAgent: L('Chamar agente'),
      workingFor: L('trabalhando há {0}s'),
      whatChanges: L('O que muda'), scope: L('Escopo'), duration: L('Duração'),
      costPermission: L('Custo/permissão'), confirm: L('Confirmar'), cancel: L('Cancelar'),
      undo: L('Desfazer'), close: L('Fechar'),
      keyDetected: L('Possível chave de API. Envio bloqueado. Remova a chave ou configure o provedor.'),
      removeKeys: L('Remover chaves'), settings: L('Configurações'),
      keyError: L('Não foi possível salvar a chave.'),
      chooseProvider: L('Escolha um provedor sem chave'), saveKey: L('Guardar esta chave no provedor selecionado?'),
      backstage: L('Bastidor'), search: L('Buscar conversas e regras…'),
      history: L('Histórico'), rules: L('Regras'), forget: L('Esquecer'),
      inherited: L('Padrões globais do Studio'),
      approval: L('Aprovação'), approvalWrites: L('Pedir para escrever'),
      approvalAll: L('Pedir sempre'), approvalNone: L('Não pedir'),
      maxSteps: L('Passos máximos'), memory: L('Memória'),
      resolve: L('Resolver'),
    })),
    actions: {
      back: () => setView('chat'),
      // Fase 3: configurar falando. Interpretar é determinístico e local;
      // nada executa sem o cartão de consequência ser confirmado.
      interpret: (text) => mesaInterpret(text),
      apply: (card) => mesaApply(card),
      undo: (card) => mesaUndo(card),
      openConv: (conv) => { selectConv(conv.id); },
      forgetRule: rule => {
        S.memory = S.memory.filter(m => m.id !== rule.id);
        mesaSaveMemory();
        mesaApp?.refresh();
      },
      setSetting: (key, value) => {
        if (key === 'maxSteps' && (!Number.isInteger(value) || value < 1 || value > 200)) return;
        if (key === 'approval' && !['never','writes','all'].includes(value)) return;
        if (!['maxSteps','approval','memory'].includes(key)) return;
        S.settings[key] = value;
        store.set('settings', S.settings);
        updatePickers();
        mesaApp?.refresh();
      },
      secrets: text => text.match(mesaSecrets) || [],
      clean: mesaClean,
      configure: () => openSettings('api'),
      saveKey: mesaSaveKey,
      draft: mesaDraft,
      send: mesaSend,
      stop: () => { if (typeof stop === 'function') stop(cur()); },
      openAgent: (agent) => {
        const row = (typeof agentsPanelModel === 'function' ? agentsPanelModel() : null)?.rows
          ?.find((r) => r.id === agent.id);
        if (row?.open) row.open();
        else if (S.convs.some(c => c.id === agent.id)) selectConv(agent.id);
      },
    },
  });
  // estado vivo sem backend novo: relê o modelo enquanto a Mesa está aberta
  clearInterval(mesaTimer);
  mesaTimer = setInterval(() => {
    if (S.view !== 'mesa') { clearInterval(mesaTimer); mesaTimer = null; return; }
    mesaApp?.refresh();
  }, 1500);
}

/* ---- Fase 3: intenções faladas -> cartão de consequência -> ação real ---- */
function mesaInterpret(text) {
  if (!text || mesaClean(text) !== text) return null;
  const action = mesaIntent(text);
  return action && { ...action, convId:S.curId };
}
function mesaIntent(text) {
  const t = String(text || '').trim();
  const low = t.toLowerCase();
  if (/^(não era isso|nao era isso|desfazer|desfaz|cancela isso)[.!]?$/i.test(low) && mesaLastApplied && mesaLastApplied.convId === S.curId) {
    return { kind: 'undo-last', target:mesaLastApplied.undoId, title: L('Desfazer o último cartão'), change: mesaLastApplied.change || mesaLastApplied.title,
      scope: L('Só o que o último cartão fez'), duration: L('Agora'), cost: L('Sem custo') };
  }
  const floor = value => {
    const match = /pre[çc]o m[íi]nimo\s*(?:de\s*)?r?\$?\s*(\d+(?:[.,]\d+)?)/i.exec(value);
    return match ? Number(match[1].replace(',', '.')) : null;
  };
  const price = floor(low);
  if (price !== null && /^(regra|lembre|lembra|sempre|nunca|pre[çc]o m[íi]nimo)\b/.test(low)) {
    const clash = S.memory.find(m => m.scope === 'global' && floor(m.text) !== null && floor(m.text) !== price);
    if (clash) return { kind: 'rule-conflict', title: L('Regra em conflito'),
      change: L('Já existe: "{0}". Trocar por: "{1}"?', clash.text, t),
      scope: L('Todas as conversas (memória do Studio)'), duration: L('Até você mandar esquecer'),
      cost: L('Sem custo'), text: t, clashId: clash.id };
  }
  if (/^(?:toda manhã|todo dia|toda semana|a cada \d+\s*horas?|agende|agendar|cri(?:a|ar|e) (?:uma? )?(?:tarefa|robô)|robô que)(?:\s|$)/.test(low)) {
    const hours = low.match(/a cada (\d+)\s*horas?/);
    const at = low.match(/(?:às|as)\s*(\d{1,2})(?:[:h](\d{2})?)?\b/);
    if ((hours && !(Number(hours[1]) >= 1 && Number(hours[1]) <= 720)) ||
        (at && (+at[1] > 23 || +at[2] > 59))) return { kind:'invalid', title:L('Agendamento inválido. Confira o horário e o intervalo.') };
    const time = at ? at[1].padStart(2,'0') + ':' + (at[2] || '00') : /manhã|semana/.test(low) ? '08:00' : '09:00';
    const weekday = ['domingo','segunda','terça','quarta','quinta','sexta','sábado'].findIndex(d => low.includes(d));
    const date = new Date();
    if (/\bamanhã/.test(low)) date.setDate(date.getDate()+1);
    const [hh,mm] = time.split(':').map(Number);
    date.setHours(hh,mm,0,0);
    const recurring = hours || /toda semana|toda manhã|todo dia|diariamente/.test(low);
    if (!recurring && (!at || date.getTime() <= Date.now()))
      return { kind:'invalid', title:L('Agendamento inválido. Confira o horário e o intervalo.') };
    const when = !recurring ? { kind:'once', at:date.getTime() } : hours ? { kind:'hours', every:Number(hours[1]) }
      : /toda semana/.test(low) ? { kind:'weekly', days:[weekday < 0 ? 1 : weekday], time }
      : { kind:'daily', time };
    return { kind: 'task', title: L('Criar tarefa agendada'), change: t,
      scope: L('Enquanto o Studio estiver em execução'),
      duration: describeWhen(when), cost: L('Usa o modelo padrão a cada execução'), when, text: t };
  }
  const tool = [
    ...S.mcp.filter(x => x.status === 'connected').map(x => ({ kind:'mcp', name:x.name, id:x.name })),
    ...S.skills.map(x => ({ kind:'skill', name:x.name, id:x.id })),
  ].filter(x => x.name && low.includes(x.name.toLowerCase())).sort((a,b) => b.name.length - a.name.length)[0];
  if (tool && /^(?:ligue|liga|ative|ativa|use|usa|conecta|conecte|habilita|habilite)\s/.test(low)) {
    return { kind:'tool', title:L('Solicitar uso de {0}',tool.name), change:t,
      scope:L('Só esta conversa'), duration:L('Nesta mensagem'),
      cost:L('Permissões atuais do Studio, sem ampliar'), tool, text:t };
  }
  if (/^(regra|lembra|lembre|nunca|sempre|preço mínimo|preco minimo)\b/.test(low)) {
    return { kind: 'rule', title: L('Guardar regra'), change: t,
      scope: L('Todas as conversas (memória do Studio)'), duration: L('Até você mandar esquecer'),
      cost: L('Sem custo; entra no contexto das conversas'), text: t };
  }
  return null;
}
function mesaSaveMemory() {
  for (const conv of S.convs) delete conv.memNote;
  saveMemory();
}

async function mesaSaveKey(id, base, key) {
  const provider = apiById(id);
  if (!provider || provider.base !== base || provider.hasKey || provider.rotate || provider.keys ||
      !/^(?:nvapi-|sk-|AIza)[\w.-]{12,}$/.test(key)) return false;
  try {
    await api('/api/config', { apiProvider: { id, key } });
    S.info = observeState(await api('/api/state'));
    mesaApp?.refresh();
    return !!apiById(id)?.hasKey;
  } catch {
    return false;
  }
}

function mesaChanged() {
  toast(L('A ação mudou. Revise o pedido novamente.'), 'err');
  return null;
}
function mesaApply(card) {
  if (!card || card.kind === 'invalid' || card.done || card.convId !== S.curId) return mesaChanged();
  if (card.kind === 'undo-last') {
    if (mesaLastApplied?.undoId !== card.target || !mesaUndo(mesaLastApplied)) return null;
    return { ...card, done: true };
  }
  const current = mesaInterpret(card.text);
  if (!current || JSON.stringify(current) !== JSON.stringify(card)) return mesaChanged();
  if (card.kind === 'tool') {
    if (!mesaSend(card.text, [], card.tool)) return null;
    return { ...card, done:true };
  }
  const id = 'mesa-' + uid();
  const done = { ...card, done:true, undoId:id };
  if (card.kind === 'rule' || card.kind === 'rule-conflict') {
    const entry = { id, text:card.text, scope:'global', ts:Date.now(), conv:S.curId };
    if (card.clashId) {
      const index = S.memory.findIndex(m => m.id === card.clashId && m.scope === 'global');
      if (index < 0) return mesaChanged();
      done.previous = S.memory[index];
      S.memory.splice(index, 1, entry);
    } else S.memory.push(entry);
    mesaSaveMemory();
  } else if (card.kind === 'task') {
    putSchedule({ id, name:card.text.slice(0,60), prompt:card.text, on:true,
      created:Date.now(), when:{ ...card.when, ...(card.when.days ? { days:[...card.when.days] } : {}) }, reuse:false });
  } else return mesaChanged();
  mesaLastApplied = done;
  mesaApp?.refresh();
  return done;
}
function mesaUndo(card) {
  const last = mesaLastApplied;
  if (!last || last.convId !== S.curId || last.undoId !== card?.undoId) return mesaChanged();
  if (last.kind === 'task') {
    const item = S.schedules.find(x => x.id === last.undoId);
    if (!item || item.prompt !== last.text || JSON.stringify(item.when) !== JSON.stringify(last.when)) return mesaChanged();
    S.schedules = S.schedules.filter(x => x.id !== last.undoId);
    saveSchedules();
  } else {
    const index = S.memory.findIndex(m => m.id === last.undoId && m.text === last.text);
    if (index < 0) return mesaChanged();
    S.memory.splice(index, 1, ...(last.previous ? [last.previous] : []));
    mesaSaveMemory();
  }
  mesaLastApplied = null;
  mesaApp?.refresh();
  return true;
}
