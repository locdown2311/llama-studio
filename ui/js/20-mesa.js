/* llama studio - Mesa Redonda (Fases 1-5)
   Vista alternativa da conversa atual: mesmo estado, mesmos dados, sem
   backend novo. O modelo abaixo só lê o que o Studio já sabe (agentes da
   conversa via agentsPanelModel, última resposta como resultado no centro,
   referências como cartas, meta como post-it) e o composer reusa o envio
   clássico. Configurar falando, cartão de consequência e bastidor são as
   fases seguintes do plano (MESA-REDONDA-IMPLEMENTACAO.md). */
'use strict';

let mesaApp = null;
let mesaTimer = null;
let mesaDraft = '';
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
  const waiting = rows.filter((r) => r.waiting).length + (S.waiting?.size || 0);
  const runningCount = rows.filter((r) => r.live).length + (c && running(c) ? 1 : 0);
  const postits = [];
  const meta = typeof metaOf === 'function' && c ? metaOf(c) : null;
  if (meta?.text) postits.push(meta.text);
  const isRunning = !!(c && running(c));
  if (isRunning && !mesaRunSince) mesaRunSince = Date.now();
  if (!isRunning) mesaRunSince = 0;
  let costToday = 0, apiFails = 0;
  try { const all = store.get('apiUse2', null); for (const u of Object.values(all?.by || {})) { costToday += u.tokens || 0; apiFails += u.fails || 0; } } catch {}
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
    apiNotice: apiFails ? L('A API falhou {0}× hoje e voltou para o modelo local. Confira a chave em Configurações ou continue no local.', apiFails) : '',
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
      robotsLabel: L('{0} robôs hoje', (S.bots || []).filter((b) => b.on !== false).length),
      waitingItems: rows.filter((r) => r.waiting).map((r) => ({ id: r.id, name: r.name })),
      runningItems: rows.filter((r) => r.live).map((r) => ({ id: r.id, name: r.name, stateLabel: r.stateLabel })),
    },
    draft: mesaDraft,
    backstage: {
      convs: (S.convs || []).filter((x) => x.messages?.length)
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 30)
        .map((x) => ({ id: x.id, title: String(x.title || L('Conversa')).slice(0, 70) })),
      rules: (S.memory || []).map((m) => ({ id: m.id, text: m.text })),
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
  if (mesaApp) { mesaApp.unmount(); mesaApp = null; }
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
      keyDetected: L('Parece uma chave de API — guardar no cofre e remover da conversa?'),
      keyVaulted: L('[chave no cofre]'),
      backstage: L('Bastidor'), search: L('Buscar conversas e regras…'),
      history: L('Histórico'), rules: L('Regras'), forget: L('Esquecer'),
      inherited: L('Já configurado como no llama-studio'),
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
      forgetRule: (rule) => { S.memory = S.memory.filter((m) => m.id !== rule.id); saveMemory(); },
      setSetting: (key, value) => { S.settings[key] = value; store.set('settings', S.settings); },
      vaultKey: (key) => { const v = store.get('mesaVault', []); v.push({ key, ts: Date.now() }); store.set('mesaVault', v); },
      draft: (text) => { mesaDraft = text; },
      send: (text) => {
        // reusa o envio clássico: mesma conversa, mesmo agente, mesma fila.
        // O rascunho do editor clássico é preservado e restaurado depois.
        const ed = editor();
        const before = ed.textContent;
        ed.textContent = text;
        const sent = send();
        Promise.resolve(sent).finally(() => { if (!ed.textContent.trim()) ed.textContent = before; });
      },
      stop: () => { if (typeof stop === 'function') stop(cur()); },
      openAgent: (agent) => {
        const row = (typeof agentsPanelModel === 'function' ? agentsPanelModel() : null)?.rows
          ?.find((r) => r.id === agent.id);
        if (row?.open) row.open();
      },
    },
  });
  // estado vivo sem backend novo: relê o modelo enquanto a Mesa está aberta
  clearInterval(mesaTimer);
  mesaTimer = setInterval(() => {
    if (S.view !== 'mesa') { clearInterval(mesaTimer); mesaTimer = null; return; }
    window.StudioChat.refreshLocale();
  }, 1500);
}

/* ---- Fase 3: intenções faladas -> cartão de consequência -> ação real ---- */
function mesaInterpret(text) {
  const t = String(text || '').trim();
  const low = t.toLowerCase();
  if (/^(não era isso|nao era isso|desfaz|desfazer|cancela isso)/.test(low) && mesaLastApplied) {
    return { kind: 'undo-last', title: L('Desfazer o último cartão'), change: mesaLastApplied.change || mesaLastApplied.title,
      scope: L('Só o que o último cartão fez'), duration: L('Agora'), cost: L('Sem custo') };
  }
  const price = low.match(/pre[çc]o m[íi]nimo\s*(?:de\s*)?r?\$?\s*([\d.,]+)/);
  if (price) {
    const clash = (S.memory || []).find((m) => /pre[çc]o m[íi]nimo/i.test(m.text) && !m.text.includes(price[1]));
    if (clash) return { kind: 'rule-conflict', title: L('Regra em conflito'),
      change: L('Já existe: "{0}". Trocar por: "{1}"?', clash.text, t),
      scope: L('Todas as conversas (memória do Studio)'), duration: L('Até você mandar esquecer'),
      cost: L('Sem custo'), text: t, clashId: clash.id };
  }
  if (/(toda manhã|todo dia|toda semana|a cada \d+\s*horas|agende|agendar|cria(r)? (uma )?(tarefa|robô)|robô que)/.test(low)) {
    const hours = low.match(/a cada (\d+)\s*horas/);
    const when = hours ? { kind: 'hours', every: Number(hours[1]) }
      : /toda semana/.test(low) ? { kind: 'weekly', days: [1], time: '08:00' }
      : { kind: 'daily', time: /manhã/.test(low) ? '08:00' : '09:00' };
    return { kind: 'task', title: L('Criar tarefa agendada'), change: t,
      scope: L('Roda sozinha neste PC, mesmo sem a Mesa aberta'),
      duration: describeWhen(when), cost: L('Usa o modelo padrão a cada execução'), when, text: t };
  }
  const tool = [...(S.mcp || []), ...(S.skills || [])]
    .find((x) => x.name && low.includes(x.name.toLowerCase()));
  if (tool && /(liga|ativa|usa|conecta|habilita)/.test(low)) {
    return { kind: 'tool', title: L('Ligar ferramenta'), change: L('Usar {0} nesta conversa', tool.name),
      scope: L('Só esta conversa'), duration: L('Até você desligar'),
      cost: L('Permissões atuais do Studio, sem ampliar'), toolName: tool.name, text: t };
  }
  if (/^(regra|lembra|lembre|nunca|sempre|preço mínimo|preco minimo)\b/.test(low)) {
    return { kind: 'rule', title: L('Guardar regra'), change: t,
      scope: L('Todas as conversas (memória do Studio)'), duration: L('Até você mandar esquecer'),
      cost: L('Sem custo; entra no contexto das conversas'), text: t };
  }
  return null;
}
function mesaApply(card) {
  if (card.kind === 'undo-last') { mesaUndo(mesaLastApplied); mesaLastApplied = null; return { ...card, done: true }; }
  if (card.kind === 'rule-conflict') {
    S.memory = S.memory.filter((m) => m.id !== card.clashId);
    const id = 'mesa-' + Date.now();
    S.memory.push({ id, text: card.text, scope: 'global', ts: Date.now(), conv: cur()?.id || null });
    saveMemory();
    const done = { ...card, kind: 'rule', done: true, undoId: id };
    mesaLastApplied = done;
    return done;
  }
  if (card.kind === 'rule') {
    const id = 'mesa-' + Date.now();
    S.memory.push({ id, text: card.text, scope: 'global', ts: Date.now(), conv: cur()?.id || null });
    saveMemory();
    const done = { ...card, done: true, undoId: id }; mesaLastApplied = done; return done;
  }
  if (card.kind === 'task') {
    const id = 'mesa-' + Date.now();
    putSchedule({ id, name: card.text.slice(0, 60), prompt: card.text, on: true,
      created: Date.now(), when: card.when, reuse: false });
    const done = { ...card, done: true, undoId: id }; mesaLastApplied = done; return done;
  }
  if (card.kind === 'tool') {
    return { ...card, done: true, sendText: '@' + card.toolName + ' ' + card.text };
  }
  return card;
}
function mesaUndo(card) {
  if (card.kind === 'rule') { S.memory = S.memory.filter((m) => m.id !== card.undoId); saveMemory(); }
  if (card.kind === 'task') { S.schedules = S.schedules.filter((x) => x.id !== card.undoId); saveSchedules(); }
}
