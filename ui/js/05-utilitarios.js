/* llama studio - página Utilitários (programas, compartilhar, calendário, arrumar pastas) */
'use strict';

/* ============================================================ utilitários (uv, rg, fd, rtk...) */
const BIN_ICONS = { rtk: 'archive', ripgrep: 'search', fd: 'file', uv: 'terminal', bun: 'braces', ponytail: 'sparkles', caveman: 'zap' };
// pacotes de instruções: nível das regras no prompt de sistema (o primeiro é desligado)
const PACK_LEVELS = {
  ponytail: [['off', L('Desligado'), L('Instalado, mas fora do prompt.')], ['lite', L('Leve'), L('Faz o que foi pedido e só cita, numa linha, a opção mais simples.')], ['full', L('Completo'), L('A menor mudança completa, com verificação quando a lógica pede e o que ficou de fora no fim. Padrão.')], ['ultra', L('Ultra'), L('Também questiona o pedido e contesta o que não for necessário antes de construir.')]],
  caveman: [['off', L('Desligado'), L('Instalado, mas fora do prompt.')], ['on', L('Normal'), L('Resposta primeiro, sem cerimônia nem resumo no fim; frases curtas e completas. Padrão.')], ['ultra', L('Ultra'), L('Fragmentos, uma palavra quando basta, cada fato uma vez. Economiza mais, lê-se pior.')]],
};
const PACK_DEFAULT = { ponytail: 'full', caveman: 'on' };
/** Níveis escolhidos ({ponytail: 'full', caveman: 'on'}); lê o formato antigo (settings.ponytail). */
function packLevels() {
  const p = { ...(S.settings.packs || {}) };
  if (!p.ponytail && S.settings.ponytail) p.ponytail = S.settings.ponytail;
  return p;
}
function setPackLevel(id, v) { S.settings.packs = { ...packLevels(), [id]: v }; delete S.settings.ponytail; store.set('settings', S.settings); }
S.bins = null; S.binsBusy = new Set();

function fmtBytes(n) { return n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }

async function loadBins(latest = false, manual = false) {
  try { S.bins = { items: [], ...await api('/api/bins' + (latest ? '?latest=1' : '')) }; } catch (e) { if (manual) toast(e.message, 'err'); return; }
  if (S.view === 'tools') drawBins();
  if (manual) {
    const errs = S.bins.items.filter((b) => b.latestError);
    const ups = S.bins.items.filter((b) => b.update);
    toast(errs.length && errs.length === S.bins.items.length ? errs[0].latestError : ups.length ? L('{0} com versão nova', ups.length) : L('Tudo em dia'), errs.length && errs.length === S.bins.items.length ? 'err' : undefined);
  }
}

let utilitiesPage;
let folderRules = [];

function drawUtilityOptions() {
  const setPreference = (key, enabled) => { S.settings[key] = enabled; store.set('settings', S.settings); };
  const setServer = async (key, enabled) => {
    try { await api('/api/config', { [key]: enabled }); S.info[key] = enabled; }
    catch (error) { toast(error.message, 'err'); }
  };
  const option = (id, title, description, current, save, icon) => ({
    id, title, description, checked: current[id] !== false, icon,
    async set(value) { await save(id, value); drawUtilityOptions(); },
  });
  utilitiesPage.options = [
    { id: 'ctx-opts', title: L('Economia de contexto'), items: [
      option('compactOutput', L('Enxugar saídas de ferramentas'), L('Antes de ir para o modelo, tira cores e barras de progresso, junta linhas repetidas e, se passar de ~12 mil caracteres, mantém começo e fim. A saída inteira fica salva para o modelo consultar se precisar.'), S.info, setServer),
      option('confirmPlan', L('Aprovar o plano antes de executar'), L('Quando o modelo monta uma lista de tarefas nova, ele espera você clicar em Continuar (ou Ajustar) antes de começar.'), S.settings, setPreference),
      option('kvSave', L('Guardar o cache de cada conversa'), L('Ao trocar de conversa, o que o llama-server já processou da anterior vai para o disco e volta quando ela for retomada, em vez de reprocessar o histórico inteiro. Usa alguns GB em disco (guarda as 6 mais recentes).'), S.settings, setPreference),
      option('useRtk', L('Passar comandos pelo RTK'), L('Quando o RTK está instalado, git, cargo, pytest, docker, gh e outros rodam por ele, que devolve só o essencial (falhas, arquivos alterados).'), S.info, setServer),
      option('lazyLoad', L('Carregar ferramentas e habilidades sob demanda'), L('Em vez de mandar o esquema de todas as ferramentas dos conectores e o texto inteiro das habilidades em todo pedido, manda só um catálogo com nome e uma linha. O modelo carrega o que for usar. Reduz muito o contexto fixo.'), S.settings, setPreference),
    ] },
    { id: 'apps-opts', title: L('Apps opcionais'), items: [
      option('videos', L('Vídeos (Remotion)'), L('Põe "Vídeos" na barra lateral: projetos do Remotion em que o modelo escreve o vídeo em React, com prévia ao vivo e render para MP4. Precisa do Node.js e do Git. O Remotion é grátis para pessoas e empresas pequenas; empresas maiores precisam de licença (remotion.dev/license).'),
        { videos: videosOn() }, (_, enabled) => setVideosOn(enabled), svg('film')),
    ] },
  ];
}

function renderToolsPage() {
  const host = $('#utilities-page');
  if (!host) return;
  utilitiesPage ||= window.StudioChat.mountUtilitiesPage(host, {
    labels: {
      title: L('Utilitários'), lead: L('Programas de linha de comando que o studio baixa e mantém na pasta dele. Entram no PATH dos comandos do modelo e dos conectores, sem mexer no sistema.'),
      check: L('Procurar versões novas'), programsTitle: L('Programas'), rulesTitle: L('Arrumar pastas'),
      rulesLead: L('Regras que movem arquivos para subpastas (por tipo, nome, data). Rodam sem o modelo, com prévia e desfazer; as automáticas olham a pasta a cada 5 minutos.'),
      programs: { loading: L('Carregando...'), savesContext: L('economiza contexto'), notInstalled: L('não instalado'),
        level: L('Nível no prompt'), directory: L('Pasta: ') },
      rules: { empty: L('Nenhuma regra ainda. Ex.: "prints da pasta Imagens vão para Capturas/ano/mês".'),
        preview: L('Prévia'), edit: L('Editar'), delete: L('Apagar'), create: L('Nova regra'), recent: L('Últimas execuções'), undo: L('Desfazer') },
    },
    icons: { refresh: svg('refresh'), folder: svg('folder'), edit: svg('edit'), remove: svg('trash'), add: svg('plus') },
    actions: { check: () => loadBins(true, true), createRule: () => editFolderRule(null) },
  });
  drawUtilityOptions();
  drawBins();
  drawArr();
  loadBins(false).then(() => { if (!S.bins?.items.some((item) => 'latest' in item)) loadBins(true); });
}

/* ------------------------------------------------------------ compartilhar configurações */
// Um arquivo .studio.json com as partes escolhidas. O que fica no navegador (configurações,
// personalidades, projetos, etiquetas) sai daqui; habilidades, conectores (sem segredos),
// assinaturas, regras de pastas e perfis de modelo saem do servidor.
const SHARE_FORMAT = 'llama-studio/compartilhar';
async function exportDialog() {
  let models = [];
  try { models = (await api('/api/models')).models || []; } catch { /* sem modelos */ }
  let sigs = []; let rules = [];
  try { sigs = (await api('/api/sig', {})).sigs || []; rules = (await api('/api/arrumar', {})).rules || []; } catch { /* vazio */ }
  const secretsN = S.mcp.length;
  const parts = [
    ['settings', L('Configurações'), L('Prompt de sistema, ferramentas, aprovação, auditor, recursos automáticos, aparência.'), 1],
    ['personas', L('Personalidades'), L('{0} personalidade(s).', S.personas.length), S.personas.length],
    ['projects', L('Projetos'), L('{0} projeto(s), com instruções e regras aprendidas. A pasta vai como referência.', S.projects.length), S.projects.length],
    ['tags', L('Etiquetas'), L('{0} etiqueta(s) de cor (sem as conversas).', S.tags.length), S.tags.length],
    ['skills', L('Habilidades'), L('{0} habilidade(s), com os arquivos de cada uma.', S.skills.length), S.skills.length],
    ['mcp', L('Conectores'), L('{0} conector(es). Tokens, chaves e senhas são retirados.', secretsN), secretsN],
    ['models', L('Perfis de modelo'), L('{0} perfil(is): contexto e argumentos. O arquivo do modelo não vai.', models.length), models.length],
    ['signatures', L('Assinaturas de funções'), L('{0} assinatura(s).', sigs.length), sigs.length],
    ['arrumar', L('Regras de pastas'), L('{0} regra(s). Entram desligadas em quem importa.', rules.length), rules.length],
  ];
  const checks = {};
  const skillChecks = {};
  const name = h('input.input', { value: 'Meu Llama Studio', placeholder: L('Nome do pacote') });
  const desc = h('textarea.textarea', { rows: 2, placeholder: L('Para que serve (opcional). Ex.: setup de engenharia reversa com x64dbg') });
  const list = h('div.share-parts', null, parts.map(([id, label, d, n]) => {
    const c = h('input', { type: 'checkbox', checked: n > 0 && id !== 'arrumar', disabled: n === 0 });
    checks[id] = c;
    const row = h('label.share-part' + (n ? '' : '.off'), null, c, h('span', null, h('b', null, label), h('small', null, d)));
    if (id !== 'skills' || !S.skills.length) return row;
    const sub = h('div.share-sub', null, S.skills.map((sk) => { const x = h('input', { type: 'checkbox', checked: true }); skillChecks[sk.id] = x; return h('label', null, x, sk.name); }));
    c.addEventListener('change', () => { sub.hidden = !c.checked; });
    return h('div', null, row, sub);
  }));
  const m = modal({ title: L('Exportar configurações'), wide: true, body: h('div.form', null,
    h('div.field', null, h('label', null, L('Nome')), name), h('div.field', null, h('label', null, L('Descrição')), desc),
    h('div.field', null, h('label', null, L('O que vai no pacote')), list)),
  foot: [h('button.btn', { onclick: () => m.close() }, L('Cancelar')), h('button.btn.primary', { onclick: async (e) => {
    const sel = Object.keys(checks).filter((k) => checks[k].checked);
    if (!sel.length) { toast(L('Escolha ao menos uma parte.')); return; }
    e.currentTarget.disabled = true;
    try {
      const pkg = { format: SHARE_FORMAT, version: 1, app: S.info.version, name: name.value.trim() || L('Llama Studio'), description: desc.value.trim(), at: new Date().toISOString(), parts: sel };
      if (sel.includes('settings')) { const { ...st } = S.settings; pkg.settings = st; }
      if (sel.includes('personas')) pkg.personas = S.personas;
      if (sel.includes('projects')) pkg.projects = S.projects.map((p) => ({ ...p }));
      if (sel.includes('tags')) pkg.tags = S.tags;
      const srv = sel.filter((x) => ['skills', 'mcp', 'models', 'signatures', 'arrumar'].includes(x));
      if (srv.length) Object.assign(pkg, await api('/api/share/collect', { parts: srv, skills: Object.keys(skillChecks).filter((k) => skillChecks[k].checked) }));
      const r = await api('/api/share/save', { name: pkg.name, data: pkg });
      m.close();
      const secrets = pkg.mcp?.secrets?.length || 0;
      modal({ title: L('Pacote exportado'), body: h('div.form', null,
        h('p', { style: { margin: 0 } }, L('Salvo em '), h('code', null, r.path)),
        secrets ? h('p.muted', { style: { margin: 0 } }, L('{0} segredo(s) dos conectores foram retirados. Quem importar vai preencher os dele.', secrets)) : null,
        pkg.notes?.length ? h('p.muted', { style: { margin: 0 } }, pkg.notes.join(' ')) : null,
        h('p.muted', { style: { margin: 0 } }, L('Para importar: Configurações → Compartilhar → Importar, ou arraste o arquivo para a janela.'))),
      foot: [h('button.btn', { onclick: () => api('/api/reveal', { path: r.path }).catch(() => {}) }, ic('folderOpen'), L('Mostrar na pasta'))] });
    } catch (err) { toast(L('Não consegui exportar: ') + err.message, 'err'); e.currentTarget.disabled = false; }
  } }, L('Exportar'))] });
}
async function importDialog(path) {
  if (!path) path = await pickPath({ title: L('Escolha o pacote (.studio.json)'), mode: 'file', start: S.info.home ? S.info.home.replace(/[\\/]+$/, '') + (S.info.home.includes('\\') ? '\\Downloads' : '/Downloads') : '' });
  if (!path) return;
  let pkg;
  try { pkg = await api('/api/share/read', { path }); } catch (e) { toast(e.message, 'err'); return; }
  const count = { settings: 1, personas: pkg.personas?.length, projects: pkg.projects?.length, tags: pkg.tags?.length, skills: pkg.skills?.length, mcp: Object.keys(pkg.mcp?.servers || {}).length, models: pkg.models?.length, signatures: pkg.signatures?.length, arrumar: pkg.arrumar?.length };
  const label = { settings: L('Configurações'), personas: L('Personalidades'), projects: L('Projetos'), tags: L('Etiquetas'), skills: L('Habilidades'), mcp: L('Conectores'), models: L('Perfis de modelo'), signatures: L('Assinaturas'), arrumar: L('Regras de pastas') };
  const exists = {
    personas: (x) => S.personas.some((p) => p.id === x.id || p.name === x.name),
    projects: (x) => S.projects.some((p) => p.id === x.id || p.name === x.name),
    skills: (x) => S.skills.some((s) => s.id === x.id || s.name === x.name),
    mcp: (n) => S.mcp.some((s) => s.name === n),
  };
  const conflicts = [
    ...(pkg.personas || []).filter(exists.personas).map((x) => x.name),
    ...(pkg.projects || []).filter(exists.projects).map((x) => x.name),
    ...(pkg.skills || []).filter(exists.skills).map((x) => x.name),
    ...Object.keys(pkg.mcp?.servers || {}).filter(exists.mcp),
  ];
  const checks = {};
  const list = h('div.share-parts', null, (pkg.parts || []).filter((p) => count[p]).map((p) => {
    const c = h('input', { type: 'checkbox', checked: p !== 'settings' });
    checks[p] = c;
    const extra = p === 'settings' ? L('Substitui as suas configurações gerais (as conversas não mudam).')
      : p === 'mcp' ? L('{0} conector(es): {1}', count[p], Object.keys(pkg.mcp.servers).join(', '))
      : p === 'skills' ? pkg.skills.map((x) => x.name).join(', ')
      : p === 'models' ? L('O arquivo do modelo precisa já estar no seu PC (o studio procura pelo nome).')
      : p === 'arrumar' ? L('Entram desligadas; confira as pastas antes de ligar.')
      : p === 'projects' ? L('Projetos com pasta que não existe aqui ficam sem pasta até você escolher.') : L('{0} item(ns)', count[p]);
    return h('label.share-part', null, c, h('span', null, h('b', null, `${label[p]}${p === 'settings' ? '' : ` (${count[p]})`}`), h('small', null, extra)));
  }));
  const secrets = (pkg.mcp?.secrets || []);
  const secretInputs = {};
  const secBox = secrets.length ? h('div.field', null, h('label', null, L('Segredos dos conectores')),
    h('small', null, L('O pacote não traz tokens nem chaves. Preencha os seus; o que ficar em branco deixa o conector desligado até você completar.')),
    h('div.share-secrets', null, secrets.map((x) => {
      const key = `${x.server}:${x.where}:${x.key}`;
      const inp = h('input.input.mono', { type: 'password', placeholder: x.key.replace(/^\d+:/, ''), autocomplete: 'off' });
      secretInputs[key] = inp;
      return h('label', null, h('span', null, h('b', null, x.server), ` · ${x.where === 'headers' ? L('cabeçalho') : x.where === 'env' ? L('variável') : x.where === 'args' ? L('argumento') : L('endereço')} ${x.key.replace(/^\d+:/, '')}`), inp);
    }))) : null;
  const pol = h('select.select', null, h('option', { value: 'keep' }, L('Manter o que eu já tenho com o mesmo nome')), h('option', { value: 'replace' }, L('Substituir pelo do pacote')));
  const m = modal({ title: L('Importar "{0}"', pkg.name), wide: true, body: h('div.form', null,
    h('p.muted', { style: { margin: 0 } }, [pkg.description, L('Exportado do Llama Studio {0} em {1}.', pkg.app || '?', new Date(pkg.at).toLocaleString(LOCALE))].filter(Boolean).join(' · ')),
    h('div.field', null, h('label', null, L('O que importar')), list),
    conflicts.length ? h('div.field', null, h('label', null, L('Já existe aqui: {0}{1}', conflicts.slice(0, 6).join(', '), conflicts.length > 6 ? '...' : '')), pol) : null,
    secBox),
  foot: [h('button.btn', { onclick: () => m.close() }, L('Cancelar')), h('button.btn.primary', { onclick: async (e) => {
    const sel = Object.keys(checks).filter((k) => checks[k].checked);
    if (!sel.length) { toast(L('Escolha ao menos uma parte.')); return; }
    e.currentTarget.disabled = true;
    const overwrite = pol.value === 'replace';
    const done = [];
    const merge = (cur, items, same) => {
      let n = 0;
      for (const it of items || []) {
        const i = cur.findIndex((x) => same(x, it));
        if (i < 0) { cur.push({ ...it }); n++; } else if (overwrite) { cur[i] = { ...cur[i], ...it, id: cur[i].id }; n++; }
      }
      return n;
    };
    try {
      if (sel.includes('settings')) { const keepTheme = S.settings.theme; S.settings = { ...S.settings, ...pkg.settings, tools: { ...S.settings.tools, ...(pkg.settings.tools || {}) }, theme: keepTheme }; store.set('settings', S.settings); done.push(L('configurações')); }
      if (sel.includes('personas')) { done.push(L('{0} personalidade(s)', merge(S.personas, pkg.personas, (a, b) => a.id === b.id || a.name === b.name))); savePersonas(); }
      if (sel.includes('tags')) { done.push(L('{0} etiqueta(s)', merge(S.tags, pkg.tags, (a, b) => a.name === b.name))); saveTags(); }
      if (sel.includes('projects')) {
        const n = merge(S.projects, pkg.projects, (a, b) => a.id === b.id || a.name === b.name);
        saveProjects(); done.push(L('{0} projeto(s)', n));
      }
      const srv = sel.filter((x) => ['skills', 'mcp', 'models', 'signatures', 'arrumar'].includes(x));
      let r = {};
      if (srv.length) {
        const vals = {}; for (const [k, inp] of Object.entries(secretInputs)) if (inp.value.trim()) vals[k] = inp.value.trim();
        r = await api('/api/share/apply', { data: pkg, parts: srv, overwrite, secrets: vals });
        if (r.skills) done.push(L('{0} habilidade(s)', r.skills.added));
        if (r.mcp) done.push(L('{0} conector(es)', r.mcp.added));
        if (r.models) done.push(L('{0} perfil(is) de modelo', r.models.added));
        if (r.signatures) done.push(L('{0} assinatura(s)', r.signatures.added));
        if (r.arrumar) done.push(L('{0} regra(s) de pastas', r.arrumar.added));
      }
      m.close();
      await Promise.all([loadSkills(), loadMcp(), loadModels()].map((p) => p.catch?.(() => {})));
      applyTheme(); renderConvList(); updatePickers(); if (S.view === 'settings') renderSettings();
      const warn = [
        r.mcp?.pending?.length ? L('Conectores esperando o segredo (desligados): {0}.', r.mcp.pending.join(', ')) : '',
        r.models?.missing?.length ? L('Modelos que não estão no seu PC: {0}. Baixe pelo Hugging Face e importe de novo.', r.models.missing.join(', ')) : '',
        ...(r.notes || []),
      ].filter(Boolean);
      modal({ title: L('Importado'), body: h('div.form', null, h('p', { style: { margin: 0 } }, L('Entrou: ') + (done.join(', ') || L('nada novo')) + '.'), ...warn.map((w) => h('p.muted', { style: { margin: 0 } }, w))), foot: [] });
    } catch (err) { toast(L('Não consegui importar: ') + err.message, 'err'); e.currentTarget.disabled = false; }
  } }, L('Importar'))] });
}

/* ------------------------------------------------------------ arrumar pastas */
// O motor é do servidor (sem o modelo). O modelo só ajuda a montar a regra a partir de uma frase,
// e só quando você pede (uma resposta curta em JSON).
async function drawArr() {
  if (!utilitiesPage) return;
  utilitiesPage.rules = { ...utilitiesPage.rules, loading: true };
  try {
    const status = await api('/api/arrumar', {});
    folderRules = status.rules || [];
    utilitiesPage.rules = { items: folderRules.map(folderRuleRow), runs: (status.runs || []).slice(0, 8).map(folderRunRow), loading: false, error: '' };
  } catch (error) {
    utilitiesPage.rules = { ...utilitiesPage.rules, loading: false, error: error.message };
  }
}

async function saveFolderRules(rules) {
  try { await api('/api/arrumar/rules', { rules }); await drawArr(); return true; }
  catch (error) { toast(error.message, 'err'); return false; }
}

function editFolderRule(id) {
  const copy = folderRules.map((rule) => ({ ...rule }));
  arrEdit(copy.find((rule) => rule.id === id) || null, copy, () => saveFolderRules(copy));
}

function folderRuleRow(rule) {
  const enabled = rule.enabled !== false;
  const option = (key, label, value) => ({
    key, label, value,
    toggle: () => saveFolderRules(folderRules.map((item) => item.id === rule.id ? { ...item, [key]: !value } : item)),
  });
  return {
    id: rule.id, enabled, name: rule.name || L('Regra'), from: rule.src || '?', to: rule.dest || '?',
    description: [rule.patterns || '*', rule.contains ? L('contém "{0}"', rule.contains) : '', rule.minAgeDays ? L('com mais de {0} dia(s)', rule.minAgeDays) : ''].filter(Boolean).join(' · '),
    options: [option('enabled', L('Ativa'), enabled), option('auto', L('Automática'), !!rule.auto)],
    preview: () => arrPreview(rule), edit: () => editFolderRule(rule.id),
    async remove() {
      if (await confirmBox(L('Apagar a regra "{0}"? Os arquivos já movidos ficam onde estão.', rule.name), L('Apagar'), true)) {
        await saveFolderRules(folderRules.filter((item) => item.id !== rule.id));
      }
    },
  };
}

function folderRunRow(run) {
  return {
    id: run.id,
    title: [new Date(run.at).toLocaleString(LOCALE, { dateStyle: 'short', timeStyle: 'short' }), (run.name || L('regra')) + (run.auto ? L(' (automática)') : '')].join(' · '),
    description: L('{0} arquivo(s){1}', run.moves.length, run.errors?.length ? L(', {0} erro(s)', run.errors.length) : ''),
    undo: run.moves.length ? async () => {
      try {
        const result = await api('/api/arrumar/undo', { run: run.id });
        toast(L('{0} arquivo(s) voltaram{1}', result.back, result.errors.length ? L(', {0} não', result.errors.length) : ''));
        await drawArr();
      } catch (error) { toast(error.message, 'err'); }
    } : null,
  };
}
async function arrPreview(r) {
  let p;
  try { p = await api('/api/arrumar/plan', { rule: r }); } catch (e) { toast(e.message, 'err'); return; }
  const rel = (x) => String(x).replace(r.src.replace(/[\\/]+$/, ''), '…');
  const m = modal({ title: L('Prévia: {0}', r.name), wide: true, body: h('div.form', null,
    h('p.muted', { style: { margin: 0 } }, p.count ? L('{0} arquivo(s) seriam movidos agora.', p.count) : L('Nada para mover agora.')),
    p.count ? h('div.arr-moves', null, p.moves.map(([a, b]) => h('div', null, h('span', null, basename(a)), h('span.muted', null, ' → '), h('code', null, rel(b).replace(/[\\/][^\\/]*$/, '')))), p.count > p.moves.length ? h('div.muted', null, L('... e mais {0}', p.count - p.moves.length)) : null) : null),
  foot: [h('button.btn', { onclick: () => m.close() }, L('Fechar')), p.count ? h('button.btn.primary', { onclick: async () => { const x = await api('/api/arrumar/apply', { rule: r }); m.close(); toast(L('{0} arquivo(s) movidos{1}. Dá para desfazer em Últimas execuções.', x.moves.length, x.errors.length ? L(', {0} erro(s)', x.errors.length) : '')); drawArr(); } }, L('Mover {0}', p.count)) : null] });
}
function arrEdit(r, rules, saveRules) {
  const isNew = !r; r = r || { id: uid(), enabled: true, auto: false };
  const desc = h('textarea.textarea', { rows: 2, placeholder: L('Ex.: capturas de tela da pasta Imagens vão para Capturas, separadas por ano e mês') });
  const f = {
    name: h('input.input', { value: r.name || '' }),
    src: h('input.input.mono', { value: r.src || '' }),
    patterns: h('input.input.mono', { value: r.patterns || '', placeholder: '*.png;*.jpg' }),
    contains: h('input.input', { value: r.contains || '', placeholder: 'opcional' }),
    minAgeDays: h('input.input', { value: r.minAgeDays || '', placeholder: '0', inputmode: 'numeric' }),
    dest: h('input.input.mono', { value: r.dest || '', placeholder: 'Capturas\\{ano}\\{mesnome}' }),
  };
  const auto = h('input', { type: 'checkbox', checked: !!r.auto });
  const ask = h('button.btn', { type: 'button', onclick: async () => {
    if (!desc.value.trim()) { toast(L('Descreva a regra.')); return; }
    ask.disabled = true; ask.textContent = 'Montando...';
    try {
      const out = await sideAsk(null, L('Converta o pedido do usuário numa regra para mover arquivos. Responda só JSON: {"name": "nome curto", "src": "pasta de origem (caminho absoluto do Windows)", "patterns": "curingas separados por ;", "contains": "texto no nome ou vazio", "minAgeDays": número, "dest": "destino relativo à origem ou absoluto; pode usar {ano} {mes} {mesnome} {dia} {ext}"}.'),
        L('Pasta do usuário: {0}\nPastas comuns: Downloads, Documents (Documentos), Pictures (Imagens), Desktop (Área de Trabalho), Videos, Music.\nPedido: {1}', S.info.home, desc.value.trim()), { maxTokens: 160 });
      const j = JSON.parse(out.match(/\{[\s\S]*\}/)?.[0] || '{}');
      for (const k of Object.keys(f)) if (j[k] != null && j[k] !== '') f[k].value = j[k];
    } catch (e) { toast(L('Não consegui montar: ') + e.message, 'err'); }
    ask.disabled = false; ask.textContent = L('Montar com o modelo');
  } }, L('Montar com o modelo'));
  const m = modal({ title: isNew ? L('Nova regra') : L('Editar regra'), wide: true, body: h('div.form', null,
    h('div.field', null, h('label', null, L('Descreva (opcional)')), desc, h('div', { style: { marginTop: '6px' } }, ask)),
    h('div.field', null, h('label', null, L('Nome')), f.name),
    h('div.field', null, h('label', null, L('Pasta de origem')), h('div', { style: { display: 'flex', gap: '8px' } }, f.src, h('button.btn', { type: 'button', onclick: async () => { const p = await pickPath({ title: L('Pasta de origem'), mode: 'dir', start: f.src.value || S.info.home }); if (p) f.src.value = p; } }, L('Procurar')))),
    h('div.row', null, h('div.field', null, h('label', null, L('Arquivos')), f.patterns), h('div.field', null, h('label', null, L('Nome contém')), f.contains), h('div.field', null, h('label', null, L('Idade mínima (dias)')), f.minAgeDays)),
    h('div.field', null, h('label', null, L('Destino')), f.dest, h('small', null, L('Relativo à origem ou caminho completo. {ano}, {mes}, {mesnome}, {dia} e {ext} vêm da data e do tipo do arquivo. Só a própria pasta é lida (sem subpastas).'))),
    h('label.tcard', null, h('span.tc-main', null, h('span.tc-title', null, L('Automática')), h('span.tc-desc', null, L('Roda sozinha a cada 5 minutos enquanto o studio estiver aberto.'))), h('span.switch', null, auto, h('span')))),
  foot: [h('button.btn', { onclick: () => m.close() }, L('Cancelar')), h('button.btn.primary', { onclick: async () => {
    for (const k of Object.keys(f)) r[k] = k === 'minAgeDays' ? Number(f[k].value) || 0 : f[k].value.trim();
    r.auto = auto.checked;
    if (!r.src || !r.dest) { toast(L('Preencha a origem e o destino.'), 'err'); return; }
    if (!r.name) r.name = basename(r.src) + ' → ' + r.dest;
    if (isNew) rules.push(r);
    if (await saveRules()) { m.close(); arrPreview(r); } else if (isNew) rules.pop();
  } }, L('Salvar e ver prévia'))] });
}

/* ------------------------------------------------------------ calendário de conteúdo */
// Posts guardados no servidor (mesma estrutura do caderno, chave "calendario").
// O modelo só entra quando você pede: escrever um post (na conversa dele) ou sugerir temas.
const CAL_KEY = 'calendario';
const CAL_ST = [['ideia', L('Ideia')], ['rascunho', L('Rascunho')], ['pronto', L('Pronto')], ['publicado', L('Publicado')]];
S.calMonth = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
async function calData() { return nbLoad(CAL_KEY); }
async function calSave() { await nbSave(CAL_KEY); if (S.view === 'calendar') renderCalendar(); }
let calendarPage;
let calendarLoad = 0;
async function renderCalendar() {
  const host = $('#calendar-page');
  if (!host) return;
  calendarPage ||= window.StudioChat.mountCalendarPage(host, {
    labels: {
      title: L('Calendário'), lead: L('Posts planejados por dia. Cada post pode ter a própria conversa com o modelo.'),
      previous: L('Mês anterior'), next: L('Próximo mês'), suggest: L('Sugerir temas'),
      week: [L('Dom'), L('Seg'), L('Ter'), L('Qua'), L('Qui'), L('Sex'), L('Sáb')],
      statuses: CAL_ST, hint: L('Clique num dia para criar um post.'),
    },
    icons: { suggest: svg('sparkles') },
    actions: {
      move: (direction) => {
        const month = S.calMonth;
        S.calMonth = new Date(month.getFullYear(), month.getMonth() + direction, 1);
        renderCalendar();
      },
      edit: editPost, suggest: calSuggest,
    },
  });
  const request = ++calendarLoad;
  const month = S.calMonth;
  Object.assign(calendarPage, { loading: true, error: '' });
  try {
    const nb = await calData();
    if (request !== calendarLoad) return;
    const name = month.toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' });
    const start = new Date(month.getFullYear(), month.getMonth(), 1 - month.getDay());
    const today = isoDay(new Date());
    const days = [];
    for (let i = 0; i < 42; i++) {
      const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const outside = day.getMonth() !== month.getMonth();
      if (i >= 35 && outside) break;
      const key = isoDay(day);
      days.push({ key, outside, today: key === today, number: day.getDate(),
        label: day.toLocaleDateString(LOCALE, { dateStyle: 'long' }), posts: nb.cards.filter((post) => post.date === key) });
    }
    Object.assign(calendarPage, { month: name[0].toUpperCase() + name.slice(1), days });
  } catch (error) { if (request === calendarLoad) calendarPage.error = error.message; }
  finally { if (request === calendarLoad) calendarPage.loading = false; }
}
async function editPost(p, date) {
  const nb = await calData();
  const isNew = !p; p = p || { id: nb.next++, date, status: 'ideia', at: Date.now() };
  const title = h('input.input', { value: p.title || '', placeholder: L('Tema do post') });
  const day = h('input.input', { type: 'date', value: p.date || isoDay(new Date()) });
  const st = h('select.select', null, CAL_ST.map(([v, l]) => h('option', { value: v }, l))); st.value = p.status || 'ideia';
  const cap = h('textarea.textarea', { rows: 6, value: p.caption || '', placeholder: L('Legenda') });
  const tags = h('input.input', { value: p.hashtags || '', placeholder: '#hashtags' });
  const img = h('input.input.mono', { value: p.image || '', placeholder: L('Caminho da imagem') });
  const good = h('input', { type: 'checkbox', checked: !!p.good });
  const thumb = h('div.cal-thumb');
  const showThumb = async () => { thumb.innerHTML = ''; const v = img.value.trim(); if (!v || !IMG_RE.test(v)) return; const d = await loadImg(v); if (d) thumb.append(h('img', { src: d })); };
  img.addEventListener('change', showThumb);
  const conv = p.conv && S.convs.find((c) => c.id === p.conv);
  const lastAnswer = conv && [...conv.messages].reverse().find((m) => m.role === 'assistant' && splitThink(m.content || '').text.trim());
  const collect = () => Object.assign(p, { title: title.value.trim() || L('Post'), date: day.value, status: st.value, caption: cap.value, hashtags: tags.value.trim(), image: img.value.trim(), good: good.checked, at: Date.now() });
  const persist = async () => { collect(); if (isNew && !nb.cards.includes(p)) nb.cards.push(p); await calSave(); };
  const m = modal({ title: isNew ? L('Novo post') : p.title, wide: true, body: h('div.form', null,
    h('div.row', null, h('div.field', null, h('label', null, L('Tema')), title), h('div.field', null, h('label', null, L('Dia')), day), h('div.field', null, h('label', null, L('Situação')), st)),
    h('div.field', null, h('label', null, L('Legenda')), cap, lastAnswer ? h('div', { style: { marginTop: '6px' } }, h('button.btn.sm', { type: 'button', onclick: () => { cap.value = splitThink(lastAnswer.content).text.trim(); if (st.value === 'ideia') st.value = 'rascunho'; } }, ic('download'), L('Usar a última resposta da conversa'))) : null),
    h('div.field', null, h('label', null, L('Hashtags')), tags),
    h('div.field', null, h('label', null, L('Imagem')), h('div', { style: { display: 'flex', gap: '8px' } }, img, h('button.btn', { type: 'button', onclick: async () => { const x = await pickPath({ title: L('Imagem do post'), mode: 'file', start: img.value ? img.value.replace(/[\\/][^\\/]*$/, '') : S.info.home }); if (x) { img.value = x; showThumb(); } } }, L('Procurar'))), thumb),
    h('label.tcard', null, h('span.tc-main', null, h('span.tc-title', null, L('★ Foi bem')), h('span.tc-desc', null, L('As sugestões de temas se baseiam nos posts marcados.'))), h('span.switch', null, good, h('span')))),
  foot: [
    !isNew ? h('button.btn.danger', { style: { marginRight: 'auto' }, onclick: async () => { nb.cards = nb.cards.filter((x) => x !== p); m.close(); await calSave(); } }, L('Apagar')) : null,
    h('button.btn', { onclick: async () => { await persist(); m.close(); writePost(p); } }, ic('chat'), conv ? L('Abrir a conversa') : L('Escrever com o modelo')),
    h('button.btn', { onclick: () => m.close() }, L('Cancelar')),
    h('button.btn.primary', { onclick: async () => { await persist(); m.close(); } }, L('Salvar'))] });
  showThumb();
}
async function writePost(p) {
  const old = p.conv && S.convs.find((c) => c.id === p.conv);
  if (old) { selectConv(old.id); setView('chat'); return; }
  const c = newConv(null);
  c.title = L('Post {0}: {1}', p.date.split('-').reverse().slice(0, 2).join('/'), p.title).slice(0, 60);
  p.conv = c.id; await calSave();
  setView('chat');
  const good = (await calData()).cards.filter((x) => x.good && x.caption).slice(-2);
  const text = [L('Escreva a legenda de um post de Instagram sobre: {0} (para {1}).', p.title, p.date.split('-').reverse().join('/')),
    p.caption ? L('Rascunho atual:\n{0}', p.caption) : '',
    good.length ? L('Posts que foram bem, como referência de tom:\n{0}', good.map((x) => '- ' + clipText(x.caption, 280)).join('\n')) : '',
    L('Entregue só a legenda pronta e, na última linha, até 8 hashtags.')].filter(Boolean).join('\n\n');
  const refs = p.image ? [{ name: basename(p.image), path: p.image, dir: false }] : [];
  await submit(c, { content: text, parts: [{ t: 'text', v: text }, ...refs.map((r) => ({ t: 'pill', kind: 'file', ...r }))], refs });
}
async function calSuggest() {
  const nb = await calData();
  const today = new Date(); const days = [];
  for (let i = 0; i < 21 && days.length < 7; i++) { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i); const k = isoDay(d); if (!nb.cards.some((p) => p.date === k)) days.push(k); }
  if (!days.length) { toast(L('As próximas três semanas já têm posts.')); return; }
  const recent = nb.cards.slice(-30).map((p) => `- ${p.date} ${p.good ? '★ ' : ''}${p.title}`).join('\n') || L('(nenhum ainda)');
  try {
    const out = await sideAsk(null, L('Você sugere temas de posts para o Instagram do usuário. Mantenha o assunto e o tom dos posts anteriores (os com ★ foram bem), sem repetir temas. Responda uma linha por dia, no formato AAAA-MM-DD | tema curto. Nada além disso.'),
      L('Posts anteriores:\n{0}\n\nDias sem post: {1}', recent, days.join(', ')), { maxTokens: 220, temperature: 0.7 });
    let n = 0;
    for (const line of out.split('\n')) {
      const mm = line.match(/(\d{4}-\d{2}-\d{2})\s*\|\s*(.+)/);
      if (mm && days.includes(mm[1]) && !nb.cards.some((p) => p.date === mm[1])) { nb.cards.push({ id: nb.next++, date: mm[1], title: mm[2].trim().slice(0, 120), status: 'ideia', at: Date.now(), suggested: true }); n++; }
    }
    await calSave(); toast(n ? L('{0} temas sugeridos', n) : L('O modelo não sugeriu nada utilizável.'));
  } catch (e) { toast(L('Não consegui sugerir: ') + e.message, 'err'); }
}

function drawBins() {
  if (!utilitiesPage) return;
  utilitiesPage.programs = { ready: !!S.bins, directory: S.bins?.dir, items: (S.bins?.items || []).map(binRow) };
}

function binRow(bin) {
  const version = (value) => bin.kind === 'pack' ? value : 'v' + value;
  const isStudio = bin.source === 'studio';
  const busy = S.binsBusy.has(bin.id) ? isStudio ? L('Atualizando...') : L('Baixando...') : '';
  const action = (id, label, icon, run, extra) => ({ id, label, icon: svg(icon), run, ...extra });
  const tags = [
    bin.version && { label: version(bin.version), title: bin.kind === 'pack' ? L('Commit do repositório') : '' },
    bin.source === 'system' && { label: L('do sistema'), title: L('Encontrado no PATH do Windows') },
    isStudio && { label: L('instalado'), class: 'ok' },
    bin.size && { label: fmtBytes(bin.size) },
    bin.update && { label: version(bin.latest) + L(' disponível'), class: 'new' },
  ].filter(Boolean);
  const install = () => binInstall(bin);
  const actions = isStudio ? [
    bin.update && action('update', L('Atualizar'), 'download', install, { primary: true }),
    action('reinstall', L('Reinstalar'), 'refresh', install, { iconOnly: true }),
    action('remove', L('Remover'), 'trash', () => binRemove(bin), { iconOnly: true }),
  ].filter(Boolean) : [
    action('install', bin.source === 'system' ? L('Instalar cópia') : L('Instalar') + (bin.latest && bin.kind !== 'pack' ? ' v' + bin.latest : ''),
      'download', install, { primary: !bin.source, title: bin.source === 'system' ? L('Baixa uma cópia própria do studio, que passa a ter preferência') : '' }),
  ];
  const levels = isStudio && bin.kind === 'pack' ? PACK_LEVELS[bin.id] : null;
  const value = levels ? packLevels()[bin.id] || 'off' : null;
  return {
    id: bin.id, name: bin.name, command: bin.cmd, description: bin.desc, icon: svg(BIN_ICONS[bin.id] || 'terminal'),
    installed: !!bin.source, savesContext: bin.tag === 'contexto', tags, busy, actions,
    links: [
      { url: 'https://github.com/' + bin.repo, label: L('GitHub'), title: bin.repo, icon: svg('external') },
      bin.site && { url: bin.site, label: 'site', icon: svg('globe') },
    ].filter(Boolean),
    pack: levels ? {
      levels, value, help: (levels.find(([id]) => id === value) || levels[0])[2],
      set(id) {
        setPackLevel(bin.id, id);
        drawBins();
        toast(id === 'off' ? L('{0} fora do prompt', bin.name) : L('{0} no nível {1}: vale a partir da próxima conversa',
          bin.name, levels.find(([key]) => key === id)[1]));
      },
    } : null,
  };
}

async function binInstall(b) {
  S.binsBusy.add(b.id); drawBins();
  try {
    const r = await api('/api/bins/install', { id: b.id });
    toast(L('{0} {1}instalado', b.name, r.version ? (b.kind === 'pack' ? r.version : 'v' + r.version) + ' ' : ''));
    if (b.kind === 'pack') { if (!packLevels()[b.id]) setPackLevel(b.id, PACK_DEFAULT[b.id] || 'off'); loadSkills().catch(() => {}); }
  }
  catch (e) { toast(`${b.name}: ${e.message}`, 'err'); }
  S.binsBusy.delete(b.id); await loadBins(true);
}

async function binRemove(b) {
  if (!(await confirmBox(L('Remover {0} da pasta do studio?', b.name), L('Remover'), true))) return;
  try { await api('/api/bins/remove', { id: b.id }); toast(L('{0} removido', b.name)); if (b.kind === 'pack') { const p = packLevels(); delete p[b.id]; S.settings.packs = p; delete S.settings.ponytail; store.set('settings', S.settings); loadSkills().catch(() => {}); } } catch (e) { toast(e.message, 'err'); }
  await loadBins(true);
}
