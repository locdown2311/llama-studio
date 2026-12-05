/* ============================================================ navegador interno
   Painel na conversa para o navegador do agente (browser_*): o agente pilota e
   o usuário assiste. Modo Página: iframe da mesma URL (nativo e rápido para
   localhost, mas noutra sessão e sem os sites que bloqueiam frame). Modo Ao
   vivo: a captura do navegador do agente; com "Assumir o mouse", o mouse e o
   teclado do usuário vão direto para a página e o agente fica bloqueado até
   devolver. */

const NAV = { open: false, mode: 'page', takeover: false, url: '', vw: 0, vh: 0, shotAt: 0 };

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
function navDock() {
  if (navEl) return navEl;
  const url = h('input.input.browser-url', { type: 'text', placeholder: 'URL — ex.: http://127.0.0.1:8791', 'aria-label': L('URL do navegador interno') });
  const go = h('button.btn.sm', { type: 'button', onclick: () => navGo(url.value) }, L('Ir'));
  const modePage = h('button', { type: 'button', onclick: () => navMode('page') }, L('Página'));
  const modeLive = h('button', { type: 'button', onclick: () => navMode('live') }, L('Ao vivo'));
  const take = h('button.btn.sm', { type: 'button', onclick: () => navTakeover(!NAV.takeover) }, L('Assumir o mouse'));
  const refresh = h('button.btn.sm', { type: 'button', onclick: () => navRefresh(true) }, L('Atualizar'));
  const close = h('button.icon-btn', { type: 'button', 'aria-label': L('Fechar navegador'), html: svg('x'), onclick: () => navToggle(false) });
  const frame = h('iframe.browser-frame', { sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-modals', title: L('Navegador interno') });
  const shot = h('img.browser-shot', { alt: L('Página do navegador interno'), draggable: false, hidden: true });
  const empty = h('div.browser-empty.muted', null, L('Peça ao agente para abrir uma página, ou digite uma URL acima.'));
  const status = h('div.browser-status.muted');
  const view = h('div.browser-view', null, frame, shot, empty);
  const bar = h('div.browser-bar', null, url, go, h('div.seg.sm', null, modePage, modeLive), take, refresh, close);
  navEl = h('div.browser-dock', null, bar, view, status);
  navEl._url = url; navEl._go = go; navEl._modePage = modePage; navEl._modeLive = modeLive;
  navEl._take = take; navEl._frame = frame; navEl._shot = shot; navEl._empty = empty; navEl._status = status;
  // entrada do usuário no modo Ao vivo com o mouse assumido
  const pos = (e) => { const r = shot.getBoundingClientRect(); return navToPage(e.clientX - r.left, e.clientY - r.top, r.width, r.height, NAV.vw, NAV.vh); };
  let lastMove = 0;
  shot.addEventListener('mousedown', (e) => { if (!NAV.takeover) return; e.preventDefault(); shot.focus(); const p = pos(e); navInput({ op: 'mouse', kind: 'pressed', ...p }); });
  shot.addEventListener('mouseup', (e) => { if (!NAV.takeover) return; const p = pos(e); navInput({ op: 'mouse', kind: 'released', ...p }); });
  shot.addEventListener('mousemove', (e) => {
    if (!NAV.takeover || e.buttons !== 1) return;
    const now = Date.now(); if (now - lastMove < 80) return; lastMove = now;
    const p = pos(e); navInput({ op: 'mouse', kind: 'moved', ...p });
  });
  shot.addEventListener('wheel', (e) => { if (!NAV.takeover) return; e.preventDefault(); const p = pos(e); navInput({ op: 'mouse', kind: 'wheel', ...p, dx: e.deltaX, dy: e.deltaY }); }, { passive: false });
  shot.tabIndex = 0;
  shot.draggable = false;
  shot.addEventListener('keydown', (e) => {
    if (!NAV.takeover) return;
    if (e.key === 'Escape') { e.preventDefault(); navTakeover(false); return; }
    const kind = navKeyKind(e); if (!kind) return;
    e.preventDefault();
    navInput(kind === 'text' ? { op: 'text', text: e.key } : { op: 'key', key: e.key });
  });
  return navEl;
}

function navPlace() {
  const dock = navDock();
  if (!dock.isConnected) {
    const anchor = $('#coord-view');
    (anchor?.parentNode || $('#view-chat')).insertBefore(dock, anchor ? anchor.nextSibling : null);
  }
  return dock;
}

function navToggle(open) {
  NAV.open = open === undefined ? !NAV.open : !!open;
  const dock = navPlace();
  dock.hidden = !NAV.open;
  $('#browser-btn')?.classList.toggle('on', NAV.open);
  if (NAV.open) navRefresh();
}

function navMode(mode) {
  NAV.mode = mode;
  const dock = navEl; if (!dock) return;
  dock._modePage.classList.toggle('on', mode === 'page');
  dock._modeLive.classList.toggle('on', mode === 'live');
  dock._take.hidden = mode !== 'live';
  navShow();
  if (mode === 'live') navRefreshShot();
}

function navTakeover(on) {
  if (on && NAV.mode !== 'live') navMode('live');
  api('/api/browser/input', { op: 'takeover', on }).then((r) => {
    NAV.takeover = !!r.takeover;
    navDrawTakeover();
    if (!NAV.takeover) navRefresh();
  }).catch((e) => toast(e.message, 'err'));
}

function navDrawTakeover() {
  const dock = navEl; if (!dock) return;
  dock._take.textContent = NAV.takeover ? L('Devolver ao agente') : L('Assumir o mouse');
  dock._shot.classList.toggle('takeover', NAV.takeover);
  navShow();
}

async function navRefresh(forceShot) {
  const dock = navEl; if (!dock || !NAV.open) return;
  try {
    const st = await api('/api/browser/state');
    NAV.url = st.url || ''; NAV.vw = st.w || 0; NAV.vh = st.h || 0;
    NAV.takeover = !!st.takeover;
    if (dock._url.value !== NAV.url) dock._url.value = NAV.url;
    navDrawTakeover();
    navShow();
    if (NAV.mode === 'live' && (forceShot || st.has_page)) navRefreshShot();
  } catch (e) { /* sem o painel aberto não há o que mostrar */ }
}

async function navRefreshShot() {
  const dock = navEl; if (!dock || NAV.mode !== 'live') return;
  try {
    const r = await api('/api/browser/shot');
    if (r.shot) { dock._shot.src = r.shot; NAV.shotAt = Date.now(); }
  } catch (e) { /* sem página aberta: o estado já avisa */ }
}

function navShow() {
  const dock = navEl; if (!dock) return;
  const has = !!NAV.url && NAV.url !== 'about:blank';
  dock._empty.hidden = has;
  dock._frame.hidden = !has || NAV.mode !== 'page';
  dock._shot.hidden = !has || NAV.mode !== 'live';
  if (has && NAV.mode === 'page' && dock._frame.src !== NAV.url) dock._frame.src = NAV.url;
  dock._status.textContent = NAV.takeover
    ? L('Você está com o mouse — o agente está pausado. Clique e digite na página; Esc devolve o mouse.')
    : (has ? NAV.url : L('Navegador fechado.'));
}

/** POST de entrada no takeover; depois, atualiza a captura. */
let navInputAt = 0;
async function navInput(body) {
  try {
    await api('/api/browser/input', body);
    const now = Date.now();
    if (now - navInputAt > 250) { navInputAt = now; setTimeout(() => navRefreshShot(), 150); }
  } catch (e) { toast(e.message, 'err'); }
}

/** Navegar pela barra do painel: vai pelo agente (mesma sessão), não pelo iframe. */
async function navGo(raw) {
  let url = String(raw || '').trim();
  if (!url) return;
  if (!url.includes('://') && !url.startsWith('about:')) url = 'https://' + url;
  if (navIsOwnOrigin(url)) { toast(L('Essa é a origem do próprio studio — não dá para abrir o app dentro dele mesmo.'), 'err'); return; }
  try {
    await api('/api/tools/call', { name: 'browser_navigate', arguments: JSON.stringify({ url }), ws: (typeof wsOf === 'function' && typeof cur === 'function') ? wsOf(cur()) : '' });
    navRefresh(true);
  } catch (e) { toast(e.message, 'err'); }
}

/** Chamado depois de uma ferramenta browser_* do agente: abre o painel na primeira navegação e acompanha. */
function navAfterTool(name) {
  if (name === 'browser_navigate' && !NAV.open) navToggle(true);
  else if (NAV.open) navRefresh();
}

// botão no cabeçalho da conversa
(function navInit() {
  const b = $('#browser-btn');
  if (!b) return;
  b.innerHTML = svg('globe');
  b.addEventListener('click', () => navToggle());
  navMode('page');
})();
