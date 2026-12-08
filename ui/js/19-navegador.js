/* ============================================================ navegador interno
   Painel na conversa para o navegador do agente (browser_*): o agente pilota e
   o usuário assiste. Modo Página: iframe da mesma URL (nativo e rápido para
   localhost, mas noutra sessão e sem os sites que bloqueiam frame). Modo Ao
   vivo: a captura do navegador do agente; com "Assumir o mouse", o mouse e o
   teclado do usuário vão direto para a página e o agente fica bloqueado até
   devolver. */

/** Cada conversa tem a sua aba no navegador interno: o painel mostra só a da conversa aberta (NAV.conv). */
const NAV_CONVS = new Set(); // conversas com aba aberta no navegador interno
const NAV_BUSY = new Map(); // conversa -> ferramentas browser_* rodando agora
const NAV_SHOWN = new Set(); // conversas em que o painel do navegador estava à mostra
const NAV_HIDDEN = new Set(); // conversas em que você escondeu o painel pelo ícone (o agente não reabre)

/** O ícone do navegador no topo da conversa: apagado, aceso (a conversa tem aba) ou animado (o agente usando). */
function navIcon() {
  const conv = navConv();
  chatHeader?.setBrowserTab(NAV_BUSY.get(conv) ? 'busy' : NAV_CONVS.has(conv) ? 'open' : '');
}
/** Uma ferramenta browser_* começou ou terminou nesta conversa. */
function navBusy(conv, on) {
  if (!conv) return;
  const n = Math.max(0, (NAV_BUSY.get(conv) || 0) + (on ? 1 : -1));
  if (n) NAV_BUSY.set(conv, n); else NAV_BUSY.delete(conv);
  if (on) NAV_CONVS.add(conv);
  navIcon();
}
/** Clique no ícone: mostra ou esconde o painel. A aba continua aberta; ela só fecha (e o navegador desliga, se
 *  for a última) pelo X da aba ou por "Fechar o navegador". */
function navIconClick() {
  const showing = NAV.open && S.wsTab === 'browser' && $('#ws').offsetWidth > 0;
  if (showing) { NAV_SHOWN.delete(navConv()); NAV_HIDDEN.add(navConv()); navHide(); navIcon(); return; }
  navToggle(true);
}
/** Depois de recarregar a página o studio não sabe quais conversas têm aba: pergunta ao abrir cada uma. */
const NAV_ASKED = new Set();
function navProbe(conv) {
  if (!conv || NAV_CONVS.has(conv) || NAV_ASKED.has(conv)) return;
  NAV_ASKED.add(conv);
  api('/api/browser/state?conv=' + encodeURIComponent(conv)).then((st) => {
    if (st?.has_page) { NAV_CONVS.add(conv); if (navConv() === conv) navIcon(); }
  }).catch(() => {});
}
function navConv() { return S.curId || ''; }
const navQ = () => '?conv=' + encodeURIComponent(NAV.conv || navConv());

const NAV = { conv: '', open: false, mode: store.get('navMode', 'live') === 'page' ? 'page' : 'live', takeover: false, url: '', vw: 0, vh: 0, shotAt: 0, stream: '', streaming: false, streamFail: 0, revision: 0 };

/** Ao vivo de verdade: o <img> recebe a transmissão MJPEG do navegador do agente (um quadro a cada mudança
 *  da página). Só fica ligada com a aba visível; se falhar, volta para a captura a cada 2,5 s por 1 minuto. */
function navStreamSync() {
  const dock = navEl; if (!dock) return;
  const has = !!NAV.url && NAV.url !== 'about:blank' && !/^chrome-error:/.test(NAV.url);
  const want = NAV.open && S.wsTab === 'browser' && NAV.mode === 'live' && has && !!NAV.stream && !document.hidden && Date.now() - NAV.streamFail > 60000;
  if (want && !NAV.streaming) { NAV.streaming = true; dock._shot.src = NAV.stream + '&t=' + Date.now(); }
  else if (!want && NAV.streaming) { NAV.streaming = false; dock._shot.removeAttribute('src'); }
}
document.addEventListener('visibilitychange', () => { try { navStreamSync(); } catch { /* ainda carregando */ } });

/** escala: quantos px da página cabem em 1 px exibido da captura. */
function navScale(dispW, vw) { return vw > 0 && dispW > 0 ? vw / dispW : 1; }
/** clique na captura (px exibidos, relativo ao elemento) -> px da página. */
function navToPage(cx, cy, dispW, dispH, vw, vh) {
  const s = navScale(dispW, vw);
  return { x: Math.max(0, Math.min(vw, Math.round(cx * s))), y: Math.max(0, Math.min(vh, Math.round(cy * s))) };
}
/** a URL é a origem do próprio studio (nunca abrir o app dentro dele mesmo). */
function navIsOwnOrigin(url) {
  try { return new URL(url).origin === location.origin; } catch (_) { return false; }
}
/** tecla do teclado no takeover: 'text' (caractere), o nome da tecla especial, ou null (ignorar). */
function navKeyKind(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key && e.key.length === 1) return 'text';
  const special = ['Enter', 'Tab', 'Escape', 'Backspace', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'PageDown', 'PageUp', 'Delete', 'Home', 'End'];
  return special.includes(e.key) ? e.key : null;
}

let navEl = null;
let navUi = null;
/** O painel do navegador mora na aba "Navegador" do painel da direita (como no Codex): barra com voltar,
 *  avançar, recarregar e o endereço; a página ocupa o resto da altura. */
function navDock() {
  if (navEl) return navEl;
  // o painel do navegador já existe no espaço de trabalho (WorkspacePanel): o Vue monta direto nele
  navEl = $('#ws-browser > .browser-dock');
  let lastMove = 0;
  const pos = (e) => { const r = e.currentTarget.getBoundingClientRect(); return navToPage(e.clientX - r.left, e.clientY - r.top, r.width, r.height, NAV.vw, NAV.vh); };
  navUi = window.StudioChat.mountInternalBrowser(navEl, {
    mode: NAV.mode,
    labels: liveLabels(() => ({
      back: L('Voltar'), forward: L('Avançar'), reload: L('Recarregar'),
      address: L('URL do navegador interno'), placeholder: L('Digite um endereço'),
      live: L('Ao vivo'), liveTitle: L('Mostrando a tela do navegador do agente'), more: L('Mais opções'),
      page: L('Página'), pageDetail: L('A página de verdade, rápida (sites que bloqueiam ficam em branco)'),
      liveDetail: L('A tela do navegador do agente, como ele vê'),
      release: L('Devolver ao agente'), takeover: L('Assumir o mouse'),
      takeoverDetail: L('Você clica e digita na tela ao vivo; o agente espera'),
      system: L('Abrir no navegador do sistema'), close: L('Fechar o navegador'),
      browser: L('Navegador interno'), pageImage: L('Página do navegador interno'),
      failed: L('A página não abriu. Confira o endereço (e se o servidor está ligado).'),
      empty: L('Digite um endereço acima ou peça ao agente para abrir uma página. Ele navega aqui e você acompanha.'),
      takeoverMessage: L('Você está com o mouse: o agente está pausado. Esc devolve.'),
    })),
    icons: {
      back: svg('arrowLeft'), forward: svg('arrowRight'), reload: svg('refresh'), more: svg('more'),
      page: svg('globe'), live: svg('eye'), external: svg('external'), close: svg('x'),
    },
    actions: {
      history: navHist, go: navGo, mode: navMode, takeover: navTakeover,
      close: () => navToggle(false),
      system: () => window.open(NAV.url, '_blank', 'noopener'),
      // entrada do usuário no modo Ao vivo com o mouse assumido
      shotInput: (kind, e) => {
        if (!NAV.takeover) return;
        if (kind === 'pressed') { e.preventDefault(); e.currentTarget.focus(); }
        if (kind === 'moved') {
          if (e.buttons !== 1) return;
          const now = Date.now(); if (now - lastMove < 80) return; lastMove = now;
        }
        if (kind === 'wheel') { e.preventDefault(); navInput({ op: 'mouse', kind, ...pos(e), dx: e.deltaX, dy: e.deltaY }); return; }
        navInput({ op: 'mouse', kind, ...pos(e) });
      },
      shotKey: (e) => {
        if (!NAV.takeover) return;
        if (e.key === 'Escape') { e.preventDefault(); navTakeover(false); return; }
        const kind = navKeyKind(e); if (!kind) return;
        e.preventDefault();
        navInput(kind === 'text' ? { op: 'text', text: e.key } : { op: 'key', key: e.key });
      },
      shotError: () => {
        if (!NAV.streaming) return;
        NAV.streaming = false;
        NAV.streamFail = Date.now();
        navRefreshShot();
      },
    },
  });
  const shot = $('.browser-shot', navEl);
  Object.assign(navEl, { _frame: $('.browser-frame', navEl), _shot: shot });
  return navEl;
}

function navPlace() {
  return navDock();
}

let navPrevTab = 'files';
let navClosing = false;
/** Mostra o painel da direita (também na tela inicial, onde ele fica escondido por padrão). */
function navRevealWs() {
  if (document.body.classList.contains('conv-empty') && !MQ_WS.matches) { document.body.classList.add('ws-force'); S._wsForceId = S.curId; applyLayout(); }
  if (!$('#ws').offsetWidth) toggleWs();
}
async function navToggle(open) {
  if (navClosing) return;
  NAV.open = open === undefined ? !(NAV.open && S.wsTab === 'browser' && $('#ws').offsetWidth > 0) : !!open;
  workspacePanel.browserOpen = NAV.open;
  chatHeader?.setBrowserOpen(NAV.open);
  if (NAV.open) {
    NAV.conv = navConv();
    NAV_CONVS.add(NAV.conv);
    NAV_SHOWN.add(NAV.conv);
    NAV_HIDDEN.delete(NAV.conv);
    navIcon();
    navPlace();
    if (S.wsTab !== 'browser') navPrevTab = S.wsTab || 'files';
    navRevealWs();
    setWsTab('browser');
  } else {
    navClosing = true;
    const conv = NAV.conv || navConv();
    NAV_CONVS.delete(conv);
    NAV_SHOWN.delete(conv);
    NAV_HIDDEN.delete(conv);
    navHide();
    navIcon();
    // fecha só a aba desta conversa (o navegador continua para as outras)
    try { await api('/api/browser/close', { conv }); }
    catch (error) { toast(L('Não foi possível fechar o navegador: {0}', error.message), 'err'); }
    finally { navClosing = false; }
  }
}

/** Tira o painel da tela sem fechar a aba (ela continua aberta para a conversa dela). */
function navHide() {
  NAV.revision++;
  clearInterval(navTimer);
  clearTimeout(navCursorHide);
  if (NAV.streaming) { NAV.streaming = false; navEl?._shot?.removeAttribute('src'); }
  navUi?.unmount();
  navUi = null;
  navEl = null;
  Object.assign(NAV, { open: false, url: '', typed: '', title: '', takeover: false, vw: 0, vh: 0, stream: '', streaming: false, shotAt: 0, streamFail: 0 });
  workspacePanel.browserOpen = false;
  chatHeader?.setBrowserOpen(false);
  workspacePanel.browserLabel = ''; workspacePanel.browserTitle = '';
  if (S.wsTab === 'browser') setWsTab(navPrevTab === 'browser' ? 'files' : navPrevTab);
}

/** Trocou de conversa: o painel passa a mostrar a aba dela, ou some se ela não usa o navegador. */
function navConvChanged() {
  const conv = navConv();
  navIcon();
  navProbe(conv);
  if (NAV.conv === conv) return;
  if (navEl || NAV.open) navHide();
  NAV.conv = conv;
  // a conversa tem aba: o painel volta como estava nela (escondido pelo ícone, continua escondido)
  if (NAV_CONVS.has(conv) && NAV_SHOWN.has(conv)) navToggle(true);
}

/** A aba ficou visível: atualiza e liga a atualização do modo Ao vivo. */
let navTimer = 0;
function navOnShow() {
  if (navClosing) return;
  if (NAV.conv !== navConv()) { NAV.conv = navConv(); NAV.url = ''; NAV.stream = ''; }
  NAV_CONVS.add(NAV.conv);
  NAV_SHOWN.add(NAV.conv);
  NAV_HIDDEN.delete(NAV.conv);
  navIcon();
  navPlace();
  if (!NAV.open) { NAV.open = true; workspacePanel.browserOpen = true; chatHeader?.setBrowserOpen(true); }
  navShow();
  navRefresh(true);
  clearInterval(navTimer);
  navTimer = setInterval(() => {
    if (S.wsTab !== 'browser' || !NAV.open || document.hidden || !$('#ws').offsetWidth) return;
    if (NAV.mode === 'live' && !NAV.takeover && !NAV.streaming) navRefreshShot();
    navRefresh(false);
  }, 2500);
}

function navMode(mode) {
  NAV.mode = mode;
  store.set('navMode', mode);
  navShow();
  if (mode === 'live') navRefreshShot();
}

function navTakeover(on) {
  const dock = navEl;
  if (on && NAV.mode !== 'live') navMode('live');
  api('/api/browser/input', { op: 'takeover', on, conv: NAV.conv }).then((r) => {
    if (dock !== navEl || !NAV.open) return;
    NAV.takeover = !!r.takeover;
    navShow();
    if (NAV.takeover) {
      window.StudioChat.afterChatUpdate(() => { if (dock === navEl && NAV.takeover) dock?._shot.focus(); });
    } else navRefresh(true);
  }).catch((e) => toast(e.message, 'err'));
}

async function navRefresh(forceShot) {
  const dock = navEl; if (!dock || !NAV.open) return;
  try {
    const st = await api('/api/browser/state' + navQ());
    if (dock !== navEl || !NAV.open) return;
    const changed = (st.url || '') !== NAV.url;
    NAV.url = st.url || ''; NAV.title = st.title || ''; NAV.vw = st.w || 0; NAV.vh = st.h || 0;
    NAV.takeover = !!st.takeover; NAV.stream = st.stream || '';
    navShow();
    if (NAV.mode === 'live' && (forceShot || changed) && st.has_page) navRefreshShot();
  } catch (e) { /* navegador ainda fechado */ }
}

async function navRefreshShot() {
  const dock = navEl; if (!dock || !NAV.open || NAV.mode !== 'live') return;
  navStreamSync();
  if (NAV.streaming) return;
  try {
    const r = await api('/api/browser/shot' + navQ());
    if (dock !== navEl || !NAV.open || NAV.mode !== 'live') return;
    if (r.shot) { dock._shot.src = r.shot; NAV.shotAt = Date.now(); }
  } catch (e) { /* sem página aberta */ }
}

function navShow() {
  const dock = navEl; if (!dock) return;
  const failed = /^chrome-error:/.test(NAV.url);
  const has = !!NAV.url && NAV.url !== 'about:blank' && !failed;
  Object.assign(navUi.state, {
    hasPage: has, failed, mode: NAV.mode, takeover: NAV.takeover,
    url: NAV.url, address: failed ? NAV.typed || '' : NAV.url,
  });
  if (has && NAV.mode === 'page' && dock._frame.dataset.url !== NAV.url) { dock._frame.dataset.url = NAV.url; dock._frame.src = NAV.url; }
  else if ((!has || NAV.mode !== 'page') && dock._frame.dataset.url) {
    delete dock._frame.dataset.url;
    dock._frame.src = 'about:blank';
  }
  // a aba mostra o site aberto
  let host = ''; try { host = new URL(NAV.url).host; } catch { /* sem página */ }
  workspacePanel.browserLabel = has ? (NAV.title || host || L('Navegador')).slice(0, 28) : '';
  workspacePanel.browserTitle = has ? (NAV.title ? NAV.title + ' — ' : '') + NAV.url : '';
  navStreamSync();
}

/** Voltar, avançar e recarregar: no navegador do agente; o modo Página acompanha pela URL. */
async function navHist(op) {
  try {
    await api('/api/browser/input', { op, conv: NAV.conv });
    if (op === 'reload' && navEl) navEl._frame.dataset.url = '';
    setTimeout(() => navRefresh(true), 350);
  } catch (e) {
    // o navegador do agente ainda não abriu: recarrega só a vista
    if (op === 'reload' && navEl && NAV.url) { navEl._frame.dataset.url = ''; navShow(); } else toast(e.message, 'err');
  }
}

/** POST de entrada no takeover; depois, atualiza a captura. */
let navInputAt = 0;
async function navInput(body) {
  try {
    await api('/api/browser/input', { ...body, conv: NAV.conv });
    const now = Date.now();
    if (now - navInputAt > 250) { navInputAt = now; setTimeout(() => navRefreshShot(), 150); }
  } catch (e) { toast(e.message, 'err'); }
}

/** Navegar pela barra do painel: vai pelo agente (mesma sessão), não pelo iframe. */
async function navGo(raw) {
  let url = String(raw || '').trim();
  if (!url) return;
  // sem esquema: localhost, IP e endereço com porta vão por http (servidor de desenvolvimento); o resto, https
  if (!url.includes('://') && !url.startsWith('about:')) url = (/^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|\[?::1)|^[^/]+:\d+(\/|$)/i.test(url) ? 'http://' : 'https://') + url;
  NAV.typed = url;
  if (navIsOwnOrigin(url)) { toast(L('Essa é a origem do próprio studio — não dá para abrir o app dentro dele mesmo.'), 'err'); return; }
  try {
    await api('/api/tools/call', { name: 'browser_navigate', arguments: JSON.stringify({ url }), run: NAV.conv || navConv(), ws: (typeof wsOf === 'function' && typeof cur === 'function') ? wsOf(cur()) : '' });
    navRefresh(true);
  } catch (e) { toast(e.message, 'err'); }
}

/* ---- cursor da IA no Ao vivo: vai até o elemento, mostra o que vai fazer e "clica" */
/** Ponto da página (px CSS) -> ponto dentro da vista, considerando a captura encaixada (contain, no topo). */
function navPagePoint(x, y) {
  const shot = navEl?._shot;
  if (!shot || !NAV.vw) return null;
  const W = shot.clientWidth, H = shot.clientHeight;
  const nw = shot.naturalWidth || NAV.vw, nh = shot.naturalHeight || NAV.vh;
  const k = Math.min(W / nw, H / nh);
  const dx = (W - nw * k) / 2;
  const sx = nw / NAV.vw; // captura x página (1 sem escala)
  return { left: dx + x * sx * k, top: y * sx * k };
}
let navCursorHide = 0;
/** O cursor da IA (desenhado pelo InternalBrowser) vai até o ponto; na primeira vez entra de baixo à esquerda. */
function navCursorTo(x, y, label, kind) {
  const p = navPagePoint(x, y);
  if (!navUi || !p) return;
  clearTimeout(navCursorHide);
  const text = (kind === 'type' ? L('Digitando em') : L('Clicando em')) + (label ? ` “${label}”` : '');
  const was = navUi.state.cursor;
  if (!was?.on) {
    navUi.state.cursor = { on: true, jump: true, left: p.left - 60, top: p.top + 50, label: text, rings: [] };
    requestAnimationFrame(() => requestAnimationFrame(() => { navUi && (navUi.state.cursor = { ...navUi.state.cursor, jump: false, left: p.left, top: p.top }); }));
  } else navUi.state.cursor = { ...was, jump: false, left: p.left, top: p.top, label: text };
  navCursorHide = setTimeout(() => { if (navUi?.state.cursor) navUi.state.cursor = { ...navUi.state.cursor, on: false }; }, 4500);
}
/** "Clica": um anel que some em 0,7 s. */
function navCursorClick() {
  const c = navUi?.state.cursor; if (!c?.on) return;
  const id = uid();
  navUi.state.cursor = { ...c, rings: [...c.rings, id] };
  setTimeout(() => { const now = navUi?.state.cursor; if (now) navUi.state.cursor = { ...now, rings: now.rings.filter((r) => r !== id) }; }, 700);
}
/** Antes de browser_click/browser_type: só com o painel em Ao vivo e visível; atrasa o agente menos de 1 s. */
async function navBeforeTool(name, args, conv) {
  if (conv && conv !== NAV.conv) return;
  if (!NAV.open || NAV.mode !== 'live' || S.wsTab !== 'browser' || !$('#ws').offsetWidth || NAV.takeover) return;
  const id = Number(args.id); if (!id) return;
  try {
    const r = await api('/api/browser/input', { op: 'locate', id, conv: NAV.conv });
    if (!r.ok || !r.at) return;
    await navRefreshShot(); // a página pode ter rolado até o elemento
    navCursorTo(r.at.x, r.at.y, r.at.label, name === 'browser_type' ? 'type' : 'click');
    await new Promise((ok) => setTimeout(ok, 650));
    navCursorClick();
    await new Promise((ok) => setTimeout(ok, 180));
  } catch { /* sem o cursor, a ferramenta segue normal */ }
}

/** Chamado depois de uma ferramenta browser_* do agente: abre o painel na primeira navegação e acompanha. */
function navAfterTool(name, revision = NAV.revision, conv = '') {
  // outra conversa mexeu na aba dela: o painel desta não muda; quando você abrir aquela, o navegador aparece lá
  if (conv && conv !== navConv()) { if (name === 'browser_navigate') { NAV_CONVS.add(conv); if (!NAV_HIDDEN.has(conv)) NAV_SHOWN.add(conv); } return; }
  if (navClosing || revision !== NAV.revision) return;
  // o modelo clicou, digitou ou rodou script: só o Ao vivo mostra o estado da página dele (a Página é outra sessão)
  if (NAV.mode === 'page' && /^browser_(click|type|press|eval)$/.test(name)) { NAV.mode = 'live'; navShow(); }
  // primeira navegação abre o painel; se você o escondeu pelo ícone, ele fica escondido (o ícone mostra o uso)
  if (name === 'browser_navigate' && !(NAV.open && S.wsTab === 'browser')) { if (!NAV_HIDDEN.has(navConv())) navToggle(true); else navIcon(); }
  else if (NAV.open) { navRefresh(true); if (NAV.mode === 'live') navRefreshShot(); }
}
