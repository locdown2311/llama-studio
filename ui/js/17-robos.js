/* ============================================================ robôs
   Robôs com nome e uma função só (ler email, vigiar um site, resumir notícias...), no estilo do Grok Bot. Cada
   um é um perfil (função, tarefa de quando acorda, ferramentas, conectores, aprovação, limite por dia, modelo) e
   tem uma conversa própria, que é o canal com você: ele posta o que fez ali, e você responde ali para corrigir.
   Acorda por horário (a Agenda do studio, no executor em segundo plano: funciona com a janela fechada, o studio
   na bandeja) ou na hora, pelo botão. O caderno (bot_memory) guarda as preferências que você ensinou e entra no
   prompt dele em toda execução. Os perfis ficam em "bots" no estado da interface; o caderno e a contagem do dia
   ficam na conversa (o executor grava nela). */

S.bots = store.get('bots', []);
function saveBots() { store.set('bots', S.bots); uiFlush(); }
// horário de um robô que não existe mais sai da Agenda
{
  const ids = new Set(S.bots.map((b) => b.id));
  const n = S.schedules.length;
  S.schedules = S.schedules.filter((x) => !x.botId || ids.has(x.botId));
  if (S.schedules.length !== n && !new URLSearchParams(location.search).has('executor')) saveSchedules();
}
function botOf(conv) { return conv?.botId ? S.bots.find((b) => b.id === conv.botId) || null : null; }
function botConv(b) { return b?.convId ? S.convs.find((c) => c.id === b.convId) || null : null; }

const BOT_COLORS = ['#5b5bd6', '#0e7490', '#2f9e58', '#c2410c', '#b4366b', '#7c4dcc', '#a16207', '#475569'];
// ferramentas que fazem sentido escolher por robô (o resto entra pelos conectores)
const BOT_GROUPS = () => [
  ['web', L('Pesquisar e abrir páginas')], ['read', L('Ler arquivos')], ['write', L('Criar arquivos')], ['edit', L('Editar arquivos')],
  ['shell', L('Rodar comandos')], ['browser', L('Navegador')], ['computer', L('Controlar o PC')], ['notebook', L('Caderno de notas')], ['artifact', L('Artefatos')],
];
const BOT_APPROVE = () => [['sensitive', L('Perguntar antes do que muda algo'), L('Ler e pesquisar passam direto; criar, editar, apagar, enviar e rodar comandos esperam você.')], ['all', L('Perguntar antes de tudo'), L('Toda ação espera você.')], ['none', L('Nunca perguntar'), L('Ele faz tudo sozinho. Só para tarefas sem risco.')]];

const BOT_TEMPLATES = () => [
  { key: 'news', name: L('Notícias da manhã'), color: '#0e7490', role: L('Você acompanha notícias para o usuário e entrega um resumo curto e confiável.'), task: L('Pesquise as notícias mais importantes das últimas 24 horas sobre tecnologia e IA e sobre o Brasil. Entregue no máximo 8 itens, um parágrafo curto cada, com o link da fonte. Nada de rumor sem fonte.'), groups: ['web'], when: { kind: 'daily', time: '08:00' } },
  { key: 'downloads', name: L('Organizador de Downloads'), color: '#a16207', role: L('Você mantém a pasta de downloads do usuário organizada, sem apagar nada.'), task: L('Olhe a pasta de trabalho (os downloads). Separe os arquivos soltos por tipo em subpastas (Documentos, Imagens, Instaladores, Compactados, Vídeos, Outros). Nunca apague: só mova. No fim, diga o que moveu e o que achou estranho (duplicados, arquivos enormes).'), groups: ['read', 'write', 'edit', 'shell'], when: { kind: 'daily', time: '20:00' } },
  { key: 'site', name: L('Vigia de site'), color: '#c2410c', role: L('Você confere se um site está no ar e respondendo normalmente.'), task: L('Abra https://exemplo.com e confira se carrega, quanto demora e se o conteúdo parece normal. Só escreva um alerta se algo estiver errado; se estiver tudo bem, responda apenas "OK".'), groups: ['web'], when: { kind: 'hours', every: 1 } },
  { key: 'blank', name: L('Robô em branco'), color: '#5b5bd6', role: '', task: '', groups: ['web'], when: null },
];

/** A conversa (canal) do robô: criada na hora, sem trocar a tela. */
function ensureBotConv(b) {
  let c = botConv(b);
  if (c) return c;
  c = { id: uid(), title: b.name, messages: [], createdAt: Date.now(), updatedAt: Date.now(), autoApprove: false, projectId: null, personaId: null, modelId: b.modelId || null, botId: b.id, botMemory: [], think: 'off' };
  S.convs.unshift(c);
  b.convId = c.id;
  saveConvs(); saveBots();
  return c;
}

/** O horário do robô vira uma tarefa da Agenda apontando para a conversa dele (o executor roda com a janela fechada). */
function botSyncSchedule(b) {
  const id = 'bot-' + b.id;
  S.schedules = S.schedules.filter((x) => x.id !== id);
  if (b.when && b.on !== false && b.task?.trim()) {
    const c = ensureBotConv(b);
    S.schedules.push({ id, name: b.name, prompt: b.task, on: true, created: b.created || Date.now(), when: { ...b.when, tz: new Date().getTimezoneOffset(), ...(b.when.kind === 'hours' ? { from: b.when.from || Date.now() } : {}) }, projectId: null, modelId: b.modelId || null, reuse: true, convId: c.id, botId: b.id });
  }
  saveSchedules();
}

/** Bloco do prompt de sistema: quem ele é, o canal, o caderno e as regras. */
function botNote(conv, b) {
  const mem = conv.botMemory || [];
  return [
    L('# Você é o robô "{0}"', b.name),
    b.role?.trim() ? L('Sua função: {0}', b.role.trim()) : '',
    L('Você trabalha sozinho: acorda num horário ou quando o usuário chama, faz a sua tarefa e posta o resultado nesta conversa, que é o seu canal com ele. Seja curto e direto: o que fez, o que achou e o que precisa dele. Não saia da sua função; se pedirem outra coisa, diga que não é o seu trabalho.'),
    b.task?.trim() ? L('Sua tarefa de sempre (quando acordar sem pedido específico): {0}', b.task.trim()) : '',
    L('Quando o usuário corrigir você ou disser como prefere as coisas, guarde com bot_memory (add) para seguir nas próximas vezes.'),
    mem.length ? L('## Seu caderno (o que o usuário te ensinou)\n{0}', mem.map((x, i) => `${i + 1}. ${x}`).join('\n')) : '',
  ].filter(Boolean).join('\n');
}

/** Limite por dia: conta uma execução por pedido (seu ou do horário). Devolve false se estourou. */
function botBudget(conv, b, msg) {
  if (!msg || msg.botCounted) return true;
  const day = new Date().toDateString();
  if (conv.botRuns?.day !== day) conv.botRuns = { day, n: 0 };
  const max = Number(b.perDay) || 0;
  if (max && conv.botRuns.n >= max) return false;
  conv.botRuns.n++;
  msg.botCounted = true;
  return true;
}

/** bot_memory: o caderno do robô (na conversa dele). */
function runBotMemory(tctx, args) {
  const conv = tctx.conv;
  if (!conv?.botId) return { content: L('bot_memory só existe na conversa de um robô.'), isError: true };
  const mem = (conv.botMemory ||= []);
  const act = String(args?.action || 'list');
  if (act === 'add') {
    const t = String(args?.text || '').trim().slice(0, 300);
    if (!t) return { content: L('Passe text.'), isError: true };
    if (!mem.some((x) => x.toLowerCase() === t.toLowerCase())) mem.push(t);
    if (mem.length > 40) mem.splice(0, mem.length - 40);
    saveConvs();
    return { content: L('Guardado no caderno ({0} regras).', mem.length) };
  }
  if (act === 'remove') {
    const n = Number(args?.n);
    if (!(n >= 1 && n <= mem.length)) return { content: L('Número inválido. Use list para ver.'), isError: true };
    const [x] = mem.splice(n - 1, 1);
    saveConvs();
    return { content: L('Removido: {0}', x) };
  }
  return { content: mem.length ? mem.map((x, i) => `${i + 1}. ${x}`).join('\n') : L('Caderno vazio.') };
}

/* ---- não lidas: o que o robô postou depois da última vez que você abriu a conversa dele ---- */
function botUnread(b) {
  const c = botConv(b);
  if (!c) return 0;
  const seen = c.botSeen || 0;
  return c.messages.filter((m) => m.role === 'assistant' && (m.t1 || m.ts || 0) > seen && String(m.content || '').trim()).length;
}
function botMarkSeen(conv) { if (conv?.botId) { conv.botSeen = Date.now(); drawBotBadge(); } }
function drawBotBadge() {
  const nav = document.querySelector('.nav-item[data-view="bots"]');
  if (!nav) return;
  const n = S.bots.reduce((t, b) => t + botUnread(b), 0);
  let dot = nav.querySelector('.nav-badge');
  if (!n) { dot?.remove(); return; }
  if (!dot) { dot = h('span.nav-badge'); nav.append(dot); }
  dot.textContent = n > 9 ? '9+' : String(n);
}

/* ---- rodar agora ---- */
async function botRunNow(b, text) {
  const c = ensureBotConv(b);
  if (running(c) || c.bg) { toast(L('{0} já está trabalhando.', b.name)); return; }
  const prompt = String(text || b.task || '').trim();
  if (!prompt) { toast(L('Escreva a tarefa do robô primeiro (Editar).'), 'err'); return; }
  const msg = { role: 'user', content: prompt, parts: [{ t: 'text', v: prompt }], refs: [], ts: Date.now() };
  c.messages.push(msg);
  c.updatedAt = Date.now();
  saveConvs();
  // pelo celular (central): em segundo plano, pode fechar o app; no PC roda aqui na hora (o horário usa o executor)
  if (bgMode()) await startBg(c);
  else { runAgent(c).finally(() => { if (S.view === 'bots') renderBotsPage(); drawBotBadge(); }); }
  renderBotsPage();
}

/* ============================================================ tela */
function renderBotsPage() {
  const page = $('#view-bots .bots-page');
  if (!page) return;
  drawBotBadge();
  if (!S.botSel || !S.bots.some((b) => b.id === S.botSel)) S.botSel = S.bots[0]?.id || null;
  page.replaceChildren(
    h('header.page-head', null,
      h('div', null, h('h1', null, L('Robôs')), h('p.lead', null, L('Cada robô tem um trabalho só e trabalha sozinho, no horário dele ou quando você chama, inclusive com a janela fechada (o studio fica na bandeja). Ele posta o resultado na conversa dele; responda ali para corrigir, e ele anota no caderno.'))),
      h('div.page-actions', null, h('button.btn.primary', { type: 'button', onclick: () => botNewDialog() }, ic('plus'), L('Novo robô')))),
    S.bots.length ? h('div.bots-body', null, botList(), botPane(S.bots.find((b) => b.id === S.botSel))) : botEmpty());
}

function botEmpty() {
  return h('div.bots-empty', null,
    h('span.cv-ico', { html: svg('bot' in ICONS ? 'bot' : 'users') }),
    h('p', null, L('Nenhum robô ainda. Comece por um modelo:')),
    h('div.bot-tpls', null, ...BOT_TEMPLATES().map((t) => h('button.bot-tpl', { type: 'button', onclick: () => botEditDialog(null, t) },
      botAvatar(t, 28), h('b', null, t.name), h('span.muted', null, t.role || L('Você define a função e a tarefa.'))))));
}

function botAvatar(b, size = 32) {
  return h('span.bot-av', { style: { background: b.color || '#5b5bd6', width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.42) + 'px' } }, String(b.name || '?').trim().charAt(0).toUpperCase());
}

function botStatus(b) {
  const c = botConv(b);
  if (b.on === false) return ['off', L('desligado')];
  if (c && (running(c) || c.bg)) return ['run', L('trabalhando')];
  return ['idle', b.when ? L('esperando') : L('manual')];
}

function botList() {
  return h('div.bot-list', null, ...S.bots.map((b) => {
    const c = botConv(b);
    const last = c?.messages.filter((m) => m.role === 'assistant' && String(m.content || '').trim()).at(-1);
    const [k, label] = botStatus(b);
    const un = botUnread(b);
    return h('button.bot-item' + (b.id === S.botSel ? '.on' : ''), { type: 'button', onclick: () => { S.botSel = b.id; renderBotsPage(); } },
      botAvatar(b),
      h('div.bot-item-main', null,
        h('div.bot-item-top', null, h('b', null, b.name), h('span.bot-state.' + k, null, label)),
        h('div.bot-item-sub', null, last ? clipText(splitThink(String(last.content)).text.replace(/\s+/g, ' '), 90) : b.role || L('ainda não trabalhou'))),
      un ? h('span.bot-unread', null, String(un)) : null);
  }));
}

function botWhenText(w) { return w ? describeWhen(w) : L('Só quando você chama'); }

function botPane(b) {
  if (!b) return null;
  const c = botConv(b);
  const [k, label] = botStatus(b);
  const runs = c?.botRuns?.day === new Date().toDateString() ? c.botRuns.n : 0;
  const msgs = (c?.messages || []).filter((m) => m.role === 'assistant' && String(m.content || '').trim());
  const mem = c?.botMemory || [];
  const busy = c && (running(c) || c.bg);
  // os resultados estão na tela: contam como vistos
  if (c && botUnread(b)) { c.botSeen = Date.now(); saveConvs(); setTimeout(drawBotBadge, 0); }
  const ask = h('input.input', { placeholder: L('Pedir algo a {0} agora (ou deixe vazio para a tarefa de sempre)', b.name), onkeydown: (e) => { if (e.key === 'Enter') { botRunNow(b, ask.value); ask.value = ''; } } });
  return h('div.bot-pane', null,
    h('div.bot-head', null, botAvatar(b, 44),
      h('div', null, h('h2', null, b.name), h('div.muted', null, b.role || '')),
      h('span.spacer'),
      h('span.bot-state.' + k, null, label)),
    h('div.bot-acts', null,
      h('button.btn.primary.sm', { type: 'button', disabled: busy || b.on === false, onclick: () => botRunNow(b) }, ic('play'), L('Rodar agora')),
      h('button.btn.sm', { type: 'button', onclick: () => { const cc = ensureBotConv(b); selectConv(cc.id); setView('chat'); botMarkSeen(cc); } }, ic('chat'), L('Abrir a conversa')),
      h('button.btn.sm', { type: 'button', onclick: () => botEditDialog(b) }, ic('edit' in ICONS ? 'edit' : 'gear'), L('Editar')),
      h('button.btn.sm', { type: 'button', onclick: () => { b.on = b.on === false; saveBots(); botSyncSchedule(b); renderBotsPage(); } }, ic(b.on === false ? 'play' : 'stop'), b.on === false ? L('Ligar') : L('Desligar')),
      h('button.btn.sm.danger', { type: 'button', onclick: () => botDelete(b) }, ic('trash'), L('Apagar'))),
    h('div.bot-facts', null,
      h('div', null, h('span.muted', null, L('Quando')), h('b', null, botWhenText(b.when))),
      h('div', null, h('span.muted', null, L('Hoje')), h('b', null, b.perDay ? L('{0} de {1} execuções', runs, b.perDay) : L('{0} execuções', runs))),
      h('div', null, h('span.muted', null, L('Ferramentas')), h('b', null, [...(b.groups || []).map((g) => BOT_GROUPS().find((x) => x[0] === g)?.[1] || g), ...(b.mcp || [])].join(', ') || L('nenhuma'))),
      h('div', null, h('span.muted', null, L('Aprovação')), h('b', null, BOT_APPROVE().find((x) => x[0] === (b.approve || 'sensitive'))?.[1]))),
    h('div.bot-ask', null, ask, h('button.btn.sm', { type: 'button', disabled: busy, onclick: () => { botRunNow(b, ask.value); ask.value = ''; } }, ic('send' in ICONS ? 'send' : 'play'))),
    h('div.cv-sec', null, h('div.cv-sec-label', null, L('Últimos resultados')),
      msgs.length ? h('div.bot-results', null, ...msgs.slice(-4).reverse().map((m) => h('div.bot-result', null,
        h('div.muted.small', null, fmtStamp(m.t1 || m.ts || c.updatedAt)),
        h('div.md', { html: md(clipText(splitThink(String(m.content)).text, 900)) }))))
        : h('div.muted.small', null, L('Ainda não trabalhou. Clique em Rodar agora para ver como ele se sai.'))),
    h('div.cv-sec', null, h('div.cv-sec-label', null, L('Caderno'), h('span.muted', null, ' · ' + L('o que você ensinou; entra em toda execução'))),
      mem.length ? h('ol.bot-mem', null, ...mem.map((x, i) => h('li', null, h('span', null, x), h('button.icon-btn.sm', { type: 'button', title: L('Esquecer'), onclick: () => { mem.splice(i, 1); saveConvs(); renderBotsPage(); } }, ic('x')))))
        : h('div.muted.small', null, L('Vazio. Quando você corrigir o robô na conversa dele ("newsletter não é importante"), ele anota aqui.')),
      h('div.bot-ask', null, (() => { const inp = h('input.input', { placeholder: L('Ensinar uma regra (ex.: Responda sempre em tópicos)') }); const add = () => { const v = inp.value.trim(); if (!v) return; const cc = ensureBotConv(b); (cc.botMemory ||= []).push(v); saveConvs(); renderBotsPage(); }; inp.onkeydown = (e) => { if (e.key === 'Enter') add(); }; return [inp, h('button.btn.sm', { type: 'button', onclick: add }, ic('plus'))]; })())));
}

function botDelete(b) {
  if (!confirm(L('Apagar o robô "{0}"? A conversa dele continua nas conversas.', b.name))) return;
  S.bots = S.bots.filter((x) => x !== b);
  S.schedules = S.schedules.filter((x) => x.id !== 'bot-' + b.id);
  saveSchedules(); saveBots();
  const c = botConv(b); if (c) { delete c.botId; saveConvs(); }
  renderBotsPage(); renderConvList();
}

function botNewDialog() {
  const m = modal({ title: L('Novo robô'), body: h('div.bot-tpls', null, ...BOT_TEMPLATES().map((t) => h('button.bot-tpl', { type: 'button', onclick: () => { m.close(); botEditDialog(null, t); } },
    botAvatar(t, 28), h('b', null, t.name), h('span.muted', null, t.role || L('Você define a função e a tarefa.'))))) });
}

/** Criar ou editar: nome, função, tarefa, quando, ferramentas, conectores, aprovação, limite e modelo. */
function botEditDialog(b0, tpl) {
  const b = b0 ? JSON.parse(JSON.stringify(b0)) : { id: 'b' + uid().slice(0, 8), created: Date.now(), on: true, approve: 'sensitive', perDay: 24, mcp: [], ...JSON.parse(JSON.stringify(tpl || BOT_TEMPLATES().at(-1))) };
  delete b.key;
  if (!b0) b.color = tpl?.color || BOT_COLORS[S.bots.length % BOT_COLORS.length];
  const name = h('input.input', { value: b.name || '', placeholder: L('Ex.: Leitor de email') });
  const role = h('textarea.textarea', { rows: 2, placeholder: L('Ex.: Você lê os emails do usuário e separa o que é importante. Nunca envia nada.') }, b.role || '');
  const task = h('textarea.textarea', { rows: 4, placeholder: L('O que ele faz cada vez que acorda. Escreva completo: ele não vê outras conversas.') }, b.task || '');
  // quando
  let kind = b.when?.kind || 'manual';
  const time = h('input.input', { type: 'time', value: b.when?.time || '08:00', style: { maxWidth: '120px' } });
  const every = h('input.input', { type: 'number', min: 1, max: 720, value: b.when?.every || 6, style: { maxWidth: '90px' } });
  const days = new Set(b.when?.days || [1, 2, 3, 4, 5]);
  const dayBox = h('div.sched-days');
  const drawDays = () => { dayBox.replaceChildren(...WEEKDAYS().map((l, d) => h('button.chip' + (days.has(d) ? '.on' : ''), { type: 'button', onclick: () => { days.has(d) ? days.delete(d) : days.add(d); drawDays(); } }, l))); };
  drawDays();
  const whenBox = h('div.sched-when');
  const drawWhen = () => {
    whenBox.replaceChildren();
    if (kind === 'daily') whenBox.append(h('div.inline', null, h('span', null, L('às')), time));
    if (kind === 'weekly') whenBox.append(dayBox, h('div.inline', null, h('span', null, L('às')), time));
    if (kind === 'hours') whenBox.append(h('div.inline', null, h('span', null, L('a cada')), every, h('span', null, L('horas'))));
  };
  const seg = h('div.seg', null, [['manual', L('Só quando eu chamar')], ['daily', L('Todo dia')], ['weekly', L('Dias da semana')], ['hours', L('A cada N horas')]].map(([v, l]) => h('button', { type: 'button', class: kind === v ? 'on' : '', onclick: (e) => { kind = v; e.currentTarget.parentElement.querySelectorAll('button').forEach((x) => x.classList.remove('on')); e.currentTarget.classList.add('on'); drawWhen(); } }, l)));
  drawWhen();
  // ferramentas e conectores
  const gset = new Set(b.groups || []);
  const gBox = h('div.bot-checks', null, ...BOT_GROUPS().map(([g, l]) => h('label.kb-on', null, h('input', { type: 'checkbox', checked: gset.has(g), onchange: (e) => { e.target.checked ? gset.add(g) : gset.delete(g); } }), h('span', null, l))));
  const mset = new Set(b.mcp || []);
  const mBox = S.mcp.length ? h('div.bot-checks', null, ...S.mcp.map((s) => h('label.kb-on', null, h('input', { type: 'checkbox', checked: mset.has(s.name), onchange: (e) => { e.target.checked ? mset.add(s.name) : mset.delete(s.name); } }), h('span', null, s.name + (s.status === 'connected' ? '' : ' (' + L('desconectado') + ')'))))) : h('small.muted', null, L('Nenhum conector configurado. Conectores (MCP) dão acesso a serviços como email, agenda e Slack.'));
  let approve = b.approve || 'sensitive';
  const apBox = h('div.bot-checks', null, ...BOT_APPROVE().map(([v, l, d]) => h('label.kb-on', { title: d }, h('input', { type: 'radio', name: 'bot-ap', checked: approve === v, onchange: () => { approve = v; } }), h('span', null, l))));
  const perDay = h('input.input', { type: 'number', min: 0, max: 1000, value: b.perDay ?? 24, style: { maxWidth: '100px' } });
  const def = b.modelId || convModel(null)?.id;
  const model = h('select.input', null, ...S.models.models.map((x) => h('option', { value: x.id, selected: x.id === def }, x.name || x.model)));
  const row = (label, el, hint) => h('div.field', null, h('label', null, label), el, hint ? h('small', null, hint) : null);
  const m = modal({
    title: b0 ? L('Editar {0}', b0.name) : L('Novo robô'), wide: true,
    body: h('div.form', null,
      row(L('Nome'), name),
      row(L('Função'), role, L('Um trabalho só. Quanto mais focado, melhor ele faz.')),
      row(L('Tarefa de quando acorda'), task),
      row(L('Quando'), h('div', null, seg, whenBox), L('Com horário, ele roda em segundo plano mesmo com a janela fechada (o studio precisa estar aberto na bandeja).')),
      row(L('Ferramentas'), gBox, L('Só o que a função pede. Um robô de notícias não precisa rodar comandos.')),
      row(L('Conectores'), mBox),
      row(L('Aprovação'), apBox),
      row(L('Limite por dia'), perDay, L('Execuções por dia (as suas e as do horário). 0 = sem limite.')),
      row(L('Modelo'), model)),
    foot: [
      h('button.btn', { type: 'button', onclick: () => m.close() }, L('Cancelar')),
      h('button.btn.primary', { type: 'button', onclick: () => {
        const nm = name.value.trim();
        if (!nm) { name.focus(); return; }
        if (kind === 'weekly' && !days.size) { toast(L('Escolha pelo menos um dia.'), 'err'); return; }
        Object.assign(b, { name: nm, role: role.value.trim(), task: task.value.trim(), groups: [...gset], mcp: [...mset], approve, perDay: Math.max(0, Number(perDay.value) || 0), modelId: model.value || null });
        b.when = kind === 'manual' ? null : { kind, ...(kind === 'daily' || kind === 'weekly' ? { time: time.value || '08:00' } : {}), ...(kind === 'weekly' ? { days: [...days].sort() } : {}), ...(kind === 'hours' ? { every: Math.max(1, Math.min(720, Number(every.value) || 6)), from: b0?.when?.kind === 'hours' ? b0.when.from : Date.now() } : {}) };
        const i = S.bots.findIndex((x) => x.id === b.id);
        if (i >= 0) S.bots[i] = b; else S.bots.push(b);
        const c = ensureBotConv(b);
        c.title = b.name; if (b.modelId) c.modelId = b.modelId;
        saveConvs(); saveBots(); botSyncSchedule(b);
        S.botSel = b.id;
        m.close();
        if (S.view !== 'bots') setView('bots'); else renderBotsPage();
        toast(b0 ? L('Robô salvo.') : L('{0} criado. Clique em Rodar agora para testar.', b.name));
      } }, b0 ? L('Salvar') : L('Criar robô')),
    ],
  });
  setTimeout(() => name.focus(), 30);
}

// atualiza a tela e o contador quando algo muda (o executor grava as conversas dos robôs)
setInterval(() => { if (document.hidden) return; drawBotBadge(); if (S.view === 'bots' && !document.querySelector('.modal-back')) { const a = document.activeElement; if (!a || !a.closest('.bots-page') || a.tagName === 'BUTTON') renderBotsPage(); } }, 4000);
