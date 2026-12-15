/* llama studio - caixa de texto com etiquetas (@, arquivos, imagens) */
'use strict';

/* ============================================================ editor com etiquetas */
const editor = () => $('#input');
let savedRange = null;

function focusEditor(toEnd) {
  const ed = editor();
  ed.focus();
  if (toEnd || !savedRange) {
    const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r); savedRange = r.cloneRange();
  }
}

function saveRange() {
  const s = getSelection();
  if (s.rangeCount && editor().contains(s.anchorNode)) savedRange = s.getRangeAt(0).cloneRange();
}

function setEditorText(text) { editor().textContent = text; focusEditor(true); }

function makePill(p) {
  const kind = p.kind;
  const label = kind === 'agent' ? L('Agente') : kind === 'skill' ? L('Habilidade') : kind === 'mcp' ? L('Conector') : kind === 'conv' ? L('Conversa') : L('Arquivo');
  const el = h('span.pill.pill-' + kind, { contenteditable: 'false', dataset: { kind, id: p.id || '', name: p.name || '' } }, h('span.k', null, label + ':'), h('span.v', null, p.name || ''));
  if (kind === 'file') {
    el.dataset.ref = p.ref;
    el.addEventListener('click', () => { const r = S.refs.find((x) => x.id === p.ref); if (r) refAction(r); });
  }
  return el;
}

/** Ponto de inserção no texto a partir de coordenadas, sempre fora das etiquetas. */
function rangeAtPoint(x, y) {
  if (!document.caretRangeFromPoint) return null;
  const r = document.caretRangeFromPoint(x, y);
  if (!r || !editor().contains(r.startContainer)) return null;
  return outsidePill(r);
}
function outsidePill(r) {
  const n = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
  const pill = n?.closest?.('.pill');
  if (pill && editor().contains(pill)) { r.setStartAfter(pill); r.collapse(true); }
  return r;
}

function insertNodeAtCaret(node) {
  const ed = editor();
  let r = savedRange;
  if (!r || !ed.contains(r.startContainer)) { r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); }
  outsidePill(r);
  r.deleteContents();
  const space = document.createTextNode(' ');
  r.insertNode(space);
  r.insertNode(node);
  r.setStartAfter(space); r.collapse(true);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  savedRange = r.cloneRange();
  ed.focus();
}

function insertPill(p) { insertNodeAtCaret(makePill(p)); updatePickers(); }

function editorPills() {
  return $$('.pill', editor()).map((el) => ({ kind: el.dataset.kind, id: el.dataset.id, name: el.dataset.name, ref: el.dataset.ref }));
}

function readEditor() {
  const parts = [];
  const push = (t) => { if (!t) return; const last = parts[parts.length - 1]; if (last?.t === 'text') last.v += t; else parts.push({ t: 'text', v: t }); };
  const walk = (node) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) push(n.textContent.replace(/ /g, ' '));
      else if (n.nodeName === 'BR') push('\n');
      else if (n.dataset?.ghost) continue; // sugestão em cinza: não é texto da mensagem
      else if (n.classList?.contains('pill')) {
        const kind = n.dataset.kind;
        if (kind === 'file') {
          const r = S.refs.find((x) => x.id === n.dataset.ref);
          if (r && r.path && r.status !== 'missing') parts.push({ t: 'pill', kind, name: r.name || basename(r.path), path: r.path, dir: !!r.dir });
        } else parts.push({ t: 'pill', kind, id: n.dataset.id, name: n.dataset.name });
      } else if (n.nodeName === 'DIV' || n.nodeName === 'P') { if (parts.length) push('\n'); walk(n); }
      else walk(n);
    }
  };
  walk(editor());
  // apara espaços nas pontas
  if (parts[0]?.t === 'text') parts[0].v = parts[0].v.replace(/^\s+/, '');
  const lastP = parts[parts.length - 1];
  if (lastP?.t === 'text') lastP.v = lastP.v.replace(/\s+$/, '');
  return parts.filter((p) => p.t !== 'text' || p.v);
}

function partsToContent(parts) {
  return parts.map((p) => {
    if (p.t === 'text') return p.v;
    if (p.kind === 'agent') return '@' + p.name;
    if (p.kind === 'skill') return L('Habilidade:{0}', p.name);
    if (p.kind === 'mcp') return L('Conector:{0}', p.name);
    if (p.kind === 'conv') return L('Conversa:{0}', p.name);
    return `"${p.path}"`;
  }).join('');
}

function loadEditorParts(parts) {
  const ed = editor(); ed.innerHTML = ''; S.refs = [];
  for (const p of parts) {
    if (p.t === 'text') ed.append(document.createTextNode(p.v));
    else if (p.kind === 'file') {
      const r = { id: uid(), name: p.name, path: p.path, dir: p.dir, status: 'ok' };
      S.refs.push(r);
      ed.append(makePill({ kind: 'file', name: p.name, ref: r.id }), document.createTextNode(' '));
    } else ed.append(makePill(p), document.createTextNode(' '));
  }
}

/* ------------------------------------------------------------ menção com @ */
let mention = null; // { items, index, node, start }

function mentionItems(q) {
  q = q.toLowerCase();
  const items = [];
  for (const s of S.skills) if (!q || s.name.toLowerCase().includes(q) || s.id.includes(q)) items.push({ kind: 'skill', id: s.id, name: s.name, desc: s.description });
  for (const s of S.mcp) if (!q || s.name.toLowerCase().includes(q)) items.push({ kind: 'mcp', id: s.name, name: s.name, desc: s.status === 'connected' ? L('{0} ferramentas', s.tools.length) : statusInfo(s.status).label });
  for (const it of S.ws.cache.get('') || []) if (q && it.name.toLowerCase().includes(q)) items.push({ kind: 'file', name: it.name, path: it.path, dir: it.dir, desc: it.dir ? L('pasta do espaço de trabalho') : fmtSize(it.size) });
  // outras conversas: o resumo delas entra como contexto
  const convs = S.convs.filter((c) => c.id !== S.curId && c.messages?.length && (!q || String(c.title).toLowerCase().includes(q)))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, q ? 6 : 4);
  for (const c of convs) items.push({ kind: 'conv', id: c.id, name: String(c.title).slice(0, 60), desc: L('conversa · {0}', fmtStamp(c.updatedAt || c.createdAt || Date.now())) });
  if (!canMentionAgent(cur())) return items.slice(0, 14);
  const agents = agentTargets().filter(t => !t.unavailable && t.aliases.some(a => norm(a).includes(norm(q))))
    .sort((a, b) => Number(norm(b.name) === norm(q)) - Number(norm(a.name) === norm(q)))
    .map(t => ({ kind: 'agent', id: t.id, name: t.name, desc: t.desc, label: t.label }));
  if (cur()?.agentRoster?.some(r => !r.paused) && ['todos', 'all', '所有人'].some(key => key.startsWith(q)))
    agents.push({ kind: 'agent', id: '@all', name: L('Todos'), desc: L('Agentes associados'), label: L('Grupo') });
  // Mantenha os recursos existentes acessíveis mesmo com muitas APIs.
  return [...agents.slice(0, 4), ...items.slice(0, 14), ...agents.slice(4)];
}

function checkMention() {
  const s = getSelection();
  if (!s.rangeCount || !s.isCollapsed) return closeMention();
  const node = s.anchorNode;
  if (node?.nodeType !== 3 || !editor().contains(node)) return closeMention();
  const before = node.textContent.slice(0, s.anchorOffset);
  // "/" no começo da mensagem: prompts salvos
  const sm = before.match(/^\s*\/([^\s/]{0,40})$/);
  if (sm && editor().textContent.trim() === before.trim()) {
    mention = { items: promptItems(sm[1]), index: 0, node, start: s.anchorOffset - sm[1].length - 1, end: s.anchorOffset, slash: true };
    drawMention();
    return;
  }
  const m = before.match(/(?:^|[\s ])@([^\s@ ]{0,40})$/);
  if (!m) return closeMention();
  const items = mentionItems(m[1]);
  mention = { items, index: 0, node, start: s.anchorOffset - m[1].length - 1, end: s.anchorOffset };
  drawMention();
}

function drawMention() {
  const KIND = { skill: L('habilidade'), mcp: L('conector'), file: L('arquivo'), conv: L('conversa') };
  chatComposer.mention = {
    index: mention.index,
    head: mention.slash ? L('Prompts salvos') : mention.items.length ? L('Inserir na mensagem') : '',
    manage: mention.slash ? L('Gerenciar') : '',
    empty: mention.slash ? L('Nenhum prompt com esse nome. Salve um pela mensagem enviada (Salvar como prompt) ou em Gerenciar.') : L('Nenhum agente, habilidade, conector, arquivo ou conversa encontrado.'),
    items: mention.items.map((it) => ({
      kind: it.kind, name: it.name, desc: it.desc || '', kindLabel: it.kind === 'prompt' ? '/' + it.id : it.label || KIND[it.kind],
      icon: it.kind === 'agent' ? 'robot' : it.kind === 'prompt' ? 'bookmark' : it.kind === 'skill' ? 'sparkles' : it.kind === 'mcp' ? 'plug' : it.kind === 'conv' ? 'chat' : it.dir ? 'folder' : ftype(it.name).icon,
    })),
  };
}

function closeMention() { mention = null; if (chatComposer) chatComposer.mention = null; }

function chooseMention(i) {
  const it = mention?.items[i];
  if (!it) return;
  const { node, start, end } = mention;
  const r = document.createRange();
  r.setStart(node, Math.max(0, start)); r.setEnd(node, end);
  r.deleteContents();
  savedRange = r;
  closeMention();
  if (it.kind === 'prompt') { usePrompt(it.prompt); return; }
  if (it.kind === 'file') {
    const ref = { id: uid(), name: it.name, path: it.path, dir: it.dir, status: 'ok' };
    S.refs.push(ref);
    insertPill({ kind: 'file', name: it.name, ref: ref.id });
  } else insertPill({ kind: it.kind, id: it.id, name: it.name });
}

/* ------------------------------------------------------------ barra inferior */
let chatComposer;
const composerDraft = observeState({ hasContent: false, agentPills: [], agentModes: {} });
/** As faixas acima da caixa (Vue): segundo plano, meta, especificação, ramo, plano, fila e avisos. */
let composerNotices;

function initComposerNotices() {
  const active = (id) => { const c = cur(); return c?.id === id ? c : null; };
  const queued = (conversation, item) => {
    const c = active(conversation);
    const list = c?.queue || [];
    return [c, list, list.findIndex((it, i) => (it.id || 'i' + i) === item)];
  };
  composerNotices = window.StudioChat.mountComposerNotices($('#composer-notices'), {
    transferModel: () => {
      const c = cur();
      if (!c?.transfer) return null;
      return {
        id: 'transferbar', cls: 'forkbar', icon: 'cloud',
        text: c.transfer.cloud === !!S.info.cloud ? L('Transferência pendente') : L('Tarefa recebida'),
        actions: [{ label: transferLabel(c), run: () => transferConversation(c) }],
      };
    },
    planModel: activePlan,
    queueModel: activeMessageQueue,
    agentsModel: activeAgents,
    rosterModel: agentRosterModel,
    // quem está com a vez (etapa 4) e o quadro da equipe (etapa 3); 13-orquestrador.js carrega depois, então lido na hora
    handoffModel: () => typeof handoffBarModel === 'function' ? handoffBarModel() : null,
    boardModel: () => typeof teamBoardModel === 'function' ? teamBoardModel() : null,
    icons: menuIcons(),
    labels: liveLabels(() => ({
      progress: L('Progresso'), waiting: L('aguardando você'), proceed: L('Seguir com este plano?'), adjust: L('Ajustar'), continue: L('Continuar'),
      clearPlan: L('Limpar lista'), queue: L('Fila de mensagens'), resume: L('Retomar'), clear: L('Limpar'),
      nowTitle: L('Entra logo depois do passo atual'), nextStep: L('próximo passo'), waitAgain: L('Voltar a esperar a resposta terminar'),
      runNext: L('Executar logo depois do passo atual (sem esperar a resposta inteira)'), runNextShort: L('Executar no próximo passo'),
      up: L('Subir'), editTitle: L('Editar (volta para a caixa de texto)'), edit: L('Editar'), remove: L('Tirar da fila'),
      stopSend: L('Parar e mandar agora'), stopSendTitle: L('Para a resposta (e os subagentes) e manda a fila em seguida, sem esperar o passo atual'),
      configureModel: L('Configurar modelo'),
      agents: L('Agentes'), agentsRunning: L('{0} trabalhando'), agentsAsk: L('um precisa da sua aprovação'), agentsBack: L('Voltar à conversa-mãe'),
    })),
    actions: {
      planToggle: (id, open) => {
        if (!active(id)) return;
        const m = { ...planPreferences.collapsed, [id]: !open };
        const ks = Object.keys(m); if (ks.length > 300) delete m[ks[0]];
        planPreferences.collapsed = m;
        store.set('todosShut', m);
      },
      planAdjust: (id) => {
        const answer = active(id) && S.planWaits.get(id);
        if (!answer) return;
        answer('stop');
        S.runs.get(id)?.abort();
        setEditorText(L('Ajuste o plano: '));
      },
      planContinue: (id) => { if (active(id)) S.planWaits.get(id)?.('go'); },
      planClear: (id) => { const c = active(id); if (c) { c.todos = []; saveConvs(); } },
      queueResume: (id) => { const c = active(id); if (c?.queuePaused && !running(c)) nextInQueue(c, false); },
      queueClear: (id) => { const c = active(id); if (c) { c.queue = []; saveConvs(); } },
      queueStopSend: (id) => { const c = active(id); if (c && running(c)) stopThenSend(c); },
      queueNow: (id, item) => {
        const [c, list, i] = queued(id, item); if (i < 0) return;
        const now = !list[i].now;
        c.queue = list.map((entry, index) => index === i ? { ...entry, now } : entry);
        saveConvs();
        if (now && !running(c)) nextInQueue(c, false);
      },
      queueUp: (id, item) => {
        const [c, list, i] = queued(id, item); if (i < 1) return;
        const reordered = [...list];
        [reordered[i - 1], reordered[i]] = [reordered[i], reordered[i - 1]];
        c.queue = reordered;
        saveConvs();
      },
      queueEdit: (id, item) => {
        const [c, list, i] = queued(id, item); if (i < 0) return;
        const it = list[i];
        c.queue = list.filter((_, index) => index !== i);
        saveConvs();
        const parts = it.parts || [{ t: 'text', v: it.content || '' }];
        const ed = editor();
        if (editorEmpty()) { ed.innerHTML = ''; ed.append(...partsToNodes(parts)); }
        else ed.append(document.createElement('br'), ...partsToNodes(parts));
        ed.focus(); updatePickers();
      },
      queueRemove: (id, item) => {
        const [c, list, i] = queued(id, item); if (i < 0) return;
        c.queue = list.filter((_, index) => index !== i);
        saveConvs();
      },
      configureModel: () => (S.info.cloud ? openSettings('api') : openOnboarding()),
    },
  });
}

function initChatComposer() {
  initComposerNotices();
  initBackgroundNotices();
  chatComposer = window.StudioChat.mountChatComposer($('#composer'), {
    reasoning: thinkLengthBlock('composer'),
    controls: { send: composerSend, requests: requestMeter, context: contextMeter },
    labels: liveLabels(() => ({
      editor: L('Mensagem'), placeholder: L('Pergunte algo ou peça uma tarefa'), insert: L('Inserir'),
      options: L('Opções da conversa'), dropTitle: L('Solte para referenciar'),
      dropHelp: L('O arquivo não é enviado. Entra na mensagem como uma etiqueta com o caminho completo.'),
      voiceMode: L('Conversa por voz'), usage: L('Uso: pedidos por minuto e contexto'),
      completeTab: L('aceita a sugestão'), completeTap: L('Toque na sugestão para aceitar'),
      attachments: { tray: L('Anexos da mensagem'), remove: L('Remover anexo'), removeName: (name) => L('Remover {0}', name) },
    })),
    icons: { ...menuIcons(), insert: svg('plus'), options: svg('sliders'), mic: svg('mic'), caret: svg('chev', 'caret'), drop: svg('pin') },
    editorEvents: {
      keydown: editorKeyDown,
      input: (e) => {
        const ed = e.currentTarget;
        if (!ed.textContent.trim() && !ed.querySelector('.pill')) ed.innerHTML = '';
        saveRange(); checkMention(); updatePickers(); completeSchedule();
      },
      keyup: saveRange,
      mouseup: saveRange,
      blur: () => {
        saveRange();
        completeClear();
        const openMention = mention;
        setTimeout(() => { if (mention === openMention) closeMention(); }, 150);
      },
      paste: pasteIntoEditor,
      drop: (e) => e.preventDefault(),
    },
    // anexos em prévia (AttachmentTray, useAttachments): o Vue lê as etiquetas do texto; daqui vêm os dados e as ações
    attachments: {
      refs: () => S.refs,
      image: (path) => loadImg(path),
      type: (name, dir) => ftype(name, dir),
      ext: extOf, basename, size: fmtSize,
      labels: liveLabels(() => ({ locating: L('Localizando...'), missing: L('Não encontrado'), choose: L('Escolha o arquivo'), folder: L('Pasta'), file: L('Arquivo') })),
      open: (id) => { const r = S.refs.find((x) => x.id === id); if (r) refAction(r); },
      remove: (id) => removeRef(id),
    },
    actions: {
      acceptCompletion: () => completeAccept(),
      insert: () => togglePop('#pop-plus', plusMenu),
      model: () => togglePop('#pop-model', modelMenu),
      skills: () => togglePop('#pop-skills', skillsMenu),
      mcp: () => togglePop('#pop-mcp', mcpMenu),
      ws: () => togglePop('#pop-ws', wsMenu),
      usage: () => togglePop('#pop-usage', usageMenu),
      approve: () => togglePop('#pop-approve', approveMenu),
      persona: () => togglePop('#pop-persona', personaMenu),
      auto: () => togglePop('#pop-auto', autoMenu),
      closeMenu,
      chooseMention: (i) => chooseMention(i),
      manageMention: () => { closeMention(); managePrompts(); },
      plan: togglePlan,
      options: () => togglePop('#bar-more', updatePickers),
      mic: () => VOICE.on ? stopDictation() : startDictation(),
      voiceMode: () => toggleVoiceMode(),
      // Desfocar no pointerdown encolhe a caixa antes de o toque chegar ao botão.
      holdSend: (event) => { if (document.activeElement === editor()) event.preventDefault(); },
      send: (event) => {
        if (document.activeElement === editor()) event.currentTarget.focus({ preventScroll: true });
        return send();
      },
    },
  });
  const syncDraft = () => { composerDraft.hasContent = !editorEmpty(); };
  new MutationObserver(syncDraft).observe(editor(), { childList: true, characterData: true, attributes: true, subtree: true });
  syncDraft();
  window.StudioChat.watchState([() => S.curId, () => S.runs.get(S.curId)], sendRing);
  initLimitPolling();
  initDictation();
}

function editorKeyDown(e) {
  if (e.isComposing) return;
  // sugestão em cinza: Tab aceita, Esc descarta, qualquer outra tecla segue normal (e a sugestão some no input)
  if (COMPLETE.text && !mention && completeGhost()) {
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); completeAccept(); return; }
    if (e.key === 'Escape') { e.preventDefault(); completeClear(); return; }
    if (e.key === 'Enter' || /^Arrow|^Home$|^End$|^Page/.test(e.key)) completeClear();
  }
  if (mention && chatComposer?.mention && mention.items.length) {
    if (e.key === 'ArrowDown') { e.preventDefault(); mention.index = (mention.index + 1) % mention.items.length; drawMention(); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); mention.index = (mention.index - 1 + mention.items.length) % mention.items.length; drawMention(); return; }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); chooseMention(mention.index); return; }
    if (e.key === 'Escape') { e.preventDefault(); closeMention(); return; }
  }
  if (e.key !== 'Enter') return;
  e.preventDefault();
  if (e.shiftKey) document.execCommand('insertLineBreak');
  else send(e.ctrlKey || e.metaKey);
}

function pasteIntoEditor(e) {
  e.preventDefault();
  const imgs = [...(e.clipboardData?.items || [])].filter((i) => i.kind === 'file' && i.type.startsWith('image/')).map((i) => i.getAsFile()).filter(Boolean);
  if (imgs.length) { saveRange(); imgs.forEach(pasteImage); return; }
  if (e.clipboardData?.files?.length) { saveRange(); handleDrop(e.clipboardData); return; }
  const text = e.clipboardData?.getData('text/plain');
  if (text) document.execCommand('insertText', false, text);
}

/* Menus da caixa de mensagem (Vue): cada função *Menu() devolve a descrição do menu (blocos) e o componente
   ComposerMenu desenha, cuida do teclado (setas, Home/End, Esc), do foco e da altura. Um aberto por vez. */
const MENU_TRIGGER = {
  'pop-plus': 'plus-btn', 'pop-model': 'pick-model', 'pop-think': 'pick-model', 'pop-approve': 'approval-shortcut',
  'pop-persona': 'pick-persona', 'pop-auto': 'pick-auto', 'pop-skills': 'pick-skills', 'pop-mcp': 'pick-mcp',
  'pop-ws': 'pick-ws', 'pop-usage': 'usage-btn', 'pop-ws-home': 'home-ws-btn',
};
let menuOpen = null; // { key, build, host }
let MENU_ICONS = null;
function menuIcons() { return MENU_ICONS ||= Object.fromEntries(Object.keys(ICONS).map((k) => [k, svg(k)])); }
function menuHost(key) {
  return key === 'pop-ws-home' ? chatHome : chatComposer;
}
function menuSpec(out) { return Array.isArray(out) ? { blocks: out.filter(Boolean) } : { ...out, blocks: out.blocks.filter(Boolean) }; }
function closePops() {
  if (chatComposer) { chatComposer.optionsOpen = false; chatComposer.menu = null; }
  if (menuOpen?.host && menuOpen.host !== chatComposer) menuOpen.host.menu = null;
  menuOpen = null;
  chatHeader?.closeMenu();
}
/** Fechado pelo próprio menu (Esc, item escolhido, Tab para fora): o foco volta ao botão que abriu, se ficou no menu. */
function closeMenu({ restore } = {}) {
  const trigger = (menuOpen?.host?.menu || chatComposer?.menu)?.trigger;
  const inMenu = !!document.activeElement?.closest('.popover') || document.activeElement === document.body;
  closePops();
  if (!restore || !inMenu) return;
  const t = trigger && $('#' + trigger);
  (t && t.offsetParent !== null && !t.closest('[inert]') ? t : $('#more-btn'))?.focus();
}
/** O menu aberto, se for este (sem o #). */
function menuIsOpen(key) { return menuOpen?.key === key; }
/** Redesenha o menu aberto com os dados de agora (marcou uma caixa, chegou status novo...). */
function refreshMenu(key) {
  if (!menuIsOpen(key)) return;
  menuOpen.host.menu = { ...menuOpen.host.menu, ...menuSpec(menuOpen.build()), focus: false };
}
function togglePop(id, build) {
  const key = id.replace(/^#/, '');
  if (key === 'bar-more') {
    const was = chatComposer.optionsOpen;
    closePops();
    if (!was) { build(); chatComposer.optionsOpen = true; }
    return;
  }
  const host = menuHost(key);
  const wasOpen = menuOpen?.key === key;
  // aberto pelo teclado (ou de dentro de outro menu): o foco vai para o primeiro item
  const keyboard = !!document.activeElement?.matches?.(':focus-visible') || !!document.activeElement?.closest('.bar .popover');
  closePops();
  if (wasOpen || !host) return;
  menuOpen = { key, build, host };
  host.menu = { id: key, trigger: MENU_TRIGGER[key] || null, focus: keyboard, ...menuSpec(build()) };
}
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.pick-wrap') && !e.target.closest('#pop-mention')) closePops();
});

function renderComposer() {
  updatePickers();
  if (typeof drawForkBar === 'function') drawForkBar();
}

function composerSend() {
  const run = S.runs.get(S.curId);
  const busy = !!run;
  // respondendo + texto na caixa: o botão enfileira (Esc continua parando)
  const queueMode = busy && composerDraft.hasContent;
  const stopMode = busy && !queueMode;
  // já pediu para parar e ainda não parou: o próximo clique força
  const stopping = stopMode && S.stoppingRuns.has(run);
  return {
    icon: svg(queueMode ? 'list' : busy ? 'stop' : 'send'), stop: stopMode, queue: queueMode, stopping,
    title: queueMode ? (S.settings.followUp === 'end' ? L('Mandar quando a resposta terminar (Enter) · Ctrl+Enter: no próximo passo · Esc para parar') : L('Mandar no próximo passo (Enter) · Ctrl+Enter: quando a resposta terminar · Esc para parar')) : stopping ? L('Parando... clique de novo para forçar a parada') : busy ? L('Parar (Esc)') : L('Enviar (Enter)'),
  };
}

function chatReadiness(c = cur()) {
  if (mainApiForChat(c)) return '';
  if (S.info.cloud) return 'cloud';
  if (S.health.status === 'ok') return '';
  if (S.health.status === 'loading') return 'loading';
  if (S.health.status === 'unknown') return 'checking';
  return 'local';
}

function drawChatReadiness() {
  if (!composerNotices) return;
  const state = chatReadiness();
  if (!state) { composerNotices.readiness = null; return; }
  composerNotices.readiness = {
    state,
    title: state === 'checking' ? L('Verificando o modelo…') : state === 'loading' ? L('Carregando o modelo…') : L('Nenhum modelo disponível'),
    sub: state === 'cloud' ? L('Vincule um provedor para conversar.') : L('Você pode continuar escrevendo.'),
    canConfigure: state === 'cloud' || state === 'local',
  };
}

function activeSel(conv) {
  const skills = new Set(S.sel.skills); const mcpS = new Set(S.sel.mcp);
  for (const m of conv?.messages || []) for (const p of m.parts || []) {
    if (p.kind === 'skill') skills.add(p.id);
    if (p.kind === 'mcp') mcpS.add(p.id);
  }
  return {
    skills: [...skills].filter((id) => S.skills.some((s) => s.id === id)),
    mcp: [...mcpS].filter((n) => S.mcp.some((s) => s.name === n)),
  };
}

function updatePickers() {
  const c = cur();
  syncThinkLengthControls();
  const act = activeSel(c);
  const pills = editorPills();
  syncAgentDraft(pills);
  const nSk = new Set([...act.skills, ...pills.filter((p) => p.kind === 'skill').map((p) => p.id)]).size;
  const nMcp = new Set([...act.mcp, ...pills.filter((p) => p.kind === 'mcp').map((p) => p.id)]).size;

  const want = convModel(c);
  const pending = want && S.models.active && want.id !== S.models.active;
  const isRemote = want?.model?.startsWith('remote:');
  const remoteApi = isRemote ? apiById(want.model.slice(7)) : null;
  const dot = pending ? 'idle' : isRemote
    ? (remoteApi?.online === true ? 'ok' : remoteApi?.online === false ? 'err' : 'idle')
    : ({ ok: 'ok', loading: 'busy', offline: 'err' }[S.health.status] || 'idle');
  const label = want ? want.name : S.model ? shortModel(S.model) : (S.health.status === 'loading' ? 'carregando...' : 'llama-server');
  chatComposer.model = {
    dot,
    label: label.replace(/[-_.](I?Q\d[\w]*|BF16|F16|F32)$/i, ''),
    title: pending ? L('{0}: será carregado no lugar de {1} quando você enviar', want.name, modelById(S.models.active)?.name || L('o atual')) : (want?.model || S.model || S.info.llamaUrl || ''),
  };
  drawChatReadiness();

  const pers = personaOf(c);
  const ap = approvalOf(c);
  const canChangeApproval = !(c && typeof botOf === 'function' && botOf(c));
  const apLabel = APPROVE_OPTS().find((o) => o[0] === ap)?.[1] || ap;
  const apIcon = ap === 'never' ? 'zap' : ap === 'all' ? 'unlock' : 'shield';
  const apTitle = L('Aprovação: {0}\nQuando o studio pede sua permissão nesta tarefa', apLabel);
  const al = autoLevelOf(c);
  const pl = planOf(c);
  const skNames = act.skills.map((id) => S.skills.find((k) => k.id === id)?.name || id);
  const proj = projectOf(c);
  const wsLabel = usesConversationWorkspace(c) ? L('Pasta da conversa') : L('Espaço de trabalho');
  const approval = {
    id: 'approve', icon: svg(apIcon), title: apTitle, label: L('Aprovação: {0}', apLabel),
    on: ap !== 'writes', hidden: !canChangeApproval,
  };
  chatComposer.approvalShortcut = canChangeApproval && (ap !== 'writes' || simpleMode())
    ? { ...approval, color: ap === 'never' ? 'var(--warn)' : null }
    : null;
  const options = [
    approval,
    {
      id: 'persona', icon: svg('user'), avatar: pers ? (pers.name[0] || '?').toUpperCase() : null,
      title: pers ? L('Personalidade: {0}', pers.name) : L('Personalidade: nenhuma'),
      label: pers ? pers.name : L('Personalidade'), on: !!pers, color: pers?.color,
    },
    {
      id: 'plan', icon: svg('list'), title: pl ? L('Modo plano: ligado (o modelo só investiga e propõe)') : L('Modo plano: desligado'),
      label: L('Modo plano'), on: pl, color: '#0e9f8a',
    },
    {
      id: 'auto', icon: svg(al === 'desligado' ? 'ban' : 'signpost'),
      title: L('Recursos automáticos: {0}', AUTO_LEVELS.find((o) => o[0] === al)[1]),
      label: L('Automático'), on: al !== 'equilibrado',
      color: al === 'desligado' ? 'var(--muted)' : al === 'liberal' ? '#d99a1e' : 'var(--accent)',
    },
    {
      id: 'skills', icon: svg('sparkles'), title: nSk ? L('Habilidades: {0}', skNames.join(', ') || nSk) : L('Habilidades: nenhuma'),
      label: L('Habilidades'), on: nSk > 0, badge: nSk, color: 'var(--skill)',
    },
    {
      id: 'mcp', icon: svg('plug'), title: nMcp ? L('Conectores: {0}', act.mcp.join(', ') || nMcp) : L('Conectores: nenhum'),
      label: L('Conectores'), on: nMcp > 0, badge: nMcp, color: 'var(--mcp)',
    },
    {
      id: 'ws', icon: svg('folder'), title: proj ? L('Projeto: {0}\n{1}', proj.name, S.ws.path) : L('Espaço de trabalho: {0}', S.ws.path || '...'),
      label: proj ? proj.name : wsLabel, on: !!proj, color: '#b07a14',
    },
  ];
  chatComposer.options = options;
  chatComposer.activeOptions = options.filter((option) => option.on && !option.hidden).length;
  drawChatReadiness();
}

function skillsMenu() {
  const pick = (ids) => { S.sel.skills = ids; saveSel(); updatePickers(); renderChatTitle(); refreshMenu('pop-skills'); };
  return { cls: 'pop-skills', label: L('Habilidades'), blocks: [
    { type: 'head', text: L('Habilidades ativas em todas as mensagens'), action: S.sel.skills.length ? { label: L('Limpar'), keep: true, run: () => pick([]) } : null },
    S.skills.length ? null : { type: 'empty', text: L('Nenhuma habilidade ainda. Crie ou importe no menu Habilidades.') },
    ...S.skills.map((s) => ({ type: 'check', key: 's:' + s.id, checked: S.sel.skills.includes(s.id), title: s.name, desc: s.description,
      run: (on) => pick(on ? [...new Set([...S.sel.skills, s.id])] : S.sel.skills.filter((x) => x !== s.id)) })),
    { type: 'foot', icon: 'gear', label: L('Gerenciar habilidades'), run: () => setView('skills') },
  ] };
}

function mcpMenu() {
  const on = enabledGroups();
  const groupNames = on.map((g) => TOOL_INFO[g]?.short || TOOL_INFO[g]?.title || g);
  return { cls: 'pop-mcp', label: L('Conectores'), blocks: [
    { type: 'head', text: L('Ferramentas disponíveis ao modelo') },
    { type: 'item', icon: 'wrench', label: L('Ferramentas internas: {0} de {1} ativas', on.length, TOOL_GROUPS.length), sub: groupNames.join(', ') || 'nenhuma', tag: L('Configurar'), run: () => openSettings('tools') },
    { type: 'sep' },
    S.mcp.length ? null : { type: 'empty', text: L('Nenhum conector MCP configurado.') },
    ...S.mcp.map((s) => {
      const st = statusInfo(s.status);
      return { type: 'check', key: 'm:' + s.name, checked: S.sel.mcp.includes(s.name), title: s.name,
        status: { dot: st.dot, text: s.status === 'connected' ? L('{0} ferramentas', s.tools.length) : st.label },
        desc: s.error || s.tools.slice(0, 6).map((t) => t.name).join(', '),
        run: (on) => { S.sel.mcp = on ? [...new Set([...S.sel.mcp, s.name])] : S.sel.mcp.filter((x) => x !== s.name); saveSel(); updatePickers(); renderChatTitle(); refreshMenu('pop-mcp'); } };
    }),
    { type: 'foot', icon: 'gear', label: L('Gerenciar conectores'), run: () => setView('mcp') },
  ] };
}

function modelById(id) { return S.models.models.find((m) => m.id === id) || null; }
/** Modelo escolhido para a conversa (ou o carregado agora). */
function convModel(c) {
  const id = c ? c.modelId : S.draftModel;
  return modelById(id) || modelById(S.models.active);
}

async function loadModels() {
  try { S.models = observeState(await api('/api/models')); } catch { return; }
  updatePickers();
  drawGettingStarted();
  if (S.view === 'server') drawModels();
}

async function activateModel(id, quiet) {
  const m = modelById(id);
  if (!quiet) toast(L('Carregando {0}...', m?.name || L('modelo')));
  S.llama = noteLlama(await api('/api/models/activate', { id }));
  S.models.active = id; S.model = ''; S.nCtx = 0;
  updatePickers();
  if (S.view === 'server') { drawServerStatus(); drawServerForm(); drawModels(); }
}

/* ---- Testes: escalar para um modelo maior ----
   Falhas seguidas de ferramenta (ou a mesma chamada falhando de novo) trocam o modelo carregado
   por um maior no meio da resposta. Só com o modo avançado, e só se nenhuma outra conversa estiver usando o servidor. */
function escalateCfg() { const e = S.settings.escalate || {}; return S.settings.advanced && e.on && e.model ? { after: Number(e.after) || 3, then: e.then || 'voltar', model: e.model } : null; }
/** Conta as falhas do passo; devolve o motivo quando é hora de escalar. */
function escalateWhy(conv, msg, st) {
  const cfg = escalateCfg();
  // modo autônomo (segundo plano, meta): não troca o modelo sozinho — trocaria o modelo carregado de todo mundo
  // no meio da tarefa, sem ninguém para ver; a meta já muda de rumo entre as rodadas
  if (!cfg || st.done || (typeof autonomous === 'function' && autonomous(conv))) return '';
  for (const tc of msg.tool_calls || []) {
    const r = conv.messages.find((m) => m.role === 'tool' && m.tool_call_id === tc.id);
    if (!r || r.status === 'denied') continue;
    if (r.status === 'error') {
      st.fails++;
      const sig = tc.function.name + ' ' + normArgs(tc.function.arguments);
      if (st.sigs.has(sig)) st.repeat = tc.function.name;
      st.sigs.add(sig);
    } else if (r.status === 'ok') { st.fails = 0; }
  }
  if (st.repeat) return L('repetiu {0} com o mesmo erro', st.repeat);
  if (st.fails >= cfg.after) return L('{0} falhas seguidas', st.fails);
  return '';
}
function normArgs(a) {
  const o = parseArgs(a);
  if (!o) return String(a || '');
  return JSON.stringify(o, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
}
async function escalate(conv, why, st, signal) {
  const cfg = escalateCfg(); st.done = true;
  const big = modelById(cfg.model); const small = modelById(S.models.active);
  if (!big || big.id === S.models.active) return;
  if ([...S.runs.keys()].some((id) => id !== conv.id)) {
    conv.messages.push({ role: 'notice', icon: 'flask', content: L('Ia escalar para {0} ({1}), mas outra conversa está usando o servidor.', big.name, why) });
    return;
  }
  conv._thinkNext = true;
  conv.messages.push({ role: 'notice', content: L('Escalado para {0}: {1} {2}.', big.name, small?.name || L('o modelo atual'), why) });
  conv.messages.push({ role: 'user', hidden: true, note: true, content: L('(Nota do studio: o modelo anterior{0} {1} nesta tarefa. Você é um modelo maior assumindo daqui. Releia os erros acima, descubra a causa e, se preciso, siga por outro caminho.)', small ? ` (${small.name})` : '', why) });
  saveConvs(); scheduleRender();
  conv._waitingModel = true; conv._waitText = L('Trocando para {0}...', big.name); scheduleRender();
  try { await activateModel(big.id, true); } finally { conv._waitingModel = false; conv._waitText = ''; }
  await waitModel(conv, signal); await assignSlot(conv);
  // voltar: a conversa fica presa ao modelo de antes, e o próximo pedido troca de volta
  if (cfg.then === 'ficar') conv.modelId = big.id; else if (!conv.modelId && small) conv.modelId = small.id;
  saveConvs();
}

/** Antes de responder: carrega o modelo da conversa (esperando outras conversas terminarem).
 *  Conversa numa API externa não carrega nada nem espera ninguém: várias respondem ao mesmo tempo. */
async function ensureModel(conv, signal) {
  const want = conv.modelId && modelById(conv.modelId);
  if (!want || want.id === S.models.active) return;
  if (String(want.model || '').startsWith('remote:')) return;
  // só as conversas que usam o llama-server atrapalham a troca do modelo local
  const others = () => [...S.runs.keys()].some((id) => {
    if (id === conv.id) return false;
    const o = S.convs.find((x) => x.id === id);
    return !o?._waitingModel && !mainApiForChat(o);
  });
  if (others()) {
    conv._waitingModel = true; conv._waitText = L('Esperando outra conversa terminar para trocar para {0}.', want.name); scheduleRender();
    try { while (others() && !signal.aborted) await new Promise((r) => setTimeout(r, 700)); }
    finally { conv._waitingModel = false; conv._waitText = ''; }
  }
  if (signal.aborted || want.id === S.models.active) return;
  conv._waitingModel = true; conv._waitText = L('Trocando para {0}...', want.name); scheduleRender();
  try { await activateModel(want.id, true); } finally { conv._waitingModel = false; conv._waitText = ''; }
}

function chooseModel(id) {
  const c = cur();
  thinkSwap(c, convModel(c)?.id, id);
  const prev = kitModelId();
  if (prev && prev !== id) saveKit(prev);
  if (c) { c.modelId = id; saveConvs(); } else S.draftModel = id;
  // o modelo novo traz a seleção dele; se ainda não tiver, herda a atual
  if (!applyKit(id, true)) saveKit(id);
  updatePickers();
  // ninguém respondendo: já carrega, para a próxima mensagem não esperar
  if (id !== S.models.active && !S.runs.size) activateModel(id).catch((e) => toast(e.message, 'err'));
}

function modelMenu() {
  const st = { ok: L('Pronto'), loading: L('Carregando o modelo'), offline: L('Desligado ou inacessível') }[S.health.status] || L('Verificando');
  const want = convModel(cur());
  const effort = THINK_OPTS.find(([value]) => value === thinkOf(cur()))?.[1];
  return { label: L('Modelo'), blocks: [
    thinkLengthBlock('model'),
    { type: 'head', text: L('Modelo desta conversa') },
    { type: 'item', icon: 'brain', label: L('Raciocínio'), sub: effort, chev: true, keep: true, run: () => togglePop('#pop-think', thinkMenu) },
    { type: 'sep' },
    S.models.models.length ? null : { type: 'path', text: S.model || L('Nenhum modelo cadastrado') },
    ...S.models.models.map((m) => {
      const loaded = m.id === S.models.active;
      return { type: 'item', key: 'm:' + m.id, cls: 'model-item', selected: want?.id === m.id,
        dot: loaded ? ({ ok: 'ok', loading: 'busy', offline: 'err' }[S.health.status] || '') : 'idle', label: m.name,
        sub: loaded ? L('{0} · contexto {1}', st, fmtK(m.context)) : L('contexto {0} · troca ao escolher', fmtK(m.context)),
        run: () => chooseModel(m.id) };
    }),
    { type: 'sep' },
    { type: 'note', text: L('Só um modelo fica carregado por vez. Cada modelo lembra as habilidades, conectores e ferramentas que estavam marcados com ele.') },
    S.llama && !S.llama.running && S.health.status === 'offline' ? { type: 'item', icon: 'play', label: L('Iniciar o servidor'), run: () => startLlama() } : null,
    S.llama?.running ? { type: 'item', icon: 'stop', label: L('Parar o servidor'), run: () => stopLlama() } : null,
    { type: 'item', icon: 'server', label: L('Gerenciar modelos e servidor'), run: () => setView('server') },
  ] };
}

function wsMenu() {
  const c = cur();
  const proj = projectOf(c);
  const label = usesConversationWorkspace(c) ? L('Pasta da conversa') : L('Espaço de trabalho');
  return { label: L('Pasta de trabalho'), blocks: [
    { type: 'head', text: proj ? L('Pasta do projeto {0}', proj.name) : label },
    { type: 'path', text: S.ws.path },
    proj ? { type: 'item', icon: 'gear', label: L('Configurar o projeto'), run: () => editProject(proj) } : null,
    ...(proj ? [] : (S.info.recentWorkspaces || []).filter((x) => x !== S.ws.path).slice(0, 5))
      .map((p) => ({ type: 'item', key: 'w:' + p, icon: 'folder', label: basename(p), sub: p, run: () => setWorkspace(p) })),
    { type: 'sep' },
    { type: 'item', icon: 'folderOpen', label: L('Escolher outra pasta...'), run: () => chooseWorkspace() },
    { type: 'item', icon: 'external', label: L('Abrir no Explorer'), run: () => api('/api/reveal', { path: '.', ws: S.ws.path }) },
    { type: 'item', icon: 'panel', label: $('#ws').classList.contains('hidden') ? L('Mostrar painel de arquivos') : L('Ocultar painel de arquivos'), run: () => toggleWs() },
    S.info.conversationWorkspaces && c && !proj && !c.forkWs && !usesConversationWorkspace(c)
      ? { type: 'item', icon: 'folder', label: L('Usar a pasta da conversa'), run: () => useConversationWorkspace(c) } : null,
  ] };
}

/** Envia arquivos deste aparelho para a pasta "anexos" do espaço de trabalho (do PC ou da nuvem) e põe a
 *  etiqueta na mensagem. No celular e em outro navegador é o único jeito de mandar um arquivo. */
async function uploadFiles(files) {
  saveRange();
  for (const f of files) {
    const r = addRef({ name: f.name || 'arquivo', status: 'loading' });
    try {
      if (f.size > 200 * 1024 * 1024) throw new Error(L('maior que 200 MB'));
      const up = await api('/api/ws/upload?name=' + encodeURIComponent(f.name || 'arquivo') + '&ws=' + encodeURIComponent(S.ws.path), f);
      r.path = up.path; r.name = basename(up.path); r.status = 'ok';
      if (/^image\//.test(f.type)) {
        const data = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(f); });
        if (data) S.imgData.set(up.path, data);
      }
    } catch (e) { r.status = 'missing'; toast(L('Não consegui enviar {0}: {1}', f.name, e.message), 'err'); }
    updateRefPill(r);
  }
  refreshTree(); updatePickers();
}
function pickUpload(accept) {
  const input = h('input', { type: 'file', multiple: true, hidden: true });
  if (accept) input.accept = accept;
  input.onchange = () => { if (input.files?.length) uploadFiles([...input.files]); input.remove(); };
  document.body.append(input);
  input.click();
}

/** Na nuvem móvel, o menu de arquivos prioriza anexos do aparelho. */
function compactBar() { return !!S.info?.cloud && matchMedia('(max-width: 640px)').matches; }

function plusMenu() {
  const compact = compactBar();
  return { label: L('Inserir na mensagem'), blocks: [
    { type: 'head', text: L('Inserir na mensagem') },
    { type: 'item', icon: 'paperclip', label: L('Enviar arquivos'), sub: HUB ? L('Deste aparelho para a pasta anexos do studio') : L('Copia para a pasta anexos do espaço de trabalho'), run: () => pickUpload() },
    { type: 'item', icon: 'image', label: L('Foto ou imagem'), sub: L('Da galeria ou da câmera'), run: () => pickUpload('image/*') },
    compact ? null : { type: 'item', icon: 'pin', label: L('Arquivo ou pasta do computador'), sub: L('Entra o caminho completo, sem enviar o arquivo'), run: async () => {
      const p = await pickPath({ title: L('Referenciar arquivo ou pasta'), mode: 'any', start: S.ws.path });
      if (p) { const st = await api('/api/stat', { path: p, ws: S.ws.path }); addRef({ name: basename(p), path: st.path, dir: st.dir }); }
    } },
    { type: 'item', icon: 'refresh', label: L('Trabalhar até terminar'), sub: L('Meta: o Llama continua sozinho, com juiz a cada rodada'), run: () => openAgentsTab('meta') },
    { type: 'item', icon: 'sparkles', label: L('Habilidade ou conector'), sub: L('O mesmo que digitar @'), run: () => { focusEditor(); document.execCommand('insertText', false, '@'); checkMention(); } },
    { type: 'item', icon: 'bookmark', label: L('Prompt salvo'), sub: L('O mesmo que digitar / no começo da mensagem'), run: () => {
      if (editor().textContent.trim()) { managePrompts(); return; }
      focusEditor(); document.execCommand('insertText', false, '/'); checkMention();
    } },
    ...(compact ? [] : [
      { type: 'sep' },
      { type: 'item', icon: 'download', label: L('Importar habilidades'), run: () => setView('skills') },
      { type: 'item', icon: 'plus', label: L('Adicionar conector MCP'), run: () => setView('mcp') }]),
  ] };
}

/* ------------------------------------------------------------ arquivos arrastados */
function locKey(r) { return `${r.name}|${r.size}|${r.lastModified}`; }

function refPillEls(r) { return $$(`.pill[data-ref="${r.id}"]`, editor()); }

/** Tira um anexo da mensagem: a etiqueta no texto e a referência. */
function removeRef(id) {
  const r = S.refs.find((x) => x.id === id);
  if (!r) return;
  refPillEls(r).forEach((el) => el.remove());
  S.refs = S.refs.filter((x) => x !== r);
  updatePickers();
}

function updateRefPill(r) {
  // pacote de configurações arrastado para a janela: abre a importação em vez de virar etiqueta
  if (r.status === 'ok' && /\.studio\.json$/i.test(r.path || '') && !r.offered) {
    r.offered = true;
    for (const el of refPillEls(r)) el.remove();
    importDialog(r.path);
    return;
  }
  if (chatComposer) chatComposer.attachRev++;
  for (const el of refPillEls(r)) {
    el.classList.remove('loading', 'missing', 'choose');
    if (r.status !== 'ok') el.classList.add(r.status);
    el.querySelector('.v').textContent = r.name || basename(r.path);
    el.dataset.name = r.name || '';
    el.title = r.status === 'loading' ? L('Localizando no computador...') : r.status === 'missing' ? L('Não encontrei este arquivo. Clique para resolver.') : r.status === 'choose' ? L('Há mais de um arquivo com este nome. Clique para escolher.') : r.path;
  }
}

function addRef(r) {
  const ref = { id: uid(), status: 'ok', ...r };
  S.refs.push(ref);
  insertPill({ kind: 'file', name: ref.name || basename(ref.path), ref: ref.id });
  updateRefPill(ref);
  return ref;
}

async function remember(r) {
  if (!r.path) return;
  const cache = store.get('loc', {});
  if (r.size != null) { cache[locKey(r)] = r.path; store.set('loc', cache); }
  api('/api/remember', { path: r.path }).catch(() => {});
}

async function locateRef(r) {
  try {
    const cached = store.get('loc', {})[locKey(r)];
    if (cached && !r.dir) {
      const st = await api('/api/stat', { path: cached, ws: S.ws.path });
      if (st.exists && st.size === r.size) { r.path = cached; r.status = 'ok'; updateRefPill(r); return; }
    }
    const res = await api('/api/locate', { name: r.name, size: r.size, lastModified: r.lastModified, isDir: r.dir });
    const exact = res.matches.filter((m) => m.exact);
    if (exact.length === 1 || (res.matches.length === 1 && (r.dir || res.matches[0].score >= 3))) {
      r.path = (exact[0] || res.matches[0]).path; r.status = 'ok'; remember(r);
    } else if (res.matches.length) {
      r.options = res.matches; r.path = res.matches[0].path; r.status = 'choose';
    } else r.status = 'missing';
  } catch (e) { r.status = 'missing'; console.warn(e); }
  updateRefPill(r);
}

function refAction(ref) {
  if (ref.status === 'loading') return;
  const options = ref.status === 'choose' || ref.options?.length > 1 ? ref.options || [] : [];
  const attach = (path) => {
    ref.path = path; ref.status = 'ok';
    remember(ref); updateRefPill(ref);
    return true;
  };
  modal({ title: ref.name || L('Arquivo'), editor: {
    type: 'attachments',
    description: ref.status === 'missing' ? L('Não encontrei "{0}" nas pastas comuns nem no índice de pesquisa do Windows.', ref.name)
      : ref.status === 'choose' ? L('Há mais de um "{0}" no computador. Qual deles?', ref.name) : ref.path,
    options: options.map((item) => ({
      path: item.path,
      detail: [item.exact ? L('mesmo tamanho e data') : L('mesmo nome'), item.size != null && !ref.dir ? fmtSize(item.size) : null,
        item.mtime ? new Date(item.mtime).toLocaleString(LOCALE) : null].filter(Boolean).join(', '),
      run: () => attach(item.path),
    })),
    actions: [
      { label: L('Remover da mensagem'), class: 'danger tw:mr-auto', run() { removeRef(ref.id); return true; } },
      { label: L('Informar caminho'), async run() {
        const path = await promptBox(L('Caminho do arquivo'), L('Cole o caminho completo de "{0}"', ref.name), ref.path || '', L('Usar'));
        if (!path) return false;
        const stat = await api('/api/stat', { path: path.replace(/^"|"$/g, ''), ws: S.ws.path });
        if (!stat.exists) throw new Error(L('Esse caminho não existe.'));
        ref.dir = stat.dir; ref.name = basename(stat.path);
        return attach(stat.path);
      } },
      ref.file && ref.status !== 'ok' && { label: L('Copiar para o espaço de trabalho'), class: 'primary', async run(close) {
        ref.status = 'loading'; updateRefPill(ref); close();
        try {
          const uploaded = await api('/api/ws/upload?name=' + encodeURIComponent(ref.name) + '&ws=' + encodeURIComponent(S.ws.path), ref.file);
          ref.path = uploaded.path; ref.status = 'ok'; ref.file = null; updateRefPill(ref); refreshTree();
          toast(L('Copiado para a pasta anexos do espaço de trabalho'));
        } catch (error) { ref.status = 'missing'; updateRefPill(ref); toast(error.message, 'err'); }
        return false;
      } },
    ].filter(Boolean),
  } });
}

function fileUriToPath(u) {
  try {
    const url = new URL(u.trim());
    if (url.protocol !== 'file:') return null;
    let p = decodeURIComponent(url.pathname);
    if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1).replace(/\//g, '\\');
    if (url.host) p = `\\\\${url.host}${p.replace(/\//g, '\\')}`;
    return p;
  } catch { return null; }
}

function statRef(p) {
  const r = addRef({ name: basename(p), path: p, status: 'loading' });
  api('/api/stat', { path: p, ws: S.ws.path }).then((st) => { r.dir = st.dir; r.path = st.path; r.status = st.exists ? 'ok' : 'missing'; updateRefPill(r); });
}

/* ------------------------------------------------------------ imagens nas mensagens */
// Imagem colada (Ctrl+V) vira um arquivo em anexos\ do espaço de trabalho e entra como etiqueta.
// Etiquetas de imagem (coladas ou arrastadas) vão como imagem para modelos com visão.
const IMG_RE = /\.(png|jpe?g|webp|gif|bmp)$/i;
/* Imagens já carregadas (data URL por caminho), com teto: guardava toda imagem mostrada na sessão inteira (capturas
   do navegador, provas, anexos) e a página passava de 1 GB num projeto com muitas capturas. Agora guarda as usadas
   mais recentemente até IMG_CACHE_MAX caracteres (~1 byte cada); as mais antigas saem e voltam do disco
   (/api/img) se alguém precisar de novo. Ler ou gravar uma conta como uso recente. */
const IMG_CACHE_MAX = 60e6;
class ImgCache extends Map {
  constructor() { super(); this.size_ = 0; this.max = IMG_CACHE_MAX; }
  get(k) {
    if (!super.has(k)) return undefined;
    const v = super.get(k);
    super.delete(k); super.set(k, v);
    return v;
  }
  set(k, v) {
    if (super.has(k)) this.size_ -= String(super.get(k) || '').length;
    super.delete(k); super.set(k, v);
    this.size_ += String(v || '').length;
    // a mais antiga sai primeiro; a que acabou de entrar fica, mesmo se sozinha passar do teto
    for (const [old, ov] of super.entries()) {
      if (this.size_ <= this.max || old === k) break;
      super.delete(old); this.size_ -= String(ov || '').length;
    }
    return this;
  }
  delete(k) { if (super.has(k)) this.size_ -= String(super.get(k) || '').length; return super.delete(k); }
  clear() { this.size_ = 0; super.clear(); }
  get bytes() { return this.size_; }
}
S.imgData = new ImgCache();
/* Imagem para o modelo: reduzida ao lado maior de imgMaxSide() e em JPEG (o arquivo e a prévia ficam como estão).
   O custo de uma imagem no contexto cresce com a resolução (e o pedido leva o texto inteiro dela a cada passo do
   turno): uma captura 4K de vários MB vira algumas centenas de KB a 1568 px, sem perder o que se lê nela. */
S.imgModel = new ImgCache();
S.imgModel.max = 25e6;
function imgMaxSide() { const n = Number(S.settings?.imgMax ?? 1568); return [0, 1024, 1568].includes(n) ? n : 1568; }
async function shrinkImage(src, max) {
  if (!src || !max) return src;
  const img = new Image();
  img.src = src;
  try { await img.decode(); } catch { return src; }
  const w = img.naturalWidth, h = img.naturalHeight;
  const scale = Math.min(1, max / Math.max(w, h));
  // já pequena e leve: vai como está (PNG de ícone, por exemplo)
  if (scale === 1 && src.length < 400e3) return src;
  const cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
  const cv = document.createElement('canvas');
  cv.width = cw; cv.height = ch;
  const g = cv.getContext('2d');
  // transparência vira branco (JPEG não tem canal alfa)
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, cw, ch);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, cw, ch);
  const out = cv.toDataURL('image/jpeg', 0.86);
  return out.length < src.length ? out : src;
}
/** A versão para o modelo de uma imagem do projeto (carrega do disco se precisar). */
async function modelImg(path, ws) {
  const key = path + '|' + imgMaxSide();
  if (S.imgModel.has(key)) return S.imgModel.get(key);
  const src = await loadImg(path, ws);
  if (!src) return null;
  const out = await shrinkImage(src, imgMaxSide());
  S.imgModel.set(key, out);
  return out;
}
function modelImgNow(path) { return S.imgModel.get(path + '|' + imgMaxSide()) || S.imgData.get(path); }
const imgLoading = new Set();
function isImgRef(r) { return !!r?.path && !r.dir && IMG_RE.test(r.path); }
async function loadImg(path, ws) {
  if (S.imgData.has(path) || imgLoading.has(path)) return S.imgData.get(path);
  imgLoading.add(path);
  try { const r = await api('/api/img', { path, ws: ws || S.ws.path }); S.imgData.set(path, r.data); return r.data; }
  catch { S.imgData.set(path, null); return null; }
  finally { imgLoading.delete(path); }
}
async function pasteImage(file) {
  const ext = ({ 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/bmp': 'bmp' })[file.type] || 'png';
  const d = new Date(); const pad = (n) => String(n).padStart(2, '0');
  const name = L('colada-{0}{1}{2}-{3}{4}{5}.{6}', d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate()), pad(d.getHours()), pad(d.getMinutes()), pad(d.getSeconds()), ext);
  const r = addRef({ name, status: 'loading' });
  const data = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(file); });
  try {
    const up = await api('/api/ws/upload?name=' + encodeURIComponent(name) + '&ws=' + encodeURIComponent(S.ws.path), file);
    r.path = up.path; r.name = basename(up.path); r.status = 'ok';
    if (data) S.imgData.set(up.path, data);
    refreshTree();
    const seer = seerFor(cur());
    if (seer) toast(L('O modelo da conversa não enxerga imagens: {0} vai descrevê-la para ele.', apiLabel(seer)));
    else if (!visionOn()) toast(L('Imagem salva em anexos. O modelo atual não enxerga imagens: ele recebe só o caminho.'));
  } catch (e) { r.status = 'missing'; toast(L('Não consegui salvar a imagem: ') + e.message, 'err'); }
  updateRefPill(r); updatePickers();
}
/* ---- imagens no modo API: uma API que enxerga descreve para a que não enxerga ---- */
/** API que aceita imagens para descrever pela conversa: as da equipe primeiro, depois qualquer pronta. */
/** Fila de quem enxerga: as APIs com "Aceita imagens" na ordem de Configurações › API externa › Modelos de
 *  visão, depois a ordem da equipe de exploradores e o resto, sem as que estão esfriando depois de um erro. */
function visionQueue(exceptId) {
  const ids = [...new Set([...apiForAll('vision'), ...apiForAll('explorer'), ...(S.info.apis || []).filter((a) => a.ready).map((a) => a.id)])];
  return ids.map(apiById).filter((a) => a?.ready && a.vision && a.id !== exceptId && !apiCooled(a.id));
}
function visionApi(exceptId) { return visionQueue(exceptId)[0] || null; }
/** O modelo da conversa (local ou API) não enxerga, e alguma API enxerga. */
function seerFor(conv) {
  if (visionOn(conv)) return null;
  return visionApi(mainApiForChat(conv)?.id);
}

/** Pergunta sobre uma imagem a um modelo com visão, trocando de API se uma falhar. Devolve { text, by }. */
async function askVision(url, ask, signal, exceptId) {
  const queue = visionQueue(exceptId);
  // várias imagens numa pergunta só: cada uma com o seu rótulo (nome do arquivo), na ordem
  const imgs = Array.isArray(url) ? url : [{ url }];
  const content = [{ type: 'text', text: ask }];
  for (const x of imgs) { if (x.label) content.push({ type: 'text', text: x.label }); content.push({ type: 'image_url', image_url: { url: x.url } }); }
  if (!queue.length) throw new Error(L('Nenhuma API com visão pronta: marque "Aceita imagens" numa API em Configurações › API externa.'));
  let last;
  for (const api of queue) {
    const out = { content: '', reasoning: '', tool_calls: [] };
    try {
      await streamApi([{ role: 'user', content }], [], out, signal, null, { _p: api.id, _bg: true, _timeout: imgs.length > 1 ? 240000 : 120000 });
      const text = splitThink(out.content).text.trim();
      if (text) return { text, by: `${apiLabel(api)} · ${api.model}` };
      last = new Error(L('{0} não devolveu texto.', apiLabel(api)));
    } catch (e) {
      if (signal?.aborted) throw e;
      last = e;
      apiCool?.(api.id);
    }
  }
  throw last || new Error(L('Nenhuma API conseguiu olhar a imagem.'));
}
let DESCRIBE_IMG;
localizeData(() => {
  DESCRIBE_IMG = L('Descreva esta imagem para um assistente que não consegue vê-la e vai trabalhar a partir da sua descrição. Transcreva exatamente todo texto visível (código, erros, números, nomes de arquivos, menus). Descreva o layout, os elementos importantes, cores quando importarem e o que parece estar acontecendo. Seja completo e objetivo, sem opinião e sem introdução.');
});
/** Antes do primeiro passo: as imagens da última mensagem viram texto (guardado na mensagem, vale para o resto da conversa). */
async function describeImgs(conv, signal) {
  const seer = seerFor(conv);
  if (!seer) return;
  const m = [...conv.messages].reverse().find((x) => x.role === 'user' && !x.hidden);
  const todo = (m?.refs || []).filter(isImgRef).filter((r) => !m.imgDesc?.[r.path]?.text);
  if (!todo.length) return;
  m.imgDesc ||= {};
  conv._waitingModel = true; conv._waitText = L('{0} está olhando a imagem para o modelo da conversa...', apiLabel(seer)); scheduleRender();
  const except = mainApiForChat(conv)?.id;
  try {
    await Promise.all(todo.map(async (r) => {
      const url = await modelImg(r.path, wsOf(conv));
      if (!url) return;
      const ask = DESCRIBE_IMG + (String(m.content || '').trim() ? '\n\n' + L('O pedido do usuário junto com a imagem (foque no que importa para ele): {0}', String(m.content).slice(0, 600)) : '');
      try {
        m.imgDesc[r.path] = await askVision(url, ask, signal, except);
      } catch (e) {
        if (signal?.aborted) throw e;
        m.imgDesc[r.path] = { by: apiLabel(seer), err: String(e.message || e).slice(0, 200) };
      }
    }));
  } finally {
    conv._waitingModel = false; conv._waitText = ''; saveConvs(); scheduleRender();
  }
}
/** Carrega as imagens da última mensagem do usuário antes de mandar ao modelo. */
async function preloadImgs(conv) {
  if (!visionOn(conv)) return;
  const m = [...conv.messages].reverse().find((x) => x.role === 'user' && !x.hidden);
  await Promise.all((m?.refs || []).filter(isImgRef).map((r) => modelImg(r.path, wsOf(conv))));
}

function handleDrop(dt) {
  const internal = dt.getData('application/x-studio-path');
  if (internal) { try { addRef(JSON.parse(internal)); } catch { /* ok */ } return; }
  // aberto pela central (outro aparelho): o arquivo não está no computador do studio, então vai enviado
  if (HUB) {
    const fs = [...(dt.items || [])].filter((i) => i.kind === 'file' && !i.webkitGetAsEntry?.()?.isDirectory).map((i) => i.getAsFile()).filter(Boolean);
    if (fs.length) { uploadFiles(fs); return; }
  }
  const uris = (dt.getData('text/uri-list') || '').split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
  const fromUri = uris.map(fileUriToPath).filter(Boolean);
  if (fromUri.length) { fromUri.forEach(statRef); return; }
  const items = [...(dt.items || [])].filter((i) => i.kind === 'file');
  if (items.length) {
    for (const it of items) {
      const entry = it.webkitGetAsEntry?.();
      const f = it.getAsFile();
      if (!f) continue;
      const isDir = !!entry?.isDirectory;
      const r = addRef({ name: f.name, size: isDir ? undefined : f.size, lastModified: f.lastModified, dir: isDir, status: 'loading', file: isDir ? null : f });
      locateRef(r);
    }
    return;
  }
  const text = dt.getData('text/plain');
  if (text && /^"?([A-Za-z]:\\|\\\\|\/)/.test(text.trim())) statRef(text.trim().replace(/^"|"$/g, ''));
}

function setupDrop() {
  const chat = $('#chat'); const comp = $('#composer');
  let depth = 0;
  const isFileDrag = (e) => [...(e.dataTransfer?.types || [])].some((t) => t === 'Files' || t === 'application/x-studio-path' || t === 'text/uri-list');
  chat.addEventListener('dragenter', (e) => { if (!isFileDrag(e)) return; e.preventDefault(); depth++; comp.classList.add('dragging'); });
  chat.addEventListener('dragover', (e) => { if (!isFileDrag(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'link'; });
  chat.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) comp.classList.remove('dragging'); });
  chat.addEventListener('drop', (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault(); depth = 0; comp.classList.remove('dragging');
    // posiciona o cursor onde o arquivo caiu, se foi dentro do texto
    const r = rangeAtPoint(e.clientX, e.clientY);
    if (r) savedRange = r;
    handleDrop(e.dataTransfer);
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());
}

/* ------------------------------------------------------------ prompts salvos (/atalho) */
// Textos prontos com campos {{nome}} ou {{nome=padrão}}: ao usar, um formulário pede os campos e o texto
// entra na mensagem. Ficam no armazenamento da interface (que tem cópia no servidor).
const PROMPT_VAR = /\{\{\s*([^{}=]+?)\s*(?:=([^{}]*))?\}\}/g;

function seedPrompts() {
  return [
    { id: 'corte-live', title: L('Corte de live'), text: L('Faça um corte de live de {{arquivo}} para {{destino=Shorts, Reels e TikTok}}: o melhor momento, contado do começo ao fim, entre {{duração=40 e 120}} segundos, vertical 9:16. Siga a skill editor-de-video (receita de corte de live). Me mostre o roteiro e já monte.') },
    { id: 'melhores-momentos', title: L('Melhores momentos de gameplay'), text: L('Short vertical 9:16 de {{duração=45 a 60}} segundos com os melhores momentos de {{tipo=ação}} do meu gameplay de {{jogo}} em {{arquivo}}. Siga a skill editor-de-video. Gancho forte nos 2 primeiros segundos, sem cutSilences e "PARTE 2?" no final.') },
    { id: 'miniatura', title: L('Miniatura'), text: L('Faça a miniatura do corte {{corte}}: o quadro mais expressivo, texto de até 4 palavras e formato {{formato=9:16}}.') },
  ];
}
let PROMPTS = (() => { const v = store.get('prompts', null); if (Array.isArray(v)) return v; const s = seedPrompts(); store.set('prompts', s); return s; })();
function savePrompts() { store.set('prompts', PROMPTS); }
const promptSlug = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

function promptItems(q) {
  const f = promptSlug(q);
  return [...PROMPTS.filter((p) => !f || p.id.includes(f) || promptSlug(p.title).includes(f))
    .map((p) => ({ kind: 'prompt', id: p.id, name: p.title, desc: p.text.replace(/\s+/g, ' ').slice(0, 90), prompt: p })), ...plugCommandItems(f), ...goalItems(f), ...orchItems(f), ...specItems(f)].slice(0, 12);
}

function promptVars(text) {
  const out = [];
  for (const m of String(text).matchAll(PROMPT_VAR)) if (!out.some((v) => v.name === m[1].trim())) out.push({ name: m[1].trim(), def: (m[2] || '').trim() });
  return out;
}

async function usePrompt(p) {
  if (p.plugin) return usePluginCommand(p.plugin);
  if (p.goalForm) return goalDialog();
  const vars = promptVars(p.text);
  let text = p.text;
  if (vars.length) {
    const filled = await new Promise((resolve) => {
      let accepted = false;
      formDialog({
        title: p.title, submit: L('Usar'), focusNext: true,
        fields: vars.map((variable, i) => ({ key: String(i), label: variable.name, attrs: { placeholder: variable.def || variable.name } })),
        values: Object.fromEntries(vars.map((variable, i) => [String(i), variable.def])),
        save(values, close) {
          accepted = true;
          close();
          resolve(Object.fromEntries(vars.map((variable, i) => [variable.name, values[i].trim() || variable.def])));
          return true;
        },
        onClose: () => { if (!accepted) resolve(null); },
      });
    });
    if (!filled) return;
    text = text.replace(PROMPT_VAR, (_, name) => filled[name.trim()] ?? '');
  }
  if (!editor().textContent.trim()) setEditorText(text);
  else { focusEditor(true); document.execCommand('insertText', false, text); }
}

function editPrompt(p, onDone) {
  const isNew = !p?.id;
  formDialog({
    title: isNew ? L('Novo prompt') : L('Editar prompt'), wide: true,
    hint: L('Campos entre chaves duplas viram um formulário ao usar: {{jogo}}, {{arquivo}}, {{duração=45 a 60}}.'),
    values: { title: p?.title || '', slug: p?.id || '', text: p?.text || '' },
    fields: [
      { key: 'title', label: L('Nome'), attrs: { placeholder: L('Ex.: Corte de live') }, update(values, touched) {
        if (isNew && !touched.has('slug')) values.slug = promptSlug(values.title);
      } },
      { key: 'slug', label: L('Atalho (digite / e o atalho no começo da mensagem)'), class: 'mono', attrs: { placeholder: 'corte-live' } },
      { key: 'text', label: L('Texto'), type: 'textarea', attrs: { rows: 12, placeholder: L('O texto do prompt. Campos a preencher: {{arquivo}} ou {{duração=45 a 60}} (com valor padrão).') } },
    ],
    save(values) {
      const id = promptSlug(values.slug || values.title);
      const text = values.text.trim();
      if (!id || !text) throw new Error(L('Dê um nome e escreva o texto.'));
      if (PROMPTS.some((x) => x.id === id && x.id !== p?.id)) throw new Error(L('Já existe um prompt com o atalho /{0}.', id));
      const item = { id, title: values.title.trim() || id, text };
      const i = isNew ? -1 : PROMPTS.findIndex((x) => x.id === p.id);
      if (i >= 0) PROMPTS[i] = item;
      else PROMPTS.unshift(item);
      savePrompts();
      toast(L('Prompt salvo: /{0}', id));
      onDone?.();
      return true;
    },
  });
}

function managePrompts() {
  const state = window.StudioChat.settingsItem({ items: [] });
  const draw = () => {
    state.items = PROMPTS.map((p) => ({
      id: p.id, title: p.title, code: '/' + p.id, description: p.text.replace(/\s+/g, ' ').slice(0, 140),
      actions: [
        { label: L('Usar'), run: (close) => { close(); usePrompt(p); } },
        { label: L('Editar'), icon: svg('edit'), run: () => editPrompt(p, draw) },
        { label: L('Apagar'), icon: svg('trash'), async run() {
          if (!await confirmBox(L('Apagar o prompt "{0}"?', p.title), L('Apagar'), true)) return;
          PROMPTS = PROMPTS.filter((entry) => entry !== p);
          savePrompts();
          draw();
        } },
      ],
    }));
  };
  draw();
  modal({
    title: L('Prompts salvos'), wide: true,
    editor: {
      type: 'list', state, listClass: 'prompt-list', rowClass: 'prompt-row',
      description: L('Digite / no começo da mensagem para usar um prompt. Campos {{assim}} viram um formulário.'),
      empty: L('Nenhum prompt salvo.'), closeLabel: L('Fechar'), createLabel: L('Novo prompt'), createIcon: svg('plus'),
      create: () => editPrompt(null, draw),
    },
  });
}

/* ------------------------------------------------------------ ditado por voz */
// Grava o microfone em PCM (Web Audio) e o studio transcreve com o whisper.cpp no próprio PC. As palavras aparecem
// enquanto você fala: cada pausa fecha uma frase, que é transcrita e entra no texto onde está o cursor; a frase em
// andamento aparece como prévia na caixa do chat. Clique de novo para parar (Esc cancela o que ainda não entrou).
const VOICE = {
  on: false, busy: false, ctx: null, stream: null, node: null, rate: 48000, t0: 0, timer: 0,
  // detecção de fala: energia do sinal com piso de ruído que se adapta (a mesma ideia da conversa por voz)
  floor: 0.006, voiced: 0, silent: 0, speaking: false, pre: [], phrase: [], phraseAt: 0, gen: 0,
  queue: [], working: false, interimAt: 0, interimBusy: false, partial: '', got: 0,
};
const DICT_SPEECH = 2;        // ~170 ms acima do limiar para começar uma frase
const DICT_SILENCE = 7;       // ~600 ms de pausa fecham a frase
const DICT_PHRASE_MS = 15000; // frase longa sem pausa é fechada assim mesmo (a prévia fica rápida)
const DICT_INTERIM_MS = 1200; // prévia da frase em andamento a cada ~1,2 s, uma de cada vez

function initDictation() {
  drawMic();
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && VOICE.on) stopDictation(true); });
}

function drawMic() {
  const secs = VOICE.on ? Math.round((Date.now() - VOICE.t0) / 1000) : 0;
  chatComposer.mic = {
    recording: VOICE.on,
    busy: VOICE.busy,
    title: VOICE.busy ? L('Transcrevendo...') : VOICE.on ? L('Gravando ({0}s): clique para parar e transcrever, Esc para cancelar', secs) : L('Ditar por voz (transcrito no seu PC com o Whisper)'),
  };
}

/** O que a caixa do chat mostra durante o ditado: a prévia da frase em andamento ou o estado. */
function drawDictation() {
  const pending = VOICE.queue.length + (VOICE.working ? 1 : 0);
  chatComposer.dictation = VOICE.on || pending ? {
    partial: VOICE.partial,
    hint: pending ? L('Transcrevendo...') : VOICE.speaking ? L('Ouvindo...') : L('Pode falar: as palavras aparecem aqui'),
    hearing: VOICE.speaking,
  } : null;
}

async function startDictation() {
  if (VOICE.busy) return;
  let st;
  try { st = await (await fetch('/api/dictate/status', { headers: { 'x-studio': '1' } })).json(); } catch { st = null; }
  if (st && (!st.installed || !st.models?.length)) { if (!(await setupDictation(st))) return; }
  try {
    VOICE.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  } catch (e) { toast(L('Não consegui usar o microfone: {0}', e.message), 'err'); return; }
  VOICE.ctx = new (window.AudioContext || window.webkitAudioContext)();
  VOICE.rate = VOICE.ctx.sampleRate;
  const src = VOICE.ctx.createMediaStreamSource(VOICE.stream);
  VOICE.node = VOICE.ctx.createScriptProcessor(4096, 1, 1);
  Object.assign(VOICE, { floor: 0.006, voiced: 0, silent: 0, speaking: false, pre: [], phrase: [], partial: '', got: 0 });
  VOICE.node.onaudioprocess = (e) => { if (VOICE.on) dictationFrame(new Float32Array(e.inputBuffer.getChannelData(0))); };
  src.connect(VOICE.node); VOICE.node.connect(VOICE.ctx.destination);
  VOICE.on = true; VOICE.t0 = Date.now();
  VOICE.timer = setInterval(() => { drawMic(); if (Date.now() - VOICE.t0 > 5 * 60 * 1000) stopDictation(); }, 1000);
  drawMic(); drawDictation();
}

/** Um bloco de áudio (~85 ms): começa uma frase quando há voz, fecha na pausa, pede a prévia de tempos em tempos. */
function dictationFrame(data) {
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
  const rms = Math.sqrt(sum / data.length);
  const limit = Math.max(VOICE.floor * 3, 0.012);
  if (!VOICE.speaking) {
    VOICE.pre.push(data); if (VOICE.pre.length > 3) VOICE.pre.shift();
    if (rms > limit) {
      if (++VOICE.voiced >= DICT_SPEECH) {
        Object.assign(VOICE, { speaking: true, silent: 0, phrase: [...VOICE.pre], phraseAt: Date.now(), interimAt: Date.now(), partial: '' });
        VOICE.gen++;
        drawDictation();
      }
    } else {
      VOICE.voiced = 0;
      VOICE.floor = VOICE.floor * 0.95 + Math.min(rms, 0.05) * 0.05;
    }
    return;
  }
  VOICE.phrase.push(data);
  VOICE.silent = rms > limit * 0.7 ? 0 : VOICE.silent + 1;
  if (VOICE.silent >= DICT_SILENCE || Date.now() - VOICE.phraseAt > DICT_PHRASE_MS) closePhrase();
  else if (Date.now() - VOICE.interimAt > DICT_INTERIM_MS) dictationInterim();
}

/** Fecha a frase: vai para a fila de transcrição (em ordem) e a prévia some até a próxima. */
function closePhrase() {
  const wav = encodeWav16k(VOICE.phrase, VOICE.rate);
  Object.assign(VOICE, { speaking: false, voiced: 0, phrase: [], partial: '' });
  VOICE.gen++;
  if (wav) { VOICE.queue.push(wav); pumpDictation(); }
  drawDictation();
}

async function dictationTranscribe(wav) {
  const lang = S.settings.whisperLang ?? LANG.split('-')[0];
  const res = await fetch(`/api/dictate?lang=${encodeURIComponent(lang)}&model=${encodeURIComponent(S.settings.dictModel || '')}`, { method: 'POST', headers: { 'x-studio': '1', 'content-type': 'audio/wav' }, body: wav });
  const r = await res.json().catch(() => ({}));
  if (!res.ok || r.error) throw new Error(r.error || res.statusText);
  if (r.needSetup) throw new Error(L('O Whisper não está instalado.'));
  const text = String(r.text || '').trim();
  // ruído que virou "Obrigado." ou pontuação solta não entra
  return text.replace(/[^\p{L}\p{N}]/gu, '').length < 2 ? '' : text;
}

/** Prévia da frase que você ainda está falando: só quando nada está transcrevendo, para não pesar o PC. */
async function dictationInterim() {
  VOICE.interimAt = Date.now();
  if (VOICE.working || VOICE.interimBusy || VOICE.phrase.length < 10) return;
  const wav = encodeWav16k(VOICE.phrase, VOICE.rate);
  if (!wav) return;
  const gen = VOICE.gen;
  VOICE.interimBusy = true;
  try {
    const text = await dictationTranscribe(wav);
    if (gen === VOICE.gen && VOICE.speaking && text) { VOICE.partial = text; drawDictation(); }
  } catch { /* a prévia é só um adiantamento: a frase fechada é transcrita de novo */ }
  finally { VOICE.interimBusy = false; }
}

/** Transcreve as frases fechadas uma de cada vez, na ordem, e põe cada uma no texto assim que fica pronta. */
async function pumpDictation() {
  if (VOICE.working) return;
  VOICE.working = true; drawDictation();
  try {
    while (VOICE.queue.length) {
      const wav = VOICE.queue[0];
      try {
        const text = await dictationTranscribe(wav);
        if (VOICE.queue[0] !== wav) continue; // cancelado (Esc) enquanto transcrevia
        if (text) { insertDictation(text); VOICE.got++; }
      } catch (e) { toast(L('O ditado falhou: {0}', e.message), 'err'); VOICE.queue.length = 0; break; }
      VOICE.queue.shift(); drawDictation();
    }
  } finally {
    VOICE.working = false;
    if (!VOICE.on && VOICE.busy) {
      VOICE.busy = false; drawMic();
      if (!VOICE.got) toast(L('Não entendi nada. Tente falar mais perto do microfone.'));
    }
    drawDictation();
  }
}

function insertDictation(text) {
  focusEditor(true);
  const before = editor().textContent;
  document.execCommand('insertText', false, (before && !/\s$/.test(before) ? ' ' : '') + text);
}

async function stopDictation(cancel) {
  if (!VOICE.on) return;
  VOICE.on = false; clearInterval(VOICE.timer);
  try { VOICE.node.disconnect(); } catch { /* já desligado */ }
  VOICE.stream?.getTracks().forEach((t) => t.stop());
  VOICE.ctx?.close().catch(() => {});
  if (cancel) {
    // o que já entrou no texto fica (Ctrl+Z desfaz); o que ainda não foi transcrito é descartado
    Object.assign(VOICE, { speaking: false, phrase: [], partial: '' });
    VOICE.queue.length = 0; VOICE.gen++;
    drawMic(); drawDictation(); return;
  }
  if (VOICE.speaking) closePhrase();
  if (!VOICE.queue.length && !VOICE.working) {
    drawMic(); drawDictation();
    if (!VOICE.got) toast(L('Nada gravado.'));
    return;
  }
  VOICE.busy = true; drawMic(); drawDictation();
}

/** Float32 → WAV 16 kHz mono (o mesmo codificador do modo conversa, em frontend/src/voice/wav.js). */
function encodeWav16k(chunks, rate) { return window.StudioChat.encodeWav16k(chunks, rate); }

/* ------------------------------------------------------------ conversa por voz
   O painel (frontend/src/voice) escuta sem parar, corta cada frase sua, transcreve e envia; a resposta é falada
   frase por frase e você pode interromper falando. Aqui ficam os serviços: ouvir (Whisper local ou NVIDIA),
   falar (voz do sistema ou NVIDIA) e acompanhar a resposta que está chegando. */
let voiceMode = null;
let voiceTimer = 0;
const VOICE_DEFAULTS = { listen: 'local', speak: 'system', api: '', voice: '' };

function voiceCfg() { return { ...VOICE_DEFAULTS, ...(S.settings.voice || {}) }; }

async function voiceTranscribe(wav) {
  const cfg = voiceMode.cfg;
  const lang = LOCALE || 'pt-BR';
  const local = cfg.listen === 'local';
  const url = local
    ? `/api/dictate?lang=${encodeURIComponent(S.settings.whisperLang ?? lang.split('-')[0])}&model=${encodeURIComponent(S.settings.dictModel || '')}`
    : `/api/voice/stt?api=${encodeURIComponent(cfg.api)}&model=${encodeURIComponent(cfg.listen)}&lang=${encodeURIComponent(lang)}`;
  const res = await fetch(url, { method: 'POST', headers: { 'x-studio': '1', 'content-type': 'audio/wav' }, body: wav });
  const r = await res.json().catch(() => ({}));
  if (!res.ok || r.error) throw new Error(r.error || res.statusText);
  if (r.needSetup) throw new Error(L('O Whisper não está instalado: use o ditado (microfone) uma vez para baixar.'));
  return r.text || '';
}

async function voiceSynth(text) {
  const cfg = voiceMode.cfg;
  if (cfg.speak !== 'nvidia' || !cfg.api) return null;
  const r = await api('/api/voice/tts', { api: cfg.api, text, lang: LOCALE || 'pt-BR', voice: cfg.voice });
  return r.audio || null;
}

/** Frase ouvida: interrompe a resposta em andamento (se houver) e envia. */
function voiceUtterance(text) {
  const c = cur();
  if (c && running(c)) S.runs.get(c.id)?.abort();
  setTimeout(() => { editor().textContent = text; send(); voiceFollow(); }, c && running(c) ? 150 : 0);
}

/** Acompanha a resposta: o texto das mensagens do assistente depois da última pergunta, até terminar. */
function voiceFollow() {
  clearInterval(voiceTimer);
  let lastText = null;
  voiceTimer = setInterval(() => {
    const c = cur();
    if (!voiceMode?.state.on || !c) { clearInterval(voiceTimer); return; }
    const at = c.messages.findLastIndex((m) => m.role === 'user');
    const text = c.messages.slice(at + 1).filter((m) => m.role === 'assistant').map((m) => splitThink(m.content || '').text).filter((t) => t.trim()).join('\n\n');
    const done = !running(c);
    if (text !== lastText || done) {
      lastText = text;
      voiceMode.state.reply = { key: c.id + ':' + at, text, done };
    }
    if (done) clearInterval(voiceTimer);
  }, 300);
}

function toggleVoiceMode() {
  initVoiceMode();
  const on = !voiceMode.state.on;
  if (on && VOICE.on) stopDictation(true);
  voiceMode.state.on = on;
}

function initVoiceMode() {
  if (voiceMode) return;
  voiceMode = window.StudioChat.mountVoiceMode($('#voice-mode-host'), {
    icons: menuIcons(),
    labels: liveLabels(() => ({
      title: L('Conversa por voz'), listening: L('Ouvindo'), hearing: L('Ouvindo você...'), transcribing: L('Entendendo...'),
      waiting: L('Pensando...'), speaking: L('Falando'), off: L('Desligado'),
      hint: L('Fale normalmente. Para interromper a resposta, é só começar a falar.'),
      heard: (t) => L('Você: {0}', t), error: (m) => L('Erro: {0}', m),
      quiet: L('Silenciar'), end: L('Encerrar'), settings: L('Configurar a voz'),
      listen: L('Ouvir com'), listenLocal: L('Whisper no seu PC (grátis, não sai do computador)'),
      listenWhisper: L('NVIDIA · Whisper Large v3'), listenParakeet: L('NVIDIA · Parakeet multilíngue'),
      speak: L('Falar com'), speakSystem: L('Voz do sistema (grátis)'), speakNvidia: L('NVIDIA · Magpie (pt-BR, mais natural)'),
      api: L('Chave da NVIDIA'), pickApi: L('Escolha a API da NVIDIA'), noApi: L('Adicione a NVIDIA em Configurações › API externa.'),
      voice: L('Voz'), voiceDefault: L('Padrão do idioma'), loadingVoices: L('Carregando as vozes...'),
      privacyLocal: L('O áudio é transcrito no seu PC.'), privacyCloud: L('O áudio de cada frase vai para a NVIDIA para ser transcrito.'),
      test: L('Testar voz'), testPhrase: L('Olá! Esta é a voz que vou usar na nossa conversa.'), done: L('Pronto'),
    })),
    services: { transcribe: voiceTranscribe, synth: voiceSynth, utterance: voiceUtterance, lang: () => LOCALE || 'pt-BR' },
    // ligou ou desligou (Encerrar, microfone recusado): o botão da caixa acompanha
    onToggle: (on) => { chatComposer.voiceOn = on; if (!on) clearInterval(voiceTimer); },
    settings: {
      cfg: voiceCfg(),
      apis: () => (S.info.apis || []).filter(isNimApi).map((a) => ({ id: a.id, name: a.name || a.id })),
      save: () => { S.settings.voice = { ...voiceMode.cfg }; store.set('settings', S.settings); },
      voices: async (apiId) => {
        const r = await api('/api/voice/voices', { api: apiId });
        const all = r.voices || [];
        const lang = (LOCALE || 'pt-BR').toUpperCase();
        return [...all.filter((v) => v.toUpperCase().includes(lang)), ...all.filter((v) => !v.toUpperCase().includes(lang))];
      },
    },
  });
}

/** Primeira vez: baixa o Whisper e um modelo (no Windows); em outro sistema, explica como instalar. */
async function setupDictation(st) {
  if (!st.canSetup && !st.installed) { toast(L('O Whisper ainda não está instalado: gere uma legenda uma vez na página Vídeos e o ditado passa a funcionar.'), 'err'); return false; }
  const model = 'base';
  if (!(await confirmBox(L('O ditado usa o Whisper no seu PC. Na primeira vez ele baixa o programa e o modelo de fala "{0}" (cerca de 150 MB). Baixar agora?', model), L('Baixar')))) return false;
  VOICE.busy = true; drawMic();
  toast(L('Baixando o Whisper... (alguns minutos)'));
  try {
    const r = await fetch('/api/dictate/setup', { method: 'POST', headers: { 'x-studio': '1', 'content-type': 'application/json' }, body: JSON.stringify({ model }) });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error || r.statusText);
    toast(L('Whisper pronto. Clique no microfone para ditar.'));
    return false;
  } catch (e) { toast(L('Não consegui baixar o Whisper: {0}', e.message), 'err'); return false; }
  finally { VOICE.busy = false; drawMic(); }
}

/** analyze_image com paths: várias imagens (até 12) numa pergunta só, ex.: as capturas de browser_screenshot.
 *  Um pedido só ao modelo com visão, em vez de um por imagem. */
async function runAnalyzeImages(args, tctx, tmsg) {
  const paths = [...new Set(args.paths.map((p) => String(p || '').trim()).filter(Boolean))];
  const bad = paths.filter((p) => !IMG_RE.test(p));
  if (bad.length) return { content: L('Não são imagens (png, jpg, gif, webp ou bmp): {0}', bad.join(', ')), isError: true };
  const use = paths.slice(0, 12);
  const conv = tctx?.conv || cur();
  const imgs = [];
  for (const [i, p] of use.entries()) {
    const url = await modelImg(p, wsOf(conv));
    if (!url) return { content: L('Não consegui abrir a imagem {0}.', p), isError: true };
    imgs.push({ url, label: L('Imagem {0} de {1}: {2}', i + 1, use.length, p) });
  }
  const more = paths.length > use.length ? ' ' + L('(só as 12 primeiras de {0}; peça o resto numa segunda vez)', paths.length) : '';
  const q = String(args.question || '').trim();
  if (tmsg) tmsg._images = imgs.map((x) => x.url);
  if (visionOn(conv) && !visionQueue(mainApiForChat(conv)?.id).length) {
    return { content: L('{0} imagens anexadas abaixo, em ordem: {1}', imgs.length, use.join(', ')) + more + (q ? ' ' + L('Pergunta: {0}', q) : ''), isError: false, images: imgs.map((x) => x.url) };
  }
  if (tmsg) { tmsg.phase = L('Um modelo com visão está olhando {0} imagens...', imgs.length); scheduleRender(); }
  try {
    const ask = (q ? L('Olhe as imagens e responda com precisão, transcrevendo exatamente qualquer texto relevante: {0}', q) : L('Descreva estas imagens, na ordem, para um assistente que não consegue vê-las e vai trabalhar a partir da sua descrição. Para cada uma, diga o número dela, transcreva exatamente o texto visível que importar (erros, números, nomes) e o que mostra. Se forem telas seguidas da mesma página ou momentos de uma sequência, diga também o que muda de uma para a outra. Sem opinião e sem introdução.')) + '\n\n' + L('São {0} imagens; cada uma vem depois do rótulo com o número e o arquivo.', imgs.length);
    const r = await askVision(imgs, ask, tctx?.signal, mainApiForChat(conv)?.id);
    // quadros de gravação do navegador já olhados: apagados para poupar espaço (o servidor só aceita esses)
    const recs = use.filter((p) => /[\\/]capturas[\\/]gravacao-[^\\/]+[\\/]quadro-\d+\.jpg$/i.test(p));
    let gone = 0;
    if (recs.length) { try { gone = (await api('/api/browser/rec-clean', { paths: recs, ws: wsOf(conv) || '' })).deleted || 0; } catch { /* fica para a limpeza de 1 hora */ } }
    return { content: L('Resposta de {0} sobre {1} imagens:', r.by, imgs.length) + more + (gone ? ' ' + L('({0} quadros da gravação apagados depois de olhados.)', gone) : '') + '\n\n' + r.text, isError: false };
  } catch (e) {
    return { content: String(e.message || e), isError: true };
  } finally { if (tmsg) tmsg.phase = ''; }
}

/** analyze_image: uma pergunta sobre uma imagem do projeto. Se o modelo da conversa enxerga, a imagem vai para
 *  ele junto do resultado; senão, a fila de APIs com visão olha e responde em texto. */
async function runAnalyzeImage(args, tctx, tmsg) {
  if (Array.isArray(args.paths) && args.paths.length) return runAnalyzeImages(args, tctx, tmsg);
  const path = String(args.path || '').trim();
  if (!IMG_RE.test(path)) return { content: L('Passe o caminho de uma imagem (png, jpg, gif, webp ou bmp).'), isError: true };
  const conv = tctx?.conv || cur();
  const url = await modelImg(path, wsOf(conv));
  if (!url) return { content: L('Não consegui abrir a imagem {0}.', path), isError: true };
  if (tmsg) tmsg._images = [url];
  const q = String(args.question || '').trim();
  if (visionOn(conv) && !visionQueue(mainApiForChat(conv)?.id).length) {
    return { content: L('Imagem {0} anexada abaixo.', path) + (q ? ' ' + L('Pergunta: {0}', q) : ''), isError: false, images: [url] };
  }
  if (tmsg) { tmsg.phase = L('Um modelo com visão está olhando a imagem...'); scheduleRender(); }
  try {
    const ask = q ? L('Olhe a imagem e responda com precisão, transcrevendo exatamente qualquer texto relevante: {0}', q) : DESCRIBE_IMG;
    const r = await askVision(url, ask, tctx?.signal, mainApiForChat(conv)?.id);
    return { content: L('Resposta de {0} sobre {1}:', r.by, path) + '\n\n' + r.text, isError: false };
  } catch (e) {
    return { content: String(e.message || e), isError: true };
  } finally { if (tmsg) tmsg.phase = ''; }
}

/* ---- sugestão ao digitar (Configurações › API externa › Sugestões ao digitar) ----
   Parou de digitar com o cursor no fim do texto: a API escolhida completa a frase e o resto aparece em cinza
   depois do cursor (aqui só o estado chatComposer.completion; quem desenha é o composer, useCompletionGhost). Tab aceita (no celular, um toque na sugestão), Esc ou continuar digitando descarta. A API
   devolve a mensagem inteira já completada e a sugestão é o que vem depois do que você digitou: assim espaço e
   meio de palavra saem certos. Um pedido por vez, no máximo um a cada 1,5 s. */
const COMPLETE = { timer: 0, ac: null, at: 0, text: '', typed: '' };
const COMPLETE_WAIT = 700, COMPLETE_GAP = 1500, COMPLETE_MIN = 6;
function completeApi() { const id = apiForAll('complete')[0]; return id && !apiCooled(id) ? id : ''; }
function completeGhost() { return editor()?.querySelector('[data-ghost]'); }
/** Tira a sugestão da tela (e o pedido em andamento). */
function completeClear() {
  clearTimeout(COMPLETE.timer);
  COMPLETE.ac?.abort(); COMPLETE.ac = null;
  COMPLETE.text = '';
  if (chatComposer) chatComposer.completion = '';
}
/** O texto do editor, se ele é só texto e o cursor está no fim; senão null (sem sugestão). */
function completeTyped() {
  const ed = editor();
  if (!ed || document.activeElement !== ed || ed.querySelector('.pill')) return null;
  const sel = getSelection();
  if (!sel.rangeCount || !sel.isCollapsed || !ed.contains(sel.anchorNode)) return null;
  const caret = sel.getRangeAt(0);
  const tail = document.createRange();
  tail.selectNodeContents(ed);
  tail.setStart(caret.endContainer, caret.endOffset);
  const ghostLen = completeGhost()?.textContent.length || 0;
  const after = tail.toString();
  if (after.slice(0, after.length - ghostLen).trim()) return null; // tem texto depois do cursor
  const head = document.createRange();
  head.selectNodeContents(ed);
  head.setEnd(caret.endContainer, caret.endOffset);
  return head.toString().replace(/\u00a0/g, ' ');
}
/** O usuário digitou: se foi o começo da sugestão, ela só encolhe; senão some e outra é agendada. */
function completeSchedule() {
  const typedNow = completeTyped();
  if (COMPLETE.text && typedNow != null && typedNow.startsWith(COMPLETE.typed) && typedNow.length > COMPLETE.typed.length) {
    const extra = typedNow.slice(COMPLETE.typed.length);
    if (COMPLETE.text.startsWith(extra) && COMPLETE.text.length > extra.length) {
      COMPLETE.text = COMPLETE.text.slice(extra.length);
      COMPLETE.typed = typedNow;
      if (chatComposer) { chatComposer.completion = COMPLETE.text; return; }
    }
  }
  completeClear();
  if (!completeApi() || mention) return;
  const typed = completeTyped();
  // sem sugestão: pouco texto, frase terminada, linha nova, código
  if (typed == null || typed.trim().length < COMPLETE_MIN || /[.!?…]\s*$|\n\s*$|```/.test(typed)) return;
  COMPLETE.timer = setTimeout(() => completeFetch(typed), Math.max(COMPLETE_WAIT, COMPLETE_GAP - (Date.now() - COMPLETE.at)));
}
/** As últimas falas da conversa, curtas, para a sugestão combinar com o assunto. */
function completeContext() {
  const c = cur();
  return (c?.messages || []).filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.hidden && typeof m.content === 'string' && m.content.trim())
    .slice(-6).map((m) => ({ role: m.role, content: splitThink(m.content).text.slice(-700) }));
}
async function completeFetch(typed) {
  const id = completeApi();
  if (!id) return;
  COMPLETE.at = Date.now();
  const ac = new AbortController();
  COMPLETE.ac = ac;
  const m = { content: '', reasoning: '', tool_calls: [] };
  const sys = L('Você completa a mensagem que o usuário está digitando para um assistente, como o autocompletar de um celular. Responda só com a mensagem inteira já completada: o que ele já escreveu, sem mudar nada, e mais no máximo 12 palavras que terminem a frase do jeito mais provável, no mesmo idioma e tom. Sem aspas, sem explicações. Se não houver continuação natural, repita só o que ele já escreveu.');
  const history = completeContext();
  const msgs = [{ role: 'system', content: sys }, ...history.map((h) => ({ role: 'user', content: (h.role === 'user' ? L('[mensagem anterior do usuário]') : L('[resposta anterior do assistente]')) + '\n' + h.content })), { role: 'user', content: L('Mensagem sendo digitada:') + '\n' + typed }];
  try {
    await streamApi(msgs, [], m, ac.signal, null, { _p: id, _timeout: 8000, _think: 'off', _fixed: true, max_tokens: 120, temperature: 0.2 });
  } catch { return; } finally { if (COMPLETE.ac === ac) COMPLETE.ac = null; }
  if (ac.signal.aborted) return;
  completeShow(typed, splitThink(m.content).text);
}
/** Mostra a sugestão se o texto ainda é o mesmo e a resposta começa por ele. */
function completeShow(typed, full) {
  const now = completeTyped();
  if (now !== typed) return;
  full = String(full || '').replace(/^["“'«]+|["”'»]+$/g, '').replace(/\s+$/, '');
  const norm = (s) => s.replace(/\s+/g, ' ');
  if (!norm(full).toLowerCase().startsWith(norm(typed).toLowerCase())) return;
  let rest = norm(full).slice(norm(typed).length);
  if (/\s$/.test(typed)) rest = rest.replace(/^\s+/, '');
  rest = rest.split('\n')[0].replace(/\s+$/, '');
  if (!rest.trim()) return;
  // o composer (Vue) desenha o texto em cinza a partir do estado; um toque nele aceita
  COMPLETE.text = rest; COMPLETE.typed = typed;
  if (chatComposer) { chatComposer.completionTitle = L('Tab aceita a sugestão; Esc descarta'); chatComposer.completion = rest; }
}
/** Aceita: vira texto de verdade (entra no desfazer do editor). */
function completeAccept() {
  const rest = COMPLETE.text;
  if (!rest || !completeGhost()) { completeClear(); return false; }
  COMPLETE.text = '';
  if (chatComposer) chatComposer.completion = '';
  const ed = editor();
  ed.focus();
  const sel = getSelection();
  const end = document.createRange();
  end.selectNodeContents(ed); end.collapse(false);
  sel.removeAllRanges(); sel.addRange(end);
  document.execCommand('insertText', false, rest);
  saveRange();
  return true;
}
