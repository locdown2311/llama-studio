const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { join, resolve } = require('node:path');
const { chromium } = require('playwright-core');

const ui = resolve(__dirname, '..', '..', 'ui');
const contentTypes = { html: 'text/html', css: 'text/css', js: 'application/javascript', woff2: 'font/woff2' };

function testBackend() {
  const model = { id: 'local', model: 'C:/teste/modelo.gguf', name: 'Modelo de teste', context: 32768 };
  const engine = { id: 'cpu-teste', path: 'C:/teste/llama-server.exe' };
  const engineJob = { id: 'motor', variant: 'cpu', tag: 'teste', status: 'done' };
  const modelJob = { id: 'modelo', status: 'done', profile: model.id };
  let installed = false, engineActive = false, downloaded = false, ready = false, reverted = false;
  return {
    requests: 0,
    gitAvailable: true,
    gitFiles: [{ code: 'MM', path: 'relatorio.md' }, { code: '??', path: 'novo.txt' }, { code: ' D', path: 'apagado.txt' }],
    gitActions: [],
    attachments: [],
    savedSkills: [],
    setupCatalogError: '',
    skills: [],
    connectors: [],
    artifacts: [],
    publication: [],
    plugins: [],
    processJobs: [],
    serverConfig: { BindHost: '127.0.0.1', Port: 1235 },
    serverLog: [],
    videos: { projects: [], jobs: [], skills: true },
    videoMedia: [],
    captionEdits: [],
    backupSettings: { folder: '', everyHours: 0, keep: 10 },
    remoteApis: [],
    cloud: { linked: false, url: 'https://nuvem.teste', email: '' },
    sandbox: { windows: true, wsl: true, wslVersion: '2.0', ready: true, basePath: 'C:/teste/base', baseSize: 80, distro: 'alpine', distros_available: [{ id: 'alpine', name: 'Alpine' }, { id: 'debian', name: 'Debian', pm: 'apt' }] },
    workspaceDirectories: null,
    notebookCards: [],
    browserCloses: 0,
    browserState: { url: '', has_page: false, takeover: false },
    response(path, query, request) {
      switch (path) {
        case '/api/state': return { workspace: 'C:/teste', conversationWorkspaces: 'C:/teste/cadernos', version: 'teste', lang: this.lang || 'pt', apis: this.remoteApis };
        case '/api/config': {
          if (request.lang) this.lang = request.lang;
          if (request.apiProvider) {
            const patch = { ...request.apiProvider };
            const entry = this.remoteApis.find((value) => value.id === patch.id) || { id: patch.id };
            if (!this.remoteApis.includes(entry)) this.remoteApis.push(entry);
            if (patch.key) { entry.hasKey = true; delete patch.key; }
            Object.assign(entry, patch);
            entry.ready = !!(entry.base && entry.model && entry.hasKey);
          }
          if (request.apiProviderDelete) this.remoteApis = this.remoteApis.filter((value) => value.id !== request.apiProviderDelete);
          return {};
        }
        case '/api/remote/models': return { models: ['modelo-vue', 'reserva-vue'] };
        case '/api/llama': return {
          state: this.modelLoadState || (ready ? 'ready' : 'stopped'),
          running: this.modelLoadState === 'loading', config: this.serverConfig, url: 'http://127.0.0.1:1235',
        };
        case '/api/llama/start':
          this.modelLoadState = 'loading';
          return this.response('/api/llama');
        case '/api/llama/config':
          this.serverConfig = { ...this.serverConfig, ...request.config };
          return { state: ready ? 'ready' : 'stopped', config: this.serverConfig, url: 'http://127.0.0.1:' + this.serverConfig.Port };
        case '/api/llama/log': return { next: this.serverLog.length, lines: this.serverLog.slice(Number(query.get('since'))) };
        case '/api/engines':
          if (query.has('check') && this.setupCatalogError) return { error: this.setupCatalogError };
          return { suggest: 'cpu', currentExists: engineActive, installed: installed ? [engine] : [], jobs: installed ? [engineJob] : [], available: query.has('check') ? [{ id: 'cpu' }] : [] };
        case '/api/engines/install': installed = true; return [engineJob];
        case '/api/engines/use': engineActive = true; return {};
        case '/api/hf':
          if (request) this.hfToken = request.token;
          return { dir: 'C:/teste/modelos', hasToken: !!this.hfToken };
        case '/api/hf/search': return { models: query.get('q') === 'sem resultado' ? [] : [{ id: 'equipe/modelo-GGUF', downloads: 1200, likes: 20 }] };
        case '/api/hf/files': return {
          files: [{ quant: 'Q4_K_M', name: 'Modelo de teste', parts: ['modelo.gguf'], size: 10 }],
          mmproj: query.get('repo') === 'equipe/modelo-GGUF' ? [{ path: 'mmproj.gguf', quant: 'F16', size: 5 }] : [],
        };
        case '/api/hf/download':
          downloaded = true;
          this.hfDownload = request;
          return modelJob;
        case '/api/hf/downloads': return { jobs: downloaded ? [modelJob] : [] };
        case '/api/bench': return this.bench || { running: false };
        case '/api/bench/start':
          this.benchProfile = request.id;
          this.bench = { running: true, model: model.name, done: 1, total: 2, rows: [{ ub: 512, t: 4, pp: 1, ts: 10 }] };
          return this.bench;
        case '/api/bench/cancel':
          this.benchCanceled = true;
          this.bench = { running: false };
          return this.bench;
        case '/api/update/exe': this.updateRestarted = true; return {};
        case '/api/models':
          if (request?.models) this.savedModelProfiles = request.models;
          return { models: this.savedModelProfiles || (downloaded ? [model] : []), active: ready ? model.id : '' };
        case '/api/models/activate': ready = true; return { state: 'ready', config: {} };
        case '/api/skills': return { skills: this.skills };
        case '/api/ui': return { saved: true };
        case '/api/skills/save': this.savedSkills.push(request); return { id: request.name };
        case '/api/skills/test-tool': this.skillToolTest = request; return { content: 'Ferramenta de teste concluída.', ms: 12, isError: false };
        case '/api/email/accounts': return this.mailAccounts || [];
        case '/api/email/add': {
          const entry = { id: 'mail1', address: request.address, kind: request.kind };
          this.mailAccounts = [...(this.mailAccounts || []), entry];
          return { accounts: this.mailAccounts };
        }
        case '/api/email/test': return { exists: 4, unseen: 2 };
        case '/api/email/outlook/start': return { code: 'MOCK-TEST', url: 'https://login.teste', interval: 1, flow: request.address };
        case '/api/email/outlook/poll': {
          const entry = { id: 'mail2', address: request.flow, kind: 'outlook' };
          this.mailAccounts = [...(this.mailAccounts || []), entry];
          return { status: 'ok', accounts: this.mailAccounts };
        }
        case '/api/telegram': {
          if (!this.telegramChecks) return { connected: false };
          return { connected: true, paired: this.telegramChecks++ > 1, bot: 'robo_teste', who: 'Usuário de teste', link: 'https://t.me/robo_teste' };
        }
        case '/api/telegram/token': this.telegramChecks = 1; return {};
        case '/api/telegram/test': this.telegramTested = true; return {};
        case '/api/mcp': return { servers: this.connectors };
        case '/api/mcp/upsert': {
          const connector = { name: request.name, status: 'connected', kind: request.config.url ? 'http' : 'stdio', config: request.config, tools: [] };
          this.connectors = this.connectors.filter((entry) => entry.name !== request.oldName && entry.name !== request.name).concat(connector);
          return { servers: this.connectors };
        }
        case '/api/mcp/hide':
          this.connectors.find((server) => server.name === request.name).hidden = request.hidden;
          return { servers: this.connectors };
        case '/api/plugins': return { plugins: this.plugins, markets: this.pluginMarkets || [], commands: [], agents: [], events: {} };
        case '/api/plugins/catalog': return { plugins: [
          { name: 'Notas de exemplo', keywords: ['documentos'] },
          { name: 'Formatador de exemplo', category: 'texto', description: 'Formata Markdown' },
        ] };
        case '/api/plugins/install': {
          this.pluginInstall = request;
          const installed = {
            id: 'formatter', name: request.name, enabled: false, market: request.market,
            hooks: [{ event: 'Stop', type: 'command', command: 'echo exemplo' }],
          };
          this.plugins = this.plugins.filter((item) => item.id !== installed.id).concat(installed);
          return { ...this.response('/api/plugins', query), result: { installed: { id: installed.id, needsTrust: true } } };
        }
        case '/api/plugins/enable': {
          this.pluginEnable = request;
          this.plugins.find((item) => item.id === request.id).enabled = request.on;
          return this.response('/api/plugins', query);
        }
        case '/api/jobs': return { jobs: this.processJobs, executor: true };
        case '/api/schedules/wakes':
          this.wakes ||= [];
          if (!request) return { wakes: this.wakes };
          this.wakes.push({ ...request, id: 'w' + this.wakes.length });
          return { id: 'w' + (this.wakes.length - 1), at: request.at };
        case '/api/schedules/wakes/cancel': {
          const n = (this.wakes || []).length;
          this.wakes = (this.wakes || []).filter((w) => w.id !== request.id);
          return { removed: n - this.wakes.length };
        }
        case '/api/bins': return { dir: 'C:/teste/bin', items: [{ id: 'ripgrep', name: 'ripgrep', cmd: 'rg', repo: 'BurntSushi/ripgrep', source: 'studio', version: '14.1.1' }] };
        case '/api/arrumar': return { rules: [{ id: 'prints', name: 'Organizar capturas', src: 'C:/Capturas', dest: 'Guardadas' }], runs: [] };
        case '/api/arrumar/plan': return { count: 1, moves: [['C:/Capturas/foto.png', 'C:/Capturas/Guardadas/foto.png']] };
        case '/api/arrumar/apply': this.folderMove = request; return { moves: ['foto.png'], errors: [] };
        case '/api/share/save': this.exportedPackage = request.data; return { path: 'C:/teste/exemplo.studio.json' };
        case '/api/share/read': return {
          ...this.exportedPackage, parts: ['settings', 'mcp'],
          mcp: { servers: { 'Conector de teste': {} }, secrets: [{ server: 'Conector de teste', where: 'headers', key: 'Authorization' }] },
        };
        case '/api/share/apply': this.importedPackage = request; return { mcp: { added: 1 } };
        case '/api/context': return { text: '' };
        case '/api/tools': return this.toolsReply?.(request) ?? { tools: [], meta: {}, catalog: '' };
        case '/api/projmap':
          return { text: request.refresh ? 'pasta/novo-arquivo.txt' : 'pasta/arquivo.txt', files: 1, ms: 2, built: Date.now() };
        case '/api/sig/make':
          this.signatureInput = request;
          return { pattern: request.len === 64 ? 'AA BB CC ??' : 'AA BB', unique: request.len === 64, hits: 2, rva: '0x100', imageBase: '0x400000', is64: true };
        case '/api/sig': return { sigs: this.signatures || [] };
        case '/api/sig/save': this.signatures = request.sigs; return {};
        case '/api/sig/scan': return { total: 2, imageBase: '0x400000', is64: true, matches: [
          { name: 'Correspondência única', hits: [{ va: '0x401120' }] },
          { name: 'Correspondência repetida', hits: [{ va: '0x401180' }, { va: '0x401190' }] },
        ] };
        case '/api/tools/call': {
          if (this.toolCallReply) return this.toolCallReply(request);
          if (request?.name !== 'read_file' || request.arguments.path !== 'C:/teste/copia/pendente.patch') return {};
          this.coordPatchRequest = request;
          if (!this.coordPatchReads++) return { isError: true, content: 'A cópia ainda não respondeu.' };
          return { content: '1\t--- a/arquivo.txt\n2\t+++ b/arquivo.txt\n3\t+linha nova <teste>' };
        }
        case '/api/backup': return { settings: this.backupSettings, detected: [], backups: [] };
        case '/api/backup/settings': Object.assign(this.backupSettings, request); return {};
        case '/api/cloud': return this.cloud;
        case '/api/cloud/review': return this.review(request);
        case '/api/cloud/workspace':
          if (request.on) this.cloud.folders[request.id] = request.path;
          else delete this.cloud.folders[request.id];
          return this.cloud;
        case '/api/cloud/sync':
          this.cloud.workspaceReport = Object.fromEntries(Object.keys(this.cloud.folders).map(id=>[id,{conflicts:['src/app.js']}]));
          return { ...this.cloud, pulled:0, pushed:0 };
        case '/api/sandbox': return this.sandbox;
        case '/api/sandbox/settings': Object.assign(this.sandbox, request); return {};
        case '/api/videos': return this.videos;
        case '/api/videos/compositions': return { compositions: ['Video', 'Corte'] };
        case '/api/videos/media': return { files: this.videoMedia, whisperInstalled: true, whisperModels: ['base', 'small'] };
        case '/api/videos/speech': return { segments: [{ from: 0, to: 1, text: 'Primeira frase' }, { from: 1, to: 2, text: 'Segunda frase' }] };
        case '/api/videos/captions-save': this.captionEdits.push(...request.edits); return { changed: request.edits.length };
        case '/api/limit-status': if (this.limitBusy?.[query.get('id')]) return { limited: true, max: 40, used: 40, wait_secs: this.limitBusy[query.get('id')] };
          return query.get('id') === 'teste-secundario'
          ? { limited: true, max: 20, used: 3 }
          : { limited: true, max: 40, used: 12 };
        case '/api/ws/list': return { items: this.workspaceDirectories?.[query.get('path')] ?? [{ name: 'relatorio.md', rel: 'relatorio.md', path: 'C:/teste/relatorio.md', size: 12 }] };
        case '/api/notebook': return { cards: this.notebookCards, migrated: true };
        case '/api/stat': return { exists: true, dir: true, path: request.path };
        case '/api/browse': {
          const path = query.get('path') || '';
          if (this.signatureBrowse) return { path: 'C:\\teste', parent: '', items: [{ path: 'C:\\teste\\exemplo.exe', name: 'exemplo.exe', dir: false, size: 120 }] };
          if (path === 'C:\\teste\\sub') return { path, parent: 'C:\\teste', items: [{ path: `${path}\\exemplo.txt`, name: 'exemplo.txt', dir: false, size: 120 }] };
          return { path: 'C:\\teste', parent: '', items: [{ path: 'C:\\teste\\sub', name: 'sub', dir: true }] };
        }
        case '/api/artifacts': return { artifacts: this.artifacts };
        case '/api/artifacts/rename':
          this.artifacts.find(({ id }) => id === request.id).title = request.title;
          return { ok: true };
        case '/api/publicar/analisar':
          this.publication.push({ step: 'analyze', ...request });
          return { nome: 'projeto-teste', arquivos: 2, tamanho: 2048, grandes: [], tem_git: false };
        case '/api/publicar/preparar':
          this.publication.push({ step: 'prepare', ...request });
          return { ok: true };
        case '/api/publicar/criar-repo':
          this.publication.push({ step: 'create', ...request });
          return { url: 'https://gitlab.com/teste/projeto', clone_url: 'https://gitlab.com/teste/projeto.git' };
        case '/api/publicar/enviar':
          this.publication.push({ step: 'push', ...request });
          return { ok: true };
        case '/api/artifacts/get': {
          const v = Number(query.get('v')) || 2;
          return { v, content: `Conteúdo da versão ${v}`, meta: { id: query.get('id'), kind: 'markdown', title: 'Artefato da conversa', v: 2, versions: [{ v: 1 }, { v: 2 }] } };
        }
        case '/api/ws/read': return { text: reverted ? 'Antes' : 'Depois' };
        case '/api/fork/diff': return { files: [{ path: 'notas.txt', add: 1, del: 1 }], patch: '-antes\n+depois' };
        case '/api/fork/apply': this.forkApplied = request; return { base: 'base-nova' };
        case '/api/shell/output': return { out: this.shellOutput || 'Primeira linha' };
        case '/api/browser/state': return this.browserByConv?.[query.get('conv')] ?? this.browserState;
        case '/api/browser/close': {
          this.browserCloses++;
          this.browserState = { url: '', has_page: false, takeover: false };
          return { ok: true };
        }
        case '/api/ws/upload': {
          this.attachments.push({ via: 'browser', name: query.get('name'), ws: query.get('ws') });
          return { path: 'C:/teste/anexos/' + query.get('name') };
        }
        case '/api/ws/import-file': {
          const name = request.path.split(/[\\/]/).pop();
          this.attachments.push({ via: 'native', name, ws: request.ws });
          return { path: 'C:/teste/anexos/' + name };
        }
        case '/api/checkpoints': return reverted ? {} : {
          teste: { path: 'C:/teste/relatorio.md', at: 1, existed: true, revision:this.externalEdit ? 'external' : 'current', verified:!this.externalEdit },
          removido: { path: 'C:/teste/apagado.txt', at: 0, existed: true, missing: true },
        };
        case '/api/checkpoints/diff': return { before: { text: 'Antes' }, after: { text: 'Depois' } };
        case '/api/checkpoints/undo': reverted = true; return { errors: [] };
        case '/api/ws/git': return this.gitAvailable ? { state: 'ready', branch: 'main', files: this.gitFiles, root: true, stagedVersion: this.gitFiles.some((file) => ![' ', '?'].includes(file.code[0])) ? 'indice-teste' : null } : { state: 'no-repo' };
        case '/api/ws/git/diff': return { text: query.get('staged') === '1' ? '@@ -7 +9 @@\n-base\n+preparado\n' : '@@\n-preparado\n+local\n' };
        case '/api/ws/git/action': {
          this.gitActions.push(request);
          if (request.action === 'stage') this.gitFiles.find((file) => file.path === request.path).code = 'A ';
          if (request.action === 'unstage') this.gitFiles.find((file) => file.path === request.path).code = ' M';
          if (request.action === 'commit') {
            this.gitFiles = this.gitFiles.filter((file) => file.code !== 'A ');
            return { commit: 'abc1234' };
          }
          return { ok: true };
        }
        default: return {};
      }
    },
  };
}

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_TEST_BROWSER, headless: true, args: ['--disable-gpu'] });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 740 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(8000);
    const backend = testBackend();
    const errors = [];
    const setupTrace = [];
    let pendingReply;
    let pendingSetupCatalog;
    let skillReply;
    page.on('pageerror', (error) => errors.push(error.stack || error.message));
    await page.route('http://studio.test/**', async (route) => {
      const { pathname, searchParams } = new URL(route.request().url());
      if (pathname === '/browser-fixture.html') return route.fulfill({
        contentType: 'text/html',
        body: `<button id="play">Reproduzir áudio</button><script>
          document.querySelector('#play').onclick = async (event) => {
            const ctx = new AudioContext();
            const tone = ctx.createOscillator();
            const gain = ctx.createGain();
            gain.gain.value = .001;
            tone.connect(gain).connect(ctx.destination);
            tone.start();
            await ctx.resume();
            event.target.textContent = 'Áudio em execução';
          };
        </script>`,
      });
      if (pathname === '/v1/chat/completions' || pathname === '/remote/v1/chat/completions') {
        backend.requests++;
        if (pendingReply) await pendingReply;
        const result = skillReply?.(route.request().postDataJSON());
        const chunk = { choices: [{ delta: { content: result?.text || 'Resposta de teste.' }, finish_reason: result ? result.finish : 'stop' }] };
        return route.fulfill({ contentType: 'text/event-stream', body: `data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n` });
      }
      if (pathname === '/props') return route.fulfill({ json: { model_alias: 'Modelo de teste', n_ctx: 32768 } });
      if (pathname.startsWith('/api/')) {
        if (pathname === '/api/engines' && searchParams.has('check') && pendingSetupCatalog) await pendingSetupCatalog;
        const hasJson = pathname === '/api/cloud/review' || pathname === '/api/cloud/workspace' || pathname.startsWith('/api/publicar/') || pathname.startsWith('/api/schedules/wakes') || [
          '/api/ws/git/action', '/api/ws/import-file', '/api/skills/save', '/api/skills/test-tool', '/api/mcp/hide', '/api/artifacts/rename', '/api/llama/config',
          '/api/videos/captions-save',
          '/api/backup/settings', '/api/sandbox/settings', '/api/config', '/api/mcp/upsert', '/api/stat',
          '/api/email/add', '/api/email/outlook/start', '/api/email/outlook/poll',
          '/api/share/save', '/api/share/apply', '/api/arrumar/apply',
          '/api/hf/download', '/api/bench/start',
          '/api/plugins/install', '/api/plugins/enable',
          '/api/tools/call', '/api/tools',
          '/api/projmap', '/api/sig/make', '/api/sig/save',
          '/api/fork/apply',
        ].includes(pathname) || (pathname === '/api/hf' && route.request().method() === 'POST');
        const response = backend.response(pathname, searchParams, hasJson || (pathname === '/api/models' && route.request().method() === 'POST') ? route.request().postDataJSON() : undefined);
        if (/\/(llama|engines|models|hf)/.test(pathname)) setupTrace.push([pathname, response]);
        return route.fulfill({ json: response });
      }
      const file = pathname === '/' ? 'index.html' : pathname.slice(1);
      const type = contentTypes[file.split('.').at(-1)];
      if (!type) return route.fulfill({ status: 404 });
      return route.fulfill({ contentType: type, body: await readFile(join(ui, file)) });
    });

    const motionTest = require('node:process').argv.includes('--chat-motion');
    if (motionTest) await page.addInitScript(() => {
      window.__studioFrameless = true;
      window.windowCommands = [];
      window.ipc = { postMessage: cmd => window.windowCommands.push(cmd) };
    });
    await page.goto('http://studio.test/');
    await page.locator('#chat-header[data-v-app]').waitFor();
    await page.locator('#composer[data-v-app]').waitFor();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Português' }).waitFor();
    assert.equal(await dialog.getByRole('button', { name: 'Português' }).getAttribute('aria-pressed'), 'true');
    const manualSetup = dialog.getByText('Configurar manualmente', { exact: true });
    await manualSetup.tap();
    await dialog.getByRole('button', { name: 'Abrir motores e modelos' }).waitFor();
    await manualSetup.tap();
    await dialog.getByRole('button', { name: 'Fechar', exact: true }).focus();
    await page.keyboard.press('Shift+Tab');
    assert(await page.evaluate(() => !!document.activeElement.closest('[role=dialog]')));
    await dialog.getByRole('button', { name: 'Configurar depois' }).tap();
    await dialog.waitFor({ state: 'hidden' });
    if (require('node:process').argv.includes('--routing')) {
      await require('./routing.cjs')(page);
      assert.deepEqual(errors, []);
      return;
    }
    if (require('node:process').argv.includes('--locale-scroll')) {
      await page.setViewportSize({width:320,height:680});
      await page.evaluate(() => {
        setView('chat');
        const conversation = newConv();
        conversation.messages.push(...Array.from({length:12}, (_, i) => [
          {role:'user', content:'Pergunta ' + i},
          {role:'assistant', content:('Parágrafo de teste da conversa ' + i + '. ').repeat(40)},
        ]).flat());
        renderChat();
      });
      await page.waitForFunction(() => $('#messages').scrollHeight - $('#messages').clientHeight > 600);
      for (const [lang, top] of [['en',240], ['zh-CN',420], ['pt',310]]) {
        const before = await page.evaluate(async ({lang,top}) => {
          const el = $('#messages');
          el.dispatchEvent(new WheelEvent('wheel',{deltaY:-200}));
          el.scrollTop = top;
          const y = el.scrollTop;
          openSettings('look');
          // O evento de rolagem pode chegar depois de o painel ficar oculto.
          el.dispatchEvent(new Event('scroll'));
          await setLang(lang);
          setView('chat');
          return y;
        }, {lang,top});
        assert.equal(before,top);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const after = await page.evaluate(() => ({y:$('#messages').scrollTop,followBottom}));
        assert(Math.abs(after.y - before) <= 2 && !after.followBottom, JSON.stringify({lang,before,after}));
      }
      assert.deepEqual(errors, []);
      console.log('Posição de leitura preservada na troca de idioma com rolagem pendente: ok.');
      return;
    }
    if (require('node:process').argv.includes('--reasoning-loops')) {
      await require('./reasoning-loops.cjs')(page);
      assert.deepEqual(errors, []);
      return;
    }
    if (require('node:process').argv.includes('--resume')) {
      await require('./resume.cjs')(page);
      assert.deepEqual(errors, []);
      return;
    }
    if (require('node:process').argv.includes('--model-performance')) {
      await require('./model-performance.cjs')(page);
      assert.deepEqual(errors, []);
      return;
    }
    if (require('node:process').argv.includes('--failures')) {
      await require('./failures.cjs')(page);
      assert.deepEqual(errors, []);
      return;
    }
    if (require('node:process').argv.includes('--bot-prompts')) {
      await require('./bot-prompts.cjs')(page);
      assert.deepEqual(errors, []);
      return;
    }
    if (require('node:process').argv.includes('--file-review')) {
      await require('./file-review.cjs')(page, backend);
      assert.deepEqual(errors, []);
      return;
    }
    if (require('node:process').argv.includes('--sync-center')) {
      await require('./sync-center.cjs')(page,backend);
      assert.deepEqual(errors, []);
      return;
    }
    if (require('node:process').argv.includes('--transfer')) {
      await require('./transfer.cjs')(page);
      assert.deepEqual(errors, []);
      return;
    }
    if (require('node:process').argv.includes('--portable')) {
      await require('./portable.cjs')(page, backend);
      assert.deepEqual(errors, []);
      return;
    }
    if (require('node:process').argv.includes('--chat-sync')) {
      const ids=await page.evaluate(()=>{
        const c=newConv();
        c.messages.push({role:'user',content:'Olá'}, {role:'assistant',content:'Em andamento',streaming:true});
        saveConvsNow(true);
        const before=c.messages.map(m=>m.syncId);
        c.messages[1].content='Resposta';
        delete c.messages[1].streaming;
        saveConvsNow(true);
        return {before,after:store.get('c-'+c.id).messages.map(m=>m.syncId)};
      });
      assert(ids.before.every(Boolean));
      assert.equal(new Set(ids.before).size,ids.before.length);
      assert.deepEqual(ids.before,ids.after);
      Object.assign(backend.cloud,{linked:true,pendingChats:2});
      await page.evaluate(()=>{setView('settings');showSetPage('cloud')});
      await page.locator('#set-cloud').getByText(/Conversas com sincronização pendente: 2/).waitFor({timeout:5000});
      assert.deepEqual(errors, []);
      console.log('IDs persistentes durante a resposta e aviso de sincronização pendente: ok.');
      return;
    }
    if (require('node:process').argv.includes('--workspace-sync')) {
      await require('./workspace-sync.cjs')(page,backend);
      assert.deepEqual(errors, []);
      return;
    }
    if (require('node:process').argv.includes('--permissions')) {
      await require('./permissions.cjs')(page);
      assert.deepEqual(errors, []);
      return;
    }
    if (require('node:process').argv.includes('--replan')) {
      await require('./replan.cjs')(page);
      assert.deepEqual(errors, []);
      return;
    }
    if (require('node:process').argv.includes('--teams')) {
      await require('./teams.cjs')(page);
      assert.deepEqual(errors, []);
      return;
    }
    if (motionTest) {
      await require('./chat-motion.cjs')(page);
      assert.deepEqual(errors, []);
      return;
    }
    if (require('node:process').argv.includes('--web-research')) {
      await require('./web-research.cjs')(page);
      assert.deepEqual(errors, []);
      return;
    }
    if (require('node:process').argv.includes('--benchmark-optimizations')) {
      await require('./optimizations.cjs')(page, backend);
      return;
    }

    await require('./loop-judge.cjs')(page);
    assert.deepEqual(errors, []);
    if (require('node:process').argv.includes('--loop-judge')) return;

    await page.locator('#side-btn').tap();
    const initialGuide = page.getByRole('region', { name: 'Primeiros passos' });
    await initialGuide.getByRole('button', { name: /^Primeiros passos/ }).tap();
    await initialGuide.getByRole('button', { name: /^Escolher a pasta de trabalho/ }).tap();
    await page.locator('#pop-ws-home.open').waitFor();
    await page.evaluate(() => closePops());

    const homeLength = page.locator('#home-extras').getByRole('slider', { name: 'Tamanho do raciocínio' });
    const modelLength = page.locator('#pop-model').getByRole('slider', { name: 'Tamanho do raciocínio' });
    const effortToggle = page.locator('.home-reasoning summary');
    await effortToggle.click();
    await homeLength.waitFor().catch((cause) => { throw new Error(`Slider inicial indisponível: ${errors.join('\n')}`, { cause }); });
    assert.equal(await homeLength.getAttribute('aria-valuetext'), 'Médio');
    await homeLength.press('End');
    await page.setViewportSize({ width: 320, height: 520 });
    await page.locator('#pick-model').tap();
    assert.equal(await modelLength.getAttribute('aria-valuetext'), 'Máximo');
    const sliderBox = await modelLength.boundingBox();
    assert(sliderBox && sliderBox.y >= 0 && sliderBox.x + sliderBox.width <= 320);
    await modelLength.press('ArrowLeft');
    assert.equal(await homeLength.getAttribute('aria-valuetext'), 'Muito alto');
    assert.deepEqual(await page.evaluate(() => {
      const initial = requestExtras({ think: 'on' });
      const later = requestExtras({ think: 'on', _step: 1 });
      return [store.get('settings', {}).thinkLen, initial.reasoning_budget_tokens, initial._effort, later.reasoning_budget_tokens];
    }), ['xhigh', 16384, 'xhigh', 16384]);
    await page.evaluate(() => { closePops(); openSettings('model'); });
    const reasoning = page.getByRole('group', { name: 'Tamanho do raciocínio', exact: true });
    assert.equal(await reasoning.getByRole('button', { name: 'Muito alto', exact: true }).getAttribute('aria-pressed'), 'true');
    await reasoning.getByRole('button', { name: 'Baixo', exact: true }).tap();
    await page.setViewportSize({ width: 320, height: 740 });
    await page.evaluate(() => setView('chat'));
    assert.equal(await homeLength.getAttribute('aria-valuetext'), 'Baixo');
    assert.deepEqual(await page.evaluate(() => [store.get('settings', {}).thinkLen, requestExtras({ think: 'on' }).reasoning_budget_tokens, requestExtras({ think: 'on' })._effort]), ['short', 1024, 'low']);
    console.log('Tamanho do raciocínio sincronizado entre tela inicial, seletor de modelo e Configurações: ok.');

    // Nível de raciocínio: uma escala para todos; cada modelo recebe o valor que aceita, escrito do jeito dele
    const eff = await page.evaluate(async () => {
      const out = {};
      out.scale = THINK_LEN_OPTIONS.map(([k]) => THINK_EFFORT[k]);
      out.aliases = ['minimum', 'Maximum', 'extra_high', 'x-high', 'med'].map(effortPos);
      out.three = ['minimal', 'max', 'xhigh'].map((w) => effortClosest(w, ['low', 'medium', 'high']));
      out.minmax = effortClosest('xhigh', ['minimum', 'low', 'high', 'maximum']);
      const keep = { apis: S.info.apis, models: S.models.models.slice(), api };
      S.info.apis = [{ id: 'E', ready: true, model: 'm-e', name: 'API E', efforts: [] }];
      S.models.models.push({ id: 'api_E', model: 'remote:E', name: 'API E' });
      const c = newConv(); c.modelId = 'api_E'; c.messages.push({ role: 'user', content: 'oi' }); S.curId = c.id; c.thinkLen = 'max'; renderChat();
      try {
        syncThinkLengthControls(); out.unknown = chatHome.effortNote;
        api = async (path) => path.startsWith('/api/remote/efforts') ? { efforts: ['low', 'medium', 'high'] } : keep.api(path);
        await effortLearn('E'); out.learned = chatHome.effortNote;
        S.models.models.push({ id: 'loc', model: 'local.gguf', name: 'Local' }); c.modelId = 'loc'; syncThinkLengthControls(); out.local = chatHome.effortNote;
      } finally { S.info.apis = keep.apis; S.models.models = keep.models; api = keep.api; S.convs = S.convs.filter((x) => x !== c); S.curId = null; renderChat(); }
      return out;
    });
    assert.deepEqual(eff.scale, ['minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
    assert.deepEqual(eff.aliases, [1, 6, 5, 5, 3]);
    assert.deepEqual(eff.three, ['low', 'high', 'high']);
    assert.equal(eff.minmax, 'high', 'empate: o menor');
    assert.match(eff.unknown, /Vai como "max"\. Se o modelo não aceitar/);
    assert.equal(eff.learned, 'Este modelo não tem "max": vai como "high". Aceita: low, medium, high.');
    assert.match(eff.local, /No modelo local/);
    console.log('Nível de raciocínio: escala única, nomes de cada provedor e tradução mostrada embaixo do slider: ok.');

    // Raciocínio por conversa e por modelo: trocar de modelo ou de conversa preserva o de cada um
    const perConv = await page.evaluate(() => {
      const keep = { models: S.models.models.slice(), activate: activateModel, settings: JSON.stringify(S.settings), prevConv: S.curId };
      S.models.models.push({ id: 'mA', model: 'a.gguf', name: 'Modelo A' }, { id: 'mB', model: 'b.gguf', name: 'Modelo B' });
      activateModel = async () => {};
      const idx = () => THINK_LEN_OPTIONS[chatHome.thinkIndex][0];
      const out = {};
      try {
        const c = newConv(); c.modelId = 'mA'; c.messages.push({ role: 'user', content: 'oi' }); S.curId = c.id; renderChat();
        setThinkLen('long');
        chooseModel('mB'); out.newModelKeeps = thinkLen();
        setThinkLen('short');
        chooseModel('mA'); out.backA = [thinkLen(), idx()];
        chooseModel('mB'); out.backB = thinkLen();
        chooseModel('mA');
        const d = newConv(); d.modelId = 'mB'; S.curId = d.id; renderChat();
        out.otherConvB = [thinkLen(), idx()];
        setThinkLen('xhigh');
        S.curId = c.id; renderChat(); out.firstAgain = [thinkLen(), idx()];
        c.think = 'on'; d.think = 'on';
        out.effort = [requestExtras(c)._effort, requestExtras(d)._effort];
        S.convs = S.convs.filter((x) => x !== c && x !== d);
      } finally {
        S.models.models = keep.models; activateModel = keep.activate;
        Object.assign(S.settings, JSON.parse(keep.settings)); delete S.settings.thinkByModel;
        if (JSON.parse(keep.settings).thinkByModel) S.settings.thinkByModel = JSON.parse(keep.settings).thinkByModel;
        store.set('settings', S.settings); S.curId = keep.prevConv; renderChat();
      }
      return out;
    });
    assert.equal(perConv.newModelKeeps, 'long', 'modelo sem escolha: segue o atual');
    assert.deepEqual(perConv.backA, ['long', 'long']);
    assert.equal(perConv.backB, 'short');
    assert.deepEqual(perConv.otherConvB, ['short', 'short'], 'conversa nova começa com o último do modelo');
    assert.deepEqual(perConv.firstAgain, ['long', 'long'], 'voltar à conversa preserva o dela');
    assert.deepEqual(perConv.effort, ['high', 'xhigh']);
    console.log('Raciocínio por conversa e por modelo: troca de modelo e de conversa preservam o de cada um: ok.');
    // Vagas de conexão: respostas usam no máximo 4 (fundo, 3); sobra conexão para a interface e o Parar
    const gate = await page.evaluate(async () => {
      const g = STREAM_GATE, out = {};
      const tick = () => new Promise((r) => setTimeout(r, 0));
      const bg = await Promise.all([streamSlot(true), streamSlot(true), streamSlot(true)]);
      let bg4 = null; streamSlot(true).then((r) => { bg4 = r; });
      const fg1 = await streamSlot(false);
      let fg2 = null; streamSlot(false).then((r) => { fg2 = r; });
      const ac = new AbortController(); let aborted = false;
      streamSlot(false, ac.signal).catch((e) => { aborted = e.name === 'AbortError'; });
      await tick();
      out.full = [g.used, g.bg, g.wait.length, !!bg4, !!fg2];
      ac.abort(); await tick();
      out.aborted = [aborted, g.wait.length];
      bg[0](); await tick();
      out.fgFirst = [!!fg2, !!bg4];
      bg[0](); await tick(); out.twice = g.used; // soltar duas vezes não abre vaga a mais
      fg2(); await tick(); out.bgNext = !!bg4;
      // várias respostas de verdade ao mesmo tempo: a interface continua respondendo
      const t0 = performance.now();
      const r = await fetch('/api/ui?since=0', { headers: { 'X-Studio': '1' }, cache: 'no-store' });
      out.uiOk = r.ok && performance.now() - t0 < 3000;
      [bg[1], bg[2], bg4, fg1].forEach((f) => f());
      out.end = [g.used, g.bg, g.wait.length];
      return out;
    });
    assert.deepEqual(gate.full, [4, 3, 3, false, false]);
    assert.deepEqual(gate.aborted, [true, 2]);
    assert.deepEqual(gate.fgFirst, [true, false], 'a da conversa passa na frente da de fundo');
    assert.equal(gate.twice, 4);
    assert.equal(gate.bgNext, true);
    assert.ok(gate.uiOk);
    assert.deepEqual(gate.end, [0, 0, 0]);
    // e as respostas comuns passam pela vaga e devolvem
    assert.deepEqual(await page.evaluate(async () => {
      const m = { role: 'assistant', content: '', reasoning: '' };
      await streamRaw([{ role: 'user', content: 'oi' }], [], m, null, null, {});
      return [STREAM_GATE.used, STREAM_GATE.wait.length, !!m.content];
    }), [0, 0, true]);
    backend.requests = 0; // o pedido de cima não conta para os testes seguintes
    // sem canal, as ferramentas dividem as mesmas 4 vagas: com 4 ocupadas, a ferramenta espera e a interface não
    const toolGate = await page.evaluate(async () => {
      const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
      const held = await Promise.all([streamSlot(false), streamSlot(false), streamSlot(true), streamSlot(true)]);
      let done = false;
      const call = api('/api/tools/call', { name: 'read_file', arguments: { path: 'a' } }).then(() => { done = true; });
      await tick(150);
      const waited = !done && STREAM_GATE.wait.length === 1;
      const ui = await fetch('/api/ui?since=0', { headers: { 'X-Studio': '1' }, cache: 'no-store' }).then((r) => r.ok);
      held[0](); await call;
      held.slice(1).forEach((f) => f());
      return { waited, ui, done, end: [STREAM_GATE.used, STREAM_GATE.wait.length] };
    });
    assert.deepEqual(toolGate, { waited: true, ui: true, done: true, end: [0, 0] });
    console.log('Vagas de conexão: no máximo 4 respostas (3 de fundo), ferramentas na mesma conta, conversa antes do fundo, cancelar sai da fila: ok.');

    // Canal único (WebSocket): dezenas de respostas ao mesmo tempo, sem vagas; cancelar avisa o servidor; se o
    // canal cair no meio, a resposta termina pelo HTTP
    const canalLog = { open: 0, live: 0, peak: 0, cancels: [], reqs: 0, pings: 0, tools: [], mute: false };
    let canalSock = null;
    await page.routeWebSocket('ws://studio.test/canal', (ws) => {
      canalLog.open++; canalSock = ws;
      ws.onMessage(async (raw) => {
        const j = JSON.parse(String(raw));
        if (j.cancel) { canalLog.cancels.push(j.id); return; }
        // servidor travado: não responde nem o batimento
        if (canalLog.mute) return;
        if (j.ping) { canalLog.pings++; ws.send(JSON.stringify({ id: j.id, pong: true })); return; }
        if (j.path === '/api/tools/call') {
          canalLog.tools.push(j.body.name);
          ws.send(JSON.stringify({ id: j.id, s: 200, ct: 'application/json' }));
          ws.send(JSON.stringify({ id: j.id, d: JSON.stringify({ content: 'pelo canal: ' + j.body.name }) }));
          ws.send(JSON.stringify({ id: j.id, end: true }));
          return;
        }
        canalLog.reqs++; canalLog.live++; canalLog.peak = Math.max(canalLog.peak, canalLog.live);
        const chunk = (t) => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`;
        ws.send(JSON.stringify({ id: j.id, s: 200, ct: 'text/event-stream' }));
        for (const part of ['Olá ', 'pelo ', 'canal']) {
          await new Promise((r) => setTimeout(r, 120));
          if (canalLog.cancels.includes(j.id) || canalSock !== ws) { canalLog.live--; return; }
          // pedaço cortado no meio de um evento: quem lê junta
          const c = chunk(part); ws.send(JSON.stringify({ id: j.id, d: c.slice(0, 9) })); ws.send(JSON.stringify({ id: j.id, d: c.slice(9) }));
        }
        ws.send(JSON.stringify({ id: j.id, d: 'data: [DONE]\n\n' }));
        ws.send(JSON.stringify({ id: j.id, end: true }));
        canalLog.live--;
      });
    });
    const canalRun = await page.evaluate(async () => {
      S.settings.canal = true; CANAL.down = 0;
      const one = (bg, signal) => { const m = { role: 'assistant', content: '', reasoning: '' }; return streamRaw([{ role: 'user', content: 'oi' }], [], m, signal, null, bg ? { _remote: true, _p: 'x', _bg: true } : {}).then(() => m.content); };
      let gateMax = 0; const watch = setInterval(() => { gateMax = Math.max(gateMax, STREAM_GATE.used); }, 10);
      const texts = await Promise.all(Array.from({ length: 16 }, (_, i) => one(i % 3 !== 0)));
      const ac = new AbortController();
      const cut = one(false, ac.signal).catch((e) => e.name);
      await new Promise((r) => setTimeout(r, 150)); ac.abort();
      const cutRes = await cut;
      clearInterval(watch);
      return { texts, gateMax, cutRes, on: canalOn(), left: CANAL.reqs.size };
    });
    assert.equal(canalLog.open, 1, 'um canal só');
    assert.ok(canalLog.peak >= 16, 'as 16 ao mesmo tempo: ' + canalLog.peak);
    assert.ok(canalRun.texts.every((t) => t === 'Olá pelo canal'), JSON.stringify(canalRun.texts));
    assert.equal(canalRun.gateMax, 0, 'pelo canal não há vagas');
    assert.equal(canalRun.cutRes, 'AbortError');
    assert.equal(canalLog.cancels.length, 1, 'cancelar avisa o servidor');
    assert.deepEqual([canalRun.on, canalRun.left], [true, 0]);
    // ferramentas pelo canal: não seguram conexão do navegador
    assert.equal(await page.evaluate(async () => (await api('/api/tools/call', { name: 'run_command', arguments: { command: 'npm test' } })).content), 'pelo canal: run_command');
    assert.deepEqual(canalLog.tools, ['run_command']);
    // batimento: com o servidor respondendo, o canal fica; travado (nem o ping volta), cai sozinho e quem esperava
    // recebe o erro em vez de ficar pendurado
    await page.evaluate(() => { CANAL.pingMs = 100; CANAL.deadMs = 350; canalBeat(CANAL.ws); });
    await page.waitForTimeout(600);
    assert.equal(await page.evaluate(() => canalOn()), true, 'com resposta ao ping, o canal continua');
    assert.ok(canalLog.pings >= 3, 'pings: ' + canalLog.pings);
    canalLog.mute = true;
    const hung = await page.evaluate(async () => {
      const t0 = Date.now();
      const r = await canalFetch('/v1/chat/completions', { messages: [] }, null).then(() => 'respondeu', (e) => e.message);
      return { r, ms: Date.now() - t0, on: canalOn(), left: CANAL.reqs.size };
    });
    assert.equal(hung.r, 'o studio parou de responder no canal');
    assert.ok(hung.ms < 1500, 'cai em menos de 1,5 s no teste: ' + hung.ms);
    assert.deepEqual([hung.on, hung.left], [false, 0]);
    canalLog.mute = false;
    assert.equal(await page.evaluate(async () => { CANAL.pingMs = 15000; CANAL.deadMs = 25000; CANAL.down = 0; return canalOpen(); }), true, 'o canal reabre');
    // o canal cai no meio da resposta: ela recomeça pelo HTTP (servidor falso) e termina
    backend.requests = 0;
    const dropped = await page.evaluate(async () => {
      CANAL.down = Date.now() + 60000; // não reabre logo
      const m = { role: 'assistant', content: '', reasoning: '' };
      const p = streamRaw([{ role: 'user', content: 'oi' }], [], m, null, null, {}); p.catch(() => {});
      return { p: await Promise.race([p.then(() => 'ok', (e) => 'erro: ' + e.message), new Promise((r) => setTimeout(() => r('esperando'), 50))]), m };
    });
    assert.equal(dropped.p, 'esperando');
    await canalSock.close();
    await page.waitForFunction(() => !canalOn());
    // a resposta que estava pelo canal não fica pendurada: quem estiver esperando recebe "conexão caiu"
    assert.equal(await page.evaluate(() => CANAL.reqs.size), 0);
    assert.equal(await page.evaluate(async () => {
      const m = { role: 'assistant', content: '', reasoning: '' };
      await streamRaw([{ role: 'user', content: 'oi' }], [], m, null, null, {});
      return m.content;
    }), 'Resposta de teste.', 'sem canal, volta ao HTTP');
    assert.ok(backend.requests >= 1);
    backend.requests = 0;
    await page.evaluate(() => { delete S.settings.canal; CANAL.down = Date.now() + 3600000; });
    console.log('Canal único: 16 respostas ao mesmo tempo sem vagas, ferramentas pelo canal, batimento derruba canal travado, cancelar avisa o servidor e a queda volta ao HTTP: ok.');

    // Paleta Cobalto: cores, fonte Inter e estilos; troca e volta sem recarregar
    const palShots = page.viewportSize();
    await page.setViewportSize({ width: 1100, height: 820 });
    await page.evaluate(() => {
      window._palPrev = S.curId;
      const c = newConv(); c.title = 'Paleta';
      c.messages.push({ role: 'user', content: 'Compare as duas opções e mostre o código.' },
        { role: 'assistant', content: '## Comparação\n\nA opção **Cobalto** usa `Inter` no texto e código sem caixa.\n\n| Opção | Cor | Fonte |\n|---|---|---|\n| Verde-petróleo | #0f9d7a | Segoe UI |\n| Cobalto | #2563eb | Inter |\n\n- Leitura em branco\n- Barra lateral recuada\n\n```js\nconst paleta = "cobalto";\nconsole.log(paleta);\n```\n\n> Dá para voltar a qualquer momento.' });
      selectConv(c.id); renderChat();
    });
    const shot = async (name) => { await page.waitForTimeout(400); await page.screenshot({ path: `/tmp/paleta-${name}.png` }); };
    await shot('verde-claro');
    const pal = await page.evaluate(async () => {
      const keep = { palette: S.settings.palette, theme: S.settings.theme };
      const read = () => ({ accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), font: getComputedStyle(document.body).fontFamily });
      const out = { before: read() };
      S.settings.palette = 'cobalt'; S.settings.theme = 'light'; applyTheme();
      await document.fonts.load('14px Inter'); await document.fonts.load('13px "JetBrains Mono"');
      out.cobalt = { ...read(), inter: document.fonts.check('14px Inter'), mono: document.fonts.check('13px "JetBrains Mono"'), attr: document.documentElement.dataset.palette };
      window._palKeep = keep;
      return out;
    });
    assert.equal(pal.cobalt.accent, '#2563eb');
    assert.match(pal.cobalt.font, /^"?Inter/);
    assert.deepEqual([pal.cobalt.inter, pal.cobalt.mono, pal.cobalt.attr], [true, true, 'cobalt']);
    assert.notEqual(pal.before.accent, '#2563eb');
    await shot('cobalto-claro');
    await page.evaluate(() => { S.settings.theme = 'dark'; applyTheme(); });
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()), '#4c8dff');
    await shot('cobalto-escuro');
    await page.evaluate(() => { S.settings.palette = 'teal'; applyTheme(); });
    await shot('verde-escuro');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.palette), undefined);
    await page.evaluate(() => {
      Object.assign(S.settings, window._palKeep); if (window._palKeep.palette === undefined) delete S.settings.palette; applyTheme();
      S.convs = S.convs.filter((c) => c.title !== 'Paleta'); S.curId = window._palPrev; renderChat();
    });
    await page.setViewportSize(palShots);
    console.log('Paleta Cobalto: cores claro e escuro, Inter e JetBrains Mono carregadas, troca e volta sem recarregar: ok.');

    // Cartão de grupo de agentes: nome, tipo, quantos, tempo e um ponto por agente; abre a lista; fica visível
    // com os passos recolhidos
    await page.evaluate(() => {
      const prev = S.curId;
      window._agcPrev = prev;
      const c = newConv(); c.title = 'Jogo de corrida';
      c.coord = { text: 'oth-postgame-plan', tasks: [], status: 'active' };
      c.messages.push({ role: 'user', content: 'Planeje e execute' });
      const now = Date.now();
      const kids = ['fault', 'janela'].map((name, i) => {
        const k = newConv(); k.title = name; k.agentOf = { parent: c.id, name, state: i ? 'done' : 'running', ts: now - 90000, ...(i ? { finished: now - 30000 } : {}) };
        k.messages.push({ role: 'user', content: 'tarefa' });
        return k;
      });
      c.messages.push(
        { role: 'assistant', content: '', tool_calls: [
          { id: 'cr1', type: 'function', function: { name: 'coord_run', arguments: '{}' } },
          { id: 'sp1', type: 'function', function: { name: 'agent_spawn', arguments: '{"task":"x","name":"fault"}' } },
        ] },
        { role: 'tool', tool_call_id: 'cr1', name: 'coord_run', status: 'ok', content: 'feito', ms: 351000, _t0: now - 351000, subs: [
          { task: 'Pesquisar referência', status: 'ok' }, { task: 'Implementar arena', status: 'ok' }, { task: 'Carros e IA', status: 'ok' },
          { task: 'Testar', status: 'running', t0: now - 20000 }, { task: 'Revisar', status: 'queued' },
        ] },
        { role: 'tool', tool_call_id: 'sp1', name: 'agent_spawn', status: 'ok', content: 'criado', agents: kids.map((k) => k.id) },
        { role: 'assistant', content: 'O planejamento já começou, ao mesmo tempo que o agente de testes.' },
      );
      selectConv(c.id); renderChat();
    });
    const presence = page.locator('#messages .presence-toggle');
    await presence.waitFor();
    assert.match(await presence.innerText(), /fault está ajudando/);
    await presence.hover();
    const detail = page.locator('#messages .presence-panel');
    await detail.waitFor();
    assert.match(await detail.innerText(), /fault.*[\s\S]*1 min/);
    await presence.click();
    await presence.press('Escape');
    await detail.waitFor({ state: 'hidden' });
    await page.evaluate(() => {
      const child = S.convs.find(c => c.agentOf?.name === 'fault');
      child.agentOf = { ...child.agentOf, checking: true };
    });
    await presence.filter({ hasText: 'está verificando a entrega' }).waitFor();
    await page.evaluate(() => {
      const child = S.convs.find(c => c.agentOf?.name === 'fault');
      child.agentOf = { ...child.agentOf, checking: false };
    });
    const cards = page.locator('#messages .agc');
    await cards.first().waitFor();
    assert.equal(await cards.count(), 2, 'um cartão para o /coordenar, um para os agentes');
    const flow = cards.nth(0);
    assert.equal(await flow.locator('.agc-title').innerText(), 'oth-postgame-plan');
    assert.match(await flow.locator('.agc-meta').innerText(), /Fluxo de trabalho\s+5 agentes\s+\d+ min/);
    assert.deepEqual(await flow.locator('.agc-dots i').evaluateAll((l) => l.map((i) => i.className)), ['d-ok', 'd-ok', 'd-ok', 'd-running', 'd-queued']);
    assert.ok(await flow.evaluate((e) => e.classList.contains('live')));
    const spawn = cards.nth(1);
    assert.equal(await spawn.locator('.agc-title').innerText(), 'fault, janela');
    assert.match(await spawn.locator('.agc-meta').innerText(), /Agentes\s+2 agentes/);
    assert.equal(await page.locator('#messages .tl .agc').count(), 2);
    assert.equal(await page.locator('#messages .sec-subs').count(), 0);
    assert.equal(await flow.locator('.agc-head').getAttribute('aria-expanded'), 'true');
    await flow.locator('.agc-head').click();
    assert.equal(await flow.locator('.agc-head').getAttribute('aria-expanded'), 'false');
    await flow.locator('.agc-head').click();
    await flow.locator('.agc-body .substep').first().waitFor();
    assert.equal(await flow.locator('.agc-body > .substeps > .substep').count(), 5);
    assert.equal(await flow.locator('.agc-progress progress').evaluate(el => el.position), 3 / 5);
    assert.match(await flow.locator('.agc-progress').innerText(), /3 de 5 concluídos/);
    assert.equal(await flow.locator('.agc-head').getAttribute('aria-expanded'), 'true');
    // o relógio anda sozinho (Vue), e o cartão continua aberto depois de redesenhar a conversa
    const t1 = await flow.locator('.agc-time').innerText();
    await page.waitForTimeout(1300);
    assert.notEqual(await flow.locator('.agc-time').innerText(), t1, 'o tempo andou sem redesenhar a conversa');
    assert.equal(await spawn.locator('.agc-time').innerText(), await spawn.locator('.agc-time').innerText());
    await page.evaluate(() => renderChat());
    assert.equal(await page.locator('#messages .agc').first().locator('.agc-head').getAttribute('aria-expanded'), 'true');
    // A faixa só aparece quando os cartões saem da área visível: uma linha que resume todos (etapa 8).
    const dock = page.locator('#agents-strip.agents-summary');
    await page.setViewportSize({ width: 1100, height: 1100 });
    await flow.scrollIntoViewIfNeeded();
    await dock.waitFor({ state: 'hidden' });
    await page.evaluate(() => {
      cur().messages.at(-1).content = 'Texto longo. '.repeat(2500);
      renderChat();
    });
    await page.locator('#messages').evaluate(el => el.scrollTop = el.scrollHeight);
    await dock.waitFor();
    assert.match(await dock.locator('.as-main b').innerText(), /2 agentes trabalhando/, 'o agente que roda e a coordenação numa linha só');
    assert.match(await dock.locator('.as-main').getAttribute('title'), /fault/);
    assert.equal(await page.locator('#composer-notices .agc').count(), 0, 'sem cartões presos acima da caixa');
    await page.evaluate(() => {
      const k = S.convs.find((x) => x.agentOf?.name === 'fault');
      k.messages.push({ role: 'assistant', content: '', tool_calls: [{ id: 'rf1', type: 'function', function: { name: 'read_file', arguments: '{"path":"docs/pontes.md"}' } }] },
        { role: 'tool', tool_call_id: 'rf1', name: 'read_file', status: 'running', content: '' });
      renderChat();
    });
    assert.match(await page.locator('#messages .agc').nth(1).locator('.agc-body .substep').first().innerText(), /Lendo arquivos.*pontes\.md/, 'sem cartão parado em "começando"');
    await page.waitForFunction(() => /fault: Lendo arquivos.*pontes\.md/.test(document.querySelector('#agents-strip .as-main')?.title || ''));
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.waitForTimeout(450);
    await page.locator('#composer-notices, #agents-strip').first().screenshot({ path: '/tmp/agentes-preso-pc.png' }).catch(() => page.locator('#agents-strip').screenshot({ path: '/tmp/agentes-preso-pc.png' }));
    await page.setViewportSize({ width: 320, height: 740 });
    await page.waitForTimeout(450);
    await page.locator('#agents-strip').screenshot({ path: '/tmp/agentes-preso-320.png' });
    await page.waitForTimeout(450);
    // A 320 px o cartão aberto pode ser maior que a área de mensagens. Posicione o cabeçalho visível.
    await flow.locator('.agc-head').evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await flow.screenshot({ path: '/tmp/agentes-cartao-320.png' });
    await page.setViewportSize({ width: 1100, height: 900 });
    await page.waitForTimeout(450);
    await page.evaluate(() => {
      const tool = cur().messages.find(m => m.name === 'coord_run');
      tool.subs.forEach(s => s.status = 'ok');
      S.convs.find(c => c.agentOf?.name === 'fault').agentOf.state = 'done';
      renderChat();
    });
    await page.locator('.agent-presence', { hasText: 'fault ajudou nesta tarefa' }).waitFor();
    await spawn.locator('.agc-head[aria-expanded="false"]').waitFor();
    assert.equal(await flow.locator('.agc-head').getAttribute('aria-expanded'), 'true', 'respeita abertura manual');
    await flow.screenshot({ path: '/tmp/agentes-cartao-pc.png' });
    await page.evaluate(() => {
      const c = cur();
      const ids = c.messages.find(m => m.name === 'agent_spawn').agents;
      c.messages.push({ role: 'user', content: 'Verifique o progresso' },
        { role: 'assistant', content: '', tool_calls: [
          { id: 'check', type: 'function', function: { name: 'agent_wait', arguments: '{}' } },
          { id: 'search', type: 'function', function: { name: 'multi_explore', arguments: '{"task":"Pesquisar"}' } },
        ] },
        { role: 'tool', tool_call_id: 'check', name: 'agent_wait', agents: ids, content: 'ok', status: 'ok' },
        { role: 'tool', tool_call_id: 'search', name: 'multi_explore', status: 'running', content: '',
          asks: [{ id: 'approve', who: 'Busca', name: 'edit_file', summary: 'notas.md' }],
          subs: [{ task: 'Uma tarefa com descrição suficientemente longa para expandir', status: 'running' },
            { task: 'Dados', status: 'ok' }, { task: 'Análise', status: 'error' }] });
      renderChat();
    });
    const searchStep = page.locator('#messages [data-k="t:search"]');
    await searchStep.locator('.agc-body').waitFor();
    assert.equal(await cards.count(), 3, 'agent_wait não duplica os dois agentes anteriores');
    assert.match(await page.locator('#messages .grp-head').last().textContent(), /3 subagentes/);
    const agentTask = searchStep.locator('.substep').first();
    await agentTask.click();
    assert.equal(await agentTask.getAttribute('aria-expanded'), 'true');
    await searchStep.locator('.agc-head').click();
    assert.match(await searchStep.locator('.agc-alert').innerText(), /esperando sua aprovação/);
    assert.match(await searchStep.locator('.agc-error').innerText(), /1 erro/);
    assert.ok(await searchStep.locator('.approval').isVisible(), 'aprovação acessível com a lista fechada');
    await page.setViewportSize({ width: 320, height: 740 });
    assert.ok(await page.locator('#messages .agc').first().evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'cabe em 320 px');
    await page.evaluate(() => { S.convs = S.convs.filter((c) => !(c.coord?.text === 'oth-postgame-plan' || c.agentOf?.name === 'fault' || c.agentOf?.name === 'janela')); S.curId = window._agcPrev; renderChat(); });
    console.log('Cartão de grupo de agentes: nome, tipo, quantos, tempo, pontos por estado, abre a lista e cabe em 320 px: ok.');

    // Agentes na barra lateral: com muitos, a conversa-mãe começa recolhida e o botão abre e fecha a lista
    {
      const vp0 = page.viewportSize();
      await page.setViewportSize({ width: 1100, height: 860 });
      const ids = await page.evaluate(() => {
        const P = newConv(); P.title = 'Mãe com muitos agentes'; P.messages.push({ role: 'user', content: 'x' });
        const kids = ['k1', 'k2', 'k3', 'k4', 'k5'].map((name, i) => {
          const k = newConv(); k.title = name; k.messages.push({ role: 'user', content: 't' });
          // agentOf.state basta para a barra. Um bg sem tarefa no executor dispara reconcileBg e redesenha a lista.
          k.agentOf = { parent: P.id, name, state: i === 0 ? 'running' : i === 1 ? 'error' : 'done', ts: Date.now() };
          return k;
        });
        P.agents = kids.map((k) => ({ id: k.id, name: k.agentOf.name, files: [], ts: Date.now(), delivered: true }));
        S.curId = P.id; setView('chat'); renderConvList();
        return { p: P.id, kids: kids.map((k) => k.id) };
      });
      const side = page.locator('#conv-list');
      // as linhas saem com animação: espera a contagem assentar
      const kidsShown = async (n) => { await page.waitForFunction((want) => document.querySelectorAll('#conv-list .conv.nested.agent-conv:not(.v-leave-active):not(.conversation-leave-active)').length === want, n, { timeout: 4000 }).catch(() => {}); return side.locator('.conv.nested.agent-conv:not(.v-leave-active):not(.conversation-leave-active)').count(); };
      const fold = side.locator('.conv', { hasText: 'Mãe com muitos agentes' }).locator('.conv-fold');
      await fold.waitFor();
      assert.equal(await fold.getAttribute('aria-expanded'), 'false', 'com mais de 3, começa recolhida');
      assert.equal(await fold.innerText(), '5');
      assert.match(await fold.getAttribute('aria-label'), /5 agentes · 1 rodando · 1 com erro/);
      assert.ok(await fold.evaluate((e) => e.classList.contains('live')));
      assert.equal(await kidsShown(0), 0);
      // abrir e fechar é reatividade do Vue: não redesenha a lista
      await page.evaluate(() => { window.__rcl = 0; window.__rclOrig = renderConvList; renderConvList = (...args) => { window.__rcl++; return window.__rclOrig(...args); }; });
      await fold.click();
      assert.equal(await kidsShown(5), 5);
      assert.equal(await fold.getAttribute('aria-expanded'), 'true');
      await page.waitForTimeout(300);
      await side.screenshot({ path: '/tmp/agentes-lateral-aberto.png' });
      await fold.click();
      assert.equal(await kidsShown(0), 0);
      assert.equal(await page.evaluate(() => { const n = window.__rcl; renderConvList = window.__rclOrig; return n; }), 0, 'sem redesenhar a lista');
      // recolhida, o agente aberto agora continua à vista
      await page.evaluate((id) => { selectConv(id); renderConvList(); }, ids.kids[3]);
      assert.equal(await kidsShown(1), 1);
      await page.evaluate((id) => { S.curId = id; renderConvList(); }, ids.p);
      await page.waitForTimeout(300);
      await side.screenshot({ path: '/tmp/agentes-lateral-recolhido.png' });
      assert.equal(await page.evaluate((id) => S.convs.find((c) => c.id === id).agentsOpen, ids.p), false, 'a escolha fica na conversa');
      await page.evaluate((all) => { S.convs = S.convs.filter((c) => c.id !== all.p && !all.kids.includes(c.id)); S.curId = null; renderConvList(); renderChat(); }, ids);
      await page.setViewportSize(vp0);
      console.log('Agentes na barra lateral: recolhidos com mais de 3, botão com quantos/rodando/erro, abre e fecha e mantém o aberto: ok.');
    }

    const home = page.locator('#home-extras');
    const documents = home.getByRole('button', { name: 'Documentos', exact: true });
    await page.locator('#input').focus();
    await documents.tap();
    const example = home.getByRole('button', { name: 'Resuma este PDF em 10 tópicos:' });
    await example.waitFor();
    assert.equal(await documents.getAttribute('aria-pressed'), 'true');
    assert.equal(await home.locator('.home-examples').evaluate((element) => getComputedStyle(element).animationName), 'studio-enter');
    await documents.focus();
    await page.evaluate(() => renderHomeExtras());
    assert.equal(await documents.getAttribute('aria-pressed'), 'true');
    assert(await documents.evaluate((button) => document.activeElement === button));
    await example.tap();
    assert.match(await page.locator('#input').innerText(), /^Resuma este PDF em 10 tópicos:/);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'input');
    const homeWorkspace = page.locator('#home-ws-btn');
    await homeWorkspace.press('Enter');
    await home.locator('#pop-ws-home.open').waitFor();
    await page.waitForFunction(() => !!document.activeElement.closest('#pop-ws-home'));
    await page.keyboard.press('Escape');
    assert.equal(await homeWorkspace.getAttribute('aria-expanded'), 'false');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'home-ws-btn');

    const originalSimple = await page.evaluate(() => {
      const previous = simpleMode();
      S.settings.simple = true;
      applySimple();
      return previous;
    });
    const welcome = page.locator('#messages > [data-kind="empty"]');
    await welcome.getByRole('heading', { name: 'Pergunte o que quiser' }).waitFor();
    assert.equal(await home.isVisible(), false);
    await welcome.getByRole('button', { name: /Corrija o português deste texto/ }).tap();
    assert.match(await page.locator('#input').innerText(), /^Corrija o português/);
    await page.evaluate((simple) => { S.settings.simple = simple; applySimple(); }, originalSimple);
    await welcome.getByRole('heading', { name: 'O que vamos fazer hoje?' }).waitFor();
    await effortToggle.waitFor();
    const welcomeMark = welcome.locator('.empty-mark');
    assert.equal(await welcomeMark.evaluate((element) => getComputedStyle(element).animationName), 'welcome-mark');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await welcomeMark.evaluate((element) => getComputedStyle(element).animationName), 'none');
    assert.equal(await page.locator('#send .send-icon').evaluate((element) => getComputedStyle(element).animationName), 'none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    console.log('Tela inicial Vue: categorias, rascunho, foco no menu da pasta e alternância do modo simples: ok.');

    const localThinking = await page.evaluate(() => {
      const phases = [{ _step: 0 }, { _step: 1 }, { _step: 2, _thinkNext: true }];
      return Object.fromEntries(['eco', 'sand', 'auto', 'on', 'off'].map((think) => [think, phases.map((phase) => {
        const extra = requestExtras({ think, ...phase });
        return [extra.chat_template_kwargs?.enable_thinking ?? null, extra.reasoning_budget_tokens];
      })]));
    });
    assert.deepEqual(localThinking, {
      eco: [[true, 1024], [false, 0], [true, 1024]],
      sand: [[true, 1024], [true, 341], [true, 1024]],
      auto: [[null, 1024], [null, 1024], [null, 1024]],
      on: [[true, 1024], [true, 1024], [true, 1024]],
      off: [[false, 0], [false, 0], [false, 0]],
    });
    console.log('Modos de raciocínio local no início, na execução e na retomada: ok.');

    const editor = page.getByRole('textbox', { name: 'Mensagem' });
    const goalSuggestion = page.getByRole('option', { name: /Meta: trabalhar até alcançar um objetivo/ });
    const newGoal = page.getByRole('dialog', { name: 'Nova meta' });
    for (const activate of [
      () => goalSuggestion.click(),
      () => goalSuggestion.tap(),
      () => goalSuggestion.dispatchEvent('click'),
      () => editor.press('Enter'),
    ]) {
      await editor.fill('');
      await editor.pressSequentially('/meta');
      await goalSuggestion.waitFor();
      await activate();
      await newGoal.getByRole('textbox', { name: 'Objetivo' }).waitFor();
      assert.equal((await editor.innerText()).trim(), '');
      await newGoal.getByRole('button', { name: 'Cancelar' }).tap();
      await newGoal.waitFor({ state: 'hidden' });
    }
    assert.equal(backend.requests, 0);
    console.log('Sugestão /meta por clique, toque, ativação direta e teclado: ok.');

    await editor.fill('Olá, teste de primeiro envio');
    await page.locator('#send').tap();
    assert.equal(await editor.innerText(), 'Olá, teste de primeiro envio');
    assert.equal(backend.requests, 0);
    const configureModel = page.getByRole('button', { name: 'Configurar modelo' });
    const prepare = dialog.getByRole('button', { name: 'Preparar o chat' });
    backend.setupCatalogError = 'Falha simulada ao consultar motores.';
    let releaseSetupCatalog;
    pendingSetupCatalog = new Promise((resolve) => { releaseSetupCatalog = resolve; });
    try {
      await configureModel.tap();
      await prepare.tap();
      await dialog.getByRole('status').getByText('Preparando o motor…').waitFor();
      assert(await prepare.isDisabled());
      await dialog.getByRole('button', { name: 'Configurar depois' }).tap();
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(await editor.innerText(), 'Olá, teste de primeiro envio');
      await configureModel.tap();
      await dialog.getByRole('status').getByText('Preparando o motor…').waitFor();
      assert(await prepare.isDisabled());
    } finally {
      releaseSetupCatalog();
      pendingSetupCatalog = null;
    }
    const retrySetup = dialog.getByRole('button', { name: 'Tentar novamente', exact: true });
    await retrySetup.waitFor();
    await dialog.getByText('Detalhes do erro', { exact: true }).tap();
    await dialog.getByText(backend.setupCatalogError, { exact: true }).waitFor();
    backend.setupCatalogError = '';
    await retrySetup.tap();
    await dialog.getByText('Modelo pronto para conversar.').waitFor().catch(async (error) => {
      const details = await page.evaluate(() => ({ setup: { ...localSetup }, health: S.health.status, model: S.model }));
      throw new Error(`Configuração inicial falhou: ${JSON.stringify({ ...details, trace: setupTrace.slice(-20), errors })}`, { cause: error });
    });
    await dialog.getByRole('button', { name: 'Abrir chat' }).tap();
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement.id === 'input' && !chatReadiness());
    const sendBox = await page.locator('#send').boundingBox();
    assert(sendBox);
    await page.mouse.move(sendBox.x + sendBox.width / 2, sendBox.y + sendBox.height / 2);
    await page.mouse.down();
    await page.evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(await page.evaluate(() => document.activeElement.id), 'input');
    await page.mouse.up();
    await page.locator('#messages').getByText('Resposta de teste.', { exact: true }).waitFor().catch(async (error) => {
      const input = await page.evaluate(() => ({ draft: editor().textContent, focus: document.activeElement.id, readiness: chatReadiness() }));
      throw new Error(`Resposta não apareceu: ${JSON.stringify({ chat: await page.locator('#messages').innerText(), requests: backend.requests, input, errors })}`, { cause: error });
    });
    await page.waitForFunction(() => !running(cur()));
    assert.equal(await homeLength.isVisible(), false);
    await page.locator('#pick-model').tap();
    assert.equal(await modelLength.getAttribute('aria-valuetext'), 'Baixo');
    await page.locator('#pick-model').tap();
    await page.locator('#side-btn').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => !!document.activeElement.closest('#side')), false);
    await page.locator('#side-btn').tap();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'side-collapse');
    await page.keyboard.press('Shift+Tab');
    assert(await page.evaluate(() => !!document.activeElement.closest('#side')));
    const guide = page.getByRole('region', { name: 'Primeiros passos' });
    const guideToggle = guide.getByRole('button', { name: /^Primeiros passos/ });
    await guideToggle.tap();
    assert.equal(await guideToggle.getAttribute('aria-expanded'), 'true');
    const readyModel = guide.getByRole('button', { name: /Escolher um modelo.*Concluído/ });
    await readyModel.focus();
    await page.evaluate(() => drawGettingStarted());
    assert(await readyModel.evaluate((button) => document.activeElement === button));
    await guide.getByRole('button', { name: 'Dispensar', exact: true }).tap();
    await guide.waitFor({ state: 'hidden' });
    assert(await page.evaluate(() => store.get('gsHide') && document.activeElement.dataset.view === 'settings'));
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'side-btn');
    console.log('Primeiros passos e configuração inicial em Vue: foco, progresso, reabertura, erro e nova tentativa: ok.');

    for (const width of [320, 390, 640]) {
      await page.setViewportSize({ width, height: 520 });
      await page.locator('#chat-header > #side-btn-host > #side-btn').waitFor();
      const header = await page.evaluate(() => ({
        centers: [$('#side-btn'), ...$$('.head-btns .square-btn:not([hidden])')].map((button) => {
          const rect = button.getBoundingClientRect();
          return rect.top + rect.height / 2;
        }),
        top: $('#chat-header').getBoundingClientRect().top,
        viewportOffset: window.visualViewport?.offsetTop,
        scrollY: window.scrollY,
      }));
      assert(Math.max(...header.centers) - Math.min(...header.centers) <= 1, `${width}px: ${JSON.stringify(header)}`);
      for (const [trigger, menu, item] of [
        ['#conv-menu-btn', '#pop-conv', 'Renomear'],
        ['#export-btn', '#pop-export', 'Salvar como PDF'],
      ]) {
        await page.locator(trigger).tap();
        await page.locator(menu).getByRole('button', { name: item, exact: false }).waitFor();
        assert.equal(await page.locator(trigger).getAttribute('aria-expanded'), 'true');
        const bounds = await page.locator(menu).boundingBox();
        assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width && bounds.y + bounds.height <= 520);
        await page.keyboard.press('Escape');
        await page.locator(menu).waitFor({ state: 'hidden' });
        assert.equal(await page.locator(trigger).getAttribute('aria-expanded'), 'false');
        assert.equal(await page.evaluate(() => `#${document.activeElement.id}`), trigger);
      }
    }

    await page.setViewportSize({ width: 390, height: 740 });
    await page.locator('#conv-menu-btn').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Renomear');
    await page.keyboard.press('Enter');
    await dialog.getByRole('textbox').fill('Conversa no cabeçalho Vue');
    await dialog.getByRole('button', { name: 'Renomear', exact: true }).tap();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#chat-title').innerText(), 'Conversa no cabeçalho Vue');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'conv-menu-btn');

    await page.evaluate(() => { cur().coord = { tasks: [], status: 'done' }; coordTick(); });
    const teamSwitch = page.locator('#coord-seg');
    await teamSwitch.getByRole('button', { name: 'Equipe' }).tap();
    assert.equal(await teamSwitch.getByRole('button', { name: 'Equipe' }).getAttribute('aria-pressed'), 'true');
    await page.locator('#coord-view').waitFor();
    await teamSwitch.getByRole('button', { name: 'Conversa' }).tap();
    await page.locator('#chat-transcript').waitFor();
    await page.evaluate(() => { delete cur().coord; coordTick(); });
    await teamSwitch.waitFor({ state: 'hidden' });

    const composer = page.locator('#composer');
    const compactComposer = await composer.boundingBox();
    await editor.tap();
    await editor.fill('Primeira linha do rascunho\nSegunda linha do rascunho\nTerceira linha do rascunho');
    const expandedComposer = await composer.boundingBox();
    assert(expandedComposer.height - compactComposer.height >= 30);
    await editor.evaluate((el) => {
      const onTransition = (event) => {
        if (event.propertyName !== 'min-height') return;
        el.dataset.testCollapseMotion = 'played';
        el.removeEventListener('transitionrun', onTransition);
      };
      el.addEventListener('transitionrun', onTransition);
    });
    await page.locator('#chat-title').tap();
    await page.locator('#input[data-test-collapse-motion="played"]').waitFor();
    await page.waitForFunction((height) => $('#composer').getBoundingClientRect().height <= height + 1, compactComposer.height);
    await editor.tap();
    assert.match(await editor.innerText(), /Terceira linha do rascunho/);
    assert((await composer.boundingBox()).height >= expandedComposer.height - 1);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await editor.blur();
    assert.equal(await editor.evaluate((el) => el.getAnimations().length), 0);
    assert((await composer.boundingBox()).height <= compactComposer.height + 1);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    console.log('Cabeçalho móvel, bordas dos menus e redução animada do editor com movimento reduzido: ok.');

    await page.locator('.msg-user summary[aria-label="Ações da mensagem"]').tap();
    await page.locator('.msg-user').getByRole('button', { name: 'Editar', exact: true }).tap();
    assert.equal(await editor.innerText(), 'Olá, teste de primeiro envio');
    console.log('Primeiro envio, configuração recomendada e edição móvel: ok.');

    await page.evaluate(() => {
      setEditorText('umaPalavraMuitoLonga'.repeat(12));
      S.info.apis = [{ id: 'teste', name: 'API de teste', ready: true, context: 32768 }];
      S.models.models = [{ id: 'remoto', model: 'remote:teste', name: 'Modelo de teste com nome bem comprido' }];
      cur().modelId = 'remoto';
      renderComposer();
    });
    assert.deepEqual(await page.evaluate(() => {
      const extra = requestExtras({ modelId: 'remoto', think: 'sand', _step: 1 });
      return [extra._think, extra.reasoning_budget_tokens];
    }), ['eco', undefined]);
    await page.locator('#usage-btn').waitFor();
    for (const width of [320, 390, 720, 1366]) {
      await page.setViewportSize({ width, height: 740 });
      await page.evaluate(() => { closeDrawers(); store.set('wsHidden', true); applyLayout(); });
      await page.locator('#toggle-ws').tap();
      const result = await page.evaluate(() => {
        const hit = (selector) => {
          const e = $(selector), r = e.getBoundingClientRect();
          return r.width > 0 && r.right <= innerWidth && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
        };
        return { send: hit('#send'), usage: hit('#usage-btn'), editor: $('#input').scrollWidth <= $('#input').clientWidth };
      });
      assert(Object.values(result).every(Boolean), `${width}px: ${JSON.stringify(result)}`);
    }
    await page.setViewportSize({ width: 390, height: 740 });
    await page.evaluate(() => closeDrawers());
    await page.locator('#chat-title').tap();
    await page.waitForFunction(() => $('#input').offsetHeight === 38);
    const mobileToolbar = await page.evaluate(() => ({
      height: $('#composer').offsetHeight,
      centers: ['#plus-btn', '#pick-model', '#more-btn', '#usage-btn', '#voice-mode-btn', '#send'].map((id) => {
        const rect = $(id).getBoundingClientRect();
        return rect.top + rect.height / 2;
      }),
    }));
    assert(mobileToolbar.height <= 100, JSON.stringify(mobileToolbar));
    assert(Math.max(...mobileToolbar.centers) - Math.min(...mobileToolbar.centers) <= 1, JSON.stringify(mobileToolbar));
    // um ícone só: o painel tem os pedidos por minuto e o contexto
    await page.locator('#usage-btn').tap();
    await page.locator('#pop-usage.open').waitFor();
    await page.locator('#pop-usage .lim-head').waitFor();
    await page.locator('#pop-usage').getByText('Contexto da conversa').first().waitFor();
    await page.locator('#usage-btn').tap();
    console.log('Enviar, ícone de uso (pedidos e contexto) e texto longo de 320 a 1366 px: ok.');

    const usageButton = page.locator('#usage-btn');
    const sendButton = page.locator('#send');
    await page.setViewportSize({ width: 320, height: 740 });
    const reactiveConversation = await page.evaluate(() => {
      closePops();
      setEditorText('');
      const original = cur();
      const other = observeConversation({ id: 'teste-medidores', modelId: 'local-medidores', messages: [] });
      S.convs.push(other);
      S.models.models = [...S.models.models, { id: 'local-medidores', model: 'local.gguf', name: 'Local' },
        { id: 'remoto-medidores', model: 'remote:teste-secundario', name: 'Remoto' }];
      S.info.apis = [...S.info.apis, { id: 'teste-secundario', name: 'API secundária', ready: true, context: 16384 }];
      const run = new AbortController();
      S.runs.set(original.id, run);
      return { id: original.id, context: S.nCtx, compactAt: S.settings.compactAt };
    });
    await sendButton.and(page.getByRole('button', { name: 'Parar (Esc)', exact: true })).waitFor();
    await page.evaluate(() => setEditorText('Rascunho programático'));
    await sendButton.and(page.getByRole('button', { name: /Mandar no próximo passo \(Enter\)/ })).waitFor();
    await page.evaluate(() => {
      setEditorText('');
      S.stoppingRuns.add(S.runs.get(cur().id));
    });
    await sendButton.and(page.getByRole('button', { name: /Parando/ })).waitFor();
    await page.evaluate(() => { S.curId = 'teste-medidores'; });
    await sendButton.and(page.getByRole('button', { name: 'Enviar (Enter)', exact: true })).waitFor();
    // longe dos limites: só o ícone, sem números
    await page.evaluate(() => { S.nCtx = 32768; cur().ctx = { tokens: 8192, n: 0, cut: 0 }; });
    await page.waitForFunction(() => $('#usage-btn').classList.contains('calm') && !$('#usage-btn .usage-item'));
    // passou do ponto de compactar: o contexto aparece ao lado do ícone, na cor do nível
    await page.evaluate(() => { S.settings.compactAt = 20; });
    await page.waitForFunction(() => $('#usage-btn').classList.contains('hi') && $('#usage-btn .usage-item')?.innerText.trim().endsWith('25%'));
    await page.evaluate(() => { cur().modelId = 'remoto-medidores'; });
    // pedidos em 3/20 (longe): só o contexto aparece
    await page.waitForFunction(() => [...document.querySelectorAll('#usage-btn .usage-item')].map((e) => e.innerText.trim().replace(/^.*·\s*/, '')).join('|') === '50%');
    await page.evaluate(() => { $('#toasts').style.visibility = 'hidden'; });
    {
      const shotBox = async (file) => { const b = await page.locator('#composer').boundingBox(); await page.screenshot({ path: file, clip: { x: Math.max(0, b.x - 6), y: b.y - 6, width: Math.min(b.width + 12, page.viewportSize().width), height: b.height + 12 } }); };
      await shotBox('/tmp/uso-perto-celular.png');
      const vw = page.viewportSize();
      await page.setViewportSize({ width: 1366, height: 900 });
      await shotBox('/tmp/uso-perto-pc.png');
      await usageButton.click();
      await page.locator('#pop-usage.open').waitFor();
      await page.waitForTimeout(250);
      const pb = await page.locator('#pop-usage').boundingBox(), cb = await page.locator('#composer').boundingBox();
      await page.screenshot({ path: '/tmp/uso-painel-pc.png', clip: { x: pb.x - 20, y: pb.y - 10, width: pb.width + 40, height: cb.y + cb.height - pb.y + 20 } });
      await usageButton.click();
      await page.setViewportSize(vw);
    }
    await page.evaluate(() => { $('#toasts').style.visibility = ''; });
    await page.evaluate(({ id, context, compactAt }) => {
      S.curId = id;
      S.runs.delete(id);
      S.convs.splice(S.convs.findIndex((c) => c.id === 'teste-medidores'), 1);
      S.models.models = S.models.models.filter((m) => !['local-medidores', 'remoto-medidores'].includes(m.id));
      S.info.apis = S.info.apis.filter((a) => a.id !== 'teste-secundario');
      S.nCtx = context;
      S.settings.compactAt = compactAt;
    }, reactiveConversation);
    await page.waitForFunction(() => !$('#usage-btn .usage-item'));
    assert.equal(await usageButton.isVisible(), true);
    await page.setViewportSize({ width: 390, height: 740 });

    await editor.fill('Confira meu rascunho com o anexo.');
    await page.locator('#plus-btn').tap();
    const chooseAttachment = page.waitForEvent('filechooser');
    await page.locator('#pop-plus').getByRole('button', { name: 'Enviar arquivos' }).tap();
    await (await chooseAttachment).setFiles({ name: 'rascunho.txt', mimeType: 'text/plain', buffer: Buffer.from('Anexo do chat') });
    const draftAttachment = editor.locator('.pill-file:not(.loading)').getByText('rascunho.txt');
    await draftAttachment.waitFor();
    await page.locator('#more-btn').tap();
    assert.equal(await page.locator('#more-btn').getAttribute('aria-expanded'), 'true');
    await page.locator('#bar-more').getByRole('button', { name: /Conectores/ }).tap();
    await page.locator('#pop-mcp.open').getByText('Ferramentas disponíveis ao modelo').waitFor();
    assert.equal(await page.locator('#more-btn').getAttribute('aria-expanded'), 'false');
    await draftAttachment.waitFor();
    assert.match(await editor.innerText(), /Confira meu rascunho/);

    let releaseChatReply;
    pendingReply = new Promise((resolve) => { releaseChatReply = resolve; });
    try {
      await page.evaluate(() => {
        window.sendControl = $('#send');
        window.messageAnimated = false;
        const messages = $('#messages');
        const onStart = (event) => {
          if (event.animationName !== 'studio-enter' || !event.target.matches('.message-entering .bubble')) return;
          window.messageAnimated = true;
          messages.removeEventListener('animationstart', onStart);
        };
        messages.addEventListener('animationstart', onStart);
      });
      await page.locator('#send').tap();
      await page.getByRole('button', { name: 'Parar (Esc)', exact: true }).waitFor();
      await page.waitForFunction(() => window.messageAnimated);
      assert(await page.evaluate(() => window.sendControl === $('#send')));
      assert(await page.evaluate(() => cur().messages.some((m) => m.refs?.some((r) => r.name === 'rascunho.txt'))));
      await page.locator('[data-chat-bubble="user"] .pill-file').getByText('rascunho.txt').waitFor();
      await editor.fill('Esta mensagem fica na fila.');
      await page.getByRole('button', { name: /Mandar no próximo passo/ }).tap();
      // padrão: entra no próximo passo (⚡); Ctrl+Enter (ou a configuração) espera a resposta terminar
      assert(await page.evaluate(() => cur().queue.some((item) => item.content === 'Esta mensagem fica na fila.' && item.now)));
      await editor.fill('Esta espera o fim.');
      await editor.press('Control+Enter');
      assert(await page.evaluate(() => cur().queue.some((item) => item.content === 'Esta espera o fim.' && !item.now)));
      const flipped = await page.evaluate(() => { S.settings.followUp = 'end'; const r = [followUpNow(false), followUpNow(true)]; delete S.settings.followUp; return r; });
      assert.deepEqual(flipped, [false, true]);
    } finally {
      releaseChatReply();
      pendingReply = null;
    }
    await page.waitForFunction(() => !running(cur()) && !cur().queue?.length);
    console.log('Caixa Vue com anexo, conectores e estados de parar e enfileirar: ok.');

    // Segundo plano: a mensagem escrita na tela vai pelo servidor para o executor e entra no próximo passo
    const bgSteer = await page.evaluate(async () => {
      const prevConv = S.curId;
      const c = newConv();
      c.messages.push({ role: 'user', content: 'Tarefa longa', ts: Date.now() });
      c.bg = observeState({ state: 'running', at: Date.now() });
      const sent = [];
      const realApi = window.api;
      window.api = async (path, body) => { if (path === '/api/jobs/answer') { sent.push(body); return {}; } return realApi(path, body); };
      setEditorText('Use a pasta docs também.');
      await send();
      window.api = realApi;
      const qid = c._bgQueue?.[0]?.qid;
      const pendingBefore = bgPending(c).length;
      // no executor: a conversa está rodando, a mensagem entra na fila ⚡ e o próximo passo a usa
      EXEC.running.set(c.id, { job: { id: 'j' }, stopped: false });
      execSay(c.id, sent[0]?.item);
      execSay(c.id, sent[0]?.item); // repetida: não duplica
      const queued = c.queue.filter((it) => it.now).length;
      const urgent = takeUrgent(c);
      for (const it of urgent) c.messages.push({ role: 'user', content: it.content, ts: Date.now(), steer: true, qid: it.qid });
      EXEC.running.delete(c.id);
      // conversa que não está rodando aqui: ignora (a tela manda quando terminar)
      execSay(c.id, { content: 'tarde', qid: 'x' });
      const after = { pending: bgPending(c).length, ignored: !(c.queue || []).some((it) => it.qid === 'x') };
      c.bg = null; c._bgQueue = [];
      S.convs = S.convs.filter((x) => x !== c); S.curId = prevConv; renderChat();
      return { sent: sent.map((b) => ({ say: b.say === c.id, text: b.item?.content, qid: b.item?.qid === qid })), pendingBefore, queued, after, steer: c.messages.at(-1) };
    });
    assert.deepEqual(bgSteer.sent, [{ say: true, text: 'Use a pasta docs também.', qid: true }]);
    assert.equal(bgSteer.pendingBefore, 1);
    assert.equal(bgSteer.queued, 1);
    assert.equal(bgSteer.steer.content, 'Use a pasta docs também.');
    assert.deepEqual(bgSteer.after, { pending: 0, ignored: true });
    console.log('Segundo plano: mensagem da tela entra no próximo passo do executor, sem repetir: ok.');

    // "pare" durante a resposta (subagentes rodando): para agora; com mais pedido, para e manda em seguida
    const halt = await page.evaluate(async () => {
      const prevConv = S.curId;
      const c = newConv();
      c.messages.push({ role: 'user', content: 'Explore', ts: Date.now() });
      const intents = ['pare', 'Cancele os subagentes', 'para tudo', 'cancele os subagentes e leia só o PLANO.md', 'parabéns pelo trabalho', 'O parâmetro está errado'].map(stopIntent);
      const stops = [];
      const realStop = window.stop; window.stop = (cc) => stops.push(cc.id);
      const sent = [];
      const realSubmit = window.submit; window.submit = (cc, item) => sent.push(item.content);
      const ac = new AbortController(); S.runs.set(c.id, ac);
      setEditorText('pare'); await send();
      const onlyQueued = (c.queue || []).length;
      setEditorText('cancele os subagentes e leia só o PLANO.md'); await send();
      const go = c.queue.filter((it) => it.go).map((it) => it.content);
      // a fila mostra Parar e mandar agora enquanto roda
      setEditorText('mais uma'); await send();
      const strip = activeMessageQueue();
      S.runs.delete(c.id);
      nextInQueue(c, true);
      await new Promise((ok) => setTimeout(ok, 10));
      window.stop = realStop; window.submit = realSubmit;
      const left = c.queue.map((it) => it.content);
      S.convs = S.convs.filter((x) => x !== c); S.curId = prevConv; renderChat();
      return { intents, stops: stops.length, onlyQueued, go, stopSend: strip?.stopSend, sent, left, paused: !!c.queuePaused };
    });
    assert.deepEqual(halt.intents, ['only', 'only', 'only', 'send', '', '']);
    assert.equal(halt.stops, 2);
    assert.equal(halt.onlyQueued, 0);
    assert.deepEqual(halt.go, ['cancele os subagentes e leia só o PLANO.md']);
    assert.equal(halt.stopSend, true);
    assert.deepEqual(halt.sent, ['cancele os subagentes e leia só o PLANO.md']);
    assert.deepEqual(halt.left, ['mais uma']);
    assert.equal(halt.paused, false);
    console.log('"Pare" durante a resposta: para na hora, ou para e manda a mensagem em seguida: ok.');

    // Subagentes: ⚡ leitura que roda enquanto o modelo escreve e 🔮 leitura prevista (zona de Testes)
    const subSpec = await page.evaluate(async () => {
      const keep = { advanced: S.settings.advanced, specTools: S.settings.specTools, pasteSpec: S.settings.pasteSpec };
      Object.assign(S.settings, { advanced: true, specTools: true, pasteSpec: true });
      const realStep = window.teamStep, realExec = window.execTool, realApi = window.api;
      const calls = [];
      window.api = async (path, body) => path === '/api/tools' ? { tools: ['search_files', 'read_file', 'list_directory'].map((name) => ({ type: 'function', function: { name, parameters: { type: 'object', properties: {} } } })), meta: {} } : realApi(path, body);
      window.execTool = async (name, a) => { calls.push(name + ' ' + (a.path || a.query || '')); await new Promise((ok) => setTimeout(ok, 30)); return name === 'search_files' ? { content: 'src/a.js\nsrc/b.js', isError: false } : { content: 'conteúdo de ' + a.path, isError: false }; };
      let n = 0; const seenAt = [];
      window.teamStep = async (st, msgs, tools, m) => {
        n++;
        if (n === 1) { m.tool_calls = [{ id: 'c1', function: { name: 'search_files', arguments: '{"query":"orbit"}' } }]; await new Promise((ok) => setTimeout(ok, 300)); seenAt.push(calls.length); }
        else if (n === 2) { await new Promise((ok) => setTimeout(ok, 80)); m.tool_calls = [{ id: 'c2', function: { name: 'read_file', arguments: '{"path":"src/a.js"}' } }]; }
        else m.content = 'Relatório: achei o orbit em src/a.js.';
      };
      const prevConv = S.curId;
      const c = newConv();
      const ac = new AbortController();
      const tctx = { conv: c, groups: ['read'], ws: S.ws.path || 'C:/proj', signal: ac.signal, ctxText: '', mcp: [] };
      const tmsg = {};
      let r;
      try { r = await runExplorerInner({ task: 'Ache o orbit' }, tctx, tmsg, null); }
      finally { window.teamStep = realStep; window.execTool = realExec; window.api = realApi; Object.assign(S.settings, keep); S.convs = S.convs.filter((x) => x !== c); S.curId = prevConv; renderChat(); }
      return { report: r.content, calls, seenAt, steps: tmsg.sub.map((x) => [x.name, x.spec || '']), stats: c._pasteStats };
    });
    assert.match(subSpec.report, /Relatório/);
    assert.deepEqual(subSpec.seenAt, [1], 'o search_files rodou enquanto o modelo ainda escrevia o passo');
    assert.deepEqual(subSpec.steps, [['search_files', true], ['read_file', 'paste']]);
    assert.equal(subSpec.calls.filter((x) => x.startsWith('search_files')).length, 1, 'não roda de novo');
    assert.equal(subSpec.calls.filter((x) => x === 'read_file src/a.js').length, 1, 'a leitura prevista vale pela pedida');
    assert.deepEqual(subSpec.stats, { tried: 2, hit: 1 });
    console.log('Subagentes: ⚡ leitura durante a escrita e 🔮 leitura prevista, sem rodar duas vezes: ok.');

    // Modelo que anuncia e para: gerúndio no fim ("Escrevendo `x`.") e lista de passos aberta recebem um lembrete
    backend.toolsReply = () => ({ tools: [{ type: 'function', function: { name: 'read_file', parameters: { type: 'object', properties: {} } } }], meta: { read_file: { source: 'builtin', mutating: false } } });
    const stopped = await page.evaluate(async () => {
      const intents = [
        'Loader via Unicorn: aplicar relocs REL (238k `R_ARM_RELATIVE`/`ABS32`), resolver imports e stub para o resto. Escrevendo `pc-port/src/main.rs`.',
        'Rodando os testes agora…', 'Pronto: o arquivo foi criado e os testes passaram.', 'Testei tudo e funcionou.',
      ].map(healIntentWithoutAction);
      const prevConv = S.curId;
      const keep = { streamRaw, apis: S.info.apis, models: S.models.models.slice(), approval: S.settings.approval, tools: { ...S.settings.tools } };
      S.info.apis = [{ id: 'A', ready: true, model: 'modelo-a', name: 'API A', context: 128000 }];
      S.models.models.push({ id: 'api_A', model: 'remote:A', name: 'API A' });
      S.settings.approval = 'never'; S.settings.tools.read = true;
      const replies = ['Plano feito. Agora o esqueleto', 'Feito: esqueleto criado e testado.'];
      let n = 0; const notes = [];
      streamRaw = async (msgs, tools, m) => {
        if (!tools?.length) { m.content = 'ok'; return {}; }
        notes.push(msgs.filter((x) => x.role === 'user').at(-1)?.content || '');
        m.content = replies[Math.min(n++, replies.length - 1)]; m.finish = 'stop';
        return {};
      };
      const c = newConv(); c.modelId = 'api_A'; renderChat();
      c.todos = [{ text: 'Plano', status: 'done' }, { text: 'Criar esqueleto Rust', status: 'in_progress' }, { text: 'Build e resumo', status: 'pending' }];
      c.messages.push({ role: 'user', content: 'Faça o port', ts: Date.now() });
      try { await runAgent(c); } finally { streamRaw = keep.streamRaw; S.info.apis = keep.apis; S.models.models = keep.models; S.settings.approval = keep.approval; S.settings.tools = keep.tools; }
      const hidden = c.messages.filter((m) => m.hidden && /lista ainda tem 2 passo/.test(m.content)).length;
      S.convs = S.convs.filter((x) => x !== c); S.curId = prevConv; renderChat();
      return { intents, calls: n, hidden, second: notes[1] || '', msgs: c.messages.map((m) => m.role + ':' + String(m.content || '').slice(0, 40)) };
    });
    backend.toolsReply = null;
    assert.deepEqual(stopped.intents, [true, true, false, false]);
    assert.ok(stopped.calls >= 2, 'o modelo foi chamado de novo depois de parar com a lista aberta: ' + JSON.stringify(stopped));
    assert.ok(stopped.hidden >= 1);
    assert.match(stopped.second, /Criar esqueleto Rust/);
    console.log('Modelo que anuncia e para: gerúndio e lista de passos aberta recebem lembrete: ok.');

    // Juiz das metas: a API escolhida julga primeiro; falhou, a da conversa assume; o aviso diz quem falhou e por quê
    const judge = await page.evaluate(async () => {
      const keep = { streamApi, apis: S.info.apis, models: S.models.models.slice(), roles: S.settings.apiRoles };
      S.info.apis = [{ id: 'E', ready: true, model: 'ember', name: 'Ember' }, { id: 'J', ready: true, model: 'juiz', name: 'Juiz forte' }, { id: 'F', ready: true, model: 'step5', name: 'Step5' }];
      S.models.models.push({ id: 'api_E', model: 'remote:E', name: 'Ember' });
      S.settings.apiRoles = { ...(keep.roles || {}), judge: ['J'], background: 'F' };
      const asked = []; let reply = {};
      streamApi = async (msgs, tools, m, signal, onDelta, extra) => { asked.push(extra._p); m.content = reply[extra._p] ?? ''; return {}; };
      const prevConv = S.curId;
      const c = newConv(); c.modelId = 'api_E';
      const g = { text: 'Port funcionando', round: 0, log: [], status: 'active' }; c.goal = g;
      const out = {};
      try {
        reply = { J: '{"done": false, "reason": "falta o loader", "next": "escrever o loader"}' };
        out.first = { v: await goalJudge(c, g, null), asked: asked.splice(0) };
        reply = { J: '', E: '{"done": true, "reason": "pronto"}' };
        out.fallback = { v: await goalJudge(c, g, null), asked: asked.splice(0) };
        reply = { J: '', E: 'não sei' };
        out.fail = { v: await goalJudge(c, g, null), asked: asked.splice(0) };
        S.settings.apiRoles = { ...(keep.roles || {}) };
        reply = { E: '' };
        out.noRole = { v: await goalJudge(c, g, null), asked: asked.splice(0) };
      } finally { streamApi = keep.streamApi; S.info.apis = keep.apis; S.models.models = keep.models; S.settings.apiRoles = keep.roles; S.convs = S.convs.filter((x) => x !== c); S.curId = prevConv; renderChat(); }
      return out;
    });
    assert.equal(judge.first.v.done, false); assert.deepEqual(judge.first.asked, ['J']);
    assert.equal(judge.fallback.v.done, true); assert.deepEqual(judge.fallback.asked, ['J', 'J', 'E']);
    assert.equal(judge.fail.v.unclear, true); assert.equal(judge.fail.v.why, 'Juiz forte: resposta vazia; Ember: resposta fora do formato');
    assert.deepEqual(judge.fail.asked, ['J', 'J', 'E', 'E']);
    assert.equal(judge.noRole.v.why, 'Ember: resposta vazia', 'sem juiz escolhido: a API da conversa, e não a de fundo (Step5)');
    console.log('Juiz das metas: escolhido primeiro, a conversa assume se ele falhar, e o aviso diz quem falhou: ok.');

    // Agentes reais: conversa-filha em segundo plano, relatório, mensagem depois do fim, cartão com Abrir e entrega à mãe
    backend.toolsReply = () => ({ tools: [{ type: 'function', function: { name: 'read_file', parameters: { type: 'object', properties: {} } } }], meta: { read_file: { source: 'builtin', mutating: false } } });
    const agents = await page.evaluate(async () => {
      const prevConv = S.curId;
      const keep = { streamRaw, api, apis: S.info.apis, models: S.models.models.slice(), approval: S.settings.approval };
      S.info.apis = [{ id: 'A', ready: true, model: 'modelo-a', name: 'API A', context: 128000 }];
      S.models.models.push({ id: 'api_A', model: 'remote:A', name: 'API A' });
      S.settings.approval = 'never';
      // sem executor neste teste: o agente roda nesta página (o mesmo runAgent)
      api = async (path, body) => { if (path === '/api/jobs/start') throw new Error('sem executor'); return keep.api(path, body); };
      let childRuns = 0, parentRuns = 0;
      streamRaw = async (msgs, tools, m) => {
        if (!tools?.length) { m.content = 'ok'; return {}; }
        const first = msgs.find((x) => x.role === 'user')?.content || '';
        if (/Você é um agente criado/.test(String(first))) { childRuns++; await new Promise((ok) => setTimeout(ok, 250)); m.content = childRuns === 1 ? 'Relatório: loader escrito em src/loader.rs, testes passando.' : 'Relatório 2: ajustei o loader como pedido.'; return {}; }
        parentRuns++; m.content = 'Conferi os relatórios dos agentes. Tudo pronto.'; return {};
      };
      const P = newConv(); P.modelId = 'api_A'; P.title = 'Port do jogo';
      P.messages.push({ role: 'user', content: 'Faça o port', ts: Date.now() });
      const ac = new AbortController();
      const tctx = { conv: P, signal: ac.signal };
      const out = {};
      try {
        const t1 = {};
        out.spawn = (await runAgentSpawn(tctx, { task: 'Escreva o loader', name: 'loader', files: ['src/loader.rs'] }, t1)).content;
        const kid = agentConv(t1.agents[0]);
        out.kid = { parent: kid.agentOf.parent === P.id, ws: wsOf(kid) === wsOf(P), state: agentState(kid), files: kid.agentOf.files };
        out.conflict = (await runAgentSpawn(tctx, { task: 'Mexa em src', files: ['src/'] }, {})).content;
        out.grand = (await runAgentSpawn({ conv: kid, signal: ac.signal }, { task: 'neto' }, {})).content;
        // o cartão na mãe: uma linha por agente com Abrir
        P.messages.push({ role: 'assistant', content: '', tool_calls: [{ id: 'ag1', type: 'function', function: { name: 'agent_spawn', arguments: JSON.stringify({ task: 'Escreva o loader', name: 'loader' }) } }] },
          { role: 'tool', tool_call_id: 'ag1', name: 'agent_spawn', status: 'ok', content: out.spawn, agents: [kid.id] });
        renderChat();
        const w = await runAgentWait(tctx, {}, {});
        out.wait = w.content;
        out.delivered = P.agents[0].delivered;
        out.send = (await runAgentSend(tctx, { id: kid.id, message: 'Troque o nome da função para load_so' }, {})).content;
        out.wait2 = (await runAgentWait(tctx, { ids: [kid.id] }, {})).content;
        out.kidMsgs = agentConv(kid.id).messages.filter((m) => m.role === 'user').length;
        out.kidTools = agentConv(kid.id).messages.filter((m) => m.role === 'tool').length;
        saveConvsNow(true);
        const restored = observeConversation(JSON.parse(JSON.stringify(store.get('c-' + P.id))));
        out.resumeNote = agentsNote(restored, ['explore']).includes(kid.id);
        const resumed = {};
        await runAgentSpawn(tctx, { task: 'Revise o loader', name: 'Loader', files: ['src/loader.rs'], wait: true }, resumed);
        out.reused = resumed.agents?.[0] === kid.id && P.agents.length === 1;
        out.limitReview = !!(await runAgentSend(tctx, { id: kid.id, message: 'Mais uma revisão' }, {})).isError;
        out.scope = sameAgentScope(['src/loader.rs'], ['outro.rs']);
        const guard = { lastWrite: 5, lastRun: 6, writes: 1, runFailed: true };
        out.checks = [needsCheck(kid, guard), needsCheck(kid, { ...guard, checkedWrite: 5 }),
          needsCheck(kid, { ...guard, checkedWrite: 5, lastWrite: 7, checkRounds: 1 }),
          needsCheck(kid, { ...guard, checkRounds: 2 })];
        // limite: 4 rodando
        const P2 = { id: 'p2', title: 'x', messages: [], agents: [] };
        for (let i = 0; i < 4; i++) { const c = observeConversation({ id: 'k' + i, title: 'k', messages: [], bg: { state: 'running' }, agentOf: { parent: 'p2', name: 'k' + i, state: 'running' } }); S.convs.push(c); P2.agents.push({ id: c.id, name: 'k' + i }); }
        out.limit = (await runAgentSpawn({ conv: P2, signal: ac.signal }, { task: 'mais um' }, {})).content;
        S.convs = S.convs.filter((c) => !/^k\d$/.test(c.id));
        // sem esperar: quando a mãe está parada e o agente termina, o relatório volta sozinho
        await runAgentSpawn(tctx, { task: 'Rode os testes', name: 'testes' }, {});
        const t0 = Date.now();
        while (Date.now() - t0 < 8000 && !P.messages.some((m) => m.agentReports)) await new Promise((ok) => setTimeout(ok, 200));
        while (Date.now() - t0 < 8000 && running(P)) await new Promise((ok) => setTimeout(ok, 100));
        const rep = P.messages.find((m) => m.agentReports)?.content || '';
        out.auto = { report: /Os agentes que você criou terminaram[\s\S]*## testes \(.+\) — concluído/.test(rep), loaderAgain: /## loader/.test(rep), parentRuns, unseen: S.convs.filter((c) => c.agentOf && c.unseen).length };
        out.kidId = kid.id; out.parentId = P.id;
        // motor único (etapa 1): agent_list com vagas, resultado com campos fixos, vagas configuráveis
        out.list = (await runAgentList(tctx)).content;
        out.listEmpty = (await runAgentList({ conv: newConv() })).content;
        const R = observeConversation({ id: 'res1', title: 'r', agentOf: { parent: 'px', name: 'escritor', state: 'done', report: 'Resposta: escrevi o parser.\nArquivos alterados: src/a.rs\nConferência: cargo test passou.\nPendências:\n- falta o caso de erro\n- revisar nomes' },
          messages: [{ role: 'user', content: 'Escreva o parser' },
            { role: 'assistant', content: '', tool_calls: [{ id: 'w1', type: 'function', function: { name: 'write_file', arguments: JSON.stringify({ path: 'src/a.rs', content: 'x' }) } }, { id: 'w2', type: 'function', function: { name: 'edit_file', arguments: JSON.stringify({ path: 'src/falhou.rs' }) } }] },
            { role: 'tool', tool_call_id: 'w1', status: 'ok', content: 'ok' }, { role: 'tool', tool_call_id: 'w2', status: 'error', isError: true, content: 'erro' },
            { role: 'assistant', content: '', tool_calls: [{ id: 'r1', type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'src/b.rs' }) } }] },
            { role: 'tool', tool_call_id: 'r1', status: 'ok', content: 'b' },
            { role: 'error', limit: true, content: 'Parei depois de 2 passos' }] });
        S.convs.push(R);
        out.result = agentResult(R);
        out.resultText = agentResultText({ id: 'res1', name: 'escritor' }, R);
        out.noPending = agentPending('Resposta: ok\nPendências: nenhuma');
        S.convs = S.convs.filter((c) => c.id !== 'res1');
        const P3 = { id: 'p3', title: 'x', messages: [], agents: [] };
        for (let i = 0; i < 2; i++) { const c = observeConversation({ id: 'm' + i, title: 'm', messages: [], bg: { state: 'running' }, agentOf: { parent: 'p3', name: 'm' + i, state: 'running' } }); S.convs.push(c); P3.agents.push({ id: c.id, name: 'm' + i }); }
        S.settings.agentMax = 2;
        out.limit2 = (await runAgentSpawn({ conv: P3, signal: ac.signal }, { task: 'mais um' }, {})).content;
        out.vagas2 = agentVagas(P3);
        delete S.settings.agentMax;
        out.vagas4 = agentVagas(P3);
        S.convs = S.convs.filter((c) => !/^m\d$/.test(c.id));
        // etapa 2: o perfil não corta passos; só a passagem de vez fixa um teto
        const keepSteps = S.settings.maxSteps; S.settings.maxSteps = 30;
        out.budget = ['assistant', 'specialist', 'autonomous', null].map((p) => agentStepBudget({ id: 'b', messages: [] }, p));
        out.budgetFixed = agentStepBudget({ id: 'b', messages: [], _transferLimit: 6 }, 'assistant');
        S.settings.maxSteps = keepSteps;
        // etapa 3: perfis do motor
        out.badProfile = (await runAgentSpawn(tctx, { task: 'x', profile: 'mágico' }, {})).content;
        const tp = {};
        await runAgentSpawn(tctx, { task: 'Leia o projeto e diga onde fica o loader', name: 'olheiro', profile: 'explorar' }, tp);
        const ol = agentConv(tp.agents[0]);
        out.profile = { profile: ol.agentOf.profile, groups: ol.agentOf.groups, note: /Perfil Explorar: só leia/.test(ol.messages[0].content) };
        await runAgentWait(tctx, { ids: [ol.id] }, {});
        out.profileList = (await runAgentList(tctx)).content;
        // etapa 7: nível de pensamento
        out.olheiroThink = [ol.think, ol.thinkLen];
        const Pm = { id: 'pm', think: 'on', thinkLen: 'max', modelId: 'api_A', messages: [] };
        out.inherit = [agentThinkFor(Pm, null, null), agentThinkFor(Pm, { id: 'api_A' }, null), agentThinkFor(Pm, { id: 'outro' }, null), agentThinkFor(Pm, null, AGENT_PROFILES.revisar), agentThinkFor(Pm, null, AGENT_PROFILES.explorar)];
        out.levels = [{ think: 'off' }, { think: 'eco' }, { think: 'sand' }, { think: 'on', thinkLen: 'short' }, { think: 'on', thinkLen: 'long' }, { think: 'on', thinkLen: 'max' }].map((c) => agentLevelOf({ id: 'l', messages: [], ...c }));
        out.recoverOff = requestExtras({ id: 'r', messages: [], think: 'on', thinkLen: 'med' }, 'off')._think;
        const P4 = newConv(); P4.modelId = 'api_A'; P4.title = 'Subida';
        P4.messages.push({ role: 'user', content: 'Faça', ts: Date.now() });
        const B = observeConversation({ id: 'bump1', title: 'b', workspace: wsOf(P4), projectId: P4.projectId || null, think: 'on', thinkLen: 'med', modelId: 'api_A',
          agentOf: { parent: P4.id, name: 'teimoso', state: 'stopped', ts: Date.now(), report: 'parei' },
          messages: [{ role: 'user', content: 'Tarefa' }, { role: 'assistant', content: 'trabalhando' }, { role: 'error', limit: true, content: 'Parei no limite' }] });
        S.convs.push(B); P4.agents = [{ id: B.id, name: 'teimoso', files: [], ts: Date.now() }];
        out.bump = (await runAgentSend({ conv: P4, signal: ac.signal }, { id: B.id, message: 'continue' }, {})).content;
        out.bumpLevel = [B.think, B.thinkLen, B.agentOf.levelUp?.from, B.agentOf.levelUp?.to];
        await runAgentWait({ conv: P4, signal: ac.signal }, { ids: [B.id] }, {});
        B.messages.push({ role: 'error', limit: true, content: 'Parei de novo' });
        out.bump2 = (await runAgentSend({ conv: P4, signal: ac.signal }, { id: B.id, message: 'continue' }, {})).content;
        out.bump2Level = [B.think, B.thinkLen];
        await runAgentWait({ conv: P4, signal: ac.signal }, { ids: [B.id] }, {});
        S.convs = S.convs.filter((c) => c.id !== P4.id && c.id !== B.id);
        // agent_wait não prende a conversa: com mensagem sua na fila ou numa segunda espera, volta na hora
        const P5 = newConv(); P5.title = 'Espera curta';
        const W = observeConversation({ id: 'wait1', title: 'w', bg: { state: 'running' }, agentOf: { parent: P5.id, name: 'lento', state: 'running', ts: Date.now() }, messages: [{ role: 'user', content: 'Tarefa longa' }] });
        S.convs.push(W); P5.agents = [{ id: W.id, name: 'lento', files: [], ts: Date.now() }];
        P5.queue = [{ id: 'q1', content: 'e aí?' }];
        const w0 = Date.now();
        const tw = { conv: P5, signal: ac.signal };
        out.softWait = { text: (await runAgentWait(tw, {}, {})).content, ms: Date.now() - w0 };
        P5.queue = [];
        const w1 = Date.now();
        out.softWait2 = { text: (await runAgentWait(tw, { timeout: 600 }, {})).content, ms: Date.now() - w1 };
        out.softDelivered = P5.agents[0].delivered || false;
        S.convs = S.convs.filter((c) => c.id !== P5.id && c.id !== W.id);
      } finally { streamRaw = keep.streamRaw; api = keep.api; S.info.apis = keep.apis; S.models.models = keep.models; S.settings.approval = keep.approval; delete S.settings.agentMax; }
      return out;
    });
    backend.toolsReply = null;
    assert.match(agents.spawn, /Agente "loader" criado/);
    assert.deepEqual(agents.kid, { parent: true, ws: true, state: 'running', files: ['src/loader.rs'] });
    assert.match(agents.conflict, /"src\/" já é do agente "loader"/);
    assert.match(agents.grand, /Agentes não criam agentes/);
    assert.match(agents.wait, /## loader \(.+\) — concluído[\s\S]*Relatório: loader escrito/);
    assert.equal(agents.delivered, true);
    assert.match(agents.send, /voltou a trabalhar/);
    assert.match(agents.wait2, /Relatório 2/);
    assert.equal(agents.kidMsgs, 2, 'o agente continuou a mesma conversa');
    assert.equal(agents.kidTools, 0, 'o cartão do agente fica só na mãe');
    assert.equal(agents.resumeNote, true);
    assert.equal(agents.reused, true);
    assert.equal(agents.limitReview, true);
    assert.equal(agents.scope, false);
    assert.deepEqual(agents.checks, [true, false, true, false]);
    assert.match(agents.limit, /Já há 4 agentes rodando/);
    assert.deepEqual(agents.auto, { report: true, loaderAgain: false, parentRuns: 1, unseen: 0 });
    assert.match(agents.list, /^Vagas: 0\/4 em uso\.\n- loader \(.+\) — concluído/);
    assert.match(agents.list, /- testes \(.+\) — concluído[\s\S]*arquivos: nenhum/);
    assert.match(agents.listEmpty, /Vagas: 0\/4 em uso\.\nNenhum agente nesta conversa ainda/);
    assert.deepEqual({ ...agents.result, level: undefined }, { state: 'done', steps: 2, files: ['src/a.rs'], limit: true, pending: 'falta o caso de erro; revisar nomes', level: undefined, looped: false, proof: { missing: true } });
    assert.match(agents.resultText, /^## escritor \(res1\) — concluído · 2 passos · pensamento \S+\nArquivos alterados: src\/a\.rs\nParou no limite de passos[^\n]*\nProva: nenhuma\.[^\n]*\nPendências: falta o caso de erro; revisar nomes\n\nResposta: escrevi o parser/);
    assert.equal(agents.noPending, '');
    assert.match(agents.limit2, /Já há 2 agentes rodando/);
    assert.equal(agents.vagas2, 'Vagas: 2/2 em uso.');
    assert.equal(agents.vagas4, 'Vagas: 2/4 em uso.');
    assert.deepEqual(agents.budget, [{ base: 30, fixed: false }, { base: 30, fixed: false }, { base: 100000, fixed: false }, { base: 30, fixed: false }]);
    assert.deepEqual(agents.budgetFixed, { base: 6, fixed: true });
    assert.match(agents.badProfile, /Perfil "mágico" não existe\. Perfis: explorar, pesquisar, implementar, testar, revisar/);
    assert.deepEqual(agents.profile, { profile: 'explorar', groups: ['read', 'todo', 'history'], note: true });
    assert.match(agents.profileList, /- olheiro \(.+\) \[explorar\] — concluído/);
    assert.deepEqual(agents.olheiroThink, ['eco', 'med'], 'explorar começa no Econômico');
    assert.deepEqual(agents.inherit, [{ think: 'on', thinkLen: 'long' }, { think: 'on', thinkLen: 'long' }, {}, { think: 'on', thinkLen: 'long' }, { think: 'eco', thinkLen: 'med' }]);
    assert.deepEqual(agents.levels, ['off', 'eco', 'eco', 'med', 'high', 'high']);
    assert.equal(agents.recoverOff, 'off', 'laço num agente: a terceira tentativa vai sem pensamento');
    assert.match(agents.bump, /Pensamento: Médio → Alto\./);
    assert.deepEqual(agents.bumpLevel, ['on', 'long', 'med', 'high']);
    assert.doesNotMatch(agents.bump2, /Pensamento:/, 'sobe uma vez só');
    assert.deepEqual(agents.bump2Level, ['on', 'long']);
    assert.ok(agents.softWait.ms < 3000, 'mensagem na fila: a espera termina na hora');
    assert.match(agents.softWait.text, /lento .* — ainda rodando[\s\S]*o relatório chega sozinho[\s\S]*Encerre sua vez agora/);
    assert.ok(agents.softWait2.ms < 3000, 'segunda espera na mesma resposta volta na hora');
    assert.equal(agents.softDelivered, false, 'quem segue rodando é entregue depois, sozinho');
    // cartão: linha do agente com Abrir; Abrir leva à conversa dele (computador e celular)
    for (const vp of [{ width: 1280, height: 800, name: 'desk' }, { width: 390, height: 800, name: 'cel' }]) {
      const vpA = page.viewportSize();
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate((id) => { selectConv(id); renderChat(); }, agents.parentId);
      const loaderHead = page.locator('#messages .agc-head', { hasText: 'loader' }).first();
      if (await loaderHead.getAttribute('aria-expanded') === 'false') await loaderHead.click();
      const card = page.locator('#messages .substep', { hasText: 'loader' }).first();
      await card.scrollIntoViewIfNeeded();
      assert.match(await card.textContent(), /concluído/);
      await page.screenshot({ path: '/tmp/agentes-' + vp.name + '.png' });
      await card.getByRole('button', { name: 'Abrir' }).click();
      assert.equal(await page.evaluate(() => S.curId), agents.kidId);
      await page.waitForFunction(() => !document.querySelector('#messages .substep'));
      await page.waitForTimeout(200);
      await page.screenshot({ path: '/tmp/agente-filho-' + vp.name + '.png' });
      await page.setViewportSize(vpA);
    }
    await page.evaluate((ids) => { S.convs = S.convs.filter((c) => !ids.includes(c.id) && !ids.includes(c.agentOf?.parent)); S.curId = S.convs[0]?.id; renderChat(); }, [agents.parentId]);
    console.log('Agentes reais: conversa-filha, relatório, continuar depois do fim, limite, cartão com Abrir e entrega à mãe: ok.');

    // aba Agentes no painel da direita (motor único, etapa 4)
    const tabConv = await page.evaluate(() => {
      window._wsHiddenBefore = store.get('wsHidden', false);
      const P = newConv(); P.title = 'Aba agentes';
      P.messages.push({ role: 'user', content: 'Adicione login com Google e escreva os testes.', ts: Date.now() }, { role: 'assistant', content: 'São duas frentes: um agente investiga, outro implementa.', ts: Date.now() });
      const mk = (id, name, extra) => {
        const c = observeConversation({ id, title: name, messages: [{ role: 'user', content: 'Tarefa de ' + name }], createdAt: Date.now(), ...extra, agentOf: { parent: P.id, name, ts: Date.now(), ...extra.agentOf } });
        S.convs.push(c); P.agents = [...(P.agents || []), { id, name, files: [], ts: Date.now() }];
      };
      mk('ag-run', 'implementador', { bg: { state: 'running' }, agentOf: { state: 'running', profile: 'implementar' } });
      mk('ag-done', 'pesquisador', { agentOf: { state: 'done', report: 'ok', result: { steps: 3, files: [], limit: false, pending: 'falta a chave OAuth' } } });
      mk('ag-lim', 'testador', { agentOf: { state: 'stopped', result: { steps: 9, files: ['src/a.js'], limit: true, pending: '' } } });
      selectConv(P.id); renderChat();
      if (workspacePanel.inert || workspacePanel.hidden) toggleWs();
      setWsTab('agents');
      return P.id;
    });
    for (const vp of [{ width: 1280, height: 800, name: 'desk' }, { width: 320, height: 740, name: 'cel' }]) {
      const before = page.viewportSize();
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate(() => { if (workspacePanel.inert || workspacePanel.hidden) toggleWs(); setWsTab('agents'); });
      const pane = page.locator('#ws-agents');
      // cada agente é uma linha; os detalhes abrem embaixo pelo botão da linha
      const expand = async (id) => { const b = pane.locator(`[data-agent="${id}"] .ag-more`); if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click(); await pane.locator(`[data-agent="${id}"] .ag-detail`).waitFor(); };
      await pane.locator('.ag-row').first().waitFor();
      assert.deepEqual(await pane.locator('.ag-row').evaluateAll((els) => els.map((e) => e.dataset.agent)), ['ag-run', 'ag-done', 'ag-lim'], 'quem trabalha vem primeiro');
      if (vp.name === 'desk') assert.equal(await pane.locator('.ag-detail').count(), 0, 'as linhas começam fechadas');
      assert.ok((await pane.locator('[data-agent="ag-run"] .ag-line').boundingBox()).height <= 46, 'uma linha só por agente');
      // grupos por atenção: Trabalhando e Parados, sem o grupo vazio de quem espera
      assert.deepEqual(await pane.locator('.ag-group').evaluateAll((els) => els.map((e) => e.dataset.group + ':' + [...e.querySelectorAll('.ag-row')].map((r) => r.dataset.agent).join(','))),
        ['working:ag-run', 'stopped:ag-done,ag-lim']);
      assert.equal(await pane.locator('.ag-search').count(), 0, 'com poucos agentes não há busca');
      assert.match(await pane.locator('.ag-slots').textContent(), /1 de 4 vagas em uso/);
      assert.equal((await page.locator('.ws-tabs button[data-tab="agents"] .wt-badge').textContent()).trim(), '1');
      assert.equal(await page.locator('.ws-tabs button[data-tab="tasks"]').count(), 0, 'sem quadro não há aba Tarefas');
      if (vp.name === 'desk') {
        // alguém pergunta: o agente sobe para "Esperando você" e o número da aba fica laranja
        await page.evaluate(() => { agentConv('ag-run').messages.push({ role: 'tool', name: 'ask', status: 'question', content: '' }); AGENTS_TICK.n++; });
        await pane.locator('.ag-group[data-group="waiting"] [data-agent="ag-run"]').waitFor();
        await pane.locator('[data-agent="ag-run"] .ag-reply').waitFor();
        await page.locator('.ws-tabs button[data-tab="agents"] .wt-badge.warn').waitFor();
        assert.equal((await page.locator('.ws-tabs button[data-tab="agents"] .wt-badge').getAttribute('aria-label')), '1 esperando você');
        await page.waitForFunction(() => document.querySelectorAll('#ws-agents .ag-group').length === 2);
        await page.screenshot({ path: '/tmp/aba-agentes-esperando.png' });
        await page.evaluate(() => { const c = agentConv('ag-run'); c.messages = c.messages.filter((m) => m.status !== 'question'); AGENTS_TICK.n++; });
        await page.locator('.ws-tabs button[data-tab="agents"] .wt-badge.live').waitFor();
        await pane.locator('.ag-group[data-group="working"] [data-agent="ag-run"]').waitFor();
        // a linha que saiu de "Esperando você" termina a animação de saída antes de seguir
        await page.waitForFunction(() => document.querySelectorAll('#ws-agents [data-agent="ag-run"]').length === 1 && !document.querySelector('#ws-agents .ag-group[data-group="waiting"]'));
        // recolher um grupo e abrir de novo
        await page.waitForTimeout(400); // redesenhos já agendados pela mudança de estado acima terminam antes da espia
        await page.evaluate(() => { window.__agRenders = 0; window.__agKeep = renderConvList; renderConvList = (...a) => { window.__agRenders++; return window.__agKeep(...a); }; });
        await pane.locator('.ag-group[data-group="stopped"] .ag-group-head').click();
        await pane.locator('[data-agent="ag-done"]').waitFor({ state: 'detached' });
        assert.equal(await pane.locator('.ag-group[data-group="stopped"] .ag-group-head').getAttribute('aria-expanded'), 'false');
        await pane.locator('.ag-group[data-group="stopped"] .ag-group-head').click();
        await pane.locator('[data-agent="ag-done"]').waitFor();
        assert.equal(await page.evaluate(() => { renderConvList = window.__agKeep; return window.__agRenders; }), 0, 'recolher e abrir um grupo não redesenha a lista de conversas');
      }
      assert.match(await pane.locator('[data-agent="ag-done"]').textContent(), /Pendências: falta a chave OAuth/);
      assert.doesNotMatch(await pane.locator('[data-agent="ag-run"] .ag-text').textContent(), /^implementar/, 'a linha mostra só o que o agente faz');
      await expand('ag-run');
      assert.match(await pane.locator('[data-agent="ag-run"] .ag-meta-line').textContent(), /^implementar/, 'o perfil fica nos detalhes');
      await expand('ag-done');
      await pane.locator('[data-agent="ag-done"] .ag-level select').selectOption('high');
      assert.deepEqual(await page.evaluate(() => { const c = agentConv('ag-done'); return [c.think, c.thinkLen]; }), ['on', 'long'], 'o nível escolhido na aba vale para o agente');
      assert.equal(await pane.locator('[data-agent="ag-done"] .ag-level select').inputValue(), 'high');
      await expand('ag-lim');
      await pane.locator('[data-agent="ag-lim"]').getByRole('button', { name: 'Continuar' }).waitFor();
      await expand('ag-run');
      await pane.locator('[data-agent="ag-run"]').getByRole('button', { name: 'Mandar recado' }).click();
      await pane.locator('[data-agent="ag-run"] .ag-draft input').waitFor();
      assert.equal(await page.evaluate(() => document.activeElement?.closest('.ag-draft') !== null), true, 'o recado abre com foco');
      await page.keyboard.press('Escape');
      await pane.locator('.ag-draft').waitFor({ state: 'detached' });
      assert.equal(await page.evaluate(() => workspacePanel.hidden), false, 'Esc no recado não fecha o painel');
      await pane.evaluate((el) => { el.scrollTop = 0; });
      await page.screenshot({ path: '/tmp/aba-agentes-' + vp.name + '.png' });
      await pane.getByRole('button', { name: 'Meta' }).click();
      await pane.locator('.ag-form').waitFor();
      await page.waitForTimeout(350);
      assert.equal(await pane.locator('.ag-leader').count(), 3);
      assert.equal(await pane.locator('.ag-leader input[value="strong"]').isDisabled(), true, 'sem API de orquestrador, Modelo forte fica desligado');
      await page.screenshot({ path: '/tmp/aba-agentes-meta-' + vp.name + '.png' });
      await pane.getByRole('button', { name: 'Equipe' }).click();
      await pane.getByText('O quadro aparece aqui quando o Llama dividir o próximo pedido.').waitFor();
      await pane.getByRole('button', { name: 'Ajuda' }).click();
      await pane.locator('.ag-row').first().waitFor();
      if (vp.width < 400) {
        const w = await pane.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
        assert.ok(w.scroll <= w.client + 1, 'a aba cabe em 320 px sem rolagem lateral');
      }
      await page.setViewportSize(before);
    }

    // árvore no chat: agentes chamados em seguida ficam sob "Chamou N agentes", com o estado de cada um
    const treeConv = await page.evaluate(() => {
      const P = newConv(); P.title = 'Árvore';
      const names = ['investiga-perf', 'investiga-combate', 'investiga-ui'];
      P.messages.push({ role: 'user', content: 'Investigue o projeto.', ts: Date.now() });
      P.messages.push({ role: 'assistant', content: '', ts: Date.now(), tool_calls: names.map((n, i) => ({ id: 'tr' + i, type: 'function', function: { name: 'agent_spawn', arguments: JSON.stringify({ task: 'Investigar', agent: n }) } })) });
      names.forEach((n, i) => {
        const id = 'tree-' + i, state = i === 1 ? 'done' : 'running';
        const msgs = [{ role: 'user', content: 'Investigar ' + n }];
        if (i === 2) msgs.push({ role: 'tool', name: 'ask', status: 'question', content: '' });
        S.convs.push(observeConversation({ id, title: n, messages: msgs, createdAt: Date.now(), bg: state === 'running' ? { state: 'running' } : undefined,
          agentOf: { parent: P.id, name: n, ts: Date.now(), state, ...(state === 'done' ? { report: 'ok', result: { steps: 2, files: [], limit: false, pending: '' } } : {}) } }));
        P.agents = [...(P.agents || []), { id, name: n, files: [], ts: Date.now() }];
        P.messages.push({ role: 'tool', tool_call_id: 'tr' + i, name: 'agent_spawn', status: 'ok', content: 'ok', agents: [id], ts: Date.now() });
      });
      P.messages.push({ role: 'assistant', content: 'Três agentes investigando.', ts: Date.now() });
      selectConv(P.id); renderChat();
      return P.id;
    });
    const tree = page.locator('#messages .agent-tree').first();
    await tree.waitFor();
    assert.equal((await tree.locator('.at-head').textContent()).trim(), 'Chamou 3 agentes');
    assert.equal(await tree.locator('.agc.single').count(), 3);
    assert.equal(await tree.locator('.tl-node:visible').count(), 0, 'na árvore o ícone de ferramenta dá lugar ao do estado');
    assert.equal(await tree.locator('.single-icon.s-ok').count(), 1, 'quem terminou mostra o visto');
    await tree.locator('.single-ask').waitFor();
    await page.screenshot({ path: '/tmp/arvore-chat.png' });
    await page.evaluate((id) => { S.convs = S.convs.filter((c) => c.id !== id && c.agentOf?.parent !== id); S.curId = S.convs[0]?.id; renderChat(); }, treeConv);
    await page.evaluate((id) => {
      S.convs = S.convs.filter((c) => c.id !== id && c.agentOf?.parent !== id); S.curId = S.convs[0]?.id; setWsTab('files');
      if (S.wsDrawer) closeDrawers();
      store.set('wsHidden', window._wsHiddenBefore); applyLayout(); renderChat();
    }, tabConv);
    console.log('Aba Agentes: lista viva, vagas, recado, continuar, modos Ajuda, Equipe e Meta, computador e 320 px: ok.');

    // Prova do agente (ideia 1): o último run_command depois da última mudança vira prova; sem ele, "sem prova"
    const proof = await page.evaluate(() => {
      const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
      const conv = (profile, steps) => {
        const messages = [{ role: 'user', content: 'faça' }];
        steps.forEach(([name, args, out, err], i) => {
          messages.push({ role: 'assistant', content: '', tool_calls: [call('c' + i, name, args)] });
          messages.push({ role: 'tool', tool_call_id: 'c' + i, name, content: out, ...(err ? { isError: true } : {}) });
        });
        messages.push({ role: 'assistant', content: 'Resposta: feito.' });
        return { id: 'x', messages, agentOf: { profile, state: 'done' } };
      };
      const w = ['write_file', { path: 'src/a.js', content: '1' }, 'ok'];
      const ok = ['run_command', { command: 'npm test' }, '[código de saída 0 em 1.2s, pasta x]\n12 passing'];
      const bad = ['run_command', { command: 'npm test' }, '[código de saída 1 em 1.2s, pasta x]\n1 failing', true];
      const bg = ['run_command', { command: 'npm run dev', background: true }, 'job 1'];
      const nav = ['browser_navigate', { url: 'http://localhost:5173' }, 'Jogo\n[3] botão Jogar\n[4] campo Nome'];
      const click = ['browser_click', { id: 3 }, 'Cliquei em [3].'];
      const press = ['browser_press', { key: 'Space' }, 'Tecla Space enviada.'];
      const shot = ['browser_screenshot', {}, 'Captura salva em C:\\p\\capturas\\navegador-1.jpg'];
      const shots = ['browser_screenshot', { count: 2 }, '2 capturas salvas (nenhuma foi analisada ainda):\n- C:\\p\\capturas\\seq-1.jpg (0 ms)\n- C:\\p\\capturas\\seq-2.jpg (1000 ms)\n\nPara ver'];
      return {
        ok: agentResult(conv('implementar', [w, ok])).proof,
        stale: agentResult(conv('implementar', [ok, w])).proof,
        bad: agentResult(conv('', [w, bad])).proof.test.ok,
        bg: agentResult(conv('', [w, bg])).proof,
        explorar: agentResult(conv('explorar', [w])).proof,
        nothing: agentResult(conv('', [ok])).proof?.test?.ok,
        text: agentResultText({ id: 'x', name: 'fisica' }, conv('implementar', [w, ok])),
        missingText: agentResultText({ id: 'x', name: 'fisica' }, conv('implementar', [w])),
        browser: agentResult(conv('implementar', [w, nav, click, shot, press, shots])).proof,
        browserStale: agentResult(conv('implementar', [nav, shot, w])).proof,
        browserText: agentResultText({ id: 'x', name: 'fisica' }, conv('implementar', [w, nav, click, shot])),
        short: [agentCmdShort('npm test'), agentCmdShort("foreach ($t in 'fisica','nivel') { node --test tests/$t.test.mjs }"), agentCmdShort('npm test && npm run lint -- --max-warnings 0 --fix')],
        // pedido de prova automático: mudou sem prova, ou mudou algo de tela sem capturas
        ask: (() => {
          const mk = (profile, steps, ask) => { const c = conv(profile, steps); c.messages[0].content = ask; c.agentOf.parent = 'none'; return c; };
          const css = ['write_file', { path: 'src/style.css', content: 'a' }, 'ok'];
          const need = (c) => agentNeedsProofAsk(c, agentResult(c));
          const asked = mk('implementar', [w, ok], 'jogo'); asked.agentOf.proofAsked = true;
          return {
            missing: need(mk('implementar', [w], 'faça o parser')),
            testOk: need(mk('implementar', [w, ok], 'faça o parser')),
            game: need(mk('implementar', [w, ok], 'faça o pulo do personagem no jogo')),
            css: need(mk('', [css, ok], 'arrume')),
            shots: need(mk('implementar', [w, ok, nav, shot], 'faça o pulo do personagem no jogo')),
            explorar: need(mk('explorar', [w], 'jogo')),
            asked: need(asked),
            text: agentProofAsk(mk('implementar', [w, ok], 'faça o pulo do personagem no jogo')),
          };
        })(),
        // resultado guardado antes da prova existir: calcula de novo
        old: (() => { const c = conv('implementar', [w, ok]); c.agentOf.result = { steps: 2, files: ['src/a.js'], limit: false, pending: '' }; return agentResultOf(c).proof?.test?.ok; })(),
      };
    });
    assert.deepEqual(proof.ok, { test: { cmd: 'npm test', ok: true, code: '0', out: '12 passing' } });
    assert.deepEqual(proof.stale, { missing: true }, 'mudou depois do teste: a prova não vale');
    assert.equal(proof.bad, false);
    assert.deepEqual(proof.bg, { missing: true }, 'comando em segundo plano não é prova');
    assert.equal(proof.explorar, null, 'perfis que não alteram não precisam de prova');
    assert.equal(proof.nothing, true, 'sem mudanças, um teste rodado conta como prova');
    assert.match(proof.text, /Prova: `npm test` passou \(código 0\)/);
    assert.match(proof.missingText, /Prova: nenhuma\./);
    assert.deepEqual(proof.browser.steps.map((s) => s.text), ['Abriu http://localhost:5173', 'Clicou em botão Jogar', 'Apertou Space']);
    assert.deepEqual(proof.browser.shots.map((s) => [s.path, s.step]), [['C:\\p\\capturas\\navegador-1.jpg', 'Clicou em botão Jogar'], ['C:\\p\\capturas\\seq-1.jpg', 'Apertou Space'], ['C:\\p\\capturas\\seq-2.jpg', 'Apertou Space']]);
    assert.equal(proof.browser.test, undefined);
    assert.deepEqual(proof.browserStale, { missing: true }, 'capturas antes da mudança não provam nada');
    assert.match(proof.browserText, /Capturas da prova: C:\\p\\capturas\\navegador-1\.jpg \(Clicou em botão Jogar\)/);
    assert.deepEqual(proof.short, ['npm test', 'o teste', 'o teste'], 'laço e comando comprido viram "o teste" no selo');
    assert.deepEqual({ ...proof.ask, text: undefined }, { missing: true, testOk: false, game: true, css: true, shots: false, explorar: false, asked: false, text: undefined });
    assert.match(proof.ask.text, /Mostre que funciona[\s\S]*browser_navigate[\s\S]*browser_screenshot/);
    assert.equal(proof.old, true, 'resultado antigo, sem o campo da prova, mostra a prova');
    const proofConv = await page.evaluate(() => {
      window._wsHiddenBefore = store.get('wsHidden', false);
      const P = newConv(); P.title = 'Prova dos agentes';
      P.messages.push({ role: 'user', content: 'Faça o pulo e o deslizar.', ts: Date.now() },
        { role: 'assistant', content: '', tool_calls: [{ id: 'sp1', type: 'function', function: { name: 'agent_spawn', arguments: '{}' } }], ts: Date.now() },
        { role: 'tool', tool_call_id: 'sp1', name: 'agent_spawn', content: 'ok', agents: ['pv-ok', 'pv-miss'], ts: Date.now() },
        { role: 'assistant', content: 'Os dois terminaram.', ts: Date.now() });
      const mk = (id, name, proof) => {
        S.convs.push(observeConversation({ id, title: name, messages: [{ role: 'user', content: 'Tarefa de ' + name }, { role: 'assistant', content: 'Resposta: feito.' }], createdAt: Date.now(),
          agentOf: { parent: P.id, name, ts: Date.now() - 5000, finished: Date.now(), state: 'done', report: 'feito', profile: 'implementar', result: { steps: 4, files: ['src/fisica.js'], limit: false, pending: '', proof } } }));
        P.agents = [...(P.agents || []), { id, name, files: [], ts: Date.now(), delivered: true }];
      };
      const draw = (y) => { const cv = document.createElement('canvas'); cv.width = 480; cv.height = 300; const g = cv.getContext('2d');
        g.fillStyle = '#1d2433'; g.fillRect(0, 0, 480, 300); g.fillStyle = '#39445c'; g.fillRect(0, 230, 480, 70); g.fillStyle = '#51d6ac'; g.fillRect(220, y, 36, 52); return cv.toDataURL('image/png'); };
      S.imgData.set('capturas/pulo-1.png', draw(178)); S.imgData.set('capturas/pulo-2.png', draw(90));
      mk('pv-ok', 'fisica', { test: { cmd: 'npm test', ok: true, code: '0', out: '12 passing' },
        steps: [{ text: 'Abriu index.html', at: 0 }, { text: 'Apertou Space', at: 5 }],
        shots: [{ path: 'capturas/pulo-1.png', step: 'Abriu index.html', at: 1 }, { path: 'capturas/pulo-2.png', step: 'Apertou Space', at: 5 }] });
      mk('pv-miss', 'nivel', { missing: true });
      agentConv('pv-ok').todos = [{ text: 'Física do pulo', status: 'completed' }, { text: 'Adicionar som ao pular', status: 'pending' }];
      window._proofSent = [];
      window._runAgentSendBefore = runAgentSend;
      window._apiBefore = api;
      window.api = (path, body, ...rest) => {
        if (path === '/api/checkpoints' && body?.conv === 'pv-ok') return Promise.resolve({ ck1: { path: 'C:\\proj\\src\\fisica.js', at: '2026-12-15T10:00:00' } });
        if (path === '/api/checkpoints/diff' && body?.conv === 'pv-ok') return Promise.resolve({ before: { text: 'export function pular(p) {\n  p.vy = -18;\n}\n' }, after: { text: 'export function pular(p) {\n  if (!p.noChao) return;\n  p.vy = -FORCA_PULO;\n  p.noChao = false;\n}\n' } });
        return window._apiBefore(path, body, ...rest);
      };
      window.runAgentSend = async (tctx, args) => { window._proofSent.push(args); return { content: 'ok' }; };
      selectConv(P.id); renderChat();
      return P.id;
    });
    for (const vp of [{ width: 1280, height: 800, name: 'desk' }, { width: 320, height: 740, name: 'cel' }]) {
      const before = page.viewportSize();
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate(() => { if (S.wsDrawer) closeDrawers(); renderChat(); });
      await page.waitForTimeout(400);
      const head = page.locator('#messages .agc-head').first();
      await head.waitFor();
      if (await head.getAttribute('aria-expanded') === 'false') await head.click();
      // o cartão do resultado (como no esboço): gravação, selo, passos, arquivos e pendências; sem prova, a faixa âmbar
      const card = page.locator('#messages .pc');
      await card.waitFor();
      assert.equal((await card.locator('.pc-chip').textContent()).trim(), 'npm test passou');
      assert.match(await card.locator('.pc-src').textContent(), /gravado no navegador do studio/);
      assert.deepEqual(await card.locator('.pc-steps li').allTextContents(), ['Abriu index.html', 'Apertou Space']);
      assert.match(await card.locator('.pc-rows').textContent(), /Arquivosfisica\.jsPendênciasnenhuma/);
      const miss = page.locator('#messages .pc-miss');
      assert.match(await miss.textContent(), /nivel terminou sem prova/);
      await miss.getByRole('button', { name: 'Pedir prova' }).waitFor();
      await card.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await page.screenshot({ path: '/tmp/prova-chat-' + vp.name + '.png' });
      // a miniatura abre a prova: capturas com os passos, setas trocam, Teste e Mudanças, Esc fecha
      await card.locator('.proof-thumb img').waitFor();
      await card.locator('.proof-thumb').click();
      const pv = page.getByRole('dialog', { name: 'Prova · fisica' });
      await pv.locator('.pv-frame img').waitFor();
      assert.match(await pv.locator('.pv-cap').textContent(), /Captura 1 de 2 · Abriu index\.html/);
      assert.equal(await pv.locator('.pv-steps button.on').textContent(), '0:00Abriu index.html');
      await page.keyboard.press('ArrowRight');
      await pv.locator('.pv-cap', { hasText: 'Captura 2 de 2' }).waitFor();
      await page.waitForTimeout(300);
      await page.screenshot({ path: '/tmp/prova-viewer-' + vp.name + '.png' });
      // marcador: tocar na captura marca o ponto e abre o comentário (no celular, uma folha que sobe)
      const pic = pv.locator('.pv-pic img');
      const pb = await pic.boundingBox();
      await page.mouse.click(pb.x + pb.width * 0.6, pb.y + pb.height * 0.3);
      await pv.locator('.pv-pin-draft textarea').waitFor();
      assert.equal(await page.evaluate(() => document.activeElement?.closest('.pv-pin-draft') !== null), true, 'o comentário do ponto abre com foco');
      await pv.locator('.pv-pin-draft textarea').fill('O pulo está alto demais, deixe uns 30% menor.');
      await page.waitForTimeout(250);
      await page.screenshot({ path: '/tmp/prova-pino-draft-' + vp.name + '.png' });
      await page.keyboard.press('Enter');
      await pv.locator('.pv-pin:not(.draft)', { hasText: '1' }).waitFor();
      await page.waitForTimeout(300);
      const pinBox = await pv.locator('.pv-pin:not(.draft)').boundingBox();
      const pb2 = await pic.boundingBox();
      if (vp.width > 400) assert.ok(Math.abs(pb2.y - pb.y) < 1, 'a imagem não pula quando a fila aparece');
      assert.ok(Math.abs(pinBox.x - (pb2.x + pb2.width * 0.6)) < 3 && Math.abs(pinBox.y + pinBox.height - (pb2.y + pb2.height * 0.3)) < 3, 'o marcador fica no ponto tocado');
      await pv.locator('.pv-pins li', { hasText: 'O pulo está alto demais' }).waitFor();
      await pv.locator('.pv-queue', { hasText: '1 comentário pronto' }).waitFor();
      await page.waitForTimeout(250);
      await page.screenshot({ path: '/tmp/prova-pino-' + vp.name + '.png' });
      await page.keyboard.press('ArrowLeft');
      await pv.locator('.pv-cap', { hasText: 'Captura 1 de 2' }).waitFor();
      await pv.locator('.pv-pin').first().waitFor({ state: 'detached' }); // o marcador é só da captura em que foi feito
      await pv.locator('.pv-pic img').waitFor();
      assert.equal(await pv.locator('.pv-pin').count(), 0);
      await pv.locator('.pv-pins li').getByRole('button').first().click();
      await pv.locator('.pv-cap', { hasText: 'Captura 2 de 2' }).waitFor();
      await pv.getByRole('tab', { name: 'Teste' }).click();
      await pv.locator('.pv-cmd', { hasText: 'npm test' }).waitFor();
      assert.match(await pv.locator('.pv-out').textContent(), /12 passing/);
      // comentários (ideia 4): uma linha das mudanças e um item do plano vão juntos ao agente
      await pv.getByRole('tab', { name: 'Mudanças' }).click();
      const line = pv.locator('.pv-line', { hasText: 'p.vy = -FORCA_PULO;' });
      await line.waitFor();
      assert.match(await pv.locator('.pv-pm').textContent(), /\+3\s+−1/);
      await line.click();
      await pv.locator('.pv-draft textarea').fill('FORCA_PULO deve vir das configurações do jogo.');
      await page.keyboard.press('Enter');
      await pv.locator('.pv-cm', { hasText: 'FORCA_PULO deve vir' }).waitFor();
      await pv.locator('.pv-queue', { hasText: '2 comentários prontos' }).waitFor();
      await pv.getByRole('tab', { name: 'Plano' }).click();
      await pv.locator('.pv-todo', { hasText: 'Adicionar som' }).getByRole('button', { name: 'Comentar' }).click();
      await pv.locator('.pv-draft textarea').fill('Pule isso por agora, sem áudio.');
      await pv.locator('.pv-draft').getByRole('button', { name: 'Guardar' }).click();
      await pv.locator('.pv-cm', { hasText: 'Pule isso' }).waitFor();
      await pv.locator('.pv-queue', { hasText: '3 comentários prontos' }).waitFor();
      await page.waitForTimeout(250);
      await page.screenshot({ path: '/tmp/prova-comentarios-' + vp.name + '.png' });
      await pv.getByRole('tab', { name: 'Mudanças' }).click();
      await pv.locator('.pv-cm', { hasText: 'FORCA_PULO deve vir' }).waitFor();
      await page.waitForTimeout(250);
      await page.screenshot({ path: '/tmp/prova-mudancas-' + vp.name + '.png' });
      if (vp.width < 400) {
        const box = await pv.boundingBox();
        assert.ok(box.width <= 320 && box.x >= 0, 'a prova ocupa a tela no celular');
        const sw = await pv.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
        assert.ok(sw, 'sem rolagem lateral no celular');
      }
      const sentBefore = await page.evaluate(() => window._proofSent.length);
      await pv.getByRole('button', { name: 'Enviar ao agente fisica' }).click();
      await pv.waitFor({ state: 'detached' });
      const msg = await page.evaluate((n) => window._proofSent[n], sentBefore);
      assert.equal(msg.id, 'pv-ok');
      assert.match(msg.message, /^Comentários sobre o seu trabalho\.[^\n]*\n1\. Na captura 2 \(0:05 · Apertou Space, arquivo capturas\/pulo-2\.png\), no ponto a (59\.\d|60(\.\d)?)% da largura e (29\.\d|30(\.\d)?)% da altura: O pulo está alto demais, deixe uns 30% menor\.\n2\. Em src\/fisica\.js, linha 3 \(`p\.vy = -FORCA_PULO;`\): FORCA_PULO deve vir das configurações do jogo\.\n3\. No plano, "Adicionar som ao pular": Pule isso por agora, sem áudio\.\nPara ver os pontos marcados, abra as capturas com analyze_image\.$/);
      assert.equal(await page.evaluate(() => agentConv('pv-ok').agentOf.comments.length), 0, 'a fila esvazia ao enviar');
      await page.evaluate(() => { if (workspacePanel.inert || workspacePanel.hidden) toggleWs(); setWsTab('agents'); });
      const pane = page.locator('#ws-agents');
      await pane.locator('[data-agent="pv-ok"] .ag-chip.p-ok').waitFor();
      for (const id of ['pv-ok', 'pv-miss']) { const b = pane.locator(`[data-agent="${id}"] .ag-more`); if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click(); }
      await pane.locator('[data-agent="pv-ok"] .ag-proof').waitFor();
      assert.equal((await pane.locator('[data-agent="pv-ok"] .ag-proof').textContent()).trim(), 'npm test passou');
      assert.match(await pane.locator('[data-agent="pv-miss"] .ag-result.miss').textContent(), /sem prova/);
      // a prova no painel (como no esboço): gravação, selo, origem, passos e Ver a prova
      const res = pane.locator('[data-agent="pv-ok"] .ag-result');
      await res.locator('.proof-thumb img').waitFor();
      assert.match(await res.locator('.ag-src').textContent(), /gravado no navegador do studio/);
      assert.deepEqual(await res.locator('.ag-steps li').allTextContents(), ['Abriu index.html', 'Apertou Space']);
      await res.locator('.ag-link', { hasText: 'Ver a prova' }).waitFor();
      await page.waitForTimeout(400);
      await page.screenshot({ path: '/tmp/prova-aba-' + vp.name + '.png' });
      await pane.locator('[data-agent="pv-miss"]').getByRole('button', { name: 'Pedir prova' }).click();
      await page.waitForFunction(() => window._proofSent.length > 0);
      if (vp.width < 400) {
        const wd = await pane.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
        assert.ok(wd.scroll <= wd.client + 1, 'a prova cabe em 320 px');
        await page.evaluate(() => { if (S.wsDrawer) closeDrawers(); });
      }
      await page.setViewportSize(before);
    }
    const sent = await page.evaluate(() => window._proofSent);
    assert.equal(sent.find((x) => x.id === 'pv-miss')?.id, 'pv-miss');
    assert.match(sent.find((x) => x.id === 'pv-miss').message, /Mostre que funciona: rode agora/);
    await page.evaluate((id) => {
      window.runAgentSend = window._runAgentSendBefore;
      window.api = window._apiBefore;
      S.convs = S.convs.filter((c) => c.id !== id && c.agentOf?.parent !== id); S.curId = S.convs[0]?.id; setWsTab('files');
      if (S.wsDrawer) closeDrawers();
      store.set('wsHidden', window._wsHiddenBefore); applyLayout(); renderChat();
    }, proofConv);
    console.log('Prova do agente: teste depois da última mudança, sem prova, Pedir prova, cartão e aba, computador e 320 px: ok.');

    // Prova dentro do agente: mudou arquivos e vai encerrar sem prova -> o studio pede uma vez, com o navegador
    // quando é de tela (vale para agent_wait, Equipe e Orquestrador, que não passam pela entrega automática)
    backend.toolsReply = () => ({ tools: ['read_file', 'write_file', 'run_command', 'browser_navigate', 'browser_screenshot'].map((name) => ({ type: 'function', function: { name, parameters: { type: 'object', properties: {} } } })), meta: { read_file: { source: 'builtin', mutating: false }, write_file: { source: 'builtin', mutating: true }, run_command: { source: 'builtin', mutating: true }, browser_navigate: { source: 'builtin', mutating: false }, browser_screenshot: { source: 'builtin', mutating: false } } });
    const inAgent = await page.evaluate(async () => {
      const prevConv = S.curId;
      const keep = { streamRaw, apis: S.info.apis, models: S.models.models.slice(), approval: S.settings.approval, tools: { ...S.settings.tools } };
      S.info.apis = [{ id: 'A', ready: true, model: 'modelo-a', name: 'API A', context: 128000 }];
      S.models.models.push({ id: 'api_A', model: 'remote:A', name: 'API A' });
      S.settings.approval = 'never'; Object.assign(S.settings.tools, { read: true, write: true, shell: true, browser: true });
      const report = '## Relatório\n- O que fiz: o pulo do personagem.\n- Arquivos alterados: src/fisica.js\n- O que falta: nada.';
      const run = async (profile, extra, ask) => {
        const notes = [];
        streamRaw = async (msgs, tools, m) => {
          if (!tools?.length) { m.content = 'ok'; return {}; }
          notes.push(String(msgs.filter((x) => x.role === 'user').at(-1)?.content || ''));
          m.content = report; m.finish = 'stop';
          return {};
        };
        const P = newConv(); P.title = 'Mãe';
        const c = newConv(); c.modelId = 'api_A';
        c.agentOf = { parent: P.id, name: 'pulo', profile, state: 'running', ts: Date.now() };
        const call = (id, name, args) => ({ role: 'assistant', content: '', tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
        c.messages.push({ role: 'user', content: ask, ts: Date.now() }, call('w1', 'write_file', { path: 'src/fisica.js', content: 'x' }), { role: 'tool', tool_call_id: 'w1', name: 'write_file', status: 'ok', content: 'ok' }, ...extra(call));
        await runAgent(c);
        const asked = c.messages.filter((m) => m.hidden && /mostre que funciona/.test(m.content));
        S.convs = S.convs.filter((x) => x !== c && x !== P);
        return { notes: asked.length, text: asked[0]?.content || '', flag: !!c.agentOf.proofAsked };
      };
      const tested = (call) => [call('r1', 'run_command', { command: 'npm test' }), { role: 'tool', tool_call_id: 'r1', name: 'run_command', status: 'ok', content: '[código de saída 0 em 1s, pasta x]\nok' }];
      const shot = (call) => [...tested(call), call('n1', 'browser_navigate', { url: 'http://localhost:5173' }), { role: 'tool', tool_call_id: 'n1', name: 'browser_navigate', status: 'ok', content: 'Jogo' }, call('s1', 'browser_screenshot', {}), { role: 'tool', tool_call_id: 's1', name: 'browser_screenshot', status: 'ok', content: 'Captura salva em C:\\p\\capturas\\n.jpg' }];
      const out = {};
      try {
        out.game = await run('implementar', () => [], 'Faça o pulo do personagem no jogo');
        out.testedGame = await run('implementar', tested, 'Faça o pulo do personagem no jogo');
        out.parser = await run('', () => [], 'Arrume o parser de datas');
        out.done = await run('implementar', shot, 'Faça o pulo do personagem no jogo');
        out.explorar = await run('explorar', () => [], 'Faça o pulo do personagem no jogo');
      } finally { streamRaw = keep.streamRaw; S.info.apis = keep.apis; S.models.models = keep.models; S.settings.approval = keep.approval; S.settings.tools = keep.tools; S.curId = prevConv; renderChat(); }
      return out;
    });
    backend.toolsReply = null;
    assert.equal(inAgent.game.notes, 1, 'pede uma vez só');
    assert.match(inAgent.game.text, /run_command[\s\S]*browser_navigate[\s\S]*browser_screenshot/);
    assert.equal(inAgent.game.flag, true, 'a entrega não pede de novo');
    assert.equal(inAgent.testedGame.notes, 1);
    assert.doesNotMatch(inAgent.testedGame.text, /run_command\) o teste/, 'com o teste feito, pede só as capturas');
    assert.match(inAgent.testedGame.text, /browser_screenshot/);
    assert.equal(inAgent.parser.notes, 1);
    assert.doesNotMatch(inAgent.parser.text, /browser_navigate/, 'mudança sem tela: só o teste');
    assert.equal(inAgent.done.notes, 0, 'com teste e capturas, nada a pedir');
    assert.equal(inAgent.explorar.notes, 0);
    console.log('Prova dentro do agente: pede uma vez antes do relatório (teste e, se for de tela, navegador), nada quando já provou ou o perfil não altera: ok.');

    // Memória da página: imagens com teto, conversas salvas por impressão digital, imagens antigas só pelo caminho
    const mem = await page.evaluate(async () => {
      const out = {};
      const cache = S.imgData, max = cache.max;
      cache.max = 200;
      const s = (ch, n) => ch.repeat(n);
      cache.set('m/a', s('a', 80)); cache.set('m/b', s('b', 80));
      cache.get('m/a'); // a fica mais recente que b
      cache.set('m/c', s('c', 80));
      out.lru = [cache.has('m/a'), cache.has('m/b'), cache.has('m/c'), cache.bytes <= 200];
      cache.set('m/huge', s('h', 500));
      out.huge = [cache.has('m/huge'), cache.has('m/a'), cache.has('m/c')];
      cache.set('m/null', null);
      out.nul = cache.get('m/null') === null && cache.has('m/null');
      ['m/a', 'm/b', 'm/c', 'm/huge', 'm/null'].forEach((k) => cache.delete(k));
      cache.max = max;
      // impressão digital: curta, igual para o mesmo texto, diferente para outro
      out.sig = [convSig('{"a":1}') === convSig('{"a":1}'), convSig('{"a":1}') !== convSig('{"a":2}'), convSig('x'.repeat(100000)).length < 30];
      saveConvsNow(true);
      out.saved = [...CONV_SAVED.values()].every((v) => typeof v === 'string' && v.length < 30);
      // imagens nas mensagens
      const c = { id: 'img-x', messages: [{ role: 'user', content: 'abra o jogo' }] };
      for (let i = 0; i < 8; i++) {
        c.messages.push({ role: 'assistant', content: '', tool_calls: [{ id: 's' + i, type: 'function', function: { name: 'browser_screenshot', arguments: '{}' } }] });
        c.messages.push({ role: 'tool', tool_call_id: 's' + i, name: 'browser_screenshot', status: 'ok', content: 'Captura salva em C:\\p\\capturas\\n-' + i + '.jpg', _images: ['data:image/jpeg;base64,' + i] });
        if (i === 2) c.messages.push({ role: 'user', hidden: true, content: '[Imagem devolvida pela ferramenta browser_screenshot]', _images: ['data:image/jpeg;base64,2'] });
      }
      c.messages.push({ role: 'assistant', content: '', tool_calls: [{ id: 'v', type: 'function', function: { name: 'video_frame', arguments: '{}' } }] },
        { role: 'tool', tool_call_id: 'v', name: 'video_frame', status: 'ok', content: 'quadro', _images: ['data:image/png;base64,v'] });
      c.messages.push({ role: 'assistant', content: 'pronto' });
      out.trimmed = trimConvImages(c, 6);
      const tools = c.messages.filter((m) => m.role === 'tool');
      out.kept = tools.map((m) => m._images ? 'img' : m._imgPaths ? 'path' : '-');
      out.paths = tools[0]._imgPaths;
      out.hidden = c.messages.find((m) => m.hidden)._images === undefined;
      // o cartão de uma mensagem só com o caminho busca a imagem no disco
      S.imgData.set('C:\\p\\capturas\\n-0.jpg', 'data:image/png;base64,iVBORw0KGgo=');
      const item = toolItem(c.messages[1].tool_calls[0], tools[0], false);
      const sec = item.body.map((b) => b.sec).find((x) => x?.images);
      out.lazy = [typeof sec.images[0] === 'object', await sec.images[0].load()];
      S.imgData.delete('C:\\p\\capturas\\n-0.jpg');
      return out;
    });
    assert.deepEqual(mem.lru, [true, false, true, true], 'sai a usada há mais tempo');
    assert.deepEqual(mem.huge, [true, false, false], 'a nova fica mesmo sozinha passando do teto');
    assert.equal(mem.nul, true);
    assert.deepEqual(mem.sig, [true, true, true]);
    assert.equal(mem.saved, true, 'nada de JSON inteiro guardado por conversa');
    // as 6 mais recentes com imagem ficam (o quadro do vídeo conta entre elas); as 3 capturas mais antigas guardam só o caminho
    assert.deepEqual(mem.kept, ['path', 'path', 'path', 'img', 'img', 'img', 'img', 'img', 'img']);
    assert.equal(mem.trimmed, 4, 'três capturas antigas e a mensagem oculta já vista');
    assert.deepEqual(mem.paths, ['C:\\p\\capturas\\n-0.jpg']);
    assert.equal(mem.hidden, true);
    assert.deepEqual(mem.lazy, [true, 'data:image/png;base64,iVBORw0KGgo=']);
    console.log('Memória da página: imagens com teto (LRU), conversas por impressão digital, imagens antigas só pelo caminho e de volta do disco: ok.');

    // Imagens para o modelo: reduzidas ao tamanho escolhido, em JPEG; a original e a prévia não mudam
    const shrink = await page.evaluate(async () => {
      const cv = document.createElement('canvas'); cv.width = 3840; cv.height = 2160;
      const g = cv.getContext('2d');
      // ruído para a imagem ficar pesada como uma captura de verdade
      const d = g.createImageData(3840, 2160); for (let i = 0; i < d.data.length; i++) d.data[i] = (i * 2654435761) >>> 24; g.putImageData(d, 0, 0);
      const big = cv.toDataURL('image/png');
      S.imgData.set('anexos/tela-4k.png', big);
      const size = (src) => new Promise((ok) => { const im = new Image(); im.onload = () => ok([im.naturalWidth, im.naturalHeight]); im.src = src; });
      const keep = S.settings.imgMax;
      const out = {};
      delete S.settings.imgMax;
      const std = await modelImg('anexos/tela-4k.png');
      out.std = { dims: await size(std), jpeg: std.startsWith('data:image/jpeg'), smaller: std.length < big.length / 4, now: modelImgNow('anexos/tela-4k.png') === std, orig: S.imgData.get('anexos/tela-4k.png') === big };
      S.settings.imgMax = 1024;
      out.eco = await size(await modelImg('anexos/tela-4k.png'));
      S.settings.imgMax = 0;
      out.original = (await modelImg('anexos/tela-4k.png')) === big;
      const sm = document.createElement('canvas'); sm.width = 64; sm.height = 64; sm.getContext('2d').fillRect(0, 0, 10, 10);
      const small = sm.toDataURL('image/png');
      S.imgData.set('anexos/icone.png', small);
      S.settings.imgMax = 1568;
      out.small = (await modelImg('anexos/icone.png')) === small;
      if (keep === undefined) delete S.settings.imgMax; else S.settings.imgMax = keep;
      S.imgData.delete('anexos/tela-4k.png'); S.imgData.delete('anexos/icone.png'); S.imgModel.clear();
      return out;
    });
    assert.deepEqual(shrink.std, { dims: [1568, 882], jpeg: true, smaller: true, now: true, orig: true });
    assert.deepEqual(shrink.eco, [1024, 576]);
    assert.equal(shrink.original, true, 'Original manda a imagem como está');
    assert.equal(shrink.small, true, 'imagem pequena e leve vai como está');
    console.log('Imagens para o modelo: 4K reduzida a 1568 px (ou 1024) em JPEG, original intacta, pequena como está: ok.');

    // Meta unificada (etapa 6): /coordenar e /orquestrar são atalhos com líder; fases iguais para meta e orquestração
    const meta6 = await page.evaluate(() => {
      const out = {};
      out.leaders = [parseOrch('/coordenar portar o jogo')?.leader, parseOrch('/orquestrar portar o jogo')?.leader, parseGoal('/meta portar --lider forte')?.leader,
        parseGoal('/meta portar --lider coordenador')?.leader, parseGoal('/meta portar')?.leader ?? null, parseGoal('/meta portar --lider forte')?.text];
      out.phases = [['active', null], ['paused', null], ['stopped', null], ['done', null], ['limit', null], ['stuck', null], ['review', null]]
        .map(([st]) => metaOf({ goal: { text: 'x', status: st, round: 1, max: 3 } }).phase)
        .concat([['active', ''], ['stopped', ''], ['paused', 'disjuntor'], ['done', '']].map(([st, why]) => metaOf({ orch: { text: 'x', status: st, why, leader: 'coord' } }).phase));
      out.leaderOrch = metaOf({ orch: { text: 'x', status: 'active', leader: 'coord' } }).leader;
      const P = newConv(); P.title = 'Meta travada';
      P.messages.push({ role: 'user', content: 'Deixe o jogo rodando', ts: Date.now() });
      P.goal = observeState({ text: 'Jogo rodando sem erros', status: 'stuck', round: 3, max: 10, why: 'Sem progresso em 3 rodadas.' });
      selectConv(P.id); renderChat();
      openAgentsTab('meta');
      out.mode = P.agentMode;
      out.id = P.id;
      return out;
    });
    assert.deepEqual(meta6.leaders, ['coord', 'strong', 'strong', 'coord', null, 'portar']);
    assert.deepEqual(meta6.phases, ['active', 'paused', 'paused', 'done', 'blocked', 'blocked', 'blocked', 'active', 'paused', 'blocked', 'done']);
    assert.equal(meta6.leaderOrch, 'coord');
    assert.equal(meta6.mode, 'meta');
    {
      const pane = page.locator('#ws-agents');
      await pane.locator('.ag-meta').waitFor();
      assert.match(await pane.locator('.ag-phase').textContent(), /Bloqueada/);
      assert.match(await pane.locator('.ag-why').textContent(), /Sem progresso em 3 rodadas/);
      await pane.getByRole('button', { name: 'Continuar' }).waitFor();
      assert.equal(await pane.getByRole('button', { name: 'Encerrar' }).count(), 0, 'parada não oferece Encerrar');
      await page.waitForTimeout(300);
      await page.screenshot({ path: '/tmp/aba-meta-bloqueada.png' });
      await pane.getByRole('button', { name: 'Nova meta' }).click();
      await pane.locator('.ag-form').waitFor();
    }
    await page.evaluate((id) => {
      S.convs = S.convs.filter((c) => c.id !== id); S.curId = S.convs[0]?.id; setWsTab('files');
      if (S.wsDrawer) closeDrawers();
      store.set('wsHidden', window._wsHiddenBefore); applyLayout(); renderChat();
    }, meta6.id);
    console.log('Meta unificada: /coordenar e /orquestrar com líder, /meta --lider, fases ativa/pausada/bloqueada/concluída e Nova meta na aba: ok.');

    // Utilidades da conversa: apagar leva os agentes (com Desfazer), arquivar, limpar, fixar e agentes soltos
    const utilView = page.viewportSize();
    await page.setViewportSize({ width: 1280, height: 800 });
    const util = await page.evaluate(() => {
      const mk = (title, extra = {}) => { const c = newConv(); c.title = title; c.messages.push({ role: 'user', content: 'Pedido de ' + title, ts: Date.now() }, { role: 'assistant', content: 'ok', ts: Date.now() }); Object.assign(c, extra); return c; };
      const P = mk('Clone Tomb Raider', { todos: [{ text: 'a', status: 'done' }] });
      const kids = ['fisica', 'nivel'].map((name, i) => {
        const k = observeConversation({ id: 'util-' + name, title: name, messages: [{ role: 'user', content: 'tarefa' }], createdAt: Date.now(),
          ...(i === 0 ? { bg: { state: 'running' } } : {}), agentOf: { parent: P.id, name, state: i === 0 ? 'running' : 'done', ts: Date.now() } });
        S.convs.push(k); return k;
      });
      P.agents = kids.map((k) => ({ id: k.id, name: k.agentOf.name, files: [], ts: Date.now() }));
      const Q = mk('Login com Google');
      const O = observeConversation({ id: 'util-solta', title: 'solta', messages: [{ role: 'user', content: 'x' }], agentOf: { parent: 'nao-existe', name: 'solta', state: 'done' } });
      S.convs.push(O);
      selectConv(P.id); renderConvList();
      return { P: P.id, Q: Q.id, kids: kids.map((k) => k.id), O: O.id };
    });
    const dlg = page.locator('.modal');
    // apagar: a confirmação conta os agentes e quem trabalha; Desfazer traz tudo de volta
    await page.evaluate((id) => { deleteConv(S.convs.find((c) => c.id === id)); }, util.P);
    await dlg.waitFor();
    assert.match(await dlg.textContent(), /As conversas de 2 agentes vão junto\. 1 ainda está trabalhando e será parado\./);
    await dlg.getByRole('button', { name: 'Arquivar' }).waitFor();
    await dlg.getByRole('button', { name: 'Apagar' }).click();
    await dlg.waitFor({ state: 'detached' });
    assert.deepEqual(await page.evaluate((ids) => ids.map((id) => !!S.convs.find((c) => c.id === id)), [util.P, ...util.kids]), [false, false, false], 'a conversa e os agentes saem juntos');
    const undoBtn = page.locator('#toasts .toast-action', { hasText: 'Desfazer' }).last();
    await undoBtn.click();
    await page.waitForFunction((ids) => ids.every((id) => S.convs.some((c) => c.id === id)), [util.P, ...util.kids]);
    // apagar → Arquivar: a família vai para Arquivadas
    await page.evaluate((id) => { deleteConv(S.convs.find((c) => c.id === id)); }, util.P);
    await dlg.getByRole('button', { name: 'Arquivar' }).click();
    await page.waitForFunction((ids) => ids.every((id) => S.convs.find((c) => c.id === id)?.archived), [util.P, ...util.kids]);
    const convList = page.locator('#conv-list');
    await convList.getByText('Arquivadas', { exact: true }).waitFor();
    await convList.locator('.conv', { hasText: 'Clone Tomb Raider' }).first().waitFor({ state: 'detached' }); // arquivada sai da lista (seção recolhida)
    await convList.getByText('Arquivadas', { exact: true }).click();
    await convList.locator('.conv', { hasText: 'Clone Tomb Raider' }).first().waitFor();
    await page.evaluate((id) => archiveConv(S.convs.find((c) => c.id === id), false), util.P);
    assert.equal(await page.evaluate((ids) => ids.some((id) => S.convs.find((c) => c.id === id)?.archived), [util.P, ...util.kids]), false);
    // agentes soltos (mãe apagada antes): aviso único que arquiva
    const orphanRow = convList.getByText(/1 conversa de agente ficou sem a conversa principal/);
    await orphanRow.click();
    await page.waitForFunction((id) => !!S.convs.find((c) => c.id === id)?.archived, util.O);
    await orphanRow.waitFor({ state: 'detached' });
    // fixar: vai para "Fixadas" no topo das tarefas
    await page.evaluate((id) => pinConv(S.convs.find((c) => c.id === id)), util.Q);
    await convList.getByText('Fixadas', { exact: true }).waitFor();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: '/tmp/utilidades-lista-desk.png' });
    // limpar: as mensagens e os agentes saem; título e o resto ficam; Desfazer volta
    await page.evaluate((id) => { selectConv(id); clearConv(S.convs.find((c) => c.id === id)); }, util.P);
    await dlg.waitFor();
    assert.match(await dlg.textContent(), /As mensagens saem; título, pasta, modelo, personalidade e projeto ficam/);
    await dlg.getByRole('button', { name: 'Limpar' }).click();
    await dlg.waitFor({ state: 'detached' });
    assert.deepEqual(await page.evaluate((id) => { const c = S.convs.find((x) => x.id === id); return [c.title, c.messages.length, !!c.todos, (c.agents || []).length]; }, util.P), ['Clone Tomb Raider', 0, false, 0]);
    await page.locator('#toasts .toast-action', { hasText: 'Desfazer' }).last().click();
    await page.waitForFunction((id) => S.convs.find((x) => x.id === id).messages.length === 2, util.P);
    assert.equal(await page.evaluate((ids) => ids.every((id) => S.convs.some((c) => c.id === id)), util.kids), true, 'Desfazer devolve os agentes');
    await page.setViewportSize({ width: 320, height: 740 });
    await page.evaluate((id) => { deleteConv(S.convs.find((c) => c.id === id)); }, util.P);
    await dlg.waitFor();
    await page.waitForTimeout(250);
    await page.screenshot({ path: '/tmp/utilidades-apagar-cel.png' });
    await dlg.getByRole('button', { name: 'Cancelar' }).click();
    await dlg.waitFor({ state: 'detached' });
    await page.setViewportSize(utilView);
    await page.evaluate((u) => { S.convs = S.convs.filter((c) => ![u.P, u.Q, u.O, ...u.kids].includes(c.id)); S.curId = S.convs[0]?.id; renderConvList(); renderChat(); }, util);
    console.log('Utilidades da conversa: apagar leva os agentes (com Desfazer), Arquivar na confirmação, Arquivadas, agentes soltos, fixar e limpar: ok.');

    // Etapa 2: persona como agente (ferramentas e modelo próprios), /coordenar com agente real e os indicadores
    backend.toolsReply = () => ({ tools: [{ type: 'function', function: { name: 'read_file', parameters: { type: 'object', properties: {} } } }], meta: { read_file: { source: 'builtin', mutating: false } } });
    const ag2 = await page.evaluate(async () => {
      window.__keep2 = { streamRaw, api, apis: S.info.apis, models: S.models.models.slice(), approval: S.settings.approval, personas: S.personas.slice() };
      const keep = window.__keep2;
      S.info.apis = [{ id: 'A', ready: true, model: 'modelo-a', name: 'API A', context: 128000 }, { id: 'B', ready: true, model: 'modelo-b', name: 'API B', context: 128000 }];
      S.models.models.push({ id: 'api_A', model: 'remote:A', name: 'API A' }, { id: 'api_B', model: 'remote:B', name: 'API B' });
      S.settings.approval = 'never';
      S.personas.push({ id: 'rev', name: 'Revisor', color: '#5b5bd6', prompt: 'Você revisa código.', agent: { on: true, desc: 'revisar código e apontar bugs', groups: ['read'], modelId: 'api_B' } });
      window.__groups = []; window.__hold = true;
      api = async (path, body) => {
        if (path === '/api/jobs/start') throw new Error('sem executor');
        if (path === '/api/tools') window.__groups.push(body?.groups || []);
        return keep.api(path, body);
      };
      streamRaw = async (msgs, tools, m) => {
        if (!tools?.length) { m.content = 'ok'; return {}; }
        const first = String(msgs.find((x) => x.role === 'user')?.content || '');
        if (/Você é um agente criado/.test(first)) { while (window.__hold) await new Promise((ok) => setTimeout(ok, 50)); m.content = 'Relatório: feito.'; return {}; }
        m.content = 'ok'; return {};
      };
      const out = {};
      const P = newConv(); P.modelId = 'api_A'; P.title = 'Projeto ilha';
      P.messages.push({ role: 'user', content: 'Revise e implemente', ts: Date.now() });
      const tctx = { conv: P, signal: new AbortController().signal };
      const t1 = {};
      out.spawn = (await runAgentSpawn(tctx, { task: 'Revise src/', agent: 'revisor' }, t1)).content;
      const kid = agentConv(t1.agents[0]);
      out.kid = { persona: kid.personaId, model: kid.modelId, groups: kid.agentOf.groups, name: kid.agentOf.name };
      out.note = agentsNote(P, ['read', 'explore']);
      const s = {}; const t = { id: 'f1', title: 'Loader', role: 'implementar', files: ['src/loader.rs'] };
      window.__coord = coordAgentWork(P, t, s, 'Implemente o loader', { ws: 'C:/iso/f1', signal: new AbortController().signal }, 'B');
      await new Promise((ok) => setTimeout(ok, 400));
      const w = agentConv(s.conv);
      out.coord = { has: !!w, ws: w?.workspace, model: w?.modelId, files: w?.agentOf.files, delivered: P.agents.find((a) => a.id === s.conv)?.delivered };
      const st = activeAgents();
      out.strip = { groups: st?.groups?.length, agents: st?.groups?.reduce((n, g) => n + g.dots.length, 0), live: st?.groups?.every((g) => g.live) };
      out.state = convState(P)?.text;
      out.kidGroups = window.__groups.some((g) => g.length === 1 && g[0] === 'read');
      renderChat(); renderConvList();
      return { out, kidId: kid.id, parentId: P.id };
    });
    assert.match(ag2.out.spawn, /Agente "Revisor" criado/);
    assert.deepEqual(ag2.out.kid, { persona: 'rev', model: 'api_B', groups: ['read'], name: 'Revisor' });
    assert.match(ag2.out.note, /Revisor: revisar código e apontar bugs/);
    assert.deepEqual(ag2.out.coord, { has: true, ws: 'C:/iso/f1', model: 'api_B', files: ['src/loader.rs'], delivered: true });
    assert.deepEqual(ag2.out.strip, { groups: 1, agents: 2, live: true });
    assert.equal(ag2.out.state, '2 agentes');
    assert.equal(ag2.out.kidGroups, true, 'o agente sob medida só recebeu as ferramentas dele');
    // indicadores: faixa de agentes, filhas aninhadas na barra lateral com robô, selo "Agente de" (computador e celular)
    for (const vp of [{ width: 1280, height: 800, name: 'desk' }, { width: 390, height: 800, name: 'cel' }]) {
      const vpB = page.viewportSize();
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate((id) => { selectConv(id); renderChat(); }, ag2.parentId);
      const strip = page.locator('#agents-strip');
      await strip.waitFor();
      // preso acima da caixa: uma linha que resume os agentes e abre a aba Agentes (etapa 8)
      assert.match(await strip.textContent(), /2 agentes trabalhando/);
      await page.waitForTimeout(450);
      await page.screenshot({ path: '/tmp/agentes-faixa-' + vp.name + '.png' });
      if (vp.name === 'desk') {
        const nested = page.locator('#conv-list .conv.agent-conv.nested');
        assert.equal(await nested.count(), 2, 'as duas filhas aninhadas sob a mãe');
        await page.locator('#conv-list .conv', { hasText: 'Projeto ilha' }).first().scrollIntoViewIfNeeded();
        await page.screenshot({ path: '/tmp/agentes-lateral.png', clip: { x: 0, y: 0, width: 300, height: 800 } });
      }
      await strip.locator('.as-main').click();
      await page.locator('#ws-agents .ag-row').first().waitFor();
      assert.equal(await page.locator('#ws-agents .ag-row').count(), 2, 'a faixa abre a aba com os dois agentes');
      await page.locator('#ws-agents .ag-row .ag-name').first().click();
      await page.evaluate(() => { if (S.wsDrawer) closeDrawers(); });
      // na conversa do agente: a faixa diz de quem ele é e volta (no celular o selo do cabeçalho fica escondido)
      const back = page.locator('#agents-strip.agent-child');
      await back.waitFor();
      assert.match(await back.textContent(), /Agente de Projeto ilha/);
      if (vp.name === 'desk') assert.match(await page.locator('#chat-sub .hc-agent').textContent(), /Agente de Projeto ilha/);
      await page.waitForTimeout(450);
      await page.screenshot({ path: '/tmp/agente-selo-' + vp.name + '.png' });
      await back.getByRole('button', { name: 'Voltar à conversa-mãe' }).click();
      assert.equal(await page.evaluate(() => S.curId), ag2.parentId);
      await page.setViewportSize(vpB);
    }
    // editor de persona: seção Como agente (ferramentas e modelo)
    await page.evaluate(() => editPersona(S.personas.find((p) => p.id === 'rev')));
    const pe = page.locator('.persona-agent');
    await pe.waitFor();
    assert.equal(await pe.getByLabel('Pode ser chamada como agente (agent_spawn)').isChecked(), true);
    await pe.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await page.screenshot({ path: '/tmp/persona-agente.png' });
    await page.keyboard.press('Escape');
    await page.locator('.persona-agent').waitFor({ state: 'detached' });
    // os agentes terminam: a faixa mostra 2/2 e some quando os relatórios foram entregues
    const ag2end = await page.evaluate(async () => {
      window.__hold = false;
      const r = await window.__coord;
      const P = cur();
      const t0 = Date.now();
      while (Date.now() - t0 < 8000 && (P.agents || []).some((a) => !a.delivered)) await new Promise((ok) => setTimeout(ok, 200));
      while (Date.now() - t0 < 8000 && running(P)) await new Promise((ok) => setTimeout(ok, 100));
      const k = window.__keep2;
      streamRaw = k.streamRaw; api = k.api; S.info.apis = k.apis; S.models.models = k.models; S.settings.approval = k.approval; S.personas = observeState(k.personas);
      const res = { report: r.content, isError: r.isError, strip: activeAgents() };
      const ids = [P.id, ...(P.agents || []).map((a) => a.id)];
      S.convs = S.convs.filter((c) => !ids.includes(c.id)); S.curId = S.convs[0]?.id; renderChat(); renderConvList();
      return res;
    });
    backend.toolsReply = null;
    assert.deepEqual({ report: ag2end.report, isError: ag2end.isError, strip: ag2end.strip }, { report: 'Relatório: feito.', isError: false, strip: null });
    console.log('Agentes etapa 2: persona como agente, /coordenar com agente real, faixa de agentes, filhas aninhadas e selo: ok.');

    // Orquestrador: modelo forte, agentes completos da equipe (rodízio), contrato, registro, eventos por agente,
    // cópia isolada quando os arquivos se cruzam, conferência no fim
    backend.toolsReply = () => ({ tools: ['read_file', 'write_file', 'run_command', 'orch_ledger', 'orch_finish', 'agent_spawn', 'agent_send', 'agent_stop', 'coord_plan'].map((name) => ({ type: 'function', function: { name, parameters: { type: 'object', properties: {} } } })), meta: { write_file: { source: 'builtin', mutating: true }, run_command: { source: 'builtin', mutating: true } } });
    const orch = await page.evaluate(async () => {
      const keep = { streamRaw, api, apis: S.info.apis, models: S.models.models.slice(), approval: S.settings.approval, roles: S.settings.apiRoles, wtOpen: coordWtOpen, wtMerge: coordWtMerge, wtClose: coordWtClose, sh: coordSh, prev: S.curId };
      S.info.apis = ['O', 'A', 'B'].map((id) => ({ id, ready: true, model: 'm-' + id, name: 'API ' + id, context: 128000 }));
      S.models.models.push(...['O', 'A', 'B'].map((id) => ({ id: 'api_' + id, model: 'remote:' + id, name: 'API ' + id })));
      S.settings.apiRoles = { orchestrator: 'O', explorer: ['O', 'A', 'B'] };
      S.settings.approval = 'never';
      S.settings.orchReview = false; // a revisão antes de juntar tem teste próprio (fase 3)
      const out = { orchTools: [], orchNotes: [], agentApis: [], wt: [], merged: [], checks: [] };
      api = async (path, body) => { if (path === '/api/jobs/start') throw new Error('sem executor'); return keep.api(path, body); };
      coordWtOpen = async (tctx, t) => { out.wt.push(t.id); return { top: '/repo', dir: '/repo/.git/studio-wt/' + t.id, base: 'abc1234', ws: '/repo/.git/studio-wt/' + t.id }; };
      coordWtMerge = async (tctx, iso) => { out.merged.push(iso.dir); return { ok: true, files: ['src/a.js'] }; };
      coordWtClose = async () => {};
      coordSh = async (tctx, ws, cmd) => { out.checks.push(cmd); return { ok: out.checks.length > 1, out: out.checks.length > 1 ? 'ok' : '1 teste falhou', err: '' }; };
      const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
      let P;
      streamRaw = async (msgs, tools, m, signal, onDelta, extra) => {
        if (!tools?.length) { m.content = 'ok'; return {}; }
        const sys = String(msgs.find((x) => x.role === 'system')?.content || '');
        const first = String(msgs.find((x) => x.role === 'user')?.content || '');
        if (/Você é um agente criado/.test(first)) {
          out.agentApis.push(extra?._p); if (/Entregável/.test(first) && /Como conferir/.test(first)) out.contract = (out.contract || 0) + 1;
          await new Promise((ok) => setTimeout(ok, /Porte a\.js/.test(first) ? 300 : 4500));
          m.content = '## Relatório\n- O que fiz: a parte pedida.\n- Arquivos alterados: src/a.js\n- Como conferi: rodei os testes.\n- O que falta: nada.';
          return {};
        }
        if (!/# Modo orquestrador/.test(sys)) { m.content = 'ok'; return {}; }
        out.orchTools = tools.map((t) => t.function.name).sort();
        out.orchApi = extra?._p;
        out.orchNotes.push(sys.includes('[p1] Ler o jogo') ? 'registro' : 'vazio');
        const last = msgs.at(-1);
        if (last.role === 'tool') {
          const fin = msgs.filter((x) => x.role === 'tool').at(-1);
          if (/Orquestração encerrada/.test(String(fin.content))) { m.content = 'Pronto: o jogo foi portado e os testes passam.'; return {}; }
          if (/conferência .* falhou/.test(String(fin.content))) { m.tool_calls = [call('f2', 'orch_finish', { summary: 'Portado e conferido.' })]; return {}; }
          m.content = 'Agentes criados; aguardo os eventos.'; return {};
        }
        if (/Evento:/.test(String(last.content))) {
          out.events = (out.events || 0) + 1;
          if (P.agents.every((a) => a.delivered)) { m.tool_calls = [call('f1', 'orch_finish', { summary: 'Portado.' })]; return {}; }
          m.content = 'Anotado; sigo esperando os outros.'; return {};
        }
        m.tool_calls = [
          call('l1', 'orch_ledger', { facts: ['O jogo usa src/a.js e src/b.js'], plan: [{ id: 'p1', text: 'Ler o jogo', status: 'done' }, { id: 'p2', text: 'Portar a.js e b.js', status: 'running' }] }),
          call('s0', 'agent_spawn', { task: 'Sem contrato', name: 'vago' }),
          call('s1', 'agent_spawn', { task: 'Porte a.js', name: 'a', files: ['src/a.js'], deliverable: 'lista do que mudou', check: 'rode npm test' }),
          call('s2', 'agent_spawn', { task: 'Porte b.js', name: 'b', files: ['src/b.js'], deliverable: 'lista do que mudou', check: 'rode npm test' }),
          call('s3', 'agent_spawn', { task: 'Otimize a.js', name: 'c', files: ['src/a.js'], deliverable: 'antes e depois', check: 'meça o tempo' }),
        ];
        return {};
      };
      try {
        P = newConv(); P.modelId = 'api_A'; P.title = 'Port';
        const g = parseOrch('/orquestrar Porte o jogo para PC --conferir "npm test"');
        out.parsed = [g.text, g.check, !!parseOrch('/coordenar x')];
        await submit(P, orchStart(P, g));
        out.model = P.modelId;
        const t0 = Date.now();
        while (Date.now() - t0 < 25000 && !(P.orch.status === 'done' && !running(P) && P.messages.at(-1)?.role === 'assistant' && /Pronto/.test(P.messages.at(-1).content))) await new Promise((ok) => setTimeout(ok, 200));
        out.status = P.orch.status;
        out.final = P.messages.at(-1)?.content;
        out.vago = P.messages.find((m) => m.role === 'tool' && m.tool_call_id === 's0')?.content || '';
        out.agents = P.agents.map((a) => ({ name: a.name, model: agentConv(a.id)?.modelId, iso: !!a.iso, done: a.isoDone || '' }));
        out.isoWs = wsOf(agentConv(P.agents.find((a) => a.name === 'c').id));
        out.eventMsgs = P.messages.filter((m) => m.orchEvent).length;
        out.todos = (P.todos || []).map((t) => t.status);
        out.spawned = P.orch.spawned;
        // parado sem agentes e sem terminar: dois lembretes e pausa
        const Q = newConv(); Q.title = 'Q'; Q.messages.push({ role: 'user', content: 'x' }, { role: 'assistant', content: 'pensando' });
        Q.orch = observeState({ text: 'x', status: 'active', ledger: { facts: [], guesses: [], plan: [] }, events: [], spawned: 0, nudges: 0 });
        streamRaw = async (msgs, tools, m) => { m.content = 'sigo pensando'; return {}; };
        agentWatch();
        const t1 = Date.now();
        while (Date.now() - t1 < 12000 && Q.orch.status === 'active') await new Promise((ok) => setTimeout(ok, 200));
        out.nudge = { status: Q.orch.status, notes: Q.messages.filter((m) => m.hidden && /nenhum agente está rodando/.test(m.content)).length };
        S.convs = S.convs.filter((c) => c !== Q && c !== P && !P.agents.some((a) => a.id === c.id));
      } finally {
        Object.assign(window, { streamRaw: keep.streamRaw });
        streamRaw = keep.streamRaw; api = keep.api; S.info.apis = keep.apis; S.models.models = keep.models; S.settings.approval = keep.approval; S.settings.apiRoles = keep.roles;
        coordWtOpen = keep.wtOpen; coordWtMerge = keep.wtMerge; coordWtClose = keep.wtClose; coordSh = keep.sh; delete S.settings.orchReview;
        S.curId = keep.prev; renderChat();
      }
      return out;
    });
    backend.toolsReply = null;
    assert.deepEqual(orch.parsed, ['Porte o jogo para PC', 'npm test', true]);
    assert.equal(orch.model, 'api_O', 'o orquestrador roda no modelo forte');
    assert.equal(orch.orchApi, 'O');
    assert.deepEqual(orch.orchTools, ['agent_send', 'agent_spawn', 'agent_stop', 'orch_finish', 'orch_ledger', 'read_file'], 'sem escrever nem rodar comandos');
    assert.ok(orch.orchNotes.includes('registro'), 'o registro volta no prompt');
    assert.match(orch.vago, /passe deliverable/);
    assert.deepEqual(orch.agents.map((a) => a.model), ['api_A', 'api_B', 'api_A'], 'agentes na equipe, em rodízio, fora do modelo forte');
    assert.ok(!orch.agentApis.includes('O'));
    assert.equal(orch.contract, 3, 'contrato no pedido de cada agente');
    assert.deepEqual(orch.agents.map((a) => a.iso), [false, false, true], 'só o que cruza arquivos vai para a cópia isolada');
    assert.equal(orch.wt.length, 1);
    assert.match(orch.isoWs, /studio-wt/);
    assert.equal(orch.merged.length, 1, 'a cópia volta para a pasta ao terminar');
    assert.equal(orch.agents[2].done, 'merged');
    assert.ok(orch.eventMsgs >= 2, 'eventos por agente, sem esperar todos: ' + orch.eventMsgs);
    assert.deepEqual(orch.checks, ['npm test', 'npm test'], 'a conferência falhou uma vez e passou na segunda');
    assert.equal(orch.status, 'done');
    assert.match(orch.final, /Pronto/);
    assert.deepEqual(orch.todos, ['done', 'in_progress']);
    assert.equal(orch.spawned, 3);
    assert.deepEqual(orch.nudge, { status: 'paused', notes: 2 });
    console.log('Orquestrador: modelo forte, agentes da equipe em rodízio com contrato, registro, eventos por agente, cópia isolada, conferência e pausa: ok.');

    // Orquestrador, fase 2: juiz de progresso por agente (parado e em laço), disjuntor e painel na página Coordenação
    const orch2 = await page.evaluate(async () => {
      const keep = { streamRaw, api, stall: S.settings.orchStallMin, approval: S.settings.approval, prev: S.curId };
      S.settings.approval = 'never';
      api = async (path, body) => { if (path === '/api/jobs/start') throw new Error('sem executor'); return keep.api(path, body); };
      const seen = [];
      streamRaw = async (msgs, tools, m) => { const last = String(msgs.at(-1)?.content || ''); if (/Evento:/.test(last)) seen.push(last); m.content = 'Anotado.'; return {}; };
      const mkOrch = (title) => {
        const P = newConv(); P.title = title; P.messages.push({ role: 'user', content: 'x' }, { role: 'assistant', content: 'criei os agentes' });
        P.orch = observeState({ text: title, status: 'active', at: Date.now() - 600000, ledger: { facts: ['A usa B'], guesses: ['talvez C'], plan: [{ id: 'p1', text: 'Ler', status: 'done' }, { id: 'p2', text: 'Portar', status: 'running', agent: 'lento' }] }, events: [], spawned: 0, nudges: 0 });
        return P;
      };
      const mkKid = (P, name, state, msgs = []) => {
        const c = observeConversation({ id: uid(), title: name, messages: [{ role: 'user', content: 'tarefa' }, ...msgs], bg: state === 'running' ? { state: 'running' } : null, agentOf: { parent: P.id, name, state, ts: Date.now() - 60000, ...(state !== 'running' ? { finished: Date.now(), report: 'falhou' } : {}) } });
        S.convs.push(c); P.agents = [...(P.agents || []), { id: c.id, name, files: [], ts: Date.now() }];
        P.orch.spawned++;
        return c;
      };
      const out = {};
      try {
        // parado: sem atividade além do limite
        S.settings.orchStallMin = 0.002; // ~120 ms
        const P = mkOrch('Juiz');
        mkKid(P, 'lento', 'running');
        const call = { role: 'assistant', content: '', tool_calls: [{ id: 'x', type: 'function', function: { name: 'read_file', arguments: '{"path":"a.js"}' } }] };
        mkKid(P, 'laco', 'running', [call, { role: 'tool', content: '...' }, call, { role: 'tool', content: '...' }, call, { role: 'tool', content: '...' }, call]);
        orchTick(P);
        await new Promise((ok) => setTimeout(ok, 300));
        orchTick(P);
        const t0 = Date.now();
        while (Date.now() - t0 < 8000 && (seen.length < 2 || running(P))) { orchTick(P); await new Promise((ok) => setTimeout(ok, 150)); }
        out.stuck = seen.slice();
        out.stuckEvents = P.orch.events.filter((e) => e.kind === 'stuck').map((e) => e.text);
        orchTick(P); await new Promise((ok) => setTimeout(ok, 300));
        out.again = seen.length;
        // painel na página Coordenação
        selectConv(P.id); S.coordSel = P.id;
        out.pane = (() => { const d = orchPaneData(P); return { plan: d.plan.length, facts: d.facts, agents: d.agents.length, events: d.events.length, status: d.statusLabel }; })();
        window.__orchPane = P.id;
        // disjuntor: o mesmo nome criado 3 vezes
        const Q = mkOrch('Disjuntor');
        for (let i = 0; i < 3; i++) mkKid(Q, 'teste', 'done');
        for (const a of Q.agents) a.delivered = true;
        out.trip = (await runAgentSpawn({ conv: Q, signal: new AbortController().signal }, { task: 'de novo', name: 'teste', deliverable: 'x' }, {})).content;
        out.tripState = [Q.orch.status, /disjuntor/.test(Q.orch.why), Q.orch.events.some((e) => e.kind === 'breaker')];
        // disjuntor: 3 falhas seguidas não acordam o orquestrador
        const R = mkOrch('Falhas');
        for (let i = 0; i < 3; i++) mkKid(R, 'f' + i, 'error');
        const before = seen.length;
        orchTick(R);
        await new Promise((ok) => setTimeout(ok, 400));
        out.fails = [R.orch.status, seen.length - before, R.agents.every((a) => a.delivered)];
        // retomar zera o disjuntor
        orchResume(R);
        out.resumed = [R.orch.status, R.orch.fails, R.orch.events.at(-1).kind];
        R.orch.status = 'stopped'; Q.orch.status = 'stopped';
      } finally {
        streamRaw = keep.streamRaw; api = keep.api; S.settings.approval = keep.approval;
        if (keep.stall === undefined) delete S.settings.orchStallMin; else S.settings.orchStallMin = keep.stall;
      }
      return out;
    });
    // o laço é visto na hora; o parado, depois do limite sem atividade: dois eventos
    assert.equal(orch2.stuck.length, 2);
    assert.match(orch2.stuck[0], /"laco" parece travado[\s\S]*repetiu a mesma chamada \(read_file\) 4 vezes/);
    assert.match(orch2.stuck[1], /"lento" parece travado[\s\S]*sem nenhuma atividade/);
    assert.equal(orch2.stuckEvents.length, 2);
    assert.equal(orch2.again, 2, 'a mesma travada não vira evento de novo');
    assert.deepEqual(orch2.pane, { plan: 2, facts: ['A usa B'], agents: 2, events: 2, status: 'trabalhando' });
    assert.match(orch2.trip, /Disjuntor: "teste" já foi criado 3 vezes/);
    assert.deepEqual(orch2.tripState, ['paused', true, true]);
    assert.deepEqual(orch2.fails, ['paused', 0, true]);
    assert.deepEqual(orch2.resumed, ['active', 0, 'resume']);
    // o painel na página Coordenação (computador e celular)
    for (const vp of [{ width: 1200, height: 860, name: 'pc' }, { width: 320, height: 740, name: '320' }]) {
      const vp0 = page.viewportSize();
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate((id) => { S.coordSel = id; setView('coord'); renderCoordPage(); }, orch2 && await page.evaluate(() => window.__orchPane));
      const pane = page.locator('#view-coord .orch-pane');
      await pane.waitFor();
      assert.equal(await pane.locator('.goal-todo').count(), 2);
      assert.equal(await pane.locator('.substep').count(), 2);
      assert.match(await pane.locator('.orch-events').innerText(), /parece travado/);
      assert.ok(await pane.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'cabe na largura');
      await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove())); await page.waitForTimeout(400);
      await pane.screenshot({ path: `/tmp/orquestrador-painel-${vp.name}.png` });
      await page.setViewportSize(vp0);
    }
    await page.evaluate(() => { for (const c of S.convs) if (c.orch && ['Juiz', 'Disjuntor', 'Falhas'].includes(c.orch.text)) c.orch.status = 'stopped'; for (const c of S.convs) if (c.bg?.state === 'running' && c.agentOf) c.bg = null; setView('chat'); });
    console.log('Orquestrador fase 2: juiz de progresso (parado e em laço), disjuntor (nome repetido e falhas seguidas), retomar e painel: ok.');

    // Orquestrador, fase 3: revisão independente antes de juntar a cópia isolada (reprova, corrige, aprova) e
    // retomar o que o reinício interrompeu (agente órfão e o próprio orquestrador)
    backend.toolsReply = () => ({ tools: ['read_file', 'run_command', 'orch_ledger', 'orch_finish', 'agent_spawn', 'agent_send', 'agent_stop'].map((name) => ({ type: 'function', function: { name, parameters: { type: 'object', properties: {} } } })), meta: { run_command: { source: 'builtin', mutating: true } } });
    const orch3 = await page.evaluate(async () => {
      const keep = { streamRaw, api, apis: S.info.apis, models: S.models.models.slice(), approval: S.settings.approval, roles: S.settings.apiRoles, orphan: S.settings.orchOrphanMs, wtMerge: coordWtMerge, wtClose: coordWtClose, prev: S.curId };
      S.info.apis = ['O', 'A', 'B'].map((id) => ({ id, ready: true, model: 'm-' + id, name: 'API ' + id, context: 128000 }));
      S.models.models.push(...['O', 'A', 'B'].map((id) => ({ id: 'api_' + id, model: 'remote:' + id, name: 'API ' + id })));
      S.settings.apiRoles = { orchestrator: 'O', explorer: ['O', 'A', 'B'] };
      S.settings.approval = 'never';
      const out = { merged: 0, closed: 0, reviews: [], orchEvents: [] };
      api = async (path, body) => { if (path === '/api/jobs/start') throw new Error('sem executor'); return keep.api(path, body); };
      coordWtMerge = async () => { out.merged++; return { ok: true, files: ['src/a.js'] }; };
      coordWtClose = async () => { out.closed++; };
      let kidRuns = 0;
      streamRaw = async (msgs, tools, m, signal, onDelta, extra) => {
        if (!tools?.length) { m.content = 'ok'; return {}; }
        const sys = String(msgs.find((x) => x.role === 'system')?.content || '');
        const first = String(msgs.find((x) => x.role === 'user')?.content || '');
        const last = msgs.at(-1);
        if (/revisor independente/.test(first)) {
          out.reviews.push(extra?._p);
          m.content = out.reviews.length === 1 ? 'Li o diff.\n\nVEREDITO: REPROVADO - faltou o teste do loader' : 'Agora tem teste.\n\nVEREDITO: APROVADO';
          return {};
        }
        if (/# Modo orquestrador/.test(sys)) {
          if (last.role === 'user' && /Evento:/.test(String(last.content))) {
            out.orchEvents.push(String(last.content));
            if (/reprovou/.test(String(last.content))) { m.tool_calls = [{ id: 'snd', type: 'function', function: { name: 'agent_send', arguments: JSON.stringify({ id: window.__kid, message: 'Adicione o teste do loader.' }) } }]; return {}; }
          }
          if (last.role === 'user' && /interrompida no meio/.test(String(last.content))) out.selfNote = true;
          m.content = 'Anotado.'; return {};
        }
        kidRuns++;
        m.content = '## Relatório\n- O que fiz: ' + (kidRuns === 1 ? 'retomei e terminei' : 'adicionei o teste do loader') + '.\n- Arquivos alterados: src/a.js\n- Como conferi: testes.\n- O que falta: nada.';
        return {};
      };
      const mkOrch = (title) => {
        const P = newConv(); P.title = title; P.modelId = 'api_O'; P.messages.push({ role: 'user', content: 'x' }, { role: 'assistant', content: 'criei os agentes' });
        P.orch = observeState({ text: title, status: 'active', at: Date.now(), ledger: { facts: [], guesses: [], plan: [{ id: 'p1', text: 'Portar a.js', status: 'running' }] }, events: [], spawned: 1, nudges: 0 });
        return P;
      };
      try {
        // revisão
        const P = mkOrch('Revisão');
        const kid = observeConversation({ id: uid(), title: 'impl', modelId: 'api_A', workspace: '/repo/.git/studio-wt/a1', messages: [{ role: 'user', content: 'Objetivo: portar a.js\n\n(Você é um agente criado…)' }, { role: 'assistant', content: '## Relatório\n- O que fiz: portei a.js.\n- Arquivos alterados: src/a.js' }], agentOf: { parent: P.id, name: 'impl', state: 'done', report: '## Relatório\n- O que fiz: portei a.js.', ts: Date.now(), finished: Date.now() } });
        S.convs.push(kid); window.__kid = kid.id;
        P.agents = [{ id: kid.id, name: 'impl', files: ['src/a.js'], ts: Date.now(), iso: { top: '/repo', dir: '/repo/.git/studio-wt/a1', base: 'abc1234' } }];
        agentWatch();
        const t0 = Date.now();
        while (Date.now() - t0 < 25000 && !(out.merged === 1 && P.agents[0].delivered && !running(P) && out.orchEvents.length >= 2)) await new Promise((ok) => setTimeout(ok, 200));
        const a = P.agents.find((x) => x.name === 'impl');
        out.rev = {
          reviewers: P.agents.filter((x) => /revisão/.test(x.name)).map((x) => agentConv(x.id)?.modelId),
          firstEvent: /revisão reprovou[\s\S]*faltou o teste/.test(out.orchEvents[0] || '') || /reprovou o trabalho de "impl": faltou o teste/.test(out.orchEvents[0] || ''),
          isoDone: a.isoDone, merged: out.merged, reviewed: a.reviewed?.ok, kidMsgs: agentConv(kid.id).messages.filter((m) => m.role === 'user').length,
          events: P.orch.events.filter((e) => e.kind === 'review').map((e) => e.text),
        };
        P.orch.status = 'stopped';
        // retomar: agente "rodando" que ninguém roda, e o orquestrador parado no meio
        S.settings.orchOrphanMs = 200;
        const R = mkOrch('Retomar');
        const orphan = observeConversation({ id: uid(), title: 'orfao', modelId: 'api_B', messages: [{ role: 'user', content: 'Objetivo: b.js\n\n(Você é um agente criado…)' }], agentOf: { parent: R.id, name: 'orfao', state: 'queued', ts: Date.now() } });
        S.convs.push(orphan);
        R.agents = [{ id: orphan.id, name: 'orfao', files: [], ts: Date.now() }];
        const t1 = Date.now();
        while (Date.now() - t1 < 15000 && !(R.agents[0].delivered && !running(R))) { orchTick(R); await new Promise((ok) => setTimeout(ok, 150)); }
        out.recover = { restarts: R.agents[0].restarts, note: orphan.messages.some((m) => m.hidden && /interrompido no meio/.test(m.content)), state: agentState(orphan), events: R.orch.events.filter((e) => e.kind === 'recover').length };
        // o orquestrador: a última mensagem é um evento e nada roda
        R.messages.push({ role: 'user', content: 'Evento: teste', orchEvent: true });
        const t2 = Date.now();
        while (Date.now() - t2 < 8000 && !out.selfNote) { orchTick(R); await new Promise((ok) => setTimeout(ok, 150)); }
        out.recover.self = !!out.selfNote;
        R.orch.status = 'stopped';
      } finally {
        streamRaw = keep.streamRaw; api = keep.api; S.info.apis = keep.apis; S.models.models = keep.models; S.settings.approval = keep.approval; S.settings.apiRoles = keep.roles;
        if (keep.orphan === undefined) delete S.settings.orchOrphanMs; else S.settings.orchOrphanMs = keep.orphan;
        coordWtMerge = keep.wtMerge; coordWtClose = keep.wtClose; S.curId = keep.prev; renderChat();
      }
      return out;
    });
    backend.toolsReply = null;
    assert.deepEqual(orch3.reviews, ['B', 'B'], 'a revisão roda noutra API que não a de quem fez');
    assert.ok(orch3.rev.firstEvent, 'o evento conta que a revisão reprovou');
    assert.equal(orch3.rev.merged, 1, 'só junta depois da revisão aprovar');
    assert.equal(orch3.rev.isoDone, 'merged');
    assert.equal(orch3.rev.reviewed, true);
    assert.equal(orch3.rev.kidMsgs, 2, 'o agente corrigiu na mesma conversa (e na mesma cópia)');
    assert.equal(orch3.rev.reviewers.length, 2);
    assert.ok(orch3.rev.events.some((e) => /reprovou/.test(e)) && orch3.rev.events.some((e) => /aprovou/.test(e)));
    assert.deepEqual(orch3.recover, { restarts: 1, note: true, state: 'done', events: 1, self: true });
    console.log('Orquestrador fase 3: revisão antes de juntar (reprova, corrige, aprova, junta) e retomar agente órfão e o orquestrador: ok.');

    // Orquestrador, fase 4: lista compartilhada (pegar com trava, dependências, arquivos), recados entre agentes e
    // para o orquestrador, agentes em modo lista; e o juiz por modelo (desvio)
    backend.toolsReply = () => ({ tools: ['read_file', 'orch_ledger', 'orch_tasks', 'orch_finish', 'agent_spawn', 'agent_send', 'agent_stop'].map((name) => ({ type: 'function', function: { name, parameters: { type: 'object', properties: {} } } })), meta: {} });
    const orch4 = await page.evaluate(async () => {
      const keep = { streamRaw, api, apis: S.info.apis, models: S.models.models.slice(), approval: S.settings.approval, roles: S.settings.apiRoles, side: sideAsk, judge: S.settings.orchJudgeMin, prev: S.curId };
      S.info.apis = ['O', 'A', 'B'].map((id) => ({ id, ready: true, model: 'm-' + id, name: 'API ' + id, context: 128000 }));
      S.models.models.push(...['O', 'A', 'B'].map((id) => ({ id: 'api_' + id, model: 'remote:' + id, name: 'API ' + id })));
      S.settings.apiRoles = { orchestrator: 'O', explorer: ['O', 'A', 'B'] };
      S.settings.approval = 'never';
      // a equipe do servidor, em miniatura (as mesmas regras de team.rs)
      const teams = {};
      const hit = (a, b) => { const n = (p) => String(p).toLowerCase(); return n(a) === n(b) || n(a).startsWith(n(b) + '/') || n(b).startsWith(n(a) + '/'); };
      const teamOp = (b) => {
        const t = teams[b.team] ||= { tasks: [], mail: [], next: 0 };
        const ok = (x) => x.status === 'open' && (x.deps || []).every((d) => t.tasks.find((y) => y.id === d)?.status === 'done') && !t.tasks.some((o) => o.status === 'claimed' && (x.files || []).some((f) => (o.files || []).some((g) => hit(f, g))));
        if (b.op === 'list') return { tasks: t.tasks };
        if (b.op === 'upsert') { for (const x of b.tasks) { const i = t.tasks.findIndex((y) => y.id === x.id); const n = { status: 'open', owner: '', deps: [], files: [], ...(i >= 0 ? t.tasks[i] : {}), ...x }; if (i >= 0) t.tasks[i] = n; else t.tasks.push(n); } return { tasks: t.tasks }; }
        if (b.op === 'claim') { const x = t.tasks.find(ok); if (!x) return { none: 'não há tarefas livres' }; x.status = 'claimed'; x.owner = b.who; return { task: x }; }
        if (b.op === 'done') { const x = t.tasks.find((y) => y.id === b.id); if (x.owner !== b.who) throw new Error('não é sua'); x.status = b.status || 'done'; x.result = b.result; return { task: x }; }
        if (b.op === 'send') { const m = { id: ++t.next, at: Date.now(), from: b.from, to: b.to, text: b.text }; t.mail.push(m); return { mail: m }; }
        if (b.op === 'inbox') return { mail: t.mail.filter((m) => m.id > (b.since || 0) && m.from !== b.to && (m.to === b.to || m.to === 'todos')), last: t.next };
        if (b.op === 'log') return { mail: t.mail, last: t.next };
      };
      const out = { claims: [], notes: {}, orchMail: false };
      api = async (path, body) => {
        if (path === '/api/jobs/start') throw new Error('sem executor');
        if (path === '/api/team') return teamOp(body);
        return keep.api(path, body);
      };
      const call = (id, name, args) => ({ id: id + Math.random().toString(36).slice(2, 6), type: 'function', function: { name, arguments: JSON.stringify(args) } });
      let P;
      streamRaw = async (msgs, tools, m) => {
        if (!tools?.length) { m.content = 'ok'; return {}; }
        const sys = String(msgs.find((x) => x.role === 'system')?.content || '');
        const first = String(msgs.find((x) => x.role === 'user')?.content || '');
        const last = msgs.at(-1);
        if (/# Modo orquestrador/.test(sys)) {
          // o evento com o recado pode chegar com o orquestrador ainda trabalhando (CI lento): vale em qualquer ponto do contexto
          if (msgs.some((x) => x.role === 'user' && /Mensagens para você[\s\S]*achei o formato/.test(String(x.content)))) out.orchMail = true;
          if (last.role === 'tool' && /Orquestração encerrada/.test(String(last.content))) { m.content = 'Pronto.'; return {}; }
          if (last.role === 'user' && /Evento:/.test(String(last.content))) {
            // só encerra depois de ver o recado (com a máquina lenta ele pode chegar depois das entregas; se não chegar
            // nunca, a orquestração não termina e o teste falha do mesmo jeito)
            if (P.agents.every((a) => a.delivered) && out.orchMail) { m.tool_calls = [call('f', 'orch_finish', { summary: 'Lista feita.' })]; return {}; }
            m.content = 'Anotado.'; return {};
          }
          if (last.role === 'tool') { m.content = 'Lista montada e agentes criados; aguardo.'; return {}; }
          m.tool_calls = [
            call('t', 'orch_tasks', { add: [{ id: 't1', title: 'Portar a.js', detail: 'porte a.js', files: ['src/a.js'] }, { id: 't2', title: 'Testar a.js', detail: 'teste', deps: ['t1'] }, { id: 't3', title: 'Otimizar a.js', detail: 'otimize', files: ['src/a.js'] }, { id: 't4', title: 'Portar b.js', detail: 'b', files: ['src/b.js'] }] }),
            call('w', 'agent_spawn', { task: 'Trabalhe na lista', name: 'w1', pool: true, deliverable: 'as tarefas feitas' }),
            call('x', 'agent_spawn', { task: 'Trabalhe na lista', name: 'w2', pool: true, deliverable: 'as tarefas feitas' }),
          ];
          return {};
        }
        // agentes (modo lista)
        const me = S.convs.find((c) => c.messages.includes(m))?.agentOf?.name || '?';
        const notes = msgs.filter((x) => x.role === 'user' && /Recado de/.test(String(x.content))).map((x) => String(x.content));
        if (notes.length) out.notes[me] = notes;
        if (!/Modo lista/.test(first)) { m.content = 'ok'; return {}; }
        // o recado da equipe entra como nota depois do resultado: o que vale é o último resultado de ferramenta
        const kind = String((last.role === 'tool' ? last : /Recado de/.test(String(last.content)) ? msgs.findLast((x) => x.role === 'tool') : null)?.content || '');
        await new Promise((ok) => setTimeout(ok, 120));
        if (!kind) {
          m.tool_calls = me === 'w1' ? [call('m', 'team_message', { to: 'orquestrador', text: 'achei o formato do pacote' }), call('m', 'team_message', { to: 'w2', text: 'o pacote usa LE' })] : [call('c', 'team_claim', {})];
          return {};
        }
        let mine = kind.match(/Tarefa \[(\w+)\] .* é sua/);
        if (mine) { out.claims.push(me + ':' + mine[1]); m.tool_calls = [call('d', 'team_done', { id: mine[1], result: 'feito por ' + me, check: 'rodei os testes de ' + mine[1] + ' e passaram' })]; return {}; }
        if (/Recado entregue|marcada/.test(kind)) { m.tool_calls = [call('c', 'team_claim', {})]; return {}; }
        if (/Nada para pegar/.test(kind)) {
          const ts = teams[P.id].tasks;
          if (ts.some((t) => t.status !== 'done')) { await new Promise((ok) => setTimeout(ok, 300)); m.tool_calls = [call('c', 'team_claim', {})]; return {}; }
          m.content = '## Relatório\n- O que fiz: as tarefas da lista.\n- Arquivos alterados: src/a.js\n- O que falta: nada.'; return {};
        }
        m.content = '## Relatório\n- O que fiz: nada.'; return {};
      };
      try {
        P = newConv(); P.modelId = 'api_O'; P.title = 'Lista';
        await submit(P, orchStart(P, { text: 'Portar e testar' }));
        const t0 = Date.now();
        while (Date.now() - t0 < 30000 && !(P.orch.status === 'done' && !running(P) && /Pronto/.test(P.messages.at(-1)?.content || ''))) await new Promise((ok) => setTimeout(ok, 200));
        out.status = P.orch.status;
        out.board = teams[P.id].tasks.map((t) => t.id + ':' + t.status);
        out.boardCache = (P.orch.board || []).length;
        out.teamAgents = P.agents.map((a) => agentConv(a.id)?.agentOf?.team === P.id);
        out.pane = (() => { const d = orchPaneData(P); return { board: d.board.length, mail: d.mail.length }; })();
        P.orch.status = 'stopped';
        // juiz por modelo: o agente anda, mas o juiz acha que desviou
        S.settings.orchJudgeMin = 0.001;
        sideAsk = async () => 'DESVIO: está mexendo no arquivo errado (b.js em vez de a.js)';
        const Q = newConv(); Q.title = 'Juiz'; Q.messages.push({ role: 'user', content: 'x' }, { role: 'assistant', content: 'criei' });
        Q.orch = observeState({ text: 'Juiz', status: 'active', at: Date.now(), ledger: { facts: [], guesses: [], plan: [] }, events: [], spawned: 1, nudges: 0 });
        const steps = [];
        for (let i = 0; i < 7; i++) steps.push({ role: 'assistant', content: '', tool_calls: [{ id: 'q' + i, type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'b' + i + '.js' }) } }] }, { role: 'tool', tool_call_id: 'q' + i, name: 'read_file', content: 'conteúdo ' + i });
        const k = observeConversation({ id: uid(), title: 'k', messages: [{ role: 'user', content: 'Objetivo: portar a.js' }, ...steps], bg: { state: 'running' }, agentOf: { parent: Q.id, name: 'k', state: 'running', ts: Date.now() - 60000 } });
        S.convs.push(k); Q.agents = [{ id: k.id, name: 'k', files: [], ts: Date.now() - 60000 }];
        const seen = [];
        streamRaw = async (msgs, tools, m) => { const l = String(msgs.at(-1)?.content || ''); if (/Evento:/.test(l)) seen.push(l); m.content = 'Anotado.'; return {}; };
        const t1 = Date.now();
        while (Date.now() - t1 < 8000 && !seen.length) { orchTick(Q); await new Promise((ok) => setTimeout(ok, 150)); }
        out.drift = seen[0] || '';
        Q.orch.status = 'stopped'; k.bg = null;
      } finally {
        streamRaw = keep.streamRaw; api = keep.api; S.info.apis = keep.apis; S.models.models = keep.models; S.settings.approval = keep.approval; S.settings.apiRoles = keep.roles; sideAsk = keep.side;
        if (keep.judge === undefined) delete S.settings.orchJudgeMin; else S.settings.orchJudgeMin = keep.judge;
        S.curId = keep.prev; renderChat();
      }
      return out;
    });
    backend.toolsReply = null;
    assert.equal(orch4.status, 'done', JSON.stringify(orch4));
    assert.deepEqual(orch4.board, ['t1:done', 't2:done', 't3:done', 't4:done']);
    assert.equal(new Set(orch4.claims.map((c) => c.split(':')[1])).size, 4, 'cada tarefa pega uma vez só');
    assert.ok(orch4.claims.some((c) => c.startsWith('w1')) && orch4.claims.some((c) => c.startsWith('w2')), 'os dois agentes trabalharam na lista');
    assert.ok(orch4.notes.w2?.some((n) => /Recado de w1 pela equipe: o pacote usa LE/.test(n)), 'o recado de w1 chegou a w2 entre os passos');
    assert.equal(orch4.orchMail, true, 'o recado para o orquestrador chegou como evento');
    assert.deepEqual(orch4.teamAgents, [true, true]);
    assert.equal(orch4.boardCache, 4);
    assert.deepEqual(orch4.pane, { board: 4, mail: 2 });
    assert.match(orch4.drift, /parece travado[\s\S]*o juiz acha que desviou: está mexendo no arquivo errado/);
    console.log('Orquestrador fase 4: lista compartilhada com trava e dependências, recados entre agentes e para o orquestrador, modo lista e juiz por modelo: ok.');

    // Equipe fora do /orquestrar: a conversa principal é o líder. team_board monta o quadro; agentes com pool pegam
    // tarefas dele (trava e dependências), trocam recados, e o recado para "líder" entra no próximo turno da conversa
    backend.toolsReply = () => ({ tools: ['read_file', 'team_board', 'agent_spawn', 'agent_wait'].map((name) => ({ type: 'function', function: { name, parameters: { type: 'object', properties: {} } } })), meta: Object.fromEntries(['read_file', 'team_board', 'agent_spawn', 'agent_wait'].map((n) => [n, { source: 'builtin', group: n === 'read_file' ? 'read' : 'explore', mutating: false }])) });
    const lead = await page.evaluate(async () => {
      const keep = { streamRaw, api, approval: S.settings.approval, prev: S.curId };
      S.settings.approval = 'never';
      const teams = {};
      const teamOp = (b) => {
        const t = teams[b.team] ||= { tasks: [], mail: [], next: 0 };
        const ok = (x) => x.status === 'open' && (x.deps || []).every((d) => t.tasks.find((y) => y.id === d)?.status === 'done');
        if (b.op === 'list') return { tasks: t.tasks };
        if (b.op === 'upsert') { for (const x of b.tasks) { const i = t.tasks.findIndex((y) => y.id === x.id); const n = { status: 'open', owner: '', deps: [], files: [], ...(i >= 0 ? t.tasks[i] : {}), ...x }; if (i >= 0) t.tasks[i] = n; else t.tasks.push(n); } return { tasks: t.tasks }; }
        if (b.op === 'claim') { const x = t.tasks.find(ok); if (!x) return { none: 'não há tarefas livres' }; x.status = 'claimed'; x.owner = b.who; return { task: x }; }
        if (b.op === 'done') { const x = t.tasks.find((y) => y.id === b.id); if (x.owner !== b.who) throw new Error('não é sua'); x.status = b.status || 'done'; x.result = b.result; return { task: x }; }
        if (b.op === 'send') { const m = { id: ++t.next, at: Date.now(), from: b.from, to: b.to, text: b.text }; t.mail.push(m); return { mail: m }; }
        if (b.op === 'inbox') return { mail: t.mail.filter((m) => m.id > (b.since || 0) && m.from !== b.to && (m.to === b.to || m.to === 'todos')), last: t.next };
        if (b.op === 'log') return { mail: t.mail.filter((m) => m.id > (b.since || 0)), last: t.next };
      };
      const out = { claims: [], leadTools: [], agentTools: [], leadNotes: [], firstAsk: {} };
      api = async (path, body) => {
        if (path === '/api/jobs/start') throw new Error('sem executor');
        if (path === '/api/team') return teamOp(body);
        return keep.api(path, body);
      };
      const call = (id, name, args) => ({ id: id + Math.random().toString(36).slice(2, 6), type: 'function', function: { name, arguments: JSON.stringify(args) } });
      let P;
      streamRaw = async (msgs, tools, m) => {
        if (!tools?.length) { m.content = 'ok'; return {}; }
        const conv = S.convs.find((c) => c.messages.includes(m));
        const last = msgs.at(-1);
        const names = tools.map((t) => t.function?.name);
        if (!conv?.agentOf) {
          out.leadTools = names;
          const notes = msgs.filter((x) => x.role === 'user' && /Recado de/.test(String(x.content))).map((x) => String(x.content));
          if (notes.length) out.leadNotes = notes;
          if (/E aí\?/.test(String(msgs.findLast((x) => x.role === 'user' && !/Recado de|Nota do studio/.test(String(x.content)))?.content || ''))) { m.content = 'Os agentes terminaram.'; return {}; }
          if (last.role === 'tool') { m.content = 'Quadro montado e agentes chamados; aguardo.'; return {}; }
          m.tool_calls = [
            call('b', 'team_board', { add: [{ id: 't1', title: 'Portar a.js', detail: 'porte a.js', files: ['src/a.js'] }, { id: 't2', title: 'Testar a.js', detail: 'teste', deps: ['t1'] }, { id: 't3', title: 'Portar b.js', detail: 'b', files: ['src/b.js'] }] }),
            call('w', 'agent_spawn', { task: 'Trabalhe no quadro', name: 'w1', pool: true }),
            call('x', 'agent_spawn', { task: 'Trabalhe no quadro', name: 'w2', pool: true }),
          ];
          return {};
        }
        const me = conv.agentOf.name;
        out.agentTools = names;
        out.firstAsk[me] ||= String(msgs.find((x) => x.role === 'user')?.content || '');
        const kind = String((last.role === 'tool' ? last : msgs.findLast((x) => x.role === 'tool'))?.content || '');
        await new Promise((ok) => setTimeout(ok, 100));
        if (!kind) { m.tool_calls = me === 'w1' ? [call('m', 'team_message', { to: 'líder', text: 'o pacote usa LE' })] : [call('c', 'team_claim', {})]; return {}; }
        const mine = kind.match(/Tarefa \[(\w+)\] .* é sua/);
        if (mine) { out.claims.push(me + ':' + mine[1]); m.tool_calls = [call('d', 'team_done', { id: mine[1], result: 'feito e conferido por ' + me, check: 'abri o arquivo de ' + mine[1] + ' e rodei o teste' })]; return {}; }
        if (/Recado entregue|marcada/.test(kind)) { m.tool_calls = [call('c', 'team_claim', {})]; return {}; }
        if (/Nada para pegar/.test(kind)) {
          if (teams[P.id].tasks.some((t) => t.status !== 'done')) { await new Promise((ok) => setTimeout(ok, 250)); m.tool_calls = [call('c', 'team_claim', {})]; return {}; }
          m.content = '## Relatório\n- O que fiz: as tarefas do quadro.\n- Como conferi: cada uma.\n- O que falta: nada.'; return {};
        }
        m.content = '## Relatório\n- O que fiz: nada.'; return {};
      };
      try {
        P = newConv(); P.title = 'Equipe';
        await submit(P, { content: 'Portar a.js e b.js', parts: [{ t: 'text', v: 'Portar a.js e b.js' }], refs: [], noBg: true });
        const t0 = Date.now();
        const done = () => (P.agents || []).length === 2 && P.agents.every((a) => agentState(agentConv(a.id)) === 'done');
        while (Date.now() - t0 < 30000 && (!done() || running(P))) await new Promise((ok) => setTimeout(ok, 200));
        out.board = teams[P.id].tasks.map((t) => t.id + ':' + t.status);
        out.cache = (P.team?.board || []).length;
        out.teamAgents = P.agents.map((a) => agentConv(a.id)?.agentOf?.team === P.id);
        // o recado para "líder" entra no próximo turno da conversa principal
        await submit(P, { content: 'E aí?', parts: [{ t: 'text', v: 'E aí?' }], refs: [], noBg: true });
        const t1 = Date.now();
        while (Date.now() - t1 < 8000 && running(P)) await new Promise((ok) => setTimeout(ok, 100));
        out.seen = P.team?.mailSeen || 0;
      } finally {
        streamRaw = keep.streamRaw; api = keep.api; S.settings.approval = keep.approval;
        S.curId = keep.prev; renderChat();
      }
      return out;
    });
    backend.toolsReply = null;
    assert.deepEqual(lead.board, ['t1:done', 't2:done', 't3:done'], JSON.stringify(lead));
    assert.equal(new Set(lead.claims.map((c) => c.split(':')[1])).size, 3, 'cada tarefa pega uma vez só');
    assert.ok(lead.claims.indexOf(lead.claims.find((c) => c.endsWith(':t2'))) > lead.claims.indexOf(lead.claims.find((c) => c.endsWith(':t1'))), 't2 só depois de t1');
    assert.deepEqual(lead.teamAgents, [true, true], 'os agentes entraram na equipe da conversa');
    assert.equal(lead.cache, 3, 'o quadro fica salvo na conversa');
    assert.ok(lead.leadTools.includes('team_board'));
    assert.ok(!lead.agentTools.includes('team_board') && lead.agentTools.includes('team_claim'), 'o quadro é do líder; os agentes pegam e marcam');
    assert.match(lead.firstAsk.w1, /equipe desta conversa[\s\S]*"líder"/);
    assert.match(lead.firstAsk.w1, /Modo lista/);
    assert.ok(lead.leadNotes.some((n) => /Recado de w1 pela equipe: o pacote usa LE/.test(n)), 'o recado para o líder entrou no turno dele');
    assert.ok(lead.seen >= 1);
    console.log('Equipe na conversa: quadro do líder (team_board), agentes com pool pegam com trava e dependências, recado para o líder: ok.');

    // Equipe, etapa 2: o colega que termina fica ocioso e acorda sozinho com tarefa nova no quadro; feita só com
    // check (como conferiu); não encerra com tarefa na mão; o Autônomo revisa antes de encerrar; a barra mostra a
    // tarefa e o ocioso pela reatividade
    backend.toolsReply = () => ({ tools: ['read_file', 'team_board', 'agent_spawn'].map((name) => ({ type: 'function', function: { name, parameters: { type: 'object', properties: {} } } })), meta: Object.fromEntries(['read_file', 'team_board', 'agent_spawn'].map((n) => [n, { source: 'builtin', group: n === 'read_file' ? 'read' : 'explore', mutating: false }])) });
    const cycle = await page.evaluate(async () => {
      const keep = { streamRaw, api, approval: S.settings.approval, prev: S.curId };
      S.settings.approval = 'never';
      const teams = {};
      const teamOp = (b) => {
        const t = teams[b.team] ||= { tasks: [], mail: [], next: 0 };
        const ok = (x) => x.status === 'open' && (x.deps || []).every((d) => t.tasks.find((y) => y.id === d)?.status === 'done');
        if (b.op === 'list') return { tasks: t.tasks };
        if (b.op === 'upsert') { for (const x of b.tasks) { const i = t.tasks.findIndex((y) => y.id === x.id); const n = { status: 'open', owner: '', deps: [], files: [], ...(i >= 0 ? t.tasks[i] : {}), ...x }; if (i >= 0) t.tasks[i] = n; else t.tasks.push(n); } return { tasks: t.tasks }; }
        if (b.op === 'claim') { const x = t.tasks.find(ok); if (!x) return { none: 'não há tarefas livres' }; x.status = 'claimed'; x.owner = b.who; return { task: x }; }
        if (b.op === 'done') { const x = t.tasks.find((y) => y.id === b.id); x.status = b.status || 'done'; x.result = b.result; return { task: x }; }
        if (b.op === 'send') { const m = { id: ++t.next, at: Date.now(), from: b.from, to: b.to, text: b.text }; t.mail.push(m); return { mail: m }; }
        if (b.op === 'inbox') return { mail: t.mail.filter((m) => m.id > (b.since || 0) && m.from !== b.to && (m.to === b.to || m.to === 'todos')), last: t.next };
        if (b.op === 'log') return { mail: t.mail.filter((m) => m.id > (b.since || 0)), last: t.next };
      };
      const out = { noCheck: 0, held: 0, review: 0, leadReports: 0, claims: [] };
      const seenReports = new Set();
      api = async (path, body) => {
        if (path === '/api/jobs/start') throw new Error('sem executor');
        if (path === '/api/team') return teamOp(body);
        return keep.api(path, body);
      };
      const call = (id, name, args) => ({ id: id + Math.random().toString(36).slice(2, 6), type: 'function', function: { name, arguments: JSON.stringify(args) } });
      let P;
      const wait = async (fn, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms && !fn()) await new Promise((ok) => setTimeout(ok, 120)); return fn(); };
      streamRaw = async (msgs, tools, m) => {
        // relatório final sem ferramentas (depois da última tarefa): o relatório diz o que fez
        if (!tools?.length) { m.content = S.convs.find((c) => c.messages.includes(m))?.agentOf ? '## Relatório\n- O que fiz: ' + [...new Set(out.claims)].join(', ') + '.\n- Como conferi: cada uma.' : 'ok'; return {}; }
        const conv = S.convs.find((c) => c.messages.includes(m));
        const last = msgs.at(-1);
        if (!conv?.agentOf) {
          // o mesmo relatório pode voltar em mais de uma chamada do líder (verificador): conta relatórios distintos
          const rep = msgs.findLast((x) => x.role === 'user' && /agentes que você criou terminaram/.test(String(x.content || '')));
          if (rep && !seenReports.has(String(rep.content))) { seenReports.add(String(rep.content)); out.leadReports = seenReports.size; out.t2Seen = teams[P.id].tasks.find((t) => t.id === 't2')?.status || ''; }
          if (/agentes que você criou terminaram/.test(String(last.content || ''))) { m.content = 'Equipe concluiu.'; return {}; }
          if (last.role === 'tool') { m.content = 'Quadro montado; aguardo.'; return {}; }
          m.tool_calls = [call('b', 'team_board', { add: [{ id: 't1', title: 'Portar a.js', detail: 'porte' }] }), call('w', 'agent_spawn', { task: 'Trabalhe no quadro', name: 'w1', pool: true })];
          return {};
        }
        if (conv.agentOf.name === 'auto') {
          // Autônomo: a primeira resposta já parece relatório; a revisão faz ele conferir antes
          if (msgs.some((x) => /antes de encerrar, revise/.test(String(x.content)))) { out.review++; m.content = '## Relatório\n- O que fiz: tudo.\n- Como conferi: rodei os testes.'; return {}; }
          m.content = '## Relatório\n- O que fiz: concluí a tarefa.'; return {};
        }
        const me = conv.agentOf.name;
        const kind = String((last.role === 'tool' ? last : msgs.findLast((x) => x.role === 'tool'))?.content || '');
        const lastUser = String(msgs.findLast((x) => x.role === 'user')?.content || '');
        await new Promise((ok) => setTimeout(ok, 80));
        if (last.role === 'user' && /ainda está com você no quadro/.test(lastUser)) { out.held++; }
        const mine = kind.match(/Tarefa \[(\w+)\] .* é sua/);
        if (mine) {
          out.claims.push(mine[1]);
          // t1: tenta encerrar com a tarefa na mão (o studio lembra); depois marca sem check (recusado) e com check
          if (mine[1] === 't1' && !out.held) { m.content = '## Relatório\n- O que fiz: comecei t1.'; return {}; }
          m.tool_calls = [call('d', 'team_done', { id: mine[1], result: 'feito' })]; return {};
        }
        if (/Antes de marcar \[(\w+)\] como feita/.test(kind)) { out.noCheck++; const id = kind.match(/\[(\w+)\]/)[1]; m.tool_calls = [call('d', 'team_done', { id, result: 'feito', check: 'rodei o teste de ' + id + ' e passou' })]; return {}; }
        if (/ainda está com você/.test(lastUser) && last.role === 'user') { const id = lastUser.match(/\[(\w+)\]/)[1]; m.tool_calls = [call('d', 'team_done', { id, result: 'feito' })]; return {}; }
        if (/marcada/.test(kind) || (last.role === 'user' && /voltou a trabalhar/.test(lastUser)) || !kind) { m.tool_calls = [call('c', 'team_claim', {})]; return {}; }
        if (/Nada para pegar/.test(kind)) { m.content = '## Relatório\n- O que fiz: ' + [...new Set(out.claims)].join(', ') + '.\n- Como conferi: cada uma.'; return {}; }
        m.content = '## Relatório\n- O que fiz: nada.'; return {};
      };
      try {
        P = newConv(); P.title = 'Ciclo';
        await submit(P, { content: 'Portar', parts: [{ t: 'text', v: 'Portar' }], refs: [], noBg: true });
        const w1 = () => agentConv(P.agents?.[0]?.id);
        await wait(() => w1() && agentState(w1()) === 'done' && teams[P.id].tasks[0]?.status === 'done');
        out.idleFirst = agentState(w1());
        out.t1 = teams[P.id].tasks[0].status;
        out.t1Result = teams[P.id].tasks[0].result;
        // sem mais nada no quadro, o relatório vai ao líder uma vez
        await wait(() => out.leadReports >= 1 && P.agents[0].delivered && !running(P));
        await new Promise((ok) => setTimeout(ok, 2500));
        out.reportsBeforeT2 = out.leadReports;
        // o líder põe tarefa nova no quadro: o colega ocioso acorda sozinho, pega, confere e marca; o segundo
        // relatório só chega quando t2 está feita e ele volta a ficar ocioso
        out.t2Seen = '';
        await teamBoard({ add: [{ id: 't2', title: 'Testar a.js', detail: 'teste' }] }, { conv: S.convs.find((c) => c.id === P.id) });
        await wait(() => teams[P.id].tasks.find((t) => t.id === 't2')?.status === 'done' && out.leadReports > out.reportsBeforeT2 && P.agents[0].delivered && !running(P), 20000);
        out.newReports = out.leadReports - out.reportsBeforeT2;
        out.t2AtSecondReport = out.t2Seen;
        out.t2 = teams[P.id].tasks.find((t) => t.id === 't2').status;
        out.wakes = w1().agentOf.wakes || 0;
        out.wokeMsg = w1().messages.some((x) => x.role === 'user' && /voltou a trabalhar/.test(String(x.content)));
        // Autônomo fora de equipe: revisão antes de encerrar
        const A = observeConversation({ id: uid(), title: 'auto', messages: [{ role: 'user', content: 'Faça a tarefa' }], agentOf: { parent: P.id, name: 'auto', route: { policy: 'autonomous', recipients: [] }, state: 'running', ts: Date.now() } });
        S.convs.push(A);
        await runAgent(A);
        out.autoNotes = A.messages.filter((x) => x.note && /antes de encerrar, revise/.test(String(x.content))).length;
        S.convs = observeState(S.convs.filter((c) => c.id !== A.id));
      } finally {
        streamRaw = keep.streamRaw; api = keep.api; S.settings.approval = keep.approval;
      }
      out.convId = P.id;
      return out;
    });
    backend.toolsReply = null;
    assert.equal(cycle.idleFirst, 'done', JSON.stringify(cycle));
    assert.equal(cycle.t1, 'done');
    assert.match(cycle.t1Result, /Como conferiu: rodei o teste de t1/);
    assert.ok(cycle.held >= 1, 'não encerra com tarefa do quadro na mão');
    assert.ok(cycle.noCheck >= 1, 'feita sem check é recusada');
    assert.equal(cycle.t2, 'done', JSON.stringify(cycle));
    assert.equal(cycle.wakes, 1, 'o colega ocioso acordou uma vez com a tarefa nova');
    assert.ok(cycle.wokeMsg);
    assert.ok(cycle.reportsBeforeT2 >= 1, 'sem nada no quadro, o relatório foi ao líder');
    assert.equal(cycle.newReports, 1, 'depois da tarefa nova, um relatório só');
    assert.equal(cycle.t2AtSecondReport, 'done', 'o relatório só chega com a tarefa nova feita, não no meio');
    assert.equal(cycle.autoNotes, 1, 'o Autônomo revisa uma vez antes de encerrar');
    assert.equal(cycle.review, 1);

    // a barra: tarefa do quadro na pílula (com transição) enquanto trabalha; ocioso quando termina
    await page.evaluate((id) => {
      const P = S.convs.find((c) => c.id === id);
      selectConv(P.id);
      const a = P.agents[0];
      const c = agentConv(a.id);
      a.targetId = 'model:w1';
      S.models.models.push({ id: 'w1', model: 'w1.gguf', name: 'w1' });
      P.agentRoster = [{ id: 'model:w1', name: 'w1', mode: 'persistent', policy: 'specialist', paused: false }];
      c.agentOf = { ...c.agentOf, state: 'running', ts: Date.now() };
      P.team = { ...P.team, board: [{ id: 't3', title: 'Documentar a.js', status: 'claimed', owner: 'w1' }] };
    }, cycle.convId);
    const barView = page.viewportSize();
    const barShot = async (path) => {
      const r = await page.evaluate(() => { const a = document.querySelector('.agent-roster').getBoundingClientRect(); const b = document.querySelector('#composer').getBoundingClientRect(); return { x: Math.min(a.x, b.x) - 8, y: a.y - 8, width: Math.max(a.right, b.right) - Math.min(a.x, b.x) + 16, height: b.bottom - a.y + 16 }; });
      await page.screenshot({ path, clip: r });
    };
    await page.setViewportSize({ width: 1100, height: 720 });
    const pill = page.locator('.agent-roster .roster-pill').first();
    await pill.locator('.activity.working').waitFor();
    assert.match(await pill.getAttribute('title'), /Documentar a\.js/);
    assert.equal(await pill.locator('.roster-task').count(), 0, 'a atividade fica na faixa e na aba, não na pílula');
    assert.equal(await pill.locator('.activity.working').count(), 1);
    await page.waitForTimeout(450); // a barra e a tarefa terminam de entrar
    await barShot('/tmp/equipe-barra-trabalhando.png');
    await page.evaluate((id) => {
      const P = S.convs.find((c) => c.id === id);
      const c = agentConv(P.agents[0].id);
      P.team = { ...P.team, board: [{ id: 't3', title: 'Documentar a.js', status: 'done', owner: 'w1' }] };
      c.agentOf = { ...c.agentOf, state: 'done' };
    }, cycle.convId);
    await pill.locator('.activity.idle').waitFor();
    assert.match(await pill.locator('.activity').getAttribute('aria-label'), /Ocioso|Idle/);
    await page.waitForTimeout(450);
    await barShot('/tmp/equipe-barra-ocioso.png');
    await page.screenshot({ path: '/tmp/equipe-tela-ocioso.png' });
    await page.setViewportSize(barView);
    await page.evaluate((id) => { const P = S.convs.find((c) => c.id === id); P.agentRoster = []; S.models.models = S.models.models.filter((m) => m.id !== 'w1'); }, cycle.convId);
    console.log('Equipe, etapa 2: ocioso e acordado com tarefa nova, feita só com check, não encerra com tarefa na mão, revisão do Autônomo e a barra: ok.');

    // Equipe, etapa 3: o quadro na conversa, acima da barra. Reativo ao conv.team.board, com animações (linha nova
    // entra, a etiqueta troca, a linha pisca), recolhe e não redesenha a conversa
    const boardView = page.viewportSize();
    await page.setViewportSize({ width: 1100, height: 760 });
    await page.evaluate(() => {
      const P = newConv(); P.title = 'Quadro';
      P.messages.push({ role: 'user', content: 'Portar e testar' }, { role: 'assistant', content: 'Montei o quadro.' });
      selectConv(P.id);
      window.__boardRenders = 0; window.__boardKeep = renderMessages;
      renderMessages = (...a) => { window.__boardRenders++; return window.__boardKeep(...a); };
      P.team = { board: [
        { id: 't1', title: 'Portar pagamentos.js', status: 'done', owner: 'Inkling', result: 'feito\nComo conferiu: npm test passou' },
        { id: 't2', title: 'Testar pagamentos', status: 'claimed', owner: 'Step5', deps: ['t1'] },
        { id: 't3', title: 'Atualizar a documentação', status: 'open' },
      ] };
    });
    assert.equal(await page.locator('#composer-notices .team-board').count(), 0, 'o quadro não fica mais acima da caixa');
    await page.evaluate(() => openAgentsTab('team'));
    // na Equipe, a aba Agentes resume o quadro; o quadro mora na aba Tarefas, que aparece com o número das que faltam
    await page.locator('#ws-agents .ag-board').waitFor();
    assert.match(await page.locator('#ws-agents .ag-board').innerText(), /1 de 3 tarefas feitas/);
    assert.equal(await page.locator('#ws-agents .team-board').count(), 0, 'o quadro não fica duplicado na aba Agentes');
    assert.equal((await page.locator('.ws-tabs button[data-tab="tasks"] .wt-badge').textContent()).trim(), '2');
    await page.locator('#ws-agents .ag-board').click();
    await page.waitForFunction(() => S.wsTab === 'tasks');
    const tb = page.locator('#ws-tasks .tk-pane');
    await tb.waitFor();
    // grupos por estado: em andamento e a fazer abertos, as feitas recolhidas
    assert.deepEqual(await tb.locator('.tk-group').evaluateAll((els) => els.map((e) => e.dataset.group)), ['claimed', 'open', 'done']);
    assert.equal(await tb.locator('.tk-task').count(), 2, 'as feitas começam recolhidas');
    assert.match(await tb.locator('[data-task="t2"]').innerText(), /Step5/);
    assert.match(await tb.locator('.tk-foot').innerText(), /1 de 3|1 of 3/);
    await tb.locator('.tk-group[data-group="done"] .tk-head').click();
    await tb.locator('[data-task="t1"]').waitFor();
    assert.equal(await tb.locator('.tk-task').count(), 3);
    // abrir uma tarefa mostra o detalhe
    await tb.locator('[data-task="t1"] .tk-line').click();
    await tb.locator('[data-task="t1"] .tk-detail').waitFor();
    assert.match(await tb.locator('[data-task="t1"] .tk-detail').innerText(), /npm test passou/);
    await page.waitForTimeout(400);
    await page.screenshot({ path: '/tmp/equipe-quadro.png' });
    // Step5 termina t2: a linha muda de grupo e pisca; o número da aba cai; t4 entra; t3 sai
    await page.evaluate(() => {
      const P = cur();
      P.team = { ...P.team, board: P.team.board.map((t) => t.id === 't2' ? { ...t, status: 'done', result: 'ok\nComo conferiu: testes passando' } : t) };
    });
    await tb.locator('.tk-group[data-group="done"] [data-task="t2"].flash').waitFor();
    await page.waitForFunction(() => /2 de 3|2 of 3/.test(document.querySelector('#ws-tasks .tk-foot').textContent));
    await page.waitForFunction(() => document.querySelector('.ws-tabs button[data-tab="tasks"] .wt-badge')?.textContent.trim() === '1');
    await page.evaluate(() => { const P = cur(); P.team = { ...P.team, board: [...P.team.board.filter((t) => t.id !== 't3'), { id: 't4', title: 'Revisar a API', status: 'open' }] }; });
    await page.waitForFunction(() => document.querySelector('#ws-tasks [data-task="t4"]') && !document.querySelector('#ws-tasks [data-task="t3"]'));
    await page.screenshot({ path: '/tmp/equipe-quadro-tela.png' });
    // recolher e abrir um grupo
    await tb.locator('.tk-group[data-group="open"] .tk-head').click();
    await tb.locator('[data-task="t4"]').waitFor({ state: 'detached' });
    assert.equal(await tb.locator('.tk-group[data-group="open"] .tk-head').getAttribute('aria-expanded'), 'false');
    await tb.locator('.tk-group[data-group="open"] .tk-head').click();
    await tb.locator('[data-task="t4"]').waitFor();
    // bloqueada sobe para o topo
    await page.evaluate(() => { const P = cur(); P.team = { ...P.team, board: P.team.board.map((t) => t.id === 't4' ? { ...t, status: 'blocked', result: 'falta a chave' } : t) }; });
    await page.waitForFunction(() => document.querySelector('#ws-tasks .tk-group')?.dataset.group === 'blocked');
    // celular
    await page.setViewportSize({ width: 320, height: 640 });
    await tb.locator('.tk-task').first().waitFor();
    const over = await page.evaluate(() => { const el = document.querySelector('#ws-tasks'); return el.scrollWidth > el.clientWidth + 1; });
    assert.equal(over, false, 'cabe a 320 px');
    await page.waitForTimeout(300);
    await page.screenshot({ path: '/tmp/equipe-quadro-320.png' });
    assert.equal(await page.evaluate(() => window.__boardRenders), 0, 'o quadro muda sem renderMessages');
    // no /orquestrar quem mostra é o painel da orquestração
    await page.evaluate(() => { cur().orch = observeState({ status: 'stopped', text: 'x', ledger: { facts: [], guesses: [], plan: [] }, events: [] }); });
    await tb.waitFor({ state: 'detached' });
    await page.evaluate(() => { renderMessages = window.__boardKeep; const P = cur(); delete P.orch; P.team = null; });
    await page.setViewportSize(boardView);
    await page.evaluate(() => { setWsTab('files'); if (S.wsDrawer) closeDrawers(); });
    console.log('Equipe, etapa 3: quadro na conversa, reativo e animado (etiqueta, linha nova e saída), recolhe e cabe a 320 px: ok.');

    // Equipe, etapa 4: passar a vez (Swarm). O líder passa a vez ao Inkling, que assume a conversa com a personalidade
    // dele, conversa direto e devolve; a faixa e a pílula acompanham pela reatividade; os botões fazem o mesmo
    backend.toolsReply = () => ({ tools: ['read_file', 'agent_handoff'].map((name) => ({ type: 'function', function: { name, parameters: { type: 'object', properties: {} } } })), meta: Object.fromEntries(['read_file', 'agent_handoff'].map((n) => [n, { source: 'builtin', group: n === 'read_file' ? 'read' : 'explore', mutating: false }])) });
    const turnView = page.viewportSize();
    await page.setViewportSize({ width: 1100, height: 760 });
    const turnId = await page.evaluate(() => {
      window.__turnKeep = { streamRaw, approval: S.settings.approval };
      S.settings.approval = 'never';
      S.personas.push(observeState({ id: 'ink-h', name: 'InklingH', color: '#5b5bd6', icon: 'code', prompt: 'Você é o Inkling.', agent: { on: true, groups: ['read'], desc: 'revisa código' } }));
      const P = newConv(); P.title = 'Vez';
      P.agentRoster = [{ id: 'persona:ink-h', name: 'InklingH', mode: 'persistent', policy: 'specialist', paused: false }];
      selectConv(P.id);
      window.__turn = { sys: [], said: [] };
      const call = (name, args) => ({ id: 'h' + Math.random().toString(36).slice(2, 7), type: 'function', function: { name, arguments: JSON.stringify(args) } });
      streamRaw = async (msgs, tools, m) => {
        if (!tools?.length) { m.content = 'ok'; return {}; }
        const sys = String(msgs.find((x) => x.role === 'system')?.content || '');
        const last = msgs.at(-1);
        const lastUser = String(msgs.findLast((x) => x.role === 'user')?.content || '');
        const conv = S.convs.find((c) => c.messages.includes(m));
        const inkling = conv?.personaId === 'ink-h';
        const canHandoff = tools.some(t => t.function?.name === 'agent_handoff');
        const directRequest = /\bagent_handoff\b[^.\n]*usuário pedir[^.\n]*falar diretamente/i.test(sys);
        const knowsTurn = /Você está com a vez nesta conversa como InklingH/.test(sys);
        window.__turn.sys.push(inkling ? (knowsTurn ? 'I:vez' : 'I:-') : (canHandoff && directRequest ? 'L:dica' : 'L:-'));
        if (last.role === 'tool') { m.content = inkling ? 'Devolvendo ao líder.' : 'Passando ao Inkling.'; return {}; }
        if (inkling) {
          if (/pode devolver/.test(lastUser)) { m.tool_calls = [call('agent_handoff', { to: 'líder', reason: 'revisão feita' })]; return {}; }
          m.content = /passou a vez a você/.test(lastUser) ? 'Oi, aqui é o Inkling.' : 'Inkling: revisei o menu.'; return {};
        }
        if (/devolveu a vez a você/.test(lastUser)) { m.content = 'De volta com o líder.'; return {}; }
        if (/quero falar com o Inkling/.test(lastUser)) { m.tool_calls = [call('agent_handoff', { to: 'InklingH', reason: 'revisão do menu' })]; return {}; }
        m.content = 'Líder aqui.'; return {};
      };
      return P.id;
    });
    const said = (text) => page.waitForFunction(([id, t]) => { const P = S.convs.find((c) => c.id === id); return !running(P) && P.messages.some((x) => x.role === 'assistant' && String(x.content).includes(t)); }, [turnId, text], { timeout: 15000 });
    const ask = (text) => page.evaluate(([id, t]) => { const P = S.convs.find((c) => c.id === id); return submit(P, { content: t, parts: [{ t: 'text', v: t }], refs: [], noBg: true }); }, [turnId, text]);
    await ask('quero falar com o Inkling');
    await said('Oi, aqui é o Inkling.');
    const handoffBar = page.locator('#handoffbar');
    await handoffBar.waitFor();
    assert.match(await handoffBar.innerText(), /Falando com InklingH|Talking to InklingH/);
    const turnPill = page.locator('.agent-roster .roster-pill.has-turn');
    await turnPill.waitFor();
    assert.match(await turnPill.innerText(), /Com a vez|Has the turn/);
    const st1 = await page.evaluate((id) => { const P = S.convs.find((c) => c.id === id); return { h: P.handoff?.name, persona: P.personaId, notices: P.messages.filter((x) => x.role === 'notice').map((x) => x.content) }; }, turnId);
    assert.equal(st1.h, 'InklingH');
    assert.equal(st1.persona, 'ink-h', 'a personalidade do agente assume a conversa');
    assert.ok(st1.notices.some((n) => /A vez agora é de InklingH/.test(n)));
    await page.waitForTimeout(450);
    const turnShot = async (path) => {
      const r = await page.evaluate(() => { const a = document.querySelector('#handoffbar') || document.querySelector('.agent-roster'); const b = document.querySelector('#composer').getBoundingClientRect(); const ra = a.getBoundingClientRect(); return { x: Math.max(0, b.x - 8), y: Math.max(0, ra.y - 170), width: b.width + 16, height: b.bottom - ra.y + 186 }; });
      await page.screenshot({ path, clip: r });
    };
    await turnShot('/tmp/equipe-vez.png');
    // conversando direto com o Inkling; ele devolve
    await ask('obrigado, pode devolver');
    await said('De volta com o líder.');
    await handoffBar.waitFor({ state: 'detached' });
    await turnPill.waitFor({ state: 'detached' });
    const st2 = await page.evaluate((id) => { const P = S.convs.find((c) => c.id === id); return { h: P.handoff, persona: P.personaId, notices: P.messages.filter((x) => x.role === 'notice').length, sys: window.__turn.sys }; }, turnId);
    assert.equal(st2.h, null);
    assert.equal(st2.persona, null, 'a personalidade do líder volta');
    assert.equal(st2.notices, 2);
    assert.ok(st2.sys.includes('I:vez'), 'quem está com a vez sabe disso (e como devolver): ' + st2.sys.join(','));
    assert.equal(st2.sys[0], 'L:dica', 'o líder recebe agent_handoff e a orientação de só passar a vez a pedido do usuário');
    // pelos botões: a pílula passa a vez, a faixa devolve
    await page.locator('.agent-roster .roster-pill').first().click();
    await page.locator('.roster-settings .turn-btn').click();
    await handoffBar.waitFor();
    await page.locator('.agent-roster .roster-pill.has-turn').waitFor();
    await handoffBar.getByRole('button', { name: /Devolver ao líder|Give back to the lead/ }).click();
    await handoffBar.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate((id) => S.convs.find((c) => c.id === id).personaId, turnId), null);
    await page.evaluate(() => { streamRaw = window.__turnKeep.streamRaw; S.settings.approval = window.__turnKeep.approval; S.personas = observePersonas(S.personas.filter((p) => p.id !== 'ink-h')); cur().agentRoster = []; });
    backend.toolsReply = null;
    await page.setViewportSize(turnView);
    console.log('Equipe, etapa 4: passar a vez ao agente (persona e faixa), conversar direto, devolver, e pelos botões: ok.');

    // Equipe, etapa 5: um sistema só. A equipe de conversa entra na tela Equipes (com o mesmo quadro, reativo) e o
    // /orquestrar usa o mesmo quadro (team_board)
    const unifyView = page.viewportSize();
    await page.setViewportSize({ width: 1280, height: 800 });
    const unifyId = await page.evaluate(() => {
      const P = newConv(); P.title = 'Equipe da conversa';
      P.messages.push({ role: 'user', content: 'Portar pagamentos e documentar' }, { role: 'assistant', content: 'Montei o quadro.' });
      P.team = { ts: Date.now(), board: [
        { id: 't1', title: 'Portar pagamentos.js', status: 'done', owner: 'Inkling', result: 'ok\nComo conferiu: npm test' },
        { id: 't2', title: 'Documentar a API', status: 'claimed', owner: 'Step5' },
      ] };
      S.coordSel = P.id; setView('coord');
      return P.id;
    });
    const teamItem = page.locator('#view-coord .ci-title', { hasText: 'Portar pagamentos e documentar' });
    await teamItem.waitFor();
    const teamCard = page.locator('#view-coord button').filter({ has: page.locator('.ci-title', { hasText: 'Portar pagamentos e documentar' }) });
    assert.match(await teamCard.innerText(), /Equipe|Team/);
    assert.match(await teamCard.innerText(), /1 de 2|1 of 2/);
    await teamCard.click();
    const teamPane = page.locator('#view-coord .team-pane .team-board');
    await teamPane.waitFor();
    assert.equal(await teamPane.locator('.tb-task').count(), 2);
    // o quadro do painel acompanha a conversa sem redesenhar a página
    await page.evaluate((id) => { const P = S.convs.find((c) => c.id === id); P.team = { ...P.team, board: P.team.board.map((t) => ({ ...t, status: 'done', result: 'ok\nComo conferiu: li a página' })) }; }, unifyId);
    await page.waitForFunction(() => /2 de 2|2 of 2/.test(document.querySelector('#view-coord .team-pane .tb-head small')?.textContent || ''));
    await page.waitForTimeout(400);
    await page.screenshot({ path: '/tmp/equipe-tela-equipes.png' });
    assert.ok(await page.locator('#view-coord .coord-acts').getByRole('button', { name: /Abrir a conversa|Open the chat/ }).count() >= 1);
    // o orquestrador recebe o mesmo quadro
    assert.equal(await page.evaluate(() => ORCH_TOOLS.has('team_board') && ORCH_TOOLS.has('orch_tasks')), true);
    await page.evaluate((id) => { const P = S.convs.find((c) => c.id === id); P.team = null; setView('chat'); }, unifyId);
    await page.setViewportSize(unifyView);
    console.log('Equipe, etapa 5: a equipe de conversa na tela Equipes (mesmo quadro, reativo) e o /orquestrar no mesmo quadro: ok.');

    // Toda delegação vira tarefa no quadro: o líder só usa agent_spawn (sem team_board), e mesmo assim a tarefa entra
    // no quadro em nome do agente, com a parte dele como título; terminando sem marcar, o studio marca por ele
    backend.toolsReply = () => ({ tools: ['read_file', 'agent_spawn'].map((name) => ({ type: 'function', function: { name, parameters: { type: 'object', properties: {} } } })), meta: Object.fromEntries(['read_file', 'agent_spawn'].map((n) => [n, { source: 'builtin', group: n === 'read_file' ? 'read' : 'explore', mutating: false }])) });
    const auto = await page.evaluate(async () => {
      const keep = { streamRaw, api, approval: S.settings.approval };
      S.settings.approval = 'never';
      const teams = {};
      const teamOp = (b) => {
        const t = teams[b.team] ||= { tasks: [], mail: [], next: 0 };
        if (b.op === 'list') return { tasks: t.tasks };
        if (b.op === 'upsert') { for (const x of b.tasks) { const n = { status: 'open', owner: '', deps: [], files: [], ...x }; if (x.status === 'claimed') n.owner = x.owner; t.tasks.push(n); } return { tasks: t.tasks }; }
        if (b.op === 'done') { const x = t.tasks.find((y) => y.id === b.id); if (x.owner !== b.who) throw new Error('não é sua'); x.status = b.status; x.result = b.result; return { task: x }; }
        if (b.op === 'claim') { const x = t.tasks.find((y) => y.id === b.id); return x && x.status === 'open' ? { task: x } : { none: 'a tarefa ' + b.id + ' está ' + (x?.status || '?') }; }
        if (b.op === 'log' || b.op === 'inbox') return { mail: [], last: 0 };
        return {};
      };
      api = async (path, body) => {
        if (path === '/api/jobs/start') throw new Error('sem executor');
        if (path === '/api/team') return teamOp(body);
        return keep.api(path, body);
      };
      const out = {};
      let helpRun = false;
      streamRaw = async (msgs, tools, m) => {
        if (!tools?.length) { m.content = 'ok'; return {}; }
        const conv = S.convs.find((c) => c.messages.includes(m));
        const last = msgs.at(-1);
        if (helpRun && conv?.agentOf) { m.content = '## Relatório\n- Resposta: revisei a aljava.\n- Pendências: nenhuma'; return {}; }
        if (conv?.agentOf) {
          out.agentNote ||= msgs.some((x) => /Sua tarefa no quadro da equipe é \[d1\] e já está em seu nome/.test(String(x.content)));
          // pede a própria tarefa: o studio diz que já é dele (antes: "nada para pegar")
          if (!msgs.some((x) => x.role === 'tool')) { m.tool_calls = [{ id: 'cl' + Date.now(), type: 'function', function: { name: 'team_claim', arguments: JSON.stringify({ id: 'd1' }) } }]; return {}; }
          out.claimReply = String(msgs.findLast((x) => x.role === 'tool')?.content || '');
          m.content = '## Relatório\n- O que fiz: só investiguei a aljava.'; return {};
        }
        if (last.role === 'tool' || /terminaram/.test(String(last.content))) { m.content = 'Delegado.'; return {}; }
        m.tool_calls = [{ id: 'sp' + Date.now(), type: 'function', function: { name: 'agent_spawn', arguments: JSON.stringify({ task: 'Revise o script da aljava e confira o contador.', name: 'Ink', part: 'O @Ink revisa a aljava: confira o contador de flechas e a quantidade visível no modelo, do jeito que o inventário mostra hoje.' }) } }];
        return {};
      };
      let P;
      try {
        P = newConv(); P.title = 'Auto'; P.agentMode = 'team';
        await submit(P, { content: 'Revisar a aljava', parts: [{ t: 'text', v: 'Revisar a aljava' }], refs: [], noBg: true });
        const t0 = Date.now();
        while (Date.now() - t0 < 4000 && !(P.team?.board || []).length) await new Promise((ok) => setTimeout(ok, 50));
        out.first = (P.team?.board || []).map((t) => [t.id, t.title, t.status, t.owner]);
        const t1 = Date.now();
        while (Date.now() - t1 < 15000 && (P.team?.board || [])[0]?.status !== 'blocked') await new Promise((ok) => setTimeout(ok, 100));
        out.final = (P.team?.board || []).map((t) => [t.id, t.status, /terminou sem marcar a tarefa: .*só investiguei/.test(t.result || '')]);
        out.member = agentConv(P.agents[0].id)?.agentOf?.team === P.id;
        // etapa 5: em Ajuda a mesma delegação não cria quadro nem põe o agente na equipe
        helpRun = true;
        const H = newConv(); H.title = 'Ajuda'; H.agentMode = 'help';
        await submit(H, { content: 'Revisar a aljava', parts: [{ t: 'text', v: 'Revisar a aljava' }], refs: [], noBg: true });
        const t2 = Date.now();
        while (Date.now() - t2 < 10000 && !(H.agents?.length && !AGENT_LIVE.has(agentState(agentConv(H.agents[0].id))))) await new Promise((ok) => setTimeout(ok, 100));
        out.help = { agents: H.agents?.length || 0, board: (H.team?.board || []).length, team: agentConv(H.agents?.[0]?.id)?.agentOf?.team || null, mode: H.agentMode };
        out.modes = [teamModeOff({ agentMode: 'help' }), teamModeOn({}), teamModeOn({ team: { board: [{ id: 'a' }] } }), teamModeOn({ agentMode: 'help', team: { board: [{ id: 'a' }] } }), teamModeOn({ agentMode: 'team' }),
          teamTick({ id: 'x', agentMode: 'help', team: { board: [{ id: 'a', status: 'open' }] }, agents: [] })];
      } finally { streamRaw = keep.streamRaw; api = keep.api; S.settings.approval = keep.approval; }
      return out;
    });
    backend.toolsReply = null;
    assert.equal(auto.first.length, 1, JSON.stringify(auto));
    assert.deepEqual(auto.first[0].slice(2), ['claimed', 'Ink']);
    assert.match(auto.first[0][1], /^Revisa a aljava: confira o contador/, 'sem "O @Ink" no título');
    assert.ok(auto.first[0][1].length <= 90 && auto.first[0][1].endsWith('…') && !/\[\.\.\. \+/.test(auto.first[0][1]), 'título curto, sem o marcador de corte');
    assert.match(auto.claimReply, /\[d1\] já é sua/, 'pedir a própria tarefa não vira "nada para pegar"');
    assert.equal(auto.member, true, 'o agente entra na equipe da conversa');
    assert.equal(auto.agentNote, true, 'o agente sabe qual é a tarefa dele no quadro');
    assert.deepEqual(auto.final, [['d1', 'blocked', true]], 'terminou sem marcar: não vira feita; fica bloqueada com o motivo');
    assert.deepEqual(auto.help, { agents: 1, board: 0, team: null, mode: 'help' }, 'em Ajuda não há quadro nem equipe');
    assert.deepEqual(auto.modes, [true, false, true, false, true, false]);
    console.log('Toda delegação vira tarefa no quadro (em nome do agente, título limpo); a própria tarefa já é dele; sem marcar, fica bloqueada com o motivo: ok.');
    console.log('Equipe como modo da conversa: em Ajuda delegar não cria quadro, não entra na equipe e ninguém é acordado; com quadro ou Equipe ligada, sim: ok.');

    // Assistente só lê: a pílula diz isso, e um pedido de edição para ele gera um aviso de como mudar o perfil
    const warn = await page.evaluate(async () => {
      const keep = { agentStart, agentWatch, api };
      S.personas.push(observeState({ id: 'ink-w', name: 'InkW', prompt: 'x', agent: { on: true, groups: ['read'] } }));
      const P = newConv(); P.title = 'Aviso';
      P.messages.push({ role: 'user', content: 'oi' });
      P.agentRoster = [{ id: 'persona:ink-w', name: 'InkW', mode: 'persistent', paused: false }];
      selectConv(P.id);
      agentStart = async (c) => { c.agentOf = { ...c.agentOf, state: 'done' }; };
      agentWatch = () => {};
      api = async (path, body) => path === '/api/team' ? { tasks: [] } : keep.api(path, body);
      try {
        await runAgentSpawn({ conv: P }, { agent: 'persona:ink-w', name: 'InkW', task: 'Implemente o contador da aljava', part: 'Implemente o contador da aljava' }, {});
        await runAgentSpawn({ conv: P }, { agent: 'persona:ink-w', name: 'InkW', task: 'Corrija o teste', part: 'Corrija o teste' }, {});
        const notices = P.messages.filter((m) => m.role === 'notice' && /perfil Assistente: só lê/.test(m.content)).length;
        await new Promise((ok) => setTimeout(ok, 100));
        const pill = document.querySelector('.agent-roster .roster-pill')?.textContent || '';
        return { notices, pill };
      } finally {
        Object.assign(window, {}); agentStart = keep.agentStart; agentWatch = keep.agentWatch; api = keep.api;
        for (const a of P.agents || []) a.delivered = true;
        P.agentRoster = []; S.personas = observePersonas(S.personas.filter((p) => p.id !== 'ink-w'));
      }
    });
    assert.equal(warn.notices, 1, 'avisa uma vez por agente');
    assert.match(warn.pill, /só lê/);
    console.log('Assistente só lê: a pílula diz e o pedido de edição avisa como mudar o perfil: ok.');

    // Auditoria do Swarm: encerramento, reativação, pausa, instâncias, estado e registro das ativações
    const audit = await page.evaluate(async () => {
      const keep = { streamRaw, api, approval: S.settings.approval, agentStart, agentWatch };
      S.settings.approval = 'never';
      const teams = {};
      const teamOp = (b) => {
        const t = teams[b.team] ||= { tasks: [], mail: [], next: 0 };
        if (b.op === 'list') return { tasks: t.tasks };
        if (b.op === 'upsert') { for (const x of b.tasks) { const i = t.tasks.findIndex((y) => y.id === x.id); const n = { status: 'open', owner: '', deps: [], files: [], ...(i >= 0 ? t.tasks[i] : {}), ...x }; if (i >= 0) t.tasks[i] = n; else t.tasks.push(n); } return { tasks: t.tasks }; }
        if (b.op === 'done') { const x = t.tasks.find((y) => y.id === b.id); x.status = b.status; x.result = b.result; if (b.status === 'open') x.owner = ''; return { task: x }; }
        if (b.op === 'send') { const m = { id: ++t.next, from: b.from, to: b.to, text: b.text }; t.mail.push(m); return { mail: m }; }
        if (b.op === 'log' || b.op === 'inbox') return { mail: t.mail.filter((m) => m.id > (b.since || 0)), last: t.next };
        return {};
      };
      const jobs = [];
      api = async (path, body) => {
        if (path === '/api/team') return teamOp(body);
        if (path === '/api/jobs/start') throw new Error('sem executor');
        if (path === '/api/jobs/answer') { jobs.push(body); return {}; }
        return keep.api(path, body);
      };
      const out = {};
      const call = (name, args) => ({ id: name + Math.random().toString(36).slice(2, 6), type: 'function', function: { name, arguments: JSON.stringify(args) } });
      try {
        // 1) depois do team_done da última tarefa: a próxima resposta vem sem ferramentas (só o relatório)
        const P = newConv(); P.title = 'Auditoria';
        P.messages.push({ role: 'user', content: 'x' });
        teams[P.id] = { tasks: [{ id: 'd1', title: 'Portar', status: 'claimed', owner: 'Ink', deps: [], files: [] }], mail: [], next: 0 };
        P.team = { board: teams[P.id].tasks, ts: Date.now() };
        const A = observeConversation({ id: uid(), title: 'Ink', messages: [{ role: 'user', content: 'Porte' }], agentOf: { parent: P.id, team: P.id, name: 'Ink', autoTask: 'd1', state: 'running', ts: Date.now() } });
        S.convs.push(A);
        out.toolsAfterDone = []; out.calls = 0;
        streamRaw = async (msgs, tools, m) => {
          if (tools?.length) out.calls++;
          if (msgs.some((x) => x.role === 'tool' && /Não há mais tarefa para você/.test(String(x.content)))) {
            out.toolsAfterDone.push((tools || []).length);
            if (tools?.length) { m.tool_calls = [call('read_file', { path: 'a.js' })]; return {}; } // tentaria continuar
            m.content = '## Relatório\n- Fiz d1. Como conferi: teste.'; return {};
          }
          if (!tools?.length) { m.content = 'ok'; return {}; }
          m.tool_calls = [call('team_done', { id: 'd1', result: 'feito', check: 'rodei o teste e passou' })]; return {};
        };
        await runAgent(A);
        out.finalOnly = !!A.agentOf.finalOnly;
        out.d1 = teams[P.id].tasks[0].status;
        // 2) quadro concluído: recado para um colega ocioso não o acorda
        A.agentOf = { ...A.agentOf, state: 'done', ts: Date.now() };
        P.agents = [{ id: A.id, name: 'Ink', targetId: 'model:ink', delivered: true }];
        teams[P.id].mail.push({ id: ++teams[P.id].next, from: 'Docs', to: 'Ink', text: 'oi' });
        P._teamAt = 0; teamTick(P); await new Promise((ok) => setTimeout(ok, 50)); P._teamAt = Date.now(); teamTick(P);
        out.wakesDone = A.agentOf.wakes || 0;
        // 3) pausa: a instância que roda para, e a tarefa dela volta a ficar livre
        teams[P.id].tasks.push({ id: 'd2', title: 'Testar', status: 'claimed', owner: 'Ink', deps: [], files: [] });
        P.team = { ...P.team, board: [...teams[P.id].tasks] };
        A.bg = observeState({ state: 'running' });
        A.agentOf = { ...A.agentOf, state: 'running', ts: Date.now() };
        await rosterPauseStop(P, 'model:ink');
        out.pause = { state: A.agentOf.state, stopJob: jobs.some((j) => j.stop === A.id), d2: teams[P.id].tasks.find((t) => t.id === 'd2').status };
        // 4) uma instância por agente associado: pedido para quem já roda entra no próximo passo dele
        S.models.models.push({ id: 'ink', name: 'Ink', model: 'remote:ink' });
        S.info.apis.push({ id: 'ink', name: 'Ink', ready: true, model: 'ink', context: 128000 });
        A.bg = observeState({ state: 'running' });
        A.agentOf = { ...A.agentOf, state: 'running', ts: Date.now() };
        agentStart = async () => {}; agentWatch = () => {};
        const before = P.agents.length;
        const r = await runAgentSpawn({ conv: P }, { model: 'ink', name: 'Ink', task: 'Agora documente', part: 'documente' }, {});
        out.twin = { agents: P.agents.length - before, said: jobs.some((j) => j.say === A.id), reply: r.content, act: (A.agentOf.activations || []).map((x) => x.why) };
        // 5) execução perdida: gravado como rodando, sem página nem executor há mais de 1 min
        // recarregou: quem estava "rodando" na página anterior sem executor volta como parado
        const keepGet = store.get, keepOrder = store.get('convOrder', null);
        const saved = { id: 'lostagent1', title: 'l', messages: [], agentOf: { parent: P.id, name: 'L', state: 'running', ts: Date.now() } };
        const savedBg = { id: 'bgagent1', title: 'b', messages: [], bg: { state: 'running' }, agentOf: { parent: P.id, name: 'B', state: 'running', ts: Date.now() } };
        store.get = (k, d) => k === 'convOrder' ? ['lostagent1', 'bgagent1'] : k === 'c-lostagent1' ? JSON.parse(JSON.stringify(saved)) : k === 'c-bgagent1' ? JSON.parse(JSON.stringify(savedBg)) : keepGet(k, d);
        let loaded; try { loaded = loadConvs(); } finally { store.get = keepGet; for (const id of ['lostagent1', 'bgagent1']) CONV_SAVED.delete(id); }
        out.lost = loaded.find((c) => c.id === 'lostagent1')?.agentOf.state;
        out.keptBg = loaded.find((c) => c.id === 'bgagent1')?.agentOf.state;
        void keepOrder;
        const ended = observeConversation({ id: uid(), title: 'e', messages: [], bg: { state: 'done' }, agentOf: { parent: P.id, name: 'E', state: 'running', ts: Date.now() - 120000 } });
        out.ended = agentState(ended);
        const fresh = observeConversation({ id: uid(), title: 'f', messages: [], agentOf: { parent: P.id, name: 'F', state: 'running', ts: Date.now() } });
        out.fresh = agentState(fresh);
        S.models.models = S.models.models.filter((m) => m.id !== 'ink'); S.info.apis = S.info.apis.filter((x) => x.id !== 'ink');
        S.convs = observeState(S.convs.filter((c) => c.id !== A.id));
        P.agents = []; P.team = null;
      } finally { Object.assign(window, {}); streamRaw = keep.streamRaw; api = keep.api; S.settings.approval = keep.approval; agentStart = keep.agentStart; agentWatch = keep.agentWatch; }
      return out;
    });
    assert.equal(audit.d1, 'done', JSON.stringify(audit));
    assert.equal(audit.finalOnly, true);
    assert.deepEqual(audit.toolsAfterDone, [0], 'depois da última tarefa, a resposta vem sem ferramentas (não continua trabalhando)');
    assert.equal(audit.calls, 1, 'só uma chamada com ferramentas (a do team_done); o relatório vem sem ferramentas');
    assert.equal(audit.wakesDone, 0, 'quadro concluído: recado não reativa ninguém');
    assert.deepEqual(audit.pause, { state: 'stopped', stopJob: true, d2: 'open' }, 'a pausa para a execução e devolve a tarefa');
    assert.equal(audit.twin.agents, 0, 'nada de outra instância do mesmo agente');
    assert.equal(audit.twin.said, true, 'o pedido entrou no próximo passo de quem já roda');
    assert.ok(audit.twin.act.includes('pedido'), 'a ativação fica registrada com o motivo');
    assert.equal(audit.lost, 'stopped', 'recarregou: execução perdida não fica "rodando" para sempre');
    assert.equal(audit.keptBg, 'running', 'no executor (que sobrevive a recarregar) continua rodando');
    assert.equal(audit.ended, 'stopped', 'o executor terminou: o indicador acompanha');
    assert.equal(audit.fresh, 'running');
    console.log('Auditoria do Swarm: relatório final sem ferramentas, sem reativação à toa, pausa que para, uma instância, estado real e motivos: ok.');

    // Revisor do /coordenar: função própria, nunca a API de quem fez, nem quando a escolhida falha
    const rev = await page.evaluate(async () => {
      const keep = { apis: S.info.apis, roles: S.settings.apiRoles, streamApi };
      S.info.apis = ['W', 'G', 'X', 'A'].map((id) => ({ id, ready: true, model: 'm-' + id, name: 'API ' + id }));
      const out = {};
      try {
        S.settings.apiRoles = { auditor: 'G', explorer: ['W', 'X'] };
        out.noRole = coordReviewerApi('W');
        S.settings.apiRoles = { auditor: 'G', explorer: ['W', 'X'], reviewer: 'A' };
        out.role = coordReviewerApi('W');
        out.sameAsWorker = coordReviewerApi('A');
        out.label = API_ROLES.some(([id]) => id === 'reviewer');
        // a escolhida falha: a próxima da equipe assume, pulando a de quem fez
        const used = [];
        streamApi = async (msgs, tools, m, signal, _a, o) => { used.push(o._p); if (o._p === 'A') throw new Error('API externa respondeu 400'); m.content = 'VEREDITO: APROVADO'; };
        const st = teamStart('A', null, 'W');
        await teamStep(st, [], [], { content: '' }, { signal: new AbortController().signal, conv: null }, {});
        out.used = used;
      } finally { S.info.apis = keep.apis; S.settings.apiRoles = keep.roles; streamApi = keep.streamApi; ['A', 'W', 'X', 'G'].forEach((id) => API_COOL?.delete?.(id)); }
      return out;
    });
    assert.equal(rev.noRole, 'X', 'sem revisor escolhido: o explorador que não fez, antes do auditor');
    assert.equal(rev.role, 'A');
    assert.equal(rev.sameAsWorker, 'W', 'a escolhida fez o trabalho: outra');
    assert.ok(rev.label);
    assert.deepEqual(rev.used, ['A', 'X'], 'a queda pula a API de quem fez');
    console.log('Revisor do /coordenar: função própria, revisão independente e queda sem cair em quem fez: ok.');

    // Agente que narra e para ("reparseando e rodando…"): continua ou relata; no fim, relatório sem ferramentas
    backend.toolsReply = () => ({ tools: [{ type: 'function', function: { name: 'read_file', parameters: { type: 'object', properties: {} } } }], meta: { read_file: { source: 'builtin', mutating: false } } });
    const ag3 = await page.evaluate(async () => {
      const keep = { streamRaw, api, apis: S.info.apis, models: S.models.models.slice(), approval: S.settings.approval };
      const real = [
        'Log está em UTF-16 (redirecionamento do PowerShell) — reparseando e rodando 900 de novo para capturar o fault deslocado.',
        '`repro2` é byte-idêntico ao `fix900` (sem fault, crash host depois) — o `%04d` já serve o arquivo certo. Testando com saída UTF-8 via `cmd`/pwsh para capturar o crash limpo e fechar o diagnóstico.',
        '`Update` + flush por frame) para separar guest fault de host AV, e corrigir o servidor de `.ica` se o `pack_lookup` estiver errando na ordem de packs.',
      ];
      const finals = ['## Relatório\n\n- O que fiz: corrigi o slot do GOT em `pc-port/src/main.rs`.\n- Como conferi: rodei 900 frames sem fault.\n- O que falta: o crash do host no frame 241.'];
      const looks = [...real.map(agentLooksFinal), ...finals.map(agentLooksFinal)];
      S.info.apis = [{ id: 'A', ready: true, model: 'modelo-a', name: 'API A', context: 128000 }];
      S.models.models.push({ id: 'api_A', model: 'remote:A', name: 'API A' });
      S.settings.approval = 'never';
      api = async (path, body) => { if (path === '/api/jobs/start') throw new Error('sem executor'); return keep.api(path, body); };
      const calls = [];
      streamRaw = async (msgs, tools, m) => {
        const first = String(msgs.find((x) => x.role === 'user')?.content || '');
        if (!/Você é um agente criado/.test(first)) { m.content = 'ok'; return {}; }
        calls.push(tools?.length || 0);
        m.content = tools?.length ? real[Math.min(calls.length - 1, real.length - 1)] : finals[0];
        return {};
      };
      const prevConv = S.curId;
      const P = newConv(); P.modelId = 'api_A'; P.title = 'Port';
      const c = agentCreate(P, { task: 'Separe fault do guest de crash do host', name: 'fault' });
      try { await runAgent(c); } finally { streamRaw = keep.streamRaw; api = keep.api; S.info.apis = keep.apis; S.models.models = keep.models; S.settings.approval = keep.approval; }
      const out = { looks, calls, state: c.agentOf.state, report: c.agentOf.report, notes: c.messages.filter((m) => m.hidden && /você é um agente e ninguém está olhando/.test(m.content)).length };
      S.convs = S.convs.filter((x) => x !== P && x !== c); S.curId = prevConv; renderChat();
      return out;
    });
    backend.toolsReply = null;
    assert.deepEqual(ag3.looks, [false, false, false, true]);
    assert.ok(ag3.notes >= 1, 'pediu para continuar ou relatar');
    assert.equal(ag3.calls.at(-1), 0, 'a última chamada foi sem ferramentas: o relatório');
    assert.equal(ag3.state, 'done');
    assert.match(ag3.report, /^## Relatório/);
    console.log('Agente que narra e para: lembrete, relatório final sem ferramentas e nada de narração como relatório: ok.');

    // OpenCode Go: cada conversa manda a própria sessão (o servidor só repassa para opencode.ai)
    const sess = await page.evaluate(async () => {
      const c = cur();
      const bodies = [];
      const realFetch = window.fetch;
      window.fetch = async (url, init) => { if (String(url).includes('chat/completions')) { bodies.push({ url: String(url), body: JSON.parse(init.body) }); throw new DOMException('fim', 'AbortError'); } return realFetch(url, init); };
      for (const remote of [true, false]) { try { await streamRaw([{ role: 'user', content: 'oi' }], [], {}, null, null, { ...requestExtras(c), ...(remote ? { _remote: true, _p: 'p9' } : {}) }); } catch { /* fim */ } }
      window.fetch = realFetch;
      return { id: c.id, remote: bodies[0]?.body._session, local: 'session' in (bodies[1]?.body || {}) || '_session' in (bodies[1]?.body || {}), preset: API_PRESETS.find((p) => p[0] === 'opencode')?.[2] };
    });
    assert.equal(sess.remote, sess.id);
    assert.equal(sess.local, false);
    assert.equal(sess.preset, 'https://opencode.ai/inference/go/openai/v1');
    console.log('OpenCode Go: sessão da conversa só no pedido para API externa, e predefinição na lista: ok.');

    // Menus da caixa de mensagem em Vue: teclado, foco, toque, fechamento e tamanho a partir de 320 px
    await page.setViewportSize({ width: 320, height: 740 });
    await page.evaluate(() => { closePops(); closeDrawers(); });
    const plusBtn = page.locator('#plus-btn');
    await plusBtn.focus();
    await page.keyboard.press('Enter');
    await page.locator('#pop-plus.open').waitFor();
    assert.equal(await plusBtn.getAttribute('aria-expanded'), 'true');
    assert(await page.evaluate(() => !!document.activeElement.closest('#pop-plus')), 'aberto pelo teclado: foco no primeiro item');
    const focusedLabel = () => page.evaluate(() => document.activeElement.querySelector('.mi-main')?.firstChild?.textContent || document.activeElement.textContent);
    const firstItem = await focusedLabel();
    await page.keyboard.press('ArrowDown');
    assert.notEqual(await focusedLabel(), firstItem);
    await page.keyboard.press('End');
    await page.keyboard.press('Home');
    assert.equal(await focusedLabel(), firstItem);
    await page.keyboard.press('ArrowUp');
    assert.notEqual(await focusedLabel(), firstItem, 'seta para cima no primeiro vai ao último');
    await page.keyboard.press('Escape');
    await page.locator('#pop-plus').waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => document.activeElement.id), 'plus-btn', 'Esc devolve o foco ao botão');
    assert.equal(await plusBtn.getAttribute('aria-expanded'), 'false');

    // Tab para fora fecha sem prender o foco
    await page.keyboard.press('Enter');
    await page.locator('#pop-plus.open').waitFor();
    await page.keyboard.press('End');
    await page.keyboard.press('Tab');
    await page.locator('#pop-plus').waitFor({ state: 'detached' });

    // submenu pelo teclado: Modelo > Raciocínio > Responder direto
    await page.locator('#pick-model').focus();
    await page.keyboard.press('Enter');
    await page.locator('#pop-model.open').waitFor();
    await page.locator('#pop-model').getByRole('button', { name: /^Raciocínio/ }).focus();
    await page.keyboard.press('Enter');
    await page.locator('#pop-think.open').waitFor();
    assert(await page.evaluate(() => !!document.activeElement.closest('#pop-think')), 'o submenu recebe o foco');
    await page.locator('#pop-think').getByRole('button', { name: /^Responder direto/ }).press('Enter');
    await page.locator('#pop-think').waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => thinkOf(cur())), 'off');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'pick-model');
    // conversa antiga em que os recursos automáticos gravaram "responder direto": vale o padrão, não o automático
    assert.equal(await page.evaluate(() => thinkOf({ autoThink: 'off' }) === thinkDefault() && thinkDefault() !== 'off'), true);

    // caixas de marcar alcançáveis pelo teclado; marcar não fecha o menu
    await page.evaluate(() => { S.skills = [{ id: 'revisor', name: 'Revisor', description: 'Confere o texto' }]; S.sel.skills = []; updatePickers(); });
    await page.locator('#more-btn').tap();
    await page.locator('#bar-more').getByRole('button', { name: /Habilidades/ }).tap();
    const skillsMenu = page.locator('#pop-skills.open');
    await skillsMenu.waitFor();
    const revisor = skillsMenu.getByRole('checkbox', { name: /Revisor/ });
    await revisor.focus();
    await page.keyboard.press('Space');
    assert.deepEqual(await page.evaluate(() => S.sel.skills), ['revisor']);
    assert(await revisor.isChecked());
    await skillsMenu.getByRole('button', { name: 'Limpar' }).tap();
    assert.deepEqual(await page.evaluate(() => S.sel.skills), []);
    assert.equal(await revisor.isChecked(), false, 'Limpar redesenha o menu aberto');
    assert.equal(await page.locator('#more-btn').getAttribute('aria-expanded'), 'false');

    // toque fora fecha; todos os menus cabem na tela de 320 px
    await page.locator('#chat-title').tap();
    await page.locator('#pop-skills').waitFor({ state: 'detached' });
    const inView = (sel) => page.locator(sel).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && r.height > 40;
    });
    for (const [open, sel] of [
      [() => page.locator('#plus-btn').tap(), '#pop-plus'],
      [() => page.locator('#pick-model').tap(), '#pop-model'],
      [() => page.locator('#usage-btn').tap(), '#pop-usage'],
      ...['Personalidade', 'Automático', 'Conectores', /Espaço de trabalho|teste/].map((name) => [async () => {
        await page.locator('#more-btn').tap();
        await page.locator('#bar-more').getByRole('button', { name }).first().tap();
      }, null]),
    ]) {
      await open();
      const id = sel || await page.evaluate(() => chatComposer.menu?.id && '#' + chatComposer.menu.id);
      assert(id, 'um menu abriu');
      await page.locator(id + '.open').waitFor();
      assert(await inView(id), `${id} cabe em 320 px`);
      await page.locator('#chat-title').tap();
      await page.locator(id).waitFor({ state: 'detached' });
    }

    // sugestões do @: setas mudam a escolhida sem tirar o foco do texto; Esc fecha
    await editor.fill('');
    await editor.pressSequentially('@');
    const mentionList = page.locator('#pop-mention.open');
    await mentionList.waitFor();
    if (await mentionList.getByRole('option').count() > 1) {
      const selected = () => mentionList.locator('[aria-selected="true"]').textContent();
      const before = await selected();
      await editor.press('ArrowDown');
      assert.notEqual(await selected(), before);
    }
    assert(await page.evaluate(() => document.activeElement.id === 'input'));
    await editor.press('Escape');
    await page.locator('#pop-mention').waitFor({ state: 'detached' });
    await editor.fill('');
    console.log('Menus Vue da caixa: teclado, foco, submenu, caixas de marcar, toque fora e 320 px: ok.');
    // Markdown: uma falha no desenho de um bloco de código não deixa a resposta inteira em texto cru (com ** à mostra)
    const mdFail = await page.evaluate(() => {
      const t = 'Lorem ipsum\n\n**1.** Etiam *sapien*\n\n```js\nlet a = 1\n```\n\n**2.** Curabitur';
      const real = window.codeHTML;
      window.codeHTML = () => { throw new Error('falha de teste'); };
      const err = console.error; console.error = () => {};
      mdCache.clear();
      const fb = md(t); const cached = mdCache.has(t);
      window.codeHTML = real; console.error = err;
      const back = md(t);
      return { fb, cached, back, plain: mdPlain(t), fail: MD_FAIL.last?.error || '' };
    });
    assert.match(mdFail.fb, /<strong>1\.<\/strong>/);
    assert.match(mdFail.fb, /<pre><code>let a = 1<\/code><\/pre>/);
    assert.doesNotMatch(mdFail.fb, /\*\*/);
    assert.equal(mdFail.cached, false);
    assert.match(mdFail.back, /class="code/);
    assert.match(mdFail.fail, /falha de teste/);
    assert.equal((mdFail.plain.match(/<p>/g) || []).length, 4);
    assert.match(mdFail.plain, /<strong>2\.<\/strong> Curabitur/);
    console.log('Markdown: falha num bloco de código ainda formata a resposta e não fica no cache: ok.');
    // Sobreposições em Vue: avisos dos robôs, menu flutuante, galeria de imagens e sombra de arrastar
    await page.evaluate(() => {
      window.testNoteAct = 0;
      for (let i = 0; i < 4; i++) botNote1({ icon: 'check', title: 'Robô ' + i, text: 'Anotou ' + i, ms: 60000, acts: [['Desfazer', () => { window.testNoteAct++; }]] });
    });
    const botNotes = page.locator('#bot-notes .bot-note');
    await page.waitForFunction(() => document.querySelectorAll('#bot-notes .bot-note').length === 3);
    assert.equal(await botNotes.first().locator('b').textContent(), 'Robô 1', 'só os três mais novos ficam');
    await botNotes.last().getByRole('button', { name: 'Desfazer' }).click();
    assert.equal(await page.evaluate(() => window.testNoteAct), 1);
    await page.waitForFunction(() => document.querySelectorAll('#bot-notes .bot-note').length === 2);
    await botNotes.first().getByRole('button', { name: 'Fechar' }).click();
    await page.waitForFunction(() => document.querySelectorAll('#bot-notes .bot-note').length === 1);
    await page.evaluate(() => { overlays().notes = []; });

    await page.evaluate(() => {
      window.testMenu = null;
      floatMenu(20, 40, [{ label: 'Azul', color: '#36f', check: true, onclick: () => { window.testMenu = 'azul'; } }, 'sep', { label: 'Nova etiqueta...', icon: 'plus', onclick: () => { window.testMenu = 'nova'; } }]);
    });
    const floatMenuEl = page.getByRole('menu');
    await floatMenuEl.getByRole('menuitemcheckbox', { name: 'Azul' }).waitFor();
    assert.equal(await floatMenuEl.getByRole('menuitemcheckbox', { name: 'Azul' }).getAttribute('aria-checked'), 'true');
    await page.waitForFunction(() => document.activeElement?.classList.contains('fm-item'));
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => window.testMenu), 'nova');
    await floatMenuEl.waitFor({ state: 'detached' });
    await page.evaluate(() => floatMenu(20, 40, [{ label: 'Item', onclick() {} }]));
    await floatMenuEl.waitFor();
    await page.keyboard.press('Escape');
    await floatMenuEl.waitFor({ state: 'detached' });

    const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    await page.evaluate((src) => imgGallery([{ src, title: 'Primeira' }, { src: src + '#2', title: 'Segunda', href: 'https://example.com' }], 0), pixel);
    const galleryDialog = page.getByRole('dialog', { name: 'Imagens da resposta' });
    await galleryDialog.locator('.gal-cap', { hasText: 'Primeira' }).waitFor();
    await page.keyboard.press('ArrowRight');
    await galleryDialog.locator('.gal-cap', { hasText: 'Segunda' }).waitFor();
    await galleryDialog.getByRole('link', { name: 'Abrir a página' }).waitFor();
    assert.equal(await galleryDialog.getByRole('tab', { name: 'Imagem 2 de 2' }).getAttribute('aria-selected'), 'true');
    await page.keyboard.press('Escape');
    await galleryDialog.waitFor({ state: 'detached' });

    await page.evaluate(() => { overlays().ghost = { name: 'nota.md', icon: 'file', color: '#888', x: 30, y: 30 }; });
    await page.locator('.drag-ghost', { hasText: 'nota.md' }).waitFor();
    await page.evaluate(() => { overlays().ghost = null; });
    await page.locator('.drag-ghost').waitFor({ state: 'detached' });
    console.log('Sobreposições em Vue: avisos dos robôs, menu flutuante, galeria e sombra de arrastar: ok.');

    // Anexos em prévia acima do texto: miniatura para imagem, cartão para PDF, remover sempre visível
    await page.evaluate(async () => {
      const png = await (await fetch('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')).blob();
      editor().focus();
      addRef({ name: 'foto.png', size: png.size, file: new File([png], 'foto.png', { type: 'image/png' }), path: '' , status: 'loading' });
      addRef({ name: 'relatorio.pdf', size: 245760, path: 'C:/docs/relatorio.pdf' });
    });
    const tray = page.getByRole('list', { name: 'Anexos da mensagem' });
    await tray.locator('img').waitFor();
    await tray.locator('li', { hasText: 'relatorio.pdf' }).waitFor();
    assert.match(await tray.locator('li', { hasText: 'relatorio.pdf' }).textContent(), /PDF · 240/);
    // o studio muda o anexo fora do texto (não achou o arquivo): a prévia acompanha
    await page.evaluate(() => { const r = S.refs.find((x) => x.name === 'relatorio.pdf'); r.status = 'missing'; updateRefPill(r); });
    await tray.locator('li', { hasText: 'Não encontrado' }).waitFor();
    await page.evaluate(() => { const r = S.refs.find((x) => x.name === 'relatorio.pdf'); r.status = 'ok'; updateRefPill(r); });
    await tray.locator('li', { hasText: 'PDF · 240' }).waitFor();
    const removePdf = tray.getByRole('button', { name: 'Remover relatorio.pdf' });
    assert(await removePdf.isVisible(), 'remover fica visível sem passar o mouse');
    await removePdf.click();
    await page.waitForFunction(() => !document.querySelector('#input .pill[data-kind="file"][data-name="relatorio.pdf"]') && document.querySelectorAll('[data-attach]').length === 1);
    // apagar a etiqueta no texto também tira a prévia
    await page.evaluate(() => document.querySelector('#input .pill[data-kind="file"]').remove());
    await page.waitForFunction(() => !document.querySelector('[data-attach]'));
    await page.evaluate(() => { editor().innerHTML = ''; S.refs = []; updatePickers(); });
    console.log('Anexos em prévia: miniatura, cartão de PDF, remover visível e sincronia com o texto: ok.');

    // Conversa por voz: microfone falso (oscilador), transcrição e envio falsos, voz do sistema gravada
    await page.evaluate(() => {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const dest = ctx.createMediaStreamDestination();
      osc.frequency.value = 220; osc.connect(gain); gain.connect(dest); osc.start();
      window.testMic = { ctx, gain };
      // a página de teste não é origem segura (sem navigator.mediaDevices): o microfone falso entra aqui
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => dest.stream } });
      const realFetch = window.fetch;
      window.testVoiceRestore = { fetch: realFetch, send: window.send, speak: speechSynthesis.speak, cancel: speechSynthesis.cancel };
      window.fetch = (url, opts) => (String(url).startsWith('/api/dictate?')
        ? Promise.resolve(new Response(JSON.stringify({ text: 'Qual é a capital da França?' }), { headers: { 'content-type': 'application/json' } }))
        : realFetch(url, opts));
      window.testSent = [];
      window.send = () => { window.testSent.push(editor().textContent); editor().innerHTML = ''; };
      window.testSpoken = [];
      window.testHold = false;
      speechSynthesis.speak = (u) => { window.testSpoken.push(u.text); window.testUtter = u; if (!window.testHold) setTimeout(() => u.onend?.(), 30); };
      speechSynthesis.cancel = () => { window.testCancel = (window.testCancel || 0) + 1; };
      newConv(); renderChat();
    });
    const viewportVoice = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 760 });
    assert.equal(await page.locator('#mic').isVisible(), false, 'no celular, só a conversa por voz fica na barra');
    await page.screenshot({ path: '/tmp/voz-celular.png' });
    await page.setViewportSize({ width: 1366, height: 800 });
    await page.locator('#voice-mode-btn').click();
    const voicePanel = page.getByRole('region', { name: 'Conversa por voz' });
    await voicePanel.waitFor();
    assert.equal(await page.locator('#voice-mode-btn').getAttribute('aria-pressed'), 'true');
    // no PC o painel tem a largura da caixa de mensagem (não da coluna inteira)
    const voiceWidths = await page.evaluate(() => [Math.round($('#voice-mode').getBoundingClientRect().width), Math.round($('#composer').getBoundingClientRect().width), innerWidth]);
    assert(Math.abs(voiceWidths[0] - voiceWidths[1]) <= 2, 'largura do painel de voz: ' + voiceWidths.join(' / '));
    await page.waitForTimeout(300);
    await page.screenshot({ path: '/tmp/voz-pc.png' });
    await voicePanel.getByRole('status').filter({ hasText: 'Ouvindo' }).waitFor();
    await page.waitForTimeout(600); // piso de ruído
    await page.evaluate(() => { window.testMic.gain.gain.value = 0.5; });
    await page.waitForFunction(() => document.querySelector('#voice-mode')?.dataset.status === 'hearing');
    // O relógio do áudio pode avançar mais devagar que o do runner no CI.
    const finishTestSpeech = async count => {
      const until = await page.evaluate(() => window.testMic.ctx.currentTime + 0.7);
      await page.waitForFunction(t => window.testMic.ctx.currentTime >= t, until, { timeout: 15000 });
      await page.evaluate(() => { window.testMic.gain.gain.value = 0; });
      await page.waitForFunction(() => voiceMode.state.status !== 'hearing', null, { timeout: 15000 });
      await page.waitForFunction(n => window.testSent.length === n, count, { timeout: 8000 });
    };
    await finishTestSpeech(1);
    assert.equal(await page.evaluate(() => window.testSent[0]), 'Qual é a capital da França?');
    await voicePanel.getByText('Você: Qual é a capital da França?').waitFor();
    // a resposta chega em pedaços e é falada frase por frase
    await page.evaluate(() => { voiceMode.state.reply = { key: 'r1', text: 'Paris é a capital da França. Ela fica', done: false }; });
    await page.waitForFunction(() => window.testSpoken.length === 1);
    await page.evaluate(() => { voiceMode.state.reply = { key: 'r1', text: 'Paris é a capital da França. Ela fica às margens do rio **Sena**.', done: true }; });
    await page.waitForFunction(() => window.testSpoken.length === 2);
    assert.deepEqual(await page.evaluate(() => window.testSpoken), ['Paris é a capital da França.', 'Ela fica às margens do rio Sena.']);
    // falar por cima interrompe a voz
    await page.evaluate(() => { window.testHold = true; window.testCancel = 0; voiceMode.state.reply = { key: 'r2', text: 'Uma resposta bem longa que ainda está sendo falada agora.', done: true }; });
    await page.waitForFunction(() => document.querySelector('#voice-mode')?.dataset.status === 'speaking');
    await page.evaluate(() => { window.testMic.gain.gain.value = 0.8; });
    await page.waitForFunction(() => window.testCancel > 0 && document.querySelector('#voice-mode')?.dataset.status === 'hearing');
    await finishTestSpeech(2);
    // configurações: escolher a voz da NVIDIA mostra a chave
    await voicePanel.getByRole('button', { name: 'Configurar a voz' }).click();
    const voiceSettings = page.getByRole('dialog', { name: 'Configurar a voz' });
    await voiceSettings.getByLabel('Falar com').selectOption('nvidia');
    await voiceSettings.getByLabel('Chave da NVIDIA').waitFor();
    assert.equal(await page.evaluate(() => S.settings.voice.speak), 'nvidia');
    await voiceSettings.getByLabel('Falar com').selectOption('system');
    await voiceSettings.getByRole('button', { name: 'Pronto' }).click();
    await voicePanel.getByRole('button', { name: 'Encerrar' }).click();
    await voicePanel.waitFor({ state: 'detached' });
    assert.equal(await page.locator('#voice-mode-btn').getAttribute('aria-pressed'), 'false');
    await page.setViewportSize(viewportVoice);

    // Ditado ao vivo: cada pausa fecha uma frase, que entra no texto na hora; a frase em andamento aparece como prévia
    await page.evaluate(() => {
      const before = window.fetch;
      window.testDictRestore = before;
      window.testDictFinal = ['Olá mundo.', 'Tudo bem?'];
      window.testDictCalls = { interim: 0, final: 0 };
      // a conversa por voz desligou as faixas do microfone falso ao encerrar: uma saída nova para o ditado
      const dest = window.testMic.ctx.createMediaStreamDestination();
      window.testMic.gain.connect(dest);
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => dest.stream } });
      const json = (v) => new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } });
      window.fetch = async (url, opts) => {
        const u = String(url);
        if (u.startsWith('/api/dictate/status')) return json({ installed: true, models: ['base'] });
        if (!u.startsWith('/api/dictate?')) return before(url, opts);
        const interim = VOICE.speaking; // ainda falando: é a prévia
        await new Promise((r) => setTimeout(r, 250));
        if (interim) { window.testDictCalls.interim++; return json({ text: 'Olá mun' }); }
        window.testDictCalls.final++;
        return json({ text: window.testDictFinal.shift() || '' });
      };
      editor().innerHTML = '';
    });
    await page.setViewportSize({ width: 1366, height: 800 });
    await page.locator('#mic').click();
    const dictLive = page.locator('#composer .dict-live');
    await dictLive.locator('.dict-hint').waitFor();
    await page.evaluate(() => { window.testMic.gain.gain.value = 0.5; });
    await dictLive.locator('.dict-partial', { hasText: 'Olá mun' }).waitFor({ timeout: 15000 });
    assert.equal(await page.evaluate(() => editor().textContent), '', 'a prévia não entra no texto');
    await page.screenshot({ path: '/tmp/ditado-previa.png' });
    await page.evaluate(() => { window.testMic.gain.gain.value = 0; });
    await page.waitForFunction(() => editor().textContent === 'Olá mundo.', null, { timeout: 15000 });
    await dictLive.locator('.dict-partial').waitFor({ state: 'detached' });
    assert.equal(await page.locator('#mic').getAttribute('class').then((c) => c.includes('rec')), true, 'continua gravando depois da frase');
    await page.evaluate(() => { window.testMic.gain.gain.value = 0.5; });
    await page.waitForFunction(() => VOICE.speaking, null, { timeout: 15000 });
    await page.waitForTimeout(400);
    await page.evaluate(() => { window.testMic.gain.gain.value = 0; });
    await page.waitForFunction(() => editor().textContent === 'Olá mundo. Tudo bem?', null, { timeout: 15000 });
    await page.screenshot({ path: '/tmp/ditado-texto.png' });
    await page.locator('#mic').click();
    await dictLive.waitFor({ state: 'detached' });
    const dictCalls = await page.evaluate(() => window.testDictCalls);
    assert.equal(dictCalls.final, 2);
    assert(dictCalls.interim >= 1);
    await page.evaluate(() => { window.fetch = window.testDictRestore; editor().innerHTML = ''; document.activeElement?.blur(); });
    await page.setViewportSize(viewportVoice);
    console.log('Ditado ao vivo: prévia da frase em andamento e cada frase no texto assim que termina: ok.');

    await page.evaluate(() => {
      window.testMic.ctx.close();
      const r = window.testVoiceRestore;
      window.fetch = r.fetch; window.send = r.send; speechSynthesis.speak = r.speak; speechSynthesis.cancel = r.cancel;
    });
    console.log('Conversa por voz: detecção de fala, envio, fala frase por frase, interrupção e configurações: ok.');

    // Celular: com o cursor no texto, tocar num botão da resposta não se perde (a caixa só encolhe depois do clique).
    // O botão Copiar do bloco de código fica sempre visível (as ações da mensagem podem ficar no menu no celular).
    const viewportBefore = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 640 });
    await page.evaluate(() => {
      const c = newConv();
      window.testTapCopy = null;
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => { window.testTapCopy = text; } } });
      // conversa longa, lida no fim: quando a caixa encolhe, a lista cresce e o fim desce junto
      for (let i = 0; i < 12; i++) c.messages.push({ role: 'user', content: 'Pergunta ' + i, ts: Date.now() }, { role: 'assistant', content: 'Resposta ' + i + '.' });
      c.messages.push({ role: 'user', content: 'Oi', ts: Date.now() }, { role: 'assistant', content: 'Veja:\n\n```js\nconst toque = 1;\n```' });
      renderChat();
    });
    await page.locator('#input').click();
    await page.keyboard.type('Rascunho com várias palavras para ocupar a caixa');
    // apertar fora do texto: o foco sai, mas a caixa mantém o tamanho até o clique chegar ao botão
    const copyRect = () => page.evaluate(() => {
      const b = [...document.querySelectorAll('#messages > [data-kind="ai"]')].at(-1).querySelector('.code .copy-btn');
      const r = b.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    await page.evaluate(() => [...document.querySelectorAll('#messages > [data-kind="ai"]')].at(-1).querySelector('.code .copy-btn').scrollIntoView({ block: 'center' }));
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const heightTyping = await page.locator('#input').evaluate((el) => el.getBoundingClientRect().height);
    const before = await copyRect();
    await page.mouse.move(before.x + before.w / 2, before.y + before.h / 2);
    await page.mouse.down();
    assert(await page.evaluate(() => document.activeElement?.id !== 'input' && document.querySelector('#input.hold-open')), 'segura a caixa enquanto aperta');
    assert.equal(await page.locator('#input').evaluate((el) => el.getBoundingClientRect().height), heightTyping, 'a caixa não encolhe antes de soltar');
    assert.deepEqual(await copyRect(), before, 'o botão continua sob o dedo');
    await page.mouse.up();
    await page.waitForFunction(() => window.testTapCopy === 'const toque = 1;');
    await page.waitForFunction(() => !document.querySelector('#input.hold-open'));
    await page.evaluate(() => { editor().innerHTML = ''; });
    await page.setViewportSize(viewportBefore);
    console.log('Celular: tocar fora do texto não se perde quando a caixa encolhe: ok.');

    // Faixas acima da caixa (Vue): plano, fila, aviso de limite e faixa de ramo, sem desenhar DOM à mão
    await page.evaluate(() => {
      const c = cur();
      c.todos = [{ text: 'Ler o código', status: 'done' }, { text: 'Escrever o teste', status: 'in_progress' }, { text: 'Abrir o PR', status: 'pending' }];
      c.queue = [{ id: 'qa', content: 'primeira', parts: [] }, { id: 'qb', content: 'segunda', parts: [] }];
      c.forkWs = { dir: '/tmp/ramo', kind: 'worktree' };
      planPreferences.collapsed = {};
      drawForkBar();
    });
    const plan = page.locator('#todos');
    await plan.locator('.td-count', { hasText: '1/3' }).waitFor();
    await plan.locator('.td-now', { hasText: 'Escrever o teste' }).waitFor();
    // tira o foco do editor antes: ele encolhe ao perder o foco e deslocaria a faixa entre apertar e soltar
    await page.evaluate(() => document.activeElement?.blur());
    const planHead = plan.locator('.td-head');
    const planOpen = await planHead.getAttribute('aria-expanded');
    await planHead.click();
    await page.waitForFunction((was) => document.querySelector('#todos .td-head').getAttribute('aria-expanded') !== was, planOpen);
    const forkNotice = page.locator('#forkbar');
    await forkNotice.getByText('Pasta do ramo (git worktree)', { exact: true }).waitFor();
    for (const width of [1366, 320]) {
      await page.setViewportSize({ width, height: 740 });
      const aligned = await forkNotice.evaluate((element) => {
        const notice = element.getBoundingClientRect();
        const composer = document.querySelector('#composer').getBoundingClientRect();
        return Math.abs(notice.left - composer.left) < 1 && Math.abs(notice.right - composer.right) < 1;
      });
      assert(aligned, `Faixa do ramo alinhada com a caixa de mensagem a ${width} px`);
    }
    await forkNotice.getByRole('button', { name: 'Ver mudanças' }).tap();
    const branchChanges = page.getByRole('dialog', { name: 'Mudanças do ramo' });
    await branchChanges.getByRole('button', { name: 'Fechar', exact: true }).last().tap();
    await branchChanges.waitFor({ state: 'hidden' });
    // o medidor de pedidos redesenha sozinho (e some sem modelo NIM): repõe o aviso até ele aparecer
    await page.waitForFunction(() => {
      if (!composerNotices.limit) composerNotices.limit = { level: 'warn', text: 'Limite perto' };
      return document.querySelector('#lim-warn.warn')?.textContent.includes('Limite perto');
    });
    const queueTexts = () => page.locator('#queue .q-text').allTextContents();
    assert.deepEqual(await queueTexts(), ['primeira', 'segunda']);
    await page.locator('#queue .q-item').nth(1).getByRole('button', { name: 'Subir' }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('#queue .q-text')].map((e) => e.textContent).join() === 'segunda,primeira');
    assert.deepEqual(await page.evaluate(() => cur().queue.map((q) => q.id)), ['qb', 'qa']);
    await page.locator('#queue .q-item').first().getByRole('button', { name: 'Tirar da fila' }).click();
    await page.waitForFunction(() => document.querySelectorAll('#queue .q-item').length === 1);
    await page.evaluate(() => nextInQueue(cur(), true));
    await page.locator('#queue').getByText('Fila pausada (1)', { exact: true }).waitFor();
    await page.locator('#queue').getByRole('button', { name: 'Retomar', exact: true }).waitFor();

    const queuedConv = await page.evaluate(() => {
      const original = S.curId;
      const other = observeConversation({
        id: 'fila-em-outra-conversa', messages: [],
        queue: [{ content: 'Rascunho da outra conversa' }],
        todos: [{ text: 'Outro plano', status: 'done' }],
      });
      S.convs.push(other);
      S.curId = other.id;
      return original;
    });
    await page.locator('#queue').getByText('Rascunho da outra conversa', { exact: true }).waitFor();
    await plan.locator('.td-count', { hasText: '1/1' }).waitFor();
    assert(await page.evaluate(() => !!cur().queue[0].id));

    await page.evaluate((id) => {
      S.curId = id;
      S.convs.splice(S.convs.findIndex((c) => c.id === 'fila-em-outra-conversa'), 1);
      const c = cur();
      c.todos = [];
      window.testPlanApproval = updateTodos(c, { todos: [
        { text: 'Conferir o plano', status: 'in_progress' },
        { text: 'Finalizar', status: 'pending' },
      ] }, new AbortController().signal);
    }, queuedConv);
    await page.locator('#queue').getByText('Fila pausada (1)', { exact: true }).waitFor();
    await plan.getByText('Seguir com este plano?', { exact: true }).waitFor();
    await plan.getByRole('button', { name: 'Continuar', exact: true }).tap();
    assert.match((await page.evaluate(() => window.testPlanApproval)).content, /aprovou o plano/);
    await plan.getByText('Seguir com este plano?', { exact: true }).waitFor({ state: 'hidden' });
    await page.evaluate(() => {
      const c = cur();
      c.todos = c.todos.map((task) => ({ ...task, status: 'done' }));
    });
    await plan.locator('.td-count', { hasText: '2/2' }).waitFor();
    await page.evaluate(() => { const c = cur(); c.todos = []; c.queue = []; c.queuePaused = false; delete c.forkWs; drawForkBar(); composerNotices.limit = null; });
    await page.waitForFunction(() => !document.querySelector('#todos, #queue, #forkbar, #lim-warn'));
    console.log('Faixas Vue acima da caixa: plano, fila reordenável, limite e ramo: ok.');

    await page.setViewportSize({ width: 320, height: 740 });
    for (const [view, selector] of [['bots', '.bot-designer'], ['videos', '.vid-new'], ['settings', '.set-nav-select']]) {
      await page.evaluate((v) => setView(v), view);
      // A atualização periódica de Robôs pode substituir a galeria entre localizar e medir.
      // Vídeos também pode demorar a montar enquanto carrega os dados.
      const measurement = await page.waitForFunction(({ view, selector }) => {
        const element = document.querySelector(`#view-${view}.active ${selector}`);
        if (!element?.getClientRects().length) return null;
        const { left, right, width, height } = element.getBoundingClientRect();
        return width > 0 && height > 0 ? { left, right } : null;
      }, { view, selector }, { timeout: 8000 });
      const box = await measurement.jsonValue();
      await measurement.dispose();
      assert(box.left >= 0 && box.right <= 321, `${view}: ${JSON.stringify(box)}`);
    }
    await page.getByRole('combobox', { name: 'Categoria das configurações' }).selectOption('set:api');
    await page.locator('#set-api').waitFor();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await page.evaluate(() => scrollMotion()), 'auto');
    console.log('Foco, Robôs, Vídeos, Configurações e movimento reduzido: ok.');

    await page.setViewportSize({ width: 1366, height: 740 });
    await page.evaluate(() => {
      setView('chat');
      setWsTab('activity');
      const messages = cur().messages;
      messages.splice(0, messages.length);
      for (let i = 1; i <= 20; i++) {
        messages.push({ role: 'user', content: `Pergunta ${i} do histórico`, ts: Date.now() });
        messages.push({ role: 'assistant', content: `Resposta ${i}\n\n${'Texto da resposta. '.repeat(30)}`, ts: Date.now() });
      }
      renderChat();
    });
    assert.equal(await page.locator('.ws-tabs button.on').getAttribute('data-tab'), 'files');
    assert.equal(await page.getByRole('tab', { name: 'Atividade', exact: true }).count(), 0);
    const rail = page.getByRole('navigation', { name: 'Histórico da conversa' });
    const firstTurn = rail.getByRole('button', { name: 'Mensagem 1: Pergunta 1 do histórico', exact: true });
    const firstMessage = page.locator('#messages > [data-start="0"]');
    assert.equal(await firstMessage.count(), 0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const compact = await rail.evaluate((el) => el.offsetWidth);
    await firstTurn.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await page.waitForFunction(() => {
      const preview = $('.chat-history-mark:focus-visible .chat-history-preview');
      return preview && getComputedStyle(preview).opacity === '1';
    });
    assert(await rail.evaluate((el) => el.offsetWidth) > compact);
    assert(await rail.evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration)) > 0.1);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => $('#chat-history-rail [aria-current]')?.dataset.turn === '0');
    await firstMessage.waitFor();
    await page.waitForFunction(() => Math.abs(historyOffset($('#messages > [data-start="0"]'), $('#messages'))) < 50);
    await page.evaluate(() => $('#chat-history-btn').focus());
    await page.waitForFunction((width) => $('#chat-history-rail').offsetWidth === width, compact);
    const inputMode = await page.context().newCDPSession(page);
    await inputMode.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await firstTurn.hover();
    await page.waitForFunction(() => {
      const preview = $('.chat-history-mark:hover .chat-history-preview');
      return preview && getComputedStyle(preview).opacity === '1';
    });
    await page.mouse.move(10, 10);
    await page.waitForFunction((width) => $('#chat-history-rail').offsetWidth === width, compact);
    await inputMode.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await inputMode.detach();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert(await rail.evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration)) <= 0.001);

    await page.setViewportSize({ width: 320, height: 740 });
    assert.equal(await rail.isVisible(), false);
    await page.getByRole('button', { name: 'Histórico da conversa', exact: true }).tap();
    await dialog.getByText('Etapas e alterações', { exact: true }).tap();
    const historyChange = dialog.locator('.chg-file summary').filter({ hasText: 'relatorio.md' });
    await historyChange.focus();
    await historyChange.evaluate((element) => { window.checkpointSummary = element; });
    await historyChange.press('Enter');
    await dialog.getByText('Depois', { exact: true }).waitFor();
    assert(await historyChange.evaluate((element) => element === window.checkpointSummary && element === document.activeElement));
    await dialog.locator('.chat-history-turn').filter({ hasText: 'Pergunta 2 do histórico' }).tap();
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => Math.abs(historyOffset($('#messages > [data-start="2"]'), $('#messages'))) < 50);
    console.log('Histórico animado por mouse e teclado, mensagens antigas e alterações no celular: ok.');

    await page.evaluate(() => {
      const c = cur();
      c.workspace = 'C:/teste';
      c.messages[0].refs = [{ name: 'fonte.txt', path: 'fonte.txt' }];
      const tool = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
      c.messages.push(
        { role: 'assistant', content: '', tool_calls: [tool('edit', 'edit_file', { path: 'RELATORIO.md' }), tool('write', 'write_file', { path: 'notas.md' }), tool('artifact', 'create_artifact', {})] },
        { role: 'tool', name: 'edit_file', tool_call_id: 'edit', status: 'ok', content: 'Editado', cps: ['teste'] },
        { role: 'tool', name: 'write_file', tool_call_id: 'write', status: 'ok', content: 'Criado' },
        { role: 'tool', name: 'create_artifact', tool_call_id: 'artifact', status: 'ok', content: 'Criado', data: { artifact: { id: 'a', title: 'Página gerada', v: 1 } } });
      renderChat();
    });
    await page.locator('#toggle-ws').tap();
    const workspace = page.locator('#ws');
    await workspace.locator('#ws-tree').getByText('relatorio.md', { exact: true }).waitFor();
    await page.locator('#ws-close').tap();
    await page.locator('#messages .review-changes').last().tap();
    assert.equal(await workspace.getByRole('tab', { name: 'Resultados', exact: true }).count(), 0);
    assert.equal(await workspace.getByRole('tab', { name: 'Arquivos', exact: true }).getAttribute('aria-selected'), 'true');
    const changes = workspace.locator('#ws-changes');
    await changes.getByText('Página gerada', { exact: true }).waitFor();
    await changes.getByText('fonte.txt', { exact: true }).first().waitFor();
    await changes.getByText('notas.md', { exact: true }).first().waitFor();
    const fileChange = changes.locator('.chg-file summary').filter({ hasText: 'relatorio.md' });
    await fileChange.waitFor();
    for (const [label, mark] of [['Novo', 'A'], ['Alterado', 'M'], ['Removido', 'D']]) {
      const badge = changes.getByRole('img', { name: label, exact: true });
      assert.equal(await badge.innerText(), mark);
      assert.equal(await badge.getAttribute('title'), label);
    }
    assert.equal(await changes.locator('.res-item').filter({ hasText: /relatorio\.md/i }).count(), 0);
    assert.equal(await fileChange.locator('..').evaluate((element) => element.open), true);
    await changes.locator('.diff').getByText('Depois', { exact: true }).waitFor();
    await changes.getByRole('button', { name: 'Abrir arquivo', exact: true }).tap();
    await workspace.locator('#ws-preview').getByText('Depois', { exact: true }).waitFor();
    await workspace.locator('#ws-preview').getByRole('button', { name: 'Fechar', exact: true }).tap();
    await changes.getByRole('button', { name: 'Desfazer', exact: true }).tap();
    await fileChange.waitFor({ state: 'hidden' });
    await workspace.getByRole('button', { name: 'Árvore', exact: true }).tap();
    await workspace.locator('#ws-tree').getByText('relatorio.md', { exact: true }).waitFor();
    assert.equal(await workspace.locator('#ws-tree .mk').count(), 0);
    assert(await page.locator('#send').evaluate((el) => {
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    }));
    console.log('Explorador unificado, diff, prévia, desfazer e Enviar a 320 px: ok.');

    await workspace.getByRole('button', { name: 'Git', exact: true }).tap();
    const git = workspace.locator('#ws-git');
    await git.getByText('main', { exact: true }).waitFor();
    const staged = git.locator('.git-section').filter({ hasText: 'Preparados para commit' });
    await staged.locator('summary').tap();
    await staged.getByText('+preparado', { exact: true }).waitFor();
    assert.equal(await staged.locator('.diff .del').getAttribute('data-before'), '7');
    assert.equal(await staged.locator('.diff .add').getAttribute('data-after'), '9');
    assert(await staged.locator('.git-file').evaluate((row) => {
      const diff = row.querySelector('.diff.unified');
      const action = row.querySelector('.git-index-action');
      return diff.getBoundingClientRect().right > action.getBoundingClientRect().left
        && diff.scrollWidth <= diff.clientWidth + 1;
    }));
    const local = git.locator('.git-section').filter({ hasText: 'Alterações locais' });
    assert.equal(await local.getByRole('img', { name: 'Removido', exact: true }).innerText(), 'D');
    await local.locator('summary').filter({ hasText: 'relatorio.md' }).tap();
    await local.getByText('+local', { exact: true }).waitFor();
    await git.locator('.res-item').filter({ hasText: 'novo.txt' }).tap();
    await workspace.locator('#ws-preview').getByText('Antes', { exact: true }).waitFor();
    await workspace.locator('#ws-preview').getByRole('button', { name: 'Fechar', exact: true }).tap();
    await staged.getByRole('button', { name: 'Retirar relatorio.md do commit', exact: true }).tap();
    await staged.waitFor({ state: 'hidden' });
    await git.getByRole('button', { name: 'Preparar novo.txt para commit', exact: true }).tap();
    await staged.getByRole('button', { name: 'Retirar novo.txt do commit', exact: true }).waitFor();
    await git.getByRole('button', { name: 'Criar commit', exact: true }).tap();
    const commit = dialog.getByRole('button', { name: 'Criar commit', exact: true });
    assert.equal(await commit.isEnabled(), false);
    await dialog.getByRole('textbox', { name: 'Mensagem do commit' }).fill('Adiciona novo arquivo');
    await commit.tap();
    await dialog.waitFor({ state: 'hidden' });
    await staged.waitFor({ state: 'hidden' });
    assert.deepEqual(backend.gitActions.map(({ action, path, message, stagedVersion }) => [action, path || message, stagedVersion]), [
      ['unstage', 'relatorio.md', undefined], ['stage', 'novo.txt', undefined], ['commit', 'Adiciona novo arquivo', 'indice-teste'],
    ]);
    backend.gitAvailable = false;
    await workspace.locator('#ws-refresh').tap();
    await git.getByText('Esta pasta não está em um repositório Git.').waitFor();
    console.log('Git nativo no explorador, diffs, preparar arquivos, retirar da seleção e criar commit: ok.');

    await page.setViewportSize({ width: 1366, height: 740 });
    await page.evaluate(async () => {
      closeDrawers();
      await loadModels();
      S.bots = [
        { id: 'bot-web', name: 'Robô Web', on: true, task: 'Revisar documentos.', modelId: 'local', groups: [] },
        { id: 'bot-native', name: 'Robô Nativo', on: true, task: 'Revisar documentos.', modelId: 'local', groups: [] },
      ];
      S.botSel = 'bot-web';
      setView('bots');
    });
    const pane = page.locator('#view-bots .bot-pane');
    const feedback = pane.locator('.bot-request-status');
    const command = pane.getByRole('textbox', { name: 'Pedido para Robô Web' });
    await command.fill('Revise o arquivo que estou entregando.');
    const transfer = await page.evaluateHandle(() => {
      const data = new DataTransfer();
      data.items.add(new File(['Olá'], 'navegador.txt', { type: 'text/plain' }));
      return data;
    });
    const box = pane.getByRole('button', { name: 'Mandar arquivos' });
    let releaseReply;
    pendingReply = new Promise((resolve) => { releaseReply = resolve; });
    await box.dispatchEvent('dragenter', { dataTransfer: transfer });
    await box.getByText('Solte os arquivos para Robô Web').waitFor();
    await box.dispatchEvent('drop', { dataTransfer: transfer });
    await feedback.getByText('Pedido enviado. Robô trabalhando…').waitFor();
    assert.equal(await command.inputValue(), '');
    assert.equal(await page.evaluate(() => botConv(S.bots[0]).messages[0].refs[0].name), 'navegador.txt');
    assert.equal(await page.evaluate(() => botConv(S.bots[0]).messages[0].content), 'Revise o arquivo que estou entregando.');
    releaseReply();
    pendingReply = null;
    await feedback.getByText('Pedido concluído. Veja o resultado abaixo.').waitFor();

    const card = page.locator('.bot-item[data-bot-drop="bot-native"]');
    const position = await card.evaluate((el) => {
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const rect = el.getBoundingClientRect();
      const point = [(rect.left + rect.width / 2) * devicePixelRatio, (rect.top + rect.height / 2) * devicePixelRatio];
      studioNativeDrag(true, ...point);
      return point;
    });
    assert(await card.evaluate((el) => el.classList.contains('bot-file-over')));
    await page.evaluate(([x, y]) => studioNativeDrop(['C:/tmp/desktop.txt'], x, y), position);
    await page.waitForFunction(() => botConv(S.bots[1])?.messages.some((m) => m.refs?.some((r) => r.name === 'desktop.txt')));
    assert.equal(await page.evaluate(() => S.view), 'bots');
    assert.deepEqual(backend.attachments.map(({ via, name }) => [via, name]), [['browser', 'rascunho.txt'], ['browser', 'navegador.txt'], ['native', 'desktop.txt']]);

    pendingReply = new Promise((resolve) => { releaseReply = resolve; });
    await command.fill('Pedido sem anexo');
    await pane.getByRole('button', { name: 'Enviar pedido ao robô' }).click();
    await feedback.getByText('Pedido enviado. Robô trabalhando…').waitFor();
    releaseReply();
    pendingReply = null;
    await feedback.getByText('Pedido concluído. Veja o resultado abaixo.').waitFor();
    await page.setViewportSize({ width: 320, height: 740 });
    await pane.getByRole('button', { name: 'Mandar arquivos' }).getByText('Escolher arquivos').waitFor();
    await pane.locator('input[type=file]').setInputFiles({ name: 'celular.txt', mimeType: 'text/plain', buffer: Buffer.from('Arquivo no celular') });
    await page.waitForFunction(() => botConv(S.bots[0])?.messages.some((m) => m.refs?.some((r) => r.name === 'celular.txt')));
    await feedback.getByText('Pedido concluído. Veja o resultado abaixo.').waitFor();
    // o aviso de concluído é de momento: um minuto depois some (antes ficava para sempre)
    await page.evaluate(() => {
      const ms = botConv(S.bots[0]).messages;
      const old = Date.now() - 120000;
      for (const m of ms) { if (m.ts) m.ts = old; if (m.t1) m.t1 = old; if (m.role === 'assistant') m.t1 = old; }
      updateBotRequest();
    });
    await feedback.getByText('Pedido concluído. Veja o resultado abaixo.').waitFor({ state: 'detached' });
    // e uma execução agendada depois do pedido também tira o aviso
    await page.evaluate(() => {
      const ms = botConv(S.bots[0]).messages;
      ms.push({ role: 'user', content: 'Tarefa agendada', ts: Date.now() }, { role: 'assistant', content: 'Nada novo.', t1: Date.now() });
      updateBotRequest();
    });
    assert.equal(await page.evaluate(() => botRequestState(S.bots[0]).kind), '');
    console.log('Robôs: arraste no navegador, entrega nativa ao cartão certo, seletor móvel e estados dos pedidos: ok.');

    const complete = [
      'NOME: revisar-relatorio', 'DESCRIÇÃO: Use para validar um relatório.', '---', '# Revisar relatório',
      '## Quando usar', 'Ao revisar um relatório de trabalho.',
      '## Pré-requisitos', 'Confirme que a pasta de trabalho está acessível.',
      '## Procedimento', '1. Revise as entradas.', '2. Aplique a correção usada no meio da conversa.',
      '## Recuperação de falhas', 'Se a leitura falhar, confira o caminho.',
      '## Verificação', 'Confirme a saída. Na conversa, a validação terminou com código zero.',
      'FIM_DA_HABILIDADE',
    ].join('\n');
    const notes = [];
    const attempts = [];
    let truncated = false;
    let summaryNeverFinishes = false;
    let chunkToSplit;
    skillReply = ({ messages, max_tokens }) => {
      const system = messages[0].content;
      const source = messages[1].content;
      if (system.includes('FIM_DAS_NOTAS')) {
        notes.push({ source, maxTokens: max_tokens });
        const hasCorrection = source.includes('CORREÇÃO_INTERMEDIÁRIA');
        if (hasCorrection && !chunkToSplit) chunkToSplit = source;
        if (summaryNeverFinishes || source === chunkToSplit || notes.length === 1) {
          return { text: 'PARCIAL_NAO_USAR\nFIM_DAS_NOTAS', finish: 'length' };
        }
        return { text: hasCorrection ? 'Correção no meio da conversa.' : 'Evidência resumida.', finish: 'stop' };
      }
      if (!system.includes('FIM_DA_HABILIDADE')) return;
      attempts.push({ source, maxTokens: max_tokens });
      if (truncated) return { text: complete.replace('Confirme a saída. Na conversa, a validação terminou com código zero.', ''), finish: 'stop' };
      return attempts.length === 1 ? { text: complete.slice(0, -90), finish: 'length' } : { text: complete, finish: 'stop' };
    };
    await page.evaluate(async () => {
      S.nCtx = 8192;
      S.settings.autoSkill = 'auto';
      const messages = [{ role: 'user', content: 'Revise o relatório.' }];
      for (let i = 0; i < 18; i++) {
        messages.push({
          role: 'assistant', content: ('Etapa ' + i + ': verifique a entrada antes de continuar. ').repeat(35),
          tool_calls: [{ id: 'chamada-' + i, function: { name: 'run_command', arguments: JSON.stringify({ command: 'validar ' + 'parametro '.repeat(22) + (i === 9 ? 'CORREÇÃO_INTERMEDIÁRIA' : '') }) } }],
        }, { role: 'tool', tool_call_id: 'chamada-' + i, status: 'ok', content: 'Validação terminou com código zero.' });
      }
      messages.push({ role: 'assistant', finish: 'stop', content: 'Revisão concluída e verificada.' });
      await maybeAutoSkill({ id: 'skill-completa', title: 'Revisão longa', messages }, { writes: 1 });
    });
    assert(notes.length > 1);
    const repeatedChunk = notes.filter(({ source }) => source === chunkToSplit);
    assert.equal(repeatedChunk.length, 2);
    assert(repeatedChunk[1].maxTokens > repeatedChunk[0].maxTokens);
    assert(notes.some(({ source }) => source !== chunkToSplit && source.includes('CORREÇÃO_INTERMEDIÁRIA')));
    assert(!attempts[1].source.includes('PARCIAL_NAO_USAR'));
    assert(attempts[1].source.includes('Correção no meio da conversa.'));
    assert(attempts[1].maxTokens > attempts[0].maxTokens);
    assert.equal(backend.savedSkills.length, 1);
    assert.ok(backend.savedSkills[0].triggers?.length, 'a habilidade automática recebe sinais de ativação');
    assert(backend.savedSkills[0].body.endsWith('a validação terminou com código zero.'));
    assert(!backend.savedSkills[0].body.includes('FIM_DA_HABILIDADE'));

    truncated = true;
    const failure = await page.evaluate(async () => {
      const conv = { id: 'skill-incompleta', title: 'Revisão curta', messages: [
        { role: 'user', content: 'Revise o relatório.' }, { role: 'assistant', finish: 'stop', content: 'Revisei o relatório.' },
      ] };
      await maybeAutoSkill(conv, { writes: 1 });
      const note = conv.messages.at(-1);
      const card = noticeItem({ type: 'notice', msgs: [note], start: 0 }, conv);
      return { offered: conv.skillOffered, notice: note?.content, retry: card.actions[0]?.label };
    });
    assert.equal(failure.offered, undefined);
    assert.match(failure.notice, /não foi salva/);
    assert.equal(failure.retry, 'Gerar habilidade novamente');
    assert.equal(backend.savedSkills.length, 1);
    assert.equal(attempts.length, 4);
    const legacy = await page.evaluate(() => {
      const note = { role: 'notice', skill: true, content: 'Sugestão anterior' };
      const card = noticeItem({ type: 'notice', msgs: [note], start: 0 }, { skillDraft: { name: 'rascunho-antigo', body: '# Rascunho' } });
      return card.actions.map((a) => a.label);
    });
    assert(legacy.includes('Revisar') && !legacy.includes('Ativar'));
    summaryNeverFinishes = true;
    const summaryError = await page.evaluate(async () => {
      try {
        const options = { withFinish: true };
        await summarizeSkillChunk({ title: 'Teste', messages: [] }, 'Primeira parte.\nSegunda parte.', 1000, 1200, options);
        return '';
      } catch (error) { return error.message; }
    });
    assert.match(summaryError, /mesmo após novas tentativas/);
    console.log('Habilidades automáticas: recuperação de resumos cortados, conclusão sem marcador e validação final: ok.');

    await page.setViewportSize({ width: 1366, height: 740 });
    await page.evaluate(() => { setView('chat'); setWsTab('files'); navMode('page'); });
    backend.browserState = { url: 'http://studio.test/browser-fixture.html', title: 'Áudio', has_page: true, takeover: false, w: 1280, h: 900 };
    await page.locator('#browser-btn').click();
    const browserFrame = page.locator('#ws-browser iframe');
    const audio = page.frameLocator('#ws-browser iframe');
    const browserOptions = page.locator('#ws-browser').getByRole('button', { name: 'Mais opções', exact: true });
    const browserMenu = page.locator('#internal-browser-menu');
    const address = page.getByRole('textbox', { name: 'URL do navegador interno' });
    await page.waitForFunction(() => NAV.url.endsWith('/browser-fixture.html'));
    await address.fill('rascunho.local');
    backend.browserState.url += '#edit';
    await page.evaluate(() => navRefresh(false));
    assert.equal(await address.inputValue(), 'rascunho.local');
    await address.press('Escape');
    assert.equal(await address.inputValue(), backend.browserState.url);
    await browserOptions.click();
    assert.equal(await browserMenu.getByRole('button', { name: /^Página/ }).getAttribute('aria-pressed'), 'true');
    await browserMenu.getByRole('button', { name: /^Ao vivo/ }).click();
    await page.locator('#ws-browser .nav-live').waitFor();
    assert.equal(await browserFrame.isVisible(), false);
    await browserOptions.click();
    assert.equal(await browserMenu.getByRole('button', { name: /^Ao vivo/ }).getAttribute('aria-pressed'), 'true');
    await page.keyboard.press('Escape');
    await browserMenu.waitFor({ state: 'detached' });
    assert(await browserOptions.evaluate((button) => document.activeElement === button));
    await browserOptions.click();
    await browserMenu.getByRole('button', { name: /^Página/ }).click();
    await audio.getByRole('button', { name: 'Reproduzir áudio' }).click().catch(async (error) => {
      const snapshot = await page.evaluate(() => ({ mode: NAV.mode, open: NAV.open, url: NAV.url, tab: S.wsTab, frame: $('#ws-browser iframe')?.src }));
      throw new Error(`Não abriu a prévia: ${JSON.stringify(snapshot)}`, { cause: error });
    });
    await audio.getByRole('button', { name: 'Áudio em execução' }).waitFor();
    await browserOptions.click();
    const closed = page.waitForResponse((response) => response.url().endsWith('/api/browser/close') && response.request().method() === 'POST');
    await page.locator('[data-tab="browser"] .wt-x').click();
    assert.equal((await closed).status(), 200);
    assert.equal(await browserFrame.count(), 0);
    assert.equal(await browserMenu.count(), 0);
    assert.equal(await page.getByRole('tab', { name: 'Arquivos', exact: true }).getAttribute('aria-selected'), 'true');
    assert.equal(backend.browserCloses, 1);
    await page.waitForFunction(() => !navClosing);
    await page.setViewportSize({ width: 320, height: 540 });
    await page.waitForFunction(() => MQ_WS.matches && workspacePanel.hidden);
    await page.locator('#browser-btn').tap();
    assert.equal(await browserFrame.getAttribute('src'), null);
    await browserOptions.tap();
    const bounds = await browserMenu.boundingBox();
    assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 320 && bounds.y >= 0 && bounds.y + bounds.height <= 540);
    await browserMenu.getByRole('button', { name: 'Fechar o navegador' }).tap();
    await browserFrame.waitFor({ state: 'detached' });
    await page.waitForFunction(() => !navClosing);
    console.log('Navegador interno: endereço reativo, modos, menu a 320 px e encerramento da sessão com áudio: ok.');

    // uma aba por conversa: trocar de conversa troca (ou esconde) o navegador do painel
    await page.setViewportSize({ width: 1366, height: 900 });
    const convA = await page.evaluate(() => { setView('chat'); const c = newConv(); c.messages.push({ role: 'user', content: 'abra o site', ts: Date.now() }); renderChat(); return c.id; });
    backend.browserByConv = { [convA]: { url: 'http://studio.test/browser-fixture.html', title: 'Da conversa A', has_page: true, takeover: false, w: 1280, h: 900 } };
    await page.evaluate(() => navToggle(true));
    await page.waitForFunction(() => NAV.open && NAV.url.endsWith('/browser-fixture.html'));
    const stateConv = await page.evaluate(() => NAV.conv);
    assert.equal(stateConv, convA);
    const convB = await page.evaluate(() => { const c = newConv(); c.messages.push({ role: 'user', content: 'outra coisa', ts: Date.now() }); renderChat(); return c.id; });
    await page.waitForFunction((b) => NAV.conv === b && !NAV.open && !workspacePanel.browserOpen && NAV.url === '', convB);
    assert.equal(await page.locator('#ws-browser iframe').count(), 0);
    // a conversa B usa o navegador em segundo plano enquanto você olha a A: o painel da A não muda
    await page.evaluate((a) => { selectConv(a); }, convA);
    await page.waitForFunction(() => NAV.open && NAV.url.endsWith('/browser-fixture.html'));
    await page.evaluate((b) => navAfterTool('browser_navigate', NAV.revision, b), convB);
    assert.deepEqual(await page.evaluate((a) => [NAV.conv === a, NAV.open, NAV_CONVS.size >= 2], convA), [true, true, true]);
    // ícone: aceso com aba, girando com o agente usando, e o clique só esconde o painel (a aba continua)
    const browserIcon = page.locator('#browser-btn');
    assert.equal(await browserIcon.getAttribute('data-browser'), 'open');
    await page.evaluate((a) => navBusy(a, true), convA);
    await page.locator('#browser-btn.browser-busy .browser-dot').waitFor();
    await page.evaluate((a) => navBusy(a, false), convA);
    await page.locator('#browser-btn[data-browser="open"]').waitFor();
    await browserIcon.click();
    await page.waitForFunction(() => !NAV.open);
    assert.equal(await browserIcon.getAttribute('data-browser'), 'open');
    // escondido pelo ícone: o agente navegar de novo não reabre o painel
    await page.evaluate(() => navAfterTool('browser_navigate', NAV.revision, cur().id));
    assert.equal(await page.evaluate(() => NAV.open), false);
    await browserIcon.click();
    await page.waitForFunction(() => NAV.open && NAV.url.endsWith('/browser-fixture.html'));
    // fechar fecha só a aba desta conversa
    const closedTab = page.waitForResponse((response) => response.url().endsWith('/api/browser/close'));
    await page.evaluate(() => navToggle(false));
    assert.equal(JSON.parse((await closedTab).request().postData()).conv, convA);
    await page.waitForFunction(() => !navClosing && !NAV.open);
    await page.locator('#browser-btn[data-browser="off"]').waitFor();
    backend.browserByConv = null;
    await page.evaluate((b) => NAV_CONVS.delete(b), convB);
    console.log('Navegador interno com uma aba por conversa: ok.');

    await page.setViewportSize({ width: 390, height: 640 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => {
      closeDrawers();
      setView('chat');
      const model = cur()?.modelId;
      const conversation = newConv();
      conversation.modelId = model;
      for (let i = 1; i <= 8; i++) {
        conversation.messages.push(
          { role: 'user', content: `Pergunta anterior ${i}`, ts: Date.now() },
          { role: 'assistant', content: (`Resposta anterior ${i}. `).repeat(35), t0: Date.now(), t1: Date.now() },
        );
      }
      renderChat();
      const fetchStudio = window.fetch;
      window.fetch = (url, options) => {
        if (!String(url).includes('/v1/chat/completions')) return fetchStudio(url, options);
        window.fetch = fetchStudio;
        return Promise.resolve(new Response(new ReadableStream({ start(controller) { window.testChatStream = controller; } }), {
          headers: { 'content-type': 'text/event-stream' },
        }));
      };
    });

    const sendChunk = (content, finish = false) => page.evaluate(({ content, finish }) => {
      const stream = window.testChatStream;
      const encoder = new TextEncoder();
      const event = { choices: [{ delta: { content }, finish_reason: finish ? 'stop' : null }] };
      stream.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      if (finish) { stream.enqueue(encoder.encode('data: [DONE]\n\n')); stream.close(); delete window.testChatStream; }
    }, { content, finish });
    const atEnd = () => page.waitForFunction(() => {
      const box = $('#messages');
      return box.scrollHeight - box.clientHeight - box.scrollTop <= 2;
    });

    await editor.fill('Leia <b>este texto literal</b>.');
    await page.locator('#send').tap();
    await page.waitForFunction(() => !!window.testChatStream);
    const sentBubble = page.locator('[data-chat-bubble="user"] .bubble').last();
    assert.equal(await sentBubble.innerText(), 'Leia <b>este texto literal</b>.');
    assert.equal(await sentBubble.locator('b').count(), 0);
    await sendChunk('Primeiro parágrafo **parcial**.\n\n');
    const liveAnswer = page.locator('[data-chat-bubble="assistant"] .md').last();
    const firstParagraph = liveAnswer.locator('p').filter({ hasText: 'Primeiro parágrafo parcial.' });
    await firstParagraph.waitFor();
    await firstParagraph.evaluate((el) => { window.testFirstParagraph = el; });
    assert(await page.evaluate(() => running(cur())));
    await atEnd();

    await sendChunk('Segundo trecho no fim. '.repeat(25) + '\n\n');
    await liveAnswer.getByText(/Segundo trecho no fim/).waitFor();
    assert(await firstParagraph.evaluate((el) => el === window.testFirstParagraph));
    await atEnd();

    const readPosition = await page.evaluate(async () => {
      const box = $('#messages');
      const touch = (clientY) => new Touch({ identifier: 1, target: box, clientX: 100, clientY });
      box.dispatchEvent(new TouchEvent('touchstart', { touches: [touch(160)] }));
      box.dispatchEvent(new TouchEvent('touchmove', { touches: [touch(230)] }));
      box.scrollTop -= 350;
      await new Promise(requestAnimationFrame);
      return box.scrollTop;
    });
    await page.locator('#to-end.on').waitFor();
    await sendChunk('Novo conteúdo enquanto leio acima. '.repeat(35) + '\n\n');
    await liveAnswer.getByText(/Novo conteúdo enquanto leio acima/).waitFor({ state: 'attached' });
    assert(Math.abs(await page.locator('#messages').evaluate((box) => box.scrollTop) - readPosition) <= 2);
    await page.locator('#to-end').tap();
    await atEnd();

    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        writeText: async (text) => { window.testClipboard = text; },
      } });
    });
    await sendChunk('```javascript\nconst primeira = 1;\n');
    const streamedCode = liveAnswer.locator('[data-message-view="code"]').first();
    await streamedCode.getByText('const primeira = 1;', { exact: true }).waitFor();
    await streamedCode.locator('pre').evaluate((element) => { window.testCodePre = element; });
    await sendChunk('const segunda = 2;\n');
    await streamedCode.getByText(/const segunda = 2/).waitFor();
    assert(await streamedCode.locator('pre').evaluate((element) => element === window.testCodePre));
    await sendChunk('```\n\n```html\n<p>Prévia Vue intacta</p>\n```\n\n');
    await streamedCode.getByRole('button', { name: 'Copiar', exact: true }).tap();
    await streamedCode.getByRole('button', { name: 'Copiado', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.testClipboard), 'const primeira = 1;\nconst segunda = 2;');
    assert(await streamedCode.locator('pre').evaluate((element) => element === window.testCodePre));

    const previewCode = liveAnswer.locator('[data-message-view="code"]').nth(1);
    assert.equal(await previewCode.locator('iframe').count(), 0);
    await previewCode.getByRole('button', { name: 'Copiar', exact: true }).waitFor();
    await previewCode.getByRole('button', { name: 'Visualizar', exact: true }).tap();
    await previewCode.frameLocator('iframe').getByText('Prévia Vue intacta').waitFor();
    await previewCode.locator('iframe').evaluate((element) => { window.testCodePreview = element; });

    await sendChunk('Último trecho transmitido.', true);
    await liveAnswer.getByText('Último trecho transmitido.', { exact: true }).waitFor();
    await page.waitForFunction(() => !running(cur()));
    assert(await previewCode.locator('iframe').evaluate((element) => element === window.testCodePreview));
    // comentar um elemento da prévia (HtmlPreview + PickPopover): a página avisa o elemento escolhido
    await previewCode.getByRole('button', { name: 'Comentar um elemento', exact: true }).tap();
    await previewCode.locator('.html-prev.picking').waitFor();
    const pickFrame = page.frames().find((frame) => frame.parentFrame() && frame !== page.mainFrame() && frame.url() === 'about:srcdoc');
    await pickFrame.evaluate(() => parent.postMessage({ studioPick: 1, sel: 'body > p', tag: 'p', text: 'Prévia Vue intacta', html: '<p>Prévia Vue intacta</p>', r: { x: 8, y: 8, w: 120, h: 20 } }, '*'));
    const pickBox = previewCode.getByRole('dialog', { name: 'Comentar um elemento' });
    await pickBox.getByRole('textbox').fill('Deixe em negrito');
    await pickBox.getByRole('textbox').press('Enter');
    await page.waitForFunction(() => /no elemento `body > p`.*Deixe em negrito/.test(editor().textContent));
    await pickBox.waitFor({ state: 'detached' });
    // a mensagem cresceu e a lista rola: o clique vai direto para o botão
    await previewCode.getByRole('button', { name: 'Comentar um elemento', exact: true }).dispatchEvent('click');
    await page.waitForFunction(() => !document.querySelector('.html-prev.picking'));
    // o comentário pôs o foco no texto; sem foco, a caixa encolhe (com transição): espera a lista parar antes de tocar
    await page.evaluate(() => { editor().innerHTML = ''; editor().blur(); });
    await page.evaluate(() => new Promise((done) => {
      let last = -1, still = 0;
      const tick = () => { const h = $('#composer').getBoundingClientRect().height; still = h === last ? still + 1 : 0; last = h; if (still > 3) done(); else requestAnimationFrame(tick); };
      tick();
    }));
    // o aviso "Comentário adicionado" fica sobre as ações da resposta no celular: espera sumir
    await page.waitForFunction(() => !document.querySelector('#toasts')?.textContent.trim(), null, { timeout: 8000 });
    const replyActions = page.locator('.msg-ai [data-message-view="actions"]').last();
    const rating = replyActions.getByRole('button', { name: 'Boa resposta', exact: true });
    await rating.tap();
    assert.equal(await rating.getAttribute('aria-pressed'), 'true');
    await replyActions.getByRole('button', { name: 'Copiar', exact: true }).tap();
    assert.match(await page.evaluate(() => window.testClipboard), /Último trecho transmitido\.$/);
    await page.evaluate(() => { delete window.testFirstParagraph; delete window.testCodePre; delete window.testCodePreview; });
    console.log('Balões Vue com streaming fragmentado, leitura acima e retorno ao fim no celular: ok.');
    console.log('Blocos Vue, cópia, prévia isolada e ações da mensagem no celular: ok.');

    // Lista da conversa em Vue: reaproveita os blocos pela chave, "anteriores" sem pular, erro, aviso e compactação
    await page.evaluate(() => {
      const c = newConv();
      for (let i = 0; i < 34; i++) c.messages.push({ role: 'user', content: 'Pergunta ' + i, ts: Date.now() }, { role: 'assistant', content: 'Resposta ' + i });
      c.compactCut = 60; c.compactions = 1; c.summary = 'Resumo **compactado** da conversa.';
      c.messages.push({ role: 'notice', icon: 'sparkles', content: 'Aviso no meio da conversa' }, { role: 'error', content: 'Falha simulada' });
      renderChat();
    });
    const list = page.locator('#messages');
    assert.equal(await list.locator(':scope > [data-start]').count(), 30);
    await list.locator(':scope > .msg-more button', { hasText: 'Mostrar' }).waitFor();
    await list.locator(':scope > .notice-line', { hasText: 'Aviso no meio da conversa' }).waitFor();
    await list.locator(':scope > .err-box button', { hasText: 'Tentar de novo' }).waitFor();
    const kept = await page.evaluate(() => {
      const answer = document.querySelector('#messages > [data-kind="ai"] .md');
      const question = document.querySelector('#messages > [data-kind="user"]');
      renderMessages(false);
      return [document.querySelector('#messages > [data-kind="ai"] .md') === answer,
        document.querySelector('#messages > [data-kind="user"]') === question];
    });
    assert.deepEqual(kept, [true, true], 'o redesenho completo reaproveita a resposta e a pergunta');
    const compactMark = list.locator(':scope > details.compact-mark');
    await compactMark.locator('summary').click();
    await compactMark.locator('.md strong', { hasText: 'compactado' }).waitFor();
    const beforeMore = await page.evaluate(() => {
      const box = $('#messages');
      box.scrollTop = 0;
      const el = box.querySelector(':scope > [data-start]');
      return { start: el.dataset.start, top: el.getBoundingClientRect().top };
    });
    await list.locator(':scope > .msg-more button', { hasText: 'Mostrar' }).click();
    await page.waitForFunction(() => document.querySelectorAll('#messages > [data-start]').length > 30);
    const after = await page.evaluate((start) => document.querySelector(`#messages > [data-start="${start}"]`).getBoundingClientRect().top, beforeMore.start);
    assert(Math.abs(after - beforeMore.top) <= 2, `"Mostrar anteriores" manteve a leitura (${beforeMore.top} → ${after})`);
    assert.equal(await list.locator(':scope > [data-start]').count(), 60);
    assert.match(await list.locator(':scope > .msg-more button').textContent(), /10/);
    await page.evaluate(() => { S.runs.set(cur().id, { abort() {} }); renderMessages(false); });
    assert.equal(await list.locator(':scope > .err-box button').count(), 0, 'sem "Tentar de novo" enquanto roda');
    await page.evaluate(() => { S.runs.delete(cur().id); renderMessages(false); });
    console.log('Lista Vue da conversa: blocos reaproveitados, anteriores sem pular, erro, aviso e compactação: ok.');

    // Resposta em Vue: turno com ferramentas recolhido em "Concluído · N passos", abre e fecha, sugestões
    await page.evaluate(() => {
      const c = newConv();
      const call = (id) => ({ id, type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: id + '.md' }) } });
      const t0 = Date.now() - 5000;
      c.messages.push(
        { role: 'user', content: 'Leia os dois arquivos.', ts: t0 },
        { role: 'assistant', content: '', tool_calls: [call('a1'), call('a2')], t0 },
        { role: 'tool', tool_call_id: 'a1', name: 'read_file', status: 'ok', content: 'um' },
        { role: 'tool', tool_call_id: 'a2', name: 'read_file', status: 'ok', content: 'dois' },
        { role: 'assistant', content: 'Os dois arquivos foram lidos.', t1: Date.now(), followups: ['Resuma os dois'] },
      );
      S.settings.collapseTurns = true;
      renderChat();
    });
    const turn = page.locator('#messages > [data-kind="ai"]').last();
    const turnSum = turn.locator('.turn-sum');
    await turnSum.waitFor();
    assert.match(await turnSum.textContent(), /2 passos/);
    assert.equal(await turnSum.getAttribute('aria-expanded'), 'false');
    assert.equal(await turn.locator('.tl').count(), 0);
    await turn.locator('[data-chat-bubble="assistant"] .md', { hasText: 'Os dois arquivos foram lidos.' }).waitFor();
    await turn.locator('.followup', { hasText: 'Resuma os dois' }).waitFor();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await turn.evaluate((el) => {
      el.addEventListener('transitionrun', (event) => {
        if (event.target.matches('.tl-host') && event.propertyName === 'transform') el.dataset.testActivityMotion = 'played';
      });
    });
    await turnSum.click();
    await turn.locator('.tl .tl-item').nth(1).waitFor({ state: 'attached' });
    assert.equal(await turn.locator('.turn-sum').getAttribute('aria-expanded'), 'true');
    await page.locator('#messages > [data-test-activity-motion="played"]').waitFor();
    await turn.locator('.turn-sum').click();
    await page.waitForFunction(() => !document.querySelector('#messages > [data-kind="ai"]:last-child .tl'));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await turnSum.click();
    assert.equal(await turn.locator('.tl-host').evaluate((el) => el.getAnimations().length), 0);
    await turnSum.click();
    console.log('Resposta Vue: passos recolhidos, movimento reduzido, resposta final e sugestões: ok.');

    // Linha do tempo em Vue: passos concluídos ficam com o mesmo nó durante o streaming; raciocínio guarda aberto/fechado
    const stream = await page.evaluate(() => {
      const c = newConv();
      S.settings.showThinking = true;
      const call = (id) => ({ id, type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: id + '.md' }) } });
      c.messages.push(
        { role: 'user', content: 'Leia e explique.', ts: Date.now() },
        { role: 'assistant', content: '', reasoning: 'Primeiro vou ler o arquivo pedido.', tool_calls: [call('s1')] },
        { role: 'tool', tool_call_id: 's1', name: 'read_file', status: 'ok', content: 'conteúdo' },
        { role: 'assistant', content: 'Começando' },
      );
      S.runs.set(c.id, { abort() {} });
      renderChat();
      const tool = document.querySelector('#messages [data-k="t:s1"] .tool');
      const items = [...document.querySelectorAll('#messages > [data-kind="ai"] .tl-item')].map((e) => e.dataset.k);
      for (let i = 0; i < 5; i++) { c.messages.at(-1).content += ' a resposta'; renderMessages(); }
      const same = document.querySelector('#messages [data-k="t:s1"] .tool') === tool;
      const text = document.querySelector('#messages > [data-kind="ai"] [data-chat-bubble="assistant"] .md')?.textContent || '';
      S.runs.delete(c.id);
      renderMessages();
      return { same, items, text };
    });
    assert(stream.same, 'o cartão da ferramenta concluída não é refeito a cada pedaço');
    assert(stream.items.includes('t:s1') && stream.items.includes('h:' + 1 + ':0'), JSON.stringify(stream.items));
    assert.match(stream.text, /Começando( a resposta){5}/);
    const streamed = page.locator('#messages > [data-kind="ai"]').last();
    if (await streamed.locator('.turn-sum').count()) await streamed.locator('.turn-sum').click();
    const group = streamed.locator('.grp-head');
    if (await group.count() && await group.getAttribute('aria-expanded') === 'false') {
      await group.click();
      assert.equal(await group.getAttribute('aria-expanded'), 'true');
      await page.evaluate(() => renderMessages());
      assert.equal(await group.getAttribute('aria-expanded'), 'true', 'o grupo de passos continua aberto depois de redesenhar');
    }
    const thinkSummary = streamed.locator('details.think > summary');
    await thinkSummary.click();
    await page.waitForFunction(() => document.querySelector('#messages > [data-kind="ai"]:last-child details.think').open);
    await page.evaluate(() => renderMessages());
    assert(await page.evaluate(() => document.querySelector('#messages > [data-kind="ai"]:last-child details.think').open), 'raciocínio continua aberto depois de redesenhar');
    console.log('Linha do tempo Vue: passos concluídos estáveis no streaming, grupo e raciocínio que lembram aberto: ok.');


    const toolHead = streamed.locator('[data-k="t:s1"] .tool-head');
    await toolHead.click();
    assert.equal(await toolHead.getAttribute('aria-expanded'), 'true');
    assert(await page.evaluate(() => S.openTools.has('s1')));
    await page.evaluate(() => renderMessages());
    assert.equal(await toolHead.getAttribute('aria-expanded'), 'true', 'o cartão continua aberto depois de redesenhar');
    assert.match(await streamed.locator('[data-k="t:s1"] .tool').getAttribute('class'), /\bopen\b/);
    await toolHead.click();
    await page.evaluate(() => renderMessages());
    assert.equal(await toolHead.getAttribute('aria-expanded'), 'false');
    assert.equal((await streamed.locator('[data-k="t:s1"] .tool-state').textContent()).trim(), 'ok');
    console.log('Cartão de ferramenta Vue: abrir, fechar e estado com o tempo: ok.');

    // Pensando ao vivo: fechado, com frases de progresso que trocam e a contagem de palavras; abre no clique
    for (const vp of [{ width: 1280, height: 800, name: 'desk' }, { width: 390, height: 800, name: 'cel' }]) {
      const vpThink = page.viewportSize();
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate(() => {
        const c = newConv();
        c.messages.push({ role: 'user', content: 'Planeje a cena da ilha.', ts: Date.now() },
          { role: 'assistant', content: '', reasoning: 'Seis sobreviventes no máximo. O cético conserta a jangada. '.repeat(12), t0: Date.now() - 9000 });
        S.runs.set(c.id, { abort() {} });
        renderChat();
      });
      const liveThink = page.locator('#messages > [data-kind="ai"]').last().locator('details.think');
      await liveThink.waitFor();
      assert.equal(await liveThink.evaluate((d) => d.open), false, 'pensando, o raciocínio começa fechado');
      assert.match(await liveThink.getAttribute('class'), /\blive\b/);
      // t0 há 9 s: terceira frase
      assert.equal((await liveThink.locator('summary .lbl').textContent()).trim(), 'Organizando as ideias...');
      assert.match(await liveThink.locator('.think-n').textContent(), /\d+ palavras/);
      await page.waitForFunction(() => document.querySelector('#messages > [data-kind="ai"]:last-child details.think summary .lbl')?.textContent.trim() === 'Pesando as opções...', null, { timeout: 6000 });
      await page.screenshot({ path: '/tmp/pensando-' + vp.name + '.png' });
      await liveThink.locator('summary').click();
      await page.evaluate(() => { cur().messages.at(-1).reasoning += ' Mais uma ideia.'; renderMessages(); });
      assert.equal(await liveThink.evaluate((d) => d.open), true, 'aberto pela pessoa, continua aberto pensando');
      await page.evaluate(() => { S.runs.delete(cur().id); renderMessages(); });
      await page.setViewportSize(vpThink);
    }
    console.log('Pensando ao vivo: fechado, frases de progresso, contagem e abrir no clique: ok.');

    // Subagente pela API: raciocínio por passo, resultados antigos encurtados, contexto enxuto e desempenho no cartão
    const subRun = await page.evaluate(async () => {
      const keep = { streamApi, execTool, repairCalls, apis: S.info.apis, roles: S.settings.apiRoles, subThink: S.settings.subThink };
      S.info.apis = [{ id: 'fa', ready: true, model: 'modelo-rapido', name: 'API de teste' }];
      S.settings.apiRoles = { explorer: ['fa'] };
      delete S.settings.subThink;
      const calls = [];
      let n = 0;
      streamApi = async (msgs, tools, m, signal, onDelta, extra) => {
        const step = n++;
        calls.push({ think: extra._think || '', effort: extra._effort || '', sys: msgs[0].content, tools: msgs.filter((x) => x.role === 'tool').map((x) => x.content.length) });
        m.ttft = 200 + step * 10;
        m.usage = { prompt_tokens: 1000 * (step + 1), completion_tokens: 40, total_tokens: 1000 * (step + 1) + 40, prompt_tokens_details: { cached_tokens: step ? 800 * step : 0 } };
        if (step < 5) m.tool_calls = [{ id: 'r' + step, type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'arquivo' + step + '.txt' }) } }];
        else m.content = 'Relatório: achei o que precisava.';
        await new Promise((r) => setTimeout(r, 5));
      };
      let reads = 0;
      repairCalls = () => {}; // o servidor de teste não lista ferramentas: a chamada vale como veio
      execTool = async () => (reads++ === 3 ? { content: 'Arquivo não encontrado.', isError: true } : { content: 'linha\n'.repeat(600) });
      const tmsg = {};
      const tctx = { signal: new AbortController().signal, conv: cur(), groups: ['read'], ctxText: 'Data de hoje: hoje.\n\nDiagramas: use mermaid.\n\nPasta de trabalho: C:/teste\n\nPerguntar ao usuário: quando for ambíguo.', ws: 'C:/teste', mcp: [] };
      const r = await runExplorer({ task: 'Ache a configuração.' }, tctx, tmsg, null);
      streamApi = keep.streamApi; execTool = keep.execTool; repairCalls = keep.repairCalls;
      S.info.apis = keep.apis; S.settings.apiRoles = keep.roles; if (keep.subThink) S.settings.subThink = keep.subThink;
      return { r, calls, perf: tmsg.perf };
    });
    assert.equal(subRun.r.isError, false);
    assert.deepEqual(subRun.calls.map((c) => c.think), ['on', 'off', 'off', 'off', 'eco', 'off']);
    assert.equal(subRun.calls[0].effort, 'medium');
    // o passo 6 já recebe os 3 resultados mais antigos encurtados; os 2 últimos inteiros
    const lastTools = subRun.calls[5].tools;
    assert(lastTools.slice(0, 3).every((len) => len < 1000) && lastTools[4] > 2000, JSON.stringify(lastTools));
    assert(subRun.calls[0].sys.includes('Pasta de trabalho') && !subRun.calls[0].sys.includes('Diagramas') && !subRun.calls[0].sys.includes('Perguntar ao usuário'));
    assert.equal(subRun.perf.length, 6);
    assert.deepEqual(subRun.perf.map((p) => p.cached), [0, 800, 1600, 2400, 3200, 4000]);

    // o cartão do explore mostra o desempenho (PC e celular)
    await page.evaluate((perf) => {
      const c = newConv();
      const tc = { id: 'x1', type: 'function', function: { name: 'explore', arguments: JSON.stringify({ task: 'Ache a configuração.' }) } };
      c.messages.push(
        { role: 'user', content: 'Investigue.', ts: Date.now() },
        { role: 'assistant', content: '', tool_calls: [tc] },
        { role: 'tool', tool_call_id: 'x1', name: 'explore', status: 'ok', content: 'Relatório: achei o que precisava.', ms: 4200, perf, runOn: { api: 'API de teste', model: 'modelo-rapido' }, apiTokens: 21240,
          sub: [{ name: 'read_file', summary: 'arquivo0.txt', status: 'ok' }, { name: 'read_file', summary: 'arquivo1.txt', status: 'ok' }] },
        { role: 'assistant', content: 'Pronto.' },
      );
      S.openTools.add('x1');
      S.openTools.add('tl-open-' + 1);
      renderChat();
    }, subRun.perf);
    const perfBox = page.locator('#messages .step-perf').first();
    await perfBox.waitFor();
    assert.match(await perfBox.textContent(), /6 passos .* entrada 21k \(57% do cache\) · saída 240/);
    await perfBox.getByRole('button', { name: 'Ver cada passo' }).click();
    assert.equal(await perfBox.locator('.perf-row').count(), 6);
    assert.equal((await perfBox.locator('.perf-row').first().locator('.perf-think').textContent()).trim(), 'pensando');
    const hideToasts = () => page.evaluate(() => { $('#toasts').style.visibility = 'hidden'; });
    const wide = page.viewportSize();
    await hideToasts();
    await page.setViewportSize({ width: 1366, height: 900 });
    await perfBox.scrollIntoViewIfNeeded();
    await page.screenshot({ path: '/tmp/subagentes-pc.png' });
    await page.setViewportSize({ width: 390, height: 780 });
    await perfBox.scrollIntoViewIfNeeded();
    const rowBox = await perfBox.locator('.perf-row').first().boundingBox();
    assert(rowBox && rowBox.x >= 0 && rowBox.x + rowBox.width <= 390, 'linha do passo cabe no celular');
    await page.screenshot({ path: '/tmp/subagentes-celular.png' });
    await page.setViewportSize(wide);
    await page.evaluate(() => { $('#toasts').style.visibility = ''; });
    console.log('Subagentes pela API: raciocínio por passo, contexto enxuto e desempenho no cartão: ok.');

    // ícone dos subagentes: robozinho (explore) e vários (multi_explore), pulando enquanto rodam
    assert(await page.locator('#messages [data-k="t:x1"] svg .rb').count() >= 1);
    await page.evaluate(() => {
      const c = newConv();
      const tc = { id: 'm1', type: 'function', function: { name: 'multi_explore', arguments: JSON.stringify({ task: 'Mapear o projeto', subtasks: [{ task: 'Interface' }, { task: 'Servidor' }, { task: 'Testes' }] }) } };
      c.messages.push({ role: 'user', content: 'Mapeie.', ts: Date.now() }, { role: 'assistant', content: '', tool_calls: [tc] },
        { role: 'tool', tool_call_id: 'm1', name: 'multi_explore', status: 'running', content: '', subs: [
          { status: 'ok', task: 'Interface', runOn: { api: 'API B', model: 'rapido', moved: 'API A', why: 'limit' }, perf: [{ think: 'on', ms: 1200, in: 900, out: 30, cached: 0 }] },
          { status: 'running', task: 'Servidor', steps: 2, runOn: { api: 'API A', model: 'rapido' } },
          { status: 'queued', task: 'Testes' }] });
      S.runs.set(c.id, { abort() {} });
      S.openTools.add('m1');
      renderChat();
    });
    const multiStep = page.locator('#messages [data-k="t:m1"]');
    await multiStep.locator('.agc').waitFor();
    assert.equal(await page.locator('#messages .agc').count(), 1);
    assert.equal(await multiStep.locator('.agc-body > .substeps > .substep').count(), 3);
    assert.equal(await multiStep.locator('.agc-title').innerText(), 'Pesquisa em paralelo');
    await multiStep.locator('svg .rb').nth(2).waitFor({ state: 'attached' });
    assert.equal(await multiStep.locator('svg .rb').count() >= 3, true);
    assert.match(await multiStep.getAttribute('class'), /s-running/);
    assert.match(await multiStep.locator('.run-on').first().getAttribute('title'), /esperando o limite de pedidos por minuto/);
    await page.evaluate(() => { $('#toasts').style.visibility = 'hidden'; });
    const wide2 = page.viewportSize();
    await page.setViewportSize({ width: 1366, height: 900 });
    await multiStep.scrollIntoViewIfNeeded();
    await page.screenshot({ path: '/tmp/subagentes-robos-pc.png' });
    await page.setViewportSize({ width: 390, height: 780 });
    await multiStep.scrollIntoViewIfNeeded();
    await page.screenshot({ path: '/tmp/subagentes-robos-celular.png' });
    await page.setViewportSize(wide2);
    await page.evaluate(() => { $('#toasts').style.visibility = ''; S.runs.delete(cur().id); });

    // limite por minuto: a API da equipe que está esperando o limite cede a tarefa para uma livre
    backend.limitBusy = { fa: 30 };
    const moved = await page.evaluate(async () => {
      const keep = { streamApi, apis: S.info.apis, roles: S.settings.apiRoles };
      S.info.apis = [{ id: 'fa', ready: true, model: 'm', name: 'API A' }, { id: 'fb', ready: true, model: 'm', name: 'API B' }];
      S.settings.apiRoles = { explorer: ['fa', 'fb'] };
      API_BUSY.clear();
      const used = [];
      streamApi = async (msgs, tools, m, signal, onDelta, extra) => { used.push(extra._p); m.content = 'Relatório.'; m.usage = { prompt_tokens: 10, completion_tokens: 2 }; };
      const tmsg = {};
      await runExplorer({ task: 'Olhe.' }, { signal: new AbortController().signal, conv: cur(), groups: ['read'], ctxText: '', ws: 'C:/teste', mcp: [] }, tmsg, null);
      streamApi = keep.streamApi; S.info.apis = keep.apis; S.settings.apiRoles = keep.roles; API_BUSY.clear();
      return { used, runOn: tmsg.runOn };
    });
    backend.limitBusy = null;
    assert.deepEqual(moved.used, ['fb']);
    assert.equal(moved.runOn.why, 'limit');
    assert.equal(moved.runOn.moved, 'API A');

    // resposta que para de chegar no meio: corta pelo silêncio, não pelo tempo total
    const idle = await page.evaluate(async () => {
      const keep = streamRaw;
      streamRaw = async (msgs, tools, m, signal, onDelta) => {
        onDelta?.();
        await new Promise((resolve, reject) => { signal.addEventListener('abort', () => reject(new DOMException('abort', 'AbortError'))); });
      };
      const t0 = Date.now();
      try { await streamApi([], [], { content: '', reasoning: '', tool_calls: [] }, new AbortController().signal, null, { _p: 'x', _timeout: 5000, _idle: 300 }); return { ok: true }; }
      catch (e) { return { msg: String(e.message), ms: Date.now() - t0 }; }
      finally { streamRaw = keep; }
    });
    assert.match(idle.msg, /parou de responder no meio da resposta/);
    assert(idle.ms < 2000, 'cortou pelo silêncio');
    console.log('Subagentes: robozinhos no cartão, desvio do limite por minuto e corte por silêncio: ok.');

    // trocar o modelo no meio da resposta: o próximo passo já vai para o novo (antes um modelo local só valia na
    // mensagem seguinte, e saindo de uma API ativa o resto da resposta seguia nela)
    const swap = await page.evaluate(async () => {
      const keep = { streamRaw, apis: S.info.apis, models: S.models.models.slice(), active: S.models.active };
      S.info.apis = [{ id: 'A', ready: true, model: 'modelo-a', name: 'API A' }, { id: 'B', ready: true, model: 'modelo-b', name: 'API B' }];
      S.models.models.push({ id: 'api_A', model: 'remote:A', name: 'API A' }, { id: 'api_B', model: 'remote:B', name: 'API B' }, { id: 'local2', model: 'outro.gguf', name: 'Outro local' });
      const out = [];
      let to = '', step = 0, log = [];
      streamRaw = async (msgs, tools, m, signal, onDelta, extra) => {
        log.push(extra._remote ? 'api:' + extra._p : 'local:' + S.models.active);
        if (step++ === 0) { m.tool_calls = [{ id: 'c' + Date.now(), type: 'function', function: { name: 'list_dir', arguments: '{"path":"."}' } }]; chooseModel(to); }
        else m.content = 'ok';
        return {};
      };
      for (const [from, target, active] of [['api_A', 'api_B', keep.active], ['local', 'local2', 'local'], ['api_A', 'local', 'api_A']]) {
        if (S.models.active !== active) await activateModel(active, true);
        const c = newConv(); c.modelId = from; renderChat();
        c.messages.push({ role: 'user', content: 'oi', ts: Date.now() });
        to = target; step = 0; log = [];
        await runAgent(c);
        out.push({ log, notice: c.messages.some((m) => m.role === 'notice' && /Modelo trocado/.test(m.content)) });
      }
      streamRaw = keep.streamRaw; S.info.apis = keep.apis; S.models.models = keep.models;
      if (S.models.active !== keep.active) await activateModel(keep.active, true);
      return out;
    });
    assert.deepEqual(swap.map((x) => x.log), [['api:A', 'api:B'], ['local:local', 'local:local2'], ['api:A', 'local:local']]);
    assert(swap.every((x) => x.notice), JSON.stringify(swap));
    console.log('Trocar o modelo no meio da resposta: o próximo passo já usa o novo: ok.');

    // o modelo e o próprio contexto: #N em cada resultado, [medidor] depois de cada passo e forget
    const T = (name) => ({ type: 'function', function: { name, description: name, parameters: { type: 'object', properties: {} } } });
    backend.toolsReply = (req) => {
      const names = { read: ['read_file'], shell: ['run_command', 'job_output'], context: ['forget'], write: ['write_file'] };
      const tools = (req?.groups || []).flatMap((g) => names[g] || []).map(T);
      return { tools, meta: Object.fromEntries(tools.map((t) => [t.function.name, { source: 'builtin', mutating: false }])), catalog: '' };
    };
    backend.toolCallReply = (req) => ({ content: 'conteúdo de ' + JSON.parse(req.arguments).path + '\n' + 'x'.repeat(2500) });
    const selfCtx = await page.evaluate(async () => {
      const keep = { streamRaw, apis: S.info.apis, models: S.models.models.slice(), approval: S.settings.approval, adv: S.settings.advanced, harness: S.settings.harness, tools: { ...S.settings.tools } };
      S.info.apis = [{ id: 'A', ready: true, model: 'modelo-a', name: 'API A', context: 128000 }];
      S.models.models.push({ id: 'api_A', model: 'remote:A', name: 'API A' });
      S.settings.approval = 'never'; S.settings.tools.read = true;
      const runs = [];
      const call = (name, args) => ({ id: 'c' + Math.random().toString(36).slice(2), type: 'function', function: { name, arguments: JSON.stringify(args) } });
      let script = [];
      let step = 0, sent = [];
      streamRaw = async (msgs, tools, m, signal, onDelta, extra) => {
        if (!tools?.length) { m.content = 'ok'; return {}; } // pedido lateral atrasado (título de outra conversa): não é um passo
        sent.push({ msgs: msgs.map((x) => ({ role: x.role, content: typeof x.content === 'string' ? x.content : '' })), tools: (tools || []).map((t) => t.function.name), sys: msgs[0]?.content || '' });
        const next = script[step++];
        if (next) m.tool_calls = next; else m.content = 'Pronto.';
        m.usage = { prompt_tokens: 1000, completion_tokens: 20, prompt_tokens_details: { cached_tokens: 800 } };
        return {};
      };
      // modo normal: lê dois arquivos, esquece o primeiro, termina
      script = [[call('read_file', { path: 'a.txt' }), call('read_file', { path: 'b.txt' })], [call('read_file', { path: 'c.txt' })], [call('forget', { results: [1], note: 'a.txt tem a configuração X' })]];
      step = 0; sent = [];
      let c = newConv(); c.modelId = 'api_A'; renderChat();
      c.messages.push({ role: 'user', content: 'Leia os arquivos', ts: Date.now() });
      await runAgent(c);
      runs.push({ sent, forgot: c.messages.filter((m) => m.role === 'tool' && m.forgot != null).length });
      // zona de Testes: só o terminal
      S.settings.advanced = true; S.settings.harness = 'bash';
      script = []; step = 0; sent = [];
      c = newConv(); c.modelId = 'api_A'; renderChat();
      c.messages.push({ role: 'user', content: 'Oi', ts: Date.now() });
      await runAgent(c);
      runs.push({ sent });
      S.settings.harness = 'lean';
      script = []; step = 0; sent = [];
      c = newConv(); c.modelId = 'api_A'; renderChat();
      c.messages.push({ role: 'user', content: 'Oi', ts: Date.now() });
      await runAgent(c);
      runs.push({ sent });
      streamRaw = keep.streamRaw; S.info.apis = keep.apis; S.models.models = keep.models;
      Object.assign(S.settings, { approval: keep.approval, advanced: keep.adv, harness: keep.harness, tools: keep.tools });
      return runs;
    });
    backend.toolsReply = null; backend.toolCallReply = null;
    {
      const [normal, bash, lean] = selfCtx;
      const tool = (req) => req.msgs.filter((x) => x.role === 'tool').map((x) => x.content);
      // passo 2: os dois resultados numerados, o medidor no último
      const s2 = tool(normal.sent[1]);
      assert(s2[0].startsWith('[#1] conteúdo de a.txt') && s2[1].startsWith('[#2] conteúdo de b.txt'), JSON.stringify(s2.map((x) => x.slice(0, 30))));
      assert(!s2[0].includes('[medidor]') && /\[medidor\] contexto ~[\d,.]+k? de 128k tokens \(\d+%\) · compactação automática em \d+% · 80% do último pedido veio do cache · passo 1 · \d+ s nesta resposta/.test(s2[1]), s2[1].slice(-260));
      assert(/maiores resultados: #\d \(~/.test(s2[1]));
      // o medidor do passo anterior fica igual no pedido seguinte (cache)
      assert.equal(tool(normal.sent[2])[1], s2[1]);
      // depois do forget: #1 vira a nota, o resto fica
      const s4 = tool(normal.sent[3]);
      assert.equal(s4[0], '[#1 esquecido pelo modelo] a.txt tem a configuração X');
      assert(s4[1].startsWith('[#2] conteúdo de b.txt'));
      assert(/^\[#4\] Esqueci #1 \(~/.test(s4[3]), s4[3]);
      assert.equal(normal.forgot, 1);
      assert(normal.sent[0].tools.includes('forget'));
      // só o terminal: run_command, os jobs e o forget; instruções curtas
      assert.deepEqual([...bash.sent[0].tools].sort(), ['forget', 'job_output', 'run_command']);
      assert(bash.sent[0].sys.startsWith('Você é um agente rodando no Llama Studio') && bash.sent[0].sys.includes('Você tem só o terminal') && bash.sent[0].sys.length < 1500, bash.sent[0].sys.length);
      // enxuto: as ferramentas de sempre, instruções curtas
      assert(lean.sent[0].tools.includes('read_file') && lean.sent[0].tools.includes('forget'));
      assert(lean.sent[0].sys.includes('Use as ferramentas da lista') && lean.sent[0].sys.length < 1500);
    }
    console.log('O modelo e o próprio contexto: #N, medidor, forget e os modos enxuto e só o terminal: ok.');

    // zona de Testes: leitura adiantada (roda enquanto o modelo ainda escreve) e conectores só pelo código
    {
      const T2 = (name) => ({ type: 'function', function: { name, description: name, parameters: { type: 'object', properties: {} } } });
      const calls = [];
      backend.toolsReply = (req) => {
        const names = [...(req?.groups || []).flatMap((g) => ({ read: ['read_file'], code: ['execute_code'], toolsearch: ['search_tools'] })[g] || [])];
        const mcp = (req?.mcp || []).length && !req.lazy ? ['gh__list_issues'] : [];
        const tools = [...names, ...mcp, ...(req?.lazy ? [] : ['search_tools'])].map(T2);
        return { tools, meta: Object.fromEntries(tools.map((t) => [t.function.name, { source: t.function.name.includes('__') ? 'mcp' : 'builtin', mutating: t.function.name === 'execute_code' }])), catalog: req?.lazy && (req?.mcp || []).length ? 'Catálogo de ferramentas dos conectores\n\n## gh\n- gh__list_issues' : '', _req: req };
      };
      backend.toolCallReply = (req) => { calls.push({ name: req.name, at: Date.now() }); return { content: 'conteúdo de ' + JSON.parse(req.arguments || '{}').path }; };
      const r = await page.evaluate(async () => {
        const keep = { streamRaw, apis: S.info.apis, models: S.models.models.slice(), approval: S.settings.approval, adv: S.settings.advanced, spec: S.settings.specTools, code: S.settings.codeMode, tools: { ...S.settings.tools }, mcp: S.mcp };
        S.info.apis = [{ id: 'A', ready: true, model: 'modelo-a', name: 'API A', context: 128000 }];
        S.models.models.push({ id: 'api_A', model: 'remote:A', name: 'API A' });
        Object.assign(S.settings, { approval: 'never', advanced: true, specTools: true });
        S.settings.tools.read = true;
        const out = {};
        let step = 0, ended = 0;
        streamRaw = async (msgs, tools, m, signal, onDelta, extra) => {
          if (!tools?.length) { m.content = 'ok'; return {}; } // pedido lateral atrasado (título de outra conversa): não é um passo
          out.sys = msgs[0]?.content || ''; out.tools = (tools || []).map((t) => t.function.name);
          if (step++ === 0) {
            // o JSON da chamada chega aos pedaços; depois de completo, o modelo ainda demora para terminar
            m.tool_calls = [{ id: 'r1', type: 'function', function: { name: 'read_file', arguments: '{"path":"a' } }];
            await new Promise((ok) => setTimeout(ok, 250));
            m.tool_calls[0].function.arguments += '.txt"}';
            await new Promise((ok) => setTimeout(ok, 600));
            ended = Date.now();
          } else m.content = 'ok';
          return {};
        };
        let c = newConv(); c.modelId = 'api_A'; renderChat();
        c.messages.push({ role: 'user', content: 'leia', ts: Date.now() });
        await runAgent(c);
        out.ended = ended;
        out.spec = c.messages.find((m) => m.role === 'tool')?.spec === true;
        renderMessages();
        await new Promise((ok) => setTimeout(ok, 50));
        out.label = document.querySelector('#messages [data-k="t:r1"]')?.innerText || '';
        // conectores só pelo código
        S.settings.specTools = false; S.settings.codeMode = true;
        S.mcp = [{ name: 'gh', status: 'connected', tools: [] }];
        step = 1;
        c = newConv(); c.modelId = 'api_A'; renderChat();
        c.messages.push({ role: 'user', content: 'liste as issues', ts: Date.now(), parts: [{ kind: 'text', text: 'liste as issues' }, { kind: 'mcp', id: 'gh' }] });
        await runAgent(c);
        out.codeSys = out.sys; out.codeTools = out.tools;
        Object.assign(S.settings, { approval: keep.approval, advanced: keep.adv, specTools: keep.spec, codeMode: keep.code, tools: keep.tools });
        streamRaw = keep.streamRaw; S.info.apis = keep.apis; S.models.models = keep.models; S.mcp = keep.mcp;
        return out;
      });
      backend.toolsReply = null; backend.toolCallReply = null;
      const read = calls.find((x) => x.name === 'read_file');
      assert(read && read.at < r.ended, 'a leitura rodou antes de o modelo terminar a resposta');
      assert.equal(calls.filter((x) => x.name === 'read_file').length, 1);
      assert.equal(r.spec, true);
      assert.match(r.label, /⚡/);
      assert(r.codeTools.includes('execute_code') && !r.codeTools.some((n) => n.includes('__')) && !r.codeTools.includes('search_tools'), JSON.stringify(r.codeTools));
      assert(r.codeSys.includes('# Conectores pelo código') && r.codeSys.includes('gh__list_issues'), r.codeSys.slice(-400));
    }
    // describe() no execute_code: os parâmetros vêm da busca por nome
    const described = await page.evaluate(async () => {
      const keep = api;
      api = async (path, body) => path === '/api/tools/search' ? { tools: [{ name: 'gh__list_issues', server: 'gh', description: 'Lista issues', parameters: { type: 'object', properties: { repo: { type: 'string' } } } }] } : keep(path, body);
      const out = await runCode("const d = JSON.parse(await describe('gh__list_issues')); return Object.keys(d.parameters.properties);", { signal: new AbortController().signal, conv: cur() }, {});
      api = keep;
      return out;
    });
    assert.equal(described.isError, false);
    assert.match(described.content, /"repo"/);
    console.log('Testes: leitura adiantada com ⚡ e conectores só pelo código (describe incluso): ok.');

    // zona de Testes: prever a próxima leitura (PASTE leve). Depois do web_search, as primeiras páginas já abrem
    // enquanto o modelo pensa; quando ele pede uma delas, o resultado está pronto
    {
      const T3 = (name) => ({ type: 'function', function: { name, description: name, parameters: { type: 'object', properties: {} } } });
      const calls = [];
      backend.toolsReply = (req) => {
        const tools = (req?.groups || []).flatMap((g) => ({ web: ['web_search', 'web_fetch'], read: ['search_files', 'read_file'] })[g] || []).map(T3);
        return { tools, meta: Object.fromEntries(tools.map((t) => [t.function.name, { source: 'builtin', mutating: false }])), catalog: '' };
      };
      backend.toolCallReply = (req) => {
        const a = JSON.parse(req.arguments || '{}');
        calls.push({ name: req.name, key: a.url || a.path || a.query || a.name, at: Date.now() });
        if (req.name === 'web_search') return { content: '[1] Primeira\nhttps://a.test/1\ntrecho\n\n[2] Segunda\nhttps://a.test/2\ntrecho\n\nIMPORTANTE: leia com web_fetch.' };
        if (req.name === 'search_files') return { content: 'src/app.js:12: const x = 1\nsrc/util.js:3: export\nsrc/\n' };
        return { content: 'conteúdo de ' + (a.url || a.path) };
      };
      const r = await page.evaluate(async () => {
        const keep = { streamRaw, apis: S.info.apis, models: S.models.models.slice(), approval: S.settings.approval, adv: S.settings.advanced, paste: S.settings.pasteSpec, tools: { ...S.settings.tools } };
        S.info.apis = [{ id: 'A', ready: true, model: 'modelo-a', name: 'API A', context: 128000 }];
        S.models.models.push({ id: 'api_A', model: 'remote:A', name: 'API A' });
        Object.assign(S.settings, { approval: 'never', advanced: true, pasteSpec: true });
        S.settings.tools.web = true; S.settings.tools.read = true;
        const call = (name, args) => ({ id: 'p' + Math.random().toString(36).slice(2, 8), type: 'function', function: { name, arguments: JSON.stringify(args) } });
        const script = [
          [call('web_search', { query: 'lhamas' })],
          [call('web_fetch', { url: 'https://a.test/1' })],
          [call('search_files', { content: 'x' })],
          [call('read_file', { path: 'src/util.js' })],
        ];
        const asked = [];
        let step = 0;
        streamRaw = async (msgs, tools, m) => {
          if (!tools?.length) { m.content = 'ok'; return {}; } // pedidos laterais (título etc.)
          // o modelo "pensa" um pouco antes de pedir a próxima
          await new Promise((ok) => setTimeout(ok, 300));
          const next = script[step++];
          if (next) { m.tool_calls = next; asked.push({ name: next[0].function.name, at: Date.now() }); } else m.content = 'ok';
          return {};
        };
        const c = newConv(); c.modelId = 'api_A'; renderChat();
        c.messages.push({ role: 'user', content: 'pesquise', ts: Date.now() });
        await runAgent(c);
        renderMessages();
        await new Promise((ok) => setTimeout(ok, 50));
        const tools = c.messages.filter((m) => m.role === 'tool').map((m) => ({ name: m.name, spec: m.spec || null }));
        const labels = [...document.querySelectorAll('#messages .tl-item')].map((e) => e.innerText).join('\n');
        Object.assign(S.settings, { approval: keep.approval, advanced: keep.adv, pasteSpec: keep.paste, tools: keep.tools });
        streamRaw = keep.streamRaw; S.info.apis = keep.apis; S.models.models = keep.models;
        return { asked, tools, stats: c._pasteStats, labels };
      });
      backend.toolsReply = null; backend.toolCallReply = null;
      const fetch1 = calls.filter((x) => x.name === 'web_fetch' && x.key === 'https://a.test/1');
      const askedFetch = r.asked.find((x) => x.name === 'web_fetch');
      assert.equal(fetch1.length, 1, 'a página prevista não é aberta de novo');
      assert(fetch1[0].at < askedFetch.at, 'a página abriu antes de o modelo pedir');
      assert(calls.some((x) => x.name === 'web_fetch' && x.key === 'https://a.test/2'), 'a segunda também foi prevista');
      assert.equal(calls.filter((x) => x.name === 'read_file' && x.key === 'src/util.js').length, 1);
      assert(!calls.some((x) => x.name === 'read_file' && x.key === 'src/'), 'pasta não vira leitura');
      assert.deepEqual(r.tools.map((t) => t.spec), [null, 'paste', null, 'paste']);
      assert.deepEqual(r.stats, { tried: 4, hit: 2 });
      assert.match(r.labels, /🔮/);
    }
    console.log('Testes: prever a próxima leitura (PASTE leve) com 🔮: ok.');

    // sugestão ao digitar pela API: cinza depois do cursor, encolhe enquanto você digita o mesmo, Tab aceita
    await page.evaluate(() => {
      window.__completeKeep = { streamApi, apis: S.info.apis, roles: S.settings.apiRoles };
      S.info.apis = [{ id: 'fa', ready: true, model: 'rapido', name: 'API rápida' }];
      S.settings.apiRoles = { complete: 'fa' };
      window.__completeCalls = [];
      streamApi = async (msgs, tools, m, signal, onDelta, extra) => {
        const typed = msgs.at(-1).content.split('\n').slice(1).join('\n');
        window.__completeCalls.push({ typed, think: extra._think, p: extra._p });
        m.content = typed + (typed.endsWith('agora') ? ' mesmo, por favor' : ' leia um arquivo CSV e gere um gráfico');
      };
      const c = newConv(); renderChat();
      setEditorText('');
    });
    const input = page.locator('#input');
    const ghost = page.locator('#input [data-ghost]');
    await input.click();
    await page.keyboard.type('Quero criar um script que');
    await ghost.waitFor();
    assert.equal(await ghost.textContent(), ' leia um arquivo CSV e gere um gráfico');
    assert.deepEqual(await page.evaluate(() => [window.__completeCalls.length, window.__completeCalls[0].think, window.__completeCalls[0].p]), [1, 'off', 'fa']);
    assert.equal(await page.locator('.complete-hint kbd').textContent(), 'Tab');
    // digitar o começo da sugestão só encolhe (sem pedir de novo)
    await page.keyboard.type(' le');
    assert.equal(await ghost.textContent(), 'ia um arquivo CSV e gere um gráfico');
    assert.equal(await page.evaluate(() => window.__completeCalls.length), 1);
    // a sugestão não entra na mensagem até ser aceita
    assert.equal(await page.evaluate(() => partsToContent(readEditor())), 'Quero criar um script que le');
    await page.evaluate(() => { $('#toasts').style.visibility = 'hidden'; });
    const wideC = page.viewportSize();
    await page.setViewportSize({ width: 1366, height: 900 });
    const cbox = await page.locator('#composer').boundingBox();
    await page.screenshot({ path: '/tmp/sugestao-pc.png', clip: { x: cbox.x - 10, y: cbox.y - 44, width: cbox.width + 20, height: cbox.height + 54 } });
    await page.keyboard.press('Tab');
    await ghost.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => partsToContent(readEditor())), 'Quero criar um script que leia um arquivo CSV e gere um gráfico');
    // Esc descarta
    await page.keyboard.type(' agora');
    await ghost.waitFor();
    await page.keyboard.press('Escape');
    await ghost.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => partsToContent(readEditor())), 'Quero criar um script que leia um arquivo CSV e gere um gráfico agora');
    // celular: toque na sugestão aceita
    await page.setViewportSize({ width: 390, height: 780 });
    await input.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' sim');
    await page.keyboard.press('Backspace'); await page.keyboard.type('m agora');
    await ghost.waitFor();
    await page.screenshot({ path: '/tmp/sugestao-celular.png' });
    await ghost.tap();
    await ghost.waitFor({ state: 'detached' });
    assert.match(await page.evaluate(() => partsToContent(readEditor())), /sim agora mesmo, por favor$/);
    // sem API escolhida: não pede nada
    const callsBefore = await page.evaluate(() => window.__completeCalls.length);
    await page.evaluate(() => { S.settings.apiRoles = {}; });
    await page.keyboard.type(' e mais uma coisa');
    await page.waitForTimeout(1800);
    assert.equal(await page.evaluate(() => window.__completeCalls.length), callsBefore);
    await page.setViewportSize(wideC);
    await page.evaluate(() => {
      const k = window.__completeKeep;
      streamApi = k.streamApi; S.info.apis = k.apis; S.settings.apiRoles = k.roles;
      delete window.__completeKeep; delete window.__completeCalls;
      setEditorText(''); $('#toasts').style.visibility = '';
    });
    console.log('Sugestão ao digitar: cinza, encolhe, Tab, Esc, toque no celular e desligada sem API: ok.');

    // versão cloud: sem editor de vídeo; robô pode ser desligado só lá
    const cloudCheck = await page.evaluate(() => {
      const keep = { cloud: S.info.cloud, videos: S.settings.videos, bots: S.bots };
      S.settings.videos = true;
      S.info.cloud = true;
      const videosCloud = videosOn();
      const appsCloud = typeof preferenceGroups === 'function' ? preferenceGroups().some((g) => g.id === 'apps-opts') : null;
      S.info.cloud = false;
      const videosPc = videosOn();
      const appsPc = typeof preferenceGroups === 'function' ? preferenceGroups().some((g) => g.id === 'apps-opts') : null;
      const b = { id: 'bc1', name: 'Leitor', task: 'Ler', cloudOff: true, when: { kind: 'hours', every: 6 } };
      S.bots = [b];
      const pcStatus = botStatus(b)[1];
      S.info.cloud = true;
      const cloudStatus = botStatus(b)[1];
      Object.assign(S.info, { cloud: keep.cloud }); S.settings.videos = keep.videos; S.bots = keep.bots;
      return { videosCloud, videosPc, appsCloud, appsPc, pcStatus, cloudStatus };
    });
    assert.equal(cloudCheck.videosCloud, false);
    assert.equal(cloudCheck.videosPc, true);
    if (cloudCheck.appsCloud !== null) { assert.equal(cloudCheck.appsCloud, false); assert.equal(cloudCheck.appsPc, true); }
    assert.equal(cloudCheck.cloudStatus, 'desligado na versão cloud');
    assert.notEqual(cloudCheck.pcStatus, 'desligado na versão cloud');
    // no editor: "Rodar este robô na versão cloud" grava cloudOff
    await page.evaluate(() => { S.bots.push({ id: 'bc2', name: 'Robô da nuvem', task: 'Ler', when: null }); botEditDialog(S.bots.at(-1)); });
    const cloudToggle = page.getByLabel('Rodar este robô na versão cloud');
    if (!(await cloudToggle.isVisible())) await page.locator('.modal summary', { hasText: 'Mais opções' }).click();
    assert.equal(await cloudToggle.isChecked(), true);
    await cloudToggle.uncheck();
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await page.waitForFunction(() => S.bots.find((b) => b.id === 'bc2')?.cloudOff === true);
    await page.evaluate(() => { S.bots = S.bots.filter((b) => b.id !== 'bc2'); saveBots(); setView('chat'); });
    console.log('Versão cloud: sem editor de vídeo e robô desligado só na nuvem: ok.');

    // Autonomia dos robôs: retorno marcado, nova tentativa (com outra API a partir da segunda), lição e proposta
    backend.wakes = [];
    const auto1 = await page.evaluate(async () => {
      const b = { id: 'ba1', name: 'Vigia autônomo', role: 'Vigia um site', task: 'Veja o site', when: null, telegram: false, notify: false };
      S.bots.push(b);
      const c = ensureBotConv(b);
      const tctx = { conv: c };
      const wake = await runBotWake(tctx, { action: 'set', in_minutes: 120, task: 'Conferir se o site voltou' });
      const tooSoon = await runBotWake(tctx, { action: 'set', in_minutes: 2, task: 'x' });
      const list = await runBotWake(tctx, { action: 'list' });
      const cancel = await runBotWake(tctx, { action: 'cancel', id: 'w0' });
      // falha passageira: 1ª nova tentativa (mesma API), 2ª com outra API pronta
      const realAlt = window.botAltModel; window.botAltModel = () => ({ m: { id: 'alt-model', name: 'Alt' }, a: { name: 'API reserva' } });
      const realLesson = window.sideAsk; const asks = []; window.sideAsk = async (conv, sys, user) => { asks.push(user); return 'Abra a página de status antes de concluir que o site caiu.'; };
      c.modelId = 'orig-model';
      const fail = (wake) => {
        c.messages.push({ role: 'user', content: wake ? 'Continue' : 'Veja o site', ts: Date.now(), sched: 's', ...(wake ? { wake: 'retry' } : {}) });
        c.messages.push({ role: 'error', content: 'A API não respondeu (502).' });
        botAfterRun(c);
      };
      fail(false);
      const r1 = { n: c.botRetry?.n, model: c.modelId, retrying: BOT_RETRYING.has(c.id) };
      fail(true);
      const r2 = { n: c.botRetry?.n, model: c.modelId };
      fail(true); fail(true);
      await new Promise((ok) => setTimeout(ok, 50));
      const gaveUp = { retry: c.botRetry, model: c.modelId, notice: c.messages.some((m) => m.role === 'notice' && /Desisti depois de 4 tentativas/.test(m.content)) };
      await new Promise((ok) => setTimeout(ok, 50));
      const lesson = { mem: [...(c.botMemory || [])], learned: c.botLearned?.at(-1)?.text, asked: asks.length, notice: c.messages.some((m) => /Lição anotada/.test(m.content)) };
      // 👎 numa resposta também vira lição (uma por pedido)
      c.messages.push({ role: 'user', content: 'Resuma', ts: Date.now() }, { role: 'assistant', content: 'Resumo ruim.' });
      window.sideAsk = async () => 'Resuma em tópicos curtos, com o link de cada item.';
      rateMsg(c, c.messages.at(-1), -1);
      await new Promise((ok) => setTimeout(ok, 50));
      const down = c.botMemory.at(-1);
      window.botAltModel = realAlt; window.sideAsk = realLesson;
      // proposta: Sim manda o pedido para o robô escolhido
      const prop = runBotPropose(tctx, { task: 'Conferir de novo o site e avisar se voltou', why: 'Ficou fora ontem à noite' });
      const q = c.botAsks.find((x) => x.kind === 'task');
      const realDeliver = window.botDeliver; const sent = [];
      window.botDeliver = async (from, to, content) => { sent.push({ to: to.id, content }); return ''; };
      const feed = botNotices().find((n) => n.id === 'asks')?.items.map((i) => i.text) || [];
      botAskAnswer(c, q, true);
      await new Promise((ok) => setTimeout(ok, 30));
      window.botDeliver = realDeliver;
      const report = await runBotsReport(tctx, { pending: true, hours: 48 });
      return { wake: wake.content, tooSoon: tooSoon.isError, list: list.content, cancel: cancel.content, r1, r2, gaveUp, lesson, down, prop: prop.content, state: q.state, sent, feed, report: report.content };
    });
    assert.match(auto1.wake, /Retorno marcado para/);
    assert.equal(auto1.tooSoon, true);
    assert.match(auto1.list, /w0 · .*Conferir se o site voltou/);
    assert.match(auto1.cancel, /cancelado/);
    assert.deepEqual(auto1.r1, { n: 1, model: 'orig-model', retrying: true });
    assert.deepEqual(auto1.r2, { n: 2, model: 'alt-model' });
    assert.equal(auto1.gaveUp.retry, null);
    assert.equal(auto1.gaveUp.model, 'orig-model');
    assert.equal(auto1.gaveUp.notice, true);
    const retries = backend.wakes.filter((w) => w.kind === 'retry');
    assert.equal(retries.length, 3);
    assert.deepEqual(retries.map((w) => w.n), [1, 2, 3]);
    assert.match(retries[0].prompt, /Continue a tarefa de onde parou.*502/);
    assert.deepEqual(auto1.lesson.mem, ['Abra a página de status antes de concluir que o site caiu.']);
    assert.equal(auto1.lesson.learned, 'Abra a página de status antes de concluir que o site caiu.');
    assert.equal(auto1.lesson.notice, true);
    assert.equal(auto1.down, 'Resuma em tópicos curtos, com o link de cada item.');
    assert.match(auto1.prop, /Proposta enviada/);
    assert.ok(auto1.feed.some((t) => /Ficou fora ontem à noite — Conferir de novo o site/.test(t)));
    assert.equal(auto1.state, 'yes');
    assert.deepEqual(auto1.sent, [{ to: 'ba1', content: 'Proposta aprovada pelo usuário: Conferir de novo o site e avisar se voltou' }]);
    assert.match(auto1.report, /## Retornos marcados/);
    assert.match(auto1.report, /## Última execução deu erro/);
    // editor: as duas opções de autonomia, no celular
    const vpAuto = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 800 });
    await page.evaluate(() => botEditDialog(S.bots.find((b) => b.id === 'ba1')));
    const retryToggle = page.getByLabel('Tentar de novo sozinho quando der erro passageiro');
    if (!(await retryToggle.isVisible())) await page.locator('.modal summary', { hasText: 'Mais opções' }).click();
    await retryToggle.scrollIntoViewIfNeeded();
    assert.equal(await retryToggle.isChecked(), true);
    await page.screenshot({ path: '/tmp/robo-autonomia-cel.png' });
    await retryToggle.uncheck();
    await page.getByLabel('Anotar uma lição no caderno quando falhar ou receber 👎').uncheck();
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await page.waitForFunction(() => S.bots.find((b) => b.id === 'ba1')?.retry === false && S.bots.find((b) => b.id === 'ba1')?.lessons === false);
    // desligado: erro passageiro não marca nova tentativa
    const off = await page.evaluate(() => {
      const c = botConv(S.bots.find((b) => b.id === 'ba1'));
      c.messages.push({ role: 'user', content: 'Veja', ts: Date.now() }, { role: 'error', content: 'A API não respondeu (502).' });
      const n = c.messages.length;
      botAfterRun(c);
      return { retry: c.botRetry, extra: c.messages.length - n };
    });
    assert.equal(off.retry, null);
    assert.equal(off.extra, 0);
    await page.setViewportSize(vpAuto);
    await page.evaluate(() => { S.bots = S.bots.filter((b) => b.id !== 'ba1'); saveBots(); setView('chat'); });
    console.log('Robôs autônomos: retorno marcado, nova tentativa com outra API, desistência com lição, 👎 vira lição e proposta com Sim: ok.');

    // Aviso de robô com texto longo: "Ver mais" abre com rolagem e o aviso não some sozinho enquanto aberto
    for (const vp of [{ width: 1280, height: 800, name: 'desk' }, { width: 390, height: 800, name: 'cel' }]) {
      const vpNote = page.viewportSize();
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate(() => {
        overlays().notes = [];
        const long = 'A meta de inventário estilo Tarkov está travada numa revisão que o juiz não conseguiu avaliar duas vezes seguidas — ninguém pediu nada e ela está parada desde ontem.\n\n' + 'Rodar de novo a revisão da meta com o juiz de outra API, conferir os arquivos de src/game/area.js e dizer o que falta para fechar. '.repeat(6);
        botNote1({ icon: 'chat', title: 'Planejador propõe', text: long, ms: 600, acts: [['Sim', () => {}, true], ['Não', () => {}]] });
      });
      const note = page.locator('#bot-notes .bot-note').last();
      await note.locator('.bn-more').click();
      const st = await note.evaluate((el) => { const t = el.querySelector('.bn-text'); return { scroll: t.scrollHeight > t.clientHeight, oy: getComputedStyle(t).overflowY, h: t.clientHeight, expanded: el.querySelector('.bn-more').getAttribute('aria-expanded') }; });
      assert.equal(st.oy, 'auto');
      assert.equal(st.scroll, true);
      assert.equal(st.expanded, 'true');
      assert.ok(st.h <= 320);
      await page.mouse.move(2, vp.height - 2);
      await page.waitForTimeout(900);
      assert.equal(await note.isVisible(), true, 'aberto, não some sozinho');
      await note.locator('.bn-text').evaluate((t) => { t.scrollTop = t.scrollHeight; });
      await page.screenshot({ path: '/tmp/aviso-longo-' + vp.name + '.png' });
      await note.locator('.bn-more').click();
      assert.equal(await note.locator('.bn-more').getAttribute('aria-expanded'), 'false');
      await page.evaluate(() => { overlays().notes = []; });
      await page.setViewportSize(vpNote);
    }
    console.log('Aviso de robô com texto longo: Ver mais com rolagem, sem sumir enquanto aberto: ok.');

    // Corpo do cartão em Vue: diff de edição, resultado e pedido de permissão que responde pelo botão
    await page.evaluate(() => {
      const c = newConv();
      const edit = { id: 'e1', type: 'function', function: { name: 'edit_file', arguments: JSON.stringify({ path: 'a.txt', old_text: 'velho', new_text: 'novo' }) } };
      const cmd = { id: 'c1', type: 'function', function: { name: 'run_command', arguments: JSON.stringify({ command: 'dir' }) } };
      c.messages.push(
        { role: 'user', content: 'Edite e rode.', ts: Date.now() },
        { role: 'assistant', content: '', tool_calls: [edit, cmd] },
        { role: 'tool', tool_call_id: 'e1', name: 'edit_file', status: 'ok', content: 'Arquivo alterado.' },
        { role: 'tool', tool_call_id: 'c1', name: 'run_command', status: 'approval', content: '' },
      );
      S.runs.set(c.id, { abort() {} });
      window.testAnswer = null;
      S.approvals.set('c1', (a) => { window.testAnswer = a; });
      S.openTools.add('e1');
      renderChat();
    });
    const editCard = page.locator('#messages .tool[data-id="e1"]');
    await editCard.locator('.diff .del', { hasText: 'velho' }).waitFor({ state: 'attached' });
    await editCard.locator('.diff .add', { hasText: 'novo' }).waitFor({ state: 'attached' });
    await editCard.locator('pre.result-text', { hasText: 'Arquivo alterado.' }).waitFor({ state: 'attached' });
    const approval = page.locator('#messages .tool[data-id="c1"] .approval');
    await approval.getByRole('button', { name: 'Permitir', exact: true }).click();
    assert.equal(await page.evaluate(() => window.testAnswer), 'allow');
    await page.evaluate(() => { S.runs.delete(cur().id); S.approvals.delete('c1'); renderMessages(); });
    console.log('Corpo do cartão Vue: diff, resultado e permissão: ok.');

    // "digitando" e "pensando" ao lado do nome, com cursor no texto que chega; e o mesmo numa conversa que roda
    // em outro lugar (celular vendo a tarefa do PC), com o texto ao vivo que vem da lista de tarefas
    await page.evaluate(() => {
      const c = newConv();
      c.messages.push({ role: 'user', content: 'Oi', ts: Date.now() }, { role: 'assistant', content: '' });
      S.runs.set(c.id, { abort() {} });
      renderChat();
    });
    const activity = page.locator('#messages .msg-ai .ai-head .ai-activity');
    await activity.and(page.locator('[data-kind="thinking"]')).waitFor();
    assert.equal((await activity.textContent()).trim(), 'pensando');
    await page.evaluate(() => { cur().messages.at(-1).content = 'Olá! Estou escrevendo'; renderMessages(); });
    await activity.and(page.locator('[data-kind="typing"]')).waitFor();
    assert.equal(await page.locator('#messages .msg-ai .md-live').count(), 1);
    await page.evaluate(() => { S.runs.delete(cur().id); renderMessages(); });
    await activity.waitFor({ state: 'detached' });
    assert.equal(await page.locator('#messages .msg-ai .md-live').count(), 0);
    await page.locator('#messages .msg-ai .ai-head .stamp').waitFor({ state: 'attached' });

    await page.evaluate(() => {
      window.__realJobs = refreshBackgroundJobs;
      refreshBackgroundJobs = async () => BG.snapshot.list;
      const c = newConv();
      c.messages.push({ role: 'user', content: 'Conte uma história', ts: Date.now() });
      c.bg = { state: 'running', at: Date.now() };
      const job = { id: 'j1', conv: c.id, state: 'running', created: Date.now(), progress: 'Pensando', live: null };
      BG.snapshot = { executor: true, list: [job], jobs: new Map([[c.id, job]]) };
      renderChat();
    });
    await activity.and(page.locator('[data-kind="thinking"]')).waitFor();
    await page.evaluate(() => {
      const job = BG.jobs.get(cur().id);
      job.live = { n: 1, from: 0, text: 'Era uma vez um lhama' };
      BG.snapshot = { ...BG.snapshot };
    });
    await page.locator('#messages .msg-ai .md-live', { hasText: 'Era uma vez um lhama' }).waitFor();
    await activity.and(page.locator('[data-kind="typing"]')).waitFor();
    // a conversa sincronizou só o começo: o texto ao vivo continua de onde ela parou
    await page.evaluate(() => {
      cur().messages.push({ role: 'assistant', content: 'Era uma vez' });
      const job = BG.jobs.get(cur().id);
      job.live = { n: 1, from: 8, text: 'vez um lhama que falava' };
      BG.snapshot = { ...BG.snapshot };
    });
    await page.locator('#messages .msg-ai .md-live', { hasText: 'Era uma vez um lhama que falava' }).waitFor();
    // terminou: fica só o que sincronizou, sem "digitando"
    await page.evaluate(() => {
      const c = cur();
      c.messages.at(-1).content = 'Era uma vez um lhama que falava.';
      c.bg = null;
      BG.snapshot = { executor: true, list: [], jobs: new Map() };
      renderMessages();
    });
    await activity.waitFor({ state: 'detached' });
    assert.equal(await page.locator('#messages .msg-ai .md-live').count(), 0);
    await page.evaluate(() => { refreshBackgroundJobs = window.__realJobs; delete window.__realJobs; });
    console.log('Digitando e pensando, aqui e numa tarefa rodando em outro lugar: ok.');

    // Perguntas do modelo (ask_user) em Vue: marcar, redesenhar sem perder, outra resposta e Responder
    await page.evaluate(() => {
      const c = newConv();
      const questions = [
        { question: 'Qual cor?', header: 'Cor', options: [{ label: 'Azul (recomendado)' }, { label: 'Verde' }] },
        { question: 'Qual tamanho?', header: 'Tamanho', options: [{ label: 'P' }, { label: 'G' }] },
      ];
      const ask = { id: 'q1', type: 'function', function: { name: 'ask_user', arguments: JSON.stringify({ questions }) } };
      c.messages.push({ role: 'user', content: 'Pergunte.', ts: Date.now() }, { role: 'assistant', content: '', tool_calls: [ask] },
        { role: 'tool', tool_call_id: 'q1', name: 'ask_user', status: 'question', content: '' });
      S.runs.set(c.id, { abort() {} });
      window.testAnswer = null;
      S.approvals.set('q1', (a) => { window.testAnswer = a; });
      renderChat();
    });
    const askCard = page.locator('#messages .askq[data-ask="q1"]');
    await askCard.getByRole('button', { name: /Verde/ }).click();
    await page.evaluate(() => renderMessages());
    assert.equal(await askCard.getByRole('button', { name: /Verde/ }).getAttribute('aria-pressed'), 'true', 'a marcação sobrevive ao redesenho');
    await askCard.locator('.askq-next').click();
    await askCard.locator('.askq-other').fill('Médio');
    await askCard.locator('.askq-other').press('Enter');
    const answered = await page.evaluate(() => window.testAnswer);
    assert.deepEqual(answered.answers.map((a) => [a.chosen, a.other]), [[['Verde'], ''], [[], 'Médio']]);
    await page.evaluate(() => { S.runs.delete(cur().id); renderMessages(); });
    console.log('Perguntas do modelo em Vue: marcar, redesenhar, outra resposta e Responder: ok.');

    // ordem dos modelos de visão: a escolhida primeiro, depois a equipe de exploradores e as outras que enxergam
    const visionOrder = await page.evaluate(() => {
      const prev = { apis: S.info.apis, roles: S.settings.apiRoles };
      S.info.apis = [
        { id: 'a', ready: true, vision: true, model: 'm1' }, { id: 'b', ready: true, vision: true, model: 'm2' },
        { id: 'c', ready: true, model: 'm3' }, { id: 'd', ready: true, vision: true, model: 'm4' },
      ];
      S.settings.apiRoles = { explorer: ['c', 'a'], vision: ['d', 'b'] };
      const ordered = visionQueue().map((a) => a.id).join(',');
      const except = visionQueue('d').map((a) => a.id).join(',');
      S.settings.apiRoles = { explorer: ['c', 'a'] };
      const none = visionQueue().map((a) => a.id).join(',');
      S.info.apis = prev.apis; S.settings.apiRoles = prev.roles;
      return { ordered, except, none };
    });
    assert.deepEqual(visionOrder, { ordered: 'd,b,a', except: 'b,a', none: 'a,b,d' });
    console.log('Ordem de prioridade dos modelos de visão: ok.');

    // Painéis da resposta em Vue: comparação A/B, verificação, espera com progresso, prévia de página e artefato
    await page.evaluate(() => {
      const c = newConv();
      const w = { id: 'w1', type: 'function', function: { name: 'write_file', arguments: JSON.stringify({ path: 'pagina.html', content: '<p>oi</p>' }) } };
      const art = { id: 'r1', type: 'function', function: { name: 'artifact', arguments: '{}' } };
      c.messages.push(
        { role: 'user', content: 'Faça a página.', ts: Date.now() },
        { role: 'assistant', content: '', tool_calls: [w, art] },
        { role: 'tool', tool_call_id: 'w1', name: 'write_file', status: 'ok', content: 'ok' },
        { role: 'tool', tool_call_id: 'r1', name: 'artifact', status: 'ok', content: 'ok', data: { artifact: { id: 'a1', v: 2, kind: 'doc', title: 'Relatório' } } },
        { role: 'assistant', content: 'Pronto.', ab: { status: 'pending', a: { by: 'Local' }, b: { by: 'Groq', text: 'Outra versão.' } },
          verify: { status: 'done', by: 'Groq', claims: [{ claim: 'A Terra é redonda', status: 'ok' }, { claim: 'Lua de queijo', status: 'contradiz', note: 'falso' }] } },
      );
      S.settings.collapseTurns = false;
      window.testChoice = null;
      window.abChoose = (_c, _m, w) => { window.testChoice = w; };
      renderChat();
    });
    const panelTurn = page.locator('#messages > [data-kind="ai"]').last();
    await panelTurn.locator('.ab-cols .ab-col .md', { hasText: 'Outra versão.' }).waitFor();
    await panelTurn.getByRole('button', { name: 'B é melhor' }).click();
    assert.equal(await page.evaluate(() => window.testChoice), 'b');
    const verify = panelTurn.locator('details.verify');
    await verify.locator('li.v-contradiz', { hasText: 'Lua de queijo' }).waitFor({ state: 'attached' });
    await panelTurn.locator('.art-card', { hasText: 'Relatório' }).waitFor({ state: 'attached' });
    const prevCard = panelTurn.locator('.prev-card');
    await prevCard.waitFor({ state: 'attached' });
    const prevToggle = prevCard.getByRole('button', { name: 'Prévia' });
    if (await prevToggle.isVisible()) {
      await prevToggle.click();
      await prevCard.locator('.html-prev[data-path="pagina.html"]').waitFor({ state: 'attached' });
      assert.equal(await prevToggle.getAttribute('aria-expanded'), 'true');
    }
    const waitShown = await page.evaluate(() => {
      const c = cur();
      c.messages.push({ role: 'user', content: 'De novo.', ts: Date.now() }, { role: 'assistant', content: '', _t0: Date.now() - 3000, _pp: { total: 9000, cache: 1000, processed: 5000 } });
      S.runs.set(c.id, { abort() {} });
      renderMessages();
      const el = document.querySelector('#messages > [data-kind="ai"]:last-child .wprog');
      const out = el && [el.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow'), el.textContent];
      S.runs.delete(c.id); c.messages.splice(-2); renderMessages();
      return out;
    });
    assert(waitShown && waitShown[0] === '50', JSON.stringify(waitShown));
    console.log('Painéis da resposta em Vue: comparação, verificação, espera, prévia e artefato: ok.');

    await page.evaluate(() => {
      const c = newConv();
      const call = (id, name, path) => ({ id, type: 'function', function: { name, arguments: JSON.stringify({ path }) } });
      c.messages.push(
        { role: 'user', content: 'Confira o relatório.', ts: Date.now() },
        { role: 'assistant', content: '', tool_calls: [call('tool-clock', 'read_file', 'relatorio.md'), call('tool-error', 'write_file', 'notas.md')] },
        { role: 'tool', tool_call_id: 'tool-clock', name: 'read_file', status: 'running', _t0: Date.now() - 2500, content: '' },
        { role: 'tool', tool_call_id: 'tool-error', name: 'write_file', status: 'error', isError: true, content: 'Falha de escrita simulada' },
      );
      renderChat();
    });
    const groupIndicator = page.locator('.grp-head [data-message-view="tool-group"]');
    assert.match(await groupIndicator.textContent(), /2 passos/);
    await groupIndicator.locator('..').tap();
    const clock = page.locator('[data-id="tool-clock"] .tool-state');
    const initialTime = await clock.textContent();
    assert.match(initialTime, /executando · /);
    await page.waitForFunction((before) => {
      const el = $('[data-id="tool-clock"] .tool-state');
      return !!el && el.textContent !== before;
    }, initialTime);

    await page.getByRole('button', { name: 'Histórico da conversa', exact: true }).tap();
    await dialog.getByText('Etapas e alterações', { exact: true }).tap();
    const toolsFilter = dialog.getByRole('button', { name: 'Ferramentas', exact: true });
    await toolsFilter.tap();
    const historyRun = dialog.locator('.act-row.k-tool[title="read_file"]');
    await historyRun.evaluate((el) => { window.testHistoryToolRow = el; });
    assert(await historyRun.evaluate((el) => el.classList.contains('s-running')));
    await toolsFilter.focus();
    await page.evaluate(() => {
      const tool = cur().messages.find((m) => m.tool_call_id === 'tool-clock');
      tool.status = 'ok';
      tool.ms = 4100;
      renderMessages(true);
    });
    await dialog.locator('.act-row.k-tool.s-ok[title="read_file"]').waitFor();
    assert(await historyRun.evaluate((el) => el === window.testHistoryToolRow));
    assert.equal(await toolsFilter.getAttribute('aria-pressed'), 'true');
    assert(await toolsFilter.evaluate((el) => el === document.activeElement));
    await dialog.getByRole('button', { name: /Erros/ }).tap();
    await dialog.getByText('Falha de escrita simulada', { exact: true }).waitFor();
    assert.equal(await historyRun.count(), 0);
    await page.evaluate(() => { delete window.testHistoryToolRow; });
    console.log('Relógio reativo, mudança de status e filtros do histórico sem recriar a linha: ok.');

    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.evaluate(() => { cur().title = 'Conversa de navegação Vue'; renderChatTitle(); renderConvList(); });
    await page.locator('#side-btn').tap();
    const sidebar = page.locator('#side[data-v-app]');
    const search = sidebar.locator('#search');
    await page.keyboard.press('Control+k');
    await search.fill('Agenda');
    await sidebar.locator('#command-0').getByText('Robôs · Agenda').waitFor();
    await search.fill('Robôs');
    await sidebar.locator('#command-0').getByText('Robôs').waitFor();
    await search.press('Escape');
    await sidebar.locator('#nav-more').click();
    await sidebar.getByRole('button', { name: 'Personalizar atalhos' }).click();
    assert.equal(await sidebar.getByRole('checkbox', { name: 'Calendário' }).count(), 0);
    const processShortcut = sidebar.getByRole('checkbox', { name: 'Processos' });
    await processShortcut.check();
    await sidebar.locator('.nav > [data-view="procs"]').waitFor();
    await processShortcut.uncheck();
    await sidebar.locator('#nav-more').click();
    await search.fill('navegação vue');
    const matching = sidebar.locator('.conv').filter({ hasText: 'Conversa de navegação Vue' });
    await matching.waitFor();
    assert.equal(await sidebar.locator('.conv').count(), 1);
    await matching.evaluate((row) => { window.testNavRow = row; });
    await page.evaluate(() => renderConvList());
    assert(await matching.evaluate((row) => row === window.testNavRow));
    assert(await search.evaluate((input) => input === document.activeElement));
    await matching.tap();
    await page.locator('#toggle-ws').tap();

    const workspaceVue = page.locator('#ws[data-v-app]');
    backend.workspaceDirectories = {
      '.': [{ name: 'anexos', rel: 'anexos', path: 'C:/teste/anexos', dir: true }],
      anexos: [{ name: 'registro.txt', rel: 'anexos/registro.txt', path: 'C:/teste/anexos/registro.txt', size: 5 }],
    };
    await workspaceVue.getByRole('tab', { name: 'Arquivos', exact: true }).tap();
    await workspaceVue.getByRole('button', { name: 'Árvore', exact: true }).tap();
    await workspaceVue.getByRole('button', { name: 'Atualizar', exact: true }).tap();
    const folder = workspaceVue.locator('#ws-tree .node.dir').filter({ hasText: 'anexos' });
    await folder.tap();
    const file = workspaceVue.locator('#ws-tree .node').filter({ hasText: 'registro.txt' });
    await file.tap();
    assert.equal(await folder.getAttribute('aria-expanded'), 'true');
    assert(await file.evaluate((el) => el.classList.contains('sel')));
    await workspaceVue.locator('#ws-preview pre').getByText('Antes', { exact: true }).waitFor();
    await workspaceVue.locator('#ws-preview').getByRole('button', { name: 'Fechar', exact: true }).tap();
    assert.equal(await file.evaluate((el) => el.classList.contains('sel')), false);

    backend.notebookCards = [
      { id: 1, title: 'Hipótese do relatório', status: 'hipótese', at: 1 },
      { id: 2, title: 'Teste de rede', status: 'hipótese', at: 2 },
    ];
    await workspaceVue.getByRole('tab', { name: 'Caderno', exact: true }).tap();
    const notebook = workspaceVue.locator('#ws-notebook');
    const filterNotebook = notebook.getByRole('textbox', { name: 'Filtrar cartões', exact: true });
    await filterNotebook.fill('relatório');
    await notebook.getByText('Hipótese do relatório', { exact: true }).waitFor();
    assert.equal(await notebook.getByText('Teste de rede', { exact: true }).count(), 0);
    assert(await filterNotebook.evaluate((input) => input === document.activeElement));
    await page.evaluate(() => openArtifact('teste-vue', 1, { quiet: true }));
    const artifact = workspaceVue.locator('#ws-artifact');
    await artifact.getByText('Conteúdo da versão 1', { exact: true }).waitFor();
    await artifact.getByRole('combobox', { name: 'Versão', exact: true }).selectOption('2');
    await artifact.getByText('Conteúdo da versão 2', { exact: true }).waitFor();
    assert.equal(await workspaceVue.getByRole('tab', { name: 'Artefato', exact: true }).getAttribute('aria-selected'), 'true');
    await page.evaluate(() => { delete window.testNavRow; });
    console.log('Navegação, busca, árvore, prévia, caderno e versões de artefatos reativos no celular: ok.');

    backend.artifacts = [{ id: 'art-list', title: 'Relatório para revisão', kind: 'markdown', v: 2 }];
    await page.evaluate(() => setView('artifacts'));
    const gallery = page.locator('#view-artifacts .page[data-v-app]');
    await gallery.getByRole('button', { name: /Relatório para revisão/ }).waitFor();
    await gallery.getByRole('searchbox', { name: 'Buscar artefatos' }).fill('inexistente');
    await gallery.getByText('Nada com esse nome.').waitFor();
    await gallery.getByRole('searchbox', { name: 'Buscar artefatos' }).fill('');
    await gallery.getByRole('button', { name: 'Renomear', exact: true }).tap();
    const rename = dialog.getByRole('textbox', { name: 'Novo nome' });
    await rename.fill('Relatório revisado');
    await rename.press('Enter');
    await gallery.getByRole('button', { name: /Relatório revisado/ }).waitFor();
    assert.equal(backend.artifacts[0].title, 'Relatório revisado');

    await page.evaluate(() => setView('personas'));
    const personas = page.locator('#persona-page[data-v-app]');
    await personas.getByRole('button', { name: 'Nova personalidade' }).tap();
    const personaName = dialog.getByRole('textbox', { name: 'Nome', exact: true });
    assert(await personaName.evaluate((input) => input === document.activeElement));
    await personaName.fill('Revisora Vue');
    await dialog.getByRole('textbox', { name: 'Prompt de sistema', exact: true }).fill('Confira as fontes.');
    const color = dialog.getByRole('button', { name: /^Cor / }).nth(1);
    await color.tap();
    assert.equal(await color.getAttribute('aria-pressed'), 'true');
    const personaIcon = dialog.getByRole('button', { name: 'Ícone search', exact: true });
    await personaIcon.tap();
    assert.equal(await personaIcon.getAttribute('aria-pressed'), 'true');
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.screenshot({ path: '/tmp/persona-icone-editor.png' });
    await dialog.getByRole('button', { name: 'Criar', exact: true }).tap();
    await personas.getByText('Revisora Vue', { exact: true }).waitFor();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => S.personas.find((p) => p.name === 'Revisora Vue').icon), 'search');
    assert.equal(await personas.locator('.persona .p-avatar svg').count() >= 1, true);

    // selo da personalidade: o símbolo do studio fica; a troca e a edição chegam pela reatividade, sem redesenhar
    await page.evaluate(() => {
      const c = observeConversation({ id: 'selo-persona', title: 'Selo', messages: [{ role: 'user', content: 'oi' }, { role: 'assistant', content: 'olá' }] });
      S.convs.unshift(c); S.curId = c.id; setView('chat'); renderConvList(); renderMessages();
    });
    const seloTurn = page.locator('#messages .msg-ai').last();
    await seloTurn.locator('.ai-mark svg.llama-mark').waitFor();
    assert.equal(await seloTurn.locator('.ai-persona').count(), 0);
    await page.evaluate(() => {
      window.__seloRenders = 0; window.__seloKeep = renderMessages;
      renderMessages = (...a) => { window.__seloRenders++; return window.__seloKeep(...a); };
      cur().personaId = S.personas.find((p) => p.name === 'Revisora Vue').id;
    });
    const selo = seloTurn.locator('.ai-persona');
    await selo.waitFor();
    assert.equal(await selo.getAttribute('aria-label'), 'Revisora Vue');
    assert.equal(await selo.locator('svg').count(), 1);
    assert.equal(await seloTurn.locator('.ai-mark svg.llama-mark').count(), 1, 'o símbolo do studio continua');
    await page.evaluate(() => { const p = S.personas.find((x) => x.name === 'Revisora Vue'); p.icon = undefined; p.color = '#c2410c'; });
    await page.waitForFunction(() => [...document.querySelectorAll('#messages .ai-persona')].some((e) => e.textContent.trim() === 'R'));
    assert.equal(await page.evaluate(() => window.__seloRenders), 0, 'o selo muda sem renderMessages');
    await page.evaluate(() => { cur().personaId = S.personas.find((x) => x.name === 'Revisora Vue').id; S.personas.find((x) => x.name === 'Revisora Vue').icon = 'search'; });
    await seloTurn.locator('.ai-persona svg').waitFor();
    await seloTurn.screenshot({ path: '/tmp/persona-selo.png' });
    const seloView = page.viewportSize();
    await page.setViewportSize({ width: 320, height: 640 });
    await seloTurn.locator('.ai-persona svg').waitFor();
    await page.screenshot({ path: '/tmp/persona-selo-320.png' });
    await page.evaluate(() => { cur().personaId = null; });
    await selo.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => window.__seloRenders), 0);
    await page.evaluate(() => { renderMessages = window.__seloKeep; S.convs = observeState(S.convs.filter((c) => c.id !== 'selo-persona')); S.curId = S.convs[0]?.id || null; });
    await page.setViewportSize(seloView);
    console.log('Selo da personalidade no símbolo do studio, pela reatividade: ok.');
    backend.skills = [{ id: 'skill-vue', name: 'Revisar dados', description: 'Exemplo', editable: true, files: [] }];
    await page.evaluate(() => setView('skills'));
    const skill = page.locator('#skills-page[data-v-app]').getByRole('checkbox', { name: 'Ativar Revisar dados no chat' });
    await skill.locator('..').tap();
    assert(await page.evaluate(() => S.sel.skills.includes('skill-vue')));
    await skill.locator('..').tap();
    assert(await page.evaluate(() => !S.sel.skills.includes('skill-vue')));

    backend.connectors = [{ name: 'Teste Vue', status: 'connected', kind: 'stdio', config: { command: 'teste' },
      tools: [{ name: 'listar' }, { name: 'validar' }], hidden: [] }];
    await page.evaluate(() => setView('mcp'));
    const connectors = page.locator('#connectors-page[data-v-app]');
    await connectors.getByText('Ferramentas (2)', { exact: true }).tap();
    const toolSearch = connectors.getByRole('searchbox', { name: /Filtrar/ });
    await toolSearch.fill('validar');
    await connectors.getByRole('checkbox', { name: 'validar', exact: true }).locator('../..').tap();
    await page.waitForFunction(() => S.mcp[0].hidden.includes('validar'));
    assert(await toolSearch.evaluate((element) => element.closest('details').open));

    await page.evaluate(() => setView('calendar'));
    const calendar = page.locator('#view-bots #calendar-page');
    assert.equal(await page.locator('#view-calendar').count(), 0);
    await calendar.locator('.cal-n').first().waitFor();
    const currentMonth = await calendar.locator('.cal-month').textContent();
    await calendar.getByRole('button', { name: 'Próximo mês' }).tap();
    await calendar.locator('.cal-month').filter({ hasNotText: currentMonth }).waitFor();
    await calendar.locator('.cal-n').first().tap();
    await calendar.getByRole('button', { name: 'Novo post' }).tap();
    await dialog.getByRole('textbox', { name: 'Tema', exact: true }).fill('Post de teste Vue');
    await dialog.getByRole('combobox', { name: 'Situação', exact: true }).selectOption('pronto');
    await dialog.getByRole('button', { name: 'Salvar', exact: true }).tap();
    await dialog.waitFor({ state: 'hidden' });
    await calendar.getByText('Post de teste Vue', { exact: true }).waitFor();
    await page.evaluate(() => openSettings('model'));
    const settingsSearch = page.locator('#set-nav[data-v-app]').getByRole('searchbox', { name: 'Buscar nas configurações' });
    await settingsSearch.fill('Prompt de sistema');
    await page.locator('#settings-form .set-hit').filter({ hasText: 'Prompt de sistema' }).waitFor();
    assert(await settingsSearch.evaluate((element) => element === document.activeElement));
    await settingsSearch.press('Enter');
    await page.locator('#set-model .field.flash').getByText('Prompt de sistema', { exact: true }).waitFor();
    const systemPrompt = page.locator('#set-model').getByLabel('Prompt de sistema', { exact: true });
    await systemPrompt.fill('Responda em português.');
    await systemPrompt.press('Tab');
    assert.equal(await page.evaluate(() => store.get('settings').systemPrompt), 'Responda em português.');
    await systemPrompt.fill('');
    await systemPrompt.press('Tab');
    await page.evaluate(() => showSetPage('tools'));
    const toolsSettings = page.locator('#set-tools');
    await toolsSettings.getByRole('button', { name: 'Brave Search', exact: true }).tap();
    await toolsSettings.getByLabel('Chave do Brave Search', { exact: true }).waitFor();
    await toolsSettings.getByRole('button', { name: 'SearXNG', exact: true }).tap();
    await toolsSettings.getByLabel('Chave do Brave Search', { exact: true }).waitFor({ state: 'hidden' });
    await toolsSettings.getByLabel('Endereço do SearXNG', { exact: true }).waitFor();
    await page.evaluate(() => showSetPage('memory'));
    const memorySettings = page.locator('#set-memory');
    await memorySettings.getByRole('textbox', { name: 'Adicionar', exact: true }).fill('Prefiro respostas em tópicos.');
    await memorySettings.getByRole('button', { name: 'Adicionar', exact: true }).tap();
    const memoryEntry = memorySettings.getByRole('textbox', { name: 'Editar', exact: true });
    assert.equal(await memoryEntry.inputValue(), 'Prefiro respostas em tópicos.');
    await memoryEntry.fill('Prefiro respostas curtas.');
    await memoryEntry.press('Tab');
    assert.equal(await page.evaluate(() => S.memory[0].text), 'Prefiro respostas curtas.');
    await memorySettings.getByRole('button', { name: 'Esquecer', exact: true }).tap();
    await memoryEntry.waitFor({ state: 'detached' });
    await page.evaluate(() => showSetPage('schedules'));
    const schedules = page.locator('#set-schedules');
    await schedules.getByRole('button', { name: 'Nova tarefa agendada' }).tap();
    await dialog.getByRole('textbox', { name: 'Nome', exact: true }).fill('Lembrete Vue');
    await dialog.getByRole('textbox', { name: 'O que pedir' }).fill('Prepare um resumo.');
    await dialog.getByRole('button', { name: 'Dias da semana', exact: true }).tap();
    const monday = dialog.getByRole('button', { name: 'Seg', exact: true });
    await monday.tap();
    assert.equal(await monday.getAttribute('aria-pressed'), 'false');
    await dialog.getByRole('button', { name: 'Agendar', exact: true }).tap();
    await dialog.waitFor({ state: 'hidden' });
    await schedules.getByText('Lembrete Vue', { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => S.schedules.find((task) => task.name === 'Lembrete Vue').when.days), [2, 3, 4, 5]);

    await page.evaluate(() => showSetPage('backup'));
    const backup = page.locator('#set-backup');
    const backupFolder = backup.getByLabel('Pasta', { exact: true });
    await backupFolder.fill('C:/teste/copias');
    await backupFolder.press('Tab');
    await backup.getByRole('button', { name: 'Fazer backup agora' }).waitFor();
    await backup.getByLabel('Automático', { exact: true }).selectOption('24');
    assert.equal(backend.backupSettings.folder, 'C:/teste/copias');
    await backup.locator('select:not([disabled])').waitFor();
    assert.equal(backend.backupSettings.everyHours, 24);
    await page.evaluate(() => showSetPage('cloud'));
    const cloudPanel = page.locator('#set-cloud');
    assert.equal(await cloudPanel.getByLabel('Endereço da nuvem', { exact: true }).inputValue(), 'https://nuvem.teste');
    await cloudPanel.getByLabel('E-mail da conta', { exact: true }).fill('teste@studio.test');
    await page.evaluate(() => showSetPage('sandbox'));
    const sandbox = page.locator('#set-sandbox');
    await sandbox.getByLabel('Distribuição', { exact: true }).selectOption('debian');
    await sandbox.getByText(/maior \(algumas centenas de MB\)/).waitFor();
    assert.equal(backend.sandbox.distro, 'debian');
    await page.evaluate(() => showSetPage('api'));
    const apiSettings = page.locator('#set-api');
    // raciocínio dos subagentes: escolha gravada nas configurações
    const subThink = apiSettings.getByLabel('Raciocínio dos subagentes', { exact: true });
    assert.equal(await subThink.inputValue(), 'eco');
    await subThink.selectOption('low');
    await page.waitForFunction(() => S.settings.subThink === 'low');
    await page.evaluate(() => { $('#toasts').style.visibility = 'hidden'; });
    await apiSettings.locator('[data-setting="apis-subThink"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: '/tmp/subagentes-config.png' });
    await page.evaluate(() => { $('#toasts').style.visibility = ''; });
    await subThink.selectOption('eco');
    await apiSettings.getByLabel(/^(Provedor|Outra API)$/).selectOption('custom').catch(async (cause) => {
      throw new Error(`Seletor de API indisponível: ${JSON.stringify({ text: await apiSettings.textContent(), errors })}`, { cause });
    });
    const providerName = apiSettings.getByLabel('Nome', { exact: true });
    await providerName.fill('Provedor Vue');
    await providerName.press('Tab');
    const apiAddress = apiSettings.getByLabel('Endereço', { exact: true });
    await apiAddress.fill('https://provedor.teste/v1');
    await apiAddress.press('Tab');
    const apiModel = apiSettings.getByLabel('Modelo', { exact: true });
    await apiModel.fill('modelo-vue');
    await apiModel.press('Tab');
    const apiKey = apiSettings.getByLabel('Chave', { exact: true });
    await apiKey.fill('chave-ficticia');
    await apiKey.press('Tab');
    await apiSettings.locator('button:enabled').filter({ hasText: /^Testar$/ }).waitFor();
    assert.equal(await apiKey.inputValue(), '');
    await apiSettings.getByRole('button', { name: 'Listar modelos', exact: true }).tap();
    await apiSettings.locator('datalist option[value="reserva-vue"]').waitFor({ state: 'attached' });
    assert(await apiModel.evaluate((input) => input === document.activeElement));
    await apiSettings.getByLabel('Adicionar uma API à equipe...', { exact: true }).selectOption('p1');
    await apiSettings.locator('.team-row').getByText('Provedor Vue', { exact: true }).waitFor();
    await apiSettings.getByLabel('Exploradores ao mesmo tempo nesta API', { exact: true }).fill('3');
    await apiSettings.getByLabel('Exploradores ao mesmo tempo nesta API', { exact: true }).press('Tab');
    assert.equal(await page.evaluate(() => explorerConc('p1')), 3);
    assert(await apiSettings.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await page.evaluate(() => showSetPage('auto'));
    const routing = page.locator('#set-auto');
    await routing.getByRole('radio', { name: /Cauteloso/ }).check();
    assert.equal(await page.evaluate(() => S.settings.autoLevel), 'cauteloso');
    await page.evaluate(() => recordRouteMiss('faltou', 'Ajuste de teste Vue', ['read']));
    await routing.getByText('Faltou: Ajuste de teste Vue', { exact: true }).waitFor();
    await routing.locator('.eco-fact').filter({ hasText: 'Ajuste de teste Vue' }).getByRole('button', { name: 'Apagar' }).tap();
    await routing.getByText('Faltou: Ajuste de teste Vue', { exact: true }).waitFor({ state: 'detached' });
    await page.evaluate(() => showSetPage('advanced'));
    const notices = page.locator('#set-advanced [data-setting="notices"]');
    await page.evaluate(() => toast('Aviso reativo de teste', 'err'));
    await notices.getByText('Aviso reativo de teste', { exact: true }).waitFor();
    await notices.getByRole('button', { name: 'Limpar', exact: true }).tap();
    await notices.getByText('Nenhum aviso guardado.', { exact: true }).waitFor();
    await page.evaluate(() => showSetPage('tools'));
    const imageSettings = page.locator('#set-tools').getByRole('group', { name: 'Imagens com IA', exact: true });
    await imageSettings.getByRole('button', { name: 'OpenAI e compatíveis', exact: true }).tap();
    assert.equal(await page.locator('#set-tools').getByLabel('Chave usada (API externa)', { exact: true }).inputValue(), 'p1');
    await imageSettings.getByRole('button', { name: 'Desligada', exact: true }).tap();
    await page.locator('#set-tools').getByLabel('Chave usada (API externa)', { exact: true }).waitFor({ state: 'detached' });

    await page.evaluate(() => { setView('chat'); manageTags(); });
    await dialog.getByRole('button', { name: 'Nova etiqueta', exact: true }).tap();
    await dialog.getByLabel('Nome', { exact: true }).fill('Etiqueta Vue');
    await dialog.getByRole('button', { name: 'Criar', exact: true }).tap();
    await dialog.getByText('Etiqueta Vue', { exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Fechar', exact: true }).last().tap();
    await page.evaluate(() => managePrompts());
    await dialog.getByRole('button', { name: 'Novo prompt', exact: true }).tap();
    await dialog.getByLabel('Nome', { exact: true }).fill('Prompt Vue');
    assert.equal(await dialog.getByLabel('Atalho (digite / e o atalho no começo da mensagem)', { exact: true }).inputValue(), 'prompt-vue');
    await dialog.getByLabel('Texto', { exact: true }).fill('Leia {{arquivo}} e cite {{referência=README}}.');
    await dialog.getByRole('button', { name: 'Salvar', exact: true }).tap();
    await dialog.locator('.prompt-row').filter({ hasText: 'Prompt Vue' }).getByRole('button', { name: 'Usar', exact: true }).tap();
    const promptFile = dialog.getByLabel('arquivo', { exact: true });
    await promptFile.fill('notas.md');
    await promptFile.press('Enter');
    const promptReference = dialog.getByLabel('referência', { exact: true });
    assert(await promptReference.evaluate((input) => input === document.activeElement));
    await promptReference.press('Enter');
    await dialog.waitFor({ state: 'hidden' });
    assert.match(await page.locator('#input').textContent(), /Leia notas\.md e cite README\./);
    await page.evaluate(() => { setEditorText(''); setView('mcp'); });
    await connectors.getByRole('button', { name: 'Adicionar conector', exact: true }).tap();
    await dialog.getByLabel('Nome', { exact: true }).fill('Conector Vue');
    await dialog.getByRole('button', { name: 'Remoto (URL)', exact: true }).tap();
    await dialog.getByLabel('URL', { exact: true }).fill('https://mcp.teste/');
    await dialog.getByRole('button', { name: 'Local (comando)', exact: true }).tap();
    await dialog.getByRole('button', { name: 'Remoto (URL)', exact: true }).tap();
    assert.equal(await dialog.getByLabel('URL', { exact: true }).inputValue(), 'https://mcp.teste/');
    await dialog.getByRole('button', { name: 'Adicionar e conectar', exact: true }).tap();
    const newConnector = connectors.locator('.srv-name').filter({ hasText: 'Conector Vue' });
    await newConnector.waitFor().catch(async (cause) => {
      const layout = await newConnector.evaluate((el) => ({ width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height, view: S.view }));
      throw new Error(`Nome do conector fora do layout: ${JSON.stringify(layout)}`, { cause });
    });
    assert.equal(backend.connectors.find(({ name }) => name === 'Conector Vue')?.config.url, 'https://mcp.teste/');

    await page.evaluate(() => setView('publicar'));
    const publish = page.locator('#view-publicar .page[data-v-app]');
    await publish.getByRole('combobox', { name: 'Publicar em', exact: true }).selectOption('gitlab');
    const publishPath = publish.getByRole('textbox', { name: 'Caminho da pasta', exact: true });
    await publishPath.fill('C:/projeto-teste');
    await publish.getByRole('button', { name: 'Analisar', exact: true }).tap();
    const publishButton = publish.getByRole('button', { name: 'Publicar no GitLab', exact: true });
    await publishButton.waitFor();
    await publishPath.fill('C:/outro');
    assert(await publishButton.isDisabled());
    await publishPath.fill('C:/projeto-teste');
    await publishButton.tap();
    await publish.getByRole('link', { name: 'https://gitlab.com/teste/projeto' }).waitFor();
    assert.deepEqual(backend.publication.map(({ step }) => step), ['analyze', 'prepare', 'create', 'push']);
    assert.equal(backend.publication[2].provedor, 'gitlab');
    assert.equal(backend.publication[2].privado, true);

    backend.plugins = [{ id: 'review', name: 'Revisor de exemplo', enabled: true, market: 'local', commands: ['revisar'] }];
    await page.evaluate(() => setView('addons'));
    const addons = page.locator('#view-addons .page[data-v-app]');
    await addons.getByRole('button', { name: 'Plugins do Claude Code', exact: true }).tap();
    await addons.getByText('Revisor de exemplo').waitFor();
    assert.equal(await addons.getByRole('heading', { name: 'Conectores', exact: true }).count(), 0);
    await addons.getByRole('button', { name: 'Configurar', exact: true }).tap();
    const plugin = page.locator('#plugins-page[data-v-app] .plug').filter({ hasText: 'Revisor de exemplo' });
    await plugin.getByText('Detalhes', { exact: true }).tap();
    await plugin.getByText('/revisar').waitFor();
    await page.evaluate(() => setView('tools'));
    const utilities = page.locator('#utilities-page[data-v-app]');
    await utilities.locator('#bins-grid').getByText('ripgrep', { exact: false }).first().waitFor();
    await utilities.locator('#arr-box').getByText('Organizar capturas', { exact: true }).waitFor();
    const cacheOption = utilities.getByRole('checkbox', { name: 'Guardar o cache de cada conversa' });
    const previousCache = await cacheOption.isChecked();
    await cacheOption.locator('xpath=../..').tap();
    await page.waitForFunction((previous) => S.settings.kvSave === !previous, previousCache);
    await cacheOption.locator('xpath=../..').tap();
    assert.deepEqual(errors, []);
    console.log('Artefatos, Personalidades, Habilidades, Conectores, Agenda, Configurações, Publicação, Plugins e Utilitários em Vue: ok.');

    backend.processJobs = [{ id: 'teste', conv: 'processo-teste', title: 'Tarefa de revisão', state: 'running', created: Date.now(), progress: 'Preparando' }];
    await page.evaluate(() => setView('procs'));
    const processes = page.locator('#view-procs .page[data-v-app]');
    await processes.locator('.kb-card').getByText('Tarefa de revisão', { exact: true }).waitFor();
    await processes.getByRole('button', { name: 'Lista', exact: true }).tap();
    const process = processes.locator('.proc-row').filter({ hasText: 'Tarefa de revisão' });
    await process.getByText(/Preparando/).waitFor();
    await process.evaluate((row) => { window.processRow = row; });
    backend.processJobs[0].progress = 'Conferindo dados';
    await process.getByText(/Conferindo dados/).waitFor();
    assert(await process.evaluate((row) => row === window.processRow));

    const monitoredId = await page.evaluate(() => {
      setView('chat');
      const conv = newConv();
      conv.title = 'Meta reativa de teste';
      conv.goal = observeState({ text: 'Conferir a entrega', status: 'active', round: 0 });
      navigation.query = '';
      S.tagFilter = null;
      store.set('sec:recent', true);
      renderConvList();
      S.runs.set(conv.id, new AbortController());
      return conv.id;
    });
    await page.locator('#goalbar').getByText(/Conferir a entrega/).waitFor();
    const monitored = page.locator('#conv-list .conv').filter({ hasText: 'Meta reativa de teste' });
    await monitored.locator('.conv-st.run').waitFor({ state: 'attached' });
    await monitored.evaluate((row) => { window.monitoredRow = row; });
    await page.evaluate((id) => { S.waiting.add(id); }, monitoredId);
    await monitored.locator('.conv-st.wait').waitFor({ state: 'attached' });
    assert(await monitored.evaluate((row) => row === window.monitoredRow));
    await page.evaluate((id) => {
      S.waiting.delete(id);
      S.runs.delete(id);
      cur().goal.status = 'done';
    }, monitoredId);
    await page.locator('#goalbar').waitFor({ state: 'detached' });

    await page.evaluate(() => {
      const conv = newConv();
      conv.title = 'Equipe de teste';
      conv.coord = { text: 'Revisar entregas', status: 'active', at: Date.now(),
        tasks: [{ id: 'E1', title: 'Conferir arquivo', role: 'revisar', status: 'fila' }] };
      S.coordSel = conv.id;
      setView('coord');
    });
    const coordination = page.locator('#view-coord .page[data-v-app]');
    const task = coordination.locator('.cv-card').filter({ hasText: 'Conferir arquivo' });
    await task.waitFor();
    await page.evaluate(() => { cur().coord.tasks[0].status = 'feita'; renderCoordPage(); });
    await coordination.locator('.cv-col.c-done .cv-card').getByText('Conferir arquivo', { exact: true }).waitFor();
    await page.evaluate(() => { setView('chat'); setCoordChatView(true); });
    await page.locator('#coord-view .cv-col.c-done .cv-card').getByText('Conferir arquivo', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log('Processos e Coordenação em Vue: quadro, lista, atualização de cartões e painel no chat: ok.');

    backend.serverLog = ['Servidor iniciado'];
    await page.evaluate(() => setView('server'));
    const server = page.locator('#server-page[data-v-app]');
    await server.locator('#models-list').getByText('Modelo de teste', { exact: false }).first().waitFor();
    await server.locator('#srv-log').getByText('Servidor iniciado').waitFor();
    const port = server.getByRole('textbox', { name: 'Porta', exact: true });
    await port.fill('1239');
    backend.serverLog.push('Nova linha do servidor');
    await server.locator('#srv-log').getByText(/Nova linha do servidor/).waitFor();
    assert.equal(await port.inputValue(), '1239');
    await server.getByRole('button', { name: 'Salvar', exact: true }).tap();
    await page.locator('#toasts').getByText('Configuração salva').waitFor();
    assert.equal(backend.serverConfig.Port, 1239);
    await page.evaluate(() => editModel(null, 'C:/teste/perfil-vue.gguf'));
    const context = dialog.getByRole('slider', { name: 'Contexto (tokens)', exact: true });
    await context.press('Home');
    await context.press('ArrowRight');
    assert.equal(await context.getAttribute('aria-valuetext'), '4k');
    await dialog.getByRole('button', { name: 'Texto', exact: true }).tap();
    const args = dialog.getByRole('textbox', { name: 'Argumentos do llama-server', exact: true });
    await args.fill('--gpu-layers 20 --opcao-extra "dois termos"');
    await dialog.getByRole('button', { name: 'Opções', exact: true }).tap();
    const gpu = dialog.getByRole('slider', { name: 'Camadas na GPU', exact: true });
    assert.equal(await gpu.getAttribute('aria-valuetext'), '20');
    await gpu.press('ArrowRight');
    await dialog.getByRole('button', { name: 'Texto', exact: true }).tap();
    assert.equal(await args.inputValue(), '-ngl 21 --opcao-extra "dois termos"');
    await dialog.getByRole('button', { name: 'Adicionar', exact: true }).tap();
    await dialog.waitFor({ state: 'hidden' });
    const saved = backend.savedModelProfiles.find(({ name }) => name === 'perfil-vue');
    assert.equal(saved.context, 4096);
    assert.equal(saved.extraArgs, '-ngl 21 --opcao-extra "dois termos"');
    assert.deepEqual(errors, []);
    console.log('Servidor em Vue: modelos, log incremental, rascunho e gravação do formulário: ok.');

    backend.videos = {
      node: true, skills: ['remotion'], studio: { project: 'teste', port: 3874, ready: true },
      projects: [{ id: 'teste', path: 'C:/teste/video', ready: true, renders: [] }],
      jobs: [{ id: 'render-teste', kind: 'render', project: 'teste', out: 'video.mp4', progress: 0.2 }],
    };
    backend.videoMedia = [{ file: 'public/audio.wav', kind: 'audio', size: 100, duration: 2, captions: 'public/audio.captions.json' }];
    await page.route('http://studio.test:3874/', (route) => route.fulfill({ contentType: 'text/html', body: '<p>Prévia de teste</p>' }));
    await page.evaluate(async () => { VID.data = null; setView('videos'); });
    const videos = page.locator('#vid-body[data-v-app]');
    const videoFrame = videos.locator('#vid-frame');
    await videoFrame.waitFor();
    await videoFrame.evaluate((frame) => { window.videoFrame = frame; });
    await videos.getByText('Renderizando video.mp4... 20%').waitFor();
    backend.videos.jobs[0].progress = 0.8;
    await videos.getByText('Renderizando video.mp4... 80%').waitFor();
    assert(await videoFrame.evaluate((frame) => frame === window.videoFrame));
    await videos.getByRole('button', { name: 'Novo projeto', exact: true }).tap();
    const videoName = videos.getByRole('textbox', { name: /Nome do vídeo/ });
    await videoName.fill('Rascunho de vídeo');
    await page.evaluate(() => drawVideos());
    assert.equal(await videoName.inputValue(), 'Rascunho de vídeo');
    await videoName.press('Escape');
    await videoName.waitFor({ state: 'hidden' });
    await videos.getByRole('button', { name: 'audio.wav', exact: true }).tap();
    assert((await videos.locator('.vid-stage audio').getAttribute('src')).includes('audio.wav'));
    await videos.getByRole('button', { name: 'Voltar à prévia', exact: true }).tap();
    await videoFrame.waitFor();
    await videos.getByRole('button', { name: 'Corrigir a legenda', exact: true }).tap();
    await dialog.getByRole('searchbox', { name: 'Filtrar frases...' }).fill('Segunda');
    await dialog.getByRole('textbox').fill('Trecho corrigido');
    await dialog.getByRole('button', { name: 'Salvar', exact: true }).tap();
    await dialog.waitFor({ state: 'hidden' });
    assert.deepEqual(backend.captionEdits, [{ from: 1, to: 2, text: 'Trecho corrigido' }]);
    await page.evaluate(() => { setView('chat'); editProject(null); });
    await dialog.getByLabel('Nome', { exact: true }).fill('Projeto Vue');
    await dialog.getByLabel('Pasta do projeto', { exact: true }).fill('C:/teste/projeto-vue');
    await dialog.getByRole('checkbox', { name: 'Ligar a base de conhecimento', exact: true }).check();
    await dialog.getByRole('button', { name: 'Adicionar link', exact: true }).tap();
    const source = dialog.getByRole('textbox', { name: 'Adicionar link', exact: true });
    await source.fill('https://projeto.teste/guia');
    await source.press('Enter');
    await dialog.getByText('https://projeto.teste/guia', { exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Criar projeto', exact: true }).tap();
    await dialog.waitFor({ state: 'hidden' });
    assert.deepEqual(await page.evaluate(() => S.projects.find((project) => project.name === 'Projeto Vue').kb.paths), ['https://projeto.teste/guia']);
    await page.evaluate(() => manualDialog(cur()));
    await dialog.getByRole('textbox', { name: 'Novo item', exact: true }).fill('Instrução salva pelo Vue');
    await dialog.getByRole('button', { name: 'Adicionar', exact: true }).tap();
    const instruction = dialog.getByRole('textbox', { name: /Editar item de Como rodar/ });
    assert.equal(await instruction.inputValue(), 'Instrução salva pelo Vue');
    await dialog.getByRole('button', { name: 'Fixar', exact: true }).tap();
    assert.equal(await dialog.getByRole('button', { name: 'Fixar', exact: true }).getAttribute('aria-pressed'), 'false');
    await dialog.getByRole('button', { name: 'Fechar', exact: true }).last().tap();
    await page.evaluate(() => editCard(cur(), null));
    await dialog.getByLabel('Título', { exact: true }).fill('Nota no caderno em Vue');
    await dialog.getByRole('button', { name: 'Salvar', exact: true }).tap();
    await dialog.waitFor({ state: 'hidden' });
    assert(await page.evaluate(async () => (await nbLoad(nbKey(cur()), cur())).cards.some((card) => card.title === 'Nota no caderno em Vue')));
    await page.evaluate(() => { setView('skills'); editSkill(null); });
    await dialog.getByLabel('Nome', { exact: true }).fill('habilidade-vue');
    await dialog.getByLabel('Instruções (Markdown)', { exact: true }).fill('# Procedimento\n\nConfira o resultado.');
    await dialog.getByRole('button', { name: 'Script Node', exact: true }).tap();
    await dialog.getByLabel('Nome da ferramenta', { exact: true }).fill('resumir');
    const script = dialog.getByLabel('Script', { exact: true });
    await script.fill('console.log("teste");');
    await dialog.getByRole('button', { name: 'Editar como JSON', exact: true }).tap();
    const toolJson = dialog.getByLabel('tools.json', { exact: true });
    const definition = JSON.parse(await toolJson.inputValue());
    assert.equal(definition[0].script, 'scripts/resumir.js');
    definition[0].description = 'Ferramenta revisada em JSON';
    await toolJson.fill(JSON.stringify(definition));
    await dialog.getByRole('button', { name: 'Voltar ao editor visual', exact: true }).tap();
    assert.equal(await script.inputValue(), 'console.log("teste");');
    await dialog.locator('.stools-test summary').tap();
    await dialog.getByLabel('entrada', { exact: true }).fill('amostra');
    await dialog.getByRole('button', { name: 'Salvar e testar', exact: true }).tap();
    await dialog.getByRole('status').filter({ hasText: 'Ferramenta de teste concluída.' }).waitFor();
    assert.deepEqual(backend.skillToolTest.args, { entrada: 'amostra' });
    assert.equal(backend.savedSkills.at(-1).scripts['scripts/resumir.js'], 'console.log("teste");');
    await dialog.getByRole('button', { name: 'Criar habilidade', exact: true }).tap();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(backend.savedSkills.at(-1).id, 'habilidade-vue');
    await page.setViewportSize({ width: 320, height: 740 });
    await page.evaluate(() => { setView('bots'); botEditDialog(null); });
    await dialog.getByLabel('Nome', { exact: true }).fill('Robô reativo');
    await dialog.getByLabel('Tarefa de quando acorda', { exact: true }).fill('Conferir novos documentos.');
    const watchTrigger = dialog.getByRole('button', { name: /Quando algo acontecer/ });
    await watchTrigger.tap();
    await dialog.getByRole('combobox', { name: 'Condição', exact: true }).selectOption('folder');
    const watchedFolder = dialog.getByRole('textbox', { name: /^pasta \(ex\.:/ });
    await watchedFolder.fill('C:/teste/entrada');
    await dialog.getByRole('button', { name: /Dias da semana/ }).tap();
    await dialog.getByRole('button', { name: 'Seg', exact: true }).tap();
    await watchTrigger.tap();
    assert.equal(await watchedFolder.inputValue(), 'C:/teste/entrada');
    await dialog.locator('.bot-adv summary').tap();
    await dialog.getByLabel('Palavra-chave no Telegram').fill('arquivo, #PDF');
    assert(await dialog.locator('.modal-body').evaluate((element) => element.scrollWidth <= element.clientWidth + 1));
    await dialog.getByRole('button', { name: 'Criar robô', exact: true }).tap();
    await dialog.waitFor({ state: 'hidden' });
    const robot = await page.evaluate(() => S.bots.find((entry) => entry.name === 'Robô reativo'));
    assert.deepEqual(robot.when, { kind: 'watch', checks: [{ type: 'folder', target: 'C:/teste/entrada', pattern: '' }] });
    assert(robot.groups.includes('read'));
    assert.equal(robot.tgTag, '#arquivo, #pdf');
    await page.evaluate(() => emailAccountsDialog());
    const mailAddress = dialog.getByLabel('Endereço', { exact: true });
    await mailAddress.fill('teste@gmail.com');
    await dialog.getByLabel('Senha de app', { exact: true }).fill('credencial-simulada');
    await dialog.getByRole('button', { name: 'Conectar', exact: true }).tap();
    const gmail = dialog.locator('.mail-acc').filter({ hasText: 'teste@gmail.com' });
    await gmail.waitFor();
    assert.equal(await dialog.getByLabel('Senha de app', { exact: true }).inputValue(), '');
    await gmail.getByRole('button', { name: 'Testar', exact: true }).tap();
    await gmail.getByText('ok · 4 emails, 2 não lidos', { exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Outlook / Hotmail', exact: true }).tap();
    await mailAddress.fill('teste@outlook.com');
    await dialog.getByLabel('ID do aplicativo (cliente) no Azure', { exact: true }).fill('cliente-simulado');
    await dialog.getByRole('button', { name: 'Entrar com a Microsoft', exact: true }).tap();
    await dialog.getByText('MOCK-TEST', { exact: true }).waitFor();
    await dialog.locator('.mail-acc').filter({ hasText: 'teste@outlook.com' }).waitFor();
    await dialog.getByRole('button', { name: 'Fechar', exact: true }).last().tap();
    await page.evaluate(() => telegramDialog());
    await dialog.getByLabel('Token do bot', { exact: true }).fill('token-simulado');
    await dialog.getByRole('button', { name: 'Conectar', exact: true }).tap();
    await dialog.getByRole('link', { name: 'Abrir no Telegram', exact: true }).waitFor();
    await dialog.getByText('Conectado: @robo_teste fala com Usuário de teste.', { exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Testar', exact: true }).tap();
    await dialog.getByText('Mandei uma mensagem de teste.', { exact: true }).waitFor();
    assert(backend.telegramTested);
    await dialog.getByRole('button', { name: 'Fechar', exact: true }).last().tap();
    await page.evaluate(() => { window.pickedWorkspaceEntry = pickPath({ title: 'Selecionar arquivo de teste', mode: 'file', start: 'C:\\teste' }); });
    await dialog.getByRole('button', { name: 'Abrir pasta sub', exact: true }).tap();
    const entry = dialog.getByRole('button', { name: /^exemplo\.txt/ });
    await entry.tap();
    await dialog.getByRole('button', { name: 'Selecionar', exact: true }).tap();
    assert.equal(await page.evaluate(() => window.pickedWorkspaceEntry), 'C:\\teste\\sub\\exemplo.txt');
    await dialog.waitFor({ state: 'hidden' });
    await page.evaluate(() => exportDialog());
    await dialog.getByLabel('Nome', { exact: true }).fill('Pacote de teste');
    for (const part of await dialog.locator('.share-part input[type=checkbox]').all()) {
      if (await part.isChecked()) await part.uncheck();
    }
    const exportButton = dialog.getByRole('button', { name: 'Exportar', exact: true });
    assert(await exportButton.isDisabled());
    await dialog.getByRole('checkbox', { name: /^Configurações/ }).check();
    await exportButton.tap();
    await dialog.getByText('C:/teste/exemplo.studio.json', { exact: true }).waitFor();
    assert.deepEqual(backend.exportedPackage.parts, ['settings']);
    await dialog.getByRole('button', { name: 'Fechar', exact: true }).tap();
    await page.evaluate(() => importDialog('C:/teste/exemplo.studio.json'));
    const connectorPart = dialog.getByRole('checkbox', { name: /^Conectores/ });
    const secret = dialog.getByPlaceholder('Authorization', { exact: true });
    await secret.fill('credencial-simulada');
    await connectorPart.uncheck();
    await secret.waitFor({ state: 'hidden' });
    await connectorPart.check();
    assert.equal(await secret.inputValue(), 'credencial-simulada');
    assert(await dialog.locator('.modal-body').evaluate((element) => element.scrollWidth <= element.clientWidth + 1));
    await dialog.getByRole('button', { name: 'Importar', exact: true }).tap();
    await dialog.getByText('Entrou: 1 conector(es).', { exact: true }).waitFor();
    assert.deepEqual(backend.importedPackage.secrets, { 'Conector de teste:headers:Authorization': 'credencial-simulada' });
    await dialog.getByRole('button', { name: 'Fechar', exact: true }).tap();
    await page.evaluate(() => arrPreview({ id: 'prints', name: 'Organizar capturas', src: 'C:/Capturas', dest: 'Guardadas' }));
    await dialog.getByText('foto.png', { exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Mover 1' }).tap();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(backend.folderMove.rule.id, 'prints');
    console.log('Diálogos Vue de importação, exportação e organização de pastas a 320 px: ok.');

    await page.evaluate(() => openHf());
    const hfQuery = dialog.getByRole('textbox', { name: /^Buscar modelos GGUF/ });
    await hfQuery.fill('sem resultado');
    await dialog.getByText('Nada encontrado.', { exact: true }).waitFor();
    await hfQuery.fill('modelo');
    await hfQuery.press('Enter');
    await dialog.getByRole('button', { name: 'equipe/modelo-GGUF' }).tap();
    const projector = dialog.getByRole('checkbox', { name: /^Incluir o projetor/ });
    await projector.uncheck();
    await dialog.locator('summary').tap();
    const hfToken = dialog.getByLabel(/^Token do Hugging Face/);
    await hfToken.fill('hf_teste');
    await dialog.getByRole('button', { name: 'Salvar', exact: true }).tap();
    await dialog.getByPlaceholder(/^Token salvo/).waitFor();
    assert.equal(backend.hfToken, 'hf_teste');
    assert(await dialog.locator('.modal-body').evaluate((element) => element.scrollWidth <= element.clientWidth + 1));
    await dialog.getByRole('button', { name: 'Baixar', exact: true }).tap();
    await dialog.waitFor({ state: 'hidden' });
    assert.deepEqual(backend.hfDownload, { repo: 'equipe/modelo-GGUF', name: 'Modelo de teste', parts: ['modelo.gguf'], size: 10, mmproj: '' });

    await page.evaluate(() => openBench({ id: 'local', name: 'Modelo de teste' }));
    await dialog.getByRole('button', { name: 'Começar', exact: true }).tap();
    await dialog.getByText('Medindo... 1 de 2', { exact: true }).waitFor();
    assert.equal(backend.benchProfile, 'local');
    backend.bench = {
      running: false, model: 'Modelo de teste',
      result: { ub: 512, threads: 4, pp: 10, tg: 5, beforePp: 8, beforeTg: 5, combos: [{ ub: 512, t: 4, pp: 10, tg: 5 }] },
    };
    await dialog.getByText('Gravado: ubatch 512, 4 threads', { exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Medir de novo', exact: true }).tap();
    await dialog.getByText('Medindo... 1 de 2', { exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Fechar', exact: true }).last().tap();
    await dialog.getByRole('button', { name: 'Parar', exact: true }).tap();
    await dialog.waitFor({ state: 'hidden' });
    assert(backend.benchCanceled);

    const priorLog = backend.serverLog;
    const priorConfig = backend.serverConfig;
    backend.serverLog = ['load_tensors: pesos carregando'];
    backend.serverConfig = { ...priorConfig, Model: 'modelo.gguf' };
    backend.modelLoadState = 'loading';
    await page.evaluate(async () => { await checkHealth(); showSplash(); });
    const loadingView = page.locator('#splash');
    await loadingView.getByRole('progressbar', { name: /Carregando os pesos/ }).waitFor();
    await loadingView.getByText(backend.serverLog[0], { exact: true }).waitFor();
    backend.modelLoadState = 'stopped';
    await loadingView.getByRole('status').getByText(/parou durante a carga/).waitFor();
    await loadingView.getByRole('button', { name: 'Tentar novamente' }).tap();
    await loadingView.getByRole('progressbar').waitFor();
    assert.equal(backend.modelLoadState, 'loading');
    backend.modelLoadState = 'ready';
    await loadingView.waitFor({ state: 'detached' });
    backend.serverConfig = priorConfig;
    backend.serverLog = priorLog;
    delete backend.modelLoadState;

    await page.evaluate(() => {
      S.info.native = true;
      S.update = { latest: 'teste-novo', exe: 'teste', ui: 'teste', url: 'https://github.com/', notes: '## Novidades de teste', exeUpdate: true, uiUpdate: true };
      drawUpdateBadge();
      toggleSide(true);
    });
    await page.locator('#server-status .ss-title').getByText('llama-server pronto').waitFor();
    await page.getByRole('button', { name: /Versão teste-novo disponível/ }).tap();
    await dialog.getByRole('heading', { name: 'Novidades de teste' }).waitFor();
    await dialog.getByRole('button', { name: 'Atualizar e reiniciar' }).tap();
    await dialog.getByRole('status').getByText(/^A versão nova está abrindo/).waitFor();
    assert(backend.updateRestarted);
    await dialog.getByRole('button', { name: 'Fechar', exact: true }).tap();
    console.log('Diálogos do Servidor em Vue a 320 px: catálogo, token, download, benchmark, cancelamento e reinício simulados: ok.');

    backend.pluginMarkets = [{ name: 'loja-teste', source: 'equipe/loja-teste' }];
    await page.evaluate(() => setView('plugins'));
    await page.getByRole('button', { name: 'Ver plugins', exact: true }).tap();
    const catalog = page.getByRole('dialog', { name: 'Loja loja-teste' });
    const filter = catalog.getByRole('searchbox', { name: 'Procurar plugin' });
    await filter.fill('documentos');
    await catalog.getByText('Notas de exemplo', { exact: true }).waitFor();
    assert.equal(await catalog.getByText('Formatador de exemplo', { exact: true }).count(), 0);
    await filter.fill('markdown');
    await catalog.getByRole('button', { name: 'Instalar', exact: true }).tap();
    const permissions = page.getByRole('dialog', { name: 'Ligar Formatador de exemplo?' });
    await permissions.getByText('echo exemplo', { exact: true }).waitFor();
    assert(await permissions.locator('.modal-body').evaluate((element) => element.scrollWidth <= element.clientWidth + 1));
    await page.keyboard.press('Escape');
    await permissions.waitFor({ state: 'hidden' });
    await catalog.getByRole('button', { name: 'Reinstalar', exact: true }).waitFor();
    assert.equal(await filter.inputValue(), 'markdown');
    assert.deepEqual(backend.pluginInstall, { market: 'loja-teste', name: 'Formatador de exemplo' });
    assert.equal(backend.pluginEnable, undefined);
    await catalog.getByRole('button', { name: 'Fechar', exact: true }).last().tap();
    const toggle = page.getByRole('checkbox', { name: 'Ligar ou desligar Formatador de exemplo' });
    assert.equal(await toggle.isChecked(), false);
    await toggle.locator('..').tap();
    await permissions.getByRole('button', { name: 'Ligar', exact: true }).tap();
    await permissions.waitFor({ state: 'hidden' });
    await toggle.and(page.locator(':checked')).waitFor({ state: 'attached' });
    assert.deepEqual(backend.pluginEnable, { id: 'formatter', on: true });
    console.log('Diálogos de Plugins em Vue a 320 px: filtro, instalação e confirmação de permissões simulados: ok.');

    await page.evaluate(() => {
      const originalSubmit = submit;
      submit = async (conversation, item) => {
        submit = originalSubmit;
        window.coordinationStarted = {
          modelId: conversation.modelId, goal: conversation.orch.text, check: conversation.orch.check, orch: !!item.orch, status: conversation.orch.status,
        };
      };
      setView('coord');
    });
    await coordination.getByRole('button', { name: 'Nova orquestração', exact: true }).first().tap();
    const setupCoord = page.getByRole('dialog', { name: 'Nova orquestração' });
    await setupCoord.getByLabel('Objetivo', { exact: true }).fill('Revisar o arquivo de teste');
    await setupCoord.getByLabel('Modelo do orquestrador').selectOption('local');
    await setupCoord.getByLabel('Comando de conferência').fill('cargo test');
    assert(await setupCoord.locator('.modal-body').evaluate((element) => element.scrollWidth <= element.clientWidth + 1));
    await setupCoord.getByRole('button', { name: 'Começar', exact: true }).tap();
    await setupCoord.waitFor({ state: 'hidden' });
    assert.deepEqual(await page.evaluate(() => window.coordinationStarted), {
      modelId: 'local', goal: 'Revisar o arquivo de teste', check: 'cargo test', orch: true, status: 'active',
    });
    // os diálogos da coordenação antiga seguem valendo para as conversas que já eram coordenadas
    await page.evaluate(() => { const c = cur(); c.coord = { text: 'Revisar o arquivo de teste', at: Date.now(), tasks: [], status: 'active', mail: [] }; });
    await page.evaluate(() => {
      const conversation = cur();
      const coordTask = { id: 'T1', title: 'Revisão em andamento', status: 'rodando', role: 'revisar', detail: 'Conferir as notas.' };
      const attempt = { taskId: 'T1', kind: 'Leitura em andamento', status: 'running', t0: Date.now(),
        _sub: Array.from({ length: 42 }, (_, i) => ({ status: 'done', name: 'read_file', summary: 'leitura ' + i })) };
      conversation.coord.tasks.push(coordTask);
      conversation.messages.push({ role: 'tool', name: 'coord_run', subs: [attempt] });
      window.coordTestAttempt = attempt;
      coordTaskModal(conversation, coordTask);
    });
    const taskDialog = page.getByRole('dialog', { name: 'T1 · Revisão em andamento' });
    const comment = taskDialog.getByRole('textbox', { name: 'Comentar' });
    await comment.fill('Mantenha o relatório curto.');
    const attempt = taskDialog.locator('.cv-try');
    await attempt.locator('summary').tap();
    const steps = attempt.locator('.cv-steps');
    await steps.evaluate((element) => { window.coordReadingPane = element; element.scrollTop = 85; });
    await page.evaluate(() => window.coordTestAttempt._sub.push({ status: 'done', name: 'read_file', summary: 'nova leitura' }));
    await steps.getByText('nova leitura', { exact: true }).waitFor({ state: 'attached' });
    assert.equal(await attempt.getAttribute('open'), '');
    assert(await steps.evaluate((element) => element === window.coordReadingPane && element.scrollTop === 85));
    assert.equal(await comment.inputValue(), 'Mantenha o relatório curto.');
    assert(await taskDialog.locator('.modal-body').evaluate((element) => element.scrollWidth <= element.clientWidth + 1));
    await taskDialog.getByRole('button', { name: 'Mandar', exact: true }).tap();
    assert.equal(await page.evaluate(() => cur().coord.mail.at(-1).text), 'Mantenha o relatório curto.');
    await taskDialog.getByRole('button', { name: 'Fechar', exact: true }).tap();

    backend.coordPatchReads = 0;
    await page.evaluate(() => {
      const conversation = cur();
      conversation.coord.tasks[0].pending = { patch: 'C:/teste/copia/pendente.patch', top: 'C:/teste', dir: 'C:/teste/copia', files: ['arquivo.txt'] };
      coordShowDiff(conversation);
    });
    const coordinationChanges = page.getByRole('dialog', { name: 'Mudanças esperando você' });
    await coordinationChanges.getByRole('alert').getByText('A cópia ainda não respondeu.').waitFor();
    await coordinationChanges.locator('button').getByText('Tentar novamente', { exact: true }).tap();
    await coordinationChanges.getByText(/\+linha nova <teste>/).waitFor();
    assert.deepEqual(backend.coordPatchRequest.allow, ['C:/teste/copia']);
    await coordinationChanges.getByRole('button', { name: 'Fechar', exact: true }).last().tap();
    console.log('Diálogos de Coordenação em Vue a 320 px: criação, rolagem, rascunho de recado e prévia de mudanças: ok.');

    await page.evaluate(() => {
      const original = sideAsk;
      // Uma consulta em segundo plano não pode substituir a promessa da regra.
      const suggestion = new Promise(resolve => {
        window.finishRuleSuggestion = () => resolve('Sugestão que chegou depois.');
      });
      sideAsk = (...args) => {
        if (args[3]?.maxTokens !== 80 || !args[3].signal) return original(...args);
        sideAsk = original;
        return suggestion;
      };
      ruleFrom(cur(), {}, { function: { name: 'write_file', arguments: '{"path":"nota.txt"}' } }, 'negou');
    });
    const learnedRule = page.getByRole('dialog', { name: 'Transformar em regra' });
    const ruleText = learnedRule.getByLabel('Regra', { exact: true });
    await ruleText.fill('Confirme antes de editar a nota.');
    await page.evaluate(() => window.finishRuleSuggestion());
    await ruleText.and(learnedRule.locator('[placeholder]')).waitFor({ state: 'detached', timeout: 4000 });
    assert.equal(await ruleText.getAttribute('placeholder'), null);
    assert.equal(await ruleText.inputValue(), 'Confirme antes de editar a nota.');
    await learnedRule.getByRole('button', { name: 'Salvar regra' }).tap();
    await learnedRule.waitFor({ state: 'hidden' });
    assert(await page.evaluate(() => S.settings.systemPrompt.includes('Confirme antes de editar a nota.')));

    await page.evaluate(() => {
      const original = draftSkill;
      draftSkill = (conversation, signal) => new Promise((resolve) => {
        signal.addEventListener('abort', () => {
          draftSkill = original;
          window.skillDialogAborted = true;
          resolve({ name: 'Rascunho descartado' });
        }, { once: true });
      });
      skillFromConv({ messages: [{ role: 'assistant', content: 'Resposta simulada.' }] });
    });
    const creatingSkill = page.getByRole('dialog', { name: 'Criar habilidade' });
    await creatingSkill.getByRole('status').waitFor();
    await creatingSkill.getByRole('button', { name: 'Cancelar' }).tap();
    await creatingSkill.waitFor({ state: 'hidden' });
    assert(await page.evaluate(() => window.skillDialogAborted));
    assert.equal(await dialog.count(), 0);

    await page.evaluate(() => { S.maps.clear(); showMap(cur()); });
    const folderMap = page.getByRole('dialog', { name: 'Mapa da pasta' });
    await folderMap.getByText('pasta/arquivo.txt', { exact: true }).waitFor();
    await folderMap.getByRole('button', { name: 'Ler de novo' }).tap();
    await folderMap.getByText('pasta/novo-arquivo.txt', { exact: true }).waitFor();
    await folderMap.getByRole('button', { name: 'Fechar', exact: true }).last().tap();

    await page.evaluate(() => sigDialog(cur(), { title: 'Função de teste', module: 'C:/teste/exemplo.exe', addr: '0x401100' }));
    const signatureDialog = page.getByRole('dialog', { name: 'Assinatura de "Função de teste"' });
    await signatureDialog.getByText('AA BB', { exact: true }).waitFor();
    const saveSignature = signatureDialog.getByRole('button', { name: 'Salvar assinatura' });
    assert(await saveSignature.isDisabled());
    await signatureDialog.getByLabel('Bytes').fill('64');
    await signatureDialog.getByRole('button', { name: 'Gerar', exact: true }).tap();
    await signatureDialog.getByText('AA BB CC ??', { exact: true }).waitFor();
    await signatureDialog.getByLabel('Endereço').fill('0x401120');
    assert(await saveSignature.isDisabled());
    await signatureDialog.getByRole('button', { name: 'Gerar', exact: true }).tap();
    await signatureDialog.getByText('única no binário', { exact: true }).waitFor();
    await saveSignature.tap();
    await signatureDialog.waitFor({ state: 'hidden' });
    assert.equal(backend.signatureInput.addr, '0x401120');
    await page.evaluate(() => sigManage());
    const signatureList = page.getByRole('dialog', { name: 'Assinaturas salvas' });
    await signatureList.getByText('Função de teste', { exact: true }).waitFor();
    await signatureList.getByRole('button', { name: 'Apagar', exact: true }).tap();
    await signatureList.getByText('Nenhuma assinatura salva.', { exact: true }).waitFor();
    assert.deepEqual(backend.signatures, []);
    await signatureList.getByRole('button', { name: 'Fechar', exact: true }).last().tap();
    backend.signatureBrowse = true;
    await page.evaluate(() => { void sigScan(cur()); });
    await dialog.getByRole('button', { name: /^exemplo\.exe/ }).tap();
    await dialog.getByRole('button', { name: 'Selecionar', exact: true }).tap();
    const signatureScan = page.getByRole('dialog', { name: 'Assinaturas em exemplo.exe' });
    await signatureScan.getByText('Correspondência repetida', { exact: true }).waitFor();
    assert(await signatureScan.locator('.sig-row').filter({ hasText: 'Correspondência repetida' }).getByRole('button', { name: 'Criar cartão' }).isDisabled());
    await signatureScan.getByRole('button', { name: 'Criar todos' }).tap();
    await signatureScan.waitFor({ state: 'hidden' });
    assert(await page.evaluate(() => NB.get(nbKey(cur())).cards.some((card) => card.title === 'Correspondência única')));
    backend.signatureBrowse = false;

    await page.evaluate(() => {
      const conversation = cur();
      const messages = Array.from({ length: 3 }, () => ({ role: 'assistant', via: 'Modelo das estatísticas', content: 'Resposta de exemplo.' }));
      conversation.messages.push(...messages);
      showModelStats();
      conversation.messages.splice(-messages.length);
    });
    const modelStatsModal = page.getByRole('dialog', { name: 'Desempenho dos modelos' });
    await modelStatsModal.getByRole('cell', { name: 'Modelo das estatísticas' }).waitFor();
    await modelStatsModal.getByRole('columnheader', { name: 'Tempo médio' }).waitFor();
    await modelStatsModal.getByRole('button', { name: 'Fechar', exact: true }).last().tap();

    await page.evaluate(() => { store.set('abStats', { 'Modelo do placar': { w: 3, l: 0, t: 1 } }); showAbStats(); });
    const scoreboard = page.getByRole('dialog', { name: 'Placar das comparações' });
    await scoreboard.getByRole('cell', { name: 'Modelo do placar' }).waitFor();
    const autoChoice = scoreboard.getByRole('checkbox');
    const newChoice = !(await autoChoice.isChecked());
    await autoChoice.setChecked(newChoice);
    assert.equal(await page.evaluate(() => S.settings.abAuto), newChoice);
    await scoreboard.getByRole('button', { name: 'Fechar', exact: true }).last().tap();
    await page.evaluate(() => {
      S.info.apis = [{ id: 'simulado', name: 'API simulada', ready: true }];
      const original = parTestOne;
      parTestOne = (provider) => new Promise((resolve) => {
        window.finishParallelTest = () => { parTestOne = original; resolve({ api: provider, ops: 5, calls: 3, batch: true, ms: 50 }); };
      });
      runParTest();
    });
    const parallelStats = page.getByRole('dialog', { name: 'Teste de paralelo das APIs' });
    await parallelStats.getByRole('cell', { name: 'testando...' }).waitFor();
    await page.evaluate(() => window.finishParallelTest());
    await parallelStats.getByRole('cell', { name: '5 de 5', exact: true }).waitFor();
    assert(await parallelStats.locator('.modal-body').evaluate((element) => element.scrollWidth <= element.clientWidth + 1));
    await parallelStats.getByRole('button', { name: 'Fechar', exact: true }).last().tap();
    console.log('Diálogos de análise em Vue a 320 px: regras, cancelamento de habilidade, mapa, assinaturas e os resultados progressivos das APIs: ok.');

    await page.evaluate(() => {
      window.testAttachment = { id: 'anexo-em-revisao', name: 'notas.txt', status: 'choose', options: [
        { path: 'C:/teste/primeira/notas.txt', exact: false },
        { path: 'C:/teste/segunda/notas.txt', exact: true },
      ] };
      refAction(window.testAttachment);
    });
    const attachmentResolver = page.getByRole('dialog', { name: 'notas.txt' });
    await attachmentResolver.getByRole('button', { name: /segunda\/notas\.txt/ }).tap();
    await attachmentResolver.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => window.testAttachment.path), 'C:/teste/segunda/notas.txt');

    await page.evaluate(() => prevFull(prevDoc('<h1>Prévia da página de teste</h1>', 'html'), 'Prévia isolada de teste'));
    const fullPreview = page.getByRole('dialog', { name: 'Prévia isolada de teste' });
    const previewFrame = fullPreview.locator('iframe');
    await fullPreview.frameLocator('iframe').getByRole('heading', { name: 'Prévia da página de teste' }).waitFor();
    assert.equal(await previewFrame.getAttribute('referrerpolicy'), 'no-referrer');
    assert(!(await previewFrame.getAttribute('sandbox')).includes('allow-same-origin'));
    await previewFrame.evaluate((element) => { window.fullPreviewFrame = element; });
    await fullPreview.getByRole('button', { name: 'Fechar', exact: true }).last().tap();
    await page.waitForFunction(() => !window.fullPreviewFrame.isConnected);
    await fullPreview.waitFor({ state: 'hidden' });

    await page.evaluate(async () => {
      document.documentElement.classList.add('cloud');
      try { await openArtifact('teste-vue', 1); }
      finally { document.documentElement.classList.remove('cloud'); }
    });
    const mobileArtifact = page.getByRole('dialog', { name: 'Artefato da conversa' });
    await mobileArtifact.getByText('Conteúdo da versão 1', { exact: true }).waitFor();
    await mobileArtifact.getByRole('button', { name: 'Fechar', exact: true }).tap();

    await page.evaluate(() => botTemplatesDialog());
    const botTemplateDialog = page.getByRole('dialog', { name: 'Novo robô' });
    await botTemplateDialog.getByRole('button', { name: /^Leitor de email/ }).tap();
    assert.equal(await botTemplateDialog.getByLabel('Nome', { exact: true }).inputValue(), 'Leitor de email');
    await botTemplateDialog.getByRole('button', { name: 'Cancelar', exact: true }).tap();

    await page.evaluate(() => {
      const conversation = cur();
      conversation.forkWs = { root: 'C:/teste/ramo', top: 'C:/teste', orig: 'C:/teste/original', base: 'base-anterior', kind: 'worktree' };
      forkReview(conversation);
    });
    const forkReviewModal = page.getByRole('dialog', { name: 'Mudanças do ramo' });
    await forkReviewModal.getByText('+depois', { exact: false }).waitFor();
    await forkReviewModal.getByRole('button', { name: 'Levar para a original' }).tap();
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).tap();
    assert.equal(backend.forkApplied, undefined);
    await forkReviewModal.getByRole('button', { name: 'Levar para a original' }).tap();
    await dialog.getByRole('button', { name: 'Levar', exact: true }).tap();
    await forkReviewModal.waitFor({ state: 'hidden' });
    assert.equal(backend.forkApplied.base, 'base-anterior');
    assert.equal(await page.evaluate(() => cur().forkWs.base), 'base-nova');

    await page.evaluate(() => procShellOut({ cmd: 'Comando de teste', id: 'processo-simulado' }));
    const processOutput = page.getByRole('dialog', { name: 'Comando de teste' });
    await processOutput.getByText('Primeira linha', { exact: true }).waitFor();
    backend.shellOutput = 'Saída atualizada';
    await processOutput.getByRole('button', { name: 'Atualizar' }).tap();
    await processOutput.getByText('Saída atualizada', { exact: true }).waitFor();
    await processOutput.getByRole('button', { name: 'Fechar', exact: true }).last().tap();
    console.log('Diálogos Vue a 320 px: anexos, prévia isolada, artefatos, modelo de robô, ramificação e saída de processo: ok.');

    await page.evaluate(() => {
      setView('chat');
      const conversation = newConv();
      conversation.messages.push(...Array.from({ length: 12 }, (_, i) => [
        { role: 'user', content: 'Pergunta de teste ' + i },
        { role: 'assistant', content: ('Parágrafo de teste da conversa ' + i + '. ').repeat(40) },
      ]).flat());
      renderChat();
      setEditorText('Rascunho preservado ao trocar o idioma');
      window.editorBeforeLocale = editor();
    });
    await page.waitForFunction(() => $('#messages').scrollHeight - $('#messages').clientHeight > 240);
    const transcriptBeforeLocale = await page.evaluate(async () => {
      const messages = $('#messages');
      // O evento de rolagem atualiza a âncora no próximo quadro. Não oculte a conversa antes disso.
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      followBottom = false;
      if (messages.scrollTop !== 240) {
        const scrolled = new Promise(resolve => messages.addEventListener('scroll', resolve, { once: true }));
        messages.scrollTop = 240;
        await scrolled;
      }
      return messages.scrollTop;
    });
    assert.equal(transcriptBeforeLocale, 240);
    await page.evaluate(() => openSettings('look'));
    await page.getByRole('button', { name: 'English', exact: true }).tap();
    await page.waitForFunction(() => document.documentElement.lang === 'en' && window.StudioChat && typeof S !== 'undefined');
    await page.evaluate(() => languageSave);
    assert.equal(backend.lang, 'en');
    assert.equal(await page.locator('#view-settings .settings-page > .page-head h1').textContent(), 'Settings');
    assert.equal(await page.evaluate(() => L('Mostrando {0} de {1}. Refine a busca.', 200, 225)), 'Showing 200 of 225. Refine your search.');
    assert.equal(await page.evaluate(() => L('constructor')), 'constructor');
    assert.equal(await page.evaluate(() => PAR_TOOLS[2].function.description), 'Search the web.');
    await page.evaluate(() => setView('chat'));
    await page.getByRole('textbox', { name: 'Message', exact: true }).waitFor();
    assert.equal(await page.locator('#input').innerText(), 'Rascunho preservado ao trocar o idioma');
    assert(await page.evaluate(() => window.editorBeforeLocale === editor()));
    const transcriptAfterLocale = await page.locator('#messages').evaluate(element => element.scrollTop);
    assert(Math.abs(transcriptAfterLocale - transcriptBeforeLocale) <= 2,
      'Rolagem após trocar o idioma: ' + transcriptBeforeLocale + ' → ' + transcriptAfterLocale);
    assert.deepEqual(await page.evaluate(() => {
      const message = { name: 'team_message' };
      return [coordStepCounts([message]), coordStepCounts([message, message])];
    }), ['1 step · 1 message', '2 steps · 2 messages']);
    await page.evaluate(() => botTemplatesDialog());
    const englishTemplates = page.getByRole('dialog', { name: 'New bot' });
    await englishTemplates.getByRole('group', { name: 'Filter templates' }).waitFor();
    await englishTemplates.getByRole('button', { name: 'Close', exact: true }).tap();
    await page.evaluate(() => { void pickPath({ title: 'Path picker smoke test', mode: 'file', start: 'C:\\teste' }); });
    await dialog.getByRole('button', { name: 'Open folder sub' }).waitFor();
    await dialog.getByRole('button', { name: 'Close', exact: true }).tap();
    await page.evaluate(() => openSettings('look'));
    await page.getByRole('button', { name: '简体中文', exact: true }).tap();
    await page.waitForFunction(() => document.documentElement.lang === 'zh-CN' && window.StudioChat && typeof S !== 'undefined');
    await page.evaluate(() => languageSave);
    assert.equal(backend.lang, 'zh-CN');
    assert.equal(await page.locator('#view-settings .settings-page > .page-head h1').textContent(), '设置');
    assert.equal(await page.evaluate(() => LOCALE), 'zh-CN');
    await page.evaluate(() => botTemplatesDialog());
    const chineseTemplates = page.getByRole('dialog', { name: '新建机器人' });
    await chineseTemplates.getByRole('group', { name: '筛选模板' }).waitFor();
    await chineseTemplates.getByRole('button', { name: '关闭', exact: true }).tap();
    await page.evaluate(() => openSettings('look'));
    await page.getByRole('button', { name: 'Português (Brasil)', exact: true }).tap();
    await page.waitForFunction(() => document.documentElement.lang === 'pt-BR' && window.StudioChat && typeof S !== 'undefined');
    await page.evaluate(() => languageSave);
    assert.equal(backend.lang, 'pt');
    assert.equal(await page.locator('#view-settings .settings-page > .page-head h1').textContent(), 'Configurações');
    assert.equal(await page.evaluate(() => L('Mostrando {0} de {1}. Refine a busca.', 200, 225)), 'Mostrando 200 de 225. Refine a busca.');
    assert.equal(await page.evaluate(() => coordStepCounts([{ name: 'team_message' }])), '1 passo · 1 recado');
    console.log('Idioma em telas e diálogos Vue a 320 px: português → inglês → chinês simplificado → português: ok.');
    assert.deepEqual(errors, []);
    console.log('Vídeos em Vue: prévia preservada durante render, rascunho e seleção de mídia: ok.');
  } finally { await browser.close(); }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
