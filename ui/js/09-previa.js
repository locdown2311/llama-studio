/* llama studio - prévia de HTML e SVG na própria conversa (blocos de código, páginas que o agente escreve e o painel
   de arquivos).

   Segurança: a página roda num iframe com sandbox SEM allow-same-origin, ou seja, numa origem opaca. Ela executa
   JavaScript, mas não enxerga o studio (nem cookies, nem /api, nem a sessão da central), não navega a janela de cima
   e não lê os arquivos: o que ela precisa da pasta (CSS, JS, imagens) entra embutido no documento. */
'use strict';

const PREV = { code: new Set(), view: new Set() }; // blocos em que a pessoa escolheu ver o código / a prévia
const PREV_SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups allow-downloads allow-pointer-lock';
const PREV_LANGS = { html: 'html', htm: 'html', xhtml: 'html', svg: 'svg', mermaid: 'mermaid', mmd: 'mermaid' };

/** O bloco é HTML/SVG que dá para ver? ('' quando não). */
function prevLang(text, lang) {
  const l = PREV_LANGS[lang];
  if (l) return l;
  if (lang === 'xml' && /^\s*<svg[\s>]/i.test(text)) return 'svg';
  if ((lang === 'xml' || !lang) && /^\s*<!doctype html/i.test(text)) return 'html';
  return '';
}

/** Já abre mostrando a página? No chat, HTML e SVG ficam no código: a página só roda quando a pessoa clica em
 *  Visualizar (ou abre em tela cheia, numa aba, no painel de arquivos). Diagramas Mermaid continuam desenhados. */
function prevShows(key, text, lang) {
  if (PREV.code.has(key)) return false;
  if (PREV.view.has(key)) return true;
  return lang === 'mermaid';
}

/** Botões e caixa da prévia que entram no bloco de código (o HTML passa pelo DOMPurify: só data-* conhecidos). */
function prevCodeParts(key, text, lang) {
  const pl = prevLang(text, lang);
  if (!pl) return null;
  const shows = prevShows(key, text, pl);
  return {
    cls: ' has-prev' + (shows ? ' show-prev' : ''),
    tabs: `<span class="prev-tabs"><button type="button" data-prevact="view"${shows ? ' class="on"' : ''}>${L('Visualizar')}</button><button type="button" data-prevact="code"${shows ? '' : ' class="on"'}>${L('Código')}</button></span>`,
    tools: `<button type="button" class="prev-tool prev-pick" data-prevact="pick" title="${esc(L('Comentar um elemento'))}" aria-label="${esc(L('Comentar um elemento'))}">${svg('chat')}</button><button type="button" class="prev-tool" data-prevact="full" title="${esc(L('Tela cheia'))}" aria-label="${esc(L('Tela cheia'))}">${svg('expand')}</button><button type="button" class="prev-tool" data-prevact="tab" title="${esc(L('Abrir numa aba'))}" aria-label="${esc(L('Abrir numa aba'))}">${svg('external')}</button>`,
    box: `<div class="html-prev" data-keep="${key}" data-lang="${pl}"></div>`,
  };
}

/** O documento que vai no iframe: localStorage de mentira (a origem opaca não tem) e o aviso de altura. */
/** Diagrama Mermaid (fluxograma, estados, sequência) como página: segue o tema claro/escuro do studio. */
function mermaidPage(src) {
  const dark = document.documentElement.dataset.theme === 'dark';
  const code = src.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const bg = dark ? '#16171b' : '#ffffff';
  const fg = dark ? '#e8e9ec' : '#16181b';
  const panel = dark ? '#1f2126' : '#f0f2f4';
  // ampliado (tela cheia): zoom com a roda, arrastar para mover, pinça no celular, botões e teclas + - 0
  const zoom = `const B=document.body;if(B.dataset.full){const vp=document.getElementById('vp');const svg=vp.querySelector('svg');if(svg){const vb=svg.viewBox&&svg.viewBox.baseVal;const r0=svg.getBoundingClientRect();const W=(vb&&vb.width)||r0.width,H=(vb&&vb.height)||r0.height;svg.style.maxWidth='none';svg.style.width=W+'px';svg.style.height=H+'px';svg.removeAttribute('width');let z=1,x=0,y=0;const pct=document.getElementById('zp');const ap=()=>{vp.style.transform='translate('+x+'px,'+y+'px) scale('+z+')';pct.textContent=Math.round(z*100)+'%'};const at=(f,mx,my)=>{const nz=Math.min(8,Math.max(0.1,z*f));f=nz/z;x=mx-(mx-x)*f;y=my-(my-y)*f;z=nz;ap()};const fit=()=>{z=Math.min((innerWidth-48)/W,(innerHeight-48)/H,4);x=(innerWidth-W*z)/2;y=(innerHeight-H*z)/2;ap()};fit();addEventListener('resize',fit);addEventListener('wheel',(e)=>{e.preventDefault();at(Math.exp(-e.deltaY*(e.ctrlKey?0.01:0.0015)),e.clientX,e.clientY)},{passive:false});const pts=new Map();let last=null;addEventListener('pointerdown',(e)=>{if(e.target.closest('#zb'))return;pts.set(e.pointerId,[e.clientX,e.clientY]);B.classList.add('drag')});addEventListener('pointermove',(e)=>{if(!pts.has(e.pointerId))return;const p=pts.get(e.pointerId);if(pts.size===2){const o=[...pts.entries()].find(([k])=>k!==e.pointerId)[1];const d0=Math.hypot(p[0]-o[0],p[1]-o[1]);const d1=Math.hypot(e.clientX-o[0],e.clientY-o[1]);if(d0>0)at(d1/d0,(e.clientX+o[0])/2,(e.clientY+o[1])/2)}else{x+=e.clientX-p[0];y+=e.clientY-p[1];ap()}pts.set(e.pointerId,[e.clientX,e.clientY])});const up=(e)=>{pts.delete(e.pointerId);if(!pts.size)B.classList.remove('drag')};addEventListener('pointerup',up);addEventListener('pointercancel',up);addEventListener('dblclick',(e)=>{if(!e.target.closest('#zb'))at(z<1.5?2:0.5,e.clientX,e.clientY)});const c=()=>[innerWidth/2,innerHeight/2];document.getElementById('zi').onclick=()=>at(1.25,...c());document.getElementById('zo').onclick=()=>at(0.8,...c());document.getElementById('zf').onclick=fit;pct.onclick=()=>at(1/z,...c());addEventListener('keydown',(e)=>{if(e.key==='+'||e.key==='=')at(1.25,...c());else if(e.key==='-')at(0.8,...c());else if(e.key==='0')fit()});document.getElementById('zb').hidden=false}}`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:${bg};color:${fg}}body{padding:14px;display:flex;justify-content:center;font-family:system-ui,sans-serif}.mermaid{margin:0}.mermaid svg{max-width:100%;height:auto}.err{color:#c44;font:13px ui-monospace,monospace;white-space:pre-wrap}body[data-full]{padding:0;height:100vh;overflow:hidden;display:block;cursor:grab;touch-action:none}body[data-full].drag{cursor:grabbing}body[data-full] #vp{position:absolute;left:0;top:0;transform-origin:0 0}#zb{position:fixed;right:12px;bottom:12px;display:flex;gap:2px;padding:4px;border-radius:10px;background:${panel};box-shadow:0 2px 10px rgba(0,0,0,.25);font:13px system-ui,sans-serif;cursor:default}#zb[hidden]{display:none}#zb button{border:0;background:transparent;color:${fg};min-width:32px;height:30px;border-radius:7px;font:inherit;cursor:pointer}#zb button:hover{background:rgba(127,127,127,.18)}#zp{min-width:54px!important}</style></head><body><div id="vp"><pre class="mermaid">${code}</pre></div><div id="zb" hidden><button id="zo" title="Diminuir (-)">−</button><button id="zp" title="100%">100%</button><button id="zi" title="Aumentar (+)">+</button><button id="zf" title="Ajustar à tela (0)">⤢</button></div><script>const go=()=>{const m=window.mermaid;m.initialize({startOnLoad:false,theme:${dark ? "'dark'" : "'neutral'"},securityLevel:'strict',themeVariables:{primaryColor:'${panel}',primaryBorderColor:'#0f9d7a',edgeLabelBackground:'${bg}',lineColor:${dark ? "'#8f949e'" : "'#646a74'"},fontFamily:'system-ui,sans-serif'}});m.run({querySelector:'.mermaid'}).then(()=>{${zoom}}).catch((e)=>{document.body.innerHTML='<div class=err>'+String(e.message||e).replace(/</g,'&lt;')+'</div>'})};const load=(u,next)=>{const t=document.createElement('script');t.src=u;t.onload=go;t.onerror=next;document.head.appendChild(t)};load(${JSON.stringify(location.origin + '/vendor/mermaid.min.js')},()=>load('https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js',()=>{}))</script></body></html>`;
}

function prevDoc(src, lang) {
  if (lang === 'mermaid') { src = mermaidPage(src); lang = 'html'; }
  const shim = '<script>(()=>{try{localStorage.length}catch(e){const m=()=>{const d=new Map();return{getItem:k=>d.has(String(k))?d.get(String(k)):null,setItem:(k,v)=>{d.set(String(k),String(v))},removeItem:k=>{d.delete(String(k))},clear:()=>d.clear(),key:i=>[...d.keys()][i]??null,get length(){return d.size}}};for(const n of["localStorage","sessionStorage"])try{Object.defineProperty(window,n,{value:m(),configurable:true})}catch(_){}}})()<\/script>';
  const size = '<script>(()=>{const s=()=>{try{parent.postMessage({studioPrev:1,h:Math.ceil(Math.max(document.documentElement.getBoundingClientRect().height,document.body?document.body.getBoundingClientRect().bottom+parseFloat(getComputedStyle(document.body).marginBottom||0):0))},"*")}catch(_){}};addEventListener("load",s);try{new ResizeObserver(s).observe(document.documentElement)}catch(_){}setTimeout(s,60);setTimeout(s,700)})()<\/script>';
  // modo comentar: o studio liga por mensagem; um clique na página devolve qual elemento foi (seletor, tag, texto)
  const pick = '<script>(()=>{let on=0,box=null;const sel=el=>{const p=[];for(let e=el;e&&e.nodeType===1&&e!==document.documentElement&&e!==document.body&&p.length<5;e=e.parentElement){if(e.id){p.unshift("#"+CSS.escape(e.id));break}let s=e.tagName.toLowerCase();const c=[...e.classList].slice(0,2);if(c.length)s+="."+c.map(x=>CSS.escape(x)).join(".");const par=e.parentElement;if(par){const sib=[...par.children].filter(x=>x.tagName===e.tagName);if(sib.length>1)s+=":nth-of-type("+(sib.indexOf(e)+1)+")"}p.unshift(s)}return p.join(" > ")||el.tagName.toLowerCase()};const mark=el=>{if(!box){box=document.createElement("div");box.style.cssText="position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #0f9d7a;background:rgba(15,157,122,.14);border-radius:3px"}if(!box.isConnected)document.documentElement.appendChild(box);const r=el.getBoundingClientRect();Object.assign(box.style,{left:r.left+"px",top:r.top+"px",width:r.width+"px",height:r.height+"px",display:"block"})};addEventListener("mouseover",e=>{if(on===1)mark(e.target)},true);const stop=e=>{if(on===1){e.preventDefault();e.stopPropagation()}};addEventListener("mousedown",stop,true);addEventListener("pointerdown",stop,true);addEventListener("submit",stop,true);addEventListener("click",e=>{if(on!==1)return;e.preventDefault();e.stopPropagation();const el=e.target;mark(el);on=2;const r=el.getBoundingClientRect();const h=el.outerHTML.replace(/\\s+/g," ");parent.postMessage({studioPick:1,sel:sel(el),tag:el.tagName.toLowerCase(),text:(el.innerText||el.textContent||"").trim().replace(/\\s+/g," ").slice(0,120),html:h.length>240?h.slice(0,240)+"…":h,r:{x:r.left,y:r.top,w:r.width,h:r.height}},"*")},true);addEventListener("keydown",e=>{if(on&&e.key==="Escape")parent.postMessage({studioPick:1,off:1},"*")},true);addEventListener("message",e=>{if(e.source!==parent||!e.data||e.data.studioPick!==1)return;on=e.data.on?1:0;document.documentElement.style.cursor=on?"crosshair":"";if(!on&&box)box.style.display="none"})})()<\/script>';
  let html = lang === 'svg'
    ? `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#fff}body{display:grid;place-items:center;padding:12px}body>svg{max-width:100%;height:auto}</style></head><body>${src}</body></html>`
    : src;
  if (!/<html[\s>]/i.test(html) && !/<!doctype/i.test(html)) html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${html}</body></html>`;
  html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + shim) : html.replace(/<html[^>]*>/i, (m) => m + shim);
  if (!html.includes(shim)) html = shim + html;
  const at = html.toLowerCase().lastIndexOf('</body>');
  return at >= 0 ? html.slice(0, at) + size + pick + html.slice(at) : html + size + pick;
}

/* ------------------------------------------------------------ comentar um elemento da prévia
   Liga o modo comentar: passar o mouse destaca, um clique escolhe o elemento e abre uma caixa para escrever o pedido.
   O pedido vai para a mensagem com o seletor e o trecho do elemento, para o modelo saber exatamente o que mudar.
   O que vem da página (seletor, texto, HTML) entra só como texto na mensagem. */
/** A página (HtmlPreview) para o Vue: documento, sandbox, textos e o pedido sobre um elemento escolhido. */
function prevPage({ key, lang, path, doc, wait }) {
  return {
    key, lang, path, wait, doc, sandbox: PREV_SANDBOX,
    notify: (msg) => toast(msg),
    comment: (pick, note, now) => { prevPickAdd(prevPickText(path, pick, note)); if (now) send(); },
    labels: {
      title: L('Prévia'), mounting: L('Montando a prévia...'), pickHint: L('Toque ou clique num elemento da prévia para comentar. Esc sai.'),
      added: L('Comentário adicionado à mensagem. Escolha outro elemento ou envie.'), comment: L('Comentar um elemento'),
      placeholder: L('O que mudar neste elemento?'), exit: L('Sair'), add: L('Adicionar'), send: L('Enviar'),
    },
  };
}
function prevPickText(path, d, note) {
  const where = path ? L('Na página {0}', path) : L('Na prévia do HTML acima');
  const what = d.text ? `<${d.tag}> "${d.text.slice(0, 80)}"` : `<${d.tag}>`;
  const html = String(d.html || '').replace(/`/g, "'");
  return L('{0}, no elemento `{1}` ({2}; HTML: `{3}`): {4}', where, String(d.sel).replace(/`/g, "'"), what, html, note.trim());
}
function prevPickAdd(text) {
  const ed = editor();
  if (!editorEmpty()) ed.append(document.createElement('br'));
  ed.append(document.createTextNode(text));
  focusEditor(true);
}
/** Tela cheia (janela do studio). */
function prevFull(doc, title) {
  // diagrama ampliado: liga o zoom e o arrastar dentro dele
  if (doc.includes('class="mermaid"')) doc = doc.replace('<body>', '<body data-full="1">');
  modal({ title: title || L('Prévia'), wide: true, editor: {
    type: 'preview', class: 'prev-full', closeLabel: L('Fechar'),
    content: { frame: { document: doc, sandbox: PREV_SANDBOX, title: title || L('Prévia') } },
    openTab: { label: L('Abrir numa aba'), icon: svg('external'), run: () => prevTab(doc, title) },
  } });
}

/** Numa aba nova: uma página mínima do studio que só contém o iframe isolado (a página nunca roda na origem do studio). */
function prevTab(doc, title) {
  if (doc.includes('class="mermaid"') && !doc.includes('data-full')) doc = doc.replace('<body>', '<body data-full="1">');
  const wrap = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title || L('Prévia'))}</title><style>html,body{margin:0;height:100%;background:#fff}iframe{border:0;width:100%;height:100%;display:block}</style></head><body><iframe sandbox="${PREV_SANDBOX}" referrerpolicy="no-referrer" allow="fullscreen; clipboard-write; autoplay" srcdoc="${esc(doc)}"></iframe></body></html>`;
  const url = URL.createObjectURL(new Blob([wrap], { type: 'text/html' }));
  const w = window.open(url, '_blank');
  if (!w) toast(L('O navegador bloqueou a aba nova.'), 'err');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/* ------------------------------------------------------------ páginas da pasta de trabalho */

function prevJoin(dir, rel) {
  const parts = (dir ? dir.replace(/\\/g, '/').split('/') : []).concat(rel.replace(/\\/g, '/').split('/'));
  const out = [];
  for (const p of parts) {
    if (p === '..') { if (out.length && out[out.length - 1] !== '' && !/^[a-z]:$/i.test(out[out.length - 1])) out.pop(); }
    else if (p !== '.' && !(p === '' && out.length)) out.push(p);
  }
  return out.join('/');
}

const prevLocal = (u) => u && !/^([a-z][a-z0-9+.-]*:|\/\/|#|\/)/i.test(u.trim());

/** Lê uma página da pasta e embute o que ela usa da pasta (CSS, JS, imagens, fontes): a prévia não lê arquivos. */
async function prevFromWorkspace(path, ws) {
  const read = (p, b64) => api('/api/ws/read?path=' + encodeURIComponent(p) + '&ws=' + encodeURIComponent(ws) + (b64 ? '&b64=1' : ''));
  const r = await read(path);
  if (r.tooBig) throw new Error(L('Página grande demais para a prévia ({0}).', fmtSize(r.size)));
  if (r.binary) throw new Error(L('Não é um arquivo de texto.'));
  if (/\.svg$/i.test(path)) return prevDoc(r.text, 'svg');
  const dir = path.replace(/\\/g, '/').replace(/\/[^/]*$/, '');
  const base = path.includes('/') || path.includes('\\') ? dir : '';
  let budget = 60; // arquivos embutidos no máximo
  const data = async (p) => { if (budget-- <= 0) return null; try { return (await read(p, true)).dataUrl || null; } catch { return null; } };
  const text = async (p) => { if (budget-- <= 0) return null; try { const x = await read(p); return x.text ?? null; } catch { return null; } };
  // url(...) de um CSS: relativo à pasta do próprio CSS
  const cssUrls = async (css, from) => {
    const found = [...css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi)].map((m) => m[2]).filter(prevLocal);
    for (const u of [...new Set(found)]) {
      const d = await data(prevJoin(from, u.split(/[?#]/)[0]));
      if (d) css = css.split(u).join(d);
    }
    return css;
  };
  const doc = new DOMParser().parseFromString(r.text, 'text/html');
  for (const el of doc.querySelectorAll('link[rel~="stylesheet"][href]')) {
    const href = el.getAttribute('href');
    if (!prevLocal(href)) continue;
    const p = prevJoin(base, href.split(/[?#]/)[0]);
    const css = await text(p);
    if (css == null) continue;
    const st = doc.createElement('style');
    st.textContent = await cssUrls(css, p.replace(/\/[^/]*$/, '').includes('/') || p.includes('/') ? p.replace(/\/[^/]*$/, '') : '');
    el.replaceWith(st);
  }
  for (const st of doc.querySelectorAll('style')) st.textContent = await cssUrls(st.textContent, base);
  for (const el of doc.querySelectorAll('script[src]')) {
    const src = el.getAttribute('src');
    if (!prevLocal(src)) continue;
    const js = await text(prevJoin(base, src.split(/[?#]/)[0]));
    if (js == null) continue;
    el.removeAttribute('src');
    el.textContent = js.replace(/<\/script/gi, '<\\/script');
  }
  for (const el of doc.querySelectorAll('img[src], source[src], video[src], audio[src], input[type="image"][src], link[rel~="icon"][href], video[poster]')) {
    for (const at of ['src', 'href', 'poster']) {
      const v = el.getAttribute(at);
      if (!prevLocal(v)) continue;
      const d = await data(prevJoin(base, v.split(/[?#]/)[0]));
      if (d) el.setAttribute(at, d);
    }
  }
  for (const el of doc.querySelectorAll('[style*="url("]')) el.setAttribute('style', await cssUrls(el.getAttribute('style'), base));
  return prevDoc('<!doctype html>\n' + doc.documentElement.outerHTML, 'html');
}

/** Página que o agente escreveu: só a última vez que a conversa mexeu no arquivo ganha a prévia. */
function prevToolPath(name, args, res) {
  if (!['write_file', 'edit_file', 'apply_edit'].includes(name) || res?.status !== 'ok' || res?.isError) return '';
  const p = String(args?.path || '');
  return /\.(html?|svg)$/i.test(p) ? p : '';
}
function prevIsLastTouch(conv, toolCallId, path) {
  if (!conv) return false;
  const norm = (x) => String(x || '').replace(/\\/g, '/').toLowerCase();
  for (let i = conv.messages.length - 1; i >= 0; i--) {
    const m = conv.messages[i];
    if (m.role !== 'assistant' || !m.tool_calls) continue;
    for (const tc of [...m.tool_calls].reverse()) {
      const a = parseArgs(tc.function?.arguments) || {};
      if (!['write_file', 'edit_file', 'apply_edit'].includes(tc.function?.name) || norm(a.path) !== norm(path)) continue;
      return tc.id === toolCallId;
    }
  }
  return false;
}

/** O cartão embaixo da ferramenta que escreveu a página. No chat a página não roda sozinha: o cartão leva ao
 *  painel de arquivos, à tela cheia ou a uma aba; "Visualizar aqui" mostra no chat só quando a pessoa pede. */
/** Cartão da página que o agente escreveu, para o PagePreviewCard (Vue). */
function prevCardData(tc, path, conv) {
  const ws = wsOf(conv);
  const key = 'ws:' + tc.id;
  const fail = (x) => toast(x.message, 'err');
  return {
    key, ws, path, name: basename(path), view: PREV.view.has(key),
    labels: {
      files: L('Abrir no painel de arquivos'), pick: L('Comentar um elemento'), refresh: L('Atualizar'), full: L('Tela cheia'),
      tab: L('Abrir numa aba'), hide: L('Esconder a prévia'), show: L('Visualizar aqui'), preview: L('Prévia'),
    },
    openFiles: () => { if (!$('#ws').offsetWidth) toggleWs(); setWsTab('files'); openOutput({ path }, conv); },
    page: prevPage({ key, lang: 'html', path, doc: () => prevFromWorkspace(path, ws) }),
    full: async () => { try { prevFull(await prevFromWorkspace(path, ws), basename(path)); } catch (x) { fail(x); } },
    tab: async () => { try { prevTab(await prevFromWorkspace(path, ws), basename(path)); } catch (x) { fail(x); } },
    setView: (on) => { if (on) PREV.view.add(key); else PREV.view.delete(key); },
  };
}

