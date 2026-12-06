const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { join, resolve } = require('node:path');
const { chromium } = require('playwright-core');

const ui = resolve(__dirname, '..', '..', 'ui');
const contentTypes = { html: 'text/html', css: 'text/css', js: 'application/javascript' };

function testBackend() {
  const model = { id: 'local', model: 'C:/teste/modelo.gguf', name: 'Modelo de teste', context: 32768 };
  const engine = { id: 'cpu-teste', path: 'C:/teste/llama-server.exe' };
  const engineJob = { id: 'motor', variant: 'cpu', tag: 'teste', status: 'done' };
  const modelJob = { id: 'modelo', status: 'done', profile: model.id };
  let installed = false, engineActive = false, downloaded = false, ready = false;
  return {
    requests: 0,
    response(path, query) {
      switch (path) {
        case '/api/state': return { workspace: 'C:/teste', conversationWorkspaces: 'C:/teste/cadernos', version: 'teste', lang: 'pt', apis: [] };
        case '/api/llama': return { state: ready ? 'ready' : 'stopped', config: {} };
        case '/api/engines': return { suggest: 'cpu', currentExists: engineActive, installed: installed ? [engine] : [], jobs: installed ? [engineJob] : [], available: query.has('check') ? [{ id: 'cpu' }] : [] };
        case '/api/engines/install': installed = true; return [engineJob];
        case '/api/engines/use': engineActive = true; return {};
        case '/api/hf/files': return { files: [{ quant: 'Q4_K_M', name: 'Modelo de teste', parts: ['modelo.gguf'], size: 10 }] };
        case '/api/hf/download': downloaded = true; return modelJob;
        case '/api/hf/downloads': return { jobs: downloaded ? [modelJob] : [] };
        case '/api/models': return { models: downloaded ? [model] : [], active: ready ? model.id : '' };
        case '/api/models/activate': ready = true; return { state: 'ready', config: {} };
        case '/api/skills': return { skills: [] };
        case '/api/mcp': return { servers: [] };
        case '/api/context': return { text: '' };
        case '/api/tools': return { tools: [], meta: {}, catalog: '' };
        case '/api/backup': return { settings: { folder: '', everyHours: 0, keep: 10 }, detected: [], backups: [] };
        case '/api/videos': return { projects: [], jobs: [], skills: true };
        case '/api/limit-status': return { limited: true, max: 40, used: 12 };
        case '/api/ws/list': return { items: [] };
        case '/api/checkpoints': return { teste: { path: 'C:/teste/relatorio.md', at: 1, existed: true } };
        case '/api/checkpoints/diff': return { before: { text: 'Antes' }, after: { text: 'Depois' } };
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
    page.on('pageerror', (error) => errors.push(error.stack || error.message));
    await page.route('http://studio.test/**', async (route) => {
      const { pathname, searchParams } = new URL(route.request().url());
      if (pathname === '/v1/chat/completions' || pathname === '/remote/v1/chat/completions') {
        backend.requests++;
        const chunk = { choices: [{ delta: { content: 'Resposta de teste.' }, finish_reason: 'stop' }] };
        return route.fulfill({ contentType: 'text/event-stream', body: `data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n` });
      }
      if (pathname === '/props') return route.fulfill({ json: { model_alias: 'Modelo de teste', n_ctx: 32768 } });
      if (pathname.startsWith('/api/')) {
        const response = backend.response(pathname, searchParams);
        if (/\/(llama|engines|models|hf)/.test(pathname)) setupTrace.push([pathname, response]);
        return route.fulfill({ json: response });
      }
      const file = pathname === '/' ? 'index.html' : pathname.slice(1);
      const type = contentTypes[file.split('.').at(-1)];
      if (!type) return route.fulfill({ status: 404 });
      return route.fulfill({ contentType: type, body: await readFile(join(ui, file)) });
    });

    await page.goto('http://studio.test/');
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Fechar', exact: true }).focus();
    await page.keyboard.press('Shift+Tab');
    assert(await page.evaluate(() => !!document.activeElement.closest('[role=dialog]')));
    await dialog.getByRole('button', { name: 'Configurar depois' }).tap();
    await dialog.waitFor({ state: 'hidden' });

    const editor = page.getByRole('textbox', { name: 'Mensagem' });
    await editor.fill('Olá, teste de primeiro envio');
    await page.locator('#send').tap();
    assert.equal(await editor.innerText(), 'Olá, teste de primeiro envio');
    assert.equal(backend.requests, 0);
    await page.getByRole('button', { name: 'Configurar modelo' }).tap();
    await dialog.getByRole('button', { name: 'Preparar o chat' }).tap();
    await dialog.getByText('Modelo pronto para conversar.').waitFor().catch(async (error) => {
      const details = await page.evaluate(() => ({ status: setupStatus, error: setupError, health: S.health.status, model: S.model }));
      throw new Error(`Configuração inicial falhou: ${JSON.stringify({ ...details, trace: setupTrace.slice(-20), errors })}`, { cause: error });
    });
    await dialog.getByRole('button', { name: 'Abrir chat' }).tap();
    await page.locator('#send').tap();
    await page.locator('#messages').getByText('Resposta de teste.', { exact: true }).waitFor().catch(async (error) => {
      throw new Error(`Resposta não apareceu: ${JSON.stringify({ chat: await page.locator('#messages').innerText(), requests: backend.requests, errors })}`, { cause: error });
    });
    await page.waitForFunction(() => !running(cur()));
    await page.locator('.msg-user summary[aria-label="Ações da mensagem"]').tap();
    await page.locator('.msg-user').getByRole('button', { name: 'Editar', exact: true }).tap();
    assert.equal(await editor.innerText(), 'Olá, teste de primeiro envio');
    console.log('Primeiro envio, configuração recomendada e edição móvel: ok.');

    await page.locator('#side-btn').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => !!document.activeElement.closest('#side')), false);
    await page.locator('#side-btn').tap();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'side-collapse');
    await page.keyboard.press('Shift+Tab');
    assert(await page.evaluate(() => !!document.activeElement.closest('#side')));
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'side-btn');

    await page.evaluate(() => {
      setEditorText('umaPalavraMuitoLonga'.repeat(12));
      S.info.apis = [{ id: 'teste', name: 'API de teste', ready: true, context: 32768 }];
      S.models.models = [{ id: 'remoto', model: 'remote:teste', name: 'Modelo de teste com nome bem comprido' }];
      cur().modelId = 'remoto';
      renderComposer();
    });
    await page.locator('#nim-meter').waitFor();
    for (const width of [320, 390, 720, 1366]) {
      await page.setViewportSize({ width, height: 740 });
      await page.evaluate(() => { closeDrawers(); store.set('wsHidden', true); applyLayout(); });
      await page.locator('#toggle-ws').tap();
      const result = await page.evaluate(() => {
        const hit = (selector) => {
          const e = $(selector), r = e.getBoundingClientRect();
          return r.width > 0 && r.right <= innerWidth && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
        };
        return { send: hit('#send'), requests: hit('#nim-meter'), context: hit('#ctx-meter'), editor: $('#input').scrollWidth <= $('#input').clientWidth };
      });
      assert(Object.values(result).every(Boolean), `${width}px: ${JSON.stringify(result)}`);
      const showLabels = await page.locator('#chat').evaluate((el) => el.clientWidth > 640);
      for (const meter of ['#nim-meter', '#ctx-meter']) {
        assert.equal(await page.locator(`${meter} .meter-label`).isVisible(), showLabels);
      }
    }
    await page.setViewportSize({ width: 390, height: 740 });
    await page.evaluate(() => closeDrawers());
    await page.locator('#nim-meter').tap();
    await page.locator('#pop-limits.open').waitFor();
    await page.locator('#nim-meter').tap();
    await page.locator('#ctx-meter').tap();
    await page.locator('#pop-ctx.open').waitFor();
    console.log('Enviar, Pedidos, Contexto e texto longo de 320 a 1366 px: ok.');

    await page.setViewportSize({ width: 320, height: 740 });
    for (const [view, selector] of [['bots', '.bot-tpls'], ['videos', '.vid-new'], ['settings', '.set-nav-select']]) {
      await page.evaluate((v) => setView(v), view);
      const box = await page.locator(selector).boundingBox();
      assert(box && box.x >= 0 && box.x + box.width <= 321, `${view}: ${JSON.stringify(box)}`);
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
    await dialog.locator('.chg-file summary').filter({ hasText: 'relatorio.md' }).tap();
    await dialog.getByText('Depois', { exact: true }).waitFor();
    await dialog.locator('.chat-history-turn').filter({ hasText: 'Pergunta 2 do histórico' }).tap();
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => Math.abs(historyOffset($('#messages > [data-start="2"]'), $('#messages'))) < 50);
    assert.deepEqual(errors, []);
    console.log('Histórico animado por mouse e teclado, mensagens antigas e alterações no celular: ok.');
  } finally { await browser.close(); }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
