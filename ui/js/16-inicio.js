/* llama studio - início (init) */
'use strict';

let chatHeader;
let navigation;
let workspacePanel;

function refreshStudioLocale() {
  chatLocaleDirty = true;
  if (S.view === 'bots' && botsPage) renderBotsPage();
  if (workspacePanel) renderWsPath();
  closePops();
  closeMention();
  $('#chat-history-rail').setAttribute('aria-label', L('Histórico da conversa'));
  renderConvList();
  drawGettingStarted();
  drawUpdateBadge();
  if (navigation.version) {
    navigation.version = { ...navigation.version, title: L('Programa {0}, interface {1}', S.info.version, S.info.uiVersion) };
  }
  lastHealth = '';
  drawSidebarHealth();
  renderComposer();
  drawBgBar();
  renderHomeExtras();
  if (S.view === 'chat') renderMessages();
  else if (S.view === 'settings' || SET_EMBED.some(([id]) => id === S.view)) {
    const pane = $('#set-pane');
    const scroll = pane.scrollTop;
    renderSettings();
    if (S.view !== 'settings') drawSetNav('v:' + S.view);
    pane.scrollTop = scroll;
  }
}

function initNavigation() {
  const makeItem = ([id, icon, label]) => ({ id, icon: svg(icon), label });
  navigation = window.StudioChat.mountNavigation($('#side'), {
    initialMore: store.get('navMore', false),
    labels: liveLabels(() => ({
      menu: L('Menu'), more: L('Mais'), settings: L('Configurações'), search: L('Pesquisar tarefas e comandos'), customize: L('Personalizar atalhos'),
      closeMenu: L('Fechar o menu'), collapse: L('Recolher a barra'), resize: L('Arraste para mudar a largura'),
      gettingStarted: { title: L('Primeiros passos'), progress: (done, total) => L('{0} de {1}', done, total),
        done: L('Concluído'), dismiss: L('Dispensar') },
    })),
    icons: { close: svg('x'), panel: svg('panel'), search: svg('search'), more: svg('more'),
      chevron: svg('chev'), settings: svg('gear'), check: svg('check'), download: svg('download'), play: svg('play') },
    items: liveLabels(() => ({
      main: [['chat', 'newtask', L('Nova tarefa')], ['mesa', 'target', L('Mesa')],
        ['bots', 'bot' in ICONS ? 'bot' : 'sparkles', L('Robôs')],
        ['addons', 'puzzle', L('Plugins')], ['artifacts', 'layers', L('Artefatos')], ['coord', 'users', L('Equipes')]].map(makeItem),
      searchOnly: [
        ['model-stats', 'scale', L('Desempenho dos modelos')],
        ['bots-agenda', 'calendar', L('Robôs') + ' · ' + L('Agenda')],
        ['bots-inbox', 'mail', L('Robôs') + ' · ' + L('Caixa de entrada')],
        ['bots-history', 'clock', L('Robôs') + ' · ' + L('Histórico')],
      ].map(makeItem),
      more: [['procs', 'cpu', L('Processos')], ['publicar', 'git', L('Publicar no Git')],
        ['videos', 'film', L('Vídeos')]].map(makeItem),
    })),
    actions: {
      favorites: () => [...new Set(store.get('navFavorites', ['mesa', 'bots', 'coord', 'artifacts', 'addons']).map(id => id === 'calendar' ? 'bots' : id))],
      saveFavorites: (ids) => store.set('navFavorites', ids),
      update: openUpdate,
      startServer: startLlama,
      collapse: () => MQ_SIDE.matches ? toggleSide(false) : setSideCollapsed(true),
      search: (query) => { navigation.query = query; renderConvList(); },
      more: () => { navigation.more = !navigation.more; store.set('navMore', navigation.more); },
      dismissGettingStarted: () => { store.set('gsHide', true); drawGettingStarted(); },
      navigate: (view) => {
        if (view === 'model-stats') { if (S.sideDrawer) toggleSide(false); showModelStats(); return; }
        if (view === 'bots-agenda' || view === 'bots-history') { setView('bots'); showBotTab(view.slice(5)); return; }
        if (view === 'bots-inbox') { setView('bots'); showBotTab('inbox'); return; }
        if (view === 'chat') {
          const c = cur();
          if (!c || c.messages.length || (S.info.conversationWorkspaces && !usesConversationWorkspace(c))) newConv();
        }
        setView(view);
      },
    },
  });
  initProcsBadge();
  applyVideosNav();
}

function initWorkspacePanel() {
  workspacePanel = window.StudioChat.mountWorkspace($('#ws'), {
    gitModel: workspaceGitModel,
    gitWriting: () => gitState.writing || !!gitState.snapshot?.loading,
    labels: liveLabels(() => ({
      workspace: L('Espaço de trabalho'), close: L('Fechar'), closePanel: L('Fechar o painel'), closeBrowser: L('Fechar o navegador'),
      resize: L('Arraste para mudar a largura'), changePath: L('Trocar a pasta'), refresh: L('Atualizar'),
      open: L('Abrir no Explorer'), explorer: L('Arquivos'), busy: L('Em uso agora'), emptyTree: L('Pasta vazia. Peça ao modelo para criar algo aqui.'),
    })),
    icons: { close: svg('x'), folder: svg('folderOpen'), chevron: svg('chev'), refresh: svg('refresh'), external: svg('external'), lock: svg('lock'),
      users: svg('users'), check: svg('check'), list: svg('list'), search: svg('search'), down: svg('down'), plus: svg('plus'), stop: svg('stop'), send: svg('send'), play: svg('play') },
    agentsModel: () => typeof agentsPanelModel === 'function' ? agentsPanelModel() : null,
    tabs: liveLabels(() => [['files', 'folder', L('Arquivos')], ['tasks', 'list', L('Tarefas')], ['agents', 'users', L('Agentes')], ['notebook', 'book', L('Caderno')], ['artifact', 'eye', L('Artefato')],
      ['browser', 'globe', L('Navegador')]].map(([id, icon, label]) => ({ id, icon: svg(icon), label }))),
    modes: liveLabels(() => [['tree', L('Árvore')], ['changes', L('Mudanças')], ['git', L('Git')]].map(([id, label]) => ({ id, label }))),
    actions: {
      close: closeDrawers,
      closeBrowser: () => navToggle(false),
      selectTab: setWsTab,
      selectMode: setExplorerMode,
      choose: chooseWorkspace,
      refresh: () => {
        S.ws.fresh.clear(); refreshTree();
        if (S.ws.explorer === 'changes' && cur()?.messages.length) refreshChanges(cur(), true);
        syncGitExplorer();
      },
      open: () => api('/api/reveal', { path: '.', ws: S.ws.path }),
      reveal: revealInTree,
      openFile: openTreeItem,
      drag: startTreeDrag,
      attach: (item) => { if (!item.dir) addRef({ name: item.name, path: item.path, dir: false }); },
      busyMark: treeBusyIndicator,
    },
  });
  window.StudioChat.watchState(activeGitWorkspace, syncGitExplorer, { immediate: true });
}

async function init() {
  collectStaticTranslations();
  chatHeader = window.StudioChat.mountChatHeader($('#chat-header'), {
    title: L('Nova tarefa'),
    labels: liveLabels(() => ({
      conversation: L('Mais opções'),
      export: L('Exportar a tarefa'),
      browser: L('Navegador interno'),
      browserOpen: L('Navegador interno: aberto nesta conversa (feche pela aba para desligar)'),
      browserBusy: L('Navegador interno: o agente está usando agora'),
      history: L('Histórico da conversa'),
      workspaceToggle: L('Mostrar ou ocultar o espaço de trabalho'),
      workspace: L('Espaço de trabalho'),
      chat: L('Conversa'),
      team: L('Equipe'),
    })),
    icons: { conversation: svg('more'), export: svg('download'), history: svg('history'), browser: svg('globe'), workspace: svg('panel') },
    openConversationMenu: () => chatHeader.toggleMenu('pop-conv', conversationHeaderMenu),
    openExportMenu: () => chatHeader.toggleMenu('pop-export', exportHeaderMenu),
    closeMenus: closePops,
    showConversation: () => setCoordChatView(false),
    showTeam: () => setCoordChatView(true),
    showHistory: openChatHistory,
    toggleBrowser: () => navIconClick(),
    toggleWorkspace: toggleWs,
  });
  initChatComposer();
  initChatHome();
  initOnboarding();
  initNavigation();
  initWorkspacePanel();
  initModelLoading();
  applyTheme();
  for (const [v] of SET_EMBED) {
    const sec = $('#view-' + v); const page = sec?.querySelector('.page');
    if (!page) continue;
    $('#set-pane').append(h('div.set-embed', { dataset: { v }, hidden: true }, page));
    sec.remove();
  }
  initChatHistory();
  initWsResize();
  initWsTabs();
  sideButton = window.StudioChat.mountSideButton($('#side-btn-host'), {
    icon: svg('menu'), labels: liveLabels(() => ({ menu: L('Menu'), open: L('Abrir o menu') })),
    actions: { toggle: () => (MQ_SIDE.matches ? toggleSide() : setSideCollapsed(false)) },
  });
  applyLayout();
  for (const media of [MQ_WS, MQ_SIDE, MQ_CHAT_HEADER]) media.addEventListener('change', applyLayout);
  $('#scrim').addEventListener('click', closeDrawers);
  initSideResize();
  document.addEventListener('keydown', (e) => {
    if (!activeDrawer || $('#app').inert) return;
    if (e.key === 'Escape') { e.preventDefault(); closeDrawers(); }
    if (e.key === 'Tab') {
      if (activeDrawer === 'side') keepTabInside(e, $('#side'));
      else keepTabInside(e, $('.composer-wrap'), $('#ws'));
    }
  });
  const botsView = $('#view-bots');
  botsView.addEventListener('dragover', (e) => {
    if (isBotFileDrag(e) && !e.target.closest('[data-bot-drop]')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'none';
      setBotFileTarget(null);
    }
  });
  botsView.addEventListener('drop', (e) => {
    if (!isBotFileDrag(e)) return;
    e.preventDefault();
    setBotFileTarget(null);
  });

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || $('#app').inert) return;
    if (e.key === 'Escape' && S.view === 'chat') {
      const headerMenu = $('.head-btns .popover.open');
      if (headerMenu) {
        e.preventDefault();
        closePops();
        $(`button[aria-controls="${headerMenu.id}"]`)?.focus();
        return;
      }
      if (running(cur()) && !mention) stop();
    }
    if (S.view !== 'mesa' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault(); if (MQ_SIDE.matches && !S.sideDrawer) toggleSide(true);
      if (document.body.classList.contains('side-collapsed')) setSideCollapsed(false);
      navigation.commands = !simpleMode();
      $('#search').focus(); $('#search').select();
    }
  });

  setupDrop();
  setupSkillsPage();
  setupMcpPage();

  try {
    S.info = observeState(await api('/api/state'));
    document.documentElement.classList.toggle('cloud', !!S.info.cloud);
    applySimple();
    // idioma: o programa guarda o escolhido (instalador ou menu); a interface segue, e o programa aprende o da interface
    if (S.info.lang && S.info.lang !== LANG && !S.settings.lang) setLang(S.info.lang);
    else if (S.info.lang !== LANG) api('/api/config', { lang: LANG }).catch(() => {});
    S.ws.path = wsOf(cur()) || S.info.workspace;
    navigation.version = { text: 'v' + (S.info.uiVersion || S.info.version || ''), title: L('Programa {0}, interface {1}', S.info.version, S.info.uiVersion) };
  } catch (e) {
    toast(L('Não consegui falar com o auxiliar: ') + e.message, 'err');
  }
  renderWsPath();
  // a notificação abre a conversa certa (/?c=<id>)
  const wantConv = new URLSearchParams(location.search).get('c');
  if (wantConv && S.convs.some((c) => c.id === wantConv)) S.curId = wantConv;
  if (S.convs.length && !cur()) S.curId = S.convs[0].id;
  // conversas que ficaram vazias há mais de uma hora saem da lista (menos a aberta)
  if (!EXECUTOR) {
    const old = S.convs.filter((c) => c.id !== S.curId && !c.messages?.length && !c.bg && !c.goal && Date.now() - (c.createdAt || 0) > 3600000);
    if (old.length) { S.convs = observeState(S.convs.filter((c) => !old.includes(c))); saveConvs(); }
  }
  renderConvList();
  renderChat();
  renderTree();
  await Promise.all([loadSkills(), loadMcp(), checkHealth(), loadModels(), loadPlugins()]);
  if (!EXECUTOR) setTimeout(() => maybeOnboard(), 600);
  // tela de abertura enquanto o modelo carrega (o servidor pode estar subindo agora)
  for (let i = 0; i < 4 && S.llama && S.llama.state === 'stopped' && S.llama.config?.AutoStart; i++) { await new Promise((r) => setTimeout(r, 400)); await checkHealth(); }
  if (S.llama && ['loading', 'external-loading'].includes(S.llama.state)) showSplash();
  renderComposer(); renderChatTitle();
  setInterval(checkHealth, 5000);
  // ping periódico das APIs remotas (a cada 30s)
  setInterval(pingApis, 30000);
  setTimeout(() => pingApis(), 2000);
  setTimeout(uiMigrate, 2500);
  if (!EXECUTOR) {
    setTimeout(() => checkUpdates(), 4000);
    setInterval(() => checkUpdates(), 6 * 3600 * 1000);
  }
  if (EXECUTOR) { executorLoop(); return; }
  focusEditor(true);
  drawBgBar();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
/* ------------------------------------------------------------ janela sem moldura (app de desktop)
   O Windows não desenha a barra de título: a página põe os três botões no canto, arrasta a janela pelas
   faixas de cabeçalho e redimensiona pelas bordas. Tudo chega ao programa por window.ipc. */
(function frameless() {
  if (!window.__studioFrameless || !window.ipc) return;
  const dispatch = (c) => { try { window.ipc.postMessage('win:' + c); } catch {} };
  const app = document.getElementById('app');
  let motion, pendingMin = 0, minimized = false;
  function animateWindow(id, frames, duration) {
    motion?.cancel();
    if (!app?.animate || prefersReducedMotion() || document.hidden) return;
    motion = window.StudioChat.playMotion(app, frames, { id, duration, easing: 'cubic-bezier(.2,.75,.3,1)' });
  }
  function send(c) {
    if (pendingMin) {
      if (c === 'min') return;
      clearTimeout(pendingMin);
      pendingMin = 0;
      motion?.cancel();
    }
    if (c !== 'min' || prefersReducedMotion() || !app?.animate || document.hidden) return dispatch(c);
    animateWindow('studio-minimize', [
      { transform: 'none', opacity: 1 },
      { transform: 'translateY(2.5%) scale(.95)', opacity: .42 },
    ], 120);
    // O comando nativo independe dos frames da WebView, que pode ser suspensa ao minimizar.
    pendingMin = setTimeout(() => { pendingMin = 0; dispatch('min'); }, 105);
  }
  document.body.classList.add('frameless');
  const host = document.createElement('div');
  host.className = 'tw:contents';
  document.body.append(host);
  const win = window.StudioChat.mountWindowControls(host, {
    labels: liveLabels(() => ({ min: L('Minimizar'), max: L('Maximizar'), restore: L('Restaurar'), close: L('Fechar') })),
    actions: { send },
  });
  window.studioWinMax = (m, hidden = false) => {
    if (hidden) { minimized = true; return; }
    const restored = minimized;
    minimized = false;
    const changed = win.max !== !!m;
    document.body.classList.toggle('win-max', !!m);
    win.max = !!m;
    if (!changed && !restored) return;
    animateWindow(restored ? 'studio-restore' : m ? 'studio-maximize' : 'studio-unmaximize', [
      { opacity: restored ? .5 : .8, transform: restored ? 'translateY(12px) scale(.968)' : m ? 'scale(.985)' : 'scale(1.012)' },
      { opacity: 1, transform: 'none' },
    ], restored ? 235 : 190);
  };
  // arrastar pelos cabeçalhos (fora de botões e campos); duplo clique maximiza
  const DRAG = '.side-top, .chat-head, .ws-head, .page-head, #win-drag';
  const NO = 'button, a, input, textarea, select, label, [contenteditable], [role=tab], .popover, .chip, .pick-wrap, h1 *, .conv-title';
  const draggable = (t) => t.closest && t.closest(DRAG) && !t.closest(NO);
  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || edge(e)) return;
    if (draggable(e.target)) { e.preventDefault(); if (e.detail === 2) send('max'); else send('drag'); }
  });
  // redimensionar pelas bordas
  const B = 5;
  function edge(e) {
    if (document.body.classList.contains('win-max')) return '';
    const w = innerWidth, hh = innerHeight;
    const v = e.clientY < B ? 'n' : e.clientY > hh - B ? 's' : '';
    const s = e.clientX < B ? 'w' : e.clientX > w - B ? 'e' : '';
    return v + s;
  }
  const CUR = { n: 'ns', s: 'ns', e: 'ew', w: 'ew', ne: 'nesw', sw: 'nesw', nw: 'nwse', se: 'nwse' };
  let lastCur = '';
  document.addEventListener('mousemove', (e) => {
    const d = edge(e);
    const c = d ? CUR[d] + '-resize' : '';
    if (c !== lastCur) { document.documentElement.style.cursor = c; lastCur = c; }
  }, { passive: true });
  document.addEventListener('mousedown', (e) => { const d = edge(e); if (e.button === 0 && d) { e.preventDefault(); e.stopPropagation(); send('r:' + d); } }, true);
})();
