/* llama studio - plugins no formato do Claude Code (skills, comandos /, agentes, ganchos e conectores) */
'use strict';

let PLUG = { plugins: [], markets: [], commands: [], agents: [], events: {} };

const PLUG_SUGGEST = [
  ['anthropics/claude-plugins-official', L('Oficial da Anthropic (centenas de plugins)')],
  ['anthropics/claude-code', L('Exemplos do Claude Code')],
];

async function loadPlugins() {
  try { plugSet(await api('/api/plugins')); } catch { /* sem plugins */ }
  return PLUG;
}
function plugSet(r) { if (r?.plugins) { PLUG = r; drawPluginsPage(); drawAddonsPage(); } }
function plugHas(ev) { return !!PLUG.events?.[ev]; }
function plugAsync() { return Object.values(PLUG.events || {}).some((e) => e.async); }

/** Agentes dos plugins ligados viram personalidades (só leitura). */
function plugPersonas() {
  return (PLUG.agents || []).map((a) => ({ id: a.id, name: a.name, color: '#64748b', prompt: a.prompt || '', description: a.description, plugin: a.plugin, readonly: true }));
}
function allPersonas() { return [...S.personas, ...plugPersonas()]; }

/** Roda os ganchos de um evento (só vai ao servidor se algum plugin ligado tiver gancho nele). */
async function plugHook(event, conv, extra = {}) {
  if (!plugHas(event)) return null;
  try {
    const r = await api('/api/plugins/hook', { event, session: conv?.id || '', ws: conv ? wsOf(conv) : '', plan: !!conv?.plan, ...extra });
    for (const m of r.messages || []) toast(m);
    if (r.errors?.length) console.warn('[plugins]', event, r.errors);
    return r;
  } catch (e) { console.warn('[plugins]', event, e); return null; }
}

/** A conversa no formato que os ganchos leem (transcript_path). */
function plugTranscript(conv) {
  return conv.messages
    .filter((m) => (m.role === 'user' && !m.hidden) || m.role === 'assistant')
    .slice(-200)
    .map((m) => ({
      role: m.role,
      content: String(m.role === 'user' ? userContent(m) : splitThink(m.content || '').text).slice(0, 20000),
      tool_calls: (m.tool_calls || []).map((t) => ({ id: t.id, name: t.function?.name, input: parseArgs(t.function?.arguments) || {} })),
    }));
}

/** Notas de ganchos assíncronos que terminaram enquanto o agente seguia. */
async function plugPending(conv) {
  if (!plugAsync()) return [];
  try { return (await api('/api/plugins/pending?session=' + encodeURIComponent(conv.id))).notes || []; } catch { return []; }
}

/** Itens de comando de plugin no menu "/". */
function plugCommandItems(f) {
  return (PLUG.commands || [])
    .filter((c) => !f || promptSlug(c.name).includes(f))
    .map((c) => ({ kind: 'prompt', id: c.name, name: c.name, desc: c.description || '', prompt: { plugin: c } }));
}

/** Comando de barra de um plugin: pede os argumentos, o servidor monta o texto (com os trechos !`cmd`). */
async function usePluginCommand(c) {
  let args = '';
  if (c.args) {
    args = await promptBox('/' + c.name, c.hint || L('Argumentos'), '', L('Usar'));
    if (args === null) return;
  }
  let text;
  try { text = (await api('/api/plugins/command', { id: c.id, args, ws: wsOf(cur()), session: cur()?.id || '' })).text; }
  catch (e) { toast(e.message, 'err'); return; }
  if (!editor().textContent.trim()) setEditorText(text);
  else { focusEditor(true); document.execCommand('insertText', false, text); }
  updateSendBtn();
}

/* ============================================================ página */

/** O que o plugin executa no computador: mostrado antes de ligar. */
function plugRuns(p) {
  const rows = [];
  for (const k of p.hooks || []) rows.push([k.event + (k.matcher ? ` (${k.matcher})` : ''), k.type === 'command' ? k.command : `${k.type}: ${k.command}`]);
  for (const m of p.mcp || []) if (m.command) rows.push([L('Conector {0}', m.name), [m.command, ...(m.args || [])].join(' ')]);
  if (p.bin) rows.push(['bin/', L('Programas da pasta bin/ entram no PATH dos comandos')]);
  return rows;
}

async function plugTrust(p) {
  return new Promise((resolve) => {
    let done = false;
    const m = modal({
      title: L('Ligar {0}?', p.name), wide: true,
      body: h('div', null,
        h('p', null, L('Este plugin executa comandos no seu computador (ganchos, conectores ou programas). Ligue só se confiar na origem: {0}.', p.market === 'local' ? L('instalado direto') : p.market)),
        h('div.plug-runs', null, plugRuns(p).map(([label, code]) => h('div.plug-run', null, h('b', null, label), h('code', null, code))))),
      foot: [h('button.btn', { onclick: () => m.close() }, L('Deixar desligado')), h('button.btn.primary', { onclick: () => { done = true; m.close(); resolve(true); } }, L('Ligar'))],
      onClose: () => { if (!done) resolve(false); },
    });
  });
}

async function plugEnable(p, on) {
  if (on && (p.hooks?.length || p.mcp?.some((m) => m.command) || p.bin) && !(await plugTrust(p))) { renderPluginsPage(); return; }
  try { plugSet(await api('/api/plugins/enable', { id: p.id, on })); toast(on ? L('{0} ligado', p.name) : L('{0} desligado', p.name)); }
  catch (e) { toast(e.message, 'err'); }
  plugAfter();
}

/** Depois de mudar plugins: skills, conectores e a página. */
function plugAfter() {
  loadSkills(); loadMcp(); renderPluginsPage(false);
}

async function plugAfterInstall(r) {
  plugSet(r);
  const res = r.result || {};
  if (res.market) toast(L('Loja {0} adicionada ({1} plugins)', res.market, res.plugins));
  const id = res.installed?.id || res.id;
  const p = PLUG.plugins.find((x) => x.id === id);
  if (p) {
    toast(L('{0} instalado', p.name));
    if ((res.installed || res).needsTrust) await plugEnable(p, true);
  }
  plugAfter();
  if (res.market) plugCatalog(res.market);
}

async function plugAdd(src) {
  src = (src || '').trim();
  if (!src) return;
  const t = toastWait(L('Baixando {0}...', src));
  try { await plugAfterInstall(await api('/api/plugins/add', { source: src })); }
  catch (e) { toast(e.message, 'err'); }
  finally { t(); }
}

/** Aviso que fica na tela enquanto algo demora (devolve a função que fecha). */
function toastWait(msg) {
  return window.StudioChat.showToast($('#toasts'), { message: msg, pending: true, icon: svg('refresh') });
}

async function plugCatalog(name) {
  let data;
  try { data = await api('/api/plugins/catalog?market=' + encodeURIComponent(name)); } catch (e) { toast(e.message, 'err'); return; }
  const q = h('input.input', { placeholder: L('Procurar plugin') });
  const list = h('div.plug-cat');
  const draw = () => {
    list.innerHTML = '';
    const f = q.value.trim().toLowerCase();
    const items = data.plugins.filter((p) => !f || (p.name + ' ' + (p.description || '') + ' ' + (p.category || '') + ' ' + (p.keywords || []).join(' ')).toLowerCase().includes(f));
    if (!items.length) list.append(h('div.muted', null, L('Nada encontrado.')));
    for (const p of items.slice(0, 200)) {
      const btn = h('button.btn.sm' + (p.installed ? '' : '.primary'), {
        onclick: async () => {
          btn.disabled = true; btn.textContent = L('Instalando...');
          try { const r = await api('/api/plugins/install', { market: name, name: p.name }); p.installed = true; await plugAfterInstall(r); }
          catch (e) { toast(e.message, 'err'); }
          draw();
        },
      }, p.installed ? L('Reinstalar') : L('Instalar'));
      list.append(h('div.plug-item', null,
        h('div.plug-item-main', null,
          h('div', null, h('b', null, p.name), p.version ? h('span.muted.small', null, ' ' + p.version) : null, p.category ? h('span.tag', null, p.category) : null, p.installed ? h('span.tag.ok', null, L('instalado')) : null),
          p.description ? h('div.small.muted', null, p.description) : null),
        btn));
    }
    if (items.length > 200) list.append(h('div.muted.small', null, L('Mostrando 200 de {0}. Refine a busca.', items.length)));
  };
  q.addEventListener('input', draw);
  draw();
  const m = modal({ title: L('Loja {0}', name), wide: true, body: h('div.form', null, q, list), foot: [h('button.btn', { onclick: () => m.close() }, L('Fechar'))] });
}

let pluginsPage;

const pluginAction = (id, label, icon, run) => ({ id, label, icon: svg(icon), run });

function pluginRow(plugin) {
  const chips = [
    [plugin.skills, L('skill'), L('skills')], [plugin.commands, L('comando'), L('comandos')],
    [plugin.agents, L('agente'), L('agentes')], [plugin.hooks, L('gancho'), L('ganchos')],
    [plugin.mcp, L('conector'), L('conectores')],
  ].filter(([items]) => items?.length).map(([items, one, many]) => items.length + ' ' + (items.length === 1 ? one : many));
  if (plugin.bin) chips.push('bin/');
  const details = [
    [L('Comandos: '), plugin.commands?.map((command) => '/' + command)],
    [L('Skills: '), plugin.skills], [L('Agentes (em Personalidades): '), plugin.agents],
  ].filter(([, items]) => items?.length).map(([label, items]) => ({ label, text: items.join(', ') }));
  const actions = [
    plugin.homepage && pluginAction('homepage', L('Página do plugin'), 'external', () => window.open(plugin.homepage, '_blank', 'noopener')),
    pluginAction('update', L('Atualizar'), 'refresh', () => updatePlugin(plugin)),
    pluginAction('remove', L('Remover'), 'trash', () => removePlugin(plugin)),
  ].filter(Boolean);
  return { ...plugin, chips, details, actions, runs: plugRuns(plugin), error: plugin.errors?.join('\n'), toggle: (on) => plugEnable(plugin, on) };
}

async function updatePlugin(plugin) {
  const done = toastWait(L('Atualizando {0}...', plugin.name));
  try {
    plugSet(await api('/api/plugins/update', { id: plugin.id }));
    toast(L('{0} atualizado', plugin.name));
    plugAfter();
  } catch (error) { toast(error.message, 'err'); }
  finally { done(); }
}

async function removePlugin(plugin) {
  if (!(await confirmBox(L('Remover o plugin "{0}"? A pasta e os dados dele serão apagados.', plugin.name), L('Remover'), true))) return;
  try {
    plugSet(await api('/api/plugins/uninstall', { id: plugin.id }));
    toast(L('Plugin removido'));
    plugAfter();
  } catch (error) { toast(error.message, 'err'); }
}

async function removePluginMarket(market) {
  if (!(await confirmBox(L('Remover a loja "{0}"? Os plugins instalados dela continuam.', market.name), L('Remover'), true))) return;
  try { plugSet(await api('/api/plugins/market/remove', { name: market.name })); }
  catch (error) { toast(error.message, 'err'); }
}

function drawPluginsPage() {
  if (!pluginsPage) return;
  pluginsPage.plugins = PLUG.plugins.map(pluginRow);
  pluginsPage.markets = (PLUG.markets || []).map((market) => ({ ...market, actions: [
    pluginAction('update', L('Atualizar a lista'), 'refresh', () => plugAdd(market.source)),
    pluginAction('remove', L('Remover loja'), 'trash', () => removePluginMarket(market)),
  ] }));
  pluginsPage.suggestions = PLUG_SUGGEST.filter(([source]) => !pluginsPage.markets.some((market) => market.source === source))
    .map(([source, title]) => ({ source, title }));
}

async function renderPluginsPage(reload = true) {
  const host = $('#plugins-page');
  if (!host) return;
  pluginsPage ||= window.StudioChat.mountPluginsPage(host, {
    labels: {
      title: L('Plugins'), lead: L('Pacotes no formato do Claude Code: trazem skills, comandos /, agentes, ganchos e conectores de uma vez.'),
      source: L('owner/repo, URL git, URL de um marketplace.json ou pasta'), add: L('Adicionar'), suggestions: L('Sugestões:'),
      installed: L('Instalados'), noPlugins: L('Nenhum plugin ainda. Adicione uma loja (como a oficial da Anthropic) e escolha os plugins, ou instale um direto pelo repositório.'),
      store: L('Loja'), on: L('Ligado'), off: L('Desligado'), details: L('Detalhes'), toggle: (name) => L('Ligar ou desligar {0}', name),
      stores: L('Lojas'), noStores: L('Nenhuma loja. Uma loja é um repositório com .claude-plugin/marketplace.json.'), catalog: L('Ver plugins'),
      compatibility: L('Compatível com o formato de plugins do Claude Code: skills/, commands/, agents/, hooks/hooks.json, .mcp.json e bin/. Ganchos rodam no bash (Git Bash no Windows) com CLAUDE_PLUGIN_ROOT, CLAUDE_PLUGIN_DATA e CLAUDE_PROJECT_DIR. Ganchos do tipo prompt/agent e servidores LSP ainda não são suportados.'),
    },
    icons: { add: svg('plus'), plugin: svg('puzzle'), store: svg('box'), chevron: svg('chev') },
    actions: { add: plugAdd, catalog: plugCatalog },
  });
  drawPluginsPage();
  if (reload) await loadPlugins();
}

let addonsPage;

function drawAddonsPage() {
  if (!addonsPage) return;
  const open = (view, label) => ({ label, run: () => setView(view) });
  const tile = (key, icon, title, description, action, extra) => ({
    key, icon: svg(icon in ICONS ? icon : 'puzzle'), title, description, action, ...extra,
  });
  const connectors = (S.mcp || []).map((server) => {
    const status = statusInfo(server.status);
    return tile('mcp-' + server.name, server.config?.url ? 'globe' : 'plug', server.name,
      server.status === 'connected' ? L('{0} ferramentas', (server.tools || []).length) : status.label,
      open('mcp', L('Configurar')), {
        badge: server.status === 'connected' ? L('ligado') : server.status === 'disabled' ? L('desligado') : status.label,
        badgeClass: server.status === 'connected' ? 'ok' : server.status === 'error' ? 'err' : '',
        off: server.status === 'disabled',
      });
  });
  const presets = PRESETS.map((preset) => {
    const installed = S.mcp.some(({ name }) => name === preset.name || name.startsWith(preset.name + '-'));
    return tile('preset-' + preset.name, preset.icon, preset.title, preset.desc,
      installed ? null : { label: L('Instalar'), run: () => usePreset(preset) });
  });
  addonsPage.sections = [
    { id: 'mcp', title: L('Conectores'), description: L('Dão ferramentas novas ao modelo: navegador, GitHub, banco de dados, Notion…'),
      items: [...connectors, ...presets], action: { label: L('Adicionar outro'), run: () => editServer(null, {}) } },
    { id: 'skills', title: L('Habilidades'), description: L('Instruções prontas que o modelo segue quando o assunto aparece (SKILL.md).'),
      items: S.skills.map((skill) => tile('skill-' + skill.id, 'sparkles', skill.name || skill.id, skill.description, open('skills', L('Ver')))),
      empty: L('Nenhuma habilidade ainda.'), action: open('skills', L('Criar ou importar')) },
    { id: 'plugins', title: L('Plugins do Claude Code'), description: L('Pacotes com habilidades, comandos /, agentes e conectores.'),
      items: PLUG.plugins.map((plugin) => tile('plugin-' + plugin.id, 'puzzle', plugin.name, plugin.description, open('plugins', L('Configurar')), {
        badge: plugin.enabled ? L('ligado') : L('desligado'), badgeClass: plugin.enabled ? 'ok' : '', off: !plugin.enabled,
      })),
      empty: L('Nenhum plugin ainda. Adicione a loja oficial em Gerenciar.'), action: open('plugins', L('Adicionar loja')) },
  ];
}

async function renderAddonsPage() {
  const host = $('#view-addons .page');
  if (!host) return;
  addonsPage ||= window.StudioChat.mountAddonsPage(host, {
    labels: {
      title: L('Plugins'), lead: L('O que o studio sabe usar além do modelo. Instale com um toque; o resto se ajusta em Gerenciar.'),
      manage: L('Gerenciar'), installed: L('Instalado'),
      tabs: [['all', L('Tudo')], ['mcp', L('Conectores')], ['skills', L('Habilidades')], ['plugins', L('Plugins do Claude Code')]],
    },
    icons: { settings: svg('gear'), add: svg('plus'), check: svg('check') },
    manage: () => setView('mcp'),
  });
  drawAddonsPage();
  await loadPlugins();
}
