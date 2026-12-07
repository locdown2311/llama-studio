/* llama studio - recursos dos projetos: base de conhecimento e conversa entre as conversas do projeto */
'use strict';

/* ============================================================ base de conhecimento
   As fontes (a pasta do projeto e/ou outras pastas e arquivos) viram trechos pesquisáveis no servidor
   (src/kb.rs). O modelo procura com search_knowledge; o índice se atualiza sozinho a cada busca. */
function kbSources(p) {
  if (!p?.kb?.on) return [];
  return [...new Set([...(p.kb.dir !== false && p.dir ? [p.dir] : []), ...(p.kb.paths || [])])];
}
function kbOn(conv) { return kbSources(projectOf(conv)).length > 0; }

async function runSearchKnowledge(tctx, args) {
  const p = projectOf(tctx.conv);
  const sources = kbSources(p);
  if (!sources.length) return { content: L('Este projeto não tem base de conhecimento ligada.'), isError: true };
  const query = String(args?.query || '').trim();
  if (!query) return { content: L('Passe query com as palavras a procurar.'), isError: true };
  const r = await api('/api/kb/search', { id: p.id, sources, query, k: Number(args?.k) || 6, path: String(args?.path || '') }, { signal: tctx.signal });
  const tr = r.stats.transcribing ? L(' ({0} gravação(ões) ainda sendo transcrita(s): tente de novo daqui a pouco)', r.stats.transcribing) : '';
  if (!r.hits.length) return { content: L('Nada encontrado na base para "{0}" ({1} documentos, {2} trechos). Tente outras palavras, sinônimos ou termos mais específicos.', query, r.stats.files, r.stats.chunks) + tr };
  const out = r.hits.map((x, i) => {
    const src = x.url || x.path;
    const where = x.url ? src : x.line ? L('{0}, linha {1}', src, x.line) : L('{0}, parte {1} de {2}', src, x.part, x.of);
    return `[${i + 1}] ${where}\n${x.text}`;
  });
  return { content: L('{0} trecho(s) da base de conhecimento para "{1}":\n\n', r.hits.length, query) + out.join('\n\n---\n\n') + tr };
}

function knowledgeProjectSettings(p) {
  return {
    labels: {
      title: L('Base de conhecimento'), enable: L('Ligar a base de conhecimento'), projectFolder: L('A pasta do projeto'),
      hint: L('O modelo procura nos documentos das fontes abaixo e cita de onde tirou: texto, Markdown, código, HTML, Word, PDF, áudio e vídeo (transcritos pelo Whisper) e links (sites, repositórios do GitHub e vídeos do YouTube). O índice se atualiza sozinho quando os arquivos mudam.'),
      remove: L('Remover'), pick: L('Adicionar pasta ou arquivo'), link: L('Adicionar link'), index: L('Indexar agora'), add: L('Adicionar'),
      linkExample: L('https://... (site, github.com/dono/repo ou vídeo do YouTube)'),
      checking: L('Conferindo o índice...'), indexing: L('Indexando... (links e PDFs grandes podem levar um tempo)'),
    },
    icons: { web: svg('globe'), file: svg('file'), remove: svg('x'), add: svg('plus'), refresh: svg('refresh') },
    pick: (draft) => pickPath({ title: L('Pasta ou arquivo da base'), mode: 'any', start: draft.kb.paths.at(-1) || draft.dir || S.info.workspace }),
    invalid: () => toast(L('Cole um link começando com https://'), 'err'),
    error: (error) => toast(error.message, 'err'),
    index: p ? (draft, force) => knowledgeStatus(p.id, draft, force) : null,
  };
}

async function knowledgeStatus(id, project, force) {
  const sources = kbSources(project);
  if (!sources.length) return { text: L('Nenhuma fonte escolhida.') };
  const result = await api('/api/kb/status', { id, sources, force: !!force });
  const errors = result.errors || [], missing = result.missing || [];
  const text = [
    result.chars >= 1000 ? L('{0} documento(s), {1} trechos (~{2} mil caracteres).', result.files, result.chunks, Math.round(result.chars / 1000)) : L('{0} documento(s), {1} trechos.', result.files, result.chunks),
    result.changed ? L('{0} lido(s) agora.', result.changed) : '',
    errors.length ? L('{0} ficaram de fora (ex.: {1}: {2}).', errors.length, basename(errors[0].path), errors[0].error) : '',
    missing.length ? L('Não achei: {0}.', missing.join(', ')) : '',
    result.capped ? L('Parou em 6000 arquivos: escolha pastas mais específicas.') : '',
    result.transcribing ? L('Transcrevendo {0} gravação(ões){1}: elas entram na base quando terminar.', result.transcribing, result.media?.current ? ' (' + result.media.current + ')' : '') : '',
  ].filter(Boolean).join(' ');
  return {
    text, poll: !!result.transcribing,
    links: (result.web || []).map((source) => ({
      url: source.url, error: source.error, icon: svg(source.kind === 'youtube' && 'play' in ICONS ? 'play' : 'globe'),
      text: source.error ? L('{0}: {1}', source.url, source.error) : L('{0}: {1} arquivo(s){2}', source.title || source.url, source.files,
        source.kind === 'site' ? L(' (páginas do site)') : source.kind === 'github' ? L(' (do repositório)') : L(' (transcrição)')),
    })),
  };
}

/* ============================================================ conversas do projeto falando entre si
   Uma conversa manda um pedido para outra do mesmo projeto; a outra responde com o modelo e o contexto dela,
   e a resposta volta como resultado da ferramenta. Para não travar: no máximo 2 saltos (A→B→C), e quem está
   esperando uma resposta não é esperado de volta. */
S.peerWait = new Map(); // conversa que espera → conversa esperada

function peersOf(conv) {
  const p = projectOf(conv);
  return p ? S.convs.filter((c) => c.projectId === p.id && c.id !== conv.id) : [];
}
function peersOn(conv) { return peersOf(conv).length > 0; }

function chatState(c) {
  if (running(c)) return L('respondendo agora');
  if (c.bg) return L('em segundo plano');
  if (c.queue?.length) return L('{0} na fila', c.queue.length);
  return L('parada');
}
const clip = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };

function runListChats(tctx) {
  const list = peersOf(tctx.conv).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (!list.length) return { content: L('Não há outras conversas neste projeto.') };
  return { content: list.map((c) => {
    const firstU = c.messages.find((m) => m.role === 'user' && !m.hidden)?.content;
    const lastA = [...c.messages].reverse().find((m) => m.role === 'assistant' && m.content?.trim())?.content;
    return `- id ${c.id} · "${c.title}" · ${chatState(c)} · ${L('atualizada em {0}', fmtStamp(c.updatedAt))}`
      + (firstU ? `\n  ${L('pedido inicial')}: ${clip(firstU, 160)}` : '')
      + (lastA ? `\n  ${L('última resposta')}: ${clip(lastA, 200)}` : '');
  }).join('\n') };
}

function findPeer(conv, key) {
  const list = peersOf(conv);
  const k = String(key || '').trim().replace(/^id\s+/i, '');
  const low = k.toLowerCase();
  return list.find((c) => c.id === k) || list.find((c) => c.title.toLowerCase() === low)
    || (() => { const m = list.filter((c) => c.title.toLowerCase().includes(low)); return m.length === 1 ? m[0] : null; })();
}

async function runSendToChat(tctx, tmsg, args) {
  const conv = tctx.conv;
  const target = findPeer(conv, args?.chat);
  if (!target) return { content: L('Não achei a conversa "{0}" neste projeto. Use list_chats para ver os ids.', args?.chat || ''), isError: true };
  const text0 = String(args?.message || '').trim();
  if (!text0) return { content: L('A mensagem está vazia.'), isError: true };
  const lastU = [...conv.messages].reverse().find((m) => m.role === 'user' && !m.hidden);
  const hop = lastU?.peer?.hop || 0;
  let wait = args?.wait_reply !== false;
  let why = '';
  if (wait && hop >= 2) { wait = false; why = L(' (sem esperar: esta conversa já está respondendo a um pedido de outra, e a corrente para aqui)'); }
  if (wait && S.peerWait.get(target.id) === conv.id) { wait = false; why = L(' (sem esperar: "{0}" está esperando a sua resposta)', target.title); }
  const req = uid();
  const text = L('[Mensagem da conversa "{0}" (id {1}), do mesmo projeto]\n\n{2}', conv.title, conv.id, text0)
    + (wait ? L('\n\n(Ela espera a sua resposta: responda direto ao que foi pedido; a sua resposta final volta para ela.)') : L('\n\n(Ela não espera resposta.)'));
  const item = { content: text, parts: [{ t: 'text', v: text }], refs: [], peer: { id: conv.id, title: conv.title, hop: hop + 1, req }, noBg: true };
  if (running(target) || target.bg) enqueue(target, item);
  else submit(target, item).catch((e) => console.warn('peer', e));
  if (!wait) return { content: L('Entregue para "{0}"{1}.', target.title, why) };
  if (tmsg) { tmsg._peerWait = target.title; scheduleRender(); }
  S.peerWait.set(conv.id, target.id);
  const t0 = Date.now();
  let seen = false;
  try {
    for (;;) {
      if (tctx.signal?.aborted) return { content: L('Cancelado pelo usuário.'), isError: true };
      if (running(target)) seen = true;
      const i = target.messages.findIndex((m) => m.peer?.req === req);
      const queued = (target.queue || []).some((q) => q.peer?.req === req);
      if (i >= 0 && !queued && !running(target) && !target.bg) {
        const after = target.messages.slice(i + 1).filter((m) => m.role === 'assistant' && m.content?.trim());
        if (seen || after.length) {
          const reply = after.at(-1)?.content?.trim();
          return { content: reply ? L('Resposta de "{0}":\n\n{1}', target.title, reply) : L('"{0}" terminou sem responder em texto.', target.title) };
        }
      }
      if (Date.now() - t0 > 600000) return { content: L('"{0}" não respondeu em 10 minutos. A mensagem ficou lá; siga sem a resposta ou pergunte de novo depois.', target.title) };
      await new Promise((ok) => setTimeout(ok, 700));
    }
  } finally {
    S.peerWait.delete(conv.id);
    if (tmsg) delete tmsg._peerWait;
  }
}

/* ============================================================ ramo com pasta própria (git)
   "Ramificar" cria, além da conversa nova, uma pasta só do ramo (src/ramos.rs): worktree do git quando a pasta
   é de um repositório, cópia com git dentro quando não é. O ramo mexe só nela; a faixa mostra o que mudou e
   leva as mudanças para a pasta original quando você quiser. */
async function forkFolder(orig, c, conv, upto) {
  const dir = wsOf(conv);
  if (S.settings.forkWs === false || !dir) return;
  // ações da conversa original depois do ponto do ramo (da mais nova para a mais antiga): o ramo começa antes delas
  const rewind = conv.messages.slice(upto + 1).flatMap((m) => (m.tool_calls || []).map((t) => t.id)).reverse();
  try {
    const r = await api('/api/fork/create', { id: c.id, orig: dir, conv: conv.id, rewind });
    c.forkWs = { dir: r.dir, root: r.root, base: r.base, kind: r.kind, top: r.top, orig: r.orig };
    saveConvs();
    if (S.curId === c.id) { syncWsRoot(true); drawForkBar(); }
    toast(r.kind === 'worktree' ? L('Ramo com pasta própria (git worktree): o que ele mudar não mexe na original.') : L('Ramo com pasta própria (cópia): o que ele mudar não mexe na original.'));
  } catch (e) {
    toast(L('O ramo usa a mesma pasta da original: {0}', e.message), 'err');
  }
}

function forkInfo(c) { const f = c.forkWs; return { root: f.root, base: f.base, kind: f.kind, top: f.top, orig: f.orig }; }

function drawForkBar() {
  if (!composerNotices) return;
  const c = cur();
  composerNotices.fork = c?.forkWs ? {
    id: 'forkbar', cls: 'forkbar', icon: 'branch' in ICONS ? 'branch' : 'folder', title: c.forkWs.dir,
    text: c.forkWs.kind === 'worktree' ? L('Pasta do ramo (git worktree)') : L('Pasta do ramo (cópia)'),
    actions: [{ label: L('Ver mudanças'), run: () => forkReview(c) }],
  } : null;
}

async function forkReview(c) {
  let r;
  try { r = await api('/api/fork/diff', forkInfo(c)); } catch (e) { toast(e.message, 'err'); return; }
  const files = r.files || [];
  let m;
  const body = files.length
    ? h('div.fork-diff', null,
        h('div.fork-files', null, files.map((f) => h('div.fork-file', null, h('code', null, f.path), h('span.add', null, f.add == null ? L('binário') : '+' + f.add), f.del ? h('span.del', null, '−' + f.del) : null))),
        h('pre.fork-patch', null, r.patch))
    : h('p.muted', null, L('Nada mudou na pasta do ramo desde que ele começou (ou desde a última vez que você levou as mudanças).'));
  m = modal({
    title: L('Mudanças do ramo'), wide: true, body,
    foot: [
      h('button.btn', { onclick: () => m.close() }, L('Fechar')),
      files.length ? h('button.btn.primary', { onclick: async () => {
        if (!(await confirmBox(L('Levar {0} arquivo(s) para a pasta original ({1})?', files.length, c.forkWs.orig), L('Levar'), false))) return;
        try {
          const a = await api('/api/fork/apply', forkInfo(c));
          c.forkWs.base = a.base; saveConvs();
          m.close(); toast(L('Mudanças levadas para a pasta original.'));
        } catch (e) { toast(e.message, 'err'); }
      } }, L('Levar para a original')) : null,
    ],
  });
}

/** Ao apagar a conversa do ramo, a pasta dele vai junto. */
function forkCleanup(c) {
  if (c?.forkWs) api('/api/fork/remove', forkInfo(c)).catch(() => {});
}
