/* llama studio - tarefas agendadas: um pedido que roda sozinho num horário, com o agente completo, em segundo
   plano (o servidor cuida do relógio em src/agenda.rs e entrega para o executor). A lista fica na chave
   "schedules" do estado da interface; a última e a próxima execução vêm de /api/schedules/state. */
'use strict';

S.schedules = store.get('schedules', []);
function saveSchedules() { store.set('schedules', S.schedules); uiFlush(); refreshScheduleSettings(); }

const WEEKDAYS = () => [L('Dom'), L('Seg'), L('Ter'), L('Qua'), L('Qui'), L('Sex'), L('Sáb')];
function describeWhen(w) {
  w = w || {};
  if (w.kind === 'watch') return typeof describeWatch === 'function' ? describeWatch(w) : L('Quando algo acontecer');
  if (w.kind === 'email') return w.filter ? L('Quando chegar email ({0})', w.filter) : L('Quando chegar email');
  if (w.kind === 'taskdone') return w.project ? L('Ao terminar uma tarefa no projeto {0}', (S.projects || []).find((p) => p.id === w.project)?.name || '?') : L('Ao terminar uma tarefa no chat');
  if (w.kind === 'boot') return w.daily ? L('Ao ligar o PC (uma vez por dia)') : L('Ao ligar o PC');
  if (w.kind === 'minutes') return L('A cada {0} min', w.every);
  if (w.kind === 'hours') return Number(w.every) === 1 ? L('A cada hora') : L('A cada {0} horas', w.every);
  if (w.kind === 'once') return L('Uma vez, em {0}', w.at ? fmtStamp(w.at) : '?');
  if (w.kind === 'weekly') return L('{0} às {1}', (w.days || []).slice().sort().map((d) => WEEKDAYS()[d]).join(', ') || L('nenhum dia'), w.time || '08:00');
  return L('Todo dia às {0}', w.time || '08:00');
}

/** Cria ou atualiza (mantém o id). */
function putSchedule(s) {
  const i = S.schedules.findIndex((x) => x.id === s.id);
  if (i >= 0) S.schedules[i] = s; else S.schedules.push(s);
  saveSchedules();
  if (S.view === 'bots' && botsPage?.tab === 'agenda') Object.assign(botsPage, botWorkspaceData());
}

function editSchedule(s0, conv, date) {
  const initial = s0 || { id: 'a' + uid().slice(0, 8), name: '', prompt: '', on: true, created: Date.now(),
    projectId: conv && projectOf(conv)?.id, modelId: conv?.modelId, reuse: false };
  const savedWhen = initial.when || (date ? { kind: 'once', at: date.getTime() } : {});
  const kind = savedWhen.kind || 'daily';
  const pad = (value) => String(value).padStart(2, '0');
  const at = new Date(savedWhen.at || Date.now() + 3600000);
  const atText = at.getFullYear() + '-' + pad(at.getMonth() + 1) + '-' + pad(at.getDate()) + 'T' + pad(at.getHours()) + ':' + pad(at.getMinutes());
  const kinds = [['daily', L('Todo dia')], ['weekly', L('Dias da semana')], ['hours', L('A cada N horas')], ['once', L('Uma vez')]];
  if (!kinds.some(([value]) => value === kind)) kinds.unshift([kind, describeWhen(savedWhen)]);
  const options = (values, id, defaultLabel) => {
    const entries = [['', defaultLabel], ...values.map(({ id, name }) => [id, name])];
    if (id && !values.some((value) => value.id === id)) entries.push([id, id]);
    return entries;
  };
  modal({
    title: s0 ? L('Tarefa: {0}', initial.name) : L('Nova tarefa agendada'), wide: true,
    editor: {
      type: 'schedule', weekdays: WEEKDAYS(), kinds,
      initial: { name: initial.name, prompt: initial.prompt, projectId: initial.projectId || '', modelId: initial.modelId || '',
        reuse: !!initial.reuse, kind, time: savedWhen.time || '08:00', every: savedWhen.every || 6, at: atText, days: savedWhen.days || [1, 2, 3, 4, 5] },
      projects: options(S.projects, initial.projectId, L('Nenhum (conversa avulsa)')),
      models: options(S.models?.models || [], initial.modelId, L('O modelo padrão')),
      labels: {
        name: L('Nome'), nameExample: L('Ex.: Resumo das notícias'), prompt: L('O que pedir'),
        promptExample: L('O que pedir, como numa mensagem. Ex.: Pesquise as principais notícias de tecnologia de hoje e resuma em 5 tópicos com os links.'),
        promptHint: L('Roda sozinha, sem ninguém olhando: o modelo decide em vez de perguntar. Quando terminar, chega um aviso.'),
        when: L('Quando'), weekdays: L('Dias da semana'), time: L('às'), every: L('a cada'), hours: L('horas'), at: L('Uma vez'),
        project: L('Projeto'), model: L('Modelo'), reuse: L('Sempre na mesma conversa (cada execução vê as anteriores)'),
        cancel: L('Cancelar'), run: L('Salvar e rodar agora'), save: s0 ? L('Salvar') : L('Agendar'),
      },
      save(draft, runNow) {
        const prompt = draft.prompt.trim();
        if (!prompt) { toast(L('Escreva o que pedir.'), 'err'); return false; }
        if (draft.kind === 'weekly' && !draft.days.size) { toast(L('Escolha pelo menos um dia.'), 'err'); return false; }
        const when = { kind: draft.kind, tz: new Date().getTimezoneOffset() };
        if (draft.kind === 'daily' || draft.kind === 'weekly') when.time = draft.time || '08:00';
        if (draft.kind === 'weekly') when.days = [...draft.days].sort();
        if (draft.kind === 'hours') {
          when.every = Math.max(1, Math.min(720, Number(draft.every) || 6));
          when.from = savedWhen.kind === 'hours' && savedWhen.from ? savedWhen.from : Date.now();
        }
        if (draft.kind === 'once') {
          when.at = new Date(draft.at).getTime();
          if (!(when.at > Date.now())) { toast(L('Escolha uma data no futuro.'), 'err'); return false; }
        }
        const task = { ...initial, name: draft.name.trim() || prompt.slice(0, 50), prompt, projectId: draft.projectId || null,
          modelId: draft.modelId || null, reuse: draft.reuse, when: ['daily', 'weekly', 'hours', 'once'].includes(draft.kind) ? when : savedWhen };
        putSchedule(task);
        toast(s0 ? L('Tarefa salva') : L('Tarefa agendada: {0}', describeWhen(task.when)));
        if (runNow) schedRunNow(task.id);
        if (S.view === 'settings') showSetPage('schedules');
        return true;
      },
    },
  });
}

async function schedRunNow(id) {
  await uiFlush();
  try {
    const r = await api('/api/schedules/run', { id });
    const s = S.schedules.find((x) => x.id === id);
    if (s?.reuse && r.conv) { s.convId = r.conv; saveSchedules(); }
    toast(L('Rodando em segundo plano. Você recebe um aviso quando terminar.'));
  } catch (e) { toast(e.message, 'err'); }
}

/** Página das configurações. */
let scheduleSettings;
let scheduleResults = {};
let scheduleRefresh = 0;

function schedulesPage() {
  scheduleSettings ||= window.StudioChat.settingsItem({
    entries: [],
    labels: {
      add: L('Nova tarefa agendada'), edit: L('Editar'), remove: L('Apagar'), run: L('Rodar agora'),
      result: L('Ver resultado'),
      empty: L('Nenhuma tarefa agendada. Crie uma aqui, ou peça numa conversa: "todo dia às 8h, me mande um resumo das notícias".'),
      hint: L('As tarefas rodam no studio deste computador, em segundo plano: o computador precisa estar ligado e o studio aberto (pode estar na bandeja). Se ele estava desligado na hora, a tarefa roda assim que o studio abrir.'),
    },
    icons: { add: svg('plus'), edit: svg('edit'), remove: svg('trash') },
    create: () => editSchedule(null, cur()),
  });
  refreshScheduleSettings();
  return scheduleSettings;
}

function updateScheduleEntries() {
  scheduleSettings.entries = S.schedules.map((s) => {
    const status = scheduleResults[s.id] || {};
    const project = s.projectId && S.projects.find((p) => p.id === s.projectId)?.name;
    const summary = [
      describeWhen(s.when), project ? L('projeto {0}', project) : '',
      s.on !== false && status.next ? L('próxima: {0}', fmtStamp(status.next)) : '',
      status.last ? L('última: {0}', fmtStamp(status.last)) : '',
    ].filter(Boolean).join(' · ');
    return {
      id: s.id, name: s.name, enabled: s.on !== false, summary, error: status.lastError,
      result: status.lastConv && S.convs.some((c) => c.id === status.lastConv) ? () => { selectConv(status.lastConv); setView('chat'); } : null,
      toggle(enabled) { s.on = enabled; saveSchedules(); },
      async run() { await schedRunNow(s.id); refreshScheduleSettings(); },
      edit() { const bot = s.botId && S.bots?.find((b) => b.id === s.botId); bot ? botEditDialog(bot) : editSchedule(s); },
      async remove() {
        if (!await confirmBox(L('Apagar a tarefa "{0}"? As conversas que ela já criou ficam.', s.name), L('Apagar'), true)) return;
        S.schedules = S.schedules.filter((entry) => entry.id !== s.id);
        saveSchedules();
      },
    };
  });
}

async function refreshScheduleSettings() {
  if (!scheduleSettings) return;
  const request = ++scheduleRefresh;
  updateScheduleEntries();
  if (!S.schedules.length) return;
  try {
    const results = await api('/api/schedules/state');
    if (request !== scheduleRefresh) return;
    scheduleResults = results;
    updateScheduleEntries();
  } catch { /* mantém os últimos horários disponíveis */ }
}

/* ------------------------------------------------------------ ferramenta schedule (pedido na conversa) */
function runScheduleTool(tctx, args) {
  const a = String(args?.action || '').toLowerCase();
  if (a === 'list') {
    if (!S.schedules.length) return { content: L('Nenhuma tarefa agendada.') };
    return { content: S.schedules.map((s) => `- ${s.id} · "${s.name}" · ${describeWhen(s.when)}${s.on === false ? L(' (desligada)') : ''}\n  ${clip(s.prompt, 160)}`).join('\n') };
  }
  if (a === 'delete') {
    const s = S.schedules.find((x) => x.id === String(args?.id || ''));
    if (!s) return { content: L('Não achei a tarefa {0}. Use action "list".', args?.id || ''), isError: true };
    S.schedules = S.schedules.filter((x) => x !== s); saveSchedules();
    return { content: L('Tarefa "{0}" apagada.', s.name) };
  }
  if (a !== 'create') return { content: L('action deve ser create, list ou delete.'), isError: true };
  const prompt = String(args?.prompt || '').trim();
  if (!prompt) return { content: L('Passe prompt com o pedido que vai rodar.'), isError: true };
  const kind = ['daily', 'weekly', 'hours', 'once'].includes(args?.kind) ? args.kind : 'daily';
  const when = { kind, tz: new Date().getTimezoneOffset() };
  const time = /^\d{1,2}:\d{2}$/.test(String(args?.time || '')) ? String(args.time).padStart(5, '0') : '08:00';
  if (kind === 'daily' || kind === 'weekly') when.time = time;
  if (kind === 'weekly') { when.days = [].concat(args?.days || []).map(Number).filter((d) => d >= 0 && d < 7); if (!when.days.length) return { content: L('Para weekly, passe days (0 = domingo ... 6 = sábado).'), isError: true }; }
  if (kind === 'hours') { when.every = Math.max(1, Math.min(720, Number(args?.every) || 6)); when.from = Date.now(); }
  if (kind === 'once') {
    const t = new Date(String(args?.at || '').replace(' ', 'T')).getTime();
    if (!t || t < Date.now()) return { content: L('Para once, passe at no futuro, no horário local (ex.: 2026-11-21 08:00).'), isError: true };
    when.at = t;
  }
  const conv = tctx.conv;
  const s = { id: 'a' + uid().slice(0, 8), name: String(args?.name || '').trim() || prompt.slice(0, 50), prompt, on: true, created: Date.now(), when, projectId: projectOf(conv)?.id || null, modelId: conv?.modelId || null, reuse: !!args?.same_chat };
  putSchedule(s);
  return { content: L('Agendada: "{0}" ({1}), id {2}. Roda em segundo plano neste computador e avisa quando terminar; o usuário vê e edita em Configurações → Tarefas agendadas.', s.name, describeWhen(when), s.id) };
}
