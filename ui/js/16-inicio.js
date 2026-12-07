/* llama studio - início (init) */
'use strict';

async function init() {
  translateStatic();
  applyTheme();
  for (const [v] of SET_EMBED) {
    const sec = $('#view-' + v); const page = sec?.querySelector('.page');
    if (!page) continue;
    $('#set-pane').append(h('div.set-embed', { dataset: { v }, hidden: true }, page));
    sec.remove();
  }
  const navIcons = { chat: 'newtask', addons: 'puzzle', skills: 'sparkles', mcp: 'plug', plugins: 'puzzle', personas: 'user', tools: 'wrench', server: 'server', settings: 'gear', calendar: 'calendar', videos: 'film', artifacts: 'layers', procs: 'cpu', coord: 'users', publicar: 'git', bots: 'bot' in ICONS ? 'bot' : 'sparkles' };
  const navLabels = { chat: L('Nova tarefa'), addons: L('Plugins'), skills: L('Habilidades'), mcp: L('Conectores'), plugins: L('Plugins'), personas: L('Personalidades'), tools: L('Utilitários'), server: L('Servidor'), settings: L('Configurações'), calendar: L('Calendário'), videos: L('Vídeos'), artifacts: L('Artefatos'), procs: L('Processos'), coord: L('Equipes'), publicar: L('Publicar'), bots: L('Robôs') };
  $$('.nav-item[data-view]').forEach((b) => {
    b.innerHTML = svg(navIcons[b.dataset.view]) + `<span>${navLabels[b.dataset.view]}</span>`;
    b.title = navLabels[b.dataset.view]; b.setAttribute('aria-label', navLabels[b.dataset.view]);
    b.addEventListener('click', () => {
      if (b.dataset.view === 'chat') {
        const c = cur();
        if (!c || c.messages.length || (S.info.conversationWorkspaces && !usesConversationWorkspace(c))) newConv();
        setView('chat');
      }
      else setView(b.dataset.view);
    });
  });
  // "Mais": calendário, processos e vídeos, abre e fecha (lembra); abre sozinho se a página aberta está ali
  const more = $('#nav-more'), moreList = $('#nav-more-list');
  const setMore = (on) => { moreList.hidden = !on; more.setAttribute('aria-expanded', String(on)); more.classList.toggle('open', on); store.set('navMore', on); };
  more.innerHTML = svg('more') + `<span>${L('Mais')}</span>` + svg('chev');
  more.addEventListener('click', () => setMore(moreList.hidden));
  setMore(store.get('navMore', false));
  applyVideosNav();
  $('.search-ico').innerHTML = svg('search');
  $('#search').addEventListener('input', () => renderConvList());
  $('#bins-check').append(ic('refresh'), L('Procurar versões novas'));
  $('#bins-check').addEventListener('click', () => loadBins(true, true));
  $('#persona-new').append(ic('plus'), L('Nova personalidade'));
  $('#persona-new').addEventListener('click', () => editPersona(null));
  $('#pick-persona').addEventListener('click', () => togglePop('#pop-persona', fillPersonaPop));
  $('#conv-menu-btn').innerHTML = svg('more');
  $('#conv-menu-btn').addEventListener('click', () => togglePop('#pop-conv', fillConvMenu));
  $('#toggle-ws').innerHTML = svg('panel');
  initChatHistory();
  $('#export-btn').innerHTML = svg('download');
  $('#export-btn').addEventListener('click', () => togglePop('#pop-export', fillExportPop));
  $('#ws-refresh').innerHTML = svg('refresh');
  // abas do painel: ícone sempre, nome só na aba aberta (cabe num painel estreito)
  const WS_TAB_IC = { files: 'folder', notebook: 'book', artifact: 'eye', browser: 'globe' };
  $$('.ws-tabs button[data-tab]').forEach((b) => {
    const ico = WS_TAB_IC[b.dataset.tab]; if (!ico) return;
    const t = b.textContent.trim();
    b.title = t; b.setAttribute('aria-label', t);
    b.replaceChildren(h('span.wt-i', { html: svg(ico) }), h('span.wt-l', null, t));
    // o navegador fecha pela própria aba (o × aparece com o mouse em cima ou com a aba aberta)
    if (b.dataset.tab === 'browser') b.append(h('span.wt-x', { role: 'button', tabindex: 0, title: L('Fechar o navegador'), 'aria-label': L('Fechar o navegador'), html: svg('x'),
      onclick: (e) => { e.stopPropagation(); navToggle(false); },
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); navToggle(false); } } }));
  });
  initWsResize();
  $('#ws-open').innerHTML = svg('external');
  $('.drop-icon').innerHTML = svg('pin');
  $('#plus-btn').innerHTML = svg('plus');
  initWsTabs();
  applyLayout();
  MQ_WS.addEventListener('change', applyLayout); MQ_SIDE.addEventListener('change', applyLayout);
  $('#scrim').addEventListener('click', closeDrawers);
  $('#side-btn').innerHTML = svg('menu');
  $('#side-btn').addEventListener('click', () => (MQ_SIDE.matches ? toggleSide() : setSideCollapsed(false)));
  $('#side-collapse').addEventListener('click', () => (MQ_SIDE.matches ? toggleSide(false) : setSideCollapsed(true)));
  initSideResize();
  $('#ws-close').innerHTML = svg('x');
  $('#ws-close').addEventListener('click', closeDrawers);
  document.addEventListener('keydown', (e) => {
    if (!activeDrawer || $('#app').inert) return;
    if (e.key === 'Escape') { e.preventDefault(); closeDrawers(); }
    if (e.key === 'Tab') {
      if (activeDrawer === 'side') keepTabInside(e, $('#side'));
      else keepTabInside(e, $('.composer-wrap'), $('#ws'));
    }
  });
  $('#toggle-ws').addEventListener('click', toggleWs);
  $('#ws-refresh').addEventListener('click', () => {
    S.ws.fresh.clear();
    refreshTree();
    if (S.ws.explorer === 'changes' && cur()?.messages.length) refreshChanges(cur(), true);
    syncGitExplorer(true);
  });
  $('#ws-open').addEventListener('click', () => api('/api/reveal', { path: '.', ws: S.ws.path }));
  $('#ws-path').addEventListener('click', chooseWorkspace);

  const ed = editor();
  ed.setAttribute('aria-label', L('Mensagem'));
  ed.addEventListener('keydown', (e) => {
    if (mention && $('#pop-mention').classList.contains('open') && mention.items.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); mention.index = (mention.index + 1) % mention.items.length; drawMention(); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); mention.index = (mention.index - 1 + mention.items.length) % mention.items.length; drawMention(); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); chooseMention(mention.index); return; }
      if (e.key === 'Escape') { e.preventDefault(); closeMention(); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(e.ctrlKey || e.metaKey); return; }
    if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); document.execCommand('insertLineBreak'); }
  });
  ed.addEventListener('input', () => {
    if (!ed.textContent.trim() && !ed.querySelector('.pill')) ed.innerHTML = '';
    saveRange(); checkMention(); updatePickers(); updateSendBtn();
  });
  ed.addEventListener('keyup', saveRange);
  ed.addEventListener('mouseup', saveRange);
  ed.addEventListener('blur', () => { saveRange(); setTimeout(closeMention, 150); });
  ed.addEventListener('paste', (e) => {
    e.preventDefault();
    const imgs = [...(e.clipboardData?.items || [])].filter((i) => i.kind === 'file' && i.type.startsWith('image/')).map((i) => i.getAsFile()).filter(Boolean);
    if (imgs.length) { saveRange(); imgs.forEach(pasteImage); return; }
    if (e.clipboardData?.files?.length) { saveRange(); handleDrop(e.clipboardData); return; }
    const text = e.clipboardData.getData('text/plain');
    if (text) document.execCommand('insertText', false, text);
  });
  ed.addEventListener('drop', (e) => e.preventDefault());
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

  $('#send').addEventListener('click', send);
  initDictation();
  $('#plus-btn').addEventListener('click', () => togglePop('#pop-plus', fillPlusPop));
  $('#pick-model').addEventListener('click', () => togglePop('#pop-model', fillModelPop));
  $('#pick-skills').addEventListener('click', () => togglePop('#pop-skills', fillSkillsPop));
  $('#pick-mcp').addEventListener('click', () => togglePop('#pop-mcp', fillMcpPop));
  $('#pick-ws').addEventListener('click', () => togglePop('#pop-ws', fillWsPop));
  $('#ctx-meter').addEventListener('click', () => togglePop('#pop-ctx', fillCtxPop));
  $('#nim-meter').addEventListener('click', () => togglePop('#pop-limits', fillLimitsPop));
  $('#pick-approve').addEventListener('click', () => togglePop('#pop-approve', fillApprovePop));
  $('#approval-shortcut').addEventListener('click', () => togglePop('#pop-approve', fillApprovePop));
  $('#pick-auto').addEventListener('click', () => togglePop('#pop-auto', fillAutoPop));
  $('#pick-plan').addEventListener('click', togglePlan);
  $('#more-btn').addEventListener('click', () => togglePop('#bar-more', updatePickers));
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
    S.info = await api('/api/state');
    if (S.info.cloud) $$('.nav-item[data-view="server"]').forEach((b) => b.remove());
    document.documentElement.classList.toggle('cloud', !!S.info.cloud);
    applySimple();
    // idioma: o programa guarda o escolhido (instalador ou menu); a interface segue, e o programa aprende o da interface
    if (S.info.lang && S.info.lang !== LANG && !S.settings.lang) { setLang(S.info.lang); return; }
    if (!S.info.lang || (S.settings.lang && S.info.lang !== S.settings.lang)) api('/api/config', { lang: LANG }).catch(() => {});
    S.ws.path = wsOf(cur()) || S.info.workspace;
    $('#app-ver').textContent = 'v' + (S.info.uiVersion || S.info.version || '');
    $('#app-ver').title = L('Programa {0}, interface {1}', S.info.version, S.info.uiVersion);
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
    if (old.length) { S.convs = S.convs.filter((c) => !old.includes(c)); saveConvs(); }
  }
  renderConvList();
  renderChat();
  renderTree();
  await Promise.all([loadSkills(), loadMcp(), checkHealth(), loadModels(), loadPlugins()]);
  if (!EXECUTOR) setTimeout(() => maybeOnboard(), 600);
  // tela de abertura enquanto o modelo carrega (o servidor pode estar subindo agora)
  for (let i = 0; i < 4 && S.llama && S.llama.state === 'stopped' && S.llama.config?.AutoStart; i++) { await new Promise((r) => setTimeout(r, 400)); await checkHealth(); }
  if (S.llama && ['loading', 'external-loading'].includes(S.llama.state)) showSplash();
  $('#sp-skip').addEventListener('click', () => hideSplash(false));
  $('#sp-logbtn').addEventListener('click', () => { hideSplash(false); setView('server'); });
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
  $('#input').dataset.placeholder = L('Pergunte algo ou peça uma tarefa');
  focusEditor(true);
  drawBgBar();
  setInterval(reconcileBg, 15000);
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
