/* llama studio - Mesa Redonda (Fase 1)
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
  return {
    title: c?.title || L('Mesa'),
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
      robots: 0,
      robotsLabel: '',
    },
    draft: mesaDraft,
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
    })),
    actions: {
      back: () => setView('chat'),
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
