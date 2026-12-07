/* llama studio - início (init) */
'use strict';

let chatHeader;
let navigation;
let workspacePanel;

function refreshStudioLocale() {
  chatLocaleDirty = true;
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
      menu: L('Menu'), more: L('Mais'), settings: L('Configurações'), search: L('Pesquisar tarefas'),
      closeMenu: L('Fechar o menu'), collapse: L('Recolher a barra'), resize: L('Arraste para mudar a largura'),
      gettingStarted: { title: L('Primeiros passos'), progress: (done, total) => L('{0} de {1}', done, total),
        done: L('Concluído'), dismiss: L('Dispensar') },
    })),
    icons: { close: svg('x'), panel: svg('panel'), search: svg('search'), more: svg('more'),
      chevron: svg('chev'), settings: svg('gear'), check: svg('check'), download: svg('download'), play: svg('play') },
    items: liveLabels(() => ({
      main: [['chat', 'newtask', L('Nova tarefa')], ['bots', 'bot' in ICONS ? 'bot' : 'sparkles', L('Robôs')],
        ['addons', 'puzzle', L('Plugins')], ['artifacts', 'layers', L('Artefatos')], ['coord', 'users', L('Equipes')]].map(makeItem),
      more: [['calendar', 'calendar', L('Calendário')], ['procs', 'cpu', L('Processos')], ['publicar', 'git', L('Publicar')],
        ['videos', 'film', L('Vídeos')]].map(makeItem),
    })),
    actions: {
      update: openUpdate,
      startServer: startLlama,
      collapse: () => MQ_SIDE.matches ? toggleSide(false) : setSideCollapsed(true),
      search: (query) => { navigation.query = query; renderConvList(); },
      more: () => { navigation.more = !navigation.more; store.set('navMore', navigation.more); },
      dismissGettingStarted: () => { store.set('gsHide', true); drawGettingStarted(); },
      navigate: (view) => {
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
    icons: { close: svg('x'), folder: svg('folderOpen'), chevron: svg('chev'), refresh: svg('refresh'), external: svg('external'), lock: svg('lock') },
    tabs: liveLabels(() => [['files', 'folder', L('Arquivos')], ['notebook', 'book', L('Caderno')], ['artifact', 'eye', L('Artefato')],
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
    toggleBrowser: () => navToggle(),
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
  applyLayout();
  for (const media of [MQ_WS, MQ_SIDE, MQ_CHAT_HEADER]) media.addEventListener('change', applyLayout);
  $('#scrim').addEventListener('click', closeDrawers);
  $('#side-btn').innerHTML = svg('menu');
  $('#side-btn').addEventListener('click', () => (MQ_SIDE.matches ? toggleSide() : setSideCollapsed(false)));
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
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault(); if (MQ_SIDE.matches && !S.sideDrawer) toggleSide(true);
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
  const send = (c) => { try { window.ipc.postMessage('win:' + c); } catch {} };
  document.body.classList.add('frameless');
  const G = {
    min: '<svg viewBox="0 0 10 10"><path d="M0 5h10"/></svg>',
    max: '<svg viewBox="0 0 10 10"><rect x=".5" y=".5" width="9" height="9"/></svg>',
    restore: '<svg viewBox="0 0 10 10"><rect x=".5" y="2.5" width="7" height="7"/><path d="M2.5 2.5V.5h7v7h-2"/></svg>',
    close: '<svg viewBox="0 0 10 10"><path d="M0 0l10 10M10 0 0 10"/></svg>',
  };
  const bMax = h('button.win-btn', { type: 'button', title: L('Maximizar'), 'aria-label': L('Maximizar'), html: G.max, onclick: () => send('max') });
  document.body.append(h('div#win-ctrl', null,
    h('button.win-btn', { type: 'button', title: L('Minimizar'), 'aria-label': L('Minimizar'), html: G.min, onclick: () => send('min') }),
    bMax,
    h('button.win-btn.close', { type: 'button', title: L('Fechar'), 'aria-label': L('Fechar'), html: G.close, onclick: () => send('close') })));
  window.studioWinMax = (m) => {
    document.body.classList.toggle('win-max', !!m);
    bMax.innerHTML = m ? G.restore : G.max;
    bMax.title = m ? L('Restaurar') : L('Maximizar');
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
