/* llama studio - artefatos: entregas que o modelo cria fora do texto (página HTML, documento, SVG, diagrama
   Mermaid, código), com versões. Aparecem num painel ao lado da conversa (aba Artefato) e na página Artefatos.
   O servidor guarda em dados/artefatos (src/artefatos.rs). */
'use strict';

S.art = { id: null, v: null, data: null };
const ART_ICON = { html: 'globe', markdown: 'fileText', svg: 'image', mermaid: 'branch', code: 'fileCode' };
const ART_KIND = () => ({ html: L('Página'), markdown: L('Documento'), svg: L('Imagem SVG'), mermaid: L('Diagrama'), code: L('Código') });

/** O documento para o iframe de um artefato (página, SVG ou diagrama). */
function artDoc(kind, src) {
  if (kind === 'html') return prevDoc(src, 'html');
  if (kind === 'svg') return prevDoc(src, 'svg');
  if (kind === 'mermaid') return prevDoc(src, 'mermaid');
  return '';
}

function artifactContent(d) {
  const { id, kind, lang } = d.meta;
  const key = id + ':' + d.v;
  if (kind === 'markdown') return { key, html: md(d.content) };
  if (kind === 'code') return { key, html: md('```' + (lang || '') + '\n' + d.content + '\n```') };
  return { key, frame: { document: artDoc(kind, d.content), sandbox: PREV_SANDBOX, title: L('Prévia') } };
}

async function openArtifact(id, v, { quiet } = {}) {
  try {
    const d = await api(`/api/artifacts/get?id=${encodeURIComponent(id)}${v ? '&v=' + v : ''}`);
    S.art = { id, v: d.v, data: d };
    // celular na nuvem: o painel lateral não aparece; abre em tela cheia
    if (!quiet && document.documentElement.classList.contains('cloud') && innerWidth <= 640) {
      const body = h('div.art-modal');
      const dispose = window.StudioChat.mountArtifactContent(body, artifactContent(d));
      modal({ title: d.meta.title, wide: true, body, onClose: dispose });
      return;
    }
    if (!quiet) { if (MQ_WS.matches) S.wsDrawer = true; else { store.set('wsHidden', false); document.body.classList.add('ws-force'); S._wsForceId = S.curId; } applyLayout(); }
    setWsTab('artifact');
  } catch (e) { toast(e.message, 'err'); }
}

function artFileName(d) {
  const ext = { html: 'html', markdown: 'md', svg: 'svg', mermaid: 'mmd' }[d.meta.kind] || (d.meta.lang || 'txt');
  return (d.meta.title || 'artefato').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80) + '.' + ext;
}

async function artDownload(d) {
  // no app do PC o WebView ignora o download de blob: o servidor grava em Downloads e abre a pasta
  if (!S.info?.cloud && !HUB) {
    try { const r = await api('/api/download', { name: artFileName(d), text: d.content }); toast(L('Salvo em {0}', r.path)); return; }
    catch (e) { toast(e.message, 'err'); return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([d.content], { type: 'text/plain' }));
  a.download = artFileName(d);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** A aba Artefato do painel lateral. */
function drawArtifactTab() {
  const d = S.art.data;
  workspacePanel.hasArtifact = !!d;
  const action = (id, icon, label, run) => ({ id, icon: svg(icon), label, run });
  const list = action('all', 'layers', L('Todos os artefatos'), () => setView('artifacts'));
  if (!d) {
    workspacePanel.artifact = { empty: L('Quando o modelo criar uma página, um documento ou um diagrama, ele aparece aqui.'), list };
    return;
  }
  const meta = d.meta;
  workspacePanel.artifact = {
    title: meta.title, kind: ART_KIND()[meta.kind] || meta.kind, icon: svg(ART_ICON[meta.kind] || 'file'),
    version: d.v, versionLabel: L('Versão'),
    versions: (meta.versions || []).slice().reverse().map((v) => ({ id: v.v, text: L('v{0}', v.v) + (v.note ? ' · ' + v.note.slice(0, 40) : '') })),
    selectVersion: (version) => openArtifact(meta.id, version, { quiet: true }),
    oldVersion: d.v === meta.v ? '' : L('Você está vendo a versão {0} de {1}.', d.v, meta.v),
    latest: () => openArtifact(meta.id, null, { quiet: true }), latestLabel: L('Ver a mais nova'),
    actions: [
      ['html', 'svg', 'mermaid'].includes(meta.kind) ? action('full', 'expand', L('Tela cheia'), () => prevFull(artDoc(meta.kind, d.content), meta.title)) : null,
      action('copy', 'copy', L('Copiar'), () => { navigator.clipboard?.writeText(d.content); toast(L('Copiado')); }),
      action('download', 'download', L('Baixar'), () => artDownload(d)),
      list,
    ].filter(Boolean),
    content: artifactContent(d),
  };
}

/** O cartão do artefato no resultado da ferramenta. */
/** Cartão de artefato criado ou atualizado, para o ArtifactCard (Vue). */
function artData(a) {
  return {
    icon: svg(ART_ICON[a.kind] || 'file'), title: a.title, sub: (ART_KIND()[a.kind] || a.kind) + ' · ' + L('v{0}', a.v),
    openLabel: L('Abrir'), open: () => openArtifact(a.id, a.v),
  };
}

/** Resultado novo de artifact na conversa aberta: mostra no painel. */
function artAfterTool(conv, tmsg) {
  const a = tmsg?.data?.artifact;
  if (!a || EXECUTOR || conv.id !== S.curId) return;
  openArtifact(a.id, a.v);
}

let artifactsPage;
let artifactsRequest = 0;

function artifactRow(artifact) {
  const conv = S.convs.find((c) => c.id === artifact.conv);
  return {
    id: artifact.id, title: artifact.title || '', conv: conv?.id,
    icon: svg(ART_ICON[artifact.kind] || 'file'),
    detail: [ART_KIND()[artifact.kind] || artifact.kind, L('v{0}', artifact.v), fmtStamp(artifact.updated)].filter(Boolean).join(' · '),
    conversation: conv ? L('Conversa: {0}', conv.title) : '',
  };
}

function openArtifactRow(item) {
  if (item.conv) { selectConv(item.conv); setView('chat'); }
  openArtifact(item.id);
}

async function renameArtifactRow(item) {
  const title = await promptBox(L('Renomear'), L('Novo nome'), item.title, L('Salvar'));
  if (!title) return;
  try {
    await api('/api/artifacts/rename', { id: item.id, title });
    artifactsPage.items = artifactsPage.items.map((row) => row.id === item.id ? { ...row, title } : row);
    if (S.art.id === item.id && S.art.data) {
      S.art.data.meta.title = title;
      drawArtifactTab();
    }
  } catch (e) { toast(e.message, 'err'); }
}

async function removeArtifactRow(item) {
  if (!(await confirmBox(L('Apagar o artefato "{0}" e todas as versões?', item.title), L('Apagar'), true))) return;
  try {
    await api('/api/artifacts/delete', { id: item.id });
    artifactsPage.items = artifactsPage.items.filter((row) => row.id !== item.id);
    if (S.art.id === item.id) {
      S.art = { id: null, v: null, data: null };
      drawArtifactTab();
    }
  } catch (e) { toast(e.message, 'err'); }
}

async function renderArtifactsPage() {
  const page = $('#view-artifacts .page');
  if (!page) return;
  artifactsPage ||= window.StudioChat.mountArtifactsPage(page, {
    labels: {
      title: L('Artefatos'), lead: L('Páginas, documentos, diagramas e códigos que o modelo criou, com as versões.'),
      search: L('Buscar artefatos'), loading: L('Carregando...'), noMatch: L('Nada com esse nome.'),
      empty: L('Nenhum artefato ainda. Peça numa conversa: "faça uma página...", "escreva um relatório...", "desenhe um diagrama...".'),
      rename: L('Renomear'), delete: L('Apagar'),
    },
    icons: { rename: svg('edit'), delete: svg('trash') },
    actions: { open: openArtifactRow, rename: renameArtifactRow, remove: removeArtifactRow },
  });
  const request = ++artifactsRequest;
  Object.assign(artifactsPage, { loading: true, error: '' });
  try {
    const { artifacts } = await api('/api/artifacts');
    if (request === artifactsRequest) artifactsPage.items = (artifacts || []).map(artifactRow);
  } catch (e) { if (request === artifactsRequest) artifactsPage.error = e.message; }
  finally { if (request === artifactsRequest) artifactsPage.loading = false; }
}

/** Se o modelo criou um artefato e também colou o mesmo código na resposta, o bloco repetido vira uma linha que
    aponta para o artefato (some a cópia da tela e do contexto). Vale só para a vez atual. */
function artDedupe(conv) {
  const ms = conv.messages;
  let start = ms.length - 1;
  while (start > 0 && ms[start].role !== 'user') start--;
  const arts = [];
  for (let i = start; i < ms.length; i++) {
    const m = ms[i];
    if (m.role !== 'assistant' || !Array.isArray(m.tool_calls)) continue;
    for (const t of m.tool_calls) {
      if (t.function?.name !== 'artifact') continue;
      const a = parseArgs(t.function.arguments) || {};
      if ((a.action === 'create' || a.action === 'rewrite') && String(a.content || '').trim().length > 80) arts.push({ title: a.title || '', text: String(a.content).trim() });
    }
  }
  if (!arts.length) return;
  const norm = (x) => x.replace(/\s+/g, ' ').trim();
  const same = (code) => arts.find((a) => { const x = norm(code), y = norm(a.text); return x.length > 80 && (x === y || (Math.min(x.length, y.length) / Math.max(x.length, y.length) > 0.9 && (x.startsWith(y.slice(0, 200)) || y.startsWith(x.slice(0, 200))))); });
  for (let i = start; i < ms.length; i++) {
    const m = ms[i];
    if (m.role !== 'assistant' || typeof m.content !== 'string' || !m.content.includes('```')) continue;
    m.content = m.content.replace(/```[^\n]*\n([\s\S]*?)```/g, (all, code) => {
      const a = same(code);
      return a ? L('_(o código está no artefato **{0}**, no painel ao lado)_', a.title || L('sem título')) : all;
    });
  }
}
