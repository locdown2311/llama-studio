/* llama studio - habilidades e conectores (MCP) */
'use strict';

/* ============================================================ skills */
async function loadSkills() {
  try { S.skills = (await api('/api/skills')).skills; } catch { S.skills = []; }
  S.sel.skills = S.sel.skills.filter((id) => S.skills.some((s) => s.id === id));
  updatePickers();
  drawSkillsPage();
  drawAddonsPage();
}

let skillsPage;
async function renderSkillsPage() {
  setupSkillsPage();
  skillsPage.loading = true;
  try { await loadSkills(); }
  finally { skillsPage.loading = false; }
}

function drawSkillsPage() {
  if (!skillsPage) return;
  skillsPage.dirs = S.info.extraSkillsDirs || [];
  skillsPage.items = S.skills.map((skill) => {
    const notes = [
      skill.triggers?.length && { id: 'triggers', title: L('Sinais que indicam a skill'), class: 'muted', icon: svg('signpost'), text: skill.triggers.join(', ') },
      skill.tools?.length && { id: 'tools', title: L('Ferramentas que a skill traz (tools.json)'), icon: svg('wrench'), text: skill.tools.map((tool) => tool.name).join(', ') },
      skill.tools_error && { id: 'error', class: 'err', icon: svg('alert'), text: skill.tools_error },
    ].filter(Boolean);
    const count = skill.files?.length || 0;
    return { ...skill, notes, active: S.sel.skills.includes(skill.id),
      files: count ? L(count === 1 ? '{0} arquivo extra' : '{0} arquivos extras', count) : L('só SKILL.md') };
  });
}
async function editSkill(id, prefill) {
  let data = { name: '', description: '', body: '', ...(prefill || {}) };
  if (id) {
    try { data = await api('/api/skills/get?id=' + encodeURIComponent(id)); }
    catch (error) { toast(error.message, 'err'); return; }
  }
  const editor = skillToolModel(data);
  let initialTools = [], startInJson = false;
  try { initialTools = editor.parse(data.toolsText, editor.scripts); }
  catch { startInJson = true; }
  modal({
    title: id ? L('Editar habilidade') : L('Nova habilidade'), wide: true,
    editor: {
      type: 'skill', skillId: id, initialTools, startInJson, raw: data.toolsText || '', ...editor,
      initial: { name: data.name || data.meta?.name || '', description: data.description || '',
        body: (data.body || '').trim(), triggers: (data.triggers || []).join(', ') || data.meta?.triggers || '' },
      labels: {
        name: L('Nome'), nameExample: L('Ex.: relatorios-em-pt'),
        description: L('Descrição'), descriptionExample: L('Quando o modelo deve usar esta skill. Ex.: Use ao escrever relatórios técnicos em português.'),
        descriptionHint: L('O modelo lê isto para entender quando aplicar a habilidade.'),
        triggers: L('Sinais (quando usar)'), triggersExample: L('Ex.: relatório técnico, laudo, parecer'),
        triggersHint: L('Palavras ou frases separadas por vírgula. Se o pedido tiver uma delas, a skill entra sozinha.'),
        body: L('Instruções (Markdown)'), bodyExample: L('# Instruções\n\nDescreva o passo a passo, regras de estilo, exemplos...'),
        tools: L('Ferramentas da skill'), toolsHint: L('Scripts e comandos que viram ferramentas de verdade para o modelo quando a skill está em uso. O script recebe os argumentos num arquivo JSON; o que ele imprimir volta como resultado.'),
        json: L('Editar como JSON'), jsonLabel: 'tools.json', visual: L('Voltar ao editor visual'),
        jsonHint: L('Edição direta do tools.json (os scripts continuam no modo visual).'),
        empty: L('Nenhuma ferramenta. Uma ferramenta deixa o modelo rodar um script ou comando seu com os argumentos que ele escolher, como se fosse uma ferramenta nativa.'),
        add: L('Adicionar:'), testing: L('Salvando e rodando...'), cancel: L('Cancelar'),
        save: id ? L('Salvar habilidade') : L('Criar habilidade'),
      },
      addIcon: svg('plus'),
      async save(skillId, draft, payload, close) {
        const result = await api('/api/skills/save', { id: skillId, name: draft.name.trim(), description: draft.description.trim(),
          body: draft.body, triggers: draft.triggers.trim() || (!skillId ? routeCues(draft).join(', ') : ''), tools: payload.toolsText, scripts: payload.scripts });
        if (!skillId) { S.sel.skills = [...new Set([...S.sel.skills, result.id])]; saveSel(); }
        if (close) toast(skillId ? L('Habilidade salva') : L('Habilidade criada'));
        renderSkillsPage();
        return result.id;
      },
      async test(skillId, tool) {
        const args = Object.fromEntries(tool.params.flatMap((p) => {
          const raw = tool.test[p.name];
          if (raw == null || raw === '') return [];
          const value = p.type === 'integer' || p.type === 'number' ? Number(raw)
            : p.type === 'boolean' ? /^(true|sim|1|yes)$/i.test(raw) : p.type === 'array' ? raw.split(',').map((x) => x.trim()) : raw;
          return [[p.name, value]];
        }));
        const conv = cur();
        const result = await api('/api/skills/test-tool', { id: skillId, name: tool.name.trim(), args, ws: conv ? wsOf(conv) : '' });
        return { text: result.content + '\n\n(' + (result.ms / 1000).toFixed(1) + ' s)', err: result.isError };
      },
      error: (error) => toast(error.message, 'err'),
      jsonError: (error) => toast(L('JSON inválido: {0}', error.message), 'err'),
    },
  });
}

/* ---- editor visual das ferramentas de uma skill (tools.json + scripts) ----
   Cada ferramenta é um cartão: nome, o que faz, parâmetros numa tabela, o tipo (script Python/PowerShell/Node ou
   um comando qualquer) e, para script, o próprio código, que fica em scripts/ na pasta da skill. O comando é montado
   sozinho para os scripts; o script recebe todos os argumentos num JSON (o primeiro argumento). Dá para testar com
   valores de exemplo e, para quem prefere, editar tudo como JSON. */
const TOOL_KINDS = {
  py: { label: 'Script Python', ext: 'py', cmd: (f) => `python "{skill_dir}/${f}" {args_file}`,
    tpl: (t) => `import json, sys\n\n# os argumentos chegam num arquivo JSON (o primeiro argumento)\nargs = json.load(open(sys.argv[1], encoding="utf-8"))\n${t.params.map((p) => `${p.name} = args.get(${JSON.stringify(p.name)})`).join('\n')}\n\n# o que for impresso volta para o modelo\nprint("ok")\n` },
  ps1: { label: 'Script PowerShell', ext: 'ps1', cmd: (f) => `powershell -NoProfile -ExecutionPolicy Bypass -File "{skill_dir}/${f}" {args_file}`,
    tpl: (t) => `param([string]$ArgsFile)\n# os argumentos chegam num arquivo JSON\n$a = Get-Content -Raw -Encoding UTF8 $ArgsFile | ConvertFrom-Json\n${t.params.map((p) => `$${p.name.replace(/\W/g, '_')} = $a.${p.name}`).join('\n')}\n\n# o que for escrito volta para o modelo\nWrite-Output "ok"\n` },
  js: { label: 'Script Node', ext: 'js', cmd: (f) => `node "{skill_dir}/${f}" {args_file}`,
    tpl: (t) => `// os argumentos chegam num arquivo JSON (o primeiro argumento)\nconst args = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8'));\n${t.params.map((p) => `const ${p.name.replace(/\W/g, '_')} = args[${JSON.stringify(p.name)}];`).join('\n')}\n\n// o que for impresso volta para o modelo\nconsole.log('ok');\n` },
  cmd: { label: 'Comando', ext: '', cmd: () => '', tpl: () => '' },
};
const PARAM_TYPES = [['string', 'texto'], ['integer', 'inteiro'], ['number', 'número'], ['boolean', 'sim/não'], ['array', 'lista']];
const toolSlug = (s) => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

function skillToolModel(data) {
  const parameter = (name, schema = {}, req = true) => ({
    id: uid(), name, type: (Array.isArray(schema.type) ? schema.type[0] : schema.type) || 'string', desc: schema.description || '', req, schema,
  });
  function path(tool) {
    if (tool.kind === 'cmd') return '';
    if (tool.original?.script && tool.original.name === tool.name.trim() && tool.original.script.endsWith('.' + tool.kind)) return tool.original.script;
    return 'scripts/' + (toolSlug(tool.name) || 'ferramenta') + '.' + TOOL_KINDS[tool.kind].ext;
  }
  const sync = (tool) => { if (tool.kind !== 'cmd' && tool.auto) tool.command = TOOL_KINDS[tool.kind].cmd(path(tool)); };

  function fromDecl(original, scripts) {
    const ext = (original.script || '').split('.').pop();
    const kind = Object.hasOwn(TOOL_KINDS, ext) ? ext : 'cmd';
    const req = original.parameters?.required || [];
    const params = Object.entries(original.parameters?.properties || {}).map(([name, schema]) => parameter(name, schema, req.includes(name)));
    return {
      id: uid(), original, name: original.name || '', desc: original.description || '', kind, params, command: original.command || '',
      auto: kind !== 'cmd' && original.command === TOOL_KINDS[kind].cmd(original.script), ro: original.mutating === false,
      timeout: original.timeout || '', code: scripts[original.script] ?? '', test: {}, out: null, open: false,
    };
  }

  function toDecl(tool) {
    const properties = Object.fromEntries(tool.params.filter((p) => p.name.trim()).map((p) => {
      const schema = { ...p.schema, type: p.type };
      if (p.type === 'array') schema.items ||= { type: 'string' };
      if (p.desc.trim()) schema.description = p.desc.trim();
      else delete schema.description;
      return [p.name.trim(), schema];
    }));
    const result = { ...tool.original, name: tool.name.trim(), description: tool.desc.trim(), command: tool.command.trim(),
      parameters: { ...tool.original?.parameters, type: 'object', properties, required: tool.params.filter((p) => p.req && p.name.trim()).map((p) => p.name.trim()) } };
    if (tool.ro) result.mutating = false; else delete result.mutating;
    if (Number(tool.timeout) > 0) result.timeout = Number(tool.timeout); else delete result.timeout;
    if (tool.kind !== 'cmd') result.script = path(tool); else delete result.script;
    return result;
  }

  const read = (raw) => {
    const values = JSON.parse(raw || '[]');
    if (!Array.isArray(values) || values.some((entry) => !entry || typeof entry !== 'object' || Array.isArray(entry))) {
      throw new Error(L('Ferramentas: o JSON deve ser uma lista de objetos.'));
    }
    return values;
  };
  const codes = (tools) => Object.fromEntries(tools.filter((tool) => tool.kind !== 'cmd').map((tool) => [path(tool), tool.code]));
  const encode = (list) => list.length ? JSON.stringify(list, null, 2) : '';
  return {
    scripts: data.scripts || {}, parse: (raw, scripts) => read(raw).map((value) => fromDecl(value, scripts)), codes,
    toJson: (tools) => JSON.stringify(tools.map(toDecl), null, 2),
    add(kind, tools) {
      let number = tools.length + 1;
      let name = number === 1 ? 'ferramenta' : 'ferramenta' + number;
      while (tools.some((tool) => tool.name === name)) name = 'ferramenta' + ++number;
      const tool = fromDecl({ name }, {});
      Object.assign(tool, { kind, params: [parameter('entrada')], auto: kind !== 'cmd' });
      if (kind === 'cmd') tool.command = 'echo {entrada}';
      else { sync(tool); tool.code = TOOL_KINDS[kind].tpl(tool); }
      return tool;
    },
    collectJson(raw, tools) {
      const list = read(raw), drafts = codes(tools);
      const scripts = Object.fromEntries(list.filter(({ script }) => script && Object.hasOwn(drafts, script)).map(({ script }) => [script, drafts[script]]));
      return { toolsText: encode(list), scripts };
    },
    collect(tools, original) {
      const names = new Set(), scriptsByPath = new Map();
      for (const tool of tools) {
        const name = tool.name.trim();
        if (!/^[\w-]+$/.test(name)) throw new Error(L('Ferramenta "{0}": use só letras, números, _ ou - no nome.', name));
        if (names.has(name)) throw new Error(L('Duas ferramentas com o nome {0}.', name));
        names.add(name);
        if (!tool.command.trim()) throw new Error(L('Ferramenta {0}: falta o comando.', name));
        const params = tool.params.map((p) => p.name.trim()).filter(Boolean);
        if (new Set(params).size !== params.length) throw new Error(L('Ferramenta {0}: parâmetro repetido.', name));
        const filename = path(tool);
        if (filename && scriptsByPath.has(filename) && scriptsByPath.get(filename) !== tool.code) {
          throw new Error(L('Há versões diferentes do mesmo script: {0}.', filename));
        }
        if (filename) scriptsByPath.set(filename, tool.code);
      }
      const scripts = codes(tools);
      for (const filename of original) if (!Object.hasOwn(scripts, filename)) scripts[filename] = null;
      return { toolsText: encode(tools.map(toDecl)), scripts };
    },
    tool: {
      parameter, path, sync,
      kinds: Object.entries(TOOL_KINDS).map(([id, kind]) => [id, L(kind.label)]),
      paramTypes: PARAM_TYPES.map(([id, label]) => [id, L(label)]),
      icons: { remove: svg('trash'), x: svg('x'), play: svg('play') },
      labels: {
        toolName: L('Nome da ferramenta'), toolPlaceholder: L('nome_da_ferramenta'), kind: L('Tipo de ferramenta'),
        readOnly: L('Só lê'), readOnlyHint: L('Ferramentas que só leem não pedem permissão antes de rodar'),
        removeTool: L('Remover ferramenta'), description: L('O que ela faz e quando usar (o modelo lê isto)'),
        params: L('Parâmetros'), param: L('Parâmetro'), type: L('Tipo'), paramDesc: L('Descrição'),
        paramPlaceholder: L('o que é (ajuda o modelo)'), requiredShort: L('Obrig.'), required: L('Obrigatório'), removeParam: L('Remover parâmetro'),
        script: L('Script'), generate: L('Gerar modelo'), generateHint: L('Troca o código pelo modelo, com os parâmetros atuais'),
        command: L('Comando'), commandExample: L('ex.: ffmpeg -i {entrada} -vn {saida}'), automatic: L('automático'),
        insert: L('Inserir:'), reset: L('Voltar ao automático'), timeout: L('Tempo limite (s)'), test: L('Testar'),
        saveTest: L('Salvar e testar'), testHint: L('Roda de verdade, na pasta de trabalho da conversa aberta.'),
      },
      hint: (token) => ({ skill_dir: L('Pasta da skill'), ws: L('Pasta de trabalho da conversa'), args_file: L('Arquivo JSON com todos os argumentos') })[token] || L('Valor do parâmetro (já entre aspas)'),
      changeKind(tool, kind) {
        const previous = tool.kind;
        if (kind === previous) return;
        tool.kind = kind;
        if (kind === 'cmd') {
          if (tool.auto) tool.command = '';
          tool.auto = false;
          return;
        }
        tool.auto = true;
        sync(tool);
        if (!tool.code.trim() || tool.code === TOOL_KINDS[previous].tpl(tool)) tool.code = TOOL_KINDS[kind].tpl(tool);
      },
      detect(tool) {
        const known = new Set(['skill_dir', 'ws', 'args_file', ...tool.params.map((p) => p.name)]);
        const added = [...new Set([...tool.command.matchAll(/\{([A-Za-z_][\w-]*)\}/g)].map((match) => match[1]))].filter((name) => !known.has(name));
        if (added.length) { tool.params.push(...added.map((name) => parameter(name))); toast(L('Parâmetros novos a partir do comando')); }
      },
      async generate(tool) {
        if (!tool.code.trim() || await confirmBox(L('Trocar o código pelo modelo?'), L('Trocar'), true)) tool.code = TOOL_KINDS[tool.kind].tpl(tool);
      },
    },
  };
}

async function importSkillFiles(files) {
  for (const f of files) {
    try {
      const r = await api('/api/skills/import-zip?name=' + encodeURIComponent(f.name), f);
      toast(L('Importada: {0}', r.imported.join(', ')));
    } catch (e) { toast(`${f.name}: ${e.message}`, 'err'); }
  }
  renderSkillsPage();
}

async function importSkillPath(p) {
  try {
    const r = await api('/api/skills/import-path', { path: p });
    toast(L('Importada{0}: {1}', r.imported.length > 1 ? 's' : '', r.imported.join(', ')));
    renderSkillsPage();
  } catch (e) { toast(e.message, 'err'); }
}

function setupSkillsPage() {
  if (skillsPage) return;
  skillsPage = window.StudioChat.mountSkillsPage($('#skills-page'), {
    labels: liveLabels(() => ({
      title: L('Habilidades'), lead: L('Instruções que o modelo segue quando você as ativa. Cada habilidade é uma pasta com um SKILL.md.'),
      open: L('Abrir pasta'), create: L('Nova skill'), import: L('Importar habilidades'),
      drop: L('Arraste um .zip, um .skill, um SKILL.md ou uma pasta para cá.'), choose: L('Escolher no computador'),
      upload: L('Enviar arquivo'), loading: L('Carregando...'), empty: L('Nenhuma habilidade ainda. Crie uma ou importe um pacote acima.'),
      external: L('externa'), active: L('Ativa no chat'), activate: L('Ativar no chat'),
      activateItem: (name) => L('Ativar {0} no chat', name), noDescription: L('Sem descrição.'), edit: L('Editar'), remove: L('Remover'),
      dirs: L('Outras pastas de habilidades'), dirsHelp: L('Use habilidades que já estão em outro lugar, como ~/.claude/skills, sem copiá-las.'),
      addDir: L('Adicionar pasta'),
    })),
    icons: { external: svg('external'), add: svg('plus'), download: svg('download'), skill: svg('sparkles'),
      edit: svg('edit'), remove: svg('trash'), close: svg('x'), folder: svg('folder') },
    actions: {
      edit: editSkill, upload: importSkillFiles, drop: dropSkills,
      open: (id) => api('/api/skills/open', id ? { id } : {}).catch((error) => toast(error.message, 'err')),
      async chooseImport() {
        const path = await pickPath({ title: L('Importar habilidade: escolha uma pasta, .zip ou .md'), mode: 'any', start: S.info.home });
        if (path) importSkillPath(path);
      },
      toggle(id, selected) {
        S.sel.skills = selected ? [...new Set([...S.sel.skills, id])] : S.sel.skills.filter((x) => x !== id);
        saveSel();
        updatePickers();
        drawSkillsPage();
      },
      async remove(item) {
        if (!(await confirmBox(L('Remover a habilidade "{0}"? A pasta dela será apagada.', item.name), L('Remover'), true))) return;
        try { await api('/api/skills/delete', { id: item.id }); toast(L('Habilidade removida')); await renderSkillsPage(); }
        catch (error) { toast(error.message, 'err'); }
      },
      async addDir() {
        const path = await pickPath({ title: L('Pasta com habilidades'), mode: 'dir', start: S.info.home });
        if (path) await setExtraSkillDirs([...new Set([...(S.info.extraSkillsDirs || []), path])]);
      },
      removeDir: (path) => setExtraSkillDirs((S.info.extraSkillsDirs || []).filter((value) => value !== path)),
    },
  });
  drawSkillsPage();
}

async function setExtraSkillDirs(paths) {
  try {
    await api('/api/config', { extraSkillsDirs: paths });
    S.info.extraSkillsDirs = paths;
    await renderSkillsPage();
  } catch (error) { toast(error.message, 'err'); }
}

async function dropSkills(dataTransfer) {
  const items = [...dataTransfer.items].filter((item) => item.kind === 'file')
    .map((item) => ({ entry: item.webkitGetAsEntry?.(), file: item.getAsFile() }));
  const files = [];
  for (const { entry, file } of items) {
    if (entry?.isDirectory) {
      const name = entry.name;
      try {
        toast(L('Localizando a pasta {0}...', name));
        const { matches } = await api('/api/locate', { name, isDir: true });
        const path = matches.length === 1 ? matches[0].path : await pickPath({
          title: matches.length ? L('Várias pastas "{0}": escolha qual importar', name) : L('Não achei "{0}": escolha a pasta', name),
          mode: 'dir', start: matches[0]?.path || S.info.home,
        });
        if (path) await importSkillPath(path);
      } catch (error) { toast(error.message, 'err'); }
    } else if (file) files.push(file);
  }
  if (files.length) importSkillFiles(files);
}

/* ============================================================ MCP */
let PRESETS;
localizeData(() => {
  PRESETS = [
  { name: 'arquivos', title: L('Sistema de arquivos'), desc: L('Lê e escreve arquivos numa pasta permitida.'), tag: 'npx', icon: 'folder',
    config: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '{pasta}'] }, ask: [{ key: '{pasta}', label: L('Pasta permitida'), kind: 'dir' }] },
  { name: 'navegador', title: L('Navegador (Playwright)'), desc: L('Abre páginas, clica, preenche e lê sites.'), tag: 'npx', icon: 'globe',
    config: { command: 'npx', args: ['-y', '@playwright/mcp@latest'] } },
  { name: 'fetch', title: L('Buscar páginas'), desc: L('Baixa uma URL e converte em texto para o modelo.'), tag: 'uvx', icon: 'download',
    config: { command: 'uvx', args: ['mcp-server-fetch'] } },
  { name: 'memoria', title: L('Memória'), desc: L('Grafo de conhecimento persistente entre conversas.'), tag: 'npx', icon: 'memory',
    config: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-memory'] } },
  { name: 'pensamento', title: L('Pensamento sequencial'), desc: L('Ajuda o modelo a resolver problemas passo a passo.'), tag: 'npx', icon: 'brain',
    config: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-sequential-thinking'] } },
  { name: 'git', title: L('Git'), desc: L('Status, diff, log e commits de um repositório.'), tag: 'uvx', icon: 'git',
    config: { command: 'uvx', args: ['mcp-server-git', '--repository', '{repo}'] }, ask: [{ key: '{repo}', label: L('Pasta do repositório'), kind: 'dir' }] },
  { name: 'hora', title: L('Hora e fuso'), desc: L('Hora atual e conversão entre fusos horários.'), tag: 'uvx', icon: 'clock',
    config: { command: 'uvx', args: ['mcp-server-time', '--local-timezone', 'America/Sao_Paulo'] } },
  { name: 'context7', title: L('Context7'), desc: L('Documentação atualizada de bibliotecas e frameworks.'), tag: 'remoto', icon: 'book',
    config: { url: 'https://mcp.context7.com/mcp', type: 'http' } },
  { name: 'deepwiki', title: L('DeepWiki'), desc: L('Pergunte sobre qualquer repositório público do GitHub.'), tag: 'remoto', icon: 'book',
    config: { url: 'https://mcp.deepwiki.com/mcp', type: 'http' } },
  { name: 'github', title: L('GitHub'), desc: L('Issues, PRs e código. Pede um token pessoal.'), tag: 'remoto', icon: 'git',
    config: { url: 'https://api.githubcopilot.com/mcp/', type: 'http', headers: { Authorization: L('Bearer {token}') } }, ask: [{ key: '{token}', label: L('Token pessoal do GitHub'), kind: 'secret' }] },
];
});

function statusInfo(st) {
  return {
    connected: { dot: 'ok', label: 'conectado' },
    connecting: { dot: 'busy', label: 'conectando...' },
    error: { dot: 'err', label: 'falhou' },
    disconnected: { dot: 'err', label: 'desconectado' },
    disabled: { dot: '', label: 'desligado' },
  }[st] || { dot: '', label: st };
}

let mcpPoll = null;
async function loadMcp() {
  try { S.mcp = (await api('/api/mcp')).servers; } catch { S.mcp = []; }
  updatePickers();
  refreshMenu('pop-mcp');
  if (S.view === 'mcp') drawMcpList();
  drawAddonsPage();
  clearTimeout(mcpPoll);
  if (S.mcp.some((s) => s.status === 'connecting')) mcpPoll = setTimeout(loadMcp, 1500);
}

function cmdLine(c) {
  if (c.url) return c.url;
  return [c.command, ...(c.args || [])].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');
}

let connectorsPage;

function drawMcpList() {
  if (!connectorsPage) return;
  const local = S.mcp.filter((server) => server.mem);
  connectorsPage.memory = local.length ? L('Conectores locais rodando: {0}, usando {1} de RAM no total.',
    local.length, fmtBytes(local.reduce((sum, server) => sum + server.mem, 0))) : '';
  connectorsPage.items = S.mcp.map(connectorRow);
}

function connectorRow(server) {
  const { name, config } = server;
  const tools = server.tools || [];
  const load = mcpLoadOf(name);
  const trusted = (S.settings.trustedMcp || []).includes(name);
  const status = statusInfo(server.status);
  const hidden = server.hidden || [];
  const shown = tools.filter((tool) => !hidden.includes(tool.name)).length;
  const command = cmdLine(config || {});
  const log = server.log?.trim().split('\n');
  const action = (id, label, icon, run, extra) => ({ id, label, icon: svg(icon), run, ...extra });
  const actions = [
    action('trust', L('Confiar no conector'), 'shield', () => {
      trustMcp(name, !trusted);
      drawMcpList();
      toast(trusted ? L('{0}: volta a pedir confirmação', name) : L('{0}: confiável', name));
    }, { pressed: trusted, title: trusted
      ? L('Confiável: as ferramentas que alteram algo rodam sem pedir confirmação. Clique para voltar a pedir.')
      : L('Pede confirmação antes das ferramentas que alteram algo. Clique para confiar neste conector.') }),
    action('reconnect', L('Reconectar'), 'refresh', () => reconnectConnectors(name)),
    !config?._plugin && action('edit', L('Editar'), 'edit', () => editServer(name, config)),
    !config?._plugin && action('remove', L('Remover'), 'trash', () => removeConnector(name)),
  ].filter(Boolean);
  return {
    name, command, actions, load, enabled: server.status !== 'disabled', dot: status.dot,
    icon: svg(config?.url ? 'globe' : 'terminal'),
    tags: [
      { text: server.kind === 'stdio' ? 'local' : server.kind === 'sse' ? 'SSE' : 'HTTP' },
      config?._plugin && { text: 'plugin ' + config._plugin, title: L('Vem de um plugin: edite ou remova pela página Plugins') },
      server.mem && { text: L('{0} de RAM', fmtBytes(server.mem)), title: L('Memória em uso pelo processo do conector e pelos que ele abriu') },
    ].filter(Boolean),
    status: server.status === 'connected'
      ? shown === tools.length ? L('{0} ferramentas', tools.length) : L('{0} de {1} ferramentas', shown, tools.length)
      : server.status === 'connecting' && server.since ? L('conectando... {0} s', Math.max(0, Math.round((Date.now() - server.since) / 1000))) : status.label,
    error: clipText(server.error || '', 300),
    loadHint: (MCP_LOAD.find(([id]) => id === load) || MCP_LOAD[0])[2] + (tools.length ? L(' ({0} visíveis)', shown) : ''),
    log: log ? { label: L('Log do servidor ({0} linhas)', log.length), text: log.slice(-80).join('\n') } : null,
    tools: {
      hidden, items: tools.map(({ name, description }) => ({ name, description: clipText(description || '', 220) })),
      async save(next) {
        try {
          S.mcp = (await api('/api/mcp/hide', { name, hidden: next })).servers;
          updatePickers();
          refreshMenu('pop-mcp');
          drawMcpList();
          return true;
        } catch (error) { toast(error.message, 'err'); return false; }
      },
    },
  };
}

async function reconnectConnectors(name) {
  for (const server of S.mcp) {
    if (name ? server.name === name : server.status !== 'disabled') server.status = 'connecting';
  }
  drawMcpList();
  try { await api('/api/mcp/reconnect', name ? { name } : {}); }
  catch (error) { toast(error.message, 'err'); }
  await loadMcp();
}

async function removeConnector(name) {
  if (!(await confirmBox(L('Remover o conector "{0}"?', name), L('Remover'), true))) return;
  try {
    await api('/api/mcp/delete', { name });
    S.sel.mcp = S.sel.mcp.filter((selected) => selected !== name);
    saveSel();
    await loadMcp();
  } catch (error) { toast(error.message, 'err'); }
}

async function renderMcpPage() {
  setupMcpPage();
  drawMcpList();
  await loadMcp();
}

async function usePreset(p) {
  const cfg = JSON.parse(JSON.stringify(p.config));
  for (const a of p.ask || []) {
    let v;
    if (a.kind === 'dir') v = await pickPath({ title: a.label, mode: 'dir', start: S.ws.path });
    else v = await promptBox(p.title, a.label, '', L('Continuar'));
    if (!v) return;
    const fill = (x) => (typeof x === 'string' ? x.split(a.key).join(v) : x);
    if (cfg.args) cfg.args = cfg.args.map(fill);
    if (cfg.headers) for (const k of Object.keys(cfg.headers)) cfg.headers[k] = fill(cfg.headers[k]);
  }
  let name = p.name; let i = 2;
  while (S.mcp.some((s) => s.name === name)) name = `${p.name}-${i++}`;
  editServer(null, cfg, name);
}

function linesToObj(text, sepRe) {
  const o = {};
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim(); if (!t || t.startsWith('#')) continue;
    const m = t.match(sepRe); if (!m) continue;
    o[m[1].trim()] = m[2].trim();
  }
  return o;
}

function editServer(oldName, config = {}, suggestedName = '') {
  const inForm = (values) => values.tab === 'form';
  const local = (values) => inForm(values) && values.kind === 'local';
  const remote = (values) => inForm(values) && values.kind === 'remote';
  formDialog({
    title: oldName ? L('Editar {0}', oldName) : L('Adicionar conector MCP'), wide: true,
    submit: ({ tab }) => tab === 'json' ? L('Importar') : oldName ? L('Salvar e reconectar') : L('Adicionar e conectar'),
    values: {
      tab: 'form', kind: config.url ? 'remote' : 'local', name: oldName || suggestedName, command: config.command || '',
      args: (config.args || []).join('\n'), env: Object.entries(config.env || {}).map(([key, value]) => key + '=' + value).join('\n'),
      cwd: config.cwd || '', url: config.url || '', transport: (config.type || '').toLowerCase() === 'sse' ? 'sse' : config.type ? 'http' : '',
      headers: Object.entries(config.headers || {}).map(([key, value]) => key + ': ' + value).join('\n'), json: '',
    },
    fields: [
      !oldName && { key: 'tab', label: L('Modo'), type: 'segment', options: [['form', L('Formulário')], ['json', L('Colar JSON')]] },
      { key: 'name', label: L('Nome'), when: inForm, attrs: { placeholder: L('ex.: navegador') } },
      { key: 'kind', label: L('Tipo'), type: 'segment', when: inForm, options: [['local', L('Local (comando)')], ['remote', L('Remoto (URL)')]] },
      { key: 'command', label: L('Comando'), class: 'mono', when: local, attrs: { placeholder: L('npx, uvx, python, node, caminho\\do\\programa.exe') } },
      { key: 'args', label: L('Argumentos'), type: 'textarea', class: 'mono', when: local, attrs: { rows: 4, placeholder: L('Um argumento por linha\n-y\n@pacote/servidor-mcp') } },
      { key: 'env', label: L('Variáveis de ambiente'), type: 'textarea', class: 'mono', when: local, attrs: { rows: 3, placeholder: L('CHAVE=valor (uma por linha)'), autocomplete: 'off' } },
      { key: 'cwd', label: L('Pasta de execução'), class: 'mono', when: local, attrs: { placeholder: L('Opcional') } },
      { key: 'url', label: 'URL', class: 'mono', when: remote, attrs: { placeholder: L('https://exemplo.com/mcp') } },
      { key: 'transport', label: L('Transporte'), type: 'select', when: remote, options: [['', L('Automático (HTTP, depois SSE)')], ['http', L('Streamable HTTP')], ['sse', L('SSE (antigo)')]] },
      { key: 'headers', label: L('Cabeçalhos'), type: 'textarea', class: 'mono', when: remote, attrs: { rows: 3, placeholder: L('Authorization: Bearer seu-token'), autocomplete: 'off' } },
      { key: 'json-note', label: L('Cole a configuração de outro app (Claude Desktop, Cherry Studio, Cursor...). Aceita o bloco "mcpServers" inteiro ou só um servidor.'), type: 'note', when: (values) => values.tab === 'json' },
      { key: 'json', label: 'JSON', type: 'textarea', class: 'mono', when: (values) => values.tab === 'json',
        attrs: { rows: 14, spellcheck: false, placeholder: '{\n  "mcpServers": {\n    "meu-servidor": {\n      "command": "npx",\n      "args": ["-y", "pacote"]\n    }\n  }\n}' } },
    ].filter(Boolean),
    async save(values) {
      if (values.tab === 'json') {
        const result = await api('/api/mcp/import', { text: values.json });
        S.sel.mcp = [...new Set([...S.sel.mcp, ...result.added])];
        saveSel();
        toast(L('Adicionado: {0}', result.added.join(', ')));
      } else {
        const name = values.name.trim();
        if (!name) throw new Error(L('Dê um nome ao servidor.'));
        let next;
        if (values.kind === 'local') {
          if (!values.command.trim()) throw new Error(L('Informe o comando.'));
          next = { command: values.command.trim(), args: values.args.split(/\r?\n/).map((argument) => argument.trim()).filter(Boolean) };
          const env = linesToObj(values.env, /^([^=]+)=(.*)$/);
          if (Object.keys(env).length) next.env = env;
          if (values.cwd.trim()) next.cwd = values.cwd.trim();
        } else {
          if (!values.url.trim()) throw new Error(L('Informe a URL.'));
          next = { url: values.url.trim() };
          if (values.transport) next.type = values.transport;
          const headers = linesToObj(values.headers, /^([^:]+):(.*)$/);
          if (Object.keys(headers).length) next.headers = headers;
        }
        if (config.disabled) next.disabled = true;
        if (config.disabledTools?.length) next.disabledTools = config.disabledTools;
        toast(L('Conectando a ') + name + '...');
        const result = await api('/api/mcp/upsert', { name, oldName, config: next });
        S.mcp = result.servers;
        const connector = result.servers.find((entry) => entry.name === name);
        if (connector?.status === 'connected') {
          S.sel.mcp = [...new Set([...S.sel.mcp.filter((entry) => entry !== oldName), name])];
          saveSel();
          toast(L('{0}: {1} ferramentas disponíveis', name, connector.tools.length));
        } else if (connector?.status === 'error') toast(name + ': ' + connector.error, 'err');
      }
      loadMcp();
      return true;
    },
  });
}

async function editMcpJson() {
  try {
    const { text } = await api('/api/mcp/config');
    formDialog({
      title: 'mcp.json', wide: true, submit: L('Salvar e reconectar'),
      description: L('Mesmo formato do Claude Desktop. Use "disabled": true para desligar um servidor sem apagar.'),
      values: { text }, fields: [{ key: 'text', label: 'JSON', type: 'textarea', class: 'mono', attrs: { rows: 22, spellcheck: false } }],
      async save(values) {
        await api('/api/mcp/config', { text: values.text });
        toast(L('Configuração salva'));
        loadMcp();
        return true;
      },
    });
  } catch (error) { toast(error.message, 'err'); }
}

function setupMcpPage() {
  if (connectorsPage) return;
  connectorsPage = window.StudioChat.mountConnectorsPage($('#connectors-page'), {
    labels: liveLabels(() => ({
      title: L('Conectores'), lead: L('Servidores MCP que dão ferramentas extras ao modelo: navegador, documentação, Git e o que mais você instalar.'),
      json: L('Editar JSON'), reconnectAll: L('Reconectar todos'), add: L('Adicionar conector'),
      quick: L('Adicionar rapidamente'), yours: L('Seus conectores'), empty: L('Nenhum conector ainda. Escolha um da lista acima ou adicione o seu.'),
      toggle: L('Ligar/desligar'), toggleItem: (name) => L('Ligar ou desligar {0}', name),
      load: L('Carregar ferramentas'), loadTitle: L('Como as ferramentas deste conector chegam ao modelo'),
      tools: {
        toolCount: (n, total) => n === total ? L('Ferramentas ({0})', total) : L('Ferramentas ({0} de {1} visíveis para o modelo)', n, total),
        hint: L('Ferramentas desligadas não aparecem para o modelo nem no catálogo, e economizam contexto.'),
        filter: L('Filtrar (ex.: jeb)'), found: (count) => L('{0} encontradas', count),
        noMatch: L('Nenhuma ferramenta com esse filtro.'), show: L('Mostrar todas'), hide: L('Esconder todas'),
        showTitle: L('Mostra ao modelo todas as ferramentas da lista (respeita o filtro)'),
        hideTitle: L('Esconde do modelo todas as ferramentas da lista (respeita o filtro)'),
      },
    })),
    icons: { json: svg('braces'), refresh: svg('refresh'), add: svg('plus'), cpu: svg('cpu'), chevron: svg('chev'), search: svg('search') },
    presets: PRESETS.map((preset) => ({ ...preset, icon: svg(preset.icon), choose: () => usePreset(preset) })), loadModes: MCP_LOAD,
    actions: {
      editJson: editMcpJson, create: () => editServer(null, {}), reconnectAll: () => reconnectConnectors(),
      async toggle(name, enabled) {
        try {
          S.mcp = (await api('/api/mcp/toggle', { name, disabled: !enabled })).servers;
          await loadMcp();
        } catch (error) { toast(error.message, 'err'); }
        finally { drawMcpList(); }
      },
      setLoad(name, mode) {
        setMcpLoad(name, mode);
        drawMcpList();
        toast(name + ': ' + MCP_LOAD.find(([id]) => id === mode)[1].toLowerCase());
      },
    },
  });
}
