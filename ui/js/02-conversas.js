/* llama studio - projetos, personalidades, lista de conversas e mensagens .*/

"use strict";

/* ============================================================ projetos e personalidades */

const DEFAULT_PERSONAS = [
  {
    id: "programador",
    name: L("Programador"),
    color: "#5b5bd6",
    prompt: L(
      "Você é um engenheiro de software sênior. Leia o código antes de mudar, prefira mudanças pequenas e corretas, explique o porquê em poucas linhas e mostre o código final completo quando for curto. Rode testes ou comandos para confirmar quando puder."
    ),
  },

  {
    id: "engenheiro-reverso",
    name: L("Engenheiro reverso"),
    color: "#c2410c",
    prompt: L(
      "Você é um engenheiro reverso experiente (binários nativos, .NET, Electron/JavaScript, APKs). Use as ferramentas de análise disponíveis antes de concluir. Registre achados com nomes de classes, métodos, assinaturas, offsets e endereços exatos. Separe o que foi confirmado do que é hipótese."
    ),
  },

  {
    id: "revisor",
    name: L("Revisor de texto"),
    color: "#2f9e58",
    prompt: L(
      "Você revisa textos em português do Brasil: corrige gramática, clareza e tom sem mudar o sentido. Mostre o texto revisado e, depois, uma lista curta das mudanças mais importantes."
    ),
  },
];

const VIDEO_PERSONA = {
  id: "diretor-de-video",
  name: L("Diretor de vídeo"),
  color: "#b4366b",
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

function wsOf(c) {
  if (usesConversationWorkspace(c)) {
    const id = c?.id || (draftWorkspaceId ||= uid());
    return `${S.info.conversationWorkspaces}${S.info.sep || "\\"}conv-${id}`;
  }
  return c?.forkWs?.dir || projectOf(c)?.dir || c?.workspace || S.info.workspace || "";
}

/** Painel de arquivos acompanha a pasta da conversa aberta. */

function syncWsRoot(force) {
  const w = wsOf(cur());

  if (!w || (w === S.ws.path && !force)) {
    syncMade();
    return;
  }

  S.ws.path = w;

  S.ws.cache.clear();
  S.ws.fresh.clear();

  S.ws.expanded = new Set(store.get("wsExp:" + w, []));

  $("#ws-preview")?.classList.remove("open");

  renderWsPath();
  renderTree();
  updatePickers();
  syncMade();
  syncGitExplorer();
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
  const c = {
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
    plan: S.draftPlan || undefined,
    autoLevel: S.draftAuto || undefined,
  };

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
  S.convs = S.convs.filter((x) => x !== c);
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

async function deleteConv(c) {
  if (
    !(await confirmBox(
      L('Apagar a conversa "{0}"?', c.title),
      L("Apagar"),
      true
    ))
  )
    return;

  S.runs.get(c.id)?.abort();
  forkCleanup(c);

  S.convs = S.convs.filter((x) => x.id !== c.id);

  if (S.curId === c.id) S.curId = S.convs[0]?.id || null;

  saveConvs();
  renderConvList();
  renderChat();

  api("/api/kvcache/prune", { keep: 6, drop: [c.id] }).catch(() => {});

  api("/api/checkpoints/prune", { forget: [c.id] }).catch(() => {});

  if (!c.projectId) {
    NB.delete("conv-" + c.id);
    api("/api/notebook/save", {
      key: "conv-" + c.id,
      cards: [],
      next: 1,
    }).catch(() => {});
  }
}

function convRow(c, nested) {
  const active = c.id === S.curId && S.view === "chat";

  const tags = tagsOf(c);

  const row = h(
    "div.conv" + (active ? ".active" : "") + (nested ? ".nested" : ""),
    {
      onclick: () => selectConv(c.id),
      title:
        c.title +
        (tags.length ? " · " + tags.map((t) => t.name).join(", ") : ""),
    },

    tags.length
      ? h(
          "span.conv-tags",
          null,
          tags
            .slice(0, 3)
            .map((t) => h("i", { style: { background: t.color } }))
        )
      : null,

    cleanUI() ? h("span.conv-ico", { html: svg(c.coord ? "users" : "chat") }) : null,

    // título e, embaixo, o começo da última resposta (acha a tarefa sem abrir)
    h("span.conv-text", null, h("span.conv-name", null, c.title), nested ? null : convPreview(c)),

    convState(c),

    h("button.icon-btn", {
      title: L("Etiquetas"),
      "aria-label": L("Etiquetas"),
      html: svg("tag"),
      onclick: (e) => {
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        tagMenu(c, r.left, r.bottom + 4);
      },
    }),

    h("button.icon-btn", {
      title: L("Apagar"),
      "aria-label": L("Apagar"),
      html: svg("trash"),
      onclick: (e) => {
        e.stopPropagation();
        deleteConv(c);
      },
    })
  );

  row.addEventListener("dblclick", () => renameConv(c, row));

  row.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    tagMenu(c, e.clientX, e.clientY);
  });

  return row;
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

/** Menu flutuante simples: itens {label, icon, color, check, onclick} ou 'sep'. */

function floatMenu(x, y, items) {
  $$(".fmenu").forEach((m) => m.remove());

  const m = h("div.fmenu", { role: "menu" });

  for (const it of items) {
    if (it === "sep") {
      m.append(h("div.fm-sep"));
      continue;
    }

    m.append(
      h(
        "button.fm-item",
        {
          onclick: (e) => {
            e.stopPropagation();
            if (!it.keep) close();
            it.onclick?.(e);
          },
        },

        it.color
          ? h("i.fm-dot", { style: { background: it.color } })
          : it.icon
          ? ic(it.icon)
          : h("i.fm-dot.none"),

        h("span", null, it.label),

        it.check ? ic("check") : null
      )
    );
  }

  document.body.append(m);

  const r = m.getBoundingClientRect();

  m.style.left = Math.max(6, Math.min(x, innerWidth - r.width - 6)) + "px";

  m.style.top = Math.max(6, Math.min(y, innerHeight - r.height - 6)) + "px";

  const close = () => {
    m.remove();
    document.removeEventListener("pointerdown", out, true);
    document.removeEventListener("keydown", key);
  };

  const out = (e) => {
    if (!m.contains(e.target)) close();
  };

  const key = (e) => {
    if (e.key === "Escape") close();
  };

  setTimeout(() => {
    document.addEventListener("pointerdown", out, true);
    document.addEventListener("keydown", key);
  });

  return { close, el: m };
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
  const name = h("input.input", {
    value: t?.name || "",
    placeholder: L("Ex.: Trabalho, Instagram, Engenharia reversa"),
  });

  let color = t?.color || TAG_COLORS[S.tags.length % TAG_COLORS.length];

  const sw = h(
    "div.tag-swatches",
    null,
    TAG_COLORS.map((col) =>
      h("button", {
        type: "button",
        class: col === color ? "on" : "",
        style: { background: col },
        "aria-label": col,
        onclick: (e) => {
          color = col;
          $$("button", sw).forEach((b) =>
            b.classList.toggle("on", b === e.currentTarget)
          );
        },
      })
    )
  );

  return new Promise((resolve) => {
    let m;

    const save = () => {
      const n = name.value.trim();

      if (!n) {
        toast(L("Dê um nome à etiqueta."), "err");
        return;
      }

      let out = t;

      if (t) Object.assign(t, { name: n, color });
      else {
        out = { id: uid(), name: n, color };
        S.tags.push(out);
      }

      saveTags();
      renderConvList();
      m.close();
      resolve(out);
    };

    name.addEventListener("keydown", (e) => {
      if (e.key === "Enter") save();
    });

    m = modal({
      title: t ? L("Editar etiqueta") : L("Nova etiqueta"),
      body: [
        h("div.field", null, h("label", null, L("Nome")), name),
        h("div.field", null, h("label", null, L("Cor")), sw),
      ],

      foot: [
        h(
          "button.btn",
          {
            onclick: () => {
              m.close();
              resolve(null);
            },
          },
          L("Cancelar")
        ),
        h(
          "button.btn.primary",
          { onclick: save },
          t ? L("Salvar") : L("Criar")
        ),
      ],
    });

    setTimeout(() => name.focus(), 30);
  });
}

function manageTags() {
  const list = h("div.tag-list");

  const draw = () => {
    list.innerHTML = "";

    if (!S.tags.length)
      list.append(h("p.muted", null, L("Nenhuma etiqueta ainda.")));

    for (const t of S.tags) {
      const n = S.convs.filter((c) => c.tags?.includes(t.id)).length;

      list.append(
        h(
          "div.tag-row",
          null,
          h("i.fm-dot", { style: { background: t.color } }),
          h("span", null, t.name),
          h(
            "small.muted",
            null,
            `${n} ${n === 1 ? L("conversa") : L("conversas")}`
          ),

          h("button.icon-btn.sm", {
            title: L("Editar"),
            "aria-label": L("Editar"),
            html: svg("edit"),
            onclick: async () => {
              await editTag(t);
              draw();
            },
          }),

          h("button.icon-btn.sm", {
            title: L("Apagar"),
            "aria-label": L("Apagar"),
            html: svg("trash"),
            onclick: async () => {
              if (
                !(await confirmBox(
                  L(
                    'Apagar a etiqueta "{0}"? As conversas continuam, só perdem a etiqueta.',
                    t.name
                  ),
                  L("Apagar"),
                  true
                ))
              )
                return;

              S.tags = S.tags.filter((x) => x.id !== t.id);

              for (const c of S.convs)
                if (c.tags?.includes(t.id))
                  c.tags = c.tags.filter((x) => x !== t.id);

              if (S.tagFilter === t.id) {
                S.tagFilter = null;
                store.set("tagFilter", null);
              }

              saveTags();
              saveConvs();
              renderConvList();
              draw();
            },
          })
        )
      );
    }
  };

  draw();

  const m = modal({
    title: L("Etiquetas"),
    body: [
      h(
        "p.muted",
        { style: { marginTop: 0 } },
        L(
          "Etiquetas de cor organizam as conversas. Clique com o botão direito numa conversa para marcar."
        )
      ),
      list,
    ],

    foot: [
      h(
        "button.btn",
        {
          onclick: async () => {
            await editTag(null);
            draw();
          },
        },
        ic("plus"),
        L("Nova etiqueta")
      ),
      h("button.btn.primary", { onclick: () => m.close() }, L("Fechar")),
    ],
  });
}

function tagBar() {
  if (!S.tags.length) return null;

  const count = (id) => S.convs.filter((c) => c.tags?.includes(id)).length;

  return h(
    "div.tag-bar",
    null,

    S.tags.map((t) =>
      h(
        "button.tag-chip" + (S.tagFilter === t.id ? ".on" : ""),
        {
          title:
            S.tagFilter === t.id ? L("Mostrar todas") : L('Só "{0}"', t.name),
          style: { "--c": t.color },
          onclick: () => {
            S.tagFilter = S.tagFilter === t.id ? null : t.id;
            store.set("tagFilter", S.tagFilter);
            renderConvList();
          },
        },

        h("i", { style: { background: t.color } }),
        t.name,
        h("small", null, String(count(t.id)))
      )
    ),

    h("button.icon-btn.sm", {
      title: L("Gerenciar etiquetas"),
      "aria-label": L("Gerenciar etiquetas"),
      html: svg("gear"),
      onclick: manageTags,
    })
  );
}

function secHead(key, label, extra) {
  const open = store.get("sec:" + key, true);

  return [
    h(
      "div.sec-row",
      null,

      h(
        "button.sec-head",
        {
          "aria-expanded": String(open),
          onclick: () => {
            store.set("sec:" + key, !open);
            renderConvList();
          },
        },
        h("span", { html: svg("chev"), style: { display: "contents" } }),
        h("span", null, label)
      ),

      extra || null
    ),
    open,
  ];
}

/** Linha cinza com o começo da última resposta (sem markdown). */
function convPreview(c) {
  const m = [...(c.messages || [])].reverse().find((x) => x.role === "assistant" && String(x.content || "").trim());
  if (!m) return null;
  const t = splitThink(String(m.content)).text.replace(/```[\s\S]*?```/g, " ").replace(/[#*_`>|]+/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();
  return t ? h("span.conv-prev", null, t.slice(0, 120)) : null;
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

function priorityBox(box) {
  const items = priorityItems();
  const [head, open] = secHead("priority", L("Prioridade"), items.length ? h("span.prio-n", null, String(items.length)) : null);
  box.append(head);
  if (!open) return;
  if (!items.length) { box.append(h("div.side-empty.prio-none", null, L("Nada requer atenção"))); return; }
  for (const it of items) box.append(h("button.prio", { type: "button", onclick: it.go, title: it.sub },
    h("span.prio-ico", { html: svg(it.ico) }), h("span.conv-text", null, h("span.conv-name", null, it.t), h("span.conv-prev", null, it.sub))));
}

/* ------------------------------------------------------------ Primeiros passos (pé da barra)
   Coisas que mostram o studio a quem chega; cada uma se marca sozinha quando acontece. Some ao terminar ou
   com "Dispensar". */
let GS_TG = null;
function gettingSteps() {
  const usedModel = S.convs.some((c) => !c.botId && c.messages.some((m) => m.role === "assistant"));
  const firstWinDone = store.get("firstWinDone", false);
  const steps = [
    { t: L("Escolher um modelo"), sub: L("Um modelo no PC ou uma API (Groq, NVIDIA…)"), done: !!S.models?.models?.length, go: () => openSettings("api") },
    { t: L("Fazer o primeiro pedido"), sub: L("Peça qualquer coisa na tela inicial"), done: usedModel, go: () => { newConv(); setView("chat"); focusEditor(true); } },
    { t: L("Ver o studio explicar sua pasta"), sub: L("Sua primeira vitória: um pedido pronto, só de leitura"), done: firstWinDone, go: () => startFirstWin(), firstWin: true },
    { t: L("Escolher a pasta de trabalho"), sub: L("Onde o studio lê e salva arquivos"), done: !!S.projects.length || (S.info?.recentWorkspaces || []).length > 1 || !!store.get("wsChosen", false), go: () => { newConv(); setView("chat"); setTimeout(() => $(".home-chip")?.click(), 100); } },
    { t: L("Criar um robô"), sub: L("Um ajudante que trabalha sozinho no horário dele"), done: !!(S.bots || []).length, go: () => { setView("bots"); botNewDialog(); } },
    { t: L("Falar com o studio pelo celular"), sub: L("Telegram ou a nuvem"), done: !!GS_TG || !!S.info?.cloud, go: () => { setView("bots"); telegramDialog(); } },
  ];
  // quem já usa o studio e nunca fez a vitória guiada já teve a primeira vitória por conta própria: o passo some
  if (usedModel && !firstWinDone) return steps.filter((s) => !s.firstWin);
  return steps;
}

function drawGettingStarted() {
  const box = $("#getting-started");
  if (!box) return;
  if (GS_TG === null) { GS_TG = false; api("/api/telegram").then((r) => { GS_TG = !!r.paired; drawGettingStarted(); }).catch(() => {}); }
  const steps = gettingSteps();
  const done = steps.filter((x) => x.done).length;
  box.hidden = store.get("gsHide", false) || done === steps.length;
  if (box.hidden) { box.replaceChildren(); return; }
  const open = !!S.gsOpen;
  const C = 2 * Math.PI * 6;
  box.replaceChildren(
    h("button.gs-head", { type: "button", onclick: () => { S.gsOpen = !open; drawGettingStarted(); } },
      h("span.gs-ring", { html: `<svg viewBox="0 0 16 16" width="15" height="15"><circle cx="8" cy="8" r="6" fill="none" stroke="var(--line-2)" stroke-width="2.2"/><circle cx="8" cy="8" r="6" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="${(done / steps.length * C).toFixed(2)} ${C.toFixed(2)}" transform="rotate(-90 8 8)"/></svg>` }),
      h("b", null, L("Primeiros passos")), h("span.spacer"), h("span.gs-n", null, L("{0} de {1}", done, steps.length))),
    open ? h("div.gs-list", null,
      ...steps.map((x) => h("button.gs-item" + (x.done ? ".done" : ""), { type: "button", onclick: () => { S.gsOpen = false; x.go(); drawGettingStarted(); } },
        h("span.gs-box", { html: x.done ? svg("check") : "" }), h("span.conv-text", null, h("span.conv-name", null, x.t), h("span.conv-prev", null, x.sub)))),
      h("button.gs-hide", { type: "button", onclick: () => { store.set("gsHide", true); drawGettingStarted(); } }, L("Dispensar"))) : null);
}

/* Primeira vitória (Primeiros passos): uma conversa nova com um pedido
   pronto e só de leitura — o studio explica a pasta de trabalho. Sem
   modelo, leva para escolher um; sem pasta, leva para escolher uma. */
async function startFirstWin() {
  if (!S.models?.models?.length) { openSettings("api"); toast(L("Escolha um modelo primeiro — depois eu te mostro a primeira vitória.")); return; }
  const dir = wsOf(cur());
  if (!dir) { newConv(); setView("chat"); setTimeout(() => $(".home-chip")?.click(), 100); return; }
  const c = newConv(projectOf(cur())?.id);
  c.firstWin = true;
  setView("chat");
  const nome = dir.split(/[\\/]/).filter(Boolean).pop() || dir;
  const texto = L("Explique o que tem na pasta de trabalho \"{0}\": o que é cada coisa que você encontrar aí e o que dá para fazer com ela. Só leia os arquivos, não mude nada.", nome);
  setTimeout(() => { setEditorText(texto); send().catch((e) => toast(String(e?.message || e), "err")); }, 100);
}

/** A palavra de estado da conversa na lista: rodando, esperando você, pronta (terminou e você não viu), erro. */
function convState(c) {
  const w = (cls, text, title) => h("span.conv-st." + cls, { title: title || text }, text);
  if (S.waiting.has(c.id)) return w("wait", L("esperando você"), L("Esperando sua permissão"));
  if (running(c) || c.bg) return w("run", c.goal?.status === "active" ? L("meta {0}", c.goal.round + 1) : L("rodando"));
  if (c.goal?.status === "review" || c.goal?.status === "stuck") return w("wait", L("conferir"), c.goal.why || "");
  const last = [...c.messages].reverse().find((m) => m.role !== "notice");
  if (last?.role === "error" && !last.limit) return w("err", L("erro"), String(last.content || "").slice(0, 200));
  if (c.unseen && c.id !== S.curId) return w("done", L("pronta"), L("Terminou enquanto você estava em outra conversa"));
  return null;
}

function renderConvList() {
  const box = $("#conv-list");
  box.innerHTML = "";

  const q = ($("#search").value || "").trim().toLowerCase();

  if (S.tagFilter && !S.tags.some((t) => t.id === S.tagFilter))
    S.tagFilter = null;

  const tf = S.tagFilter;

  const match = (c) =>
    (!tf || c.tags?.includes(tf)) &&
    (!q ||
      c.title.toLowerCase().includes(q) ||
      c.messages.some(
        (m) => m.role === "user" && (m.content || "").toLowerCase().includes(q)
      ));

  const curProj = projectOf(cur());

  // etiquetas: no visual limpo, a faixa só aparece com um filtro ligado (o filtro continua no menu das etiquetas)
  const tb = cleanUI() && !tf ? null : tagBar();
  if (tb) box.append(tb);

  // o que espera você (fora de busca e filtro) e os primeiros passos, no pé
  if (!q && !tf) priorityBox(box);
  drawGettingStarted();

  // projetos

  const [phead, popen] = secHead(
    "projects",
    L("Projetos"),
    h("button.icon-btn.sm", {
      title: L("Novo projeto"),
      "aria-label": L("Novo projeto"),
      html: svg("plus"),
      onclick: () => editProject(null),
    })
  );

  box.append(phead);

  if (popen || q || tf) {
    if (!S.projects.length && !q)
      box.append(
        h(
          "div.side-empty",
          null,
          L("Projetos agrupam conversas que trabalham na mesma pasta.")
        )
      );

    // visual limpo: os projetos mais recentes primeiro e só alguns, com "ver todos"
    const lastOf = (p) => Math.max(0, ...S.convs.filter((c) => c.projectId === p.id).map((c) => c.updatedAt || 0));
    let projList = cleanUI() && !q && !tf
      ? [...S.projects].sort((a, b) => lastOf(b) - lastOf(a))
      : [...S.projects].sort((a, b) => a.name.localeCompare(b.name, LOCALE));
    const PROJ_N = 6;
    const extra = cleanUI() && !q && !tf && !S.allProj ? Math.max(0, projList.length - PROJ_N) : 0;
    if (extra) projList = projList.filter((p, i) => i < PROJ_N || p.id === curProj?.id || S.convs.some((c) => c.projectId === p.id && running(c)));
    const moreBtn = extra ? h("button.side-empty.link.proj-more", { onclick: () => { S.allProj = true; renderConvList(); } }, L("Ver todos os projetos ({0})", S.projects.length)) : cleanUI() && S.allProj && S.projects.length > PROJ_N && !q && !tf ? h("button.side-empty.link.proj-more", { onclick: () => { S.allProj = false; renderConvList(); } }, L("Mostrar só os recentes")) : null;
    for (const p of projList) {
      const convs = S.convs
        .filter((c) => c.projectId === p.id && match(c))
        .sort((a, b) => b.updatedAt - a.updatedAt);

      if (
        (q || tf) &&
        !convs.length &&
        !(q && !tf && p.name.toLowerCase().includes(q))
      )
        continue;

      const busy = convs.some((c) => running(c));

      box.append(
        h(
          "div.proj" + (curProj?.id === p.id ? ".active" : ""),
          {
            onclick: () => {
              p.open = !p.open;
              saveProjects();
              renderConvList();
            },
            title: p.dir,
          },

          h("span", {
            html: svg(p.open || q || tf ? "folderOpen" : "folder"),
            style: { display: "contents" },
          }),

          h("span.conv-name", null, p.name),

          busy
            ? h("span.run-dot", {
                title: L("Alguma conversa está respondendo"),
              })
            : h(
                "span.proj-count",
                null,
                S.convs.filter((c) => c.projectId === p.id).length || ""
              ),

          h("button.icon-btn", {
            title: L("Nova conversa neste projeto"),
            "aria-label": L("Nova conversa neste projeto"),
            html: svg("plus"),
            onclick: (e) => {
              e.stopPropagation();
              newConv(p.id);
              setView("chat");
            },
          }),

          h("button.icon-btn", {
            title: L("Configurar projeto"),
            "aria-label": L("Configurar projeto"),
            html: svg("gear"),
            onclick: (e) => {
              e.stopPropagation();
              editProject(p);
            },
          })
        )
      );

      if (p.open || q || tf) {
        for (const c of convs) box.append(convRow(c, true));

        if (!convs.length && !q)
          box.append(
            h(
              "button.side-empty.nested.link",
              {
                onclick: () => {
                  newConv(p.id);
                  setView("chat");
                },
              },
              L("+ Começar uma conversa aqui")
            )
          );
      }
    }
    if (moreBtn) box.append(moreBtn);
  }

  // conversas sem projeto

  const byTag = store.get("groupByTag", false) && S.tags.length && !tf;

  const [rhead, ropen] = secHead(
    "recent",
    L("Tarefas"),
    S.tags.length
      ? h("button.icon-btn.sm" + (byTag ? ".on" : ""), {
          title: byTag
            ? L("Agrupar por data")
            : L("Agrupar por etiqueta (como pastas)"),
          "aria-label": L("Agrupar por etiqueta"),
          html: svg("tag"),
          onclick: () => {
            store.set("groupByTag", !store.get("groupByTag", false));
            renderConvList();
          },
        })
      : null
  );

  box.append(rhead);

  if (!ropen && !q) return;

  const now = new Date();
  const today = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();

  const groups = [
    [L("Hoje"), (t) => t >= today],
    [L("Ontem"), (t) => t >= today - 864e5 && t < today],
    [L("Últimos 7 dias"), (t) => t >= today - 7 * 864e5 && t < today - 864e5],
    [L("Mais antigas"), (t) => t < today - 7 * 864e5],
  ];

  // a conversa de um robô é o canal dele: fica na aba Robôs (aparece aqui só numa busca)
  let sorted = S.convs
    .filter((c) => !projectOf(c) && match(c) && (!c.botId || q))
    .sort((a, b) => b.updatedAt - a.updatedAt);

  if (byTag) {
    // etiquetas como pastas; uma conversa com duas etiquetas aparece nas duas

    for (const t of [...S.tags].sort((a, b) =>
      a.name.localeCompare(b.name, LOCALE)
    )) {
      const items = sorted.filter((c) => c.tags?.includes(t.id));

      if (!items.length) continue;

      const open = store.get("tagsec:" + t.id, true) || !!q;

      box.append(
        h(
          "div.proj.tag-folder",
          {
            onclick: () => {
              store.set("tagsec:" + t.id, !open);
              renderConvList();
            },
          },

          h("i.fm-dot", { style: { background: t.color } }),
          h("span.conv-name", null, t.name),
          h("span.proj-count", null, String(items.length)),

          h("span", {
            html: svg("chev", open ? "rot" : ""),
            style: { display: "contents" },
          })
        )
      );

      if (open) for (const c of items) box.append(convRow(c, true));
    }

    sorted = sorted.filter((c) => !tagsOf(c).length);

    if (sorted.length) box.append(h("div.conv-group", null, L("Sem etiqueta")));
  }

  for (const [label, test] of byTag ? [["", () => true]] : groups) {
    const items = sorted.filter((c) => test(c.updatedAt));

    if (!items.length) continue;

    if (label) box.append(h("div.conv-group", null, label));

    for (const c of items) box.append(convRow(c, false));
  }

  if (
    !sorted.length &&
    !(byTag && S.convs.some((c) => !projectOf(c) && match(c)))
  )
    box.append(
      h(
        "div.side-empty",
        null,
        q || tf ? L("Nada encontrado.") : L("Suas conversas aparecem aqui.")
      )
    );
}

/** Criar ou configurar um projeto. */

async function editProject(p) {
  const isNew = !p;

  const name = h("input.input", {
    value: p?.name || "",
    placeholder: L("Ex.: Decompilar dll"),
  });

  const dir = h("input.input.mono", {
    value: p?.dir || "",
    placeholder: L("Pasta onde as conversas do projeto trabalham"),
  });

  const instr = h("textarea.textarea", {
    rows: 5,
    value: p?.instructions || "",
    placeholder: L(
      "Contexto que vale para todas as conversas do projeto. Ex.: o alvo é o arquivo app.dll; registre os achados em notas.md."
    ),
  });

  const persona = h(
    "select.select",
    null,
    h("option", { value: "" }, L("Nenhuma (usa a padrão)")),
    allPersonas().map((x) => h("option", { value: x.id }, x.plugin ? `${x.name} (${x.plugin})` : x.name))
  );

  persona.value = p?.personaId || "";

  const kbEd = kbEditor(p);

  const browse = h(
    "button.btn",
    {
      type: "button",
      onclick: async () => {
        const r = await pickPath({
          title: L("Pasta do projeto"),
          mode: "dir",
          start: dir.value || S.info.workspace,
        });
        if (r) {
          dir.value = r;
          if (!name.value.trim()) name.value = basename(r);
        }
      },
    },
    L("Procurar")
  );

  let m;

  const save = async () => {
    const n = name.value.trim();
    const d = dir.value.trim().replace(/^"|"$/g, "");

    if (!n) {
      toast(L("Dê um nome ao projeto."), "err");
      return;
    }

    if (!d) {
      toast(L("Escolha a pasta do projeto."), "err");
      return;
    }

    const st = await api("/api/stat", { path: d }).catch(() => ({}));

    if (!st.exists || !st.dir) {
      toast(L("Essa pasta não existe."), "err");
      return;
    }

    if (isNew) {
      const np = {
        id: uid(),
        name: n,
        dir: st.path,
        instructions: instr.value.trim(),
        personaId: persona.value || null,
        kb: kbEd.read(),
        createdAt: Date.now(),
        open: true,
      };

      S.projects.push(np);
      saveProjects();
      m.close();

      newConv(np.id);
      setView("chat");

      toast(L('Projeto "{0}" criado', n));
    } else {
      Object.assign(p, {
        name: n,
        dir: st.path,
        instructions: instr.value.trim(),
        personaId: persona.value || null,
        kb: kbEd.read(),
      });

      saveProjects();
      m.close();
      renderConvList();
      renderChatTitle();
      syncWsRoot(true);

      toast(L("Projeto salvo"));
    }
  };

  m = modal({
    title: isNew ? L("Novo projeto") : L("Projeto: {0}", p.name),

    body: h(
      "div.form",
      null,

      h("div.field", null, h("label", null, L("Nome")), name),

      h(
        "div.field",
        null,
        h("label", null, L("Pasta do projeto")),
        h("div.inline", null, dir, browse),
        h(
          "small",
          null,
          L("Todas as conversas do projeto leem e escrevem aqui.")
        )
      ),

      h("div.field", null, h("label", null, L("Instruções do projeto")), instr),

      h(
        "div.field",
        null,
        h("label", null, L("Personalidade das conversas novas")),
        persona
      ),

      h("div.field", null, h("label", null, L("Base de conhecimento")), kbEd.el)
    ),

    foot: [
      !isNew
        ? h(
            "button.btn.danger",
            {
              style: { marginRight: "auto" },
              onclick: async () => {
                const n = S.convs.filter((c) => c.projectId === p.id).length;

                if (
                  !(await confirmBox(
                    L(
                      'Apagar o projeto "{0}"? {1} A pasta não é apagada.',
                      p.name,
                      n
                        ? L(
                            "As {0} conversas dele continuam, como conversas avulsas.",
                            n
                          )
                        : ""
                    ),
                    L("Apagar projeto"),
                    true
                  ))
                )
                  return;

                S.convs.forEach((c) => {
                  if (c.projectId === p.id) c.projectId = null;
                });

                S.projects = S.projects.filter((x) => x.id !== p.id);

                saveProjects();
                saveConvs();
                m.close();
                renderConvList();
                renderChat();
              },
            },
            L("Apagar projeto")
          )
        : null,

      h("button.btn", { onclick: () => m.close() }, L("Cancelar")),

      h(
        "button.btn.primary",
        { onclick: save },
        isNew ? L("Criar projeto") : L("Salvar")
      ),
    ],
  });
}

/* ------------------------------------------------------------ personalidades */

function renderPersonasPage() {
  const grid = $("#persona-grid");
  grid.innerHTML = "";

  if (!S.personas.length)
    grid.append(
      h(
        "div.empty-card",
        null,
        L(
          "Nenhuma personalidade. Crie uma para mudar o jeito de o modelo trabalhar."
        )
      )
    );

  for (const p of S.personas) {
    const isDef = S.settings.defaultPersona === p.id;

    grid.append(
      h(
        "div.skill.persona",
        null,

        h(
          "div.skill-top",
          null,
          h(
            "div.p-avatar",
            { style: { background: p.color } },
            (p.name[0] || "?").toUpperCase()
          ),
          h("div.skill-name", null, p.name),
          isDef ? h("span.tag", null, L("padrão")) : null
        ),

        h("div.skill-desc", null, p.prompt || L("Sem instruções.")),

        h(
          "div.skill-foot",
          null,

          h("span", null, L("{0} caracteres", p.prompt.length)),
          h("span.spacer"),

          !isDef
            ? h(
                "button.btn.ghost.sm",
                {
                  onclick: () => {
                    S.settings.defaultPersona = p.id;
                    store.set("settings", S.settings);
                    renderPersonasPage();
                    updatePickers();
                    toast(L("{0} é a personalidade padrão", p.name));
                  },
                },
                L("Usar como padrão")
              )
            : h(
                "button.btn.ghost.sm",
                {
                  onclick: () => {
                    S.settings.defaultPersona = null;
                    store.set("settings", S.settings);
                    renderPersonasPage();
                    updatePickers();
                  },
                },
                L("Tirar padrão")
              ),

          h("button.icon-btn.sm", {
            title: L("Editar"),
            "aria-label": L("Editar"),
            html: svg("edit"),
            onclick: () => editPersona(p),
          }),

          h("button.icon-btn.sm", {
            title: L("Apagar"),
            "aria-label": L("Apagar"),
            html: svg("trash"),
            onclick: async () => {
              if (
                !(await confirmBox(
                  L('Apagar a personalidade "{0}"?', p.name),
                  L("Apagar"),
                  true
                ))
              )
                return;

              S.personas = S.personas.filter((x) => x.id !== p.id);

              if (S.settings.defaultPersona === p.id) {
                S.settings.defaultPersona = null;
                store.set("settings", S.settings);
              }

              savePersonas();
              renderPersonasPage();
              updatePickers();
            },
          })
        )
      )
    );
  }
}

function editPersona(p) {
  const isNew = !p;

  let color =
    p?.color || PERSONA_COLORS[S.personas.length % PERSONA_COLORS.length];

  const name = h("input.input", {
    value: p?.name || "",
    placeholder: L("Ex.: Commander"),
  });

  const prompt = h("textarea.textarea", {
    rows: 12,
    value: p?.prompt || "",
    placeholder: L(
      "Quem o modelo é, como deve pensar, falar e trabalhar. Ex.: Você é um analista de segurança. Responda em tópicos, cite as evidências..."
    ),
  });

  prompt.style.minHeight = "260px";

  const swatches = h(
    "div.swatches",
    null,
    PERSONA_COLORS.map((c) => {
      const b = h("button.swatch" + (c === color ? ".on" : ""), {
        type: "button",
        style: { background: c },
        "aria-label": L("Cor"),
        onclick: () => {
          color = c;
          $$(".swatch", swatches).forEach((x) =>
            x.classList.toggle("on", x === b)
          );
        },
      });

      return b;
    })
  );

  let m;

  m = modal({
    title: isNew ? L("Nova personalidade") : L("Editar {0}", p.name),
    wide: true,

    body: h(
      "div.form",
      null,

      h(
        "div.row",
        null,
        h("div.field", null, h("label", null, L("Nome")), name),
        h("div.field", null, h("label", null, L("Cor")), swatches)
      ),

      h(
        "div.field",
        null,
        h("label", null, L("Prompt de sistema")),
        prompt,
        h(
          "small",
          null,
          L(
            "Entra depois do prompt geral das configurações e antes das instruções do projeto."
          )
        )
      )
    ),

    foot: [
      h("button.btn", { onclick: () => m.close() }, L("Cancelar")),
      h(
        "button.btn.primary",
        {
          onclick: () => {
            const n = name.value.trim();

            if (!n) {
              toast(L("Dê um nome à personalidade."), "err");
              return;
            }

            if (isNew)
              S.personas.push({
                id: uid(),
                name: n,
                color,
                prompt: prompt.value.trim(),
              });
            else
              Object.assign(p, { name: n, color, prompt: prompt.value.trim() });

            savePersonas();
            m.close();
            renderPersonasPage();
            updatePickers();
            renderMessages(false);

            toast(isNew ? L("Personalidade criada") : L("Personalidade salva"));
          },
        },
        isNew ? L("Criar") : L("Salvar")
      ),
    ],
  });
}

function fillPersonaPop() {
  const pop = $("#pop-persona");
  pop.innerHTML = "";

  const c = cur();
  const curP = personaOf(c);

  const pick = (id) => {
    if (c) {
      c.personaId = id;
      saveConvs();
    } else S.draftPersona = id;

    closePops();
    updatePickers();
    renderMessages(false);
  };

  pop.append(
    h(
      "div.pop-head",
      null,
      h(
        "span",
        null,
        c
          ? L("Personalidade desta conversa")
          : L("Personalidade da próxima conversa")
      )
    )
  );

  pop.append(
    h(
      "button.menu-item" + (!curP ? ".hl" : ""),
      { onclick: () => pick(null) },
      h("span.p-dot", { style: { background: "var(--line-2)" } }),
      h(
        "span.mi-main",
        null,
        L("Sem personalidade"),
        h("span.mi-sub", null, L("Só o prompt geral das configurações"))
      )
    )
  );

  for (const p of allPersonas()) {
    pop.append(
      h(
        "button.menu-item" + (curP?.id === p.id ? ".hl" : ""),
        { onclick: () => pick(p.id) },
        h("span.p-dot", { style: { background: p.color } }),
        h(
          "span.mi-main",
          null,
          p.plugin ? `${p.name} (${p.plugin})` : p.name,
          h("span.mi-sub", null, (p.description || p.prompt).split("\n")[0])
        )
      )
    );
  }

  pop.append(
    h(
      "div.pop-foot",
      null,
      h(
        "button.btn.ghost.sm.wide",
        {
          onclick: () => {
            closePops();
            setView("personas");
          },
        },
        ic("gear"),
        L("Gerenciar personalidades")
      )
    )
  );
}

function renameConv(c, row) {
  const name = row.querySelector(".conv-name");

  const inp = h("input", { value: c.title });

  name.replaceWith(inp);
  inp.focus();
  inp.select();

  let finished = false;

  const done = () => {
    if (finished) return;
    finished = true;
    c.title = inp.value.trim() || c.title;
    c.titled = true;
    saveConvs();
    renderConvList();
    renderChatTitle();
  };

  inp.addEventListener("keydown", (e) => {
    if (e.key === "Enter") done();
    if (e.key === "Escape") {
      finished = true;
      renderConvList();
    }
  });

  inp.addEventListener("blur", done);

  inp.addEventListener("click", (e) => e.stopPropagation());
}

function renderChatTitle() {
  const c = cur();

  $("#chat-title").textContent = c ? c.title : L("Nova tarefa");

  document.title =
    c && c.messages.length
      ? L("{0} - llama studio", c.title)
      : L("llama studio");

  const sub = $("#chat-sub");
  sub.innerHTML = "";

  // cabeçalho: só onde a conversa está (projeto ou pasta); os controles ficam na barra de baixo

  const chip = (cls, title, onclick, ...kids) =>
    h("button.hchip" + cls, { title, onclick }, ...kids);

  const proj = projectOf(c);

  if (proj)
    sub.append(
      chip(
        ".hc-proj",
        L("Projeto · {0}", proj.dir),
        (e) => {
          e.stopPropagation();
          editProject(proj);
        },
        ic("folder"),
        h("span.t", null, proj.name),

        basename(proj.dir) &&
          basename(proj.dir).toLowerCase() !== proj.name.toLowerCase()
          ? h("span.dim", null, basename(proj.dir))
          : null
      )
    );

  // ramo: de onde veio (clicar abre a original, se ainda existir)
  if (c?.forkOf) {
    const orig = S.convs.find((x) => x.id === c.forkOf.id);
    sub.append(
      chip(
        ".hc-fork",
        orig ? L("Abrir a conversa original") : L("A conversa original foi apagada"),
        () => orig && selectConv(orig.id),
        ic("branch"),
        h("span.t", null, L("ramo de {0}", orig ? orig.title : c.forkOf.title || "?"))
      )
    );
  }

  // personalidade, modelo, habilidades e conectores ficam só na barra de baixo

  if (c?.compactions)
    sub.append(
      h(
        "span.hnote",
        {
          title: L("O começo da conversa foi resumido para caber no contexto"),
        },
        ic("archive"),
        L("compactada {0}x", c.compactions)
      )
    );
}

function fillConvMenu() {
  const pop = $("#pop-conv");
  pop.innerHTML = "";

  const c = cur();

  if (!c) {
    pop.append(h("div.pop-empty", null, L("Nenhuma conversa aberta.")));
    return;
  }

  pop.append(
    h(
      "button.menu-item",
      {
        onclick: async () => {
          closePops();
          const t = await promptBox(
            L("Renomear conversa"),
            L("Título"),
            c.title,
            L("Renomear")
          );
          if (t) {
            c.title = t;
            c.titled = true;
            saveConvs();
            renderConvList();
            renderChatTitle();
          }
        },
      },
      ic("edit"),
      L("Renomear")
    ),

    h(
      "button.menu-item",
      {
        onclick: () => {
          closePops();
          exportConv(c);
        },
      },
      ic("download"),
      L("Exportar como Markdown")
    ),

    S.settings.tools.ask
      ? h(
          "button.menu-item",
          {
            onclick: () => {
              closePops();
              c.noAsk = !c.noAsk;
              saveConvs();
              toast(c.noAsk ? L("Nesta conversa o modelo decide sem perguntar") : L("Nesta conversa o modelo pode perguntar com sugestões"));
            },
          },
          ic("chat"),
          h("span.mi-main", null, L("Perguntas com sugestões"), h("span.mi-sub", null, c.noAsk ? L("Desligadas nesta conversa") : L("Ligadas: o modelo pergunta quando a escolha é sua")))
        )
      : "",

    h(
      "button.menu-item",
      {
        onclick: () => {
          closePops();
          forkConv(c, c.messages.length - 1);
        },
      },
      ic("branch"),
      L("Ramificar conversa")
    ),

    h(
      "button.menu-item",
      {
        onclick: () => {
          closePops();
          showAbStats();
        },
      },
      ic("scale"),
      L("Placar das comparações")
    ),

    h(
      "button.menu-item",
      {
        onclick: () => {
          closePops();
          compactNow(c);
        },
      },
      ic("archive"),
      L("Compactar agora")
    ),

    h(
      "button.menu-item",
      {
        onclick: () => {
          closePops();
          manualDialog(c);
        },
      },
      ic("book"),
      L("Manual do projeto")
    ),

    h(
      "button.menu-item",
      {
        onclick: () => {
          closePops();
          skillFromConv(c);
        },
      },
      ic("sparkles"),
      L("Criar habilidade desta conversa")
    ),

    h(
      "button.menu-item",
      {
        onclick: () => {
          closePops();
          showMap(c);
        },
      },
      ic("folder"),
      L("Mapa da pasta (pré-leitura)")
    ),

    h(
      "button.menu-item",
      {
        onclick: () => {
          closePops();
          c.autoApprove = !c.autoApprove;
          saveConvs();
          toast(
            c.autoApprove
              ? L("Ferramentas liberadas nesta conversa")
              : L("Confirmação reativada")
          );
        },
      },
      ic("check"),
      c.autoApprove
        ? L("Voltar a pedir confirmação")
        : L("Permitir ferramentas sem perguntar")
    ),

    h("div.menu-sep"),

    h(
      "button.menu-item.danger",
      {
        onclick: () => {
          closePops();
          deleteConv(c);
        },
      },
      ic("trash"),
      L("Apagar conversa")
    )
  );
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

function fillExportPop() {
  const pop = $('#pop-export'); pop.innerHTML = '';
  const c = cur();
  if (!c?.messages.length) { pop.append(h('div.pop-head', null, L('A tarefa ainda está vazia.'))); return; }
  const item = (icon, t, sub, fn) => h('button.menu-item', { onclick: () => { closePops(); fn(); } }, ic(icon), h('span.mi-main', null, t, h('span.mi-sub', null, sub)));
  pop.append(h('div.pop-head', null, L('Exportar a tarefa')),
    item('file', L('Salvar como PDF'), L('Abre a janela de impressão: escolha "Salvar como PDF"'), () => printConv(c)),
    item('download', L('Salvar como Markdown'), L('Um arquivo .md na pasta de trabalho'), () => exportConv(c)),
    item('globe', L('Salvar como página'), L('Um arquivo .html que abre em qualquer navegador'), () => api('/api/export', { name: c.title, text: convHtml(c), ws: wsOf(c), ext: 'html' }).then((r) => { toast(L('Tarefa salva em ') + r.path); api('/api/reveal', { path: r.path, ws: wsOf(c) }).catch(() => {}); }).catch((e) => toast(e.message, 'err'))),
    item('copy', L('Copiar tudo'), L('O texto da tarefa inteira'), () => navigator.clipboard.writeText(c.messages.filter((m) => m.role === 'user' || m.role === 'assistant').map((m) => (m.role === 'user' ? L('Você') : 'llama') + ':\n' + (m.role === 'user' ? userContent(m) : splitThink(String(m.content || '')).text)).join('\n\n')).then(() => toast(L('Copiado')))));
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

/**

 * Transforma `a` em `b` mexendo só no que mudou. Elementos que continuam iguais não são

 * recriados, então um clique ou rolagem no meio de uma atualização não se perde.

 */

/* Passos já concluídos de uma resposta em andamento não mudam mais: em vez de recriar e comparar cada cartão de
   ferramenta a cada quadro (numa tarefa longa, milhares de nós por quadro), o render vivo põe um marcador leve que
   aponta para o elemento real, e o morph só confere que é o mesmo. */
const FROZEN = new WeakMap(); // mensagem -> { sig, els }
let FREEZE_OK = false; // só no redesenho do último bloco (morph)
let FROZEN_PEND = [];

function frozenPh(real) {
  const ph = document.createElement(real.nodeName);
  ph.className = 'tl-item'; // achável por unfreeze mesmo dentro de um grupo de passos
  if (real.dataset?.k) ph.dataset.k = real.dataset.k;
  ph._frz = real;
  return ph;
}

function unfreeze(node) {
  if (node._frz) return node._frz;
  if (node.nodeType === 1 && FREEZE_OK) {
    for (const el of node.querySelectorAll(".tl-item")) if (el._frz) el.replaceWith(el._frz);
  }
  return node;
}

/** Atualiza `a` para ficar igual a `b` mexendo só no que mudou; devolve o nó que ficou no documento.
 *  Filhos com data-k (passos, grupos) são casados pela chave, não pela posição: um passo novo no meio, ou um
 *  grupo que se forma, não faz todos os de depois serem recriados (o que piscava, fechava o que estava aberto
 *  e recarregava as prévias). */
function morph(a, b) {
  if (b._frz) {
    if (a !== b._frz) a.replaceWith(b._frz);
    return b._frz;
  }
  if (
    a.nodeType !== b.nodeType ||
    a.nodeName !== b.nodeName ||
    (a.nodeType === 1 && a.dataset.id !== b.dataset.id) ||
    (a.nodeType === 1 && (a.dataset.k || '') !== (b.dataset.k || ''))
  ) {
    const n = unfreeze(b);
    a.replaceWith(n);
    return n;
  }

  if (a.nodeType === 3 || a.nodeType === 8) {
    if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
    return a;
  }

  if (a.nodeType !== 1) return a;

  // prévia montada (iframe): tirar ou mexer recarregaria a página; mesma chave = fica como está
  if (a.dataset.keep && a.dataset.keep === b.dataset.keep) return a;

  for (const { name } of [...a.attributes])
    if (!b.hasAttribute(name)) a.removeAttribute(name);

  for (const { name, value } of [...b.attributes])
    if (a.getAttribute(name) !== value) a.setAttribute(name, value);

  if (a.nodeName === "DETAILS" && a.open !== b.open) a.open = b.open;

  // nos elementos reaproveitados, os eventos passam a ser os do render novo

  if (b._h) for (const [ev, fn] of Object.entries(b._h)) listen(a, ev, fn);

  const ak = [...a.childNodes];
  const bk = [...b.childNodes];

  if (bk.some(morphKey)) { morphKeyed(a, ak, bk); return a; }

  const n = Math.min(ak.length, bk.length);

  for (let i = 0; i < n; i++) morph(ak[i], bk[i]);

  for (let i = n; i < bk.length; i++) a.appendChild(unfreeze(bk[i]));

  for (let i = n; i < ak.length; i++) ak[i].remove();
  return a;
}

function morphKey(n) { return n.nodeType === 1 ? n.dataset.k || null : null; }

function morphKeyed(a, ak, bk) {
  const byKey = new Map();
  const free = [];
  for (const n of ak) { const k = morphKey(n); if (k && !byKey.has(k)) byKey.set(k, n); else free.push(n); }
  const used = new Set();
  let fi = 0;
  let prev = null;
  for (const bn of bk) {
    const k = morphKey(bn);
    let old = null;
    if (k) { old = byKey.get(k) || null; if (old && used.has(old)) old = null; }
    else {
      for (let j = fi; j < free.length; j++) {
        const f = free[j];
        if (used.has(f) || f.nodeType !== bn.nodeType || f.nodeName !== bn.nodeName) continue;
        old = f; if (j === fi) fi++; break;
      }
    }
    let node;
    if (old) { used.add(old); node = morph(old, bn); } else node = unfreeze(bn);
    const want = prev ? prev.nextSibling : a.firstChild;
    if (node !== want) a.insertBefore(node, want);
    prev = node;
  }
  // o que sobrou (passos que sumiram) sai
  let rest = prev ? prev.nextSibling : a.firstChild;
  while (rest) { const nx = rest.nextSibling; rest.remove(); rest = nx; }
}

function blocksOf(conv) {
  const out = [];
  let ai = null;

  conv.messages.forEach((m, i) => {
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

function toBottom() {
  const el = $("#messages");
  el.scrollTop = el.scrollHeight;
  followBottom = true;
  const b = $("#to-end");
  if (b && b.classList.contains("on")) b.classList.remove("on");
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
      if (pinned()) { box.scrollTop = box.scrollHeight; return; }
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

/** Botão "↓" quando você está lendo mais acima. */
function drawToEnd() {
  const box = $("#messages");
  if (!box) return;
  let b = $("#to-end");
  const show = !followBottom && box.scrollHeight - box.scrollTop - box.clientHeight > 200;
  if (!b) {
    if (!show) return;
    b = h("button.to-end#to-end", { type: "button", title: L("Ir para o fim"), "aria-label": L("Ir para o fim"), onclick: () => { box.scrollTo({ top: box.scrollHeight, behavior: scrollMotion() }); followBottom = true; setTimeout(drawToEnd, prefersReducedMotion() ? 0 : 400); } }, ic("down"));
    box.parentElement.append(b);
  }
  b.classList.toggle("on", show);
  if (show) b.classList.toggle("live", running(cur()));
}

function initScrollFollow() {
  const el = $("#messages");
  if (!el) {
    // elemento ainda não no DOM; tenta novamente após 500ms
    setTimeout(initScrollFollow, 500);
    return;
  }

  const mark = () => {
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
      // só gestos da pessoa mudam o modo; as rolagens do próprio app não contam

      // arrastando a barra de rolagem (botão pressionado) também conta, por mais que demore
      if (pressing || Date.now() - userScrollAt < 800) followBottom = nearBottom();
      scrollAnchor = captureAnchor();
      drawToEnd();
    },
    { passive: true }
  );
}

let rafPending = false;

function scheduleRender() {
  if (S.runs.size) renderConvListSoon();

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

const renderConvListSoon = debounce(() => renderConvList(), 300);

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


  // iniciar polling do status NIM

  maybeStartNimPoll();
}

/* --- contador do NVIDIA NIM no rodapé do cartão da conversa --- */
// Só aparece quando a conversa aberta roda num provedor NIM. O servidor é quem segura a fila (src/nim.rs);
// aqui é só o mostrador: pedidos na janela de 60 s, e quanto falta para abrir vaga quando enche.
const NIM = { timer: 0, data: null, at: 0 };

// O medidor vale para toda conversa numa API: com limite configurado (o NIM vem com 40/min), com o limite que
// a própria API informa nos cabeçalhos, ou só contando os pedidos do último minuto.
function limitApi() { return mainApiForChat() || null; }
function isNimModel() { return !!limitApi(); }

function maybeStartNimPoll() {
  const el = $("#nim-meter");
  if (!el) return;
  if (S.view !== "chat" || !isNimModel()) { stopNimPoll(); el.hidden = true; $("#lim-warn") && ($("#lim-warn").hidden = true); return; }
  if (NIM.timer) { drawNimMeter(); return; }
  updateNimStatusChat();
  // de segundo em segundo: redesenha a contagem regressiva; consulta o servidor a cada 3 s (1 s com resposta em curso)
  NIM.timer = setInterval(() => {
    if (S.view !== "chat" || !isNimModel()) return maybeStartNimPoll();
    const every = S.runs.size || NIM.data?.wait_secs || NIM.data?.waiting ? 1000 : 3000;
    if (Date.now() - NIM.at >= every - 50) updateNimStatusChat(); else drawNimMeter();
  }, 1000);
}

function stopNimPoll() { clearInterval(NIM.timer); NIM.timer = 0; }

async function updateNimStatusChat() {
  NIM.at = Date.now();
  const a = limitApi();
  try { NIM.data = await api("/api/limit-status?id=" + encodeURIComponent(a?.id || "")); NIM.api = a; } catch { /* servidor fora: mantém o último */ }
  drawNimMeter();
}

/** Tudo o que se sabe do limite agora, num formato só (o medidor, o painel e o aviso leem daqui). */
function limitModel() {
  const d = NIM.data; const a = limitApi();
  if (!d || !a || NIM.api?.id !== a.id) return null;
  const age = Math.floor((Date.now() - NIM.at) / 1000);
  const left = (n) => Math.max(0, (n || 0) - age);
  const seen = d.seen || {};
  const hdr = seen.api || null;
  const m = { name: d.nim ? "NVIDIA NIM" : a.name || a.id, short: d.nim ? "NIM" : a.name || a.id, rows: [], src: [], rot: d.rot, used: 0, max: 0, pct: 0, wait: 0, level: "lo", min: seen.min || 0 };
  // por minuto: o configurado manda (o studio segura a fila); senão, o que a API informa
  if (d.limited && d.max > 0) {
    m.used = d.used || 0; m.max = d.max; m.wait = left(d.wait_secs); m.win = 'min';
    m.pct = Math.min(100, (m.used / (d.budget || d.max)) * 100);
    m.rows.push({ k: L("Por minuto"), v: m.wait ? L("{0} de {1} · vaga em {2} s", m.used, m.max, m.wait) : L("{0} de {1}", m.used, m.max), pct: m.pct });
    m.src.push(d.nim ? L("NIM: 40 por minuto") : L("configurado por você"));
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
  if (d.rot) m.rows.push({ k: L("Chave"), v: L("{0} de {1} (rotação)", d.rot.cur, d.rot.n) });
  const rf = d.refused || (seen.r429 ? { ago: seen.r429.ago, wait: seen.r429.wait } : null);
  if (rf) { m.refused = { ago: rf.ago, wait: left(rf.wait), why: rf.why || "", model: rf.model || "" }; m.rows.push({ k: L("Recusa da API"), v: L("erro 429 há {0}", limWait(rf.ago)) + (m.refused.wait ? " · " + L("espera {0}", limWait(m.refused.wait)) : ""), bad: true }); }
  m.waiting = d.waiting || 0;
  m.level = m.dayOut || m.wait > 0 ? "full" : m.refused?.wait ? "refused" : m.pct >= 80 ? "hi" : m.pct >= 50 ? "mid" : "lo";
  return m;
}
const limNum = (n) => (n >= 1e6 ? L("{0} mi", (n / 1e6).toFixed(1).replace(/\.0$/, "")) : n >= 1e3 ? L("{0} mil", Math.round(n / 1e3)) : String(n));
const limWait = (s) => (s >= 3600 ? L("{0} h", Math.round(s / 360) / 10) : s >= 60 ? L("{0} min", Math.round(s / 60)) : L("{0} s", s));

function drawNimMeter() {
  const el = $("#nim-meter");
  if (!el) return;
  const m = limitModel();
  const warn = $("#lim-warn");
  if (!m) { el.hidden = true; if (warn) warn.hidden = true; return; }
  el.hidden = false;
  el.className = "lim-chip " + m.level;
  // anel: quanto da janela já foi usado (sem limite conhecido, fica vazio e mostra só o contador)
  const r = 6, C = 2 * Math.PI * r, f = m.max ? (m.pct / 100) * C : 0;
  const txt = m.dayOut ? L("limite do dia") : m.wait ? L("vaga em {0}s", m.wait) : m.refused?.wait ? L("429 · {0}s", m.refused.wait) : m.max ? `${m.used}/${m.max}` : L("{0}/min", m.min);
  el.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="${r}" class="lr-bg"/><circle cx="8" cy="8" r="${r}" class="lr-fg" stroke-dasharray="${f.toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 8 8)"/></svg><span><span class="meter-label">${esc(L("Pedidos"))}</span>${esc(txt)}</span>`;
  el.title = L("Limite de pedidos de {0}: {1}", m.name, m.rows.map((x) => x.k + " " + x.v).join("; "));
  el.setAttribute("aria-label", el.title);
  if ($("#pop-limits")?.classList.contains("open")) fillLimitsPop();
  // aviso acima da caixa de texto: só quando importa
  if (warn) {
    const msg = m.dayOut ? L("Os pedidos do dia em {0} acabaram. Até a meia-noite UTC as mensagens vão para outra API ou para o modelo local.", m.name)
      : m.wait ? (m.waiting ? L("Na fila de {0}: {1} pedido(s) esperando; vaga em {2} s. Eles saem sozinhos.", m.name, m.waiting, m.wait) : L("Limite por minuto de {0} atingido: o próximo pedido espera {1} s.", m.name, m.wait))
      : m.refused?.wait ? L("{0} recusou o último pedido (erro 429). O studio espera {1} e tenta de novo.", m.name, limWait(m.refused.wait))
      : m.pct >= 80 && m.max ? L("Perto do limite de {0}: {1}/{2}{3}. Os próximos pedidos podem esperar alguns segundos.", m.name, m.used, m.max, m.win === 'day' ? L(" hoje") : m.win === 'min' ? L(" por minuto") : "")
      : "";
    warn.hidden = !msg;
    if (msg) { warn.className = "lim-warn " + m.level; warn.replaceChildren(h("span", { html: svg("clock" in ICONS ? "clock" : "info") }), h("span", null, msg)); }
  }
}

function fillLimitsPop() {
  const pop = $("#pop-limits"); const m = limitModel();
  if (!pop) return;
  if (!m) { pop.replaceChildren(h("div.pop-head", null, L("Sem API nesta conversa"))); return; }
  pop.replaceChildren(
    h("div.lim-head", null, h("b", null, m.name), m.waiting ? h("span.muted.small", null, L("{0} na fila", m.waiting)) : null),
    ...m.rows.map((r) => h("div.lim-row" + (r.bad ? ".bad" : ""), null,
      h("div.lim-line", null, h("span", null, r.k), h("span.lim-v", null, r.v)),
      r.pct != null ? h("div.lim-bar", null, h("i", { style: { width: r.pct.toFixed(0) + "%" }, class: r.pct >= 80 ? "hi" : r.pct >= 50 ? "mid" : "" })) : null)),
    m.refused?.why ? h("div.lim-why", null, L("A API disse: {0}", m.refused.why)) : null,
    h("div.lim-foot", null,
      h("span.muted", null, m.src.length ? L("Fonte: {0}", m.src.join(" + ")) : L("Sem limite conhecido")),
      h("button.linklike", { type: "button", onclick: () => { closePops(); openSettings("api"); } }, L("Ajustar limites"))));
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
      if (v == null) continue;
      if (typeof v === "string") s += `|${k}${v.length}${v.length > 60 ? v.slice(0, 24) + v.slice(-24) : v}`;
      else if (typeof v !== "object") s += `|${k}=${v}`;
      else if (Array.isArray(v)) s += `|${k}[${v.length}]`;
      else s += `|${k}{${Object.keys(v).length}}`;
    }
    for (const t of m.tool_calls || []) { ids.add(t.id); s += `|${t.id}:${(t.function?.arguments || "").length}`; }
    if (m.tool_call_id) ids.add(m.tool_call_id);
  }
  // o que você abriu ou fechou dentro dele
  const tag = "-" + b.start;
  for (const set of [S.openTools, S.closedThink]) {
    s += "#";
    for (const k of set) if (ids.has(k) || k.endsWith(tag) || k.includes(tag + "-")) s += k + ",";
  }
  return s;
}

let renderedConv;
function renderMessages(onlyLast) {
  const box = $("#messages");

  if (!box) return; 

  const conv = cur();

  // redesenho completo só vai para o fim ao trocar de conversa (ou se você já estava no fim): antes ele sempre
  // descia, e qualquer evento (aprovação, fim da resposta, configuração) tirava você do ponto em que estava lendo
  const switched = renderedConv !== (conv && conv.id);
  renderedConv = conv && conv.id;
  if (switched) followBottom = true;
  const stick = switched || pinned();
  const anchor = stick ? null : captureAnchor();

  if (!conv || !conv.messages.length) {
    box.innerHTML = "";
    box.append(renderEmpty());
    drawChatHistory(conv, []);
    coordTick();
    drawActivitySoon();
    return;
  }

  const all = blocksOf(conv);
  drawChatHistory(conv, all);
  // conversa longa: só os últimos blocos ficam no documento (os de cima entram pelo botão "anteriores")
  const shown = Math.min(all.length, MSG_WINDOW.get(conv.id) || MSG_PAGE);
  const blocks = all.slice(all.length - shown);
  const hidden = all.length - blocks.length;

  // o marcador de compactação não é bloco: conta só os blocos, senão tudo seria recriado a cada quadro

  if (
    onlyLast &&
    box.lastElementChild?.dataset.start == blocks[blocks.length - 1].start &&
    box.querySelectorAll(":scope > [data-start]").length === blocks.length
  ) {
    // rolagem interna (raciocínio, código) sobrevive à troca do bloco; no fim, segue o texto

    const inner = new Map(
      $$(".think-body", box.lastElementChild).map((e) => [
        e.dataset.key,
        e.scrollHeight - e.scrollTop - e.clientHeight < 24,
      ])
    );

    // atualiza no lugar (sem trocar os elementos): cliques, seleção e rolagem continuam funcionando

    FREEZE_OK = true;
    FROZEN_PEND = [];
    try {
      morph(
        box.lastElementChild,
        renderBlock(blocks[blocks.length - 1], conv, true)
      );
      // só elementos que estão de fato no documento entram no cache (o morph reaproveita os antigos)
      for (const p of FROZEN_PEND) {
        const els = [...box.lastElementChild.querySelectorAll(`.tl-item[data-fz="${p.key}"]`)];
        if (els.length) FROZEN.set(p.m, { sig: p.sig, els });
      }
    } finally { FREEZE_OK = false; FROZEN_PEND = []; }

    for (const e of $$(".think-body", box.lastElementChild))
      if (inner.get(e.dataset.key) !== false) e.scrollTop = e.scrollHeight;

  } else {
    // redesenho completo: blocos que não mudaram são reaproveitados (mesmo elemento, sem recriar o markdown e os
    // cartões); só o último bloco e os que mudaram são refeitos. Os que ficam no lugar nem saem do documento,
    // então prévias (iframes) não recarregam e a rolagem não pula.
    const old = new Map();
    for (const el of box.querySelectorAll(":scope > [data-start]")) old.set(el.dataset.start, el);
    const gsig = globalSig(conv);
    const list = [];

    if (hidden)
      list.push(
        h(
          "div.msg-more",
          null,
          h(
            "button.btn.sm",
            {
              onclick: () => {
                // mantém o que estava na tela no mesmo lugar depois de pôr os de cima
                const before = box.scrollHeight - box.scrollTop;
                MSG_WINDOW.set(conv.id, shown + MSG_PAGE);
                renderMessages(false);
                box.scrollTop = box.scrollHeight - before;
              },
            },
            ic("up"),
            L("Mostrar {0} anteriores", Math.min(hidden, MSG_PAGE))
          ),
          hidden > MSG_PAGE
            ? h(
                "button.link.small",
                {
                  onclick: () => {
                    MSG_WINDOW.set(conv.id, all.length);
                    renderMessages(false);
                    box.scrollTop = 0;
                  },
                },
                L("todas ({0})", hidden)
              )
            : null
        )
      );

    const cut = conv.compactCut || 0;
    let marked = false;

    blocks.forEach((b, i) => {
      if (cut && !marked && b.start >= cut) {
        marked = true;
        list.push(compactMark(conv));
      }
      const isLast = i === blocks.length - 1;
      const sig = isLast ? null : blockSig(b, gsig);
      const prev = old.get(String(b.start));
      if (sig && prev && prev._sig === sig) list.push(prev);
      else if (isLast && prev && !switched) {
        // o bloco que está rodando (ou o último) é atualizado no lugar: prévias não recarregam, a seleção e o que
        // está aberto ficam, e nada pisca
        const el = morph(prev, renderBlock(b, conv, true));
        el._sig = null;
        list.push(el);
      } else {
        const el = renderBlock(b, conv, isLast);
        el._sig = sig;
        list.push(el);
      }
    });

    let at = box.firstChild;
    for (const n of list) {
      if (n === at) { at = at.nextSibling; continue; }
      box.insertBefore(n, at);
    }
    while (at) { const nx = at.nextSibling; if (at._sizeWatched) sizeObs?.unobserve(at); at.remove(); at = nx; }
  }

  if (stick) toBottom();
  else { restoreAnchor(anchor); scrollAnchor = captureAnchor(); drawToEnd(); }
  watchSizes();
  coordTick();
  markVisibleHistory();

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
}

function renderSimpleEmpty() {
  const starters = [
    ['mail', L('Escreva um e-mail educado pedindo para remarcar uma reunião para a semana que vem')],
    ['sparkles', L('Explique de um jeito simples, como se eu tivesse 12 anos: o que é inflação?')],
    ['list', L('Me ajude a montar uma lista de compras para uma semana de almoços saudáveis')],
    ['edit', L('Corrija o português deste texto e deixe mais claro: ')],
  ];
  return h('div.empty.simple-empty', null,
    h('div.empty-mark', null, 'L'),
    h('h2', null, L('Pergunte o que quiser')),
    h('p', null, L('Escreva do jeito que você falaria com uma pessoa. Se quiser, toque no microfone e fale.')),
    h('div.starters', null, starters.map(([icon, s]) => h('button.starter', { onclick: () => { setEditorText(s); focusEditor(true); } }, ic(icon in ICONS ? icon : 'chat'), h('span', null, s)))));
}

function renderEmpty() {
  if (simpleMode()) return renderSimpleEmpty();
  // 3.0: só a marca e uma frase; a caixa de mensagem fica no meio da tela e, embaixo dela, a pasta e as ideias
  return h('div.empty.home-hero', null,
    h('div.empty-mark', null, 'L'),
    h('h2', null, L('O llama studio facilita o seu trabalho.')),
    h('p', null, S.info?.cloud ? L('Peça do seu jeito. Ele planeja, faz e mostra o resultado, na sua nuvem.') : L('Peça do seu jeito. Ele planeja, faz e mostra o resultado, no seu computador.')));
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

let HOME_CAT = null;
function renderHomeExtras() {
  const box = $('#home-extras');
  if (!box) return;
  const empty = !cur()?.messages?.length;
  box.hidden = !empty || simpleMode();
  if (box.hidden) { box.replaceChildren(); return; }
  const proj = projectOf(cur());
  const folder = proj ? proj.name : usesConversationWorkspace(cur()) ? L('Escolher pasta') : basename(S.ws.path || '') || L('Escolher pasta');
  const chips = h('div.home-chips', null,
    h('div.pick-wrap', null,
      h('button.home-chip', { type: 'button', title: S.ws.path || '', onclick: () => togglePop('#pop-ws-home', () => fillWsPop('#pop-ws-home')) }, ic('folder'), h('span', null, folder)),
      h('div.popover.down', { id: 'pop-ws-home' })),
    h('span.home-chip.static', { title: S.info?.cloud ? L('Rodando na nuvem') : L('Rodando no seu computador') }, ic(S.info?.cloud ? 'cloud' : 'monitor'), h('span', null, S.info?.cloud ? L('Nuvem') : L('Local'))));
  const cats = HOME_CATS();
  const strip = h('div.home-cats', null, ...cats.map(([icon, name, ex]) => h('button.home-cat' + (HOME_CAT === name ? '.on' : ''), { type: 'button', onclick: () => {
    if (!ex) { setView('bots'); botNewDialog(); return; }
    HOME_CAT = HOME_CAT === name ? null : name; renderHomeExtras();
  } }, ic(icon in ICONS ? icon : 'sparkles'), h('span', null, name))));
  const scroll = (d) => strip.scrollBy({ left: d * 240, behavior: scrollMotion() });
  const row = h('div.home-cats-row', null, h('button.home-arrow', { type: 'button', 'aria-label': L('Voltar'), onclick: () => scroll(-1) }, ic('chev')), strip, h('button.home-arrow.right', { type: 'button', 'aria-label': L('Mais'), onclick: () => scroll(1) }, ic('chev')));
  const cat = cats.find((c) => c[1] === HOME_CAT);
  const examples = cat?.[2] ? h('div.home-examples', null, ...cat[2].map((t) => h('button.home-example', { type: 'button', onclick: () => { setEditorText(t); focusEditor(true); } }, ic('chev'), h('span', null, t)))) : null;
  box.replaceChildren(chips, row, examples);
}

function compactMark(conv) {
  const d = h(
    "details.compact-mark",
    null,

    h(
      "summary",
      null,
      ic("archive"),
      h(
        "span",
        null,
        L(
          "Conversa compactada{0}: {1} foi resumido para o modelo",
          conv.compactions > 1 ? L(" {0} vezes", conv.compactions) : "",
          conv.compactHead
            ? L("o trecho entre o primeiro pedido e aqui")
            : L("o que vem antes daqui")
        )
      ),
      h("span.cm-see", null, L("ver resumo"))
    ),

    h("div.md", { html: md(conv.summary || "") })
  );

  return d;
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

function waitProgress(msg) {
  const pp = promptProgress(msg);

  const secs = msg?._t0 ? Math.floor((Date.now() - msg._t0) / 1000) : 0;

  waitTicker();

  if (!pp) {
    return h(
      "div.wprog.indet",
      null,
      h("div.wprog-bar", null, h("i")),

      h(
        "div.wprog-txt",
        null,
        msg?._retry
          ? msg._retry
          : msg?._pp
          ? L("Contexto já estava pronto; começando a responder")
          : L("Preparando a resposta"),
        secs >= 2 ? L(" · {0}s", secs) : ""
      )
    );
  }

  const pct = Math.round(pp.frac * 100);

  const txt =
    pp.frac >= 1
      ? L("Contexto lido; começando a responder")
      : L(
          "Lendo o contexto: {0} de {1} tokens · {2}%{3}",
          pp.done.toLocaleString(LOCALE),
          pp.all.toLocaleString(LOCALE),
          pct,
          pp.left
            ? L(" · faltam ") + fmtLeft(pp.left)
            : secs >= 2
            ? L(" · {0}s", secs)
            : ""
        );

  // releitura grande: diz por quê (o cache só vale até onde o pedido é igual ao anterior)

  const big = pp.all > Math.max(2000, (pp.all + pp.cached) * 0.3);

  const why =
    big && pp.frac < 1 && msg._why ? L("Relendo porque {0}.", msg._why) : "";

  return h(
    "div.wprog" + (pp.frac >= 1 ? ".full" : ""),
    {
      title: pp.cached
        ? L(
            "{0} tokens já estavam no cache e não precisam ser lidos de novo.",
            pp.cached.toLocaleString(LOCALE)
          )
        : L("Nada veio do cache: o pedido inteiro é lido."),
    },

    h("div.wprog-bar", null, h("i", { style: { width: pct + "%" } })),
    h("div.wprog-txt", null, txt),
    why ? h("div.wprog-why", null, why) : null
  );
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
  const send = $("#send");
  if (!send) return;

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

  send.classList.toggle("ring", !!waiting);

  send.classList.toggle("ring-indet", !!waiting && !pp);

  send.style.setProperty("--p", pp ? Math.round(pp.frac * 100) + "%" : "0%");
}

/** Onde o subagente rodou: numa API externa (qual, modelo e tokens) ou no modelo local. */

function runOnChip(res) {
  const r = res.runOn;

  if (r.local)
    return h(
      "span.tag.run-on",
      {
        title: r.fell
          ? L(
              "A API falhou ({0}) e o subagente continuou no modelo local.",
              res.apiErr || ""
            )
          : L("Rodou no modelo local, num slot separado da conversa."),
      },
      ic("cpu"),
      r.fell ? L("local (API falhou)") : L("local")
    );

  return h(
    "span.tag.run-on.api",
    {
      title: L(
        "Rodou pela API {0} ({1}){2}",
        r.api,
        r.model,
        res.apiTokens
          ? L(", {0} tokens", res.apiTokens.toLocaleString(LOCALE))
          : ""
      ) + (r.moved ? " " + L("Assumiu a tarefa depois que {0} falhou ({1}).", r.moved, res.apiErr || "") : ""),
    },
    ic("globe"),
    `${r.api}${res.apiTokens ? " · " + fmtK(res.apiTokens) : ""}`
  );
}

function renderBlock(b, conv, isLast) {
  if (b.type === "user") return renderUser(b.msgs[0], b.start, conv);

  if (b.type === "error") {
    return h(
      "div.err-box",
      { dataset: { start: b.start } },
      ic("alert"),
      h("div", null, b.msgs[0].content),

      isLast && !running(conv)
        ? h(
            "button.btn.sm",
            {
              onclick: () => {
                conv.messages.splice(b.start, 1);
                runAgent(conv);
              },
            },

            ...(b.msgs[0].limit || b.msgs[0].loop
              ? [
                  ic("play"),
                  b.msgs[0].loop ? L("Continuar mesmo assim") : L("Continuar"),
                ]
              : [ic("refresh"), L("Tentar de novo")])
          )
        : null
    );
  }

  if (b.type === "notice") {
    const nm = b.msgs[0];
    if (nm.skill) {
      const draft = conv.skillDraft;
      return h("div.notice-line", { dataset: { start: b.start } }, ic(nm.icon || "sparkles"), h("span", null, nm.content),
        h("button.btn.sm", { type: "button", onclick: () => { if (draft) editSkill(null, draft); } }, L("Revisar")),
        draft?.verified ? h("button.btn.sm.primary", { type: "button", onclick: async (e) => {
          if (!draft) return;
          e.currentTarget.disabled = true;
          try {
            await api('/api/skills/save', { name: draft.name, description: draft.description, body: draft.body });
            toast(L('Habilidade criada: {0}', draft.name));
            conv.skillDraft = null; nm.skill = false; nm.content = L('Habilidade criada: {0}', draft.name);
            saveConvs(); scheduleRender(); renderSkillsPage?.();
          } catch (er) { toast(er.message, 'err'); e.currentTarget.disabled = false; }
        } }, L("Ativar")) : h("small.muted", null, L("Revise este rascunho antes de ativar.")),
        h("button.btn.sm", { type: "button", onclick: () => { conv.skillDraft = null; nm.skill = false; nm.content = L('Sugestão de habilidade descartada.'); saveConvs(); scheduleRender(); } }, L("Descartar")));
    }
    return h(
      "div.notice-line",
      { dataset: { start: b.start } },
      ic(nm.icon || "arrowUp"),
      h("span", null, nm.content)
    );
  }

  return renderAI(b, conv, isLast);
}

function pillEl(p) {
  const kind = p.kind;

  const label =
    kind === "skill"
      ? L("Habilidade")
      : kind === "mcp"
      ? L("Conector")
      : L("Arquivo");

  const name = kind === "file" ? p.name || basename(p.path) : p.name;

  const el = h(
    "span.pill.pill-" + kind,
    { title: kind === "file" ? p.path : `${label}: ${name}` },
    h("span.k", null, label + ":"),
    name
  );

  if (kind === "file" && p.path)
    el.addEventListener("click", () =>
      api("/api/reveal", { path: p.path, ws: S.ws.path }).catch((e) =>
        toast(e.message, "err")
      )
    );

  return el;
}

// "Entendi assim" (parte 2 item 4): mostra o entendimento do pedido sob a
// mensagem do usuário, só quando a confiança é baixa ou há perguntas.
// Informativo + correção — não trava o agente, que já recebeu a nota e
// já está agindo. "Corrigir" reusa o Editar existente (editFrom).
function entendimentoEl(conv, m, idx) {
  const it = m.inteligencia;
  if (!it || it.ok) return null;
  // sem reescrita: a linha "pedido entendido" era montada do texto normalizado
  // e corrompia identificadores ("src/main.rs" virava "src main rs"). O bloco
  // mostra só as perguntas — ou, sem perguntas, as suposições.
  const perguntas = (it.perguntas || []).slice(0, 2);
  const suposicoes = perguntas.length ? [] : (it.suposicoes || []).slice(0, 2);
  if (!(it.confianca < 0.75 || perguntas.length || suposicoes.length)) return null;
  return h('div.entendimento', null,
    h('div.ent-linha', null,
      ic('sparkles'),
      h('span', null, L('Entendi assim:')),
    ),
    perguntas.map((p) => h('div.ent-pergunta', null, '• ' + p)),
    suposicoes.map((s) => h('div.ent-pergunta', null, '• ' + s)),
    h('div.ent-acoes', null,
      h('button.chip', { onclick: () => { m.inteligencia.ok = true; saveConvs(); scheduleRender(); } }, L('Está certo')),
      h('button.chip', { onclick: () => {
        if (running(conv)) { toast(L('Espere a resposta terminar para corrigir.')); return; }
        editFrom(conv, idx);
      } }, L('Corrigir')),
    ),
  );
}

function renderUser(m, idx, conv) {
  const bubble = h("div.bubble");

  if (m.parts?.length) {
    for (const p of m.parts) {
      if (p.t === "text") bubble.append(p.v);
      else if (p.t === "br") bubble.append("\n");
      else bubble.append(pillEl(p));
    }
  } else bubble.append(m.content || "");

  // meta: mostra só o objetivo (ou o que falta, nas rodadas seguintes); as instruções ao modelo ficam a um clique
  if (cleanUI() && m.goal) {
    bubble.replaceChildren(...goalCard(m));
    bubble.classList.add("goal-bubble");
  }

  const imgRefs = (m.refs || []).filter(isImgRef);

  const thumbs = imgRefs.length
    ? h(
        "div.u-imgs",
        null,
        imgRefs.map((r) => {
          const data = S.imgData.get(r.path);

          if (data === undefined)
            loadImg(r.path, wsOf(conv)).then(() => scheduleRender());

          return data
            ? h("img.u-img", {
                src: data,
                alt: r.name,
                title: r.path,
                onclick: () =>
                  api("/api/reveal", { path: r.path, ws: wsOf(conv) }).catch(
                    () => {}
                  ),
              })
            : null;
        })
      )
    : null;

  // imagem descrita por outra API (o modelo da conversa não enxerga)
  const descs = m.imgDesc ? Object.values(m.imgDesc) : [];
  const descNote = descs.length
    ? h(
        "div.u-imgdesc",
        { title: descs.map((d) => d.text || d.err).join("\n\n---\n\n") },
        ic("image"),
        descs.some((d) => d.err) && !descs.some((d) => d.text)
          ? L("{0} não conseguiu descrever a imagem", descs[0].by)
          : L("Imagem descrita por {0} para o modelo da conversa", descs.find((d) => d.text)?.by || "")
      )
    : null;

  return h(
    "div.msg.msg-user",
    { dataset: { start: idx } },

    h("div.stamp", null, fmtStamp(m.ts)),

    m.peer
      ? h(
          "button.u-peer",
          { type: "button", title: L("Abrir a conversa que mandou"), onclick: () => selectConv(m.peer.id) },
          ic("chat"),
          L("Mensagem da conversa «{0}»", m.peer.title)
        )
      : null,

    thumbs,
    descNote,

    bubble,

    entendimentoEl(conv, m, idx),

    autoChip(conv, m),

    h("details.msg-mobile-actions", null,
      h("summary", { "aria-label": L("Ações da mensagem") }, ic("more")),
      h("button.btn.ghost", { type: "button", onclick: () => editFrom(conv, idx) }, ic("edit"), L("Editar"))),

    h(
      "div.chips",
      null,

      h(
        "button.chip",
        {
          onclick: () =>
            navigator.clipboard
              .writeText(m.content || "")
              .then(() => toast(L("Copiado"))),
        },
        ic("copy"),
        L("Copiar")
      ),

      h(
        "button.chip",
        { onclick: () => editFrom(conv, idx) },
        ic("edit"),
        L("Editar")
      ),

      h(
        "button.chip",
        {
          title: L("Guarda este texto para usar de novo com / no começo da mensagem"),
          onclick: () => editPrompt({ id: "", title: "", text: m.content || "" }),
        },
        ic("bookmark"),
        L("Salvar como prompt")
      ),

      conv.messages
        .slice(idx + 1)
        .some((x) => x.role === "tool" && x.cps?.length && !x.undone)
        ? h(
            "button.chip",
            {
              title: L(
                "Desfaz as alterações de arquivo feitas depois desta mensagem e volta a conversa até aqui"
              ),
              onclick: () => rewindTo(conv, idx),
            },
            ic("history"),
            L("Voltar até aqui")
          )
        : null
    )
  );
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

function renderAI(b, conv, isLast) {
  const live = isLast && running(conv);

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

  const card = h("div.ai-card");

  if (!live && t0 && t1 && t1 - t0 > 1500) {
    card.append(
      h(
        "div.ai-status",
        null,
        h("span", null, L("Duração")),
        h("b", null, fmtMs(t1 - t0)),
        last?.tps ? h("span.muted", null, `${last.tps.toFixed(1)} tok/s`) : null,
        // monitor: primeiro sinal da primeira resposta do bloco, cortes por limite e repetições
        (() => { const f = b.msgs.find((m) => m.role === "assistant" && m.ttft); return f ? h("span.muted", { title: L("Tempo até o primeiro sinal do modelo") }, L("1º sinal {0}", fmtMs(f.ttft))) : null; })(),
        b.msgs.some((m) => m.role === "assistant" && m.finish === "length") ? h("span.warn-chip", { title: L("O modelo bateu no limite de tokens da resposta (ou do contexto): o texto ou a chamada de ferramenta podem ter ficado pela metade. Aumente o máximo de tokens ou compacte a conversa.") }, ic("alert"), L("resposta cortada")) : null,
        b.msgs.some((m) => m.looped) ? h("span.warn-chip", { title: L("O raciocínio repetiu o mesmo trecho e o studio cortou.") }, ic("refresh"), L("repetição cortada")) : null,
        cacheInfo(b)
      )
    );
  }

  // linha do tempo: raciocínio, falas intermediárias e ferramentas num trilho só;

  // o texto final (depois da última ferramenta) fica fora, como a resposta.

  const steps = [];

  let finalMd = null;

  const DONE = new Set(["ok", "error", "denied", "skipped"]);
  assistants.forEach((m, ai) => {
    // mensagem anterior, com todas as ferramentas concluídas: os passos dela não mudam mais
    let sig = null;
    if (live && FREEZE_OK && m !== last) {
      const tcs = m.tool_calls || [];
      const done = tcs.every((tc) => { const r = results.get(tc.id); return r && DONE.has(r.status || (r.isError ? "error" : "ok")); });
      if (done) {
        sig = [ai, (m.content || "").length, (m.reasoning || "").length, S.settings.showThinking ? 1 : 0, S.openTools.size, S.closedThink.size,
          ...tcs.map((tc) => { const r = results.get(tc.id); return tc.id + ":" + (r.content || "").length + ":" + (r.status || "") + ":" + (r.ms ?? ""); })].join("|");
        const f = FROZEN.get(m);
        if (f && f.sig === sig) {
          for (const el of f.els) steps.push(frozenPh(el));
          return;
        }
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
      const key = L("think-{0}-{1}", b.start, ai);

      // enquanto pensa fica aberto, a não ser que a pessoa feche (aí respeita)

      const d = h(
        "details.think" + (thinkingNow ? ".live" : ""),
        { open: thinkingNow ? !S.closedThink.has(key) : S.openTools.has(key) },

        // o estado é gravado no clique (antes do navegador abrir/fechar), para a próxima atualização já respeitar

        h(
          "summary",
          {
            onclick: (e) => {
              const willOpen = !e.currentTarget.parentElement.open;

              if (willOpen) {
                S.openTools.add(key);
                S.closedThink.delete(key);
                if (!e.currentTarget.parentElement.classList.contains("live"))
                  followBottom = false;
              } else {
                S.openTools.delete(key);
                S.closedThink.add(key);
              }
            },
          },
          h("span", {
            html: svg("chev", "chev"),
            style: { display: "contents" },
          }),
          h("span.lbl", null, thinkingNow ? "Pensando..." : L("Raciocínio")),
          thinkingNow
            ? null
            : h(
                "span.think-n",
                null,
                L("{0} palavras", think.trim().split(/\s+/).length)
              )
        ),

        h("div.think-body", { dataset: { key } }, think.trim())
      );

      const ti = tlItem("think" + (thinkingNow ? ".now" : ""), ic("brain"), d);
      ti._meta = { kind: "think", now: !!thinkingNow };
      ti.dataset.k = "h:" + b.start + ":" + ai;
      steps.push(ti);
    }

    const isFinal = m === last && !m.tool_calls?.length;

    if (sp.text.trim()) {
      const mdEl = h("div.md", {
        html: live && m === last ? mdLive(sp.text) : md(sp.text),
      });

      if (isFinal) finalMd = mdEl;
      else
      {
        const si = tlItem("say", ic("message" in ICONS ? "message" : "chat"), mdEl);
        si.dataset.k = "s:" + b.start + ":" + ai;
        steps.push(si);
      }
    }

    for (const tc of m.tool_calls || []) {
      const res = results.get(tc.id);

      const t = renderTool(tc, res, live);

      const st = [...t.classList].find((c) => c.startsWith("s-")) || "s-ok";

      const ti = tlItem(
          "tool." + st,
          h("span", {
            html: svg(
              toolIcon(
                tc.function?.name || "",
                res?.source ||
                  ((tc.function?.name || "").includes("__") ? "mcp" : "builtin")
              )
            ),
          }),
          t
        );
      ti._meta = { kind: "tool", name: tc.function?.name || "", ms: res?.ms, status: st.slice(2), t: res?.t || 0 };
      ti.dataset.k = "t:" + (tc.id || b.start + ":" + ai + ":" + steps.length);
      steps.push(ti);
    }
    // marca os passos; depois do morph, os elementos que ficaram no documento com essa marca viram o cache
    if (sig) {
      const key = codeKey(sig);
      for (const el of steps.slice(from)) el.dataset.fz = key;
      FROZEN_PEND.push({ m, sig, key });
    }
  });

  const nowLabel =
    live && conv._waitingModel
      ? conv._waitText ||
        L("Esperando o modelo terminar de carregar. A resposta começa sozinha.")
      : live && conv._compacting
      ? L("Compactando a conversa para caber no contexto...")
      : "";

  if (nowLabel)
    steps.push(
      tlItem(
        "wait.now",
        h("span", { html: svg("loader", "spin") }),
        h("div.tl-wait", null, nowLabel)
      )
    );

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

    steps.push(
      tlItem(
        "wait.now",
        h("span", { html: svg("loader", "spin") }),
        h("div.tl-wait", null, waitText)
      )
    );
  }

  const waiting =
    live &&
    !nowLabel &&
    !finalMd &&
    (!steps.length ||
      (last &&
        !last.content &&
        !last.reasoning &&
        !last.tool_calls?.length &&
        toolMsgs.length));

  if (waiting)
    steps.push(tlItem("wait.now", h("span.tl-dot"), waitProgress(last)));

  // turno terminado com resposta final: o rastro inteiro vira uma linha ("Trabalhou 2 min · 14 passos · 3
  // arquivos") que abre ao clicar; o que importa (a resposta) fica em destaque
  const openKey = "tl-open-" + b.start;
  const errN = toolMsgs.filter((m) => m.status === "error").length;
  if (!live && toolCount && finalMd && S.settings.collapseTurns !== false && !S.openTools.has(openKey) && steps.length > 1) {
    const dur = t0 && t1 && t1 - t0 > 1500 ? fmtMs(t1 - t0) : "";
    const bits = [
      dur ? L("Concluído em {0}", dur) : L("Concluído"),
      toolCount === 1 ? L("1 passo") : L("{0} passos", toolCount),
      writes ? (writes === 1 ? L("1 arquivo alterado") : L("{0} arquivos alterados", writes)) : "",
      errN ? (errN === 1 ? L("1 erro") : L("{0} erros", errN)) : "",
    ].filter(Boolean);
    card.append(
      h(
        "button.turn-sum" + (errN ? ".has-err" : ""),
        { type: "button", title: L("Ver os passos"), onclick: () => { S.openTools.add(openKey); renderMessages(false); } },
        h("span.turn-sum-ico", { html: svg("check") }),
        h("span", null, bits.join(" · ")),
        h("span.turn-sum-chev", { html: svg("down") })
      )
    );
    steps.length = 0;
    // a linha já diz a duração e os arquivos: sem a linha "Duração" (se não tiver aviso) e sem o rodapé
    const stEl = card.querySelector(".ai-status");
    if (stEl && !stEl.querySelector(".warn-chip")) stEl.remove();
    card._collapsed = true;
  } else if (!live && toolCount && finalMd && S.openTools.has(openKey) && steps.length > 1) {
    card.append(h("button.turn-sum.open", { type: "button", onclick: () => { S.openTools.delete(openKey); renderMessages(false); } }, h("span.turn-sum-ico", { html: svg("list") }), h("span", null, L("Recolher os passos")), h("span.turn-sum-chev", { html: svg("up") })));
  }

  if (steps.length) {
    const tl = h("div.tl" + (live ? ".live" : ""));

    const key = "tl-all-" + b.start;

    const hideN =
      !live && !cleanUI() && steps.length > 7 && !S.openTools.has(key) ? steps.length - 4 : 0;

    if (hideN)
      tl.append(
        h(
          "button.tl-more",
          {
            onclick: () => {
              S.openTools.add(key);
              renderMessages(false);
            },
          },
          h("span.tl-node", { html: svg("list") }),
          L("Mostrar {0} passos anteriores", hideN)
        )
      );

    if (cleanUI()) groupSteps(steps.slice(hideN), b, live).forEach((x) => tl.append(x));
    else steps.slice(hideN).forEach((x) => tl.append(x));

    card.append(tl);
  }

  if (finalMd) {
    // imagens que a resposta usou (capa das páginas lidas, miniaturas da pesquisa, imagens analisadas): uma
    // miniatura no canto da resposta, como no Claude; clicar abre todas
    const imgs = S.settings.answerThumbs !== false ? turnImages(assistants, results, conv) : [];
    if (imgs.length) finalMd.prepend(ansThumb(imgs));
    card.append(finalMd);
  }

  if (
    !live &&
    !assistants.some(
      (m) => splitThink(m.content).text.trim() || m.tool_calls?.length
    )
  )
    card.append(h("div.muted", null, L("Execução interrompida.")));

  // o rastro de ferramentas já mostra cada chamada: o rodapé só aparece quando arquivos mudaram
  if (!live && toolCount && writes && !card._collapsed) {
    const parts = [];

    if (reads)
      parts.push(
        h(
          "span",
          null,
          `${reads} ${reads === 1 ? L("leitura") : L("leituras")}`
        )
      );

    if (writes)
      parts.push(
        h(
          "span",
          null,
          `${writes} ${
            writes === 1
              ? L("alteração de arquivo")
              : L("alterações de arquivo")
          }`
        )
      );

    card.append(h("div.ai-foot", null, parts));
  }

  const finalText = assistants
    .map((m) => splitThink(m.content).text)
    .filter((t) => t.trim())
    .join("\n\n");

  return h(
    "div.msg.msg-ai",
    { dataset: { start: b.start } },

    (() => {
      const pp = personaOf(conv);
      return h(
        "div.ai-head",
        null,
        h(
          "div.ai-avatar",
          {
            style: pp
              ? { background: pp.color, color: "#fff", borderColor: pp.color }
              : null,
          },
          pp ? (pp.name[0] || "L").toUpperCase() : "L"
        ),
        h("span.ai-name", null, pp ? pp.name : "llama"),
        h("span.stamp", null, fmtStamp(t0))
      );
    })(),

    rateLimitWait ? h("div.rate-limit-bar", null, L("Rate limit NIM")) : null,

    card,

    !live ? abPanel(conv, b) : null,

    !live ? verifyPanel(conv, b) : null,

    // sugestões de continuação: só na última resposta, com a conversa parada
    !live && last?.followups?.length && conv.messages.at(-1) === last && !running(conv)
      ? h("div.followups", null, last.followups.map((t) =>
          h("button.followup", { type: "button", title: L("Enviar este pedido"), onclick: () => useFollowup(conv, t) }, ic("arrow-right"), h("span", null, t))))
      : null,

    !live
      ? h(
          "div.chips",
          null,

          h(
            "button.chip",
            {
              onclick: () =>
                navigator.clipboard
                  .writeText(finalText)
                  .then(() => toast(L("Resposta copiada"))),
            },
            ic("copy"),
            L("Copiar")
          ),

          finalText.trim() && "speechSynthesis" in window
            ? h("button.chip" + (SPEAK.msg === last ? ".on" : ""), { title: L("Ler a resposta em voz alta"), onclick: () => speakText(finalText, last) }, ic(SPEAK.msg === last ? "stop" : "volume" in ICONS ? "volume" : "mic"), SPEAK.msg === last ? L("Parar") : L("Ouvir"))
            : null,

          last && finalText.trim()
            ? h("span.rate", null,
                h("button.chip.icon" + (last.rating === 1 ? ".on" : ""), { title: L("Boa resposta"), "aria-label": L("Boa resposta"), onclick: () => rateMsg(conv, last, 1) }, ic("thumbsup" in ICONS ? "thumbsup" : "check")),
                h("button.chip.icon" + (last.rating === -1 ? ".on.bad" : ""), { title: L("Resposta ruim"), "aria-label": L("Resposta ruim"), onclick: () => rateMsg(conv, last, -1) }, ic("thumbsdown" in ICONS ? "thumbsdown" : "x")))
            : null,

          h(
            "button.chip",
            {
              title: L(
                "Abre uma conversa nova com tudo até aqui, para seguir por outro caminho sem perder esta"
              ),
              onclick: () =>
                forkConv(conv, conv.messages.indexOf(b.msgs[b.msgs.length - 1])),
            },
            ic("branch"),
            L("Ramificar")
          ),

          !last?.ab && finalText.trim()
            ? h(
                "button.chip",
                {
                  title: L(
                    "Gera esta resposta com outra API e mostra as duas lado a lado"
                  ),
                  onclick: () => abCompare(conv, b, false),
                },
                ic("scale"),
                L("Comparar")
              )
            : null,

          isLast && planPending(conv, b)
            ? h(
                "button.chip.primary",
                { onclick: () => runPlan(conv) },
                ic("play"),
                L("Executar o plano")
              )
            : null,

          isLast
            ? h(
                "button.chip",
                {
                  onclick: () => {
                    conv.messages.splice(b.start);
                    runAgent(conv);
                  },
                },
                ic("refresh"),
                L("Tentar novamente")
              )
            : null,

          isLast && toolCount
            ? h(
                "button.chip",
                {
                  onclick: (e) => {
                    if (!S.openTools.has("tl-open-" + b.start)) { S.openTools.add("tl-open-" + b.start); renderMessages(false); }
                    $$(".tool", e.currentTarget.closest(".msg-ai")).forEach(
                      (t) => {
                        t.classList.add("open");
                        S.openTools.add(t.dataset.id);
                      }
                    );
                  },
                },
                ic("list"),
                L("Expandir ferramentas")
              )
            : null
        )
      : null
  );
}

function tlItem(kind, icon, content) {
  return h(
    "div.tl-item.k-" + kind,
    null,
    h("span.tl-node", null, icon),
    h("div.tl-body", null, content)
  );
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
  explore: "compass",
  update_todos: "list",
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

function renderTool(tc, res, live) {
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

  const el = h(
    "div.tool.s-" +
      status +
      ".src-" +
      source +
      (open ? ".open" : "") +
      ((name === "multi_explore" || name === "video_scenes" || name === "coord_run") && res?.subs?.length ? ".multi" : "") +
      (res?.asks?.length || status === "question" ? ".asking" : ""),
    { dataset: { id: key } }
  );

  let displayName = name;
  let server = "";

  if (source === "mcp") {
    const i = name.indexOf("__");

    if (i > 0) {
      server = meta.server || name.slice(0, i);
      displayName = name.slice(i + 2);
    }
  }

  const stateEl = {
    pending: [h("span", { html: svg("loader", "spin") }), L("preparando")],

    approval: [h("span", { html: svg("alert") }), L("aguardando você")],

    audit: [h("span", { html: svg("loader", "spin") }), L("auditando")],

    running: [h("span", { html: svg("loader", "spin") }), res?._t0 && Date.now() - res._t0 > 1500 ? L("executando") + " · " + fmtMs(Date.now() - res._t0) : L("executando")],

    ok: [
      h("span", { html: svg("check") }),
      meta.ms != null ? fmtMs(meta.ms) : "ok",
    ],

    error: [
      h("span", { html: svg("alert") }),
      res ? L("erro") : L("interrompida"),
    ],

    denied: [h("span", { html: svg("ban") }), L("negada")],

    question: [h("span", { html: svg("chat") }), L("esperando sua resposta")],
  }[status];
  if (name === "ask_user") displayName = L("Pergunta");
  else if (cleanUI() && source !== "mcp") displayName = toolVerb(name) || displayName;

  const head = h(
    "button.tool-head",
    {
      onclick: (e) => {
        const t = e.currentTarget.closest(".tool");
        t.classList.toggle("open");
        if (t.classList.contains("open")) {
          S.openTools.add(key);
          followBottom = false;
        } else S.openTools.delete(key);
      },
    },

    h("span.tool-ico", { html: svg(toolIcon(name, source)) }),

    h("span.tool-name", null, displayName),

    server ? h("span.tool-server", null, server) : null,

    h("span.tool-sub", { title: cleanUI() ? toolSummary(name, args) : null }, name === "ask_user" && res?.askA ? askSummary(res.askA, res) : cleanUI() ? cleanSummary(name, toolSummary(name, args)) : toolSummary(name, args)),

    res?.runOn ? runOnChip(res) : null,

    res?.audit?.approve && status !== "approval"
      ? h("span.audit-chip", {
          title:
            L("Aprovado pelo auditor: ") +
            res.audit.reason +
            (res.audit.via ? L(" (via API: {0})", res.audit.via) : ""),
          html: svg("shield"),
        })
      : null,

    h("span.tool-state", null, stateEl),

    h("span", { html: svg("chev", "chev"), style: { display: "contents" } })
  );

  const bodyEl = h("div.tool-body");
  if (name === "ask_user") { const v = askView(tc, res); if (v) bodyEl.append(v); }

  if (name === "run_command" && args) {
    bodyEl.append(
      h(
        "div.tool-sec",
        null,
        h(
          "div.tool-sec-label",
          null,
          args.cwd ? L("Comando (em {0})", args.cwd) : L("Comando")
        ),
        h("div", {
          html: codeHTML(String(args.command || ""), "powershell", {
            title: L("PowerShell"),
          }),
        })
      )
    );
  } else if ((name === "execute_code" || name === "browser_eval") && args) {
    bodyEl.append(
      h(
        "div.tool-sec",
        null,
        h("div.tool-sec-label", null, L("Código")),
        h("div", {
          html: codeHTML(String(args.code || ""), "javascript", {
            title: L("JavaScript"),
            collapse: true,
          }),
        })
      )
    );
  } else if (name === "explore" && args) {
    bodyEl.append(
      h(
        "div.tool-sec",
        null,
        h("div.tool-sec-label", null, L("Tarefa do subagente")),
        h("div.md", {
          html: md(
            args.task +
              (args.where ? L("\n\n**Começar por:** {0}", args.where) : "") +
              (Array.isArray(args.files) && args.files.length ? L("\n\n**Pode alterar:** {0}", args.files.join(", ")) : "")
          ),
        })
      )
    );
  } else if (name === "video_edit" && args?.edl?.clips) {
    const e = args.edl;
    bodyEl.append(
      h(
        "div.tool-sec",
        null,
        h("div.tool-sec-label", null, L("Lista de edição: {0} · {1} trecho(s){2}", args.name || "", e.clips.length, e.format ? " · " + e.format : "")),
        h("div.md", {
          html: md(
            e.clips
              .map((c, i) => `**${i + 1}.** ${c.src} ${fmtDur(Number(c.from) || 0)}–${fmtDur(Number(c.to) || 0)}` + [c.layout && c.layout !== "full" ? c.layout + (c.cam ? " + " + c.cam.src : "") : "", c.transition && c.transition !== "cut" ? c.transition : "", c.speed && c.speed !== 1 ? c.speed + "x" : "", c.cutSilences || e.cutSilences ? L("sem pausas") : "", c.texts?.length ? L("{0} texto(s)", c.texts.length) : ""].filter(Boolean).map((x) => " · " + x).join(""))
              .join("\n\n") + (e.captions && e.captions.style !== "none" ? "\n\n" + L("Legenda: {0}", e.captions.style || "tiktok") : "") + (e.music ? "\n\n" + L("Música: {0}", e.music.src) : "")
          ),
        })
      )
    );
  } else if (name === "video_scenes" && args) {
    const scenes = Array.isArray(args.scenes) ? args.scenes : [];
    const only = Array.isArray(args.only) ? args.only : [];
    bodyEl.append(
      h(
        "div.tool-sec",
        null,
        h("div.tool-sec-label", null, L("Roteiro ({0} cenas, {1}s)", scenes.length, scenes.reduce((n, x) => n + (Number(x?.seconds) || 0), 0).toFixed(1).replace(/\.0$/, ""))),
        h("div.md", {
          html: md(
            (args.style ? L("**Estilo:** {0}", args.style) + "\n\n" : "") +
              scenes.map((x, i) => `**${i + 1}. ${x.name}** (${x.seconds}s)${only.length && !only.includes(x.name) ? " · " + L("mantida") : ""}: ${x.description}`).join("\n\n")
          ),
        })
      )
    );
  } else if (name === "multi_explore" && args) {
    const subs = Array.isArray(args.subtasks) ? args.subtasks : [];
    bodyEl.append(
      h(
        "div.tool-sec",
        null,
        h("div.tool-sec-label", null, L("Pesquisa principal ({0} agentes)", subs.length)),
        h("div.md", {
          html: md(
            args.task +
              (subs.length
                ? "\n\n" + subs.map((s, i) => `**${i + 1}.** ${s.task}${s.where ? " — " + s.where : ""}`).join("\n\n")
                : "")
          ),
        })
      )
    );
  } else if (name === "write_file" && args) {
    bodyEl.append(
      h(
        "div.tool-sec",
        null,

        h(
          "div.tool-sec-label",
          null,
          L("Conteúdo escrito em {0}", args.path || "")
        ),

        h("div", {
          html: codeHTML(
            String(args.content ?? ""),
            ftype(args.path || "").lang,
            { title: basename(args.path || L("arquivo")), collapse: true }
          ),
        })
      )
    );
  } else if (name === "edit_file" && args) {
    const pairs =
      Array.isArray(args.edits) && args.edits.length
        ? args.edits
        : [{ old_text: args.old_text, new_text: args.new_text }];

    const byLines =
      !args.old_text &&
      args.start_line != null &&
      !(Array.isArray(args.edits) && args.edits.length);

    const diff = h("div.diff");

    pairs.forEach((p, i) => {
      if (i) diff.append(h("div.diff-gap", null, "···"));

      if (!byLines)
        String(p.old_text ?? "")
          .split("\n")
          .forEach((l) => diff.append(h("div.del", null, l || " ")));

      String(p.new_text ?? "")
        .split("\n")
        .forEach((l) => diff.append(h("div.add", null, l || " ")));
    });

    const end = args.end_line ?? args.start_line;

    const where = byLines
      ? end < args.start_line
        ? L(" (inserido antes da linha {0})", args.start_line)
        : L(
            " (linhas {0}{1})",
            args.start_line,
            end !== args.start_line ? "–" + end : ""
          )
      : pairs.length > 1
      ? L(" ({0} trocas)", pairs.length)
      : args.replace_all
      ? L(" (todas as ocorrências)")
      : "";

    bodyEl.append(
      h(
        "div.tool-sec",
        null,
        h(
          "div.tool-sec-label",
          null,
          L("Alteração em {0}{1}", args.path || "", where)
        ),
        diff
      )
    );
  } else if (name !== "ask_user" && args && Object.keys(args).length) {
    const vals = Object.values(args);

    const simple =
      vals.every(
        (v) => v == null || ["string", "number", "boolean"].includes(typeof v)
      ) && vals.every((v) => String(v).length < 600);

    if (simple) {
      const dl = h("dl.kv");

      for (const [k, v] of Object.entries(args))
        dl.append(h("dt", null, k), h("dd", null, String(v)));

      bodyEl.append(
        h(
          "div.tool-sec",
          null,
          h("div.tool-sec-label", null, L("Argumentos")),
          dl
        )
      );
    } else {
      bodyEl.append(
        h(
          "div.tool-sec",
          null,
          h("div.tool-sec-label", null, L("Argumentos")),
          h("div", {
            html: codeHTML(JSON.stringify(args, null, 2), "json", {
              collapse: true,
            }),
          })
        )
      );
    }
  } else if (!args && tc.function?.arguments) {
    bodyEl.append(
      h(
        "div.tool-sec",
        null,
        h("div.tool-sec-label", null, L("Argumentos")),
        h("pre.result-text", null, tc.function.arguments)
      )
    );
  }

  const subs = res?._sub?.length ? res._sub : res?.sub || [];

  if (subs.length) {
    const steps = h("div.substeps");

    for (const st of subs) {
      steps.append(
        h(
          "div.substep.s-" + st.status,
          null,

          h("span", {
            html: svg(
              st.status === "running"
                ? "loader"
                : st.status === "error"
                ? "alert"
                : "check",
              st.status === "running" ? "spin" : ""
            ),
          }),

          h("span.ss-name", null, st.name),
          h("span.ss-sub", null, st.summary || "")
        )
      );
    }

    bodyEl.append(
      h(
        "div.tool-sec",
        null,
        h(
          "div.tool-sec-label",
          null,
          name === "explore"
            ? L("Passos do subagente ({0})", subs.length)
            : L("Ferramentas chamadas pelo código ({0})", subs.length)
        ),
        steps
      )
    );
  }

  // ferramenta longa sem subagentes (legendas, quadros descritos por outra API): a etapa atual
  if (res?.phase && !res?.subs?.length && status === "running")
    bodyEl.append(h("div.tool-sec", null, h("div.tool-sec-label", null, h("span", { html: svg("loader", "spin") }), " ", res.phase)));

  if (res?.subs?.length) {
    const rows = h("div.substeps");

    for (const s of res.subs) {
      const lastStep = s._sub?.[s._sub.length - 1];
      const stepsArr = s._sub?.length ? s._sub : s.sub || [];

      const row = h(
        "div.substep.s-" + s.status + (stepsArr.length ? ".expandable" : ""),
        null,
        stepsArr.length
          ? h("span", {
              html: svg("chev", "caret"),
              style: { transform: s._open ? "rotate(90deg)" : "" },
            })
          : null,

        h("span", {
          html: svg(
            s.status === "running"
              ? "loader"
              : s.status === "queued"
              ? "clock"
              : s.status === "error"
              ? "alert"
              : "check",
            s.status === "running" ? "spin" : ""
          ),
        }),

        h("span.ss-name", { title: s.task }, s.task),
        h("span.ss-sub", null, s.status === "queued" ? L("na fila") : lastStep?.summary || ""),
        s.status === "running" && s.steps ? h("span.ss-steps", null, L("passo {0}", s.steps)) : null,
        s.runOn ? runOnChip(s) : null
      );

      if (stepsArr.length)
        row.onclick = () => {
          s._open = !s._open;
          // scheduleRender só morfiza o último bloco; este cartão pode estar no meio da conversa
          const c = cur();
          const blk = row.closest("[data-start]");
          const b = c && blk && blocksOf(c).find((x) => String(x.start) === blk.dataset.start);
          if (!b) return scheduleRender();
          const ms = $("#messages");
          const top = ms.scrollTop;
          morph(blk, renderBlock(b, c, false));
          ms.scrollTop = top;
        };

      rows.append(row);

      if (stepsArr.length && s._open)
        rows.append(
          h(
            "div.substeps-nested",
            null,
            ...stepsArr.map((st) =>
              h(
                "div.substep.s-" + st.status,
                null,

                h("span", {
                  html: svg(
                    st.status === "running"
                      ? "loader"
                      : st.status === "error"
                      ? "alert"
                      : "check",
                    st.status === "running" ? "spin" : ""
                  ),
                }),

                h("span.ss-name", null, st.name),
                h("span.ss-sub", null, st.summary || "")
              )
            )
          )
        );
    }

    bodyEl.append(
      h(
        "div.tool-sec sec-subs",
        null,
        h(
          "div.tool-sec-label",
          null,
          L(
            "Agentes ({0}/{1} concluídos)",
            res.subs.filter((s) => s.status === "ok").length,
            res.subs.length
          ) + (res.phase ? " · " + res.phase : "")
        ),
        rows
      )
    );

    for (const s of res.subs)
      if (s.content && s.status !== "error" && name !== "video_scenes" && name !== "coord_run")
        bodyEl.append(
          h(
            "div.tool-sec",
            null,
            h("div.tool-sec-label", null, s.task),
            h("div.md.report", { html: md(s.content) })
          )
        );
  }

  if (res?._images?.length) {
    bodyEl.append(
      h(
        "div.tool-sec",
        null,
        h("div.tool-sec-label", null, L("Imagem")),
        ...res._images.map((src) =>
          h("img.tool-img", {
            src,
            alt: L("Captura"),
            onclick: () => window.open(src),
          })
        )
      )
    );
  }

  if (res && res.content && status !== "approval" && !(name === "ask_user" && res.askA)) {
    const content = res.content;

    let inner;
    let parsed = null;

    if (/^\s*[[{]/.test(content)) {
      try {
        parsed = JSON.parse(content);
      } catch {
        /* texto */
      }
    }

    if (parsed && !res.isError)
      inner = h("div", {
        html: codeHTML(JSON.stringify(parsed, null, 2), "json", {
          collapse: true,
        }),
      });
    else if (
      name === "read_file" &&
      !res.isError &&
      args?.path &&
      ftype(args.path).lang
    )
      inner = h("div", {
        html: codeHTML(content, ftype(args.path).lang, {
          title: basename(args.path),
          collapse: true,
        }),
      });
    else if ((name === "explore" || name === "multi_explore" || name === "video_scenes" || name === "coord_run" || name === "coord_plan") && !res.isError)
      inner = h("div.md.report", { html: md(content) });
    else if (name === "run_command") inner = h("pre.term", null, content);
    else inner = h("pre.result-text", null, content);

    bodyEl.append(
      h(
        "div.tool-sec",
        null,
        h(
          "div.tool-sec-label",
          null,
          res.isError ? L("Erro") : L("Resultado"),
          h(
            "span",
            { style: { marginLeft: "auto", fontWeight: 400 } },
            content.length > 1000 ? fmtSize(content.length) : ""
          )
        ),
        inner
      )
    );
  }

  if (status === "denied" && /^O usuário negou/.test(res?.content || "")) {
    const conv = S.convs.find((c) => c.messages.includes(res));

    if (conv)
      bodyEl.append(
        h(
          "div.cp-row",
          null,
          ic("shield"),
          h("span", null, L("Você negou esta ação.")),
          h(
            "button.btn.sm",
            { onclick: () => ruleFrom(conv, res, tc, "negou") },
            L("Virar regra")
          )
        )
      );
  }

  if (res?.cps?.length && (status === "ok" || status === "error")) {
    const conv = S.convs.find((c) => c.messages.includes(res));

    bodyEl.append(
      h(
        "div.cp-row",
        null,
        ic("history"),

        h(
          "span",
          null,
          res.undone
            ? L("Alteração desfeita: o arquivo voltou ao estado de antes.")
            : L("Ponto de restauração guardado antes desta alteração.")
        ),

        res.undone && conv
          ? h(
              "button.btn.sm",
              { onclick: () => ruleFrom(conv, res, tc, "desfez") },
              L("Virar regra")
            )
          : null,

        res.undone || !conv
          ? null
          : h(
              "button.btn.sm",
              {
                onclick: async (e) => {
                  e.currentTarget.disabled = true;

                  try {
                    const r = await undoTools(conv, [res]);

                    if (r.errors.length)
                      toast(
                        L("Não consegui desfazer: ") +
                          r.errors.map((x) => x.error).join("; ")
                      );
                    else
                      toast(
                        r.done.length === 1
                          ? L("Desfeito: {0}", basename(String(r.done[0].path)))
                          : L("{0} alterações desfeitas", r.done.length)
                      );
                  } catch (err) {
                    toast(L("Erro: ") + err.message);
                  }

                  renderMessages();
                },
              },
              L("Desfazer")
            )
      )
    );
  }

  if (res?.audit && status !== "audit") {
    const a = res.audit;

    bodyEl.append(
      h(
        "div.audit.r-" + a.risk + (a.approve ? ".ok" : ""),
        null,

        h("span.audit-ico", { html: svg("shield") }),

        h(
          "span.audit-main",
          null,

          h(
            "b",
            null,
            a.approve
              ? L("Aprovado pelo auditor · {0}", RISK_LABEL[a.risk])
              : a.failed
              ? L("Auditor indisponível")
              : L("O auditor pediu sua análise · {0}", RISK_LABEL[a.risk])
          ),

          h(
            "span",
            null,
            a.reason +
              (a.ms
                ? ` (${fmtMs(a.ms)}${
                    a.via
                      ? L(", via API: {0}", a.via)
                      : a.slot != null
                      ? L(", slot {0}", a.slot)
                      : a.slot === null
                      ? L(", slot da conversa")
                      : ""
                  }${
                    a.apiErr
                      ? L(
                          "; a API falhou ({0}) e usou o modelo local",
                          a.apiErr
                        )
                      : ""
                  })`
                : "")
          )
        )
      )
    );
  }

  if (status === "approval") {
    const answer = (a) => {
      const fn = S.approvals.get(tc.id);
      if (fn) {
        S.approvals.delete(tc.id);
        fn(a);
      } else remoteAnswer(tc.id, a); // a tarefa roda no executor
    };

    bodyEl.append(
      h(
        "div.approval",
        null,

        h(
          "span",
          null,
          res?.outside
            ? L(res.outside.mode === "write" ? "O modelo quer gravar em {0}, que fica fora da pasta de trabalho. Permitir?" : "O modelo quer ler {0}, que fica fora da pasta de trabalho. Permitir?", res.outside.path)
            : source === "mcp"
            ? L("Permitir que o modelo use {0} ({1})?", displayName, server)
            : name === "run_command"
            ? L("Permitir que o modelo execute este comando no seu computador?")
            : name === "execute_code"
            ? L(
                "Permitir que o modelo execute este código? Ele pode chamar outras ferramentas sem pedir de novo."
              )
            : name.startsWith("computer_")
            ? L(
                "Permitir que o modelo use o mouse e o teclado do seu computador?"
              )
            : name.startsWith("browser_")
            ? L("Permitir que o modelo execute código na página aberta?")
            : L("Permitir que o modelo altere arquivos no espaço de trabalho?")
        ),

        h(
          "button.btn.sm.danger",
          { onclick: () => answer("deny") },
          L("Negar")
        ),

        source === "mcp" && server && !res?.outside
          ? h(
              "button.btn.sm",
              {
                title: L(
                  "Não pedir mais confirmação para as ferramentas do {0} (dá para desfazer em Conectores)",
                  server
                ),
                onclick: () => {
                  trustMcp(server, true);
                  answer("allow");
                  toast(L("Confiando no conector {0}", server));
                },
              },
              L("Confiar no {0}", server)
            )
          : null,

        h(
          "button.btn.sm",
          { onclick: () => answer("always") },
          res?.outside ? L("Liberar {0} nesta conversa", shortDir(res.outside.dir)) : name.startsWith("computer_") ? L("Permitir o controle do PC nesta conversa") : L("Sempre nesta conversa")
        ),

        h(
          "button.btn.sm.primary",
          { onclick: () => answer("allow") },
          L("Permitir")
        )
      )
    );
  }

  // um subagente quer alterar um arquivo e precisa da sua permissão
  for (const ask of res?.asks || []) {
    const answer = (a) => {
      const fn = S.approvals.get(ask.id);
      if (fn) { S.approvals.delete(ask.id); fn(a); } else remoteAnswer(ask.id, a);
    };
    bodyEl.append(
      h("div.approval", null,
        h("span", null, ask.outside
          ? L(ask.outside.mode === "write" ? "{0} quer gravar em {1}, fora da pasta de trabalho. Permitir?" : "{0} quer ler {1}, fora da pasta de trabalho. Permitir?", ask.who || L("O subagente"), ask.outside.path)
          : L("{0} quer {1}: {2}. Permitir?", ask.who || L("O subagente"), ask.name === "edit_file" ? L("editar") : ask.name === "create_directory" ? L("criar a pasta") : L("gravar"), ask.summary || "")),
        h("button.btn.sm.danger", { onclick: () => answer("deny") }, L("Negar")),
        h("button.btn.sm", { onclick: () => answer("always") }, ask.outside ? L("Liberar {0} nesta conversa", shortDir(ask.outside.dir)) : L("Sempre nesta conversa")),
        h("button.btn.sm.primary", { onclick: () => answer("allow") }, L("Permitir"))));
  }

  // pesquisa na web: os resultados viram links (abrem no navegador do sistema, só se você clicar)
  const web = webCards(name, res);
  el.append(h("div.tool-card", null, head, web, bodyEl));

  // página HTML/SVG que o agente escreveu: a prévia aparece logo abaixo (só na última vez que mexeu no arquivo)
  const pvPath = prevToolPath(name, args, res);
  if (pvPath && prevIsLastTouch(cur(), tc.id, pvPath)) el.append(prevToolCard(tc, pvPath, cur()));
  // artefato criado ou atualizado: um cartão que abre no painel
  if (name === "artifact" && res?.data?.artifact) el.append(artCard(res.data.artifact));

  return el;
}

/** Cartões de link do web_search (e a página lida pelo web_fetch). */
function webCards(name, res) {
  const d = res?.data;
  if (!d || res.isError) return null;
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
  const fav = (u) => h("img.web-fav", { src: `https://icons.duckduckgo.com/ip3/${host(u)}.ico`, alt: "", loading: "lazy", onerror: (e) => e.target.remove() });
  if (name === "web_fetch" && d.url) {
    return h("div.web-cards.one", null, h("a.web-card", { href: d.url, target: "_blank", rel: "noopener", title: d.url }, fav(d.url),
      h("span.web-t", null, d.title || host(d.url)), h("span.web-h", null, host(d.url))));
  }
  if (name !== "web_search" || !d.results?.length) return null;
  return h("div.web-cards", null, d.results.map((r, i) => h("a.web-card", { href: r.url, target: "_blank", rel: "noopener", title: r.snippet || r.url },
    h("span.web-n", null, String(i + 1)), fav(r.url), h("span.web-t", null, r.title || host(r.url)), h("span.web-h", null, host(r.url)))));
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
  const c = {
    ...JSON.parse(JSON.stringify(base)),
    id: uid(),
    title: L('{0} (ramo {1})', String(conv.title || L('Conversa')).replace(/ \((ramo|branch) \d+\)$/, ''), n),
    messages: copy,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    forkOf: { id: conv.id, at: upto, title: conv.title },
  };
  delete c.pinned;
  delete c.forkWs;
  if (usesConversationWorkspace(conv)) c.workspace = wsOf(conv);
  S.convs.unshift(c);
  saveConvs();
  selectConv(c.id);
  toast(L('Ramo criado: siga por outro caminho. A conversa original não muda.'));
  forkFolder(null, c, conv, upto);
}

/** Quanto do contexto o llama-server reaproveitou do cache nesta resposta (o resto ele releu). Abaixo de ~80%
 *  em conversa longa, algo mudou no começo do prompt (prompt de sistema, ferramentas) e cada passo fica lento. */
function cacheInfo(b) {
  let p = 0, c = 0;
  for (const m of b.msgs) if (m.role === 'assistant' && m.promptN != null) { p += m.promptN; c += m.cacheN || 0; }
  if (p + c < 2000) return null;
  const pct = Math.round((c / (p + c)) * 100);
  return h('span.muted' + (pct < 80 ? '.cache-low' : ''), {
    title: L('Contexto: {0} tokens reaproveitados do cache e {1} lidos de novo nesta resposta. Quanto mais perto de 100%, mais rápido cada passo começa.', c.toLocaleString(LOCALE), p.toLocaleString(LOCALE)),
  }, L('cache {0}%', pct));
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
  update_todos: 'Plano', memory: 'Memória', recall_history: 'Lembrou', artifact: 'Artefato', coord_plan: 'Quadro',
  coord_run: 'Equipe', ask_user: 'Pergunta', computer_screenshot: 'Olhou a tela', computer_click: 'Clicou',
  computer_type: 'Digitou', computer_key: 'Tecla', computer_open: 'Abriu', computer_mouse: 'Mouse', computer_zoom: 'Aproximou',
  email_list: 'Olhou os emails', email_read: 'Leu o email', email_draft: 'Rascunho', email_mark: 'Marcou', system_status: 'Olhou o PC', image_edit: 'Editou a imagem', image_generate: 'Gerou a imagem', image_ai_edit: 'Editou com IA', video_generate: 'Gerou o vídeo', bot_send: 'Passou para outro robô', bots_report: 'Viu os outros robôs',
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
    const m = (el._frz || el)._meta;
    if (!m) continue;
    if (m.kind === 'think') { c.think++; continue; }
    const n = m.name || '';
    if (m.status === 'error') c.err++;
    if (m.ms) c.ms += Number(m.ms) || 0;
    if (n === 'run_command') c.cmd++;
    else if (/^(read_file|list_directory|search_files|recall_history)$/.test(n)) c.read++;
    else if (/^(write_file|edit_file|apply_patch|delete_file|move_file)$/.test(n)) c.edit++;
    else if (/^web_/.test(n)) c.web++;
    else if (n === 'analyze_image' || n === 'computer_screenshot') c.img++;
    else if (/explore|coord_run/.test(n)) c.sub++;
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
  const isSay = (el) => { const r = el._frz || el; return r.classList?.contains('k-say') && (r.textContent || '').trim().length >= 60; };
  const flush = (lastRun) => {
    if (!run.length) return;
    const real = run.map((x) => x._frz || x);
    const tools = real.filter((x) => x._meta?.kind === 'tool').length;
    if (run.length < 2 && tools < 2) { out.push(...run); run = []; return; }
    const k0 = (run[0]._frz || run[0]).dataset?.k || b.start + '-' + gi;
    gi++;
    const key = 'grp-' + k0;
    const nowRun = live && lastRun;
    const open = nowRun ? !S.closedThink.has(key) : S.openTools.has(key);
    const c = stepCounts(run);
    const n = run.filter((x) => (x._frz || x)._meta?.kind === 'tool').length;
    const body = h('div.grp-body');
    // rodando com muitos passos: só os últimos 5 (o resto a um clique)
    const allKey = key + '-all';
    let shown = run;
    if (nowRun && run.length > 6 && !S.openTools.has(allKey)) {
      shown = run.slice(-5);
      body.append(h('button.grp-more', { type: 'button', onclick: (e) => { e.stopPropagation(); S.openTools.add(allKey); renderMessages(false); } }, L('+{0} passos anteriores', run.length - 5)));
    }
    shown.forEach((x) => body.append(x));
    const g = h('div.grp' + (open ? '.open' : '') + (nowRun ? '.live' : '') + (c.err ? '.has-err' : ''),
      { dataset: { k: 'g:' + k0 } },
      h('button.grp-head', {
        type: 'button',
        onclick: (e) => {
          const el = e.currentTarget.parentElement;
          const willOpen = !el.classList.contains('open');
          el.classList.toggle('open', willOpen);
          if (willOpen) { S.openTools.add(key); S.closedThink.delete(key); followBottom = false; } else { S.openTools.delete(key); S.closedThink.add(key); }
        },
      },
        h('span.grp-chev', { html: svg('chev') }),
        // 3.0: "Trabalhando · 2/4" enquanto roda (com a lista de progresso), "Concluído · 5 passos" depois
        h('b', null, nowRun ? L('Trabalhando') : L('Concluído')),
        h('span.grp-n', null, (() => {
          const td = nowRun ? (cur()?.todos || []) : [];
          if (td.length) return ' · ' + td.filter((t) => t.status === 'done').length + '/' + td.length;
          return ' · ' + (n === 1 ? L('1 passo') : L('{0} passos', n || run.length));
        })()),
        h('span.grp-sum', null, stepSummary(c)),
        h('span.spacer'),
        nowRun ? h('span.grp-live', { html: svg('loader', 'spin') }) : c.ms > 1500 ? h('span.grp-ms', null, fmtMs(c.ms)) : null),
      body);
    out.push(g);
    run = [];
  };
  items.forEach((el, i) => {
    if (isSay(el)) { flush(false); out.push(el); return; }
    run.push(el);
  });
  flush(true);
  return out;
}

/* enquanto a conversa aberta roda, o tempo das ferramentas em execução anda sozinho (antes ficava parado até o
   próximo evento do modelo, e parecia travado) */
setInterval(() => {
  if (document.hidden || S.view !== 'chat') return;
  const c = cur();
  if (c && running(c) && document.querySelector('#messages .tool.s-running, #messages .tl-item.now')) scheduleRender();
}, 1000);

/** Pasta encurtada para botões: "…\\projetos\\site". */
function shortDir(d) {
  const parts = String(d || '').split(/[\\/]/).filter(Boolean);
  return parts.length > 2 ? '…' + (d.includes('\\') ? '\\' : '/') + parts.slice(-2).join(d.includes('\\') ? '\\' : '/') : d;
}

function goalCard(m) {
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
  const rest = more.join("\n\n").trim();
  return [
    h("div.goal-lab", null, ic("target" in ICONS ? "target" : "flag" in ICONS ? "flag" : "sparkles"), label),
    h("div.goal-main", null, main.trim()),
    rest ? h("details.goal-more", null, h("summary", null, L("Ver instruções enviadas ao modelo")), h("div.goal-rest", null, rest)) : null,
  ].filter(Boolean);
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

function ansThumb(imgs) {
  const first = imgs[0];
  return h('button.ans-thumb', { type: 'button', dataset: { k: 'thumb' }, title: imgs.length > 1 ? L('{0} imagens', imgs.length) : first.title || '', onclick: () => imgGallery(imgs, 0) },
    h('img', { src: first.src, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer', onerror: (e) => e.target.closest('.ans-thumb')?.remove() }),
    imgs.length > 1 ? h('span.ans-n', null, '+' + (imgs.length - 1)) : null);
}

/** Visualizador das imagens da resposta: a grande em cima, as outras embaixo; Esc ou clique fora fecha. */
function imgGallery(imgs, i0) {
  let i = i0;
  const big = h('img.gal-big', { alt: '', referrerPolicy: 'no-referrer' });
  const cap = h('div.gal-cap');
  const strip = h('div.gal-strip');
  const back = h('div.modal-back.gal-back', { onclick: (e) => { if (e.target === back) close(); } });
  const show = (k) => {
    i = (k + imgs.length) % imgs.length;
    const it = imgs[i];
    big.src = it.src;
    cap.replaceChildren(...[h('span', null, it.title || ''),
      it.href ? h('a', { href: it.href, target: '_blank', rel: 'noopener' }, ic('external' in ICONS ? 'external' : 'link'), L('Abrir a página')) : null,
      it.path ? h('button.link', { type: 'button', onclick: () => api('/api/reveal', { path: it.path, ws: S.ws.path }).catch(() => {}) }, ic('folder'), L('Mostrar na pasta')) : null].filter(Boolean));
    strip.querySelectorAll('img').forEach((x, j) => x.classList.toggle('on', j === i));
  };
  imgs.forEach((it, j) => strip.append(h('img', { src: it.src, alt: '', referrerPolicy: 'no-referrer', onclick: () => show(j) })));
  const key = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') show(i + 1); else if (e.key === 'ArrowLeft') show(i - 1); };
  function close() { back.remove(); document.removeEventListener('keydown', key); }
  document.addEventListener('keydown', key);
  back.append(h('div.gal', null, h('button.gal-x', { type: 'button', onclick: close, html: svg('x') }), big, cap, imgs.length > 1 ? strip : null));
  document.body.append(back);
  show(i);
}
