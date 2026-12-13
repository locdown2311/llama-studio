/* llama studio - Processos: tudo o que está rodando ou vai rodar, num lugar só. Respostas nesta tela, tarefas e
   metas em segundo plano, comandos em segundo plano (run_command background), transcrições da base de
   conhecimento e tarefas agendadas, com Parar e Ver em cada um. O número no menu é o que está rodando agora. */
'use strict';

const PROCS = observeState({ scope: '', shell: [], media: {}, sched: {}, now: Date.now() });
let processesLoad;

function procAgo(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return s >= 3600 ? `${Math.floor(s / 3600)}h${String(Math.floor(s / 60) % 60).padStart(2, '0')}` : s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : L('{0}s', s);
}

function procsLoad() {
  processesLoad ||= Promise.all([
    refreshBackgroundJobs().catch(() => {}),
    api('/api/shell/jobs?run=').then((data) => { PROCS.shell = data.jobs || []; }).catch(() => {}),
    api('/api/kb/media').then((data) => { PROCS.media = data; }).catch(() => {}),
    api('/api/schedules/state').then((data) => { PROCS.sched = data; }).catch(() => {}),
  ]).then(() => { PROCS.now = Date.now(); }).finally(() => { processesLoad = null; });
  return processesLoad;
}

function procsCount() {
  const studies = (S.studies || []).filter((s) => s.state === 'running').length;
  const background = BG.snapshot.list.filter((j) => (j.state === 'queued' || j.state === 'running') && !S.runs.has(j.conv));
  return S.runs.size + studies + background.length + PROCS.shell.filter((j) => j.state === 'running').length + (PROCS.media.current ? 1 : 0) + (PROCS.media.queued || 0);
}

function initProcsBadge() {
  window.StudioChat.watchState(procsCount, (count) => { navigation.badges.procs = count; }, { immediate: true });
}

let processesPage;

function procRow(id, icon, title, description, status, actions) {
  return { id, icon: svg(icon), title, description, status, actions: (actions || []).filter(Boolean) };
}
const procBtn = (label, run) => ({ label, run });
const openConvBtn = (id) => (S.convs.some((c) => c.id === id) ? procBtn(L('Abrir'), () => { selectConv(id); setView('chat'); }) : null);

function stopProcess(id) {
  const c = S.convs.find((item) => item.id === id);
  if (c?.goal?.status === 'active') return goalStopBtn(c);
  if (c?.bg || !S.runs.has(id)) return bgStop(c || { id });
  S.runs.get(id).abort();
}

async function renderProcsPage() {
  const host = $('#view-procs .page');
  if (!host) return;
  processesPage ||= window.StudioChat.mountProcessesPage(host, {
    initialView: store.get('procsView', 'board'),
    entries(view) {
      if (view === 'permissions') return permissionPanel();
      const data = { ...PROCS, jobs: BG.snapshot.list, executor: BG.snapshot.executor };
      return view === 'board' ? procsBoard(data) : procsList(data);
    },
    labels: liveLabels(() => ({
      title: L('Processos'), lead: L('O que está rodando agora e o que vai rodar: respostas, tarefas e metas em segundo plano, comandos, transcrições e tarefas agendadas.'),
      views: [['board', L('Quadro')], ['list', L('Lista')], ['permissions', L('Permissões')]],
    })),
    scope(id) { PROCS.scope = id; },
    select(view) {
      store.set('procsView', view);
      processesPage.view = view;
    },
  });
  await procsLoad();
}

function procsList(d) {
  const out = [];
  const sec = (id, title, rows, empty) => out.push({ id, title, rows, empty });

  // 1. respostas nesta tela
  sec('responding', L('Respondendo nesta tela'), [...S.runs.keys()].map((id) => {
    const c = S.convs.find((x) => x.id === id);
    return procRow(id, 'chat', c?.title || id, (c?.goal?.status === 'active' ? (c.goal.max ? L('Meta, rodada {0}/{1}', c.goal.round + 1, c.goal.max) : L('Meta, rodada {0}', c.goal.round + 1)) + ' · ' : '') + (c ? bgStatus(c) : ''), 'running',
      [openConvBtn(id), procBtn(L('Parar'), () => { S.runs.get(id)?.abort(); })]);
  }), L('Nenhuma resposta rodando aqui.'));

  // 2. segundo plano
  const live = d.jobs.filter((j) => j.state === 'queued' || j.state === 'running');
  const done = d.jobs.filter((j) => !(j.state === 'queued' || j.state === 'running')).slice(0, 8);
  sec('background', L('Em segundo plano'), live.map((j) => {
    const c = S.convs.find((x) => x.id === j.conv);
    const quiet = j.state === 'running' && j.pat && Date.now() - j.pat > 90000;
    const isGoal = c?.goal?.status === 'active';
    return procRow(j.id || j.conv, isGoal ? 'zap' : 'cloud', isGoal ? c.goal.text : (j.title || c?.title || j.conv),
      [isGoal ? (j.title || c.title) : '', j.state === 'queued' ? L('Na fila') : (j.progress || L('Rodando')), isGoal && c.todos?.length ? L('etapas {0}/{1}', c.todos.filter((x) => x.status === 'done').length, c.todos.length) : '', procAgo(Date.now() - j.created), quiet ? L('sem notícias há {0} min', Math.round((Date.now() - j.pat) / 60000)) : ''].filter(Boolean).join(' · '),
      quiet ? 'warn' : j.state,
      [openConvBtn(j.conv), procBtn(isGoal ? L('Parar a meta') : L('Parar'), () => stopProcess(j.conv))]);
  }), d.executor === false ? L('Nada rodando. (O executor de segundo plano não está aberto agora; ele abre sozinho quando precisa.)') : L('Nada rodando em segundo plano.'));
  if (done.length) out.push({ id: 'jobs', collapsible: true, title: L('Terminadas recentemente ({0})', done.length),
    rows: done.map((job) => procRow(job.id || job.conv, job.state === 'done' ? 'check' : 'alert', job.title || job.conv,
      (job.state === 'done' ? L('Terminou') : L('Falhou')) + ' · ' + fmtStamp(job.finished || job.created) + (job.note ? ' · ' + job.note : ''),
      job.state, [openConvBtn(job.conv)])) });

  // 2b. estudo de projeto (só aparece enquanto roda)
  const studies = (S.studies || []).filter((s) => s.state === 'running');
  if (studies.length) sec('studies', L('Estudo de projeto'), studies.map((s) => procRow(s.startedAt, 'search', s.title,
    [L('passo {0}/14', s.tmsg.steps || 0), s.tmsg.doing || '', procAgo(Date.now() - s.startedAt)].filter(Boolean).join(' · '), 'running',
    [procBtn(L('Parar'), () => { s.ac.abort(); })])), '');

  // 3. comandos em segundo plano
  const shellLive = d.shell.filter((j) => j.state === 'running');
  const shellDone = d.shell.filter((j) => j.state !== 'running').slice(0, 6);
  const shellRow = (j) => {
    const c = S.convs.find((x) => x.id === j.owner);
    return procRow(j.id, 'terminal', j.cmd, [j.state === 'running' ? L('rodando') : j.state === 'killed' ? L('encerrado') : L('código {0}', j.code ?? '?'), procAgo(j.ms), c ? c.title : '', j.dir].filter(Boolean).join(' · '),
      j.state === 'running' ? 'running' : j.code === 0 ? 'done' : 'error',
      [procBtn(L('Saída'), () => procShellOut(j)), j.state === 'running' ? procBtn(L('Encerrar'), async () => { await api('/api/shell/kill', { id: j.id }).catch((e) => toast(e.message, 'err')); renderProcsPage(); }) : null, c ? openConvBtn(c.id) : null]);
  };
  sec('shell', L('Comandos em segundo plano'), shellLive.map(shellRow), L('Nenhum comando rodando (run_command com background).'));
  if (shellDone.length) out.push({ id: 'shell-done', collapsible: true, title: L('Comandos terminados ({0})', shellDone.length), rows: shellDone.map(shellRow) });

  // 4. metas
  const shown = new Set([...S.runs.keys(), ...live.map((j) => j.conv)]);
  const goals = S.convs.filter((c) => c.goal && (c.goal.status === 'active' ? !shown.has(c.id) : Date.now() - (c.goal.endedAt || 0) < 86400000));
  sec('goals', L('Metas'), goals.map((c) => procRow(c.id, c.goal.status === 'done' ? 'check' : 'zap', c.goal.text, [c.title, goalState(c.goal, c), c.goal.status !== 'active' && c.goal.why ? c.goal.why : ''].filter(Boolean).join(' · '),
    c.goal.status === 'active' ? 'running' : c.goal.status === 'done' ? 'done' : 'error',
    [openConvBtn(c.id), c.goal.status === 'active' ? procBtn(L('Parar a meta'), () => goalStopBtn(c)) : null])), shown.size && S.convs.some((c) => c.goal?.status === 'active' && shown.has(c.id)) ? L('As metas rodando aparecem acima.') : L('Nenhuma meta nas últimas 24 horas. Comece uma com /meta.'));

  // 5. transcrições da base de conhecimento
  const mq = d.media || {};
  sec('media', L('Transcrições da base de conhecimento'), [
    ...(mq.current ? [procRow('current', 'mic', mq.current, L('Transcrevendo com o Whisper'), 'running', [])] : []),
    ...(mq.queued ? [procRow('queued', 'clock', L('{0} na fila', mq.queued), L('Esperando a vez'), 'queued', [])] : []),
  ], L('Nada sendo transcrito.'));

  // 6. tarefas agendadas
  sec('schedules', L('Próximas tarefas agendadas'), (S.schedules || []).filter((s) => s.on !== false).map((s) => ({ s, e: d.sched[s.id] || {} })).sort((a, b) => (a.e.next || Infinity) - (b.e.next || Infinity)).map(({ s, e }) =>
    procRow(s.id, 'clock', s.name, [describeWhen(s.when), e.next ? L('próxima: {0}', fmtStamp(e.next)) : '', e.last ? L('última: {0}', fmtStamp(e.last)) : '', e.lastError || ''].filter(Boolean).join(' · '), e.lastError ? 'error' : 'queued',
      [procBtn(L('Rodar agora'), () => schedRunNow(s.id)), e.lastConv ? openConvBtn(e.lastConv) : null])), L('Nenhuma tarefa agendada ligada.'));

  return out;
}

function procShellOut(job) {
  modal({ title: job.cmd.slice(0, 80), wide: true, editor: {
    type: 'processOutput', closeLabel: L('Fechar'), refresh: L('Atualizar'), loading: L('Carregando...'), empty: L('(sem saída)'),
    async read(signal) {
      const result = await api('/api/shell/output?id=' + encodeURIComponent(job.id) + '&tail=400', undefined, { signal });
      return result.out || '';
    },
  } });
}

// atualiza a página aberta a cada 2 s e o número do menu a cada 6 s
setInterval(() => {
  if (EXECUTOR || document.hidden) return;
  if (S.view === 'procs') renderProcsPage();
}, 2000);
setInterval(() => {
  if (EXECUTOR || document.hidden || S.view === 'procs') return;
  procsLoad();
}, 6000);

// descrições longas das opções ficam em 2 linhas; o texto inteiro aparece na dica ao passar o mouse
document.addEventListener('mouseover', (e) => {
  const d = e.target.closest?.('.tc-desc');
  if (d && !d.title && d.scrollHeight > d.clientHeight + 2) d.title = d.textContent;
});

/* ------------------------------------------------------------ quadro (kanban) */
// Na fila · Rodando · Precisa de você · Pronto. Cada conversa aparece uma vez, na coluna mais urgente.
function procsBoard(d) {
  const cols = { queue: [], run: [], you: [], done: [] };
  const seen = new Set();
  const convOf = (id) => S.convs.find((x) => x.id === id);
  const filesOf = (c) => {
    if (!c) return [];
    const lastU = c.messages.map((m) => m.role).lastIndexOf('user');
    const ids = new Map(c.messages.slice(lastU + 1).flatMap((m) => m.tool_calls || []).map((t) => [t.id, t]));
    const out = new Set();
    for (const m of c.messages.slice(lastU + 1)) if (m.role === 'tool' && m.status === 'ok' && FILE_MUT.has(m.name)) { const p = parseArgs(ids.get(m.tool_call_id)?.function?.arguments)?.path; if (p) out.add(basename(p)); }
    return [...out];
  };
  const card = (col, o) => {
    if (o.conv) { if (seen.has(o.conv)) return; seen.add(o.conv); }
    const c = o.conv ? convOf(o.conv) : null;
    const files = o.files || filesOf(c);
    cols[col].push({ id: o.conv || o.id, title: o.title, icon: svg(o.icon || 'chat'), description: o.sub,
      files, status: o.tone, actions: [...(o.acts || []), c && openConvBtn(c.id)].filter(Boolean) });
  };
  const stop = (id) => procBtn(L('Parar'), () => stopProcess(id));

  // tarefas dos coordenadores ativos
  for (const c of S.convs) if (c.coord?.status === 'active') for (const t of c.coord.tasks || []) {
    const col = t.status === 'feita' ? 'done' : t.status === 'rodando' ? 'run' : ['reprovada', 'falhou', 'bloqueada'].includes(t.status) ? 'you' : 'queue';
    cols[col].push({ id: 'task-' + c.id + ':' + t.id, title: '[' + t.id + '] ' + t.title,
      icon: svg('users' in ICONS ? 'users' : 'layers'), status: col === 'run' ? 'run' : col === 'you' ? 'warn' : '',
      description: [t.role, L(COORD_STATUS[t.status] || t.status), t.why].filter(Boolean).join(' · '),
      files: (t.files || []).map(basename), actions: [openConvBtn(c.id)].filter(Boolean) });
  }
  // precisa de você
  for (const id of S.waiting) { const c = convOf(id); if (c) card('you', { conv: id, title: c.title, sub: L('Esperando sua permissão'), icon: 'alert', tone: 'warn' }); }
  for (const c of S.convs) if (c.goal && (c.goal.status === 'review' || c.goal.status === 'stuck')) card('you', { conv: c.id, title: c.goal.text, sub: L('Meta parada: {0}', c.goal.why || ''), icon: 'zap', tone: 'warn' });
  for (const c of S.convs) if (c.spec?.status === 'ready') card('you', { conv: c.id, title: c.spec.title || c.title, sub: L('Especificação pronta para revisar'), icon: 'fileText', tone: 'warn', acts: [procBtn(L('Revisar'), () => { selectConv(c.id); setView('chat'); openArtifact(c.spec.artId); })] });
  // rodando
  for (const id of S.runs.keys()) { const c = convOf(id); if (c) card('run', { conv: id, title: c.goal?.status === 'active' ? c.goal.text : c.title, sub: bgStatus(c), icon: c.goal?.status === 'active' ? 'zap' : 'chat', tone: 'run', acts: [stop(id)] }); }
  for (const j of d.jobs) {
    const c = convOf(j.conv);
    if (j.state === 'running') card('run', { conv: j.conv, title: c?.goal?.status === 'active' ? c.goal.text : (j.title || c?.title || j.conv), sub: (j.progress || L('Rodando')) + ' · ' + procAgo(Date.now() - j.created), icon: 'cloud', tone: 'run', acts: [stop(j.conv)] });
    else if (j.state === 'queued') card('queue', { conv: j.conv, title: j.title || c?.title || j.conv, sub: L('Na fila há {0}', procAgo(Date.now() - j.created)), icon: 'clock', acts: [stop(j.conv)] });
  }
  for (const j of d.shell.filter((x) => x.state === 'running')) card('run', { id: 'shell-' + j.id, title: j.cmd, sub: L('comando · {0}', procAgo(j.ms)), icon: 'terminal', tone: 'run', files: [], acts: [procBtn(L('Saída'), () => procShellOut(j)), procBtn(L('Encerrar'), async () => { await api('/api/shell/kill', { id: j.id }).catch(() => {}); renderProcsPage(); })] });
  for (const s of (S.studies || []).filter((x) => x.state === 'running')) card('run', { id: 'study-' + s.startedAt, title: s.title, sub: [L('passo {0}/14', s.tmsg.steps || 0), s.tmsg.doing || '', procAgo(Date.now() - s.startedAt)].filter(Boolean).join(' · '), icon: 'search', tone: 'run', files: [], acts: [procBtn(L('Parar'), () => { s.ac.abort(); })] });
  if (d.media?.current) card('run', { id: 'media-current', title: d.media.current, sub: L('Transcrevendo com o Whisper'), icon: 'mic', tone: 'run', files: [] });
  // na fila
  if (d.media?.queued) card('queue', { id: 'media-queued', title: L('{0} transcrições', d.media.queued), sub: L('Esperando a vez'), icon: 'mic', files: [] });
  for (const s of (S.schedules || []).filter((x) => x.on !== false)) { const e = d.sched[s.id] || {}; if (e.next && e.next - Date.now() < 86400000) card('queue', { id: 'schedule-' + s.id, title: s.name, sub: L('agendada · {0}', fmtStamp(e.next)), icon: 'clock', files: [], acts: [procBtn(L('Rodar agora'), () => schedRunNow(s.id))] }); }
  // pronto (últimas 24 h)
  const dayAgo = Date.now() - 86400000;
  for (const c of S.convs) {
    const last = [...c.messages].reverse().find((m) => m.role !== 'notice');
    if (last?.role === 'error' && !last.limit && (c.updatedAt || 0) > dayAgo) card('you', { conv: c.id, title: c.title, sub: L('Terminou com erro: {0}', String(last.content || '').slice(0, 90)), icon: 'alert', tone: 'err' });
  }
  for (const j of d.jobs.filter((x) => x.state === 'done' || x.state === 'error')) { if ((j.finished || j.created) < dayAgo) continue; const c = convOf(j.conv); card('done', { conv: j.conv, title: j.title || c?.title || j.conv, sub: (j.state === 'done' ? L('Terminou') : L('Falhou')) + ' · ' + fmtStamp(j.finished || j.created), icon: j.state === 'done' ? 'check' : 'alert', tone: j.state === 'done' ? 'ok' : 'err' }); }
  for (const c of S.convs) if (c.unseen) card('done', { conv: c.id, title: c.title, sub: L('Pronta (você ainda não viu)'), icon: 'check', tone: 'ok' });
  for (const c of S.convs) if (c.goal?.status === 'done' && (c.goal.endedAt || 0) > dayAgo) card('done', { conv: c.id, title: c.goal.text, sub: L('Meta alcançada · {0}', fmtStamp(c.goal.endedAt)), icon: 'check', tone: 'ok' });
  for (const j of d.shell.filter((x) => x.state !== 'running').slice(0, 4)) card('done', { id: 'shell-' + j.id, title: j.cmd, sub: j.state === 'killed' ? L('encerrado') : L('código {0}', j.code ?? '?'), icon: 'terminal', tone: j.code === 0 ? 'ok' : 'err', files: [], acts: [procBtn(L('Saída'), () => procShellOut(j))] });

  return [
    ['queue', L('Na fila'), L('Nada esperando.')],
    ['run', L('Rodando'), L('Nada rodando agora.')],
    ['you', L('Precisa de você'), L('Nada pendente com você.')],
    ['done', L('Pronto'), L('Nada terminado nas últimas 24 h.')],
  ].map(([id, title, empty]) => ({ id, title, empty, rows: cols[id] }));
}


function permissionPanel() {
  const scopes = [{ id: '', name: L('Conversa atual') }, ...S.bots.map(b => ({ id: b.id, name: b.name }))];
  const selected = S.bots.find(b => b.id === PROCS.scope);
  const c = selected ? botConv(selected) || { botId: selected.id } : cur();
  const bot = botOf(c);
  const origins = {
    conversation: L('Conversa'), settings: L('Configurações'), autonomous: L('Modo autônomo'),
    exception: L('Exceção'), profile: L('Perfil do robô'), connector: L('Conector confiável'),
    internal: L('Navegador interno'), simulation: L('Simulação'),
  };
  const paused = S.pauseAutomations;
  const rows = [], recent = [];
  const config = [procRow('pause', 'clock', paused ? L('Automações pausadas') : L('Novas automações'),
    L('Agenda, robôs, retornos, Telegram, email e monitoramento. Trabalhos em curso continuam.'),
    paused ? 'warn' : '', [procBtn(paused ? L('Retomar automações') : L('Pausar automações'), async () => {
      if (paused && !await confirmBox(L('Retomar automações? Tarefas vencidas poderão iniciar agora.'), L('Retomar'))) return;
      S.pauseAutomations = !paused;
      store.set('pauseAutomations', S.pauseAutomations);
      await uiFlush();
      if (UI.timers.has('pauseAutomations')) toast(L('Pausa ainda não sincronizada com o servidor.'));
    })])];
  if (c) {
    const route = currentRoute(c);
    const groups = bot ? bot.groups || [] : [...new Set([...enabledGroups(), ...route.groups, ...(c.confirmChanges || [])])]
      .filter(g => TOOL_GROUPS.includes(g) && !route.block.includes(g));
    const servers = bot ? bot.mcp || [] : [...new Set([...activeSel(c).mcp, ...route.mcp, ...(S.settings.trustedMcp || [])])];
    const tools = [
      ...groups.filter(g => ['browser','code','computer','edit','email','interface','schedule','shell','video','write'].includes(g)).map(group => ({ source:'builtin', group, mutating:true })),
      ...servers.map(server => ({ source:'mcp', server, mutating:true })),
    ];
    for (const info of tools) {
      const key = permissionKey(info);
      const d = permissionDecision(info, c);
      const title = info.server ? 'MCP · ' + info.server : TOOL_INFO[key]?.title || key;
      const validity = bot ? L('Neste robô') : L('Nesta conversa');
      const mode = d.explicit ? L('Confirmação obrigatória') : shouldAudit(info, c) ? L('Auditoria') :
        d.ask ? L('Pedir aprovação') : L('Automático');
      const action = procBtn(d.explicit ? L('Remover exceção') : L('Exigir confirmação'), async () => {
        if (d.explicit && !await confirmBox(L('Remover a confirmação obrigatória? A regra padrão poderá liberar esta ação automaticamente.'), L('Remover'), true)) return;
        if (bot) {
          if (!S.bots.includes(bot)) return;
          bot.rules = { ...bot.rules, [key]: 'ask' };
          if (d.explicit) delete bot.rules[key];
          if (bot.probe && (key === 'browser' || key === 'web')) botSyncSchedule(bot);
          saveBots();
        } else {
          if (!S.convs.includes(c)) return;
          c.confirmChanges = d.explicit ? c.confirmChanges.filter(k => k !== key) : [...new Set([...(c.confirmChanges || []), key])];
          saveConvs();
        }
        PROCS.now = Math.max(Date.now(), PROCS.now + 1);
        return uiFlush();
      });
      rows.push(procRow(key, d.explicit || d.ask ? 'lock' : 'unlock', title,
        [mode, origins[d.origin], validity].join(' · '), '', [action]));
    }
    for (let i = (c.messages?.length || 0) - 1; i >= 0 && recent.length < 20; i--) {
      const m = c.messages[i], p = m.permission;
      if (m.role !== 'tool' || !p) continue;
      const result = m.status === 'denied' ? L('Negado') : m.isError ? L('Erro') :
        m.status === 'ok' ? L('Concluído') : L('Em andamento');
      recent.push(procRow('event-' + i, 'history', TOOL_INFO[p.group]?.title || (p.group === 'mcp' ? 'MCP' : L('Ferramenta')),
        [fmtStamp(p.at), result, p.manual ? L('Confirmação manual') : m.audit ? L('Auditoria') : origins[p.origin]].join(' · '), '', []));
    }
  }
  return { scopes, selected: selected?.id || '', label:L('Ver permissões de'),
    note:L('Regras para ações que alteram dados. A confirmação obrigatória vale até a regra ser removida. Plugins ainda podem bloquear ações.'),
    sections: [
      { id:'pause', title:L('Automações'), rows:config },
      { id:'rules', title:L('Permissões'), rows, empty:L('Nenhuma regra para exibir.') },
      { id:'recent', title:L('Ações sensíveis recentes'), rows:recent, empty:L('Nenhuma ação registrada.') },
    ] };
}
