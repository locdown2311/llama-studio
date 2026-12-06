/* ============================================================ navegador interno
   Painel na conversa para o navegador do agente (browser_*): o agente pilota e
   o usuário assiste. Modo Página: iframe da mesma URL (nativo e rápido para
   localhost, mas noutra sessão e sem os sites que bloqueiam frame). Modo Ao
   vivo: a captura do navegador do agente; com "Assumir o mouse", o mouse e o
   teclado do usuário vão direto para a página e o agente fica bloqueado até
   devolver. */

const NAV = { open: false, mode: 'page', takeover: false, url: '', vw: 0, vh: 0, shotAt: 0, stream: '', streaming: false, streamFail: 0, revision: 0 };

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
/** O painel do navegador mora na aba "Navegador" do painel da direita (como no Codex): barra com voltar,
 *  avançar, recarregar e o endereço; a página ocupa o resto da altura. */
function navDock() {
  if (navEl) return navEl;
  const ib = (icon, title, fn) => h('button.nav-ib', { type: 'button', title, 'aria-label': title, html: svg(icon), onclick: fn });
  const back = ib('arrowLeft', L('Voltar'), () => navHist('back'));
  const fwd = ib('arrowRight', L('Avançar'), () => navHist('forward'));
  const reload = ib('refresh', L('Recarregar'), () => navHist('reload'));
  const url = h('input.nav-url', { type: 'text', spellcheck: false, placeholder: L('Digite um endereço'), 'aria-label': L('URL do navegador interno'),
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); navGo(url.value); url.blur(); } if (e.key === 'Escape') { url.value = NAV.url; url.blur(); } },
    onfocus: () => url.select() });
  const more = ib('more', L('Mais opções'), (e) => navMenu(e.currentTarget));
  const frame = h('iframe.browser-frame', { sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-modals', title: L('Navegador interno'), referrerpolicy: 'no-referrer' });
  const shot = h('img.browser-shot', { alt: L('Página do navegador interno'), draggable: false, hidden: true,
    onerror: () => { if (!NAV.streaming) return; NAV.streaming = false; NAV.streamFail = Date.now(); navRefreshShot(); } });
  const empty = h('div.browser-empty', null,
    h('span.browser-empty-ico', { html: svg('globe') }),
    h('b', null, L('Navegador interno')),
    h('span.muted.browser-empty-msg'));
  const live = h('span.nav-live', { title: L('Mostrando a tela do navegador do agente') }, L('Ao vivo'));
  const takeBar = h('div.nav-takebar', { hidden: true }, h('span', null, L('Você está com o mouse: o agente está pausado. Esc devolve.')), h('button.btn.sm', { type: 'button', onclick: () => navTakeover(false) }, L('Devolver ao agente')));
  const view = h('div.browser-view', null, frame, shot, empty);
  const bar = h('div.nav-bar', null, back, fwd, reload, h('div.nav-url-wrap', null, live, url), more);
  navEl = h('div.browser-dock', null, bar, view, takeBar);
  Object.assign(navEl, { _emptyMsg: empty.querySelector('.browser-empty-msg'), _url: url, _frame: frame, _shot: shot, _empty: empty, _live: live, _takeBar: takeBar, _back: back, _fwd: fwd });
  // entrada do usuário no modo Ao vivo com o mouse assumido
  const pos = (e) => { const r = shot.getBoundingClientRect(); return navToPage(e.clientX - r.left, e.clientY - r.top, r.width, r.height, NAV.vw, NAV.vh); };
  let lastMove = 0;
  shot.addEventListener('mousedown', (e) => { if (!NAV.takeover) return; e.preventDefault(); shot.focus(); navInput({ op: 'mouse', kind: 'pressed', ...pos(e) }); });
  shot.addEventListener('mouseup', (e) => { if (!NAV.takeover) return; navInput({ op: 'mouse', kind: 'released', ...pos(e) }); });
  shot.addEventListener('mousemove', (e) => {
    if (!NAV.takeover || e.buttons !== 1) return;
    const now = Date.now(); if (now - lastMove < 80) return; lastMove = now;
    navInput({ op: 'mouse', kind: 'moved', ...pos(e) });
  });
  shot.addEventListener('wheel', (e) => { if (!NAV.takeover) return; e.preventDefault(); navInput({ op: 'mouse', kind: 'wheel', ...pos(e), dx: e.deltaX, dy: e.deltaY }); }, { passive: false });
  shot.tabIndex = 0;
  shot.addEventListener('keydown', (e) => {
    if (!NAV.takeover) return;
    if (e.key === 'Escape') { e.preventDefault(); navTakeover(false); return; }
    const kind = navKeyKind(e); if (!kind) return;
    e.preventDefault();
    navInput(kind === 'text' ? { op: 'text', text: e.key } : { op: 'key', key: e.key });
  });
  return navEl;
}

/** Menu "…": modo da exibição, assumir o mouse, abrir fora, fechar. */
function navMenu(anchor) {
  $$('.nav-menu').forEach((m) => m.remove());
  const r = anchor.getBoundingClientRect();
  let menu = null;
  const item = (icon, t, sub, fn, on) => h('button.menu-item' + (on ? '.on' : ''), { type: 'button', onclick: () => { menu.remove(); fn(); } }, ic(icon), h('span.mi-main', null, t, sub ? h('span.mi-sub', null, sub) : null));
  menu = h('div.ctx-menu.nav-menu', { style: { right: Math.max(8, innerWidth - r.right) + 'px', top: r.bottom + 4 + 'px' } },
    item('globe', L('Página'), L('A página de verdade, rápida (sites que bloqueiam ficam em branco)'), () => navMode('page'), NAV.mode === 'page'),
    item('eye', L('Ao vivo'), L('A tela do navegador do agente, como ele vê'), () => navMode('live'), NAV.mode === 'live'),
    h('div.menu-sep'),
    item('eye', NAV.takeover ? L('Devolver ao agente') : L('Assumir o mouse'), L('Você clica e digita na tela ao vivo; o agente espera'), () => navTakeover(!NAV.takeover)),
    NAV.url ? item('external', L('Abrir no navegador do sistema'), '', () => window.open(NAV.url, '_blank', 'noopener')) : null,
    h('div.menu-sep'),
    item('x', L('Fechar o navegador'), '', () => navToggle(false)));
  document.body.append(menu);
  setTimeout(() => document.addEventListener('mousedown', function off(e) { if (!menu.contains(e.target)) { menu.remove(); document.removeEventListener('mousedown', off); } }), 0);
}

function navPlace() {
  const dock = navDock();
  const host = $('#ws-browser');
  if (host && dock.parentNode !== host) host.replaceChildren(dock);
  return dock;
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
  $('#browser-btn')?.classList.toggle('on', NAV.open);
  if (NAV.open) {
    navPlace();
    if (S.wsTab !== 'browser') navPrevTab = S.wsTab || 'files';
    navRevealWs();
    setWsTab('browser');
  } else {
    navClosing = true;
    NAV.revision++;
    clearInterval(navTimer);
    clearTimeout(navCursorHide);
    navStreamSync();
    navEl?.remove();
    navEl = null;
    Object.assign(NAV, { url: '', typed: '', title: '', takeover: false, vw: 0, vh: 0, stream: '', streaming: false, shotAt: 0, streamFail: 0 });
    if (S.wsTab === 'browser') setWsTab(navPrevTab === 'browser' ? 'files' : navPrevTab);
    else $('#ws').classList.remove('has-browser');
    try { await api('/api/browser/close', {}); }
    catch (error) { toast(L('Não foi possível fechar o navegador: {0}', error.message), 'err'); }
    finally { navClosing = false; }
  }
}

/** A aba ficou visível: atualiza e liga a atualização do modo Ao vivo. */
let navTimer = 0;
function navOnShow() {
  if (navClosing) return;
  navPlace();
  if (!NAV.open) { NAV.open = true; $('#browser-btn')?.classList.add('on'); }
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
  api('/api/browser/input', { op: 'takeover', on }).then((r) => {
    if (dock !== navEl || !NAV.open) return;
    NAV.takeover = !!r.takeover;
    navShow();
    if (NAV.takeover) navEl?._shot.focus(); else navRefresh(true);
  }).catch((e) => toast(e.message, 'err'));
}

async function navRefresh(forceShot) {
  const dock = navEl; if (!dock || !NAV.open) return;
  try {
    const st = await api('/api/browser/state');
    if (dock !== navEl || !NAV.open) return;
    const changed = (st.url || '') !== NAV.url;
    NAV.url = st.url || ''; NAV.title = st.title || ''; NAV.vw = st.w || 0; NAV.vh = st.h || 0;
    NAV.takeover = !!st.takeover; NAV.stream = st.stream || '';
    if (document.activeElement !== dock._url) dock._url.value = /^chrome-error:/.test(NAV.url) ? (NAV.typed || '') : NAV.url;
    navShow();
    if (NAV.mode === 'live' && (forceShot || changed) && st.has_page) navRefreshShot();
  } catch (e) { /* navegador ainda fechado */ }
}

async function navRefreshShot() {
  const dock = navEl; if (!dock || !NAV.open || NAV.mode !== 'live') return;
  navStreamSync();
  if (NAV.streaming) return;
  try {
    const r = await api('/api/browser/shot');
    if (dock !== navEl || !NAV.open || NAV.mode !== 'live') return;
    if (r.shot) { dock._shot.src = r.shot; NAV.shotAt = Date.now(); }
  } catch (e) { /* sem página aberta */ }
}

function navShow() {
  const dock = navEl; if (!dock) return;
  const failed = /^chrome-error:/.test(NAV.url);
  const has = !!NAV.url && NAV.url !== 'about:blank' && !failed;
  dock._empty.hidden = has;
  dock._empty.classList.toggle('err', failed);
  dock._emptyMsg.textContent = failed ? L('A página não abriu. Confira o endereço (e se o servidor está ligado).') : L('Digite um endereço acima ou peça ao agente para abrir uma página. Ele navega aqui e você acompanha.');
  dock._frame.hidden = !has || NAV.mode !== 'page';
  dock._shot.hidden = !has || NAV.mode !== 'live';
  dock._live.hidden = NAV.mode !== 'live' || !has;
  dock._takeBar.hidden = !NAV.takeover;
  dock._shot.classList.toggle('takeover', NAV.takeover);
  dock._back.disabled = dock._fwd.disabled = !has;
  if (has && NAV.mode === 'page' && dock._frame.dataset.url !== NAV.url) { dock._frame.dataset.url = NAV.url; dock._frame.src = NAV.url; }
  else if ((!has || NAV.mode !== 'page') && dock._frame.dataset.url) {
    delete dock._frame.dataset.url;
    dock._frame.src = 'about:blank';
  }
  // a aba mostra o site aberto
  const tab = $('.ws-tabs button[data-tab="browser"]');
  if (tab) {
    let host = ''; try { host = new URL(NAV.url).host; } catch { /* sem página */ }
    const label = has ? (NAV.title || host || L('Navegador')).slice(0, 28) : L('Navegador');
    tab.title = has ? (NAV.title ? NAV.title + ' — ' : '') + NAV.url : L('Navegador');
    const l = tab.querySelector('.wt-l'); if (l) l.textContent = label;
  }
  navStreamSync();
}

/** Voltar, avançar e recarregar: no navegador do agente; o modo Página acompanha pela URL. */
async function navHist(op) {
  try {
    await api('/api/browser/input', { op });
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
    await api('/api/browser/input', body);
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
    await api('/api/tools/call', { name: 'browser_navigate', arguments: JSON.stringify({ url }), ws: (typeof wsOf === 'function' && typeof cur === 'function') ? wsOf(cur()) : '' });
    navRefresh(true);
  } catch (e) { toast(e.message, 'err'); }
}

/* ---- cursor da IA no Ao vivo: vai até o elemento, mostra o que vai fazer e "clica" */
const CURSOR_SVG = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 2.5 19.5 12l-6.6 1.6 3.9 7-2.8 1.5-3.9-7-5 4.6z" fill="#0f9d7a" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
function navCursorEl() {
  const view = navEl?.querySelector('.browser-view');
  if (!view) return null;
  let c = view.querySelector('.ai-cursor');
  if (!c) {
    c = h('div.ai-cursor', { 'aria-hidden': 'true' }, h('span.ai-cursor-ico', { html: CURSOR_SVG }), h('span.ai-cursor-tag'));
    view.append(c);
  }
  return c;
}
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
function navCursorTo(x, y, label, kind) {
  const c = navCursorEl(); const p = navPagePoint(x, y);
  if (!c || !p) return;
  clearTimeout(navCursorHide);
  const first = !c.classList.contains('on');
  if (first) { c.style.transition = 'none'; c.style.left = (p.left - 60) + 'px'; c.style.top = (p.top + 50) + 'px'; void c.offsetWidth; c.style.transition = ''; }
  c.classList.add('on');
  c.querySelector('.ai-cursor-tag').textContent = (kind === 'type' ? L('Digitando em') : L('Clicando em')) + (label ? ` “${label}”` : '');
  c.style.left = p.left + 'px'; c.style.top = p.top + 'px';
  navCursorHide = setTimeout(() => c.classList.remove('on'), 4500);
}
function navCursorClick() {
  const c = navCursorEl(); if (!c?.classList.contains('on')) return;
  const ring = h('span.ai-cursor-ring'); c.append(ring); setTimeout(() => ring.remove(), 700);
}
/** Antes de browser_click/browser_type: só com o painel em Ao vivo e visível; atrasa o agente menos de 1 s. */
async function navBeforeTool(name, args) {
  if (!NAV.open || NAV.mode !== 'live' || S.wsTab !== 'browser' || !$('#ws').offsetWidth || NAV.takeover) return;
  const id = Number(args.id); if (!id) return;
  try {
    const r = await api('/api/browser/input', { op: 'locate', id });
    if (!r.ok || !r.at) return;
    await navRefreshShot(); // a página pode ter rolado até o elemento
    navCursorTo(r.at.x, r.at.y, r.at.label, name === 'browser_type' ? 'type' : 'click');
    await new Promise((ok) => setTimeout(ok, 650));
    navCursorClick();
    await new Promise((ok) => setTimeout(ok, 180));
  } catch { /* sem o cursor, a ferramenta segue normal */ }
}

/** Chamado depois de uma ferramenta browser_* do agente: abre o painel na primeira navegação e acompanha. */
function navAfterTool(name, revision = NAV.revision) {
  if (navClosing || revision !== NAV.revision) return;
  // o modelo clicou, digitou ou rodou script: só o Ao vivo mostra o estado da página dele (a Página é outra sessão)
  if (NAV.mode === 'page' && /^browser_(click|type|press|eval)$/.test(name)) { NAV.mode = 'live'; navShow(); }
  if (name === 'browser_navigate' && !(NAV.open && S.wsTab === 'browser')) navToggle(true);
  else if (NAV.open) { navRefresh(true); if (NAV.mode === 'live') navRefreshShot(); }
}

// botão no cabeçalho da conversa
(function navInit() {
  const b = $('#browser-btn');
  if (!b) return;
  b.innerHTML = svg('globe');
  b.addEventListener('click', () => navToggle());
  // padrão: Ao vivo, que mostra o navegador que o modelo controla (cliques, campos preenchidos, login)
  NAV.mode = store.get('navMode', 'live') === 'page' ? 'page' : 'live';
})();
