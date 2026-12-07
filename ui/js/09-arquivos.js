/* llama studio - pasta de trabalho, árvore e "Em uso agora" */
'use strict';

/* ============================================================ pasta de trabalho */
function relOf(p) {
  const ws = S.ws.path;
  if (!ws) return p;
  const a = p.replace(/\//g, '\\').toLowerCase(); const b = ws.replace(/\//g, '\\').toLowerCase().replace(/\\+$/, '');
  if (a.startsWith(b + '\\')) return p.slice(b.length + 1).replace(/\\/g, '/');
  return p.replace(/\\/g, '/');
}

function markFresh(p) {
  const rel = relOf(p).replace(/^\.\//, '').replace(/\\/g, '/');
  S.ws.fresh.add(rel);
  // expande as pastas até o arquivo
  const parts = rel.split('/'); parts.pop();
  let acc = '';
  for (const part of parts) { acc = acc ? acc + '/' + part : part; S.ws.expanded.add(acc); }
  refreshTree();
}

function renderWsPath() {
  workspacePanel.path = S.ws.path;
  workspacePanel.pathName = usesConversationWorkspace(cur()) ? L('Pasta da conversa') : basename(S.ws.path) || S.ws.path;
}

async function loadDir(rel) {
  // a pasta pode mudar no meio do await (troca de conversa): só grava no cache
  // se ainda for a pasta pedida, senão o cache fica com itens de outra pasta
  const ws = S.ws.path;
  const r = await api('/api/ws/list?path=' + encodeURIComponent(rel || '.') + '&ws=' + encodeURIComponent(ws));
  if (ws === S.ws.path) S.ws.cache.set(rel, r.items);
  return r.items;
}

/* ---- em uso agora ----
   Comandos longos que copiam/movem pastas: a origem fica "somente leitura" até o comando terminar
   (nada do studio escreve nela) e o destino aparece como recebendo. Tudo sai dos argumentos das
   ferramentas em execução, sem perguntar nada ao sistema. */
const COPY_VERBS = /^(copy-item|cpi|cp|copy|xcopy|robocopy|move-item|mi|mv|move|compress-archive|expand-archive)$/;
const MOVE_VERBS = /^(move-item|mi|mv|move)$/;
const VAL_FLAGS = /^-(filter|include|exclude|credential|compressionlevel|encoding)$/i;
function cmdTokens(s) { const out = []; const re = /"([^"]*)"|'([^']*)'|(\S+)/g; let m; while ((m = re.exec(s))) out.push(m[1] ?? m[2] ?? m[3]); return out; }
function isAbs(p) { return /^[a-z]:[\\/]/i.test(p) || /^[\\/]{2}/.test(p); }
function joinPath(base, p) {
  p = String(p).replace(/^\.[\\/]/, '');
  if (p === '.' || p === '') return base;
  if (isAbs(p)) return p;
  return base ? base.replace(/[\\/]+$/, '') + '\\' + p.replace(/\//g, '\\') : p;
}
/** Tira o curinga do fim: C:\fotos\*.jpg vira C:\fotos. */
function stripGlob(p) { const parts = p.split(/[\\/]/); while (parts.length > 1 && /[*?]/.test(parts[parts.length - 1])) parts.pop(); return parts.join('\\'); }
function busyFromCommand(cmd, base) {
  const out = [];
  let piped = null; // Get-ChildItem origem | Copy-Item -Destination x: a origem vem do lado esquerdo
  for (const part of String(cmd || '').split(/(;|&&|\|\||\|)/)) {
    if (/^(;|&&|\|\|)$/.test(part)) { piped = null; continue; }
    if (part === '|') continue;
    const t = cmdTokens(part.trim()); if (!t.length) continue;
    const verb = t[0].replace(/\.exe$/i, '').toLowerCase();
    if (/^(get-childitem|gci|ls|dir|get-item|gi)$/.test(verb)) {
      const p0 = t.slice(1).find((a, i, arr) => !/^-/.test(a) && !/^-(filter|include|exclude|depth)$/i.test(arr[i - 1] || ''));
      const pi = t.findIndex((a) => /^-(path|literalpath)$/i.test(a));
      piped = pi > 0 ? t[pi + 1] : p0 || '.';
      continue;
    }
    if (!COPY_VERBS.test(verb)) { piped = null; continue; }
    const src = []; let dst = null; const pos = [];
    for (let i = 1; i < t.length; i++) {
      const a = t[i];
      if (/^-(path|literalpath|source|sourcepath)$/i.test(a)) { if (t[i + 1]) src.push(...t[++i].split(',')); continue; }
      if (/^-(destination|destinationpath)$/i.test(a)) { dst = t[++i]; continue; }
      if (VAL_FLAGS.test(a)) { i++; continue; }
      if (/^-/.test(a) || /^\/[a-z0-9:]{1,12}$/i.test(a) || a.startsWith('$') || a === '`') continue;
      pos.push(a);
    }
    if (verb === 'robocopy') { if (pos[0]) src.push(pos[0]); if (pos[1]) dst = pos[1]; }
    else if (pos.length) { if (!dst && (pos.length > 1 || piped)) dst = pos.pop(); src.push(...pos.flatMap((x) => x.split(','))); }
    if (!src.length && piped) src.push(piped);
    piped = null;
    const clean = src.map((x) => x.trim()).filter(Boolean); src.length = 0; src.push(...clean);
    const move = MOVE_VERBS.test(verb);
    for (const x of src.map((x) => x.trim()).filter(Boolean)) out.push({ path: joinPath(base, stripGlob(x)), mode: move ? 'w' : 'r', what: move ? L('sendo movido') : L('sendo copiado'), other: dst ? joinPath(base, dst) : '' });
    if (dst) out.push({ path: joinPath(base, stripGlob(dst)), mode: 'w', what: move ? L('recebendo o que é movido') : L('recebendo a cópia'), other: src[0] ? joinPath(base, src[0]) : '', more: src.length - 1 });
  }
  return out;
}
const normP = (p) => String(p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
const underP = (a, b) => { const x = normP(a); const y = normP(b); return x === y || x.startsWith(y + '\\'); };
/** O que está em uso agora, em todas as conversas rodando. */
function busyPaths() {
  const out = [];
  for (const c of S.convs) {
    if (!S.runs.has(c.id)) continue;
    const calls = new Map();
    for (const m of c.messages) if (m.role === 'assistant') for (const tc of m.tool_calls || []) calls.set(tc.id, tc);
    for (const m of c.messages) {
      if (m.role !== 'tool' || m.status !== 'running') continue;
      const tc = calls.get(m.tool_call_id);
      if (tc?.function?.name !== 'run_command') continue;
      const a = parseArgs(tc.function.arguments) || {};
      const base = a.cwd ? joinPath(wsOf(c), a.cwd) : wsOf(c);
      for (const b of busyFromCommand(a.command, base)) out.push({ ...b, conv: c, id: tc.id });
    }
  }
  return out;
}
let busySig = '';
let busyNow = [];
function busyMark(abs, paths) {
  for (const b of paths) if (underP(abs, b.path)) return { cls: 'busy-' + b.mode, b };
  for (const b of paths) if (underP(b.path, abs)) return { cls: 'busy-in', b };
  return null;
}
/** Chamado a cada atualização da conversa; só mexe na tela quando o conjunto muda. */
function updateBusy() {
  const now = busyPaths();
  const sig = now.map((b) => b.mode + b.path).join('|');
  if (sig === busySig) return;
  const ended = busySig && now.length < busyNow.length;
  busySig = sig; busyNow = now;
  drawBusy();
  if (ended) refreshTree(); else applyBusyMarks();
}
function drawBusy() {
  workspacePanel.busyRows = busyNow.map((b, index) => ({
    id: `${b.id}:${b.mode}:${b.path}:${index}`, path: b.path, mode: b.mode,
    icon: svg(b.mode === 'r' ? 'lock' : 'download'), name: basename(b.path) || b.path,
    text: (b.mode === 'r' ? L('Somente leitura: ') : '') + b.what +
      (b.other ? (b.mode === 'r' ? L(' para ') : L(' de ')) + basename(b.other) + (b.more > 0 ? L(' e mais {0}', b.more) : '') : '') +
      (S.convs.length > 1 && b.conv.id !== S.curId ? ` · ${b.conv.title}` : ''),
  }));
}

function applyBusyMarks() { workspacePanel.busyPaths = busyNow; }

function treeBusyIndicator(path, paths) {
  const mark = busyMark(path, paths);
  if (!mark) return null;
  const { cls, b } = mark;
  if (cls === 'busy-in') return { kind: cls };
  return {
    kind: cls, title: cls === 'busy-r' ? L('Somente leitura: {0}', b.what) : b.what,
    icon: svg(cls === 'busy-r' ? 'lock' : 'download'),
  };
}

function revealInTree(abs) {
  if (S.wsTab !== 'files') setWsTab('files');
  setExplorerMode('tree');
  const rel = relOf(abs);
  if (isAbs(rel) || rel.startsWith('/')) { api('/api/reveal', { path: abs, ws: S.ws.path }).catch(() => {}); return; }
  const parts = rel.split('/'); let acc = '';
  for (const part of parts.slice(0, -1)) { acc = acc ? acc + '/' + part : part; S.ws.expanded.add(acc); }
  renderTree().then(() => $(`#ws-tree .node[data-rel="${CSS.escape(rel)}"]`)?.scrollIntoView({ block: 'center' }));
}
/** Escrita do studio dentro de algo que outra tarefa está copiando: espera o fim. */
function busyBlock(conv, tcId, target) {
  for (const b of busyPaths()) if (b.id !== tcId && b.mode === 'r' && underP(target, b.path)) return L('{0} está {1}{2} (somente leitura até o comando terminar). Espere ele acabar e tente de novo.', b.path, b.what, b.other ? L(' para ') + b.other : '');
  return '';
}

/* ---- criados e alterados nesta conversa ----
   Tirado do histórico da conversa (write_file, edit_file, create_directory que deram certo), então
   as marcas voltam ao reabrir a conversa e mudam sozinhas ao trocar de conversa. */
let madeMemo = { key: '', marks: new Map(), dirs: new Set() };
function convFileMarks() {
  const conv = cur();
  const tools = conv?.messages.filter((m) => m.role === 'tool' && m.status === 'ok' && !m.undone) || [];
  const key = conv && wsOf(conv) === S.ws.path ? JSON.stringify([conv.id, S.ws.path, tools.map((m) => m.tool_call_id)]) : '';
  if (key === madeMemo.key) return madeMemo;
  const marks = new Map(); const dirs = new Set();
  if (key) {
    const calls = new Map();
    for (const m of conv.messages) if (m.role === 'assistant') for (const tc of m.tool_calls || []) calls.set(tc.id, tc);
    for (const m of tools) {
      const tc = calls.get(m.tool_call_id); const name = tc?.function?.name;
      if (!FILE_MUT.has(name)) continue;
      const a = parseArgs(tc.function.arguments) || {};
      if (!a.path) continue;
      const rel = relOf(explorerPath(a.path, conv));
      if (isAbs(rel) || rel.startsWith('/')) continue;
      const prev = marks.get(rel);
      const created = name === 'create_directory' || (name === 'write_file' && /^(Criado|Created)/.test(String(m.content)));
      marks.set(rel, { kind: prev?.kind === 'new' || created ? 'new' : 'edit', n: (prev?.n || 0) + 1, dir: name === 'create_directory' });
    }
    for (const rel of marks.keys()) { const parts = rel.split('/'); parts.pop(); let acc = ''; for (const p of parts) { acc = acc ? acc + '/' + p : p; dirs.add(acc); } }
  }
  madeMemo = { key, marks, dirs };
  return madeMemo;
}
let madeDrawn = null;
/** Chamado a cada atualização: só mexe na tela quando o conjunto muda. */
function syncMade() {
  drawExplorerChanges();
  const m = convFileMarks();
  if (m === madeDrawn) return;
  madeDrawn = m;
  applyMadeMarks();
}
function applyMadeMarks() {
  const { marks, dirs } = convFileMarks();
  workspacePanel.marks = new Map(Array.from(marks, ([path, mk]) => {
    const title = mk.kind === 'new'
      ? (mk.dir ? L('Pasta criada nesta conversa') : L('Criado nesta conversa')) + (mk.n > 1 ? L(' e alterado {0}x', mk.n - 1) : '')
      : L('Alterado nesta conversa{0}', mk.n > 1 ? L(' ({0}x)', mk.n) : '');
    return [path, { kind: mk.kind, mark: mk.kind === 'new' ? 'A' : 'M', title }];
  }));
  workspacePanel.markedFolders = dirs;
}

// geração da árvore: cada renderTree captura a sua; se outra troca de conversa
// começar no meio dos awaits, o render antigo desiste sem escrever no painel
let treeSeq = 0;

const refreshTree = debounce(async () => {
  S.ws.cache.clear();
  await renderTree();
}, 150);

async function renderTree() {
  const seq = ++treeSeq;
  const workspace = S.ws.path;
  try {
    const rows = await readTreeLevel('', 0, seq);
    if (seq !== treeSeq || workspace !== S.ws.path) return;
    workspacePanel.treeError = '';
    workspacePanel.tree = rows;
    workspacePanel.selected = S.ws.selected;
    applyBusyMarks(); applyMadeMarks();
    await window.StudioChat.afterChatUpdate();
  } catch (e) {
    if (seq !== treeSeq || workspace !== S.ws.path) return;
    workspacePanel.tree = [];
    workspacePanel.treeError = L('Não consegui ler a pasta: ') + e.message;
  }
}

async function readTreeLevel(rel, depth, seq) {
  const items = S.ws.cache.get(rel) || await loadDir(rel);
  const rows = [];
  for (const item of items) {
    if (seq !== treeSeq) return rows;
    const open = item.dir && S.ws.expanded.has(item.rel);
    const type = ftype(item.name, item.dir);
    rows.push({
      item, depth, open, color: type.color,
      chevron: svg('chev', item.dir ? 'tw' : 'tw blank'),
      icon: svg(item.dir ? (open ? 'folderOpen' : 'folder') : type.icon, 'fi'),
      size: item.dir ? '' : fmtSize(item.size),
    });
    if (open) rows.push(...await readTreeLevel(item.rel, depth + 1, seq));
  }
  return rows;
}

function openTreeItem(item) {
  if (treeDragJustEnded) return;
  if (!item.dir) {
    workspacePanel.selected = S.ws.selected = item.rel;
    previewFile(item);
    return;
  }
  if (S.ws.expanded.has(item.rel)) S.ws.expanded.delete(item.rel);
  else S.ws.expanded.add(item.rel);
  store.set('wsExp:' + S.ws.path, [...S.ws.expanded]);
  renderTree();
}

let treeDragJustEnded = false;
function startTreeDrag(e, it) {
  if (e.button !== 0) return;
  const sx = e.clientX; const sy = e.clientY;
  let ghost = null;
  const overChat = (x, y) => { const el = document.elementFromPoint(x, y); return el && $('#chat').contains(el) ? el : null; };
  const move = (ev) => {
    if (!ghost) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      const ft = ftype(it.name, it.dir);
      ghost = h('div.drag-ghost', null, h('span', { html: svg(ft.icon), style: { color: ft.color, display: 'grid' } }), it.name);
      document.body.append(ghost);
      document.body.classList.add('tree-dragging');
    }
    ghost.style.transform = `translate(${ev.clientX + 14}px, ${ev.clientY + 10}px)`;
    $('#composer').classList.toggle('dragging', !!overChat(ev.clientX, ev.clientY));
  };
  const up = (ev) => {
    window.removeEventListener('pointermove', move);
    if (!ghost) return;
    ghost.remove();
    document.body.classList.remove('tree-dragging');
    $('#composer').classList.remove('dragging');
    treeDragJustEnded = true; setTimeout(() => { treeDragJustEnded = false; }, 50);
    const el = overChat(ev.clientX, ev.clientY);
    if (!el) return;
    const r = rangeAtPoint(ev.clientX, ev.clientY);
    if (r) savedRange = r;
    addRef({ name: it.name, path: it.path, dir: it.dir });
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up, { once: true });
}

/* arquivos soltos na janela própria: o caminho real vem do sistema */
function nativeDropPoint(x, y) {
  const scale = window.devicePixelRatio || 1;
  return [x / scale, y / scale];
}

window.studioNativeDrag = (on, x, y) => {
  const target = on && S.view === 'bots' && Number.isFinite(x) && Number.isFinite(y)
    ? document.elementFromPoint(...nativeDropPoint(x, y))?.closest('[data-bot-drop]') : null;
  setBotFileTarget(target);
  $('#skill-drop')?.classList.toggle('over', on && S.view === 'skills');
  $('#composer').classList.toggle('dragging', on && S.view === 'chat');
};
window.studioNativeDrop = async (paths, x, y) => {
  const [cx, cy] = nativeDropPoint(x, y);
  const target = S.view === 'bots' ? document.elementFromPoint(cx, cy)?.closest('[data-bot-drop]') : null;
  window.studioNativeDrag(false);
  if (S.view === 'bots') { await target?.botDropFiles(paths); return; }
  if (S.view === 'skills') { for (const p of paths) await importSkillPath(p); return; }
  if (S.view !== 'chat') setView('chat');
  const r = rangeAtPoint(cx, cy);
  if (r) savedRange = r;
  for (const p of paths) statRef(p);
};

let previewRequest = 0;

function closeFilePreview() {
  previewRequest++;
  workspacePanel.preview = null;
  workspacePanel.selected = S.ws.selected = null;
}

async function previewFile(it) {
  const id = ++previewRequest;
  const ws = S.ws.path;
  const type = ftype(it.name);
  const model = {
    id, path: it.path, name: it.name, icon: svg(type.icon), color: type.color,
    note: L('Carregando...'),
    actions: [
      { id: 'attach', label: L('Referenciar no chat'), icon: svg('pin'), run: () => {
        addRef({ name: it.name, path: it.path, dir: false });
        toast(L('Arquivo referenciado no chat'));
      } },
      { id: 'reveal', label: L('Mostrar no Explorer'), icon: svg('external'), run: () => api('/api/reveal', { path: it.path, ws }) },
      { id: 'close', label: L('Fechar'), icon: svg('x'), run: closeFilePreview },
    ],
  };
  const publish = (data) => { if (id === previewRequest && ws === S.ws.path) workspacePanel.preview = { ...model, ...data }; };
  publish();
  try {
    const r = await api('/api/ws/read?path=' + encodeURIComponent(it.rel) + '&ws=' + encodeURIComponent(ws));
    if (id !== previewRequest || ws !== S.ws.path) return;
    if (r.tooBig) {
      publish({ note: L('Arquivo grande ({0}). Abra no Explorer para ver.', fmtSize(r.size)) });
      return;
    }
    if (r.binary) {
      publish({ note: L('Arquivo binário ({0}). O modelo recebe só o caminho.', fmtSize(r.size)) });
      return;
    }
    const highlighted = highlight(r.text.slice(0, 200000), type.lang).html;
    if (!/\.(html?|svg)$/i.test(it.name)) {
      publish({ note: '', highlighted });
      return;
    }
    const preview = {
      doc: null, note: L('Montando a prévia...'), title: L('Prévia'), sandbox: PREV_SANDBOX,
      visual: L('Visualizar'), code: L('Código'),
      actions: [
        { id: 'full', label: L('Tela cheia'), icon: svg('expand'), run: async () => prevFull(await prevFromWorkspace(it.rel, ws), it.name) },
        { id: 'tab', label: L('Abrir numa aba'), icon: svg('external'), run: async () => prevTab(await prevFromWorkspace(it.rel, ws), it.name) },
      ],
    };
    publish({ note: '', highlighted, preview });
    try { publish({ note: '', highlighted, preview: { ...preview, doc: await prevFromWorkspace(it.rel, ws) } }); }
    catch (e) { publish({ note: '', highlighted, preview: { ...preview, note: e.message } }); }
  } catch (e) { publish({ note: e.message }); }
}

/* ------------------------------------------------------------ Git na pasta de trabalho */
let gitWorkspace = '';
let gitStatusRequest = 0;
let gitWriting = false;

async function writeGit(ws, action, params) {
  if (gitWriting) throw new Error(L('Aguarde a operação atual do Git.'));
  workspacePanel.gitWriting = gitWriting = true;
  try { return await api('/api/ws/git/action', { ws, action, ...params }); }
  finally {
    workspacePanel.gitWriting = gitWriting = false;
    if (ws === S.ws.path) syncGitExplorer(true);
  }
}

function gitItems(files) {
  const groups = { conflicts: [], staged: [], local: [], untracked: [] };
  for (const file of files) {
    const [index, worktree] = file.code;
    if (file.code === '??') groups.untracked.push({ ...file, status: 'new' });
    else if (['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU'].includes(file.code)) groups.conflicts.push({ ...file, status: 'conflict' });
    else {
      const status = (mark) => mark === 'A' ? 'new' : mark === 'D' ? 'removed' : 'edit';
      if (index !== ' ') groups.staged.push({ ...file, status: status(index) });
      if (worktree !== ' ') groups.local.push({ ...file, status: status(worktree) });
    }
  }
  return groups;
}

function gitFileModel(ws, file, staged, revision) {
  const name = file.path.split('/').pop();
  const untracked = file.code === '??';
  return {
    name, path: file.path, patchKey: revision,
    badge: changeBadgeInfo(file.status), icon: svg(untracked ? 'file' : 'filePen'),
    actionLabel: staged ? L('Retirar {0} do commit', file.path) : L('Preparar {0} para commit', file.path),
    actionIcon: staged ? '−' : svg('plus'),
    loading: L('Carregando alterações…'), truncated: L('Mostrando apenas o início da comparação.'),
    preview: untracked ? () => previewFile({ name, path: ws.replace(/[\\/]+$/, '') + '/' + file.path, rel: file.path }) : null,
    toggleIndex: async () => {
      if (gitWriting || ws !== S.ws.path) return;
      try {
        await writeGit(ws, staged ? 'unstage' : 'stage', { path: file.path });
        toast(staged ? L('Arquivo retirado da seleção.') : L('Arquivo preparado para commit.'));
      } catch (error) { toast(error.message, 'err'); }
    },
    load: untracked ? null : async () => {
      const query = new URLSearchParams({ ws, path: file.path, staged: staged ? '1' : '0' });
      const patch = await api('/api/ws/git/diff?' + query);
      if (!patch.text) return { note: L('Sem diferença para exibir.') };
      const lines = patch.text.trimEnd().split('\n');
      return {
        lines: lines.slice(0, 1500).map((line) => ({
          text: line || ' ',
          kind: line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : line.startsWith('@@') ? 'hunk' : '',
        })),
        truncated: patch.truncated || lines.length > 1500,
      };
    },
  };
}

function openGitCommit(ws, repo, count) {
  if (gitWriting) return;
  const message = h('textarea.textarea#git-commit-message', { rows: 4 });
  const error = h('p.err', { role: 'status', hidden: true });
  const commit = h('button.btn.primary', { type: 'button', disabled: true }, L('Criar commit'));
  const submit = async (event) => {
    event.preventDefault();
    if (commit.disabled || gitWriting) return;
    commit.disabled = true;
    error.hidden = true;
    try {
      const result = await writeGit(ws, 'commit', { message: message.value, stagedVersion: repo.stagedVersion });
      dialog.close();
      toast(result.commit ? L('Commit {0} criado.', result.commit) : L('Commit criado.'));
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    } finally { commit.disabled = !message.value.trim(); }
  };
  message.addEventListener('input', () => { if (!gitWriting) commit.disabled = !message.value.trim(); });
  commit.addEventListener('click', submit);
  const dialog = modal({
    title: L('Criar commit'),
    body: h('div.git-commit-form', null, h('p', null, L('Branch {0} · arquivos preparados: {1}', repo.branch, count)),
      h('label', { for: message.id }, L('Mensagem do commit')), message, error),
    foot: [h('button.btn', { type: 'button', onclick: () => dialog.close() }, L('Cancelar')), commit],
  });
}

async function syncGitExplorer(force = false) {
  const ws = S.ws.path;
  if (!ws || S.wsTab !== 'files' || S.ws.explorer !== 'git' || $('#ws').inert || (!force && gitWorkspace === ws)) return;
  gitWorkspace = ws;
  const request = ++gitStatusRequest;
  const old = workspacePanel.git;
  workspacePanel.git = { ...(old.workspace === ws ? old : {}), workspace: ws, note: L('Consultando o Git…') };
  try {
    const repo = await api('/api/ws/git?' + new URLSearchParams({ ws }));
    if (request !== gitStatusRequest || ws !== S.ws.path) return;
    if (repo.state !== 'ready') {
      workspacePanel.git = { workspace: ws, note: repo.state === 'missing' ? L('Git não está instalado neste sistema.') : L('Esta pasta não está em um repositório Git.') };
      return;
    }
    const items = gitItems(repo.files);
    const sections = [['conflicts', L('Conflitos')], ['staged', L('Preparados para commit')],
      ['local', L('Alterações locais')], ['untracked', L('Arquivos não rastreados')]];
    workspacePanel.git = {
      workspace: ws, ready: true, branch: repo.branch, icon: svg('git'),
      commit: repo.stagedVersion && !items.conflicts.length ? () => openGitCommit(ws, repo, items.staged.length) : null,
      commitLabel: L('Criar commit'), rootNote: repo.root === false ? L('Abra a raiz do repositório para criar um commit.') : '',
      sections: sections.filter(([id]) => items[id].length).map(([id, title]) => ({
        id: ws + ':' + id, title, files: items[id].map((file) => gitFileModel(ws, file, id === 'staged', request)),
      })),
      footer: repo.truncated ? L('Mostrando apenas parte dos arquivos.') : !repo.files.length ? L('Nenhuma mudança no Git nesta pasta.') : '',
    };
  } catch (error) {
    if (request === gitStatusRequest && ws === S.ws.path) workspacePanel.git = { workspace: ws, note: error.message };
  }
}

async function chooseWorkspace() {
  const c = cur() || (S.info.conversationWorkspaces ? newConv() : null);
  const proj = projectOf(c);
  const start = usesConversationWorkspace(c) ? S.info.home || S.ws.path : S.ws.path;
  const p = await pickPath({ title: proj ? L('Pasta do projeto {0}', proj.name) : L('Escolher o espaço de trabalho'), mode: 'dir', start });
  if (!p) return;
  if (proj) {
    const st = await api('/api/stat', { path: p }).catch(() => ({}));
    if (!st.exists || !st.dir) { toast(L('Essa pasta não existe.'), 'err'); return; }
    proj.dir = st.path; saveProjects();
    if (projectOf(cur()) === proj) { syncWsRoot(true); renderChatTitle(); renderHomeExtras(); }
    toast(L('Pasta do projeto: {0}', basename(st.path)));
    return;
  }
  await setWorkspace(p, c);
}

function refreshWorkspace(c) {
  if (c && cur() !== c) return;
  syncWsRoot(true);
  if (!cur()?.messages.length) renderMessages(false);
  renderChatTitle(); renderHomeExtras();
}

function useConversationWorkspace(c) {
  delete c.workspace;
  c.privateWorkspace = true;
  saveConvs();
  refreshWorkspace(c);
}

async function setWorkspace(p, c = cur()) {
  const forConversation = !!S.info.conversationWorkspaces;
  if (forConversation && !c) c = newConv();
  try {
    const r = await api('/api/workspace', { path: p, forConversation });
    if (forConversation) {
      c = S.convs.find((conv) => conv.id === c.id);
      if (!c) return;
      c.workspace = r.workspace;
      saveConvs();
    } else S.info.workspace = r.workspace;
    store.set('wsChosen', true);
    S.info.recentWorkspaces = [r.workspace, ...(S.info.recentWorkspaces || []).filter((x) => x !== r.workspace)];
    refreshWorkspace(forConversation ? c : null);
    toast(L('Espaço de trabalho: ') + basename(r.workspace));
  } catch (e) { toast(e.message, 'err'); }
}

/* ------------------------------------------------------------ seletor de caminhos */
function pickPath({ title, mode = 'dir', start }) {
  return new Promise((resolve) => {
    let curPath = start || ''; let selected = null; let done = false;
    const sep = S.info.sep || '\\';
    const home = S.info.home || '';
    const list = h('div.picker-list');
    const crumbs = h('div.crumbs');
    const input = h('input.input.mono', { value: curPath, placeholder: L('Cole um caminho e tecle Enter') });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(input.value.trim().replace(/^"|"$/g, '')); });
    const places = h('div.picker-places', null,
      h('button', { onclick: () => go(home) }, L('Início')),
      h('button', { onclick: () => go(home + sep + L('Desktop')) }, L('Área de trabalho')),
      h('button', { onclick: () => go(home + sep + L('Downloads')) }, L('Downloads')),
      h('button', { onclick: () => go(home + sep + L('Documents')) }, L('Documentos')),
      h('button', { onclick: () => go('') }, L('Unidades')),
      (S.info.recentWorkspaces || []).slice(0, 4).map((p) => h('button', { onclick: () => go(p), title: p }, basename(p))));

    const okBtn = h('button.btn.primary', { onclick: () => finish(mode === 'dir' ? (selected || curPath) : selected) }, mode === 'dir' ? L('Usar esta pasta') : L('Selecionar'));

    async function go(p) {
      try {
        const r = await api('/api/browse?files=' + (mode === 'dir' ? '0' : '1') + '&path=' + encodeURIComponent(p || ''));
        curPath = r.path; selected = null; input.value = r.path;
        crumbs.innerHTML = '';
        if (r.path) {
          const parts = r.path.split(/[\\/]/).filter(Boolean);
          let acc = r.path.startsWith('/') ? '' : '';
          crumbs.append(h('button', { onclick: () => go('') }, L('Unidades')));
          parts.forEach((part, i) => {
            acc = i === 0 ? (r.path.startsWith('/') ? '/' + part : part + sep) : acc + (acc.endsWith(sep) ? '' : sep) + part;
            const target = acc;
            crumbs.append(h('i', null, '/'), h('button', { onclick: () => go(target) }, part));
          });
        }
        list.innerHTML = '';
        if (r.parent !== null && r.path) list.append(h('div.pk.d', { ondblclick: () => go(r.parent), onclick: () => go(r.parent) }, ic('up'), '..'));
        for (const it of r.items) {
          const row = h('div.pk' + (it.dir ? '.d' : ''), null, ic(it.dir ? 'folder' : ftype(it.name).icon), h('span', { style: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, it.name), !it.dir ? h('span', { style: { fontSize: '12px', color: 'var(--muted)' } }, fmtSize(it.size)) : null);
          row.addEventListener('click', () => {
            $$('.pk.sel', list).forEach((x) => x.classList.remove('sel'));
            row.classList.add('sel'); selected = it.path;
            if (!it.dir && mode === 'file') okBtn.textContent = L('Selecionar');
          });
          row.addEventListener('dblclick', () => { if (it.dir) go(it.path); else finish(it.path); });
          list.append(row);
        }
        if (!r.items.length) list.append(h('div.tree-empty', null, mode === 'dir' ? L('Sem subpastas aqui.') : L('Pasta vazia.')));
      } catch (e) { toast(e.message, 'err'); }
    }
    function finish(p) { if (!p) { toast(L('Selecione um item.')); return; } done = true; m.close(); resolve(p); }
    const m = modal({
      title, wide: true,
      body: [places, input, crumbs, list],
      foot: [h('span.muted', { style: { marginRight: 'auto', fontSize: '13px' } }, mode === 'dir' ? L('Clique duas vezes para entrar numa pasta.') : L('Clique duas vezes para escolher.')), h('button.btn', { onclick: () => m.close() }, L('Cancelar')), okBtn],
      onClose: () => { if (!done) resolve(null); },
    });
    go(curPath);
  });
}
