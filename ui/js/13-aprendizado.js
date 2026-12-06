/* llama studio - atividade, pedidos laterais, regras, habilidade da conversa, pré-leitura */
'use strict';

/* ============================================================ início */
/* ------------------------------------------------------------ abas do espaço de trabalho */
function setWsTab(tab) {
  const fromResults = tab === 'results';
  if (tab === 'activity' || fromResults) tab = 'files';
  S.wsTab = tab; store.set('wsTab', tab);
  const ws = $('#ws');
  ws.classList.toggle('tab-activity', tab !== 'files');
  $$('.ws-tabs button').forEach((b) => {
    const selected = b.dataset.tab === tab;
    b.classList.toggle('on', selected);
    b.setAttribute('aria-selected', String(selected));
  });
  $('#ws-notebook').hidden = tab !== 'notebook';
  if ($('#ws-artifact')) $('#ws-artifact').hidden = tab !== 'artifact';
  if ($('#ws-browser')) $('#ws-browser').hidden = tab !== 'browser';
  ws.classList.toggle('tab-browser', tab === 'browser');
  ws.classList.toggle('has-browser', tab === 'browser' || (typeof NAV !== 'undefined' && NAV.open));
  if (tab === 'browser' && typeof navOnShow === 'function') navOnShow();

  ws.classList.toggle('tab-artifact', tab === 'artifact');
  // a aba Artefato só aparece quando há um artefato aberto (no painel estreito não cabem as quatro)
  ws.classList.toggle('has-art', tab === 'artifact' || !!S.art?.data);
  if (tab === 'artifact') drawArtifactTab();
  if (tab === 'notebook') drawNotebook();
  if (tab === 'files') setExplorerMode(fromResults ? 'changes' : S.ws.explorer || 'tree');
}

/* ------------------------------------------------------------ resultados e fontes no explorador */
function convOutputs(c) {
  const res = new Map(), src = new Map();
  if (!c) return { res: [], src: [] };
  const calls = new Map();
  for (const m of c.messages) {
    for (const tc of m.tool_calls || []) calls.set(tc.id, tc);
    if (m.role === 'user') for (const r of m.refs || []) if (r.path) src.set('f:' + r.path, { kind: 'file', icon: isImgRef(r) ? 'image' : 'paperclip' in ICONS ? 'paperclip' : 'file', t: r.name || basename(r.path), sub: r.path, path: r.path });
    if (m.role !== 'tool' || m.undone || m.isError || (m.status && m.status !== 'ok')) continue;
    const tc = calls.get(m.tool_call_id);
    const name = m.name || tc?.function?.name || '';
    const a = parseArgs(tc?.function?.arguments) || {};
    const d = m.data || {};
    if (d.artifact?.id) res.set('a:' + d.artifact.id, { kind: 'art', icon: 'layers', t: d.artifact.title || L('Artefato'), sub: L('Artefato · v{0}', d.artifact.v), id: d.artifact.id, v: d.artifact.v });
    if (d.image) res.set('i:' + d.image, { kind: 'img', icon: 'image', t: basename(d.image), sub: d.image, path: d.image });
    if (FILE_MUT.has(name) && a.path) {
      const dir = name === 'create_directory';
      const created = dir || (name === 'write_file' && /^(Criado|Created)/.test(String(m.content)));
      const key = 'f:' + explorerPathKey(a.path, c);
      res.set(key, {
        kind: dir ? 'dir' : 'file', icon: dir ? 'folder' : 'file', t: basename(a.path), path: a.path,
        change: res.get(key)?.change === 'new' || created ? 'new' : 'edit',
      });
    }
    if (name === 'web_fetch' && (a.url || d.url)) src.set('u:' + (d.url || a.url), { kind: 'url', icon: 'globe', t: d.title || a.url, sub: d.url || a.url, url: d.url || a.url });
    if (name === 'web_search' && a.query) src.set('q:' + a.query, { kind: 'q', icon: 'search', t: a.query, sub: L('busca na web') });
    if (name.includes('__')) { const srv = name.split('__')[0]; src.set('m:' + srv, { kind: 'mcp', icon: 'plug', t: srv, sub: L('conector') }); }
  }
  return { res: [...res.values()].reverse(), src: [...src.values()].reverse() };
}

function explorerPath(path, c) {
  if (/^(?:[a-z]:)?[\\/]/i.test(path)) return path;
  return (wsOf(c) || S.ws.path || '').replace(/[\\/]+$/, '') + '/' + path.replace(/^\.[\\/]/, '');
}

function explorerPathKey(path, c) {
  const absolute = explorerPath(path, c).replace(/\\/g, '/');
  return /^[a-z]:|^\/\//i.test(absolute) ? absolute.toLowerCase() : absolute;
}

function openOutput(it, c) {
  if (it.kind === 'art') { openArtifact(it.id, it.v); return; }
  if (it.kind === 'url') { window.open(it.url, '_blank', 'noopener'); return; }
  if (it.kind === 'img') { loadImg(it.path, wsOf(c)).then((src) => src && imgGallery([{ src, path: it.path, title: it.t }], 0)); return; }
  if (it.path) {
    const abs = explorerPath(it.path, c);
    if (it.kind === 'dir') { revealInTree(abs); return; }
    previewFile({ name: basename(abs), path: abs, rel: relOf(abs) });
  }
}

function setExplorerMode(mode) {
  if (mode !== 'git') gitWorkspace = '';
  S.ws.explorer = mode;
  $('#ws-tree').hidden = mode !== 'tree';
  $('#ws-changes').hidden = mode !== 'changes';
  $('#ws-git').hidden = mode !== 'git';
  for (const button of $$('#ws-made [data-explorer]')) button.setAttribute('aria-pressed', String(button.dataset.explorer === mode));
  drawExplorerChanges();
  syncGitExplorer();
}

let explorerStamp = '';
function drawExplorerChanges(force = false) {
  if (S.wsTab !== 'files' || S.ws.explorer !== 'changes' || $('#ws').inert) return;
  const box = $('#ws-changes');
  const c = cur();
  if (c?.messages.length) refreshChanges(c);
  const { res, src } = convOutputs(c);
  const groups = c ? chgGroups(c) : [];
  const savedPaths = new Set(groups.map(({ path }) => explorerPathKey(path, c)));
  const results = res.filter((it) => !it.change || !savedPaths.has(explorerPathKey(it.path, c)));
  const loading = c && S.chg.loading?.key === chgKey(c);
  const error = c && S.chg.key === chgKey(c) ? S.chg.error : '';
  const stamp = JSON.stringify([c?.id, S.ws.path, groups.map((g) => [g.first.id, g.last.id, g.last.missing]), results, src, loading, error]);
  if (!force && stamp === explorerStamp) return;
  explorerStamp = stamp;
  const focused = document.activeElement.closest('.chg-file > summary');
  const activePath = box.contains(focused) ? focused.title : null;
  const row = (it) => h('button.res-item', { type: 'button', title: it.path || it.sub || '', onclick: () => openOutput(it, c) },
    h('span.res-ico', { html: svg(it.icon in ICONS ? it.icon : 'file') }),
    h('span.conv-text', null, h('span.conv-name', null, it.t), h('span.conv-prev', null, it.path || it.sub || '')),
    it.change ? changeBadge(it.change) : null);
  const section = (title, items, action) => h('details.res-sec', { open: !!items.length },
    h('summary.res-head', null, h('b', null, title), h('span.muted.small', null, String(items.length))),
    h('div.res-list', null, items.map(row), action));
  const files = results.filter((it) => it.change);
  const outputs = results.filter((it) => !it.change);
  box.replaceChildren(...[
    loading ? h('p.res-empty', { role: 'status' }, L('Carregando alterações…')) : null,
    error ? h('p.res-empty', { role: 'status' }, L('Não foi possível carregar as alterações.')) : null,
    c && groups.length ? changesSection(c, groups, { preview: true }) : null,
    files.length ? section(L('Outros arquivos da conversa'), files) : null,
    !loading && !error && !groups.length && !files.length ? h('p.res-empty', null, L('Nenhum arquivo alterado nesta conversa.')) : null,
    section(L('Resultados'), outputs, h('button.btn.sm', { type: 'button', onclick: () => {
      closeDrawers();
      if (!readEditor().length) setEditorText(L('Crie '));
      focusEditor(true);
    } }, ic('plus'), L('Pedir um conteúdo'))),
    section(L('Fontes'), src, h('button.btn.sm', { type: 'button', onclick: () => {
      closeDrawers();
      $('#plus-btn')?.click();
    } }, ic('plus'), L('Anexar uma fonte')))].filter(Boolean));
  if (activePath) $$('.chg-file > summary', box).find((el) => el.title === activePath)?.focus({ preventScroll: true });
}

let actTimer = 0;
function drawActivitySoon() {
  if (!historyDialog || actTimer) return;
  actTimer = setTimeout(() => { actTimer = 0; drawActivity(); }, 300);
}

function jumpTo(start, toolId) {
  historyDialog?.close();
  followBottom = false;
  if (toolId) S.openTools.add(toolId);
  if (toolId && $$('.tl-more').length) S.openTools.add('tl-all-' + start);
  revealBlock(cur(), start);
  renderMessages(false);
  const el = $(`#messages [data-start="${start}"]`);
  if (!el) return;
  const target = toolId ? $$('.tool', el).find((t) => t.dataset.id === toolId) || el : el;
  const box = $('#messages');
  box.scrollTo({ top: box.scrollTop + historyOffset(target, box) - 24, behavior: scrollMotion() });
  scrollAnchor = captureAnchor();
  target.classList.add('flash'); setTimeout(() => target.classList.remove('flash'), 1400);
}

/* ------------------------------------------------------------ pedidos laterais ao modelo */
/** Uma pergunta curta ao modelo, sem ferramentas nem raciocínio, num slot que não estraga o cache da conversa. */
async function sideAsk(conv, system, user, { maxTokens = 300, temperature = 0, signal } = {}) {
  const extra = { chat_template_kwargs: { enable_thinking: false }, reasoning_budget: 0, temperature, max_tokens: maxTokens, _fixed: true };
  let m = { content: '', reasoning: '', tool_calls: [] };
  const msgs = [{ role: 'system', content: system }, { role: 'user', content: user }];
  const sig = signal || new AbortController().signal;
  const bgApi = apiFor('background');
  if (bgApi) {
    try { await streamApi(msgs, [], m, sig, null, { _p: bgApi, temperature, max_tokens: maxTokens }); return splitThink(m.content || '').text.trim(); }
    catch (e) { if (sig.aborted) throw e; m = { content: '', reasoning: '', tool_calls: [] }; } // cai para o local
  }
  await sideRun(conv, extra, () => streamRaw(msgs, [], m, sig, null, extra));
  return splitThink(m.content || '').text.trim();
}
const clipText = (t, n) => { t = String(t ?? ''); return t.length > n ? t.slice(0, n) + ` [... +${t.length - n}]` : t; };

/* ------------------------------------------------------------ correções viram regras */
// Negou uma ação ou desfez uma alteração: o studio propõe uma regra curta e você escolhe onde ela vale.
// Só chama o modelo quando você clica (custa uma resposta curta).
async function ruleFrom(conv, res, tc, what) {
  const args = parseArgs(tc.function?.arguments) ?? tc.function?.arguments;
  const proj = projectOf(conv);
  const ta = h('textarea.textarea', { rows: 3, placeholder: L('Escrevendo uma sugestão...') });
  const dests = [['system', L('Todas as conversas (prompt de sistema)')], ...(proj ? [['project', L('Só o projeto "{0}"', proj.name)]] : []), ['auditor', L('Política do auditor') + (S.settings.auditor ? '' : ' (desligado)')]];
  const dest = h('select.select', null, dests.map(([v, l]) => h('option', { value: v }, l)));
  dest.value = proj ? 'project' : 'system';
  let m;
  const save = () => {
    const rule = ta.value.trim().replace(/^[-*]\s*/, '');
    if (!rule) { toast(L('Escreva a regra.'), 'err'); return; }
    const add = (txt) => {
      const head = L('Regras aprendidas com o usuário:');
      txt = (txt || '').trimEnd();
      return txt.includes(head) ? `${txt}\n- ${rule}` : `${txt}${txt ? '\n\n' : ''}${head}\n- ${rule}`;
    };
    if (dest.value === 'project' && proj) { proj.instructions = add(proj.instructions); saveProjects(); }
    else if (dest.value === 'auditor') { S.settings.auditPolicy = add(S.settings.auditPolicy?.trim() || AUDIT_POLICY); store.set('settings', S.settings); }
    else { S.settings.systemPrompt = add(S.settings.systemPrompt); store.set('settings', S.settings); }
    m.close(); toast(L('Regra salva. Vale a partir da próxima mensagem.'));
  };
  m = modal({ title: L('Transformar em regra'), body: h('div.form', null,
    h('p.muted', { style: { margin: 0 } }, L('Você {0} {1} ({2}). Uma regra curta evita que isso se repita.', what === 'negou' ? L('negou') : L('desfez'), tc.function?.name, clipText(toolSummary(tc.function?.name, args), 80))),
    h('div.field', null, h('label', null, L('Regra')), ta),
    h('div.field', null, h('label', null, L('Onde vale')), dest, h('small', null, L('No prompt ou no projeto, o modelo evita a ação. No auditor, ela passa a exigir sua aprovação.')))),
  foot: [h('button.btn', { onclick: () => m.close() }, L('Cancelar')), h('button.btn.primary', { onclick: save }, L('Salvar regra'))] });
  const lastUser = [...conv.messages].reverse().find((x) => x.role === 'user' && !x.hidden);
  const fallback = L('Não use {0} para "{1}" sem perguntar antes.', tc.function?.name, clipText(toolSummary(tc.function?.name, args), 60));
  try {
    const r = await sideAsk(conv, L('Você transforma uma correção do usuário numa regra curta para um agente de IA. Escreva UMA regra no imperativo, em português, com no máximo 25 palavras, generalizando o que o usuário não quer (não cite valores únicos se uma regra geral servir). Responda só com a regra, sem aspas.'),
      L('Pedido do usuário: {0}\nAção do agente: {1} {2}\nO usuário {3} dessa ação.', clipText(lastUser ? plainOf(lastUser) : '', 600), tc.function?.name, clipText(JSON.stringify(args), 1200), what === 'negou' ? L('negou a execução') : L('desfez o resultado')), { maxTokens: 80 });
    if (!ta.value) ta.value = r.split('\n')[0].replace(/^["'“]|["'”]$/g, '') || fallback;
  } catch { if (!ta.value) ta.value = fallback; }
  ta.placeholder = '';
}

/* ------------------------------------------------------------ habilidade a partir da conversa */
function transcriptOf(c, limit = 14000) {
  const out = [];
  for (const m of c.messages) {
    if (m.hidden) continue;
    if (m.role === 'user') out.push(L('USUÁRIO: {0}', clipText(plainOf(m), 1500)));
    else if (m.role === 'assistant') {
      const t = splitThink(m.content || '').text.trim();
      if (t) out.push(L('AGENTE: {0}', clipText(t, 700)));
      for (const tc of m.tool_calls || []) {
        const r = c.messages.find((x) => x.role === 'tool' && x.tool_call_id === tc.id);
        const st = !r ? '?' : r.status === 'denied' ? L('negada') : r.isError ? L('erro: ') + clipText(r.content, 160) : 'ok';
        out.push(`  → ${tc.function?.name}(${clipText(tc.function?.arguments, 160)}) = ${st}`);
      }
    } else if (m.role === 'error') out.push(L('ERRO: {0}', clipText(m.content, 200)));
  }
  let t = out.join('\n');
  if (t.length > limit) t = t.slice(0, limit * 0.35) + '\n[... meio omitido ...]\n' + t.slice(-limit * 0.65);
  return t;
}
async function skillFromConv(c) {
  if (!c.messages.some((m) => m.role === 'assistant')) { toast(L('A conversa ainda não tem trabalho para virar habilidade.')); return; }
  const ac = new AbortController();
  const m = modal({ title: L('Criar habilidade'), body: h('div.gen-wait', null, h('span', { html: svg('loader', 'spin') }), L('Lendo a conversa e escrevendo a habilidade...')), foot: [h('button.btn', { onclick: () => { ac.abort(); m.close(); } }, L('Cancelar'))] });
  try {
    const d = await draftSkill(c, ac.signal);
    m.close();
    editSkill(null, d);
  } catch (e) { if (!ac.signal.aborted) { m.close(); toast(L('Não consegui gerar: ') + e.message, 'err'); } }
}

/** O rascunho de uma habilidade a partir da conversa (sem salvar): nome, descrição e corpo. */
async function draftSkill(c, signal) {
  const out = await sideAsk(c, L('Você escreve habilidades (SKILL.md) para um agente de IA local a partir de uma conversa que deu certo. Extraia o procedimento reutilizável: quando usar, passos na ordem, ferramentas e comandos que funcionaram, armadilhas e erros que apareceram e como foram resolvidos, e como verificar o resultado. Generalize (troque nomes de arquivos e valores específicos por descrições). Seja conciso. Responda exatamente neste formato:\nNOME: nome-em-kebab-case\nDESCRIÇÃO: uma frase dizendo quando usar\n---\n# Título\n(corpo em Markdown)'),
    L('Conversa "{0}":\n\n{1}', c.title, transcriptOf(c)), { maxTokens: 1600, temperature: 0.2, signal });
  const name = (out.match(/^\s*NOME:\s*(.+)$/mi)?.[1] || c.title).trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
  const description = (out.match(/^\s*DESCRI[CÇ][AÃ]O:\s*(.+)$/mi)?.[1] || '').trim();
  const i = out.indexOf('\n---');
  const body = (i >= 0 ? out.slice(i + 4) : out.replace(/^\s*(NOME|DESCRI[CÇ][AÃ]O):.*$/gmi, '')).trim();
  return { name, description, body };
}

/** Loop de habilidades: uma tarefa que deu certo vira uma sugestão de SKILL.md (uma vez por conversa).
   Roda depois do turno, sem prender a resposta: se falhar, não atrapalha nada. */
async function maybeAutoSkill(conv, g) {
  const mode = S.settings.autoSkill || 'ask';
  if (mode === 'off' || conv.plan || conv.skillOffered || !g || g.stop) return;
  // trabalho de verdade: mexeu em arquivo ou usou várias ferramentas
  if (g.writes === 0 && (g.seen?.size || 0) < 6) return;
  const last = [...conv.messages].reverse().find((m) => m.role === 'tool');
  if (last && (last.isError || last.status === 'error' || last.status === 'denied')) return;
  conv.skillOffered = Date.now();
  try {
    const d = await draftSkill(conv);
    if (!d.body || !d.name) return;
    const existe = (S.skills || []).some((s) => s.id === d.name);
    if (mode === 'auto') {
      if (existe) return; // não duplica
      await api('/api/skills/save', { name: d.name, description: d.description, body: d.body });
      conv.messages.push({ role: 'notice', icon: 'sparkles', content: L('Habilidade criada: {0} (Configurações › Habilidades).', d.name) });
      loadSkills?.();
    } else {
      conv.skillDraft = d;
      conv.messages.push({ role: 'notice', icon: 'sparkles', skill: true, content: L('Essa tarefa pode virar uma habilidade: {0}', d.name) });
    }
    saveConvs(); scheduleRender();
  } catch { /* é um extra: o turno já terminou */ }
}

/* ------------------------------------------------------------ pré-leitura do projeto */
// Mapa da pasta montado pelo servidor sem o modelo (milissegundos, em cache por 7 dias).
// O resumo em linguagem natural é opcional: uma resposta curta, só com o servidor parado à toa.
S.maps = new Map(); const mapTried = new Set();
async function ensureMap(conv, refresh) {
  const ws = wsOf(conv); if (!ws) return null;
  if (!refresh && S.maps.has(ws)) return S.maps.get(ws);
  try { const m = await api('/api/projmap', { ws, refresh: !!refresh }); S.maps.set(ws, m); return m; } catch { return null; }
}
async function maybeSummarizeMap(conv, force) {
  if (!conv || (!force && S.settings.projSummary !== true) || S.settings.projMap !== true && !force) return;
  const ws = wsOf(conv);
  if (!force && (mapTried.has(ws) || S.runs.size || S.health.status !== 'ok')) return;
  mapTried.add(ws);
  const map = await ensureMap(conv);
  if (!map || (map.summary && !force) || map.files === 0) return;
  try {
    const sum = await sideAsk(conv, L('Você recebe o mapa de uma pasta de trabalho (estrutura, tipos de arquivo e o começo de arquivos-chave). Escreva em português, em no máximo 6 linhas curtas: do que se trata, linguagem e ferramentas, onde fica o código principal, como rodar ou compilar se der para saber, e o que parecer importante. Não invente o que o mapa não mostra.'),
      map.text, { maxTokens: 260 });
    if (sum) { const r = await api('/api/projmap/summary', { ws, summary: sum }); S.maps.set(ws, r); }
  } catch { /* tenta de novo na próxima abertura */ }
}
async function showMap(conv) {
  const box = h('pre.map-text', null, 'Carregando...');
  const sum = h('div.map-sum');
  const fill = (m) => { box.textContent = m?.text || L('Sem mapa.'); sum.textContent = m?.summary || L('Sem resumo ainda.'); meta.textContent = m ? L('{0} arquivos lidos em {1} ms · {2}', m.files, m.ms, new Date(m.built).toLocaleString(LOCALE)) : ''; };
  const meta = h('small.muted');
  const m = modal({ title: L('Mapa da pasta'), wide: true, body: h('div.form', null,
    h('p.muted', { style: { margin: 0 } }, L('O que o modelo recebe sobre esta pasta no começo de cada conversa. Montado sem o modelo; o resumo é opcional.')),
    h('div.field', null, h('label', null, L('Resumo')), sum), h('div.field', null, h('label', null, L('Estrutura')), box), meta),
  foot: [
    h('button.btn', { onclick: async () => { fill(await ensureMap(conv, true)); toast(L('Mapa atualizado')); } }, ic('refresh'), L('Ler de novo')),
    h('button.btn', { onclick: async (e) => { e.currentTarget.disabled = true; sum.textContent = 'Resumindo...'; await maybeSummarizeMap(conv, true); fill(S.maps.get(wsOf(conv))); e.currentTarget.disabled = false; } }, ic('sparkles'), L('Resumir com o modelo')),
    h('button.btn.primary', { onclick: () => m.close() }, L('Fechar'))] });
  fill(await ensureMap(conv));
}
