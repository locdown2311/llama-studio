/* llama studio - projetos, personalidades, lista de conversas e mensagens .*/

"use strict";

/* ============================================================ projetos e personalidades */

const DEFAULT_PERSONAS = [
  {
    id: "programador",
    name: L("Programador"),
    color: "#5b5bd6",
    icon: "code",
    prompt: L(
      "Você é um engenheiro de software sênior. Leia o código antes de mudar, prefira mudanças pequenas e corretas, explique o porquê em poucas linhas e mostre o código final completo quando for curto. Rode testes ou comandos para confirmar quando puder."
    ),
  },

  {
    id: "engenheiro-reverso",
    name: L("Engenheiro reverso"),
    color: "#c2410c",
    icon: "cpu",
    prompt: L(
      "Você é um engenheiro reverso experiente (binários nativos, .NET, Electron/JavaScript, APKs). Use as ferramentas de análise disponíveis antes de concluir. Registre achados com nomes de classes, métodos, assinaturas, offsets e endereços exatos. Separe o que foi confirmado do que é hipótese."
    ),
  },

  {
    id: "revisor",
    name: L("Revisor de texto"),
    color: "#2f9e58",
    icon: "edit",
    prompt: L(
      "Você revisa textos em português do Brasil: corrige gramática, clareza e tom sem mudar o sentido. Mostre o texto revisado e, depois, uma lista curta das mudanças mais importantes."
    ),
  },
];

const VIDEO_PERSONA = {
  id: "diretor-de-video",
  name: L("Diretor de vídeo"),
  color: "#b4366b",
  icon: "film",
  prompt: L(
    "Você é um editor de vídeo de canal de cortes e Shorts. Para editar, siga a skill editor-de-video: entenda o pedido, faça o inventário (video_captions, video_peaks, video_look), escolha a receita da situação, ache os momentos, mostre o roteiro e monte com video_edit. Seu critério: gancho forte no primeiro segundo, um momento por corte contado do começo ao fim, nada de tempo morto, legenda legível e o formato do destino (9:16 para Shorts, Reels e TikTok). Nunca suponha o que aparece na tela pela fala: confirme com video_look. Tempos sempre em segundos do arquivo. Ao terminar, diga a duração, os trechos usados e o que conferir na prévia; se pedirem, sugira título, descrição e hashtags."
  ),
};
DEFAULT_PERSONAS.push(VIDEO_PERSONA);

if (!Array.isArray(S.personas))
  S.personas = DEFAULT_PERSONAS.map((p) => ({ ...p }));

// personalidades novas que vêm com o studio entram uma vez para quem já tinha a lista
// (apagar depois não traz de volta)
{
  const seeded = store.get("personaSeeds", null) || DEFAULT_PERSONAS.filter((p) => p.id !== VIDEO_PERSONA.id).map((p) => p.id);
  let changed = false;
  for (const p of DEFAULT_PERSONAS)
    if (!seeded.includes(p.id)) {
      if (!S.personas.some((x) => x.id === p.id)) S.personas.push({ ...p });
      seeded.push(p.id);
      changed = true;
    }
  if (changed) {
    store.set("personaSeeds", seeded);
    store.set("personas", S.personas);
  }
}

// quem já tinha as personalidades do studio ganha o ícone delas (o selo no símbolo do studio)
for (const p of S.personas) if (!p.icon) p.icon = DEFAULT_PERSONAS.find((d) => d.id === p.id)?.icon;

// reativas: o selo da personalidade nas respostas acompanha a troca e a edição sem redesenhar a conversa
S.personas = observePersonas(S.personas);
function observePersonas(list) { return observeState(list.map((p) => observeState(p))); }

// ícones que uma personalidade pode usar no selo (chaves de ICONS)
const PERSONA_ICONS = ["sparkles", "code", "cpu", "terminal", "search", "edit", "book", "brain", "palette", "film", "music", "globe", "shield", "scale", "chat", "target"];

/** O selo da personalidade sobre o símbolo do studio: o ícone escolhido ou, sem ícone, a inicial. */
function personaBadge(p) {
  if (!p) return null;
  return { name: p.name, color: p.color || "", icon: p.icon && ICONS[p.icon] ? svg(p.icon) : "", initial: (p.name?.[0] || "?").toUpperCase() };
}

const PERSONA_COLORS = [
  "#5b5bd6",
  "#c2410c",
  "#2f9e58",
  "#b4366b",
  "#0e7490",
  "#7c4dcc",
  "#a16207",
  "#475569",
];

function saveProjects() {
  store.set("projects", S.projects);
}

function savePersonas() {
  store.set("personas", S.personas);
}

function projectOf(c) {
  return c?.projectId
    ? S.projects.find((p) => p.id === c.projectId) || null
    : null;
}

function personaOf(c) {
  const id = c
    ? c.personaId
    : S.draftPersona !== undefined
    ? S.draftPersona
    : S.settings.defaultPersona;

  return id ? allPersonas().find((p) => p.id === id) || null : null;
}

let draftWorkspaceId;

function usesConversationWorkspace(c) {
  return !!S.info.conversationWorkspaces && !c?.forkWs?.dir && !projectOf(c)?.dir &&
    !c?.workspace && (!c || c.privateWorkspace);
}

// Identidade portátil. A pasta absoluta é resolvida em cada dispositivo.
function workspaceSyncId(c) {
  if (!c?.id || c.forkWs?.dir) return '';
  if (projectOf(c)?.dir) return 'project-' + c.projectId;
  return c.privateWorkspace || c.workspace ? 'conv-' + c.id : '';
}

function wsOf(c) {
  if (S.info.cloud) {
    const path = S.info.cloudFolders?.[workspaceSyncId(c)];
    if (path) return path;
  }
  if (usesConversationWorkspace(c)) {
    const id = c?.id || (draftWorkspaceId ||= uid());
    return `${S.info.conversationWorkspaces}${S.info.sep || "\\"}conv-${id}`;
  }
  return c?.forkWs?.dir || projectOf(c)?.dir || c?.workspace || S.info.workspace || "";
}

// Caminhos do outro dispositivo. O histórico sincronizado traz caminhos do PC (C:\...\projeto\app.js) para o Cloud
// e do Cloud (/.../studio-sync/<id>/app.js) para o PC; antes de uma ferramenta rodar, a raiz da outra máquina vira a
// pasta sincronizada daqui e as barras viram as deste sistema. Caminhos fora da pasta sincronizada não mudam.
const WS_RE_ESC = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const WS_SEG = String.raw`[\\/]+`;
// a raiz não pode continuar num nome maior: depois dela vem barra, aspas, o fim ou um operador do shell
// (C:\proj não casa com C:\proj2, nem "C:\Meu Projeto" com "C:\Meu Projeto 2"); o resto vai até espaço ou aspas
const WS_TAIL = String.raw`(?=[\\/"'` + "`" + String.raw`]|\s*(?:$|[&|;<>)]))((?:[\\/][^\s"'` + "`" + String.raw`<>|*?]*)?)`;
// qualquer caminho absoluto, do Windows ou do Linux, que termine no segmento dado
const wsAnyRoot = (seg) => String.raw`(?:[A-Za-z]:|\\\\[^\\/\s"'` + "`" + String.raw`]+)?(?:[\\/][^\\/\s"'` + "`" + String.raw`]+)*?` + WS_SEG + WS_RE_ESC(seg);

function wsPathRules(c) {
  const id = workspaceSyncId(c);
  const here = id && wsOf(c);
  if (!here) return [];
  const sep = S.info.sep || (S.info.cloud ? "/" : "\\");
  const to = here.replace(/[\\/]+$/, "");
  const rules = [];
  if (S.info.cloud) {
    if (!S.info.cloudFolders?.[id]) return [];
    // a pasta que a conversa ou o projeto têm no PC vem junto com eles na sincronização
    const pc = (projectOf(c)?.dir || c.workspace || "").replace(/[\\/]+$/, "");
    if (pc && pc !== to) {
      const win = /^[a-z]:|^\\\\/i.test(pc);
      rules.push({ src: pc.split(/[\\/]+/).map(WS_RE_ESC).join(WS_SEG), flags: win ? "gi" : "g" });
    }
    // pasta própria da conversa: no PC ela é <pasta das conversas>\conv-<id>
    if (id.startsWith("conv-")) rules.push({ src: wsAnyRoot(id), flags: "gi" });
  } else {
    // no PC, o que o modelo viu no Cloud: /.../studio-sync/<id>
    rules.push({ src: wsAnyRoot("studio-sync") + WS_SEG + WS_RE_ESC(id), flags: "g" });
  }
  return rules.map((r) => ({
    re: new RegExp(`(${r.src})${WS_TAIL}`, r.flags),
    // o argumento inteiro é um caminho (path de read_file etc.): aí espaços no nome do arquivo também valem
    whole: new RegExp(`^(${r.src})((?:[\\\\/][^\\n"'\`<>|*?]*)?)$`, r.flags.replace("g", "")),
    to, sep,
  }));
}

/** Troca, nos argumentos de uma ferramenta, a raiz da outra máquina pela pasta sincronizada daqui. */
function mapWsPaths(value, c) {
  const rules = c ? wsPathRules(c) : [];
  let changed = false;
  if (!rules.length) return { value, changed };
  const swap = (r) => (all, root, rest) => {
    const out = r.to + rest.replace(/[\\/]+/g, r.sep);
    if (out !== all) changed = true;
    return out;
  };
  const fix = (t) => {
    const r = rules.find((x) => x.whole.test(t));
    return r ? t.replace(r.whole, swap(r)) : rules.reduce((acc, x) => acc.replace(x.re, swap(x)), t);
  };
  const walk = (v) => typeof v === "string" ? fix(v)
    : Array.isArray(v) ? v.map(walk)
    : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
    : v;
  if (typeof value === "string") {
    try { const out = walk(JSON.parse(value)); return { value: changed ? JSON.stringify(out) : value, changed }; }
    catch { const out = fix(value); return { value: out, changed }; }
  }
  return { value: walk(value), changed };
}

/** Painel de arquivos acompanha a pasta da conversa aberta. */

function syncWsRoot(force) {
  const w = wsOf(cur());

  if (!w || (w === S.ws.path && !force)) {
    syncMade();
    return;
  }

  S.ws.path = w;
  workspacePanel.tree = [];
  workspacePanel.treeError = '';

  S.ws.cache.clear();
  S.ws.fresh.clear();

  S.ws.expanded = new Set(store.get("wsExp:" + w, []));

  closeFilePreview();

  renderWsPath();
  renderTree();
  updatePickers();
  syncMade();
}

/* ============================================================ conversas */

function newConv(projectId) {
  const prevKit = kitModelId();

  const proj = projectId ? S.projects.find((p) => p.id === projectId) : null;

  const personaId =
    S.draftPersona !== undefined
      ? S.draftPersona
      : proj?.personaId || S.settings.defaultPersona || null;

  S.draftPersona = undefined;

  const modelId = S.draftModel;
  S.draftModel = undefined;

  const id = !proj && !cur() && draftWorkspaceId ? draftWorkspaceId : uid();
  draftWorkspaceId = undefined;
  const c = observeConversation({
    id,
    title: L("Nova tarefa"),
    messages: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    autoApprove: false,
    projectId: proj ? proj.id : null,
    privateWorkspace: !proj && !!S.info.conversationWorkspaces,
    personaId,
    modelId: modelId || null,
    think: S.draftThink || undefined,
    thinkLen: S.draftThinkLen || undefined,
    plan: S.draftPlan || undefined,
    autoLevel: S.draftAuto || undefined,
  });

  if (proj) {
    proj.open = true;
    saveProjects();
  }

  dropIfEmpty();
  S.convs.unshift(c);

  S.curId = c.id;

  saveConvs();

  renderConvList();
  renderChat();

  const nk = kitModelId();

  if (nk && nk !== prevKit) applyKit(nk, true);

  return c;
}

/** Conversa que nunca recebeu mensagem: some quando você sai dela (não acumula "Nova conversa" na lista). */
function dropIfEmpty(keepId) {
  const c = S.convs.find((x) => x.id === S.curId);
  if (!c || c.id === keepId || c.messages.length || S.runs.has(c.id) || c.bg || c.goal) return;
  S.convs = observeState(S.convs.filter((x) => x !== c));
}

function selectConv(id) {
  if (S.sideDrawer) toggleSide(false);
  dropIfEmpty(id);
  const sel = S.convs.find((x) => x.id === id);
  if (sel?.unseen) { sel.unseen = false; saveConvs(); }
  if (sel?.botId && typeof botMarkSeen === 'function') botMarkSeen(sel);

  setTimeout(() => {
    const c = cur();
    if (c && S.settings.projMap === true)
      ensureMap(c).then(() => maybeSummarizeMap(c));
  }, 50);

  const prev = kitModelId();

  S.curId = id;
  saveConvs();
  closeMention?.();

  const next = kitModelId();

  if (next && next !== prev) applyKit(next, true);

  if (S.view !== "chat") setView("chat");

  renderConvList();
  renderChat();
}

/* ------------------------------------------------------------ utilidades da conversa
   Apagar, arquivar e limpar levam junto as conversas dos agentes (a "família": a conversa e os agentes dela, e os
   agentes desses), param quem ainda trabalha e oferecem Desfazer por alguns segundos. */
function convFamily(c) {
  const out = [c];
  for (let i = 0; i < out.length; i++) for (const k of S.convs) if (k.agentOf?.parent === out[i].id && !out.includes(k)) out.push(k);
  return out;
}
function convBusy(k) {
  return running(k) || !!k.bg || (!!k.agentOf && typeof agentState === "function" && AGENT_LIVE.has(agentState(k)));
}
/** Para tudo o que roda na família: a resposta aqui, a tarefa no executor e os agentes. */
async function stopFamily(list) {
  for (const k of list) {
    S.runs.get(k.id)?.abort();
    if (k.bg) { await api("/api/jobs/answer", { stop: k.id }).catch(() => {}); if (k.bg?.state === "queued") k.bg = null; }
    if (k.agentOf && typeof agentState === "function" && AGENT_LIVE.has(agentState(k))) k.agentOf = { ...k.agentOf, state: "stopped" };
  }
}
/** Depois de tirar a conversa aberta da lista: a próxima visível (sem arquivadas e sem agentes soltos). */
function nextVisibleConv(skip) {
  return S.convs.find((x) => !skip.has(x.id) && !x.archived && !x.agentOf)?.id || null;
}
function convFamilyText(kids, live) {
  return [kids ? (kids === 1 ? L("A conversa de 1 agente vai junto.") : L("As conversas de {0} agentes vão junto.", kids)) : "",
    live ? (live === 1 ? L("1 ainda está trabalhando e será parado.") : L("{0} ainda estão trabalhando e serão parados.", live)) : ""].filter(Boolean).join(" ");
}

async function deleteConv(c, { ask = true } = {}) {
  const family = convFamily(c);
  const kids = family.length - 1, live = family.filter(convBusy).length;
  if (ask) {
    const text = [L('Apagar a conversa "{0}"?', c.title), convFamilyText(kids, live)].filter(Boolean).join(" ");
    const answer = await confirmChoice(text, L("Apagar"), true, c.agentOf || c.archived ? null : { label: L("Arquivar") });
    if (!answer) return;
    if (answer === "alt") return archiveConv(c, true);
  }
  await stopFamily(family);
  const ids = new Set(family.map((k) => k.id));
  const wasCur = S.curId;
  const parent = c.agentOf ? S.convs.find((x) => x.id === c.agentOf.parent) : null;
  const parentEntry = parent?.agents?.find((a) => a.id === c.id);
  S.convs = observeState(S.convs.filter((x) => !ids.has(x.id)));
  if (parent) parent.agents = (parent.agents || []).filter((a) => a.id !== c.id);
  if (ids.has(S.curId)) S.curId = nextVisibleConv(ids);
  saveConvs(); renderConvList(); renderChat();
  // a limpeza do disco (cache, pontos de restauração, caderno, cópias isoladas) espera o Desfazer passar
  let undone = false;
  const prune = setTimeout(() => {
    if (undone) return;
    for (const k of family) forkCleanup(k);
    api("/api/kvcache/prune", { keep: 6, drop: [...ids] }).catch(() => {});
    api("/api/checkpoints/prune", { forget: [...ids] }).catch(() => {});
    for (const k of family) if (!k.projectId) {
      NB.delete("conv-" + k.id);
      api("/api/notebook/save", { key: "conv-" + k.id, cards: [], next: 1 }).catch(() => {});
    }
  }, 9000);
  toastUndo(kids ? L("Conversa apagada, com {0} de agentes", kids) : L("Conversa apagada"), () => {
    undone = true; clearTimeout(prune);
    S.convs = observeState([...S.convs, ...family.filter((k) => !S.convs.some((x) => x.id === k.id))]);
    if (parent && parentEntry && !parent.agents?.some((a) => a.id === c.id)) parent.agents = [...(parent.agents || []), parentEntry];
    if (wasCur && ids.has(wasCur)) S.curId = wasCur;
    saveConvs(); renderConvList(); renderChat();
  });
}

/** Arquivar: sai da lista (vai para Arquivadas, no fim), com os agentes, que param. Mandar mensagem traz de volta. */
async function archiveConv(c, on = true) {
  const family = convFamily(c);
  if (on) {
    await stopFamily(family);
    const at = Date.now();
    for (const k of family) k.archived = at;
    if (family.some((k) => k.id === S.curId)) S.curId = nextVisibleConv(new Set(family.map((k) => k.id)));
    saveConvs(); renderConvList(); renderChat();
    toastUndo(L('"{0}" arquivada', clipText(c.title, 40)), () => archiveConv(c, false));
    return;
  }
  for (const k of family) delete k.archived;
  saveConvs(); renderConvList(); renderChat();
}

/** Limpar: as mensagens saem (e os agentes dela); título, pasta, modelo, personalidade, projeto e caderno ficam. */
async function clearConv(c) {
  const family = convFamily(c);
  const kids = family.length - 1, live = family.filter(convBusy).length;
  if (!c.messages.length && !kids) { toast(L("A conversa já está vazia.")); return; }
  const text = [L('Limpar a conversa "{0}"? As mensagens saem; título, pasta, modelo, personalidade e projeto ficam.', c.title), convFamilyText(kids, live)].filter(Boolean).join(" ");
  if (!(await confirmBox(text, L("Limpar"), true))) return;
  await stopFamily(family);
  const keys = ["messages", "todos", "goal", "orch", "coord", "team", "agents", "plan", "queue", "summary", "pruned", "handoff"];
  const snap = Object.fromEntries(keys.filter((k) => k in c).map((k) => [k, c[k]]));
  const kidIds = new Set(family.slice(1).map((k) => k.id));
  const kidsRemoved = family.slice(1);
  c.messages = [];
  for (const k of keys) if (k !== "messages") delete c[k];
  c.updatedAt = Date.now();
  S.convs = observeState(S.convs.filter((x) => !kidIds.has(x.id)));
  saveConvs(); renderConvList(); renderChat();
  toastUndo(L("Conversa limpa"), () => {
    Object.assign(c, snap);
    S.convs = observeState([...S.convs, ...kidsRemoved.filter((k) => !S.convs.some((x) => x.id === k.id))]);
    saveConvs(); renderConvList(); renderChat();
  });
}

/** Fixar no topo da lista (Tarefas e projetos). */
function pinConv(c) {
  if (c.pinned) delete c.pinned; else c.pinned = Date.now();
  saveConvs(); renderConvList();
}

/** Conversas de agentes cuja conversa principal já não existe (apagadas antes desta versão). */
function orphanAgentConvs() {
  return S.convs.filter((c) => c.agentOf && !c.archived && !S.convs.some((x) => x.id === c.agentOf.parent));
}

/** A conversa de um agente fica logo abaixo da conversa que o criou (aninhada), não solta na lista. */
function agentChild(c) { return !!(c.agentOf && S.convs.some((x) => x.id === c.agentOf.parent)); }
/* Os agentes podem ser muitos (uma orquestração cria dezenas): a conversa-mãe ganha um botão para recolher e
   abrir a lista. Começa aberta com até 3 agentes e recolhida com mais; a escolha fica na conversa (agentsOpen).
   Recolhida, só aparece o agente que estiver aberto agora, e o botão mostra quantos são, quantos rodam e erros.
   Reatividade do Vue: as linhas dos agentes vão todas para a lista e cada uma diz se está escondida (getter que
   lê conversa.agentsOpen e S.curId, ambos reativos); a barra filtra num computed. Recolher e abrir só muda o
   campo da conversa, sem redesenhar a lista. */
const AGENTS_FOLD_AT = 3;
function withAgents(items, section, nested = false) {
  const out = [];
  const shown = new Set(items.map((c) => c.id));
  for (const c of items) {
    if (agentChild(c) && shown.has(c.agentOf.parent)) continue;
    const kids = (c.agents || []).map((a) => S.convs.find((x) => x.id === a.id)).filter((k) => k && shown.has(k.id));
    out.push(conversationItem(c, section, nested, kids.length ? agentsFold(c, kids) : null));
    for (const k of kids) {
      const row = conversationItem(k, section + ":ag", true);
      Object.defineProperty(row, "hidden", { get: () => !agentsOpenOf(c, kids.length) && k.id !== S.curId, enumerable: true });
      out.push(row);
    }
  }
  return out;
}
function agentsOpenOf(c, count) { return c.agentsOpen ?? count <= AGENTS_FOLD_AT; }
function agentsFold(c, kids) {
  const states = () => kids.map((k) => (typeof agentState === "function" ? agentState(k) : k.agentOf?.state));
  const fold = {
    count: kids.length,
    get open() { return agentsOpenOf(c, kids.length); },
    get live() { return states().some((s) => s === "running" || s === "queued"); },
    get failed() { return states().some((s) => s === "error"); },
    get label() {
      const st = states();
      const live = st.filter((s) => s === "running" || s === "queued").length, failed = st.filter((s) => s === "error").length;
      const detail = [L("{0} agentes", kids.length), live ? L("{0} rodando", live) : "", failed ? L("{0} com erro", failed) : ""].filter(Boolean).join(" · ");
      return (fold.open ? L("Recolher os agentes") : L("Mostrar os agentes")) + " · " + detail;
    },
    run: () => { c.agentsOpen = !fold.open; saveConvs(); },
  };
  return fold;
}

function conversationItem(c, section, nested = false, fold = null) {
  const tags = tagsOf(c);
  return {
    kind: "conversation", key: section + ":" + c.id, name: c.title,
    title: c.title + (tags.length ? " · " + tags.map((t) => t.name).join(", ") : ""),
    get active() { return c.id === S.curId && S.view === "chat"; }, nested, fold, colors: tags.slice(0, 3).map((t) => t.color),
    icon: c.agentOf ? svg("robot") : cleanUI() ? svg(c.coord ? "users" : c.agents?.length ? "robots" : "chat") : "",
    classes: c.agentOf ? "agent-conv" : "",
    get preview() { return nested ? "" : convPreview(c); },
    get status() { return convState(c); }, renameLabel: L("Renomear conversa"),
    open: () => selectConv(c.id),
    context: (e) => tagMenu(c, e.clientX, e.clientY),
    rename: (title) => { c.title = title || c.title; c.titled = true; saveConvs(); renderConvList(); renderChatTitle(); },
    buttons: [
      { id: "tags", label: L("Etiquetas"), icon: svg("tag"), run: (e) => {
        const bounds = e.currentTarget.getBoundingClientRect();
        tagMenu(c, bounds.left, bounds.bottom + 4);
      } },
      c.archived
        ? { id: "unarchive", label: L("Desarquivar"), icon: svg("archive"), run: () => archiveConv(c, false) }
        : { id: "archive", label: L("Arquivar"), icon: svg("archive"), run: () => archiveConv(c, true) },
      { id: "delete", label: L("Apagar"), icon: svg("trash"), run: () => deleteConv(c) },
    ],
  };
}

/* ------------------------------------------------------------ etiquetas de cor */

const TAG_COLORS = [
  "#e5484d",
  "#f76b15",
  "#e2a336",
  "#30a46c",
  "#12a594",
  "#0090ff",
  "#6e56cf",
  "#d6409f",
  "#8b8d98",
];

function saveTags() {
  store.set("tags", S.tags);
}

function tagsOf(c) {
  return (c?.tags || [])
    .map((id) => S.tags.find((t) => t.id === id))
    .filter(Boolean);
}

function toggleTag(c, id) {
  const set = new Set(c.tags || []);

  if (set.has(id)) set.delete(id);
  else set.add(id);

  c.tags = [...set];
  saveConvs();
  renderConvList();
}

/** Menu flutuante (FloatingMenu, na camada de sobreposições): itens {label, icon, color, check, keep, onclick} ou 'sep'.
 *  align: 'right' alinha a borda direita do menu em x. */
function floatMenu(x, y, items, { align } = {}) {
  const o = overlays();
  const id = uid();
  o.menu = { id, x, y, align, restore: document.activeElement,
    items: items.filter(Boolean).map((it) => (it === 'sep' ? 'sep' : { label: it.label, icon: it.icon, color: it.color, check: it.check, keep: it.keep, run: it.onclick })) };
  return { close: () => { if (o.menu?.id === id) o.menu = null; } };
}

function tagMenu(c, x, y) {
  const has = new Set(c.tags || []);

  floatMenu(
    x,
    y,
    [
      ...S.tags.map((t) => ({
        label: t.name,
        color: t.color,
        check: has.has(t.id),
        onclick: () => toggleTag(c, t.id),
      })),

      S.tags.length ? "sep" : null,

      {
        label: L("Nova etiqueta..."),
        icon: "plus",
        onclick: async () => {
          const t = await editTag(null);
          if (t) toggleTag(c, t.id);
        },
      },

      S.tags.length
        ? { label: L("Gerenciar etiquetas"), icon: "gear", onclick: manageTags }
        : null,
    ].filter(Boolean)
  );
}

async function editTag(t) {
  return new Promise((resolve) => {
    let accepted = false;
    formDialog({
      title: t ? L('Editar etiqueta') : L('Nova etiqueta'), submit: t ? L('Salvar') : L('Criar'),
      values: { name: t?.name || '', color: t?.color || TAG_COLORS[S.tags.length % TAG_COLORS.length] },
      fields: [
        { key: 'name', label: L('Nome'), attrs: { placeholder: L('Ex.: Trabalho, Instagram, Engenharia reversa') } },
        { key: 'color', label: L('Cor'), type: 'colors', options: TAG_COLORS },
      ],
      onClose: () => { if (!accepted) resolve(null); },
      save(draft, close) {
        const name = draft.name.trim();
        if (!name) throw new Error(L('Dê um nome à etiqueta.'));
        const values = { name, color: draft.color };
        const out = t ? Object.assign(t, values) : { id: uid(), ...values };
        if (!t) S.tags.push(out);
        saveTags();
        renderConvList();
        accepted = true;
        close();
        resolve(out);
        return true;
      },
    });
  });
}

function manageTags() {
  const state = window.StudioChat.settingsItem({ items: [] });
  const draw = () => {
    state.items = S.tags.map((tag) => {
      const n = S.convs.filter((conv) => conv.tags?.includes(tag.id)).length;
      return {
        id: tag.id, title: tag.name, color: tag.color,
        description: n + ' ' + (n === 1 ? L('conversa') : L('conversas')),
        actions: [
          { label: L('Editar'), icon: svg('edit'), run: async () => { await editTag(tag); draw(); } },
          { label: L('Apagar'), icon: svg('trash'), async run() {
            if (!await confirmBox(L('Apagar a etiqueta "{0}"? As conversas continuam, só perdem a etiqueta.', tag.name), L('Apagar'), true)) return;
            S.tags = S.tags.filter((entry) => entry.id !== tag.id);
            for (const conv of S.convs) if (conv.tags?.includes(tag.id)) conv.tags = conv.tags.filter((id) => id !== tag.id);
            if (S.tagFilter === tag.id) { S.tagFilter = null; store.set('tagFilter', null); }
            saveTags();
            saveConvs();
            renderConvList();
            draw();
          } },
        ],
      };
    });
  };
  draw();
  modal({
    title: L('Etiquetas'), editor: {
      type: 'list', state, listClass: 'tag-list', rowClass: 'tag-row',
      description: L('Etiquetas de cor organizam as conversas. Clique com o botão direito numa conversa para marcar.'),
      empty: L('Nenhuma etiqueta ainda.'), closeLabel: L('Fechar'), createLabel: L('Nova etiqueta'), createIcon: svg('plus'),
      async create() { await editTag(null); draw(); },
    },
  });
}

/** Linha cinza com o começo da última resposta (sem markdown). */
function convPreview(c) {
  const m = [...(c.messages || [])].reverse().find((x) => x.role === "assistant" && String(x.content || "").trim());
  if (!m) return null;
  const t = splitThink(String(m.content)).text.replace(/```[\s\S]*?```/g, " ").replace(/[#*_`>|]+/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();
  return t.slice(0, 120);
}

/* ------------------------------------------------------------ Prioridade: o que espera você
   No topo da lista: permissão pendente, meta ou coordenação para conferir, erro recente, robô com resultado novo e
   tarefa que terminou enquanto você estava em outra. Sem nada: "Nada requer atenção". */
function priorityItems() {
  const out = [];
  const day = Date.now() - 24 * 3600e3;
  for (const c of S.convs) {
    if (c.botId) continue;
    if (S.waiting.has(c.id)) { out.push({ k: 0, ico: "alert", t: c.title, sub: L("Esperando sua permissão"), go: () => { selectConv(c.id); setView("chat"); } }); continue; }
    if (c.goal?.status === "review" || c.goal?.status === "stuck") { out.push({ k: 1, ico: "target" in ICONS ? "target" : "check", t: c.title, sub: c.goal.status === "review" ? L("Pronta para conferir") : L("Parou sem avanço"), go: () => { selectConv(c.id); setView("chat"); } }); continue; }
    const last = [...c.messages].reverse().find((m) => m.role !== "notice");
    if (last?.role === "error" && !last.limit && (c.updatedAt || 0) > day) { out.push({ k: 2, ico: "alert", t: c.title, sub: L("Terminou com erro"), go: () => { selectConv(c.id); setView("chat"); } }); continue; }
    if (c.unseen && c.id !== S.curId) out.push({ k: 4, ico: "check", t: c.title, sub: L("Terminou enquanto você estava fora"), go: () => { selectConv(c.id); setView("chat"); } });
  }
  for (const b of S.bots || []) {
    const n = typeof botUnread === "function" ? botUnread(b) : 0;
    if (n) out.push({ k: 3, ico: "bot" in ICONS ? "bot" : "sparkles", t: b.name, sub: n === 1 ? L("1 resultado novo") : L("{0} resultados novos", n), go: () => { S.botSel = b.id; setView("bots"); } });
  }
  return out.sort((a, b) => a.k - b.k).slice(0, 8);
}

/* ------------------------------------------------------------ Primeiros passos (pé da barra)
   Coisas que mostram o studio a quem chega; cada uma se marca sozinha quando acontece. Some ao terminar ou
   com "Dispensar". */
let GS_TG = null;
function gettingSteps() {
  const usedModel = S.convs.some((c) => !c.botId && c.messages.some((m) => m.role === "assistant"));
  const firstWinDone = store.get("firstWinDone", false);
  const steps = [
    { id: 'model', label: L("Escolher um modelo"), description: L("Um modelo no PC ou uma API (Groq, NVIDIA…)"),
      done: !!S.models?.models?.length, run: () => openSettings("api") },
    { id: 'request', label: L("Fazer o primeiro pedido"), description: L("Peça qualquer coisa na tela inicial"),
      done: usedModel, run: () => { newConv(); setView("chat"); focusEditor(true); } },
    { id: 'first-win', label: L("Ver o studio explicar sua pasta"), description: L("Sua primeira vitória: um pedido pronto, só de leitura"),
      done: firstWinDone, run: startFirstWin },
    { id: 'folder', label: L("Escolher a pasta de trabalho"), description: L("Onde o studio lê e salva arquivos"),
      done: !!S.projects.length || (S.info?.recentWorkspaces || []).length > 1 || !!store.get("wsChosen", false),
      run: startWorkspaceChoice },
    { id: 'bot', label: L("Criar um robô"), description: L("Um ajudante que trabalha sozinho no horário dele"),
      done: !!S.bots?.length, run: () => { setView("bots"); botNewDialog(); } },
    { id: 'phone', label: L("Falar com o studio pelo celular"), description: L("Telegram ou a nuvem"),
      done: !!GS_TG || !!S.info?.cloud, run: () => { setView("bots"); telegramDialog(); } },
  ];
  // Quem já usou o modelo teve a primeira vitória por conta própria.
  return usedModel && !firstWinDone ? steps.filter(({ id }) => id !== 'first-win') : steps;
}

function drawGettingStarted() {
  if (!navigation) return;
  if (store.get("gsHide", false)) { navigation.gettingStarted = null; return; }
  if (GS_TG === null) {
    GS_TG = false;
    api("/api/telegram").then((r) => { GS_TG = !!r.paired; drawGettingStarted(); }).catch(() => {});
  }
  navigation.gettingStarted = gettingSteps();
}

function startWorkspaceChoice() {
  newConv();
  setView("chat");
  setTimeout(() => {
    const trigger = $("#home-ws-btn");
    if (trigger) trigger.click();
    else chooseWorkspace();
  }, 100);
}

/* Primeira vitória (Primeiros passos): uma conversa nova com um pedido
   pronto e só de leitura — o studio explica a pasta de trabalho. Sem
   modelo, leva para escolher um; sem pasta, leva para escolher uma. */
async function startFirstWin() {
  if (!S.models?.models?.length) { openSettings("api"); toast(L("Escolha um modelo primeiro — depois eu te mostro a primeira vitória.")); return; }
  const dir = wsOf(cur());
  if (!dir) { startWorkspaceChoice(); return; }
  const c = newConv(projectOf(cur())?.id);
  c.firstWin = true;
  setView("chat");
  const nome = dir.split(/[\\/]/).filter(Boolean).pop() || dir;
  const texto = L("Explique o que tem na pasta de trabalho \"{0}\": o que é cada coisa que você encontrar aí e o que dá para fazer com ela. Só leia os arquivos, não mude nada.", nome);
  setTimeout(() => { setEditorText(texto); send().catch((e) => toast(String(e?.message || e), "err")); }, 100);
}

/** A palavra de estado da conversa na lista: rodando, esperando você, pronta (terminou e você não viu), erro. */
function convState(c) {
  const w = (kind, text, title) => ({ kind, text, title: title || text });
  if (S.waiting.has(c.id)) return w("wait", L("esperando você"), L("Esperando sua permissão"));
  if (running(c) || c.bg) return w("run", c.goal?.status === "active" ? L("meta {0}", c.goal.round + 1) : L("rodando"));
  // agentes da conversa ainda trabalhando (ela mesma parada)
  const liveAgents = (c.agents || []).filter((a) => { const k = S.convs.find((x) => x.id === a.id); return k && (running(k) || k.bg || ["queued", "running"].includes(k.agentOf?.state)); }).length;
  if (liveAgents) return w("run", liveAgents === 1 ? L("1 agente") : L("{0} agentes", liveAgents), L("Agentes desta conversa trabalhando"));
  if (c.goal?.status === "review" || c.goal?.status === "stuck") return w("wait", L("conferir"), c.goal.why || "");
  const last = [...c.messages].reverse().find((m) => m.role !== "notice");
  if (last?.role === "error" && !last.limit) return w("err", L("erro"), String(last.content || "").slice(0, 200));
  if (c.unseen && c.id !== S.curId) return w("done", L("pronta"), L("Terminou enquanto você estava em outra conversa"));
  return null;
}

function renderConvList() {
  if (!navigation) return;
  const q = navigation.query.trim().toLowerCase();
  if (S.tagFilter && !S.tags.some((t) => t.id === S.tagFilter)) S.tagFilter = null;
  const tf = S.tagFilter;
  const match = (c) => (!tf || c.tags?.includes(tf)) && (!q || c.title.toLowerCase().includes(q) ||
    c.messages.some((m) => m.role === "user" && (m.content || "").toLowerCase().includes(q)));
  const rows = [];
  const addText = (key, label, classes = "side-empty", run) => rows.push({ key, label, classes, run });
  const addSection = (id, label, extra, count, openByDefault = true) => {
    const key = "sec:" + id;
    const open = store.get(key, openByDefault);
    rows.push({ kind: "section", key, label, open, extra, count, run: () => { store.set(key, !open); renderConvList(); } });
    return open;
  };

  if (S.tags.length && (!cleanUI() || tf)) {
    rows.push({
      kind: "tags", key: "tags", label: L("Gerenciar etiquetas"), icon: svg("gear"), run: manageTags,
      tags: S.tags.map((tag) => ({
        id: tag.id, name: tag.name, color: tag.color, active: tf === tag.id,
        title: tf === tag.id ? L("Mostrar todas") : L('Só "{0}"', tag.name),
        count: S.convs.filter((c) => c.tags?.includes(tag.id)).length,
        run: () => { S.tagFilter = tf === tag.id ? null : tag.id; store.set("tagFilter", S.tagFilter); renderConvList(); },
      })),
    });
  }
  if (!q && !tf) {
    const priorities = priorityItems();
    const open = priorities.length && addSection("priority", L("Prioridade"), null, priorities.length);
    if (open) priorities.forEach((item, i) => rows.push({
      kind: "priority", key: "priority:" + i, name: item.t, sub: item.sub, icon: svg(item.ico), run: item.go,
    }));
  }
  drawGettingStarted();

  const pOpen = addSection("projects", L("Projetos"), { label: L("Novo projeto"), icon: svg("plus"), run: () => editProject(null) });
  if (pOpen || q || tf) {
    if (!S.projects.length && !q) addText("no-projects", L("Projetos agrupam conversas que trabalham na mesma pasta."));
    const current = projectOf(cur());
    const recent = cleanUI() && !q && !tf;
    const latest = (p) => Math.max(0, ...S.convs.filter((c) => c.projectId === p.id).map((c) => c.updatedAt || 0));
    const projects = [...S.projects].sort(recent
      ? (a, b) => latest(b) - latest(a)
      : (a, b) => a.name.localeCompare(b.name, LOCALE));
    const limit = 6;
    const limitProjects = recent && !S.allProj && projects.length > limit;
    for (const [index, project] of projects.entries()) {
      const all = S.convs.filter((c) => c.projectId === project.id && !c.archived);
      if (limitProjects && index >= limit && project.id !== current?.id && !all.some(running)) continue;
      const convs = all.filter(match).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt);
      if ((q || tf) && !convs.length && !(q && !tf && project.name.toLowerCase().includes(q))) continue;
      const key = "project:" + project.id;
      const open = project.open || q || tf;
      const newTask = () => { newConv(project.id); setView("chat"); };
      rows.push({
        kind: "folder", key, classes: { active: current?.id === project.id }, title: project.dir, label: project.name,
        icon: svg(open ? "folderOpen" : "folder"),
        get busy() { return convs.some((c) => running(c) || c.bg) ? L("Alguma conversa está respondendo") : ""; },
        count: all.length, run: () => { project.open = !project.open; saveProjects(); renderConvList(); },
        buttons: [
          { id: "new", label: L("Nova conversa neste projeto"), icon: svg("plus"), run: newTask },
          { id: "edit", label: L("Configurar projeto"), icon: svg("gear"), run: () => editProject(project) },
        ],
      });
      if (!open) continue;
      rows.push(...withAgents(convs, key, true));
      if (!convs.length && !q) addText(key + ":start", L("+ Começar uma conversa aqui"), "side-empty nested link", newTask);
    }
    if (recent && projects.length > limit) addText("more-projects",
      S.allProj ? L("Mostrar só os recentes") : L("Ver todos os projetos ({0})", projects.length), "side-empty link proj-more",
      () => { S.allProj = !S.allProj; renderConvList(); });
  }

  const byTag = !!(store.get("groupByTag", false) && S.tags.length && !tf);
  const tasksOpen = addSection("recent", L("Tarefas"), S.tags.length ? {
    active: byTag, title: byTag ? L("Agrupar por data") : L("Agrupar por etiqueta (como pastas)"),
    label: L("Agrupar por etiqueta"), icon: svg("tag"),
    run: () => { store.set("groupByTag", !store.get("groupByTag", false)); renderConvList(); },
  } : null);
  if (tasksOpen || q) {
    const today = new Date().setHours(0, 0, 0, 0);
    const day = 864e5;
    const groups = [
      ["today", L("Hoje"), (t) => t >= today],
      ["yesterday", L("Ontem"), (t) => t >= today - day && t < today],
      ["week", L("Últimos 7 dias"), (t) => t >= today - 7 * day && t < today - day],
      ["older", L("Mais antigas"), (t) => t < today - 7 * day],
    ];
    const orphans = orphanAgentConvs();
    if (orphans.length && !q && !tf) {
      addText("orphans", orphans.length === 1 ? L("1 conversa de agente ficou sem a conversa principal · Arquivar") : L("{0} conversas de agentes ficaram sem a conversa principal · Arquivar", orphans.length),
        "side-empty link orphans", async () => { for (const k of orphanAgentConvs()) await archiveConv(k, true); });
    }
    const sorted = S.convs.filter((c) => !projectOf(c) && !c.archived && match(c) && (!c.botId || q)).sort((a, b) => b.updatedAt - a.updatedAt);
    let remainder = sorted;
    const pinnedTasks = byTag ? [] : sorted.filter((c) => c.pinned);
    if (pinnedTasks.length) {
      addText("pinned-heading", L("Fixadas"), "conv-group");
      rows.push(...withAgents(pinnedTasks, "pinned"));
      remainder = sorted.filter((c) => !c.pinned);
    }
    if (byTag) {
      for (const tag of [...S.tags].sort((a, b) => a.name.localeCompare(b.name, LOCALE))) {
        const items = sorted.filter((c) => c.tags?.includes(tag.id));
        if (!items.length) continue;
        const key = "tagsec:" + tag.id;
        const open = store.get(key, true) || !!q;
        rows.push({
          kind: "folder", key, classes: "tag-folder", label: tag.name, color: tag.color, count: items.length,
          chevron: svg("chev", open ? "rot" : ""), run: () => { store.set(key, !open); renderConvList(); },
        });
        if (open) rows.push(...items.map((c) => conversationItem(c, key, true)));
      }
      remainder = sorted.filter((c) => !tagsOf(c).length);
      if (remainder.length) addText("untagged-heading", L("Sem etiqueta"), "conv-group");
    }
    for (const [key, label, test] of byTag ? [["untagged", "", () => true]] : groups) {
      const items = remainder.filter((c) => test(c.updatedAt));
      if (!items.length) continue;
      if (label) addText(key + "-heading", label, "conv-group");
      rows.push(...withAgents(items, "recent"));
    }
    if (!remainder.length && !pinnedTasks.length && !(byTag && S.convs.some((c) => !projectOf(c) && !c.archived && match(c)))) {
      addText("no-conversations", q || tf ? L("Nada encontrado.") : L("Suas conversas aparecem aqui."));
    }
  }
  const archived = S.convs.filter((c) => c.archived && match(c)).sort((a, b) => (b.archived || 0) - (a.archived || 0));
  if (archived.length) {
    const aOpen = addSection("archived", L("Arquivadas"), null, archived.filter((c) => !c.agentOf || !archived.some((x) => x.id === c.agentOf.parent)).length, false);
    if (aOpen || q) rows.push(...withAgents(archived, "archived"));
  }
  navigation.rows = rows;
}

/** Criar ou configurar um projeto. */

function editProject(p) {
  const isNew = !p;
  modal({
    title: isNew ? L('Novo projeto') : L('Projeto: {0}', p.name),
    editor: {
      type: 'project', error: (error) => toast(error.message, 'err'),
      initial: {
        name: p?.name || '', dir: p?.dir || '', instructions: p?.instructions || '', personaId: p?.personaId || '',
        kb: { on: !!p?.kb?.on, dir: p?.kb?.dir !== false, paths: [...(p?.kb?.paths || [])] },
      },
      personas: [['', L('Nenhuma (usa a padrão)')], ...allPersonas().map((entry) => [entry.id, entry.plugin ? entry.name + ' (' + entry.plugin + ')' : entry.name])],
      labels: {
        name: L('Nome'), nameExample: L('Ex.: Decompilar dll'),
        folder: L('Pasta do projeto'), folderExample: L('Pasta onde as conversas do projeto trabalham'),
        folderHint: L('Todas as conversas do projeto leem e escrevem aqui.'), browse: L('Procurar'),
        instructions: L('Instruções do projeto'), instructionsExample: L('Contexto que vale para todas as conversas do projeto. Ex.: o alvo é o arquivo app.dll; registre os achados em notas.md.'),
        persona: L('Personalidade das conversas novas'), remove: L('Apagar projeto'), cancel: L('Cancelar'),
        save: isNew ? L('Criar projeto') : L('Salvar'),
      },
      knowledge: knowledgeProjectSettings(p),
      async browse(start) {
        const path = await pickPath({ title: L('Pasta do projeto'), mode: 'dir', start: start || S.info.workspace });
        return path ? { path, name: basename(path) } : null;
      },
      async save(draft, close) {
        const name = draft.name.trim();
        const path = draft.dir.trim().replace(/^"|"$/g, '');
        if (!name) throw new Error(L('Dê um nome ao projeto.'));
        if (!path) throw new Error(L('Escolha a pasta do projeto.'));
        const status = await api('/api/stat', { path }).catch(() => ({}));
        if (!status.exists || !status.dir) throw new Error(L('Essa pasta não existe.'));
        const values = { name, dir: status.path, instructions: draft.instructions.trim(), personaId: draft.personaId || null,
          kb: { on: draft.kb.on, dir: draft.kb.dir, paths: [...draft.kb.paths] } };
        if (p) {
          Object.assign(p, values);
          saveProjects();
          close();
          renderConvList();
          renderChatTitle();
          syncWsRoot(true);
          toast(L('Projeto salvo'));
        } else {
          const created = { ...values, id: uid(), createdAt: Date.now(), open: true };
          S.projects.push(created);
          saveProjects();
          close();
          newConv(created.id);
          setView('chat');
          toast(L('Projeto "{0}" criado', name));
        }
        return true;
      },
      remove: p ? async () => {
        const n = S.convs.filter((conv) => conv.projectId === p.id).length;
        const note = n ? L('As {0} conversas dele continuam, como conversas avulsas.', n) : '';
        if (!await confirmBox(L('Apagar o projeto "{0}"? {1} A pasta não é apagada.', p.name, note), L('Apagar projeto'), true)) return false;
        for (const conv of S.convs) if (conv.projectId === p.id) conv.projectId = null;
        S.projects = S.projects.filter((entry) => entry.id !== p.id);
        saveProjects();
        saveConvs();
        renderConvList();
        renderChat();
        return true;
      } : null,
    },
  });
}

/* ------------------------------------------------------------ personalidades */

let personasPage;
function renderPersonasPage() {
  const host = $('#persona-page');
  if (!host) return;
  personasPage ||= window.StudioChat.mountPersonasPage(host, {
    labels: liveLabels(() => ({
      title: L('Personalidades'),
      lead: L('Cada personalidade é um jeito de o modelo trabalhar: um prompt de sistema com nome. Escolha por conversa na barra de baixo, ou deixe uma como padrão de um projeto.'),
      create: L('Nova personalidade'), empty: L('Nenhuma personalidade. Crie uma para mudar o jeito de o modelo trabalhar.'),
      standard: L('padrão'), noInstructions: L('Sem instruções.'), characters: (n) => L('{0} caracteres', n),
      useDefault: L('Usar como padrão'), clearDefault: L('Tirar padrão'), edit: L('Editar'), delete: L('Apagar'),
    })),
    icons: { add: svg('plus'), edit: svg('edit'), delete: svg('trash') },
    actions: {
      edit: (item) => editPersona(item ? S.personas.find((p) => p.id === item.id) : null),
      toggleDefault: (item) => {
        const selected = S.settings.defaultPersona !== item.id;
        S.settings.defaultPersona = selected ? item.id : null;
        store.set('settings', S.settings);
        renderPersonasPage();
        updatePickers();
        if (selected) toast(L('{0} é a personalidade padrão', item.name));
      },
      async remove(item) {
        if (!(await confirmBox(L('Apagar a personalidade "{0}"?', item.name), L('Apagar'), true))) return;
        S.personas = observeState(S.personas.filter((p) => p.id !== item.id));
        if (S.settings.defaultPersona === item.id) {
          S.settings.defaultPersona = null;
          store.set('settings', S.settings);
        }
        savePersonas();
        renderPersonasPage();
        updatePickers();
      },
    },
  });
  personasPage.defaultId = S.settings.defaultPersona;
  personasPage.items = S.personas.map((p) => ({ ...p, prompt: p.prompt || '', badge: personaBadge(p) }));
}

function editPersona(p) {
  modal({
    title: p ? L('Editar {0}', p.name) : L('Nova personalidade'), wide: true,
    editor: {
      type: 'persona', colors: PERSONA_COLORS, icons: PERSONA_ICONS.map((id) => ({ id, svg: svg(id) })),
      initial: { name: p?.name || '', color: p?.color || PERSONA_COLORS[S.personas.length % PERSONA_COLORS.length], icon: p?.icon || '', prompt: p?.prompt || '',
        agentOn: !!p?.agent?.on, agentDesc: p?.agent?.desc || '', agentGroups: [...(p?.agent?.groups || [])], agentModel: p?.agent?.modelId || '' },
      // como agente (agent_spawn): quais ferramentas e qual modelo
      groups: TOOL_GROUPS.filter((g) => TOOL_INFO[g] && g !== 'coord' && g !== 'image_ai').map((g) => ({ id: g, label: TOOL_INFO[g].title })),
      models: (S.models.models || []).filter((m) => m.name).map((m) => ({ id: m.id, label: m.name })),
      labels: {
        name: L('Nome'), nameExample: L('Ex.: Commander'), color: L('Cor'), prompt: L('Prompt de sistema'),
        icon: L('Ícone'), iconHint: L('Aparece num selo sobre o símbolo do studio nas respostas.'), noIcon: L('Inicial do nome'),
        promptExample: L('Quem o modelo é, como deve pensar, falar e trabalhar. Ex.: Você é um analista de segurança. Responda em tópicos, cite as evidências...'),
        hint: L('Entra depois do prompt geral das configurações e antes das instruções do projeto.'),
        agent: L('Como agente'), agentHint: L('opcional: para o modelo criar agentes com esta personalidade'),
        agentOn: L('Pode ser chamada como agente (agent_spawn)'),
        agentDesc: L('Quando usar'), agentDescExample: L('Ex.: revisar código e apontar bugs antes do merge'),
        agentDescHint: L('O modelo lê isto para escolher o agente certo.'),
        agentGroups: L('Ferramentas'), agentGroupsHint: L('Nenhuma marcada: as mesmas da conversa que criou o agente.'),
        agentModel: L('Modelo'), agentModelSame: L('O da conversa que criou o agente'),
        cancel: L('Cancelar'), save: p ? L('Salvar') : L('Criar'),
      },
      save(draft) {
        const name = draft.name.trim();
        if (!name) { toast(L('Dê um nome à personalidade.'), 'err'); return false; }
        const value = { name, color: draft.color, icon: draft.icon || undefined, prompt: draft.prompt.trim(),
          agent: draft.agentOn || draft.agentDesc.trim() || draft.agentGroups.length || draft.agentModel
            ? { on: !!draft.agentOn, desc: draft.agentDesc.trim(), groups: [...draft.agentGroups], modelId: draft.agentModel || null } : undefined };
        if (p) Object.assign(p, value);
        else S.personas.push(observeState({ id: uid(), ...value }));
        savePersonas();
        renderPersonasPage();
        updatePickers();
        toast(p ? L('Personalidade salva') : L('Personalidade criada'));
        return true;
      },
    },
  });
}

function personaMenu() {
  const c = cur();
  const curP = personaOf(c);
  const pick = (id) => {
    if (c) { c.personaId = id; saveConvs(); } else S.draftPersona = id;
    updatePickers();
  };
  return { label: L('Personalidade'), blocks: [
    { type: 'head', text: c ? L('Personalidade desta conversa') : L('Personalidade da próxima conversa') },
    { type: 'item', key: 'none', color: 'var(--line-2)', selected: !curP, label: L('Sem personalidade'), sub: L('Só o prompt geral das configurações'), run: () => pick(null) },
    ...allPersonas().map((p) => ({ type: 'item', key: p.id, color: p.color, selected: curP?.id === p.id,
      label: p.plugin ? `${p.name} (${p.plugin})` : p.name, sub: (p.description || p.prompt).split('\n')[0], run: () => pick(p.id) })),
    { type: 'foot', icon: 'gear', label: L('Gerenciar personalidades'), run: () => setView('personas') },
  ] };
}

function renderChatTitle() {
  const c = cur();
  const details = [];
  const proj = projectOf(c);
  if (proj) {
    const folder = basename(proj.dir);
    details.push({
      id: 'project', className: 'hchip hc-proj', icon: svg('folder'),
      title: L('Projeto · {0}', proj.dir), label: proj.name,
      secondary: folder.toLowerCase() !== proj.name.toLowerCase() ? folder : '',
      action: () => editProject(proj),
    });
  }
  // conversa de um agente: selo com quem o criou (abre a conversa-mãe)
  if (c?.agentOf) {
    const mother = S.convs.find((x) => x.id === c.agentOf.parent);
    details.push({
      id: 'agent', className: 'hchip hc-agent', icon: svg('robot'),
      title: mother ? L('Agente criado por "{0}" · abrir a conversa', mother.title) : L('A conversa que criou este agente foi apagada'),
      label: L('Agente de {0}', clipText(mother?.title || '?', 28)),
      action: () => { if (mother) selectConv(mother.id); },
    });
  }
  if (c?.forkOf) {
    const original = S.convs.find((x) => x.id === c.forkOf.id);
    details.push({
      id: 'fork', className: 'hchip hc-fork', icon: svg('branch'),
      title: original ? L('Abrir a conversa original') : L('A conversa original foi apagada'),
      label: L('ramo de {0}', original ? original.title : c.forkOf.title || '?'),
      action: original ? () => selectConv(original.id) : null,
    });
  }
  if (c?.compactions) {
    details.push({
      id: 'compact', className: 'hnote', icon: svg('archive'),
      title: L('O começo da conversa foi resumido para caber no contexto'),
      label: L('compactada {0}x', c.compactions),
    });
  }
  chatHeader.setConversation(c ? c.title : L('Nova tarefa'), details);
  document.title = c?.messages.length ? L('{0} - llama studio', c.title) : L('llama studio');
}

function conversationHeaderMenu() {
  const c = cur();
  if (!c) return { heading: L('Nenhuma conversa aberta.'), items: [] };

  const items = [
    { id: 'rename', icon: svg('edit'), label: L('Renomear'), action: async () => {
      const title = await promptBox(L('Renomear conversa'), L('Título'), c.title, L('Renomear'));
      if (!title) return;
      c.title = title;
      c.titled = true;
      saveConvs();
      renderConvList();
      renderChatTitle();
    } },
    { id: 'markdown', icon: svg('download'), label: L('Exportar como Markdown'), action: () => exportConv(c) },
  ];
  if (c.messages.length && !c.botId && !c.agentOf) items.push({
    id: 'transfer', icon: svg('cloud'), label: transferLabel(c), action: () => transferConversation(c),
  });
  if (memOn() && c.messages.length) items.push({
    id: 'resume', icon: svg('clock'), label: L('Retomar conversa'), action: () => showResume(c),
  });
  if (S.settings.tools.ask) {
    items.push({
      id: 'questions', icon: svg('chat'), label: L('Perguntas com sugestões'),
      detail: c.noAsk ? L('Desligadas nesta conversa') : L('Ligadas: o modelo pergunta quando a escolha é sua'),
      action: () => {
        c.noAsk = !c.noAsk;
        saveConvs();
        toast(c.noAsk ? L('Nesta conversa o modelo decide sem perguntar') : L('Nesta conversa o modelo pode perguntar com sugestões'));
      },
    });
  }
  items.push(
    { id: 'fork', icon: svg('branch'), label: L('Ramificar conversa'), action: () => forkConv(c, c.messages.length - 1) },
    { id: 'comparisons', icon: svg('scale'), label: L('Placar das comparações'), action: showAbStats },
    { id: 'compact', icon: svg('archive'), label: L('Compactar agora'), action: () => compactNow(c) },
    { id: 'manual', icon: svg('book'), label: L('Manual do projeto'), action: () => manualDialog(c) },
    { id: 'skill', icon: svg('sparkles'), label: L('Criar habilidade desta conversa'), action: () => skillFromConv(c) },
    { id: 'map', icon: svg('folder'), label: L('Mapa da pasta (pré-leitura)'), action: () => showMap(c) },
    {
      id: 'approval', icon: svg('check'),
      label: c.autoApprove ? L('Voltar a pedir confirmação') : L('Permitir ferramentas sem perguntar'),
      action: () => {
        c.autoApprove = !c.autoApprove;
        saveConvs();
        toast(c.autoApprove ? L('Ferramentas liberadas nesta conversa') : L('Confirmação reativada'));
      },
    },
    { id: 'pin', icon: svg('pin'), label: c.pinned ? L('Desafixar') : L('Fixar no topo'), action: () => pinConv(c) },
    { id: 'archive', icon: svg('archive'), label: c.archived ? L('Desarquivar') : L('Arquivar'), action: () => archiveConv(c, !c.archived) },
    { id: 'clear', icon: svg('eraser'), label: L('Limpar conversa'), action: () => clearConv(c) },
    { id: 'delete', icon: svg('trash'), label: L('Apagar conversa'), danger: true, action: () => deleteConv(c) },
  );
  return { items };
}

/* ------------------------------------------------------------ ouvir e avaliar */
const SPEAK = { msg: null };
function speakText(text, msg) {
  const s = window.speechSynthesis;
  if (SPEAK.msg === msg) { s.cancel(); SPEAK.msg = null; renderMessages(false); return; }
  s.cancel();
  const plain = String(text).replace(/```[\s\S]*?```/g, ' ').replace(/[#*_`>|]+/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, '').trim();
  const u = new SpeechSynthesisUtterance(plain.slice(0, 20000));
  u.lang = LOCALE;
  const v = s.getVoices().find((x) => x.lang?.toLowerCase().startsWith(u.lang.slice(0, 2).toLowerCase()));
  if (v) u.voice = v;
  u.onend = u.onerror = () => { if (SPEAK.msg === msg) { SPEAK.msg = null; renderMessages(false); } };
  SPEAK.msg = msg;
  s.speak(u);
  renderMessages(false);
}

/** 👍/👎 numa resposta: fica na mensagem e entra no Desempenho dos modelos. */
function rateMsg(conv, msg, v) {
  msg.rating = msg.rating === v ? 0 : v; msg.rateTs = Date.now();
  saveConvs(); renderMessages(false);
  // robô: 👎 vira uma lição no caderno dele
  if (msg.rating === -1 && conv.botId && typeof botLesson === 'function') botLesson(conv, botOf(conv), 'down', msg).catch(() => {});
  if (msg.rating) toast(msg.rating > 0 ? L('Obrigado! Isso entra no desempenho do modelo.') : L('Anotado. Diga na conversa o que faltou, que ele corrige.'));
}

/* ------------------------------------------------------------ exportar a tarefa */
function convHtml(c) {
  const esc = (s) => String(s).replace(/[&<>]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[x]);
  const parts = c.messages.map((m) => {
    if (m.role === 'user' && !m.hidden) return `<div class="u"><b>${esc(L('Você'))}</b><p>${esc(userContent(m)).replace(/\n/g, '<br>')}</p></div>`;
    if (m.role === 'assistant') { const t = splitThink(String(m.content || '')).text.trim(); return t ? `<div class="a"><b>llama</b>${md(t)}</div>` : ''; }
    return '';
  }).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(c.title)}</title><style>body{font-family:system-ui,Segoe UI,Arial,sans-serif;max-width:760px;margin:32px auto;padding:0 20px;color:#1f2328;line-height:1.55}h1{font-size:22px}.u{background:#f2f2f3;border-radius:10px;padding:10px 14px;margin:18px 0}.a{margin:18px 0}b{display:block;font-size:12px;color:#6b7280;margin-bottom:4px}pre{background:#f6f8fa;padding:10px;border-radius:8px;overflow:auto}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:4px 8px}</style></head><body><h1>${esc(c.title)}</h1>${parts}</body></html>`;
}

function printConv(c) {
  const f = h('iframe', { style: { position: 'fixed', width: '0', height: '0', border: '0', right: '0', bottom: '0' } });
  document.body.append(f);
  f.contentDocument.open(); f.contentDocument.write(convHtml(c)); f.contentDocument.close();
  setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast(e.message, 'err'); } setTimeout(() => f.remove(), 60000); }, 300);
}

function exportHeaderMenu() {
  const c = cur();
  if (!c?.messages.length) return { heading: L('A tarefa ainda está vazia.'), items: [] };
  return {
    heading: L('Exportar a tarefa'),
    items: [
      {
        id: 'pdf', icon: svg('file'), label: L('Salvar como PDF'),
        detail: L('Abre a janela de impressão: escolha "Salvar como PDF"'), action: () => printConv(c),
      },
      {
        id: 'markdown', icon: svg('download'), label: L('Salvar como Markdown'),
        detail: L('Um arquivo .md na pasta de trabalho'), action: () => exportConv(c),
      },
      {
        id: 'html', icon: svg('globe'), label: L('Salvar como página'),
        detail: L('Um arquivo .html que abre em qualquer navegador'),
        action: async () => {
          try {
            const result = await api('/api/export', { name: c.title, text: convHtml(c), ws: wsOf(c), ext: 'html' });
            toast(L('Tarefa salva em ') + result.path);
            api('/api/reveal', { path: result.path, ws: wsOf(c) }).catch(() => {});
          } catch (e) { toast(e.message, 'err'); }
        },
      },
      {
        id: 'copy', icon: svg('copy'), label: L('Copiar tudo'), detail: L('O texto da tarefa inteira'),
        action: async () => {
          const text = c.messages.filter((m) => m.role === 'user' || m.role === 'assistant')
            .map((m) => (m.role === 'user' ? L('Você') : 'llama') + ':\n' +
              (m.role === 'user' ? userContent(m) : splitThink(String(m.content || '')).text)).join('\n\n');
          await navigator.clipboard.writeText(text);
          toast(L('Copiado'));
        },
      },
    ],
  };
}

function exportConv(c) {
  const lines = [`# ${c.title}`, ""];

  for (const m of c.messages) {
    if (m.role === "user") lines.push(L("## Você"), "", userContent(m), "");
    else if (m.role === "assistant") {
      const t = splitThink(m.content).text.trim();

      if (t) lines.push("## llama", "", t, "");

      for (const tc of m.tool_calls || [])
        lines.push(
          L("> Ferramenta `{0}` {1}", tc.function.name, tc.function.arguments),
          ""
        );
    }
  }

  api("/api/export", { name: c.title, text: lines.join("\n"), ws: wsOf(c) })
    .then((r) => {
      toast(L("Conversa salva em ") + r.path);
      api("/api/reveal", { path: r.path, ws: wsOf(c) }).catch(() => {});
      refreshTree();
    })

    .catch((e) => toast(e.message, "err"));
}

/* ============================================================ mensagens */

function splitThink(content) {
  const c = content || "";

  const open = c.indexOf("<think>");

  const close = c.indexOf("</think>");

  if (open >= 0 && (open === 0 || !c.slice(0, open).trim())) {
    if (close < 0)
      return { think: c.slice(open + 7), text: "", thinking: true };

    return { think: c.slice(open + 7, close), text: c.slice(close + 8) };
  }

  if (open < 0 && close >= 0)
    return { think: c.slice(0, close), text: c.slice(close + 8) };

  return { think: "", text: c };
}

// Passos concluídos durante o streaming podem ser reaproveitados pela linha do tempo.
const STEP_CACHE = new WeakMap();

function blocksOf(conv, messages = conv.messages) {
  const out = [];
  let ai = null;

  messages.forEach((m, i) => {
    if (m.hidden) return;

    if (m.role === "user" || m.role === "error" || m.role === "notice") {
      out.push({ type: m.role, msgs: [m], start: i });
      ai = null;
    } else {
      if (!ai) {
        ai = { type: "ai", msgs: [], start: i };
        out.push(ai);
      }
      ai.msgs.push(m);
    }
  });

  return out;
}

// Rolagem durante a resposta: segue o fim só enquanto a pessoa estiver lá embaixo.

// Qualquer gesto dela (roda, toque, teclas, arrastar a barra) decide se continua seguindo.

let followBottom = true;

let userScrollAt = 0;

// ponteiro sobre algo clicável (ou botão pressionado): a rolagem automática espera,

// senão o bloco foge do mouse enquanto o modelo escreve e o clique cai em outro lugar

let pressing = false;
let overClickable = false;

const holdScroll = () => pressing || overClickable;

const CLICKABLE =
  ".tool-head, summary, button, a, .chip, input, select, textarea";

function nearBottom() {
  const el = $("#messages");
  return el.scrollHeight - el.scrollTop - el.clientHeight < 60;
}

let followFrame = 0;
function followStream() {
  const box = $('#messages');
  const gap = box.scrollHeight - box.clientHeight - box.scrollTop;
  // Saltos grandes (histórico, imagem ou bloco de código) não formam fila de animações.
  if (gap <= 1 || gap > 180 || prefersReducedMotion() || document.hidden) {
    if (gap > 0) box.scrollTop = box.scrollHeight;
    return;
  }
  if (followFrame) return;
  function step() {
    followFrame = 0;
    if (!pinned() || !box.isConnected) return;
    const remaining = box.scrollHeight - box.clientHeight - box.scrollTop;
    if (remaining <= 2 || remaining > 180 || prefersReducedMotion()) {
      box.scrollTop = box.scrollHeight;
      return;
    }
    const before = box.scrollTop;
    box.scrollTop += Math.ceil(remaining * .45);
    if (box.scrollTop > before) followFrame = requestAnimationFrame(step);
  }
  followFrame = requestAnimationFrame(step);
}
function toBottom() {
  const el = $("#messages");
  el.scrollTop = el.scrollHeight;
  followBottom = true;
  if (toEnd) toEnd.show = false;
}

/* ---- rolagem: uma regra só ----
   Seguindo o fim: qualquer mudança de altura (texto chegando, prévia/diagrama/imagem carregando, turno recolhendo)
   mantém o fim à vista. Lendo mais acima: o que está no topo da tela fica exatamente onde está, cresça ou encolha o
   que for, em cima ou embaixo. Só gestos da pessoa (roda, toque, teclado, barra) trocam entre os dois modos. */
let scrollAnchor = null;

function captureAnchor() {
  const box = $("#messages");
  if (!box || !box.clientHeight) return null;
  const r = box.getBoundingClientRect();
  // o elemento visível no topo (o mais específico: parágrafo, linha de ferramenta…), não o bloco inteiro
  let el = null;
  for (const dx of [0.5, 0.3, 0.7]) {
    const hit = document.elementFromPoint(r.left + r.width * dx, r.top + 12);
    if (hit && hit !== box && box.contains(hit)) { el = hit; break; }
  }
  const blk = el?.closest?.("[data-start]") ||
    [...box.querySelectorAll(":scope > [data-start]")].find((b) => b.getBoundingClientRect().bottom > r.top);
  if (!blk) return null;
  return {
    el, off: el ? el.getBoundingClientRect().top - r.top : 0,
    key: blk.dataset.start, boff: blk.getBoundingClientRect().top - r.top,
  };
}

function restoreAnchor(a) {
  const box = $("#messages");
  if (!a || !box) return;
  const top = box.getBoundingClientRect().top;
  let d = null;
  if (a.el && a.el.isConnected && box.contains(a.el)) d = a.el.getBoundingClientRect().top - top - a.off;
  else {
    const blk = box.querySelector(`:scope > [data-start="${CSS.escape(String(a.key))}"]`);
    if (blk) d = blk.getBoundingClientRect().top - top - a.boff;
  }
  if (d && Math.abs(d) >= 1) box.scrollTop += d;
}

const pinned = () => followBottom && !holdScroll();

let sizeObs = null;
function watchSizes() {
  const box = $("#messages");
  if (!box || typeof ResizeObserver === "undefined") return;
  if (!sizeObs) {
    sizeObs = new ResizeObserver(() => {
      if (!box.clientHeight) return;
      if (pinned()) { followStream(); return; }
      restoreAnchor(scrollAnchor);
      scrollAnchor = captureAnchor();
      drawToEnd();
    });
    sizeObs.observe(box);
  }
  for (const b of box.querySelectorAll(":scope > [data-start]")) {
    if (!b._sizeWatched) { b._sizeWatched = true; sizeObs.observe(b); }
  }
}

/** Botão "↓" quando você está lendo mais acima (componente Vue ToEndButton). */
let toEnd;
function drawToEnd() {
  const box = $("#messages");
  if (!box) return;
  if (!toEnd) {
    const host = h("div.to-end-host");
    box.after(host);
    toEnd = window.StudioChat.mountToEnd(host, {
      label: L("Ir para o fim"), icon: svg("down"),
      go: () => { box.scrollTo({ top: box.scrollHeight, behavior: scrollMotion() }); followBottom = true; setTimeout(drawToEnd, prefersReducedMotion() ? 0 : 400); },
    });
  }
  toEnd.show = !followBottom && box.scrollHeight - box.scrollTop - box.clientHeight > 200;
  toEnd.live = running(cur());
}

function initScrollFollow() {
  const el = $("#messages");
  if (!el) {
    // elemento ainda não no DOM; tenta novamente após 500ms
    setTimeout(initScrollFollow, 500);
    return;
  }

  const mark = () => {
    cancelAnimationFrame(followFrame);
    followFrame = 0;
    userScrollAt = Date.now();
  };

  el.addEventListener(
    "wheel",
    (e) => {
      mark();
      if (e.deltaY < 0) followBottom = false;
    },
    { passive: true }
  );

  el.addEventListener("touchmove", mark, { passive: true });

  el.addEventListener("pointerdown", () => {
    mark();
    pressing = true;
  });

  // solta um pouco depois: o clique termina e o bloco abre antes de a rolagem voltar

  const release = () => {
    if (pressing)
      setTimeout(() => {
        pressing = false;
      }, 250);
  };

  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);

  el.addEventListener("pointerover", (e) => {
    overClickable =
      e.pointerType !== "touch" && !!e.target.closest?.(CLICKABLE);
  });

  el.addEventListener("pointerleave", () => {
    overClickable = false;
  });

  el.addEventListener("keydown", (e) => {
    mark();
    if (["PageUp", "ArrowUp", "Home"].includes(e.key)) followBottom = false;
  });
  // arrastar no toque para baixo (conteúdo desce = lendo acima) solta o fim
  let ty = 0;
  el.addEventListener("touchstart", (e) => { ty = e.touches[0]?.clientY || 0; }, { passive: true });
  el.addEventListener("touchmove", (e) => { if ((e.touches[0]?.clientY || 0) > ty + 4) followBottom = false; }, { passive: true });

  el.addEventListener(
    "scroll",
    () => {
      // Eventos pendentes podem chegar depois de abrir outra tela. Com o painel
      // oculto, as dimensões zeradas fariam nearBottom() reativar a rolagem.
      if (!el.clientHeight) return;
      // só gestos da pessoa mudam o modo; as rolagens do próprio app não contam

      // arrastando a barra de rolagem (botão pressionado) também conta, por mais que demore
      if (pressing || (!followFrame && Date.now() - userScrollAt < 800)) followBottom = nearBottom();
      scrollAnchor = captureAnchor();
      drawToEnd();
    },
    { passive: true }
  );
}

let rafPending = false;

function scheduleRender() {
  if (rafPending) return;

  rafPending = true;

  // ritmo adaptável: redesenhar custa mais numa resposta longa (markdown inteiro do bloco + layout); o próximo
  // quadro espera o bastante para o redesenho ocupar no máximo ~30% do tempo, e a tela não trava no meio do texto
  const wait = Math.max(0, RENDER.last + RENDER.gap - performance.now());
  const go = () => requestAnimationFrame(() => {
    rafPending = false;
    const t0 = performance.now();
    renderMessages(true);
    updateBusy();
    syncMade();
    sendRing();
    const cost = performance.now() - t0;
    RENDER.last = performance.now();
    RENDER.gap = Math.min(150, Math.max(0, cost * 1.5));
  });
  if (wait > 4) setTimeout(go, wait); else go();
}
const RENDER = { last: 0, gap: 0 };


/** Primeira mensagem na tela inicial: a caixa de texto desce, a home some e a conversa aparece, numa transição só. */
function leaveHome(update) {
  const body = document.body;
  if (!body.classList.contains('conv-empty')) { update(); return; }
  const run = () => {
    update();
    body.classList.remove('conv-empty');
    renderHomeExtras();
    if (typeof applyLayout === 'function') applyLayout();
  };
  const calm = prefersReducedMotion();
  if (document.startViewTransition && !calm) {
    body.classList.add('vt-home');
    const t = document.startViewTransition(run);
    // Navegação concorrente ou captura lenta podem cancelar só a animação.
    // Falhas do próprio update continuam sendo propagadas por finished.
    t.ready.catch(error => {
      if (error.name !== 'AbortError' && error.name !== 'TimeoutError') throw error;
    });
    t.finished.finally(() => body.classList.remove('vt-home'));
  } else {
    run();
    if (!calm) { body.classList.add('just-left-home'); setTimeout(() => body.classList.remove('just-left-home'), 500); }
  }
}

function renderChat() {
  syncWsRoot();
  renderChatTitle();
  renderMessages(false);
  renderComposer();

  // conversa vazia (tela inicial): o painel da direita só aparece se você pedir
  const empty = !cur()?.messages?.length;
  if (S._wsForceId !== S.curId) document.body.classList.remove('ws-force');
  document.body.classList.toggle('conv-empty', empty);
  renderHomeExtras();
  if (typeof applyLayout === 'function') applyLayout();

  // painel da direita acompanha a conversa e o projeto atuais

  if (S.wsTab === "notebook" && S.nbShown !== (cur() ? nbKey(cur()) : null))
    drawNotebook();


}

/* --- contador do NVIDIA NIM no rodapé do cartão da conversa --- */
// Só aparece quando a conversa aberta roda num provedor NIM. O servidor é quem segura a fila (src/nim.rs);
// aqui é só o mostrador: pedidos na janela de 60 s, e quanto falta para abrir vaga quando enche.
const requestLimits = observeState({ sample: null, now: Date.now() });

// O medidor vale para toda conversa numa API: com limite configurado (o NIM vem com 40/min), com o limite que
// a própria API informa nos cabeçalhos, ou só contando os pedidos do último minuto.
function limitApi() { return mainApiForChat() || null; }
function initLimitPolling() {
  const { watchState } = window.StudioChat;
  watchState(() => S.view === 'chat' ? limitApi()?.id : null, (id, previous, cleanup) => {
    requestLimits.sample = null;
    if (!id) return;
    const controller = new AbortController();
    let pending = false;
    let requestedAt = 0;
    const tick = async () => {
      requestLimits.now = Date.now();
      const last = requestLimits.sample?.data;
      const every = running(cur()) || last?.wait_secs || last?.waiting ? 1000 : 3000;
      if (pending || requestLimits.now - requestedAt < every - 50) return;
      pending = true;
      requestedAt = requestLimits.now;
      try {
        const data = await api('/api/limit-status?id=' + encodeURIComponent(id), undefined, { signal: controller.signal });
        if (!controller.signal.aborted && limitApi()?.id === id) requestLimits.sample = { id, data, at: requestedAt };
      } catch { /* mantém a última leitura deste provedor */ }
      finally { pending = false; }
    };
    const timer = setInterval(tick, 1000);
    cleanup(() => { controller.abort(); clearInterval(timer); });
    tick();
  }, { immediate: true });
  watchState(limitModel, (model) => {
    composerNotices.limit = requestLimitNotice(model);
    refreshMenu('pop-usage');
  }, { immediate: true });
}

/** Tudo o que se sabe do limite agora, num formato só (o medidor, o painel e o aviso leem daqui). */
const limitModel = window.StudioChat.deriveLocalized(() => {
  const sample = requestLimits.sample;
  const a = limitApi();
  if (S.view !== 'chat' || !a || sample?.id !== a.id) return null;
  const d = sample.data;
  const age = Math.max(0, Math.floor((requestLimits.now - sample.at) / 1000));
  const left = (n) => Math.max(0, (n || 0) - age);
  const seen = d.seen || {};
  const hdr = seen.api || null;
  const m = { name: d.nim ? "NVIDIA NIM" : a.name || a.id, short: d.nim ? "NIM" : a.name || a.id, rows: [], src: [], rot: d.rot, used: 0, max: 0, pct: 0, wait: 0, level: "lo", min: seen.min || 0 };
  // por minuto: o configurado manda (o studio segura a fila); senão, o que a API informa
  if (d.limited && d.max > 0) {
    m.used = d.used || 0; m.max = d.max; m.wait = left(d.wait_secs); m.win = 'min';
    m.pct = Math.min(100, (m.used / (d.budget || d.max)) * 100);
    m.rows.push({ k: L("Por minuto"), v: m.wait ? L("{0} de {1} · vaga em {2} s", m.used, m.max, m.wait) : L("{0} de {1}", m.used, m.max), pct: m.pct });
    m.src.push(d.nim ? (d.keys?.length > 1 ? L("NIM: 40 por minuto por chave ({0} chaves)", d.keys.length) : L("NIM: 40 por minuto")) : L("configurado por você"));
  }
  if (hdr && hdr.req_limit) {
    const used = Math.max(0, hdr.req_limit - (hdr.req_rem ?? hdr.req_limit));
    const reset = left(hdr.req_reset);
    const pct = Math.min(100, (used / hdr.req_limit) * 100);
    m.rows.push({ k: L("Pedidos (segundo a API)"), v: L("restam {0} de {1}", hdr.req_rem ?? "?", hdr.req_limit) + (reset ? " · " + L("zera em {0}", limWait(reset)) : ""), pct });
    if (!m.max) { m.used = used; m.max = hdr.req_limit; m.pct = pct; m.win = hdr.req_reset && hdr.req_reset <= 65 ? 'min' : ''; m.wait = (hdr.req_rem === 0 && reset) ? reset : 0; }
  }
  if (hdr && hdr.tok_limit) {
    const reset = left(hdr.tok_reset);
    m.rows.push({ k: L("Tokens (segundo a API)"), v: L("restam {0} de {1}", limNum(hdr.tok_rem ?? 0), limNum(hdr.tok_limit)) + (reset ? " · " + L("zera em {0}", limWait(reset)) : ""), pct: Math.min(100, ((hdr.tok_limit - (hdr.tok_rem ?? hdr.tok_limit)) / hdr.tok_limit) * 100) });
  }
  if (hdr) m.src.push(L("detectado nas respostas da API"));
  if (d.rpd > 0) {
    const dayOut = d.day >= d.rpd;
    m.rows.push({ k: L("Por dia"), v: L("{0} de {1} · zera à meia-noite UTC ({2})", d.day, d.rpd, new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + 1)).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" })), pct: Math.min(100, (d.day / d.rpd) * 100) });
    m.dayOut = dayOut;
    if (!m.max) { m.used = d.day; m.max = d.rpd; m.pct = Math.min(100, (d.day / d.rpd) * 100); m.win = 'day'; }
  }
  if (!m.rows.length) m.rows.push({ k: L("Último minuto"), v: L("{0} pedidos (a API não informou o limite)", m.min) });
  // rotação: uma linha por chave (a soma já está no por minuto); a chave aparece só pelo fim
  if (d.keys?.length > 1) {
    for (const k of d.keys) {
      const w = left(k.wait);
      const v = k.max ? L("{0} de {1}", k.used || 0, k.max) : L("{0} hoje", k.day || 0);
      m.rows.push({ k: L("Chave {0} (…{1})", k.n, k.tail), v: v + (w ? " · " + L("de lado por {0}", limWait(w)) : k.cur ? " · " + L("da vez") : ""), pct: k.max ? Math.min(100, ((k.used || 0) / k.max) * 100) : undefined, bad: !!w });
    }
  } else if (d.rot) m.rows.push({ k: L("Chave"), v: L("{0} de {1} (rotação)", d.rot.cur, d.rot.n) });
  const rf = d.refused || (seen.r429 ? { ago: seen.r429.ago, wait: seen.r429.wait } : null);
  if (rf) { m.refused = { ago: rf.ago, wait: left(rf.wait), why: rf.why || "", model: rf.model || "" }; m.rows.push({ k: L("Recusa da API"), v: L("erro 429 há {0}", limWait(rf.ago)) + (m.refused.wait ? " · " + L("espera {0}", limWait(m.refused.wait)) : ""), bad: true }); }
  m.waiting = d.waiting || 0;
  m.level = m.dayOut || m.wait > 0 ? "full" : m.refused?.wait ? "refused" : m.pct >= 80 ? "hi" : m.pct >= 50 ? "mid" : "lo";
  return m;
});
const limNum = (n) => (n >= 1e6 ? L("{0} mi", (n / 1e6).toFixed(1).replace(/\.0$/, "")) : n >= 1e3 ? L("{0} mil", Math.round(n / 1e3)) : String(n));
const limWait = (s) => (s >= 3600 ? L("{0} h", Math.round(s / 360) / 10) : s >= 60 ? L("{0} min", Math.round(s / 60)) : L("{0} s", s));

function requestMeter() {
  const m = limitModel();
  if (!m) return null;
  // anel: quanto da janela já foi usado (sem limite conhecido, fica vazio e mostra só o contador)
  const txt = m.dayOut ? L("limite do dia") : m.wait ? L("vaga em {0}s", m.wait) : m.refused?.wait ? L("429 · {0}s", m.refused.wait) : m.max ? `${m.used}/${m.max}` : L("{0}/min", m.min);
  return {
    // perto do limite: o número aparece ao lado do ícone (antes ficava o tempo todo)
    near: !!(m.dayOut || m.wait || m.refused?.wait || (m.max && m.pct >= USAGE_NEAR)),
    level: m.level, label: L("Pedidos"), text: txt, percent: m.max ? m.pct : 0,
    title: L("Limite de pedidos de {0}: {1}", m.name, m.rows.map((x) => x.k + " " + x.v).join("; ")),
  };
}

/** A partir de quantos % o número aparece ao lado do ícone de uso. */
const USAGE_NEAR = 70;
/** Painel do ícone de uso: pedidos por minuto (com API) e contexto, um embaixo do outro. */
function usageMenu() {
  const lim = limitModel() ? limitsMenu().blocks : [];
  const ctx = ctxMenu().blocks;
  return { cls: 'usage-pop', label: L('Uso: pedidos por minuto e contexto'), blocks: [...lim, ...(lim.length ? [{ type: 'sep' }] : []), ...ctx] };
}

function requestLimitNotice(m) {
  if (!m) return null;
  const msg = m.dayOut ? L("Os pedidos do dia em {0} acabaram. Até a meia-noite UTC as mensagens vão para outra API ou para o modelo local.", m.name)
    : m.wait ? (m.waiting ? L("Na fila de {0}: {1} pedido(s) esperando; vaga em {2} s. Eles saem sozinhos.", m.name, m.waiting, m.wait) : L("Limite por minuto de {0} atingido: o próximo pedido espera {1} s.", m.name, m.wait))
    : m.refused?.wait ? L("{0} recusou o último pedido (erro 429). O studio espera {1} e tenta de novo.", m.name, limWait(m.refused.wait))
    : m.pct >= 80 && m.max ? L("Perto do limite de {0}: {1}/{2}{3}. Os próximos pedidos podem esperar alguns segundos.", m.name, m.used, m.max, m.win === 'day' ? L(" hoje") : m.win === 'min' ? L(" por minuto") : "")
    : "";
  return msg ? { level: m.level, text: msg } : null;
}

function limitsMenu() {
  const m = limitModel();
  if (!m) return { cls: 'lim-pop', label: L('Pedidos'), blocks: [{ type: 'head', text: L('Sem API nesta conversa') }] };
  return { cls: 'lim-pop', label: L('Pedidos'), blocks: [{
    type: 'limits', name: m.name, waiting: m.waiting ? L('{0} na fila', m.waiting) : '', rows: m.rows,
    why: m.refused?.why ? L('A API disse: {0}', m.refused.why) : '',
    source: m.src.length ? L('Fonte: {0}', m.src.join(' + ')) : L('Sem limite conhecido'),
    adjust: { label: L('Ajustar limites'), run: () => openSettings('api') },
  }] };
}

/* ------------------------------------------------------------ chat */

// Quantos blocos (pergunta + resposta) ficam no documento numa conversa longa; o botão no topo traz mais.
const MSG_PAGE = 30;
const MSG_WINDOW = new Map(); // id da conversa -> quantos blocos mostrar

/** Garante que o bloco que começa em `start` está no documento (busca, atividade). */
function revealBlock(conv, start) {
  if (!conv) return;
  const all = blocksOf(conv);
  const i = all.findIndex((b) => b.start === start);
  if (i >= 0) MSG_WINDOW.set(conv.id, Math.max(MSG_WINDOW.get(conv.id) || MSG_PAGE, all.length - i));
}

/** O que, fora das mensagens, muda o desenho de qualquer bloco (configurações, tema, idioma, blocos de código abertos). */
function globalSig(conv) {
  return [codeKey(JSON.stringify(S.settings || {})), document.documentElement.dataset.theme, CODE_OPEN.size, S.approvals?.size || 0,
    conv.id, conv.trustComputer ? 1 : 0, conv.compactCut || 0, S.curId, running(conv) ? 1 : 0, simpleMode() ? 1 : 0].join("~");
}

/** Assinatura de um bloco: muda quando qualquer coisa que ele desenha muda. */
function blockSig(b, gsig) {
  let s = gsig + "|" + b.type + b.start + ":" + b.msgs.length;
  const ids = new Set();
  for (const m of b.msgs) {
    for (const [k, v] of Object.entries(m)) {
      // __i é o índice que a montagem do pedido ao modelo grava: não muda o desenho (antes refazia todos os blocos)
      if (v == null || k === "__i") continue;
      if (typeof v === "string") s += `|${k}${v.length}${v.length > 60 ? v.slice(0, 24) + v.slice(-24) : v}`;
      else if (typeof v !== "object") s += `|${k}=${v}`;
      else if (Array.isArray(v)) s += `|${k}[${v.length}]`;
      else s += `|${k}{${Object.keys(v).length}}`;
    }
    for (const t of m.tool_calls || []) { ids.add(t.id); s += `|${t.id}:${(t.function?.arguments || "").length}`; }
    if (m.tool_call_id) ids.add(m.tool_call_id);
  }
  s += "@" + agentsSig(b);
  // o que você abriu ou fechou dentro dele
  const tag = "-" + b.start;
  for (const set of [S.openTools, S.closedThink]) {
    s += "#";
    for (const k of set) if (ids.has(k) || k.endsWith(tag) || k.includes(tag + "-")) s += k + ",";
  }
  return s;
}

let renderedConv;
let previousTail, conversationMotion;

// Só a troca de conversa e a primeira aparição de um bloco animam. Fragmentos do streaming,
// atualizações de tempo e "Mostrar anteriores" mantêm a posição e a identidade do texto.
function revealChat(box, tail, previous) {
  if (!previous || !box.animate || S.view !== 'chat' || prefersReducedMotion() || document.body.classList.contains('vt-home')) return;
  const easing = 'cubic-bezier(.2,.78,.23,1)';
  if (previous.conv !== renderedConv) {
    conversationMotion?.cancel();
    conversationMotion = window.StudioChat.playMotion(box, [
      { opacity: .18, transform: 'translateY(7px)' },
      { opacity: 1, transform: 'none' },
    ], { duration: 205, easing, id: 'conversation-switch' });
    return;
  }
  if (tail.start == null || tail.start < previous.start) return;
  const added = previous.start !== tail.start || previous.kind !== tail.kind;
  const response = tail.kind === 'ai' && tail.final && (added || !previous.final);
  if (!response && !added) return;
  const el = box.lastElementChild;
  if (!el || el.dataset.kind !== tail.kind) return;
  const target = response ? el.querySelector('[data-chat-bubble="assistant"] .md')
    : tail.kind === 'ai' ? el.querySelector('.ai-head') : ['error', 'notice'].includes(tail.kind) ? el : null;
  window.StudioChat.playMotion(target, [
    { opacity: 0, transform: 'translateY(7px)' },
    { opacity: 1, transform: 'none' },
  ], { duration: response ? 265 : 185, easing, id: response ? 'reply-appear' : 'chat-event' });
}

function drawMessageList(box, items, more) {
  // primeira vez: o que o HTML trouxe sai, a lista passa a ser do Vue
  if (!box._vnode) box.replaceChildren();
  window.StudioChat.renderMessageList(box, { items, more, icons: menuIcons() });
  const tail = items.at(-1);
  if (tail) revealChat(box, tail, previousTail);
  previousTail = { conv: renderedConv, start: tail?.start, kind: tail?.kind, final: !!tail?.final };
}

// itens prontos dos blocos que não mudaram (pela assinatura): o Vue nem redesenha o componente deles
const ITEM_CACHE = new Map();
// blocos que precisam ser refeitos mesmo com a mesma assinatura (ex.: abrir um subagente no meio da conversa)
const ITEM_STALE = new Set();

// O diagnóstico é local. O histórico de execução guarda códigos e nomes,
// nunca uma segunda cópia de argumentos, saídas ou credenciais.
function failureHttpCode(text) {
  return String(text || '').slice(0, 3000).match(/(?:^|\bHTTP(?:\/\d(?:\.\d)?)?\s*|\bstatus\s*[:=]?\s*|\()([45]\d\d)(?=\b)/i)?.[1];
}
function failureKind(m) {
  const text = String(m.content || '').slice(0, 3000);
  if (m.reasoningLoop || m.loop) return 'loop';
  if (m.limit) return 'steps';
  const code = failureHttpCode(text);
  if (/plugin|não tem pedido|has no request/i.test(text)) return 'setup';
  if (code === '401' || /unauthorized|invalid.api.key|chave (?:de api )?inválida|鉴权失败/i.test(text)) return 'auth';
  if (/insufficient_quota|exceeded your current quota|billing|créditos insuficientes|余额不足/i.test(text)) return 'quota';
  if (code === '403' || /forbidden|access denied|permission denied|permissão negada|acesso negado|EACCES|拒绝访问/i.test(text)) return 'access';
  if (/context_length|context (?:window|length)|contexto (?:excedido|cheio)|too many tokens|上下文长度/i.test(text)) return 'context';
  if (/out of memory|\bOOM\b|memória insuficiente|内存不足/i.test(text)) return 'memory';
  if (code === '404' || /ENOENT|not found|não encontrad[oa]|找不到/i.test(text)) return 'missing';
  if (code === '429' || /rate.limit|too many requests|limite de pedidos|请求过多/i.test(text)) return 'rate';
  if (['408','504'].includes(code) || /\bETIMEDOUT\b|time[ -]?out|timed out|tempo (?:limite|esgotado)|超时/i.test(text)) return 'timeout';
  if (['500','502','503'].includes(code) || /\b(?:ECONNRESET|EAI_AGAIN|ECONNREFUSED)\b|failed to fetch|service unavailable|conexão interrompida|temporarily unavailable|网络错误/i.test(text)) return 'network';
  return 'unknown';
}

function failureHint(kind) {
  switch (kind) {
    case 'auth': return L('Falha de autenticação. Confira a chave e o provedor em API externa.');
    case 'quota': return L('Cota esgotada. Confira o saldo do provedor ou escolha outro modelo.');
    case 'access': return L('Acesso negado. Confira a permissão para o recurso solicitado.');
    case 'context': return L('Contexto excedido. Compacte a conversa ou reduza os anexos.');
    case 'memory': return L('Memória insuficiente. Reduza o contexto ou use um modelo menor.');
    case 'missing': return L('Recurso não encontrado. Confira o caminho, a URL ou o modelo solicitado.');
    case 'rate': return L('Limite de pedidos atingido. Aguarde a renovação do limite.');
    case 'timeout': return L('Tempo esgotado. Confira se o serviço concluiu o pedido antes de repetir.');
    case 'network': return L('Serviço indisponível. Verifique a conexão e o servidor antes de tentar novamente.');
    case 'loop': return L('Repetição detectada. Reformule o objetivo ou troque de modelo.');
    case 'steps': return L('Limite de passos atingido. Confira o progresso antes de continuar.');
    case 'setup': return L('Confira a configuração da tarefa e os plugins ativos.');
    default: return L('Causa não identificada. Confira o último passo e a mensagem de erro.');
  }
}

const RETRY_READS = new Set(['read_file', 'list_directory', 'search_files', 'system_status']);
function failureDetails(c, index, live = false) {
  const error = c.messages[index];
  let start = index;
  while (start > 0) {
    const m = c.messages[--start];
    if (m.role === 'user' && !m.note && (!m.hidden || m.sched || m.botManual || m.wake)) break;
  }
  const run = c.messages.slice(start, index);
  const last = run.findLast(m => !m.hidden && !m.note && m.role !== "notice");
  const tool = last?.role === 'tool' && (last.isError || last.status === 'error') ? last.name : '';
  const assistant = run.findLast(m => m.role === 'assistant');
  // Mesmo interrompida, uma ação desconhecida pode já ter produzido efeitos.
  const risky = run.some(m => m.role === 'tool'
    ? (m.source && m.source !== 'builtin') || !RETRY_READS.has(m.name) || m.cps?.length
    : m.tool_calls?.some(t => !RETRY_READS.has(t?.function?.name)));
  return {
    kind: failureKind(error), tool, risky, step: run.filter(m => m.role === 'assistant').length,
    model: assistant?.via || assistant?._fallbackModel || assistant?.perf?.model || (live ? mainApiForChat(c)?.model || convModel(c)?.name || '' : ''),
  };
}

function describeFailure(info) {
  const stage = info.tool ? L('Ferramenta') : info.step ? L('Geração') : L('Preparação');
  return {
    where: [stage, info.step && L('Passo {0}', info.step), info.tool, info.model].filter(Boolean).join(' · '),
    hint: failureHint(info.kind),
    warning: info.risky ? L('Uma ação pode já ter sido executada. Confira o resultado antes de repetir.') : '',
  };
}

/** Erro e aviso viram dados para os componentes Vue (ErrorBlock e NoticeLine). */
function errorItem(b, conv, isLast) {
  const m = b.msgs[0];
  const info = m.failure || failureDetails(conv, b.start);
  const diagnosis = describeFailure(info);
  return {
    diagnosis,
    kind: "error", key: "e" + b.start, start: b.start, text: m.content,
    switchModel: m.reasoningLoop && isLast && !running(conv) ? {
      label: L("Trocar de modelo"), run: () => togglePop('#pop-model', () => ({ ...modelMenu(), focus: true })),
    } : null,
    action: isLast && !running(conv) && !conv.bg ? {
      icon: m.limit || m.loop || m.reasoningLoop ? "play" : "refresh",
      label: m.loop ? L("Continuar mesmo assim") : m.limit || m.reasoningLoop ? L("Continuar") : L("Tentar de novo"),
      run: async () => {
        if (info.risky && !await confirmBox(diagnosis.warning, L('Continuar mesmo assim'), true)) return;
        if (cur()?.id !== conv.id || running(conv) || conv.bg || conv.messages.at(-1) !== m) return;
        conv.messages.splice(b.start, 1);
        runAgent(conv);
      },
    } : null,
  };
}

function noticeItem(b, conv) {
  const nm = b.msgs[0];
  const item = { kind: "notice", key: "n" + b.start, start: b.start, icon: nm.icon || (nm.skill ? "sparkles" : "arrowUp"), text: nm.content, actions: [], note: "" };
  if (nm.research) {
    const r = nm.research;
    item.research = {
      active: r.stage !== 'done',
      status: r.stage === 'search' ? L('Pesquisando {0}', r.current) : r.stage === 'read' ? L('Lendo {0}', r.current) : nm.content,
      count: L('{0} resultados · {1} fontes', r.found, r.sources.length),
      summary: L('{0} caracteres analisados · {1} selecionados', r.analyzed.toLocaleString(LOCALE), r.kept.toLocaleString(LOCALE)),
      warning: r.conflicts.length ? L('Confira as diferenças entre fontes sobre {0}.', r.conflicts.join(', ')) : '',
      web: webData('web_search', { data: { results: r.sources.filter(s => researchUrl(s.url)) } }),
    };
  }
  if (nm.skill) {
    const draft = conv.skillDraft;
    item.actions.push({ label: L("Revisar"), run: () => { if (draft) editSkill(null, draft); } });
    if (draft?.verified) item.actions.push({ label: L("Ativar"), primary: true, run: async () => {
      try {
        await api('/api/skills/save', { name: draft.name, description: draft.description, body: draft.body, triggers: (draft.triggers || routeCues(draft)).join(', ') });
        toast(L('Habilidade criada: {0}', draft.name));
        conv.skillDraft = null; nm.skill = false; nm.content = L('Habilidade criada: {0}', draft.name);
        saveConvs(); scheduleRender(); renderSkillsPage?.();
      } catch (er) { toast(er.message, 'err'); }
    } });
    else item.note = L("Revise este rascunho antes de ativar.");
    item.actions.push({ label: L("Descartar"), run: () => { conv.skillDraft = null; nm.skill = false; nm.content = L('Sugestão de habilidade descartada.'); saveConvs(); scheduleRender(); } });
  } else if (nm.skillGenerationFailed) item.actions.push({ label: L("Gerar habilidade novamente"), run: () => skillFromConv(conv) });
  return item;
}

function compactItem(conv) {
  return {
    kind: "mark", key: "compact",
    text: L("Conversa compactada{0}: {1} foi resumido para o modelo",
      conv.compactions > 1 ? L(" {0} vezes", conv.compactions) : "",
      conv.compactHead ? L("o trecho entre o primeiro pedido e aqui") : L("o que vem antes daqui")),
    see: L("ver resumo"), html: md(conv.summary || ""),
  };
}

/** A última resposta que está na lista (pode haver um erro ou aviso depois dela). */
const lastAiTurn = (box) => [...box.querySelectorAll(':scope > [data-kind="ai"]')].at(-1);

let chatLocaleDirty = false;
function renderMessages() {
  if (chatLocaleDirty) {
    if (S.view !== 'chat') return;
    ITEM_CACHE.clear();
    chatLocaleDirty = false;
  }
  const box = $("#messages");

  if (!box) return; 

  const conv = cur();

  // redesenho completo só vai para o fim ao trocar de conversa (ou se você já estava no fim): antes ele sempre
  // descia, e qualquer evento (aprovação, fim da resposta, configuração) tirava você do ponto em que estava lendo
  const switched = renderedConv !== (conv && conv.id);
  renderedConv = conv && conv.id;
  if (switched) { followBottom = true; ITEM_CACHE.clear(); if (typeof navConvChanged === "function") navConvChanged(); }
  const stick = switched || pinned();
  const anchor = stick ? null : captureAnchor();

  if (!conv || !conv.messages.length) {
    drawMessageList(box, [homeWelcome()], null);
    drawChatHistory(conv, []);
    coordTick();
    drawActivitySoon();
    return;
  }

  const all = blocksOf(conv, typeof liveMessages === "function" ? liveMessages(conv) : conv.messages);
  drawChatHistory(conv, all);
  // conversa longa: só os últimos blocos ficam no documento (os de cima entram pelo botão "anteriores")
  const shown = Math.min(all.length, MSG_WINDOW.get(conv.id) || MSG_PAGE);
  const blocks = all.slice(all.length - shown);
  const hidden = all.length - blocks.length;

  const more = hidden ? {
    label: L("Mostrar {0} anteriores", Math.min(hidden, MSG_PAGE)),
    allLabel: hidden > MSG_PAGE ? L("todas ({0})", hidden) : "",
    showMore: () => {
      // mantém o que estava na tela no mesmo lugar depois de pôr os de cima
      const before = box.scrollHeight - box.scrollTop;
      MSG_WINDOW.set(conv.id, shown + MSG_PAGE);
      renderMessages();
      box.scrollTop = box.scrollHeight - before;
    },
    showAll: () => { MSG_WINDOW.set(conv.id, all.length); renderMessages(); box.scrollTop = 0; },
  } : null;

  // rolagem interna do raciocínio da última resposta: no fim, segue o texto; mais acima, fica onde está
  const lastAi = lastAiTurn(box);
  const inner = new Map(lastAi ? $$(".think-body", lastAi).map((e) => [e.dataset.key, e.scrollHeight - e.scrollTop - e.clientHeight < 24]) : []);

  const gsig = globalSig(conv);
  const items = [];
  const cut = conv.compactCut || 0;
  let marked = false;
  blocks.forEach((b, i) => {
    if (cut && !marked && b.start >= cut) {
      marked = true;
      items.push(compactItem(conv));
    }
    const isLast = i === blocks.length - 1;
    if (b.type === "error") { items.push(errorItem(b, conv, isLast)); return; }
    if (b.type === "notice") { items.push(noticeItem(b, conv)); return; }
    const id = conv.id + ":" + b.start;
    const sig = isLast || ITEM_STALE.delete(b.start) ? null : blockSig(b, gsig);
    const hit = sig && ITEM_CACHE.get(id);
    if (hit && hit.sig === sig) { items.push(hit.item); return; }
    const item = b.type === "user" ? userItem(b.msgs[0], b.start, conv) : aiItem(b, conv, isLast);
    if (sig) ITEM_CACHE.set(id, { sig, item }); else ITEM_CACHE.delete(id);
    items.push(item);
  });

  drawMessageList(box, items, more);
  if (ITEM_CACHE.size > 400) ITEM_CACHE.clear();
  if (typeof AGENTS_TICK !== "undefined") AGENTS_TICK.n++;

  const tail = lastAiTurn(box);
  if (tail) for (const e of $$(".think-body", tail)) if (inner.get(e.dataset.key) !== false) e.scrollTop = e.scrollHeight;

  if (switched) toBottom();
  else if (stick) followStream();
  else { restoreAnchor(anchor); scrollAnchor = captureAnchor(); drawToEnd(); }
  watchSizes();
  coordTick();
  markVisibleHistory();

  window.StudioChat.afterChatUpdate(() => {
    if (cur() !== conv) return;
    if (pinned()) followStream();
    else { restoreAnchor(scrollAnchor); scrollAnchor = captureAnchor(); drawToEnd(); }
    markVisibleHistory();
  });

  drawActivitySoon();
}

/* ------------------------------------------------------------ modo simples
   Para quem só quer perguntar: o CSS (.simple) esconde seletores, ferramentas concluídas, raciocínio e detalhes;
   aprovações, perguntas e prévias continuam. ?simples=1 / ?simples=0 no endereço liga e desliga. */
function simpleMode() { return S.settings.simple === true; }
function applySimple() {
  try {
    const q = new URLSearchParams(location.search).get('simples') ?? new URLSearchParams(location.search).get('simple');
    if (q === '1' || q === '0') { S.settings.simple = q === '1'; store.set('settings', S.settings); }
  } catch { /* sem endereço */ }
  document.documentElement.classList.toggle('simple', simpleMode());
  if (typeof renderMessages === 'function' && S.view === 'chat') renderMessages(true);
  renderHomeExtras();
}

function homeWelcome() {
  const simple = simpleMode();
  const starters = simple ? [
    ['mail', L('Escreva um e-mail educado pedindo para remarcar uma reunião para a semana que vem')],
    ['sparkles', L('Explique de um jeito simples, como se eu tivesse 12 anos: o que é inflação?')],
    ['list', L('Me ajude a montar uma lista de compras para uma semana de almoços saudáveis')],
    ['edit', L('Corrija o português deste texto e deixe mais claro: ')],
  ].map(([icon, text]) => ({ icon, text })) : null;
  return {
    key: 'empty', kind: 'empty', starters, use: setEditorText,
    title: simple ? L('Pergunte o que quiser') : L('O que vamos fazer hoje?'),
    description: simple
      ? L('Escreva do jeito que você falaria com uma pessoa. Se quiser, toque no microfone e fale.')
      : '',
  };
}

/** Ideias por tipo de trabalho, embaixo da caixa da tela inicial. Tocar num tipo mostra exemplos; tocar num exemplo
    põe o texto na caixa (para ajustar antes de mandar). */
const HOME_CATS = () => [
  ['globe', L('Sites'), [L('Crie um site de uma página para a minha padaria, com cardápio, horário e mapa'), L('Faça uma página interativa que explica o sistema solar'), L('Monte um portfólio simples com 6 projetos em grade')]],
  ['file', L('Documentos'), [L('Escreva um contrato simples de prestação de serviço'), L('Resuma este PDF em 10 tópicos: '), L('Monte um currículo com estas informações: ')]],
  ['table', L('Planilhas e dados'), [L('Analise esta planilha e me diga os 5 pontos mais importantes'), L('Crie uma planilha de controle de gastos do mês'), L('Faça um gráfico das vendas por mês deste arquivo')]],
  ['search', L('Pesquisa'), [L('Pesquise os melhores notebooks até R$ 5 mil e compare numa tabela'), L('Resuma as notícias de hoje sobre inteligência artificial, com as fontes'), L('Explique, com fontes, o que mudou no imposto de renda este ano')]],
  ['code', L('Código'), [L('Crie um script Python que renomeia fotos pela data'), L('Encontre e corrija o erro deste projeto'), L('Explique o que este código faz, parte por parte')]],
  ['image', L('Imagens'), [L('Deixe esta foto em preto e branco e corte quadrada'), L('Crie uma imagem de um gato astronauta em aquarela'), L('Junte estas duas imagens lado a lado')]],
  ...(typeof videosOn === 'function' && videosOn() ? [['film', L('Vídeos'), [L('Faça um vídeo de 30 segundos explicando o que é energia solar'), L('Crie a abertura animada do meu canal com o nome '), L('Transforme este roteiro num vídeo com legendas: ')]]] : []),
  ['bot', L('Robôs'), null],
];

let chatHome;
function initChatHome() {
  chatHome = window.StudioChat.mountChatHome($('#home-extras'), {
    thinkIndex: THINK_LEN_OPTIONS.findIndex(([key]) => key === thinkLen()),
    icons: menuIcons(), reasoning: thinkLengthBlock('home'),
    labels: liveLabels(() => ({ back: L('Voltar'), more: L('Mais'), categories: L('Sugestões') })),
    actions: {
      toggleWorkspace: () => togglePop('#pop-ws-home', wsMenu),
      closeMenu, scrollMotion, use: setEditorText,
      editing: () => document.activeElement === editor(),
      openBots: () => { setView('bots'); botNewDialog(); },
    },
  });
}

function renderHomeExtras() {
  if (!chatHome) return;
  const c = cur();
  if (c?.messages?.length || simpleMode()) {
    if (menuIsOpen('pop-ws-home')) closePops();
    chatHome.data = null;
    return;
  }
  const path = S.ws.path || '';
  const cloud = !!S.info?.cloud;
  chatHome.data = {
    path, folder: projectOf(c)?.name || (!usesConversationWorkspace(c) && basename(path)) || L('Escolher pasta'),
    location: cloud ? L('Nuvem') : L('Local'), locationIcon: cloud ? 'cloud' : 'monitor',
    locationTitle: cloud ? L('Rodando na nuvem') : L('Rodando no seu computador'),
    categories: HOME_CATS().map(([icon, name, examples]) => ({ icon, name, examples })),
  };
}

/** Frases enquanto o modelo pensa (ThinkStep troca a cada 4 s; depois de 40 s alterna as duas últimas). */
const THINK_PHRASES = () => [L('Pensando...'), L('Entendendo o pedido...'), L('Organizando as ideias...'), L('Pesando as opções...'), L('Quase lá...'), L('Só mais um pouco...')];

/** Linha do cartão de um agente (agent_spawn): estado, o que está fazendo, passos e Abrir. */
const subStepIcon = (st) => svg(st === "running" ? "loader" : st === "queued" ? "clock" : st === "error" ? "alert" : "check", st === "running" ? "spin" : "");
/** Linhas dos trabalhadores de um multi_explore / coord_run (para o cartão da ferramenta e o cartão do grupo). */
function subRows(subs) {
  const stepList = (list) => list.map((st) => ({ status: st.status, icon: subStepIcon(st.status), name: st.name, summary: (st.spec === "paste" ? "🔮 " : st.spec ? "⚡ " : "") + (st.summary || "") }));
  return subs.map((s, i) => {
    const stepsArr = s._sub?.length ? s._sub : s.sub || [];
    // trabalhador que é um agente real (/coordenar): passos e Abrir vêm da conversa dele
    const real = s.conv ? agentCardRow(s.conv) : null;
    return {
      key: i + ":" + s.task, status: s.status, icon: subStepIcon(s.status), task: s.task,
      sub: s.status === "queued" ? L("na fila") : real && s.status === "running" ? real.sub : s._sub?.[s._sub.length - 1]?.summary || "",
      stepText: real ? real.stepText : s.status === "running" && s.steps ? L("passo {0}", s.steps) : s.perf?.length ? fmtMs(s.perf.reduce((t, p) => t + p.ms, 0)) : "",
      runOn: s.runOn ? runOnData(s) : null,
      perf: s.perf?.length ? perfData(s.perf, s) : null,
      steps: real ? real.steps : stepList(stepsArr), open: !!s._open, toggle: (on) => { s._open = on; },
      ...(real ? { openConv: real.openConv, openLabel: real.openLabel, openTitle: real.openTitle, asking: real.asking } : {}),
    };
  });
}

// A linha do tempo e a faixa flutuante usam a mesma chave e os mesmos dados.
function agentGroupCards(conv, assistants, results, extraIds = []) {
  const cards = [];
  // Consultas posteriores (agent_wait, agent_send, agent_stop) não criam outro cartão.
  const seen = new Set();
  if ([...results.values()].some(m => m.agents?.length)) {
    for (const m of conv.messages) {
      if (m.role !== "tool" || m.hidden) continue;
      if (results.has(m.tool_call_id)) break;
      for (const id of m.agents || []) seen.add(id);
      for (const sub of m.subs || []) if (sub.conv) seen.add(sub.conv);
    }
  }
  const dot = (st) => (st === "ok" ? "ok" : st === "running" ? "running" : st === "queued" || st === "pending" ? "queued" : "error");
  const make = (callId, title, kind, rows, t0, t1) => {
    const res = results.get(callId);
    const asking = res?.status === "approval" || !!res?.asks?.length || rows.some(r => r.asking);
    const errors = rows.filter(r => r.status === "error").length || (res?.status === "error" || res?.isError ? 1 : 0);
    const live = asking || rows.some(r => ["running", "queued", "pending"].includes(r.status));
    const done = rows.filter((r) => r.status === "ok").length;
    const nowRow = rows.find((r) => r.asking) || rows.find((r) => r.status === "running");
    cards.push({
      single: rows.length === 1 && !!rows[0].openConv,
      key: JSON.stringify([conv.id, callId]), callId, title, kind, live, phase: res?.phase,
      details: L("Detalhes"), errors, error: errors === 1 ? L("1 erro") : errors ? L("{0} erros", errors) : "",
      t0: t0 || 0, t1: live ? 0 : t1 || 0, duration: t1 && t0 && t1 >= t0 ? fmtMs(t1 - t0) : res?.ms ? fmtMs(res.ms) : "", formatTime: fmtMs,
      asking: asking ? L("esperando sua aprovação") : "",
      now: nowRow ? nowRow.task + (nowRow.sub ? " · " + nowRow.sub : "") : "",
      count: rows.length === 1 ? L("1 agente") : L("{0} agentes", rows.length),
      dots: rows.map((r) => ({ key: r.key, status: dot(r.status), title: r.task + " · " + (r.sub || "") })),
      progress: L("{0} de {1} concluídos", done, rows.length),
      rows,
    });
  };
  for (const m of assistants) for (const tc of m.tool_calls || []) {
    const name = tc.function?.name || "";
    const res = results.get(tc.id);
    if (!res) continue;
    if ((name === "coord_run" || name === "multi_explore") && res.subs?.length) {
      for (const sub of res.subs) if (sub.conv) seen.add(sub.conv);
      const t0 = res._t0 || Math.min(...res.subs.map((s) => s.t0 || Infinity));
      const title = name === "coord_run" ? clipText(String(conv.coord?.text || "").split("\n")[0], 80) || L("Coordenação") : L("Pesquisa em paralelo");
      make(tc.id, title, name === "coord_run" ? L("Fluxo de trabalho") : L("Exploradores"), subRows(res.subs), Number.isFinite(t0) ? t0 : 0, res.ms && Number.isFinite(t0) ? t0 + res.ms : 0);
    } else if (res.agents?.length) {
      addAgents(tc.id, res.agents);
    }
  }
  if (extraIds.length) addAgents(null, extraIds);
  function addAgents(callId, ids) {
    const agentIds = [...new Set(ids)].filter(id => !seen.has(id));
    if (!agentIds.length) return;
    for (const id of agentIds) seen.add(id);
    const convs = agentIds.map(agentConv);
    const rows = agentIds.map((id) => agentCardRow(id));
    const t0 = Math.min(...convs.map((c) => c?.agentOf?.ts || Infinity));
    const t1 = Math.max(...convs.map((c) => c?.agentOf?.finished || 0));
    const names = rows.map((r) => r.task);
    make(callId, names.length === 1 ? names[0] : clipText(names.join(", "), 80), L("Agentes"), rows, Number.isFinite(t0) ? t0 : 0, t1);
  }
  return cards;
}

/** Grupos de agentes ao vivo da conversa inteira: ficam presos acima da caixa (o cartão da resposta sobe com a
    rolagem e se perdia). */
function convAgentGroups(conv) {
  const assistants = conv.messages.filter((m) => !m.hidden && m.role === "assistant" && m.tool_calls?.length);
  const results = new Map(conv.messages.filter((m) => !m.hidden && m.role === "tool").map((m) => [m.tool_call_id, m]));
  // agentes da conversa que nenhuma ferramenta mostra (trabalhador lançado por fora, conversa antiga): num cartão
  const shown = new Set();
  for (const m of results.values()) { for (const id of m.agents || []) shown.add(id); for (const x of m.subs || []) if (x.conv) shown.add(x.conv); }
  const extra = (conv.agents || []).map((a) => a.id).filter((id) => !shown.has(id));
  return agentGroupCards(conv, assistants, results, extra).filter((g) => g.live);
}
/** Só o último turno exibe a atividade dos agentes da conversa, inclusive nas retomadas. */
function agentPresence(conv, tools) {
  const ids = new Set((conv.agents || []).map(a => a.id));
  for (const m of tools) {
    for (const id of m.agents || []) ids.add(id);
    for (const s of m.subs || []) if (s.conv) ids.add(s.conv);
  }
  if (!ids.size) return null;
  void AGENTS_TICK.n;
  const rows = [];
  for (const id of ids) {
    const c = agentConv(id);
    if (c?.agentOf?.parent !== conv.id) continue;
    const info = c.agentOf;
    const state = agentState(c);
    if (!AGENT_LIVE.has(state)) {
      if (state === 'done') rows.push({ id, name: info.name, done: true });
      continue;
    }
    const activity = agentActivity(c);
    const waiting = activity.asking;
    const verifying = info.checking || info.review;
    const stage = activity.text;
    rows.push({ id, name: info.name, waiting, verifying, stage, start: info.ts,
      open: () => selectConv(id) });
  }
  const live = rows.filter(r => !r.done);
  const one = live[0];
  const label = live.length > 1 ? L('{0} agentes estão ajudando', live.length)
    : !one ? '' : one.waiting ? L('{0} aguarda sua aprovação', one.name)
    : one.verifying ? L('{0} está verificando a entrega', one.name) : L('{0} está ajudando', one.name);
  return { key: conv.id, live, label, waiting: live.some(r => r.waiting), format: fmtMs, openLabel: L('Abrir a conversa do agente'),
    finished(previous) {
      const done = rows.filter(r => r.done && previous.some(p => p.id === r.id));
      return done.length > 1 ? L('{0} agentes ajudaram nesta tarefa', done.length)
        : done.length ? L('{0} ajudou nesta tarefa', done[0].name) : '';
    } };
}

/** Assinatura para invalidar cartões de agentes no cache de respostas antigas. */
function agentsSig(b) {
  let s = "";
  for (const m of b.msgs) {
    if (m.role !== "tool") continue;
    for (const x of m.subs || []) {
      const child = x.conv && agentConv(x.conv);
      s += JSON.stringify([x.status, x.steps, x._sub?.length, x._sub?.at(-1)?.status, child?.messages.length, child?.messages.at(-1)?.status]);
    }
    for (const id of m.agents || []) {
      const c = agentConv(id);
      s += id + agentState(c) + (c ? c.messages.length : 0) + (c?.messages.at(-1)?.status || "") + (c && AGENT_LIVE.has(agentState(c)) ? agentActivity(c).text : "") + ",";
    }
  }
  return s;
}

// Consultar apenas a rodada atual. Um agente persistente pode ter ferramentas de pedidos anteriores.
function agentActivity(c) {
  void AGENTS_TICK.n;
  const st = agentState(c);
  if (!AGENT_LIVE.has(st)) return { text: st === 'done' ? L("concluído") : st === 'stopped' ? L("parado") : L("deu erro") };
  const ms = c.messages;
  const job = c.bg && BG.jobs.get(c.id);
  const progress = job?.state === 'running' && job.progress !== L('Começando') ? job.progress : '';
  const tail = ms.slice(-80);
  const recent = tail.slice(tail.findLastIndex(m => m.role === 'user' && !m.hidden) + 1);
  const tools = recent.filter(m => m.role === 'tool');
  if (tools.some(m => m.status === 'approval') || S.waiting.has(c.id) || S.planWaits.has(c.id))
    return { text: L("esperando sua aprovação"), asking: true };
  if (st === 'queued' && !progress) return { text: L("na fila") };
  if (tools.some(m => m.status === 'question')) return { text: L('Esperando a sua resposta'), asking: true };
  const active = tools.findLast(m => ['running', 'audit', 'pending'].includes(m.status));
  const last = recent.at(-1);
  const call = active ? recent.findLast(m => m.tool_calls?.some(t => t.id === active.tool_call_id))?.tool_calls.find(t => t.id === active.tool_call_id)
    : last?.role === 'assistant' ? last.tool_calls?.at(-1) : null;
  const name = active?.name || call?.function?.name;
  if (name) {
    const summary = call && cleanSummary(name, toolSummary(name, parseArgs(call.function.arguments) || {}));
    const verb = name === 'agent_wait' ? L('Aguardando agentes') : BG_VERBS[name] ? L(BG_VERBS[name]) : name;
    const short = name === 'read_file' ? L('Lendo') : FILE_MUT.has(name) ? L('Editando')
      : name === 'run_command' ? L('Executando') : name === 'agent_wait' ? L('Aguardando') : '';
    return { text: [verb, summary].filter(Boolean).join(' · '), short };
  }
  if (c.agentOf.checking || c.agentOf.review) return { text: L('Verificando a entrega') };
  if (progress) return { text: progress };
  if (last?.role === 'assistant') return { text: last.content ? L('Escrevendo a resposta') : L('Pensando') };
  const todo = c.todosAt >= c.agentOf.ts && c.todos?.find(t => t.status === 'in_progress');
  return { text: todo?.text || (tools.length ? L('Pensando no próximo passo') : L('Aguardando resposta do modelo')) };
}

function agentCardRow(id) {
  const c = agentConv(id);
  const st = agentState(c);
  const status = st === "running" ? "running" : st === "queued" ? "queued" : st === "done" ? "ok" : st === "stopped" ? "stopped" : "error";
  const icon = svg(status === "running" ? "loader" : status === "queued" ? "clock" : status === "stopped" ? "stop" : status === "error" ? "alert" : "check", status === "running" ? "spin" : "");
  const name = c?.agentOf?.name || id;
  if (!c) return { key: id, status: "error", icon, task: name, sub: L("a conversa do agente foi apagada"), stepText: "", steps: [], open: false, toggle() {} };
  const calls = new Map();
  for (const m of c.messages) if (m.role === "assistant") for (const tc of m.tool_calls || []) calls.set(tc.id, tc);
  const tools = c.messages.filter((m) => m.role === "tool");
  const steps = tools.slice(-12).map((m) => {
    const tc = calls.get(m.tool_call_id);
    const s = m.status === "approval" ? "queued" : m.status === "running" ? "running" : m.status === "error" || m.isError ? "error" : "ok";
    return { status: s, icon: svg(s === "running" ? "loader" : s === "queued" ? "clock" : s === "error" ? "alert" : "check", s === "running" ? "spin" : ""), name: m.name || tc?.function?.name || "", summary: tc ? toolSummary(m.name || tc.function.name, parseArgs(tc.function.arguments) || {}) : "" };
  });
  const activity = agentActivity(c);
  const asking = !!activity.asking;
  const sub = activity.text;
  return {
    key: id, status, icon, task: name, sub, stepText: tools.length === 1 ? L("1 passo") : tools.length ? L("{0} passos", tools.length) : "",
    steps, open: !!c.agentOf?._open, toggle: (on) => { c.agentOf._open = on; },
    openLabel: L("Abrir"), openTitle: L("Abrir a conversa do agente"), openConv: () => selectConv(id), asking,
    proof: agentProofView(c, st === "done" ? agentResultOf(c) : null),
  };
}

function fmtStamp(t) {
  if (!t) return "";

  const d = new Date(t);

  const p = (n) => String(n).padStart(2, "0");

  const hm = `${p(d.getHours())}:${p(d.getMinutes())}`;
  // hoje: só a hora; ontem/amanhã por extenso; no mesmo ano sem o ano
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(new Date())) / 86400000);
  if (diff === 0) return hm;
  if (diff === -1) return L("ontem {0}", hm);
  if (diff === 1) return L("amanhã {0}", hm);
  if (d.getFullYear() === new Date().getFullYear()) return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${hm}`;
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${hm}`;
}

/** Quanto falta para a primeira palavra: o llama-server conta o prompt lido (return_progress). */

function promptProgress(msg) {
  const p = msg?._pp;

  if (!p || !(p.total > p.cache)) return null;

  const done = Math.max(0, p.processed - p.cache);
  const all = p.total - p.cache;

  const frac = Math.min(1, done / all);

  const rate = p.time_ms > 300 && done > 0 ? done / p.time_ms : 0; // tokens por ms

  const left = rate && frac < 1 ? Math.ceil((all - done) / rate / 1000) : 0;

  return { frac, done, all, left, cached: p.cache };
}

function fmtLeft(s) {
  return s >= 90 ? L("~{0} min", Math.round(s / 60)) : L("~{0}s", s);
}

/** A espera pela primeira palavra, para o WaitProgress (Vue): sem números (barra indeterminada) ou a leitura do contexto. */
function waitData(msg) {
  const pp = promptProgress(msg);
  const secs = msg?._t0 ? Math.floor((Date.now() - msg._t0) / 1000) : 0;
  waitTicker();
  if (!pp) {
    return {
      pct: null,
      text: (msg?._retry ? msg._retry : msg?._pp ? L("Contexto já estava pronto; começando a responder") : L("Preparando a resposta")) + (secs >= 2 ? L(" · {0}s", secs) : ""),
    };
  }
  const pct = Math.round(pp.frac * 100);
  const text = pp.frac >= 1
    ? L("Contexto lido; começando a responder")
    : L("Lendo o contexto: {0} de {1} tokens · {2}%{3}", pp.done.toLocaleString(LOCALE), pp.all.toLocaleString(LOCALE), pct,
      pp.left ? L(" · faltam ") + fmtLeft(pp.left) : secs >= 2 ? L(" · {0}s", secs) : "");
  // releitura grande: diz por quê (o cache só vale até onde o pedido é igual ao anterior)
  const big = pp.all > Math.max(2000, (pp.all + pp.cached) * 0.3);
  return {
    pct: Math.min(100, pct), text,
    why: big && pp.frac < 1 && msg._why ? L("Relendo porque {0}.", msg._why) : "",
    title: pp.cached ? L("{0} tokens já estavam no cache e não precisam ser lidos de novo.", pp.cached.toLocaleString(LOCALE)) : L("Nada veio do cache: o pedido inteiro é lido."),
  };
}

/* sem atualização do servidor por um tempo (modelo pensando no prompt), o relógio continua andando */

let waitTimer = 0;

function waitTicker() {
  if (waitTimer) return;

  waitTimer = setInterval(() => {
    if (!S.runs.size) {
      clearInterval(waitTimer);
      waitTimer = 0;
      return;
    }

    scheduleRender();
  }, 1000);
}

/** Anel em volta do botão de parar: enche enquanto o llama-server lê o prompt. */

function sendRing() {
  if (!chatComposer) return;

  const c = cur();
  const live = c && running(c);

  const last = live
    ? [...c.messages].reverse().find((m) => m.role === "assistant")
    : null;

  const waiting =
    live &&
    last &&
    !last.content &&
    !last.reasoning &&
    !last.tool_calls?.length;

  const pp = waiting ? promptProgress(last) : null;

  chatComposer.ring = { waiting: !!waiting, indeterminate: !!waiting && !pp };
  chatComposer.progress = pp ? Math.round(pp.frac * 100) + "%" : "0%";
}

/** Onde o subagente rodou: numa API externa (qual, modelo e tokens) ou no modelo local. */

/** Onde o subagente rodou (local ou API), para o RunOnChip (Vue). */
/** Desempenho de um subagente para o cartão: total numa linha e cada passo ao abrir. */
function perfData(perf, owner) {
  const sum = (k) => perf.reduce((t, p) => t + (p[k] || 0), 0);
  const total = sum("ms"), inTok = sum("in"), cached = sum("cached"), out = sum("out");
  const thinkLabel = { on: L("pensando"), eco: L("pouco"), off: L("direto") };
  const cachePct = (c, i) => (i ? Math.round((c / i) * 100) : 0);
  const bits = [
    perf.length === 1 ? L("1 passo") : L("{0} passos", perf.length),
    fmtMs(total),
    perf.length > 1 ? L("{0} por passo", fmtMs(total / perf.length)) : "",
    inTok ? L("entrada {0}", fmtK(inTok)) + (cached ? " " + L("({0}% do cache)", cachePct(cached, inTok)) : "") : "",
    out ? L("saída {0}", fmtK(out)) : "",
  ].filter(Boolean);
  return {
    summary: bits.join(" · "),
    open: !!owner?._perfOpen, toggle: (on) => { if (owner) owner._perfOpen = on; },
    labels: { show: L("Ver cada passo"), hide: L("Esconder os passos"), first: L("Tempo até o primeiro sinal"), total: L("Tempo do passo"), tokens: L("Tokens de entrada (do cache) e de saída") },
    rows: perf.map((p, i) => ({
      n: i + 1, think: p.think || "auto", thinkLabel: thinkLabel[p.think] || L("padrão"),
      ttft: p.ttft ? L("1º sinal {0}", fmtMs(p.ttft)) : "",
      ms: fmtMs(p.ms),
      tokens: p.in || p.out ? L("{0} entrada · {1} saída", fmtK(p.in || 0), fmtK(p.out || 0)) + (p.cached ? " · " + L("{0}% do cache", cachePct(p.cached, p.in)) : "") : "",
    })),
  };
}

function runOnData(res) {
  const r = res.runOn;
  if (r.local) return {
    api: false, text: r.fell ? L("local (API falhou)") : L("local"),
    title: r.fell ? L("A API falhou ({0}) e o subagente continuou no modelo local.", res.apiErr || "") : L("Rodou no modelo local, num slot separado da conversa."),
  };
  return {
    api: true, text: `${r.api}${res.apiTokens ? " · " + fmtK(res.apiTokens) : ""}`,
    title: L("Rodou pela API {0} ({1}){2}", r.api, r.model, res.apiTokens ? L(", {0} tokens", res.apiTokens.toLocaleString(LOCALE)) : "")
      + (r.moved ? " " + (r.why === "limit" ? L("Assumiu a tarefa porque {0} estava esperando o limite de pedidos por minuto.", r.moved) : L("Assumiu a tarefa depois que {0} falhou ({1}).", r.moved, res.apiErr || "")) : ""),
    moved: !!r.moved,
  };
}

function userBubblePart(p) {
  if (p.t === "text") return { text: p.v };
  if (p.t === "br") return { text: "\n" };
  const kind = p.kind;
  const label =
    kind === "agent" ? (p.byFocus ? L("Por foco") : p.automatic ? L("Automático") : L("Agente")) :
    kind === "skill"
      ? L("Habilidade")
      : kind === "mcp"
      ? L("Conector")
      : L("Arquivo");

  const text = kind === "file" ? p.name || basename(p.path) : p.name;
  return {
    kind, text, label,
    title: kind === "file" ? p.path : `${label}: ${text}`,
    open: kind === "file" && p.path ? () => api("/api/reveal", { path: p.path, ws: S.ws.path }).catch((e) => toast(e.message, "err")) : null,
  };
}

// Cada envio novo anima uma vez, mesmo que a mensagem volte a montar ao abrir o histórico.
const pendingMessageMotion = new WeakSet();
/** Uma pergunta da conversa como dados para o componente UserTurn. */
function userItem(m, idx, conv) {
  // meta: mostra só o objetivo (ou o que falta, nas rodadas seguintes); as instruções ao modelo ficam a um clique
  const goal = cleanUI() && m.goal ? goalBubble(m) : null;
  const parts = goal ? [] : m.parts?.length ? m.parts.map(userBubblePart) : [{ text: m.content || "" }];
  const images = [];
  for (const r of (m.refs || []).filter(isImgRef)) {
    const data = S.imgData.get(r.path);
    if (data === undefined) loadImg(r.path, wsOf(conv)).then(() => scheduleRender());
    if (data) images.push({ src: data, alt: r.name, title: r.path, open: () => api("/api/reveal", { path: r.path, ws: wsOf(conv) }).catch(() => {}) });
  }
  // imagem descrita por outra API (o modelo da conversa não enxerga)
  const descs = m.imgDesc ? Object.values(m.imgDesc) : [];
  return {
    kind: "user", key: "b" + idx, start: idx, stamp: fmtStamp(m.ts),
    enter: () => pendingMessageMotion.delete(m),
    peer: m.peer ? { title: L("Abrir a conversa que mandou"), label: L("Mensagem da conversa «{0}»", m.peer.title), open: () => selectConv(m.peer.id) } : null,
    images,
    desc: descs.length ? {
      title: descs.map((d) => d.text || d.err).join("\n\n---\n\n"),
      text: descs.some((d) => d.err) && !descs.some((d) => d.text)
        ? L("{0} não conseguiu descrever a imagem", descs[0].by)
        : L("Imagem descrita por {0} para o modelo da conversa", descs.find((d) => d.text)?.by || ""),
    } : null,
    bubble: { goal, parts },
    auto: autoChipData(conv, m),
    actions: userMessageActions(m, idx, conv),
  };
}

function messageAction(id, icon, text, run, options) {
  return { id, icon: svg(icon), text, run, ...options };
}

function userMessageActions(m, idx, conv) {
  const edit = messageAction('edit', 'edit', L('Editar'), () => editFrom(conv, idx));
  const actions = [
    messageAction('copy', 'copy', L('Copiar'), () => navigator.clipboard.writeText(m.content || '').then(() => toast(L('Copiado')))),
    edit,
    messageAction('save', 'bookmark', L('Salvar como prompt'), () => editPrompt({ id: '', title: '', text: m.content || '' }), {
      title: L('Guarda este texto para usar de novo com / no começo da mensagem'),
    }),
  ];
  if (conv.messages.slice(idx + 1).some((x) => x.role === 'tool' && x.cps?.length && !x.undone)) {
    actions.push(messageAction('rewind', 'history', L('Voltar até aqui'), () => rewindTo(conv, idx), {
      title: L('Desfaz as alterações de arquivo feitas depois desta mensagem e volta a conversa até aqui'),
    }));
  }
  return { actions, mobile: { icon: svg('more'), label: L('Ações da mensagem'), action: edit } };
}

async function rewindTo(conv, idx) {
  if (running(conv)) return;

  const later = conv.messages
    .slice(idx + 1)
    .filter((x) => x.role === "tool" && x.cps?.length && !x.undone);

  const files = new Set(
    later.flatMap((m) => {
      const a = parseArgs(
        conv.messages
          .find((x) => x.tool_calls?.some((t) => t.id === m.tool_call_id))
          ?.tool_calls.find((t) => t.id === m.tool_call_id)?.function.arguments
      );
      return a?.path ? [a.path] : [];
    })
  );

  const cmds = conv.messages
    .slice(idx + 1)
    .some(
      (x) =>
        x.role === "tool" &&
        ["run_command", "execute_code"].includes(x.name) &&
        x.status === "ok"
    );

  const ok = await confirmBox(
    L(
      "Desfazer {0} em {1} feitas depois desta mensagem e voltar a conversa até aqui? A mensagem volta para a caixa de texto.",
      later.length === 1
        ? L("a alteração")
        : L("as {0} alterações", later.length),
      files.size === 1 ? L("arquivo") : L("{0} arquivos", files.size || "")
    ) + (cmds ? L(" Comandos e códigos executados não são desfeitos.") : ""),
    L("Voltar até aqui"),
    true
  );

  if (!ok) return;

  try {
    const r = await undoTools(conv, later);

    if (r.errors.length) {
      toast(
        L("Alguns arquivos não voltaram: ") +
          r.errors
            .map((x) => `${basename(String(x.path))} (${x.error})`)
            .join("; ")
      );
      renderMessages();
      return;
    }

    toast(
      `${r.done.length} ${
        r.done.length === 1
          ? L("alteração desfeita")
          : L("alterações desfeitas")
      }`
    );
  } catch (e) {
    toast(L("Erro: ") + e.message);
    return;
  }

  editFrom(conv, idx);
}

function editFrom(conv, idx) {
  if (running(conv)) return;
  // corrigiu o agente (ou o rumo da conversa): sinal de nível
  api("/api/nivel/sinal", { sinal: "correcao" }).catch(() => {});

  const m = conv.messages[idx];

  conv.messages.splice(idx);

  loadEditorParts(m.parts || [{ t: "text", v: m.content || "" }]);

  saveConvs();
  renderChat();
  focusEditor(true);
}

function describeAssistantCode(block) {
  const content = block.querySelector(':scope > pre > code');
  if (!content) return null;
  const language = block.querySelector(':scope > .code-head > .code-lang');
  const previewBox = block.querySelector(':scope > .html-prev');
  const id = block.dataset.code;
  const text = content.textContent;
  const expandable = block.classList.contains('collapsed') || block.classList.contains('expanded');
  const lang = previewBox?.dataset.lang;
  const live = block.classList.contains('live');
  const preview = previewBox ? {
    lang,
    shown: prevShows(id, text, lang),
    // diagrama ainda chegando: desenha quando o bloco terminar, sem piscar a cada pedaço
    page: prevPage({ key: id, lang, doc: () => prevDoc(text, lang), wait: live && lang === 'mermaid' ? L('O diagrama aparece quando a resposta terminar.') : '' }),
    setView: (on) => {
      (on ? PREV.view : PREV.code).add(id);
      (on ? PREV.code : PREV.view).delete(id);
      mdCache.clear(); // o HTML dos blocos sai do cache já com o modo escolhido
    },
    run: (act) => (act === 'full' ? prevFull(prevDoc(text, lang)) : prevTab(prevDoc(text, lang))),
    view: L('Visualizar'), code: L('Código'),
    tools: [
      { id: 'pick', icon: svg('chat'), label: L('Comentar um elemento') },
      { id: 'full', icon: svg('expand'), label: L('Tela cheia') },
      { id: 'tab', icon: svg('external'), label: L('Abrir numa aba') },
    ],
  } : null;
  return {
    id, text, live, preview, expandable, collapsed: expandable && !CODE_OPEN.has(id),
    highlighted: live ? '' : content.innerHTML,
    language: language?.textContent, languageColor: language?.style.getPropertyValue('--lang'),
    lines: block.querySelector(':scope > .code-head > .code-lines')?.textContent,
    copyIcon: svg('copy'), copy: L('Copiar'), copied: L('Copiado'), showAll: L('Mostrar tudo'),
    copyError: (error) => toast(error.message, 'err'), expand: () => CODE_OPEN.add(id),
  };
}

/** Dados reativos do turno do assistente. */
function aiItem(b, conv, isLast) {
  // rodando aqui, ou em outro lugar (executor no PC ou na nuvem) com o texto chegando ao vivo
  const live = isLast && (running(conv) || (typeof remoteLive === "function" && !!remoteLive(conv)));

  const results = new Map(
    b.msgs.filter((m) => m.role === "tool").map((m) => [m.tool_call_id, m])
  );

  const assistants = b.msgs.filter((m) => m.role === "assistant");

  const last = assistants[assistants.length - 1];

  const toolMsgs = b.msgs.filter((m) => m.role === "tool");

  const toolCount = assistants.reduce(
    (n, m) => n + (m.tool_calls?.length || 0),
    0
  );

  const reads = toolMsgs.filter((m) =>
    ["read_file", "list_directory", "search_files", "read_skill_file"].includes(
      m.name
    )
  ).length;

  const writes = toolMsgs.filter(
    (m) =>
      ["write_file", "edit_file", "create_directory"].includes(m.name) &&
      m.status === "ok"
  ).length;

  const t0 = b.msgs[0]?.t0;
  const t1 = last?.t1;

  const aborted = !live && b.aborted;

  let status = null;
  if (!live && t0 && t1 && t1 - t0 > 1500) {
    // monitor: primeiro sinal da primeira resposta do bloco, cortes por limite e repetições
    const f = b.msgs.find((m) => m.role === "assistant" && m.ttft);
    const warnings = [];
    if (b.msgs.some((m) => m.role === "assistant" && m.finish === "length"))
      warnings.push({ icon: "alert", text: L("resposta cortada"), title: L("O modelo bateu no limite de tokens da resposta (ou do contexto): o texto ou a chamada de ferramenta podem ter ficado pela metade. Aumente o máximo de tokens ou compacte a conversa.") });
    if (b.msgs.some((m) => m.looped)) warnings.push({ icon: "refresh", text: L("repetição cortada"), title: L("O raciocínio repetiu o mesmo trecho e o studio cortou.") });
    status = {
      durationLabel: L("Duração"), duration: fmtMs(t1 - t0),
      tps: last?.tps ? `${last.tps.toFixed(1)} tok/s` : "",
      first: f ? { title: L("Tempo até o primeiro sinal do modelo"), text: L("1º sinal {0}", fmtMs(f.ttft)) } : null,
      warnings, cache: cacheData(b),
    };
  }

  // linha do tempo: raciocínio, falas intermediárias e ferramentas num trilho só;

  // o texto final (depois da última ferramenta) fica fora, como a resposta.

  const steps = [];

  const groups = agentGroupCards(conv, assistants, results);
  const byCall = new Map(groups.map(g => [g.callId, g]));
  let finalResponse = null;

  const DONE = new Set(["ok", "error", "denied", "skipped"]);
  assistants.forEach((m, ai) => {
    // mensagem anterior, com todas as ferramentas concluídas: os passos dela não mudam mais; os mesmos objetos
    // voltam e o Vue nem redesenha esses passos
    let sig = null;
    if (m !== last) {
      const tcs = m.tool_calls || [];
      const done = tcs.every((tc) => { const r = results.get(tc.id); return r && DONE.has(r.status || (r.isError ? "error" : "ok")); });
      if (done && !tcs.some(tc => byCall.has(tc.id) || results.get(tc.id)?.agents?.length)) {
        sig = [b.start, ai, live ? 1 : 0, (m.content || "").length, (m.reasoning || "").length, S.settings.showThinking ? 1 : 0, S.openTools.size, S.closedThink.size,
          ...tcs.map((tc) => { const r = results.get(tc.id); return tc.id + ":" + (r.content || "").length + ":" + (r.status || "") + ":" + (r.ms ?? ""); })].join("|");
        const f = STEP_CACHE.get(m);
        if (f && f.sig === sig) { steps.push(...f.steps); return; }
      }
    }
    const from = steps.length;
    const sp = splitThink(m.content);

    const think = (m.reasoning || "") + (sp.think || "");

    const thinkingNow =
      live &&
      m === last &&
      !sp.text &&
      !m.tool_calls?.length &&
      (m.reasoning || sp.thinking);

    if (think.trim() && S.settings.showThinking) {
      // a conversa entra na chave: aberto numa conversa não abre o raciocínio na mesma posição de outra
      const key = 'think-' + conv.id + '-' + b.start + '-' + ai;
      steps.push({
        key: "h:" + b.start + ":" + ai, cls: "k-think" + (thinkingNow ? " now" : ""), icon: svg("brain"),
        meta: { kind: "think", now: !!thinkingNow },
        think: {
          key, live: !!thinkingNow, text: think.trim(),
          // fechado (enquanto pensa também): no lugar do texto correndo, frases de progresso; abre só no clique
          open: S.openTools.has(key),
          label: thinkingNow ? L("Pensando...") : L("Raciocínio"),
          phrases: thinkingNow ? THINK_PHRASES() : null, since: m.t0 || 0,
          count: L("{0} palavras", think.trim().split(/\s+/).length),
          toggle: (willOpen) => {
            if (willOpen) {
              S.openTools.add(key); S.closedThink.delete(key);
              if (!thinkingNow) followBottom = false;
            } else { S.openTools.delete(key); S.closedThink.add(key); }
          },
        },
      });
    }

    const isFinal = m === last && !m.tool_calls?.length;

    if (sp.text.trim()) {
      const html = live && m === last ? mdLive(sp.text) : md(sp.text);
      if (isFinal) finalResponse = { html, describeCode: describeAssistantCode };
      else steps.push({
        key: "s:" + b.start + ":" + ai, cls: "k-say", icon: svg("message" in ICONS ? "message" : "chat"),
        meta: { kind: "say", long: sp.text.trim().length >= 60 },
        say: { html, describeCode: describeAssistantCode },
      });
    }

    for (const tc of m.tool_calls || []) {
      const res = results.get(tc.id);
      const t = toolItem(tc, res, live, byCall.get(tc.id));
      const st = "s-" + (t.status || "ok");
      steps.push({
        key: "t:" + (tc.id || b.start + ":" + ai + ":" + steps.length), cls: "k-tool " + st + (/^(explore|multi_explore|coord_run)$/.test(tc.function?.name || "") ? " k-sub" : ""),
        icon: svg(toolIcon(tc.function?.name || "", res?.source || ((tc.function?.name || "").includes("__") ? "mcp" : "builtin"))),
        meta: { kind: "tool", name: tc.function?.name || "", ms: res?.ms, status: st.slice(2), t: res?.t || 0 },
        tool: t,
      });
    }
    if (sig) STEP_CACHE.set(m, { sig, steps: steps.slice(from) });
  });

  const nowLabel =
    live && conv._waitingModel
      ? conv._waitText ||
        L("Esperando o modelo terminar de carregar. A resposta começa sozinha.")
      : live && conv._compacting
      ? L("Compactando a conversa para caber no contexto...")
      : "";

  if (nowLabel) steps.push({ key: "w:now", cls: "k-wait now", icon: svg("loader", "spin"), meta: { kind: "wait" }, text: nowLabel });

  // Indicador de rate limit do NVIDIA NIM

  const rateLimitWait = live && last && last._rateLimitWait && !nowLabel;

  if (rateLimitWait) {
    const waitSec = Math.max(
      0,
      Math.ceil((last._rateLimitWait - Date.now() + (live ? 0 : 1000)) / 1000)
    );

    const waitText =
      waitSec > 0
        ? L("Aguardando rate limit: {0}s", waitSec)
        : L("Rate limit pronto, pode enviar novamente.");

    steps.push({ key: "w:rate", cls: "k-wait now", icon: svg("loader", "spin"), meta: { kind: "wait" }, text: waitText });
  }

  const waiting =
    live &&
    !nowLabel &&
    !finalResponse &&
    (!steps.length ||
      (last &&
        !last.content &&
        !last.reasoning &&
        !last.tool_calls?.length &&
        toolMsgs.length));

  if (waiting) steps.push({ key: "w:progress", cls: "k-wait now", dot: true, meta: { kind: "wait" }, wait: waitData(last) });

  // turno terminado com resposta final: o rastro inteiro vira uma linha ("Trabalhou 2 min · 14 passos · 3
  // arquivos") que abre ao clicar; o que importa (a resposta) fica em destaque
  const openKey = "tl-open-" + b.start;
  const errN = toolMsgs.filter((m) => m.status === "error").length;
  let summary = null;
  let collapsed = false;
  if (!live && toolCount && finalResponse && S.settings.collapseTurns !== false && !S.openTools.has(openKey) && steps.length > 1) {
    const dur = t0 && t1 && t1 - t0 > 1500 ? fmtMs(t1 - t0) : "";
    const bits = [
      dur ? L("Concluído em {0}", dur) : L("Concluído"),
      toolCount === 1 ? L("1 passo") : L("{0} passos", toolCount),
      writes ? (writes === 1 ? L("1 arquivo alterado") : L("{0} arquivos alterados", writes)) : "",
      errN ? (errN === 1 ? L("1 erro") : L("{0} erros", errN)) : "",
    ].filter(Boolean);
    summary = { open: false, err: !!errN, title: L("Ver os passos"), text: bits.join(" · "), toggle: () => { S.openTools.add(openKey); renderMessages(false); } };
    // Mesmo com o rastro recolhido, mantenha os grupos acessíveis uma única vez.
    const agents = steps.filter(step => step.tool?.group);
    steps.length = 0;
    steps.push(...agents);
    // a linha já diz a duração e os arquivos: sem a linha "Duração" (se não tiver aviso) e sem o rodapé
    if (status && !status.warnings.length) status = null;
    collapsed = true;
  } else if (!live && toolCount && finalResponse && S.openTools.has(openKey) && steps.length > 1) {
    summary = { open: true, err: false, title: "", text: L("Recolher os passos"), toggle: () => { S.openTools.delete(openKey); renderMessages(false); } };
  }

  let timeline = null;
  if (steps.length) {
    const key = "tl-all-" + b.start;
    const hideN = !collapsed && !live && !cleanUI() && steps.length > 7 && !S.openTools.has(key) ? steps.length - 4 : 0;
    const shownSteps = hideN ? steps.filter((s, i) => s.tool?.group || i >= hideN) : steps;
    const hidden = steps.length - shownSteps.length;
    timeline = {
      live,
      more: hidden ? { label: L("Mostrar {0} passos anteriores", hidden), run: () => { S.openTools.add(key); renderMessages(); } } : null,
      entries: !collapsed && cleanUI() ? groupSteps(shownSteps, b, live) : shownSteps,
    };
  }

  if (finalResponse) {
    // imagens que a resposta usou (capa das páginas lidas, miniaturas da pesquisa, imagens analisadas): uma
    // miniatura no canto da resposta, como no Claude; clicar abre todas
    const imgs = S.settings.answerThumbs !== false ? turnImages(assistants, results, conv) : [];
    if (imgs.length) finalResponse.thumbnail = {
      src: imgs[0].src, title: imgs.length > 1 ? L('{0} imagens', imgs.length) : imgs[0].title || L('Abrir imagem'),
      more: imgs.length - 1, open: (event) => imgGallery(imgs, 0, event?.currentTarget?.getBoundingClientRect()),
    };
  }

  const interrupted = !live && !assistants.some((m) => m.looped || splitThink(m.content).text.trim() || m.tool_calls?.length);

  // o rastro de ferramentas já mostra cada chamada: o rodapé só aparece quando arquivos mudaram
  const foot = !live && toolCount && writes && !collapsed ? [
    reads ? `${reads} ${reads === 1 ? L("leitura") : L("leituras")}` : "",
    `${writes} ${writes === 1 ? L("alteração de arquivo") : L("alterações de arquivo")}`,
  ].filter(Boolean) : null;

  const finalText = assistants
    .map((m) => splitThink(m.content).text)
    .filter((t) => t.trim())
    .join("\n\n");

  // "digitando" enquanto a resposta chega; "pensando" enquanto o modelo raciocina ou prepara o próximo passo
  // (com uma ferramenta rodando, o cartão dela já mostra o que está acontecendo)
  const toolBusy = live && (last?.tool_calls || []).some((tc) => { const r = results.get(tc.id); return !r || !DONE.has(r.status || (r.isError ? "error" : "ok")); });
  const activity = !live || toolBusy || nowLabel || rateLimitWait ? null
    : finalResponse ? { kind: "typing", label: L("digitando") }
    : { kind: "thinking", label: L("pensando") };
  if (finalResponse && live) finalResponse.live = true;

  return {
    kind: "ai", key: "b" + b.start, start: b.start,
    // o símbolo do studio fica sempre; a personalidade é um selo nele, lido na hora (troca e edição chegam pela reatividade)
    head: { get persona() { return personaBadge(personaOf(conv)); }, name: "Llama", stamp: fmtStamp(t0), activity,
      get helpers() { return isLast ? agentPresence(conv, toolMsgs) : null; } },
    rateLimit: rateLimitWait ? L("Rate limit NIM") : "",
    review: toolMsgs.some(m => !m.undone && !m.isError && (!m.status || m.status === 'ok') &&
      (m.cps?.length || FILE_MUT.has(m.name))) ? {
        label: L('Ver mudanças'),
        run() {
          if (cur()?.id !== conv.id) return;
          if (workspacePanel.inert || workspacePanel.hidden) toggleWs();
          setWsTab('results');
        },
      } : null,
    status, summary, timeline, final: finalResponse,
    interrupted: interrupted ? L("Execução interrompida.") : "",
    foot,
    ab: !live ? abData(conv, b) : null,
    verify: !live ? verifyData(conv, b) : null,
    // sugestões de continuação: só na última resposta, com a conversa parada
    followups: !live && last?.followups?.length && conv.messages.at(-1) === last && !running(conv)
      ? last.followups.map((t) => ({ text: t, title: L("Enviar este pedido"), run: () => useFollowup(conv, t) })) : null,
    actions: !live ? assistantMessageActions(conv, b, last, { isLast, toolCount, finalText }) : null,
  };
}

function assistantMessageActions(conv, b, last, { isLast, toolCount, finalText }) {
  const textAvailable = !!finalText.trim();
  const actions = [messageAction('copy', 'copy', L('Copiar'), () => navigator.clipboard.writeText(finalText).then(() => toast(L('Resposta copiada'))))];
  if (textAvailable && 'speechSynthesis' in window) {
    const speaking = SPEAK.msg === last;
    actions.push(messageAction('speak', speaking ? 'stop' : 'volume' in ICONS ? 'volume' : 'mic',
      speaking ? L('Parar') : L('Ouvir'), () => speakText(finalText, last), {
        title: L('Ler a resposta em voz alta'), pressed: speaking, classes: { on: speaking },
      }));
  }
  if (last && textAvailable) {
    const positive = last.rating === 1, negative = last.rating === -1;
    actions.push({ id: 'ratings', items: [
      messageAction('positive', 'thumbsup' in ICONS ? 'thumbsup' : 'check', '', () => rateMsg(conv, last, 1), {
        title: L('Boa resposta'), label: L('Boa resposta'), pressed: positive, classes: { icon: true, on: positive },
      }),
      messageAction('negative', 'thumbsdown' in ICONS ? 'thumbsdown' : 'x', '', () => rateMsg(conv, last, -1), {
        title: L('Resposta ruim'), label: L('Resposta ruim'), pressed: negative, classes: { icon: true, on: negative, bad: negative },
      }),
    ] });
  }
  actions.push(messageAction('fork', 'branch', L('Ramificar'), () => forkConv(conv, conv.messages.indexOf(b.msgs.at(-1))), {
    title: L('Abre uma conversa nova com tudo até aqui, para seguir por outro caminho sem perder esta'),
  }));
  if (!last?.ab && textAvailable) {
    actions.push(messageAction('compare', 'scale', L('Comparar'), () => abCompare(conv, b, false), {
      title: L('Gera esta resposta com outra API e mostra as duas lado a lado'),
    }));
  }
  if (isLast && planPending(conv, b)) actions.push(messageAction('plan', 'play', L('Executar o plano'), () => runPlan(conv), { classes: 'primary' }));
  if (isLast) {
    actions.push(messageAction('retry', 'refresh', L('Tentar novamente'), () => {
      conv.messages.splice(b.start);
      runAgent(conv);
    }));
    if (toolCount) actions.push(messageAction('tools', 'list', L('Expandir ferramentas'), (e) => {
      S.openTools.add('tl-open-' + b.start);
      for (const m of b.msgs) for (const tc of m.tool_calls || []) S.openTools.add(tc.id);
      renderMessages();
    }));
  }
  return { actions };
}

function shortModel(p) {
  return basename(p).replace(/\.gguf$/i, "");
}

/* ------------------------------------------------------------ cartões de ferramenta */

function parseArgs(s) {
  if (s && typeof s === "object") return s;

  try {
    return JSON.parse(s || "{}");
  } catch {
    return null;
  }
}

const TOOL_ICON = {
  list_directory: "list",
  read_file: "eye",
  write_file: "filePen",
  edit_file: "edit",
  apply_edit: "edit",
  create_directory: "folderPlus",
  search_files: "search",
  web_search: "globe",
  web_fetch: "globe",
  read_skill_file: "book",
  use_skill: "sparkles",
  run_command: "terminal",
  execute_code: "code",
  recall_history: "history",
  search_tools: "search",
  explore: "robot",
  multi_explore: "robots",
  coord_run: "robots",
  update_todos: "list",
  forget: "trash",
  ask_user: "chat",
  search_knowledge: "book",
  memory: "bookmark",
  artifact: "layers",
  schedule: "clock",
  list_chats: "chat",
  send_to_chat: "chat",
  notebook: "book",
};

function toolIcon(name, source) {
  if (source === "mcp") return "plug";

  if (name.startsWith("browser_")) return "globe";

  if (name.startsWith("computer_")) return "monitor";

  return TOOL_ICON[name] || "wrench";
}

function toolSummary(name, args) {
  if (name === "ask_user" && args) return normQuestions(args)[0]?.question || "";
  if (name === "notebook" && args)
    return [
      args.action,
      args.id != null ? "#" + args.id : "",
      args.title || args.query || "",
      args.status || "",
    ]
      .filter(Boolean)
      .join(" ");

  if (!args) return "";
  if (name === "read_file" && Array.isArray(args.paths) && args.paths.length && !args.path)
    return args.paths.length === 1 ? args.paths[0] : L("{0} arquivos: {1}", args.paths.length, args.paths.map((p) => String(p).split(/[\\/]/).pop()).join(", "));

  const pick =
    args.task ||
    args.path ||
    args.file_path ||
    args.url ||
    args.query ||
    args.name ||
    args.command ||
    args.keys ||
    args.text ||
    args.window ||
    args.pattern ||
    args.skill ||
    (args.id != null ? `#${args.id}` : "");

  if (typeof pick === "string") return pick;

  const first = Object.values(args).find((v) => typeof v === "string");

  return first ? first.slice(0, 120) : "";
}

/** Uma chamada de ferramenta como dados para o ToolCard (Vue); o corpo do cartão ainda é DOM. */
/* Imagens nas mensagens (capturas do navegador, analyze_image): cada uma é a imagem inteira em texto e ficava na
   memória a sessão toda, em todas as conversas (as dos agentes também). Depois que o modelo já viu:
   - a mensagem oculta que levou a imagem ao modelo perde a imagem (ela só vai no pedido seguinte a ela);
   - nos cartões de ferramenta, ficam as IMG_KEEP mais recentes da conversa aberta (IMG_KEEP_OTHER nas outras); as
     mais antigas guardam só o caminho do arquivo e voltam do disco quando o cartão aparece. Sem caminho conhecido,
     a imagem fica (não some da conversa). */
const IMG_KEEP = 6, IMG_KEEP_OTHER = 2;
function toolImagePaths(name, args, content) {
  if (name === "analyze_image") return (Array.isArray(args?.paths) && args.paths.length ? args.paths.slice(0, 12) : [args?.path]).map((p) => String(p || "").trim()).filter(Boolean);
  if (name === "browser_screenshot") {
    const one = /(?:Captura salva em|Screenshot saved to) (.+)$/m.exec(String(content || ""));
    return one ? [one[1].trim()] : [];
  }
  return [];
}
function trimConvImages(c, keep) {
  let n = 0;
  const lastA = c.messages.findLastIndex((m) => m.role === "assistant");
  const calls = new Map();
  for (const m of c.messages) if (m.role === "assistant") for (const tc of m.tool_calls || []) calls.set(tc.id, tc);
  let seen = 0;
  for (let i = c.messages.length - 1; i >= 0; i--) {
    const m = c.messages[i];
    if (!m._images?.length) continue;
    if (m.role === "user" && m.hidden) { if (i < lastA) { delete m._images; n++; } continue; }
    if (m.role !== "tool" || m.status === "running" || ++seen <= keep) continue;
    const tc = calls.get(m.tool_call_id);
    const paths = tc ? toolImagePaths(tc.function?.name, parseArgs(tc.function?.arguments) || {}, m.content) : [];
    if (paths.length !== m._images.length) continue;
    m._imgPaths = paths;
    delete m._images;
    n++;
  }
  return n;
}
function trimImagesAll() {
  let n = 0;
  for (const c of S.convs) if (!running(c)) n += trimConvImages(c, c.id === S.curId ? IMG_KEEP : IMG_KEEP_OTHER);
  return n;
}
setInterval(trimImagesAll, 30000);

function toolItem(tc, res, live, group) {
  const name = tc.function?.name || "...";

  const meta = res || {};

  const source = meta.source || (name.includes("__") ? "mcp" : "builtin");

  const args = parseArgs(tc.function?.arguments);

  const status = res
    ? res.status || (res.isError ? "error" : "ok")
    : live
    ? "pending"
    : "error";

  const key = tc.id;

  const open = S.openTools.has(key);

  const cls = "s-" + status + " src-" + source +
    (name === "video_scenes" && res?.subs?.length ? " multi" : "") +
    (res?.asks?.length || status === "question" ? " asking" : "");

  let displayName = name;
  let server = "";

  if (source === "mcp") {
    const i = name.indexOf("__");

    if (i > 0) {
      server = meta.server || name.slice(0, i);
      displayName = name.slice(i + 2);
    }
  }

  const [icon, label] = {
    pending: ["loader", L("preparando")],
    approval: ["alert", L("aguardando você")],
    audit: ["loader", L("auditando")],
    running: ["loader", L("executando")],
    // ⚡: leitura adiantada (rodou enquanto o modelo ainda escrevia a resposta)
    // 🔮: prevista (rodou antes de o modelo pedir); ⚡: adiantada (rodou enquanto ele terminava de escrever)
    ok: ["check", (meta.spec === "paste" ? "🔮 " : meta.spec ? "⚡ " : "") + (meta.ms != null ? fmtMs(meta.ms) : "ok")],
    error: ["alert", res ? L("erro") : L("interrompida")],
    denied: ["ban", L("negada")],
    question: ["chat", L("esperando sua resposta")],
  }[status] || [];
  if (name === "agent_wait" && status === "running") displayName = L("Aguardando agentes");
  else if (name === "ask_user") displayName = L("Pergunta");
  else if (cleanUI() && source !== "mcp") displayName = toolVerb(name) || displayName;

  const head = {
    icon: svg(toolIcon(name, source)), name: displayName, server,
    subTitle: cleanUI() ? toolSummary(name, args) : "",
    sub: name === "ask_user" && res?.askA ? askSummary(res.askA, res) : cleanUI() ? cleanSummary(name, toolSummary(name, args)) : toolSummary(name, args),
    runOn: res?.runOn ? runOnData(res) : null,
    audit: res?.audit?.approve && status !== "approval"
      ? L("Aprovado pelo auditor: ") + res.audit.reason + (res.audit.via ? L(" (via API: {0})", res.audit.via) : "") : "",
    status: { status, label, icon: icon ? svg(icon, icon === 'loader' ? 'spin' : '') : '', startedAt: res?._t0, formatTime: fmtMs },
    chev: svg("chev", "chev"),
  };

  // corpo do cartão (ToolBody): cada parte é um objeto com uma chave só (node, sec, note, audit, approval)
  const body = [];
  const sec = (x) => body.push({ sec: x });
  if (name === "ask_user") { const v = askData(tc, res); if (v) body.push({ key: "ask", ask: v }); }

  if (name === "run_command" && args) {
    sec({ label: args.cwd ? L("Comando (em {0})", args.cwd) : L("Comando"), code: codeHTML(String(args.command || ""), "powershell", { title: L("PowerShell") }) });
  } else if ((name === "execute_code" || name === "browser_eval") && args) {
    sec({ label: L("Código"), code: codeHTML(String(args.code || ""), "javascript", { title: L("JavaScript"), collapse: true }) });
  } else if (name === "explore" && args) {
    sec({ label: L("Tarefa do subagente"), md: md(
      args.task +
        (args.where ? L("\n\n**Começar por:** {0}", args.where) : "") +
        (Array.isArray(args.files) && args.files.length ? L("\n\n**Pode alterar:** {0}", args.files.join(", ")) : "")) });
  } else if (name === "video_edit" && args?.edl?.clips) {
    const e = args.edl;
    sec({ label: L("Lista de edição: {0} · {1} trecho(s){2}", args.name || "", e.clips.length, e.format ? " · " + e.format : ""), md: md(
      e.clips
        .map((c, i) => `**${i + 1}.** ${c.src} ${fmtDur(Number(c.from) || 0)}–${fmtDur(Number(c.to) || 0)}` + [c.layout && c.layout !== "full" ? c.layout + (c.cam ? " + " + c.cam.src : "") : "", c.transition && c.transition !== "cut" ? c.transition : "", c.speed && c.speed !== 1 ? c.speed + "x" : "", c.cutSilences || e.cutSilences ? L("sem pausas") : "", c.texts?.length ? L("{0} texto(s)", c.texts.length) : ""].filter(Boolean).map((x) => " · " + x).join(""))
        .join("\n\n") + (e.captions && e.captions.style !== "none" ? "\n\n" + L("Legenda: {0}", e.captions.style || "tiktok") : "") + (e.music ? "\n\n" + L("Música: {0}", e.music.src) : "")) });
  } else if (name === "video_scenes" && args) {
    const scenes = Array.isArray(args.scenes) ? args.scenes : [];
    const only = Array.isArray(args.only) ? args.only : [];
    sec({ label: L("Roteiro ({0} cenas, {1}s)", scenes.length, scenes.reduce((n, x) => n + (Number(x?.seconds) || 0), 0).toFixed(1).replace(/\.0$/, "")), md: md(
      (args.style ? L("**Estilo:** {0}", args.style) + "\n\n" : "") +
        scenes.map((x, i) => `**${i + 1}. ${x.name}** (${x.seconds}s)${only.length && !only.includes(x.name) ? " · " + L("mantida") : ""}: ${x.description}`).join("\n\n")) });
  } else if (name === "multi_explore" && args) {
    const subs = Array.isArray(args.subtasks) ? args.subtasks : [];
    sec({ label: L("Pesquisa principal ({0} agentes)", subs.length), md: md(
      args.task + (subs.length ? "\n\n" + subs.map((s, i) => `**${i + 1}.** ${s.task}${s.where ? " — " + s.where : ""}`).join("\n\n") : "")) });
  } else if (name === "write_file" && args) {
    sec({ label: L("Conteúdo escrito em {0}", args.path || ""), code: codeHTML(String(args.content ?? ""), ftype(args.path || "").lang, { title: basename(args.path || L("arquivo")), collapse: true }) });
  } else if (name === "edit_file" && args) {
    const pairs = Array.isArray(args.edits) && args.edits.length ? args.edits : [{ old_text: args.old_text, new_text: args.new_text }];
    const byLines = !args.old_text && args.start_line != null && !(Array.isArray(args.edits) && args.edits.length);
    const diff = [];
    pairs.forEach((p, i) => {
      if (i) diff.push({ t: "diff-gap", text: "···" });
      if (!byLines) for (const l of String(p.old_text ?? "").split("\n")) diff.push({ t: "del", text: l || " " });
      for (const l of String(p.new_text ?? "").split("\n")) diff.push({ t: "add", text: l || " " });
    });
    const end = args.end_line ?? args.start_line;
    const where = byLines
      ? end < args.start_line ? L(" (inserido antes da linha {0})", args.start_line) : L(" (linhas {0}{1})", args.start_line, end !== args.start_line ? "–" + end : "")
      : pairs.length > 1 ? L(" ({0} trocas)", pairs.length) : args.replace_all ? L(" (todas as ocorrências)") : "";
    sec({ label: L("Alteração em {0}{1}", args.path || "", where), diff });
  } else if (name !== "ask_user" && args && Object.keys(args).length) {
    const vals = Object.values(args);
    const simple = vals.every((v) => v == null || ["string", "number", "boolean"].includes(typeof v)) && vals.every((v) => String(v).length < 600);
    if (simple) sec({ label: L("Argumentos"), kv: Object.entries(args).map(([k, v]) => [k, String(v)]) });
    else sec({ label: L("Argumentos"), code: codeHTML(JSON.stringify(args, null, 2), "json", { collapse: true }) });
  } else if (!args && tc.function?.arguments) {
    sec({ label: L("Argumentos"), pre: tc.function.arguments });
  }

  const stepIcon = (st) => svg(st === "running" ? "loader" : st === "queued" ? "clock" : st === "error" ? "alert" : "check", st === "running" ? "spin" : "");
  // ⚡ já rodava enquanto o subagente escrevia; 🔮 foi prevista depois do resultado anterior (zona de Testes)
  const stepList = (list) => list.map((st) => ({ status: st.status, icon: stepIcon(st.status), name: st.name, summary: (st.spec === "paste" ? "🔮 " : st.spec ? "⚡ " : "") + (st.summary || "") }));
  const subs = res?._sub?.length ? res._sub : res?.sub || [];
  if (name === "explore" && res?.perf?.length) sec({ label: L("Desempenho"), perf: perfData(res.perf, res) });
  if (subs.length)
    sec({ label: name === "explore" ? L("Passos do subagente ({0})", subs.length) : L("Ferramentas chamadas pelo código ({0})", subs.length), steps: stepList(subs) });

  // ferramenta longa sem subagentes (legendas, quadros descritos por outra API): a etapa atual
  if (res?.phase && !res?.subs?.length && status === "running") sec({ label: " " + res.phase, spin: true });

  if (res?.subs?.length) {
    if (!group) sec({
      cls: "sec-subs",
      label: L("Agentes ({0}/{1} concluídos)", res.subs.filter((s) => s.status === "ok").length, res.subs.length) + (res.phase ? " · " + res.phase : ""),
      agents: subRows(res.subs),
    });
    for (const s of res.subs)
      if (s.content && s.status !== "error" && name !== "video_scenes" && name !== "coord_run")
        sec({ label: s.task, md: md(s.content), report: true });
  }

  if (res?._images?.length) sec({ label: L("Imagem"), images: res._images, imageAlt: L("Captura"), openImage: (src) => window.open(src) });
  else if (res?._imgPaths?.length) {
    // imagem tirada da memória (trimConvImages): volta do disco quando o cartão aparece
    const ws = wsOf(cur());
    sec({ label: L("Imagem"), images: res._imgPaths.map((path) => ({ path, load: () => loadImg(path, ws).then((src) => src || "") })), imageAlt: L("Captura"), openImage: (src) => window.open(src) });
  }

  if (res && res.content && status !== "approval" && !(name === "ask_user" && res.askA)) {
    const content = res.content;
    let parsed = null;
    if (/^\s*[[{]/.test(content)) {
      try { parsed = JSON.parse(content); } catch { /* texto */ }
    }
    const out = { label: res.isError ? L("Erro") : L("Resultado"), size: content.length > 1000 ? fmtSize(content.length) : "" };
    if (parsed && !res.isError) out.code = codeHTML(JSON.stringify(parsed, null, 2), "json", { collapse: true });
    else if (name === "read_file" && !res.isError && args?.path && ftype(args.path).lang)
      out.code = codeHTML(content, ftype(args.path).lang, { title: basename(args.path), collapse: true });
    else if ((name === "explore" || name === "multi_explore" || name === "video_scenes" || name === "coord_run" || name === "coord_plan" || name === "agent_wait" || name === "agent_spawn") && !res.isError) {
      out.md = md(content); out.report = true;
    } else { out.pre = content; out.term = name === "run_command"; }
    sec(out);
    if (res.isError || status === 'error') sec({ label: L('Diagnóstico'), pre: failureHint(failureKind(res)) });
  }

  if (status === "denied" && /^O usuário negou/.test(res?.content || "")) {
    const conv = S.convs.find((c) => c.messages.includes(res));
    if (conv) body.push({ key: "denied", note: { icon: "shield", text: L("Você negou esta ação."), actions: [{ label: L("Virar regra"), run: () => ruleFrom(conv, res, tc, "negou") }] } });
  }

  if (res?.cps?.length && (status === "ok" || status === "error")) {
    const conv = S.convs.find((c) => c.messages.includes(res));
    const actions = [];
    if (res.undone && conv) actions.push({ label: L("Virar regra"), run: () => ruleFrom(conv, res, tc, "desfez") });
    if (!res.undone && conv) actions.push({ label: L("Desfazer"), run: async () => {
      try {
        const r = await undoTools(conv, [res]);
        if (r.errors.length) toast(L("Não consegui desfazer: ") + r.errors.map((x) => x.error).join("; "));
        else toast(r.done.length === 1 ? L("Desfeito: {0}", basename(String(r.done[0].path))) : L("{0} alterações desfeitas", r.done.length));
      } catch (err) { toast(L("Erro: ") + err.message); }
      renderMessages();
    } });
    body.push({ key: "cp", note: {
      icon: "history", actions,
      text: res.undone ? L("Alteração desfeita: o arquivo voltou ao estado de antes.") : L("Ponto de restauração guardado antes desta alteração."),
    } });
  }

  if (res?.audit && status !== "audit") {
    const a = res.audit;
    body.push({ key: "audit", audit: {
      risk: a.risk, ok: !!a.approve,
      title: a.approve ? L("Aprovado pelo auditor · {0}", RISK_LABEL[a.risk]) : a.failed ? L("Auditor indisponível") : L("O auditor pediu sua análise · {0}", RISK_LABEL[a.risk]),
      reason: a.reason + (a.ms
        ? ` (${fmtMs(a.ms)}${a.via ? L(", via API: {0}", a.via) : a.slot != null ? L(", slot {0}", a.slot) : a.slot === null ? L(", slot da conversa") : ""}${a.apiErr ? L("; a API falhou ({0}) e usou o modelo local", a.apiErr) : ""})`
        : ""),
    } });
  }

  if (status === "approval") {
    const answer = (a) => {
      const fn = S.approvals.get(tc.id);
      if (fn) { S.approvals.delete(tc.id); fn(a); } else remoteAnswer(tc.id, a); // a tarefa roda no executor
    };
    const actions = [{ label: L("Negar"), cls: "danger", run: () => answer("deny") }];
    if (source === "mcp" && server && !res?.outside && !res?.explicitApproval)
      actions.push({ label: L("Confiar no {0}", server), title: L("Não pedir mais confirmação para as ferramentas do {0} (dá para desfazer em Conectores)", server),
        run: () => { trustMcp(server, true); answer("allow"); toast(L("Confiando no conector {0}", server)); } });
    if (!res?.explicitApproval || res.outside) actions.push({ label: res?.outside ? L("Liberar {0} nesta conversa", shortDir(res.outside.dir)) : name.startsWith("computer_") ? L("Permitir o controle do PC nesta conversa") : L("Sempre nesta conversa"), run: () => answer("always") });
    actions.push({ label: L("Permitir"), cls: "primary", run: () => answer("allow") });
    body.push({ key: "approval", approval: { actions, text:
      res?.outside
        ? L(res.outside.mode === "write" ? "O modelo quer gravar em {0}, que fica fora da pasta de trabalho. Permitir?" : "O modelo quer ler {0}, que fica fora da pasta de trabalho. Permitir?", res.outside.path)
        : source === "mcp" ? L("Permitir que o modelo use {0} ({1})?", displayName, server)
        : name === "run_command" ? L("Permitir que o modelo execute este comando no seu computador?")
        : name === "execute_code" ? L("Permitir que o modelo execute este código? Ele pode chamar outras ferramentas sem pedir de novo.")
        : name.startsWith("computer_") ? L("Permitir que o modelo use o mouse e o teclado do seu computador?")
        : name.startsWith("browser_") ? L("Permitir que o modelo execute código na página aberta?")
        : L("Permitir que o modelo altere arquivos no espaço de trabalho?"),
    } });
  }

  // um subagente quer alterar um arquivo e precisa da sua permissão
  for (const ask of res?.asks || []) {
    const answer = (a) => {
      const fn = S.approvals.get(ask.id);
      if (fn) { S.approvals.delete(ask.id); fn(a); } else remoteAnswer(ask.id, a);
    };
    body.push({ key: "ask:" + ask.id, approval: {
      text: ask.outside
        ? L(ask.outside.mode === "write" ? "{0} quer gravar em {1}, fora da pasta de trabalho. Permitir?" : "{0} quer ler {1}, fora da pasta de trabalho. Permitir?", ask.who || L("O subagente"), ask.outside.path)
        : L("{0} quer {1}: {2}. Permitir?", ask.who || L("O subagente"), ask.name === "edit_file" ? L("editar") : ask.name === "create_directory" ? L("criar a pasta") : L("gravar"), ask.summary || ""),
      actions: [
        { label: L("Negar"), cls: "danger", run: () => answer("deny") },
        ...(ask.explicitApproval ? [] : [{ label: ask.outside ? L("Liberar {0} nesta conversa", shortDir(ask.outside.dir)) : L("Sempre nesta conversa"), run: () => answer("always") }]),
        { label: L("Permitir"), cls: "primary", run: () => answer("allow") },
      ],
    } });
  }

  // pesquisa na web: os resultados viram links (abrem no navegador do sistema, só se você clicar)
  // página HTML/SVG que o agente escreveu: a prévia aparece logo abaixo (só na última vez que mexeu no arquivo)
  const pvPath = prevToolPath(name, args, res);
  return {
    id: key, status, cls, open, head, body, group, web: webData(name, res),
    preview: pvPath && prevIsLastTouch(cur(), tc.id, pvPath) ? prevCardData(tc, pvPath, cur()) : null,
    // artefato criado ou atualizado: um cartão que abre no painel
    artifact: name === "artifact" && res?.data?.artifact ? artData(res.data.artifact) : null,
    toggle: (on) => { if (on) { S.openTools.add(key); followBottom = false; } else S.openTools.delete(key); },
  };
}

/** Cartões de link do web_search (e a página lida pelo web_fetch). */
/** Links da pesquisa (ou a página lida) para o WebCards (Vue). */
function webData(name, res) {
  const d = res?.data;
  if (!d || res.isError) return null;
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
  const link = (url, title, text) => ({ url, title, text: text || host(url), host: host(url), fav: `https://icons.duckduckgo.com/ip3/${host(url)}.ico` });
  if (name === "web_fetch" && d.url) return { one: true, links: [link(d.url, d.url, d.title)] };
  if (name !== "web_search" || !d.results?.length) return null;
  return { one: false, links: d.results.map((r) => link(r.url, r.snippet || r.url, r.title)) };
}

/* ------------------------------------------------------------ ramificar (fork) */
// Uma conversa nova com as mensagens até `idx` (inclusive) e as mesmas escolhas (projeto, personalidade,
// modelo, ferramentas). A original fica como estava; o ramo lembra de onde veio.
function forkConv(conv, idx) {
  if (!conv) return;
  const upto = Math.max(-1, Math.min(idx, conv.messages.length - 1));
  const strip = (m) => Object.fromEntries(Object.entries(m).filter(([k]) => !k.startsWith('_')));
  const copy = JSON.parse(JSON.stringify(conv.messages.slice(0, upto + 1).map(strip)));
  const base = Object.fromEntries(Object.entries(conv).filter(([k]) => !k.startsWith('_') && k !== 'messages'));
  const n = S.convs.filter((c) => c.forkOf?.id === conv.id).length + 1;
  const c = observeConversation({
    ...JSON.parse(JSON.stringify(base)),
    id: uid(),
    title: L('{0} (ramo {1})', String(conv.title || L('Conversa')).replace(/ \((ramo|branch) \d+\)$/, ''), n),
    messages: copy,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    forkOf: { id: conv.id, at: upto, title: conv.title },
  });
  delete c.reviewedChanges;
  delete c.agentRoster;
  delete c.pinned;
  delete c.forkWs;
  delete c.resume;
  delete c.transfer;
  delete c.stepBudget;
  if (upto < conv.messages.length - 1) delete c.todos;
  if (usesConversationWorkspace(conv)) c.workspace = wsOf(conv);
  S.convs.unshift(c);
  saveConvs();
  selectConv(c.id);
  toast(L('Ramo criado: siga por outro caminho. A conversa original não muda.'));
  forkFolder(null, c, conv, upto);
}

/** Quanto do contexto o llama-server reaproveitou do cache nesta resposta (o resto ele releu). Abaixo de ~80%
 *  em conversa longa, algo mudou no começo do prompt (prompt de sistema, ferramentas) e cada passo fica lento. */
function cacheData(b) {
  let p = 0, c = 0;
  for (const m of b.msgs) if (m.role === 'assistant' && m.promptN != null) { p += m.promptN; c += m.cacheN || 0; }
  if (p + c < 2000) return null;
  const pct = Math.round((c / (p + c)) * 100);
  return {
    low: pct < 80, text: L('cache {0}%', pct),
    title: L('Contexto: {0} tokens reaproveitados do cache e {1} lidos de novo nesta resposta. Quanto mais perto de 100%, mais rápido cada passo começa.', c.toLocaleString(LOCALE), p.toLocaleString(LOCALE)),
  };
}

/* ============================================================ visual limpo
   Passos de trabalho entre duas falas do agente viram um bloco só ("6 passos · 4 comandos · pensou 3 vezes"),
   fechado quando terminou e aberto mostrando os últimos passos enquanto roda; cada passo diz o que fez em
   português, e o comando bruto, os argumentos e as imagens ficam a um clique. Configurações › Aparência desliga. */
function cleanUI() { return S.settings.cleanUI !== false; }

const TOOL_VERBS = {
  run_command: 'Comando', read_file: 'Leu', list_directory: 'Listou', search_files: 'Buscou', write_file: 'Criou',
  edit_file: 'Editou', apply_patch: 'Editou', delete_file: 'Apagou', move_file: 'Moveu', analyze_image: 'Olhou a imagem',
  web_search: 'Pesquisou', web_fetch: 'Abriu a página', explore: 'Subagente', multi_explore: 'Subagentes',
  update_todos: 'Plano', forget: 'Esqueceu', memory: 'Memória', recall_history: 'Lembrou', artifact: 'Artefato', coord_plan: 'Quadro',
  coord_run: 'Equipe', ask_user: 'Pergunta', computer_screenshot: 'Olhou a tela', computer_click: 'Clicou',
  computer_type: 'Digitou', computer_key: 'Tecla', computer_open: 'Abriu', computer_mouse: 'Mouse', computer_zoom: 'Aproximou',
  email_list: 'Olhou os emails', email_read: 'Leu o email', email_draft: 'Rascunho', email_mark: 'Marcou', system_status: 'Olhou o PC', image_edit: 'Editou a imagem', image_generate: 'Gerou a imagem', image_ai_edit: 'Editou com IA', video_generate: 'Gerou o vídeo', bot_send: 'Passou para outro robô', bots_report: 'Viu os outros robôs', bot_wake: 'Marcou um retorno', bot_propose: 'Propôs uma tarefa', agent_spawn: 'Criou um agente', agent_delegate: 'Solicitou ajuda de outro agente', agent_wait: 'Esperou os agentes', agent_send: 'Mandou uma mensagem a um agente', agent_stop: 'Parou agentes', agent_list: 'Olhou os agentes',
};
function toolVerb(name) { const v = TOOL_VERBS[name]; return v ? L(v) : ''; }

/** Resumo de uma linha: comando sem o "cd pasta &&" e cortado; o resto como veio. */
function cleanSummary(name, text) {
  let t = String(text || '').replace(/\s+/g, ' ').trim();
  if (name === 'run_command') t = t.replace(/^cd\s+("[^"]*"|\S+)\s*(&&|;)\s*/i, '');
  return t.length > 110 ? t.slice(0, 108) + '…' : t;
}

function stepCounts(items) {
  const c = { cmd: 0, read: 0, edit: 0, web: 0, img: 0, sub: 0, pc: 0, other: 0, think: 0, err: 0, ms: 0 };
  for (const el of items) {
    const m = el.meta;
    if (!m) continue;
    if (m.kind === 'think') { c.think++; continue; }
    const n = m.name || '';
    c.err += el.tool?.group?.errors || (m.status === 'error' ? 1 : 0);
    if (m.ms) c.ms += Number(m.ms) || 0;
    if (n === 'run_command') c.cmd++;
    else if (/^(read_file|list_directory|search_files|recall_history)$/.test(n)) c.read++;
    else if (/^(write_file|edit_file|apply_patch|delete_file|move_file)$/.test(n)) c.edit++;
    else if (/^web_/.test(n)) c.web++;
    else if (n === 'analyze_image' || n === 'computer_screenshot') c.img++;
    else if (el.tool?.group) c.sub += el.tool.group.rows.length;
    else if (n === 'explore') c.sub++;
    else if (n.startsWith('computer_')) c.pc++;
    else c.other++;
  }
  return c;
}

function stepSummary(c) {
  const p = (n, one, many) => (n ? (n === 1 ? L(one) : L(many, n)) : '');
  return [p(c.cmd, '1 comando', '{0} comandos'), p(c.read, '1 leitura', '{0} leituras'), p(c.edit, '1 edição', '{0} edições'),
    p(c.web, '1 página', '{0} páginas'), p(c.img, '1 imagem', '{0} imagens'), p(c.sub, '1 subagente', '{0} subagentes'),
    p(c.pc, '1 ação no PC', '{0} ações no PC'), p(c.other, '1 outra', '{0} outras'),
    c.think ? (c.think === 1 ? L('pensou 1 vez') : L('pensou {0} vezes', c.think)) : '', p(c.err, '1 erro', '{0} erros')].filter(Boolean).join(' · ');
}

/** Agrupa os passos consecutivos (sem fala do agente no meio) num bloco que abre e fecha. */
function groupSteps(items, b, live) {
  const out = [];
  let run = [];
  let gi = 0;
  // fala curta do agente ("Vou ler o arquivo.") fica dentro do bloco; uma explicação de verdade separa os blocos
  const isSay = (st) => st.meta?.kind === 'say' && st.meta.long;
  const flush = (lastRun) => {
    if (!run.length) return;
    const tools = run.filter((x) => x.meta?.kind === 'tool').length;
    if (run.length < 2 && tools < 2) { out.push(...run); run = []; return; }
    const k0 = run[0].key || b.start + '-' + gi;
    gi++;
    const key = 'grp-' + k0;
    const nowRun = live && lastRun;
    const c = stepCounts(run);
    // rodando com muitos passos: só os últimos 5 (o resto a um clique)
    const allKey = key + '-all';
    const hasAgents = run.some(s => s.tool?.group);
    const cut = nowRun && run.length > 6 && !S.openTools.has(allKey);
    const visible = cut ? run.filter((s, i) => s.tool?.group || i >= run.length - 5) : run;
    const hidden = run.length - visible.length;
    out.push({
      key: 'g:' + k0, live: nowRun, err: !!c.err,
      open: nowRun || hasAgents ? !S.closedThink.has(key) : S.openTools.has(key),
      toggle: (open) => {
        if (open) { S.openTools.add(key); S.closedThink.delete(key); followBottom = false; } else { S.openTools.delete(key); S.closedThink.add(key); }
      },
      more: hidden ? { label: L('+{0} passos anteriores', hidden), run: () => { S.openTools.add(allKey); renderMessages(); } } : null,
      steps: visible,
      alert: run.find(s => s.tool?.group?.asking)?.tool.group.asking || (hasAgents && c.err ? (c.err === 1 ? L('1 erro') : L('{0} erros', c.err)) : ''),
      model: {
        label: nowRun ? L('Trabalhando') : L('Concluído'),
        todos: nowRun ? (cur()?.todos || []).map((t) => t.status) : [],
        steps: tools === 1 ? L('1 passo') : L('{0} passos', tools || run.length),
        summary: stepSummary(c), spinner: nowRun ? svg('loader', 'spin') : '',
        duration: c.ms > 1500 ? fmtMs(c.ms) : '',
      },
    });
    run = [];
  };
  items.forEach((st) => {
    if (isSay(st)) { flush(false); out.push(st); return; }
    run.push(st);
  });
  flush(true);
  return out;
}

/* enquanto a conversa aberta roda, o tempo das ferramentas em execução anda sozinho (antes ficava parado até o
   próximo evento do modelo, e parecia travado) */
setInterval(() => {
  if (document.hidden || S.view !== 'chat') return;
  const c = cur();
  if (c && running(c) && document.querySelector('#messages .tl-item.now')) scheduleRender();
}, 1000);

/** Pasta encurtada para botões: "…\\projetos\\site". */
function shortDir(d) {
  const parts = String(d || '').split(/[\\/]/).filter(Boolean);
  return parts.length > 2 ? '…' + (d.includes('\\') ? '\\' : '/') + parts.slice(-2).join(d.includes('\\') ? '\\' : '/') : d;
}

function goalBubble(m) {
  const t = String(m.content || "");
  const pre = L("Objetivo (trabalhe até alcançar): {0}", "");
  const [head, ...more] = t.split("\n\n");
  let label = L("Meta");
  let main = head;
  if (head.startsWith(pre)) main = head.slice(pre.length);
  else {
    const mm = /^\(([^)]*)\)\s*/.exec(head);
    if (mm) { label = mm[1].replace(/,\s*/, " · "); main = head.slice(mm[0].length); }
  }
  return {
    icon: svg("target" in ICONS ? "target" : "flag" in ICONS ? "flag" : "sparkles"),
    label, text: main.trim(), instructions: more.join("\n\n").trim(),
    instructionsLabel: L("Ver instruções enviadas ao modelo"),
  };
}

/* ------------------------------------------------------------ miniatura de imagem na resposta */
function turnImages(assistants, results, conv) {
  const out = [];
  const seen = new Set();
  const add = (o) => { if (o.src && !seen.has(o.src) && out.length < 12) { seen.add(o.src); out.push(o); } };
  const later = [];
  for (const m of assistants) for (const tc of m.tool_calls || []) {
    const r = results.get(tc.id);
    if (!r || r.isError) continue;
    const n = tc.function?.name || '';
    const d = r.data;
    if (n === 'web_fetch' && d?.image) add({ src: d.image, href: d.url, title: d.title || d.url });
    else if (n === 'web_search' && d?.results) d.results.filter((x) => x.image).slice(0, 4).forEach((x) => later.push({ src: x.image, href: x.url, title: x.title }));
    else if (/^image_(edit|generate|ai_edit)$/.test(n) && d?.image) {
      const p = d.image;
      const data = S.imgData.get(p);
      if (data === undefined) { loadImg(p, wsOf(conv)).then(() => scheduleRender()).catch(() => {}); continue; }
      if (data) add({ src: data, path: p, title: p });
    }
    else if (n === 'analyze_image' && Array.isArray((parseArgs(tc.function.arguments) || {}).paths)) {
      for (const p of parseArgs(tc.function.arguments).paths.slice(0, 12)) {
        const data = S.imgData.get(p);
        if (data === undefined) { loadImg(p, wsOf(conv)).then(() => scheduleRender()).catch(() => {}); continue; }
        if (data) add({ src: data, path: p, title: p });
      }
    }
    else if (n === 'analyze_image') {
      const a = parseArgs(tc.function.arguments) || {};
      const p = a.path || a.file || '';
      if (!p || /^https?:/i.test(p)) { if (p) add({ src: p, href: p, title: p }); continue; }
      const data = S.imgData.get(p);
      if (data === undefined) { loadImg(p, wsOf(conv)).then(() => scheduleRender()).catch(() => {}); continue; }
      if (data) add({ src: data, path: p, title: p });
    }
  }
  later.forEach(add);
  return out;
}

/** Visualizador das imagens da resposta: a grande em cima, as outras embaixo; Esc ou clique fora fecha. */
function imgGallery(imgs, i0, origin) {
  overlays().gallery = { origin, items: imgs, index: i0 || 0, reveal: (path) => api('/api/reveal', { path, ws: S.ws.path }).catch(() => {}) };
}
