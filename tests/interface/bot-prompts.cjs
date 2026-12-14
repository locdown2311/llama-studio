const assert = require('node:assert/strict');

module.exports = async function botPrompts(page) {
  await page.evaluate(() => {
    setView('bots');
    window.plans = [];
    sideAsk = async (_, system, user, options) => {
      window.progress = options.onProgress;
      window.request = JSON.parse(user);
      if (!plans.length) return new Promise(resolve => options.signal.addEventListener('abort', () => resolve({ text: '{}' })));
      return { text: JSON.stringify(plans.shift()) };
    };
    botRunNow = async (bot, text, options) => { window.simulated = options.dry; };
  });
  const panel = page.locator('.bot-designer');
  const input = panel.locator('textarea');
  const send = panel.locator('[type=submit]');
  const accept = panel.getByRole('checkbox');
  const preview = panel.locator('.robot-preview');
  const plan = { name: 'Radar', role: 'Pesquisar notícias', task: 'Resuma IA', groups: ['web'] };
  await panel.getByText('Notícias de IA', { exact: true }).click();
  assert.match(await input.inputValue(), /8h/);
  await send.click();
  const log = panel.getByRole('log');
  await log.getByRole('progressbar', { name: 'Aguardando o modelo…' }).waitFor();
  assert.match(await log.innerText(), /notícias/);
  await page.evaluate(() => progress('receiving', 87));
  await log.getByText(/87 caracteres recebidos/).waitFor();
  await log.getByText(/1 s · 87/).waitFor();
  await panel.getByText('Parar', { exact: true }).click();
  assert.match(await input.inputValue(), /8h/);
  await log.getByText('Geração interrompida. Seu texto foi mantido.').waitFor();
  assert.equal(await log.getByRole('progressbar').count(), 0);
  await page.evaluate(data => plans.push(
    { ...data, approve: 'none' }, { ...data, groups: ['unknown'] }, { ...data, groups: ['unknown'] },
    { ...data, when: { kind: 'daily', time: '33:00' } },
    { ...data, when: { kind: 'daily', time: '08:00' } }
  ), plan);
  for (let i = 0; i < 2; i++) {
    await send.click();
    await panel.getByRole('alert').nth(i).waitFor();
    assert.equal(await preview.count(), 0);
  }
  await send.click();
  await panel.getByText('Qual horário devo usar?').waitFor();
  await input.fill('08:00');
  await send.click();
  await preview.waitFor();
  assert.match(await log.innerText(), /Qual horário devo usar.*08:00.*Prévia pronta/s);
  assert.match(await page.evaluate(() => request.request), /notícias.*8h|8h.*notícias/);
  assert.equal(await preview.locator('.primary').isDisabled(), true);
  assert.deepEqual(await page.evaluate(() => [S.bots.length, S.schedules.filter(s => s.botId).length]), [0, 0]);
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    assert(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth));
  }
  await accept.check();
  await preview.getByRole('button', { name: 'Salvar e simular', exact: true }).click();
  await page.locator('.bot-pane').waitFor();
  const menu = page.locator('.bot-overflow');
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const offset = await page.locator('.bot-composer .bot-ask button[type=submit]').evaluate(button => {
      const outer = button.getBoundingClientRect();
      const icon = button.querySelector('svg').getBoundingClientRect();
      return Math.max(Math.abs(icon.x + icon.width / 2 - outer.x - outer.width / 2),
        Math.abs(icon.y + icon.height / 2 - outer.y - outer.height / 2));
    });
    assert(offset <= 1, 'Seta de envio em ' + width + ' px deslocada ' + offset + ' px');
    await menu.locator('summary').click();
    await menu.locator('button').first().waitFor();
    const box = await menu.locator('div').boundingBox();
    assert(box.x >= 0 && box.x + box.width <= width, 'Menu do robô em ' + width);
    await page.keyboard.press('Escape');
    assert(await menu.evaluate(el => !el.open && el.querySelector('summary') === document.activeElement));
  }
  assert.deepEqual(await page.evaluate(() => [simulated, S.bots[0].approve, S.schedules.find(s => s.botId).when.time]), [true, 'sensitive', '08:00']);
  await page.evaluate(() => {
    S.bots[0].perDay = 9;
    S.bots[0].imageAi = { secret: 'never-send' };
    plans.push({ when: { kind: 'weekly', time: '09:00', days: [1] } });
  });
  await page.getByText('Ajustar por texto', { exact: true }).click();
  await input.fill('Só segunda às 9h');
  await send.click();
  await preview.locator('del').waitFor();
  assert(!JSON.stringify(await page.evaluate(() => request)).includes('never-send'));
  await accept.check();
  await preview.locator('.primary').click();
  await page.locator('.bot-pane').waitFor();
  assert.deepEqual(await page.evaluate(() => [S.bots.length, S.bots[0].perDay, S.bots[0].revisions.at(-1).fields,
    S.schedules.filter(s => s.botId).map(s => s.when.time)]), [1, 9, ['when'], ['09:00']]);
  await page.getByText('Novo robô', { exact: true }).click();
  await page.evaluate(data => plans.push({ ...data, when: { kind: 'manual' } }), plan);
  await input.fill('Pesquise notícias quando eu pedir');
  await send.click();
  await preview.waitFor();
  await panel.getByText('Editor manual', { exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input').first().waitFor();
  assert(await dialog.locator('input').evaluateAll(inputs => inputs.some(el => el.value === 'Radar')));
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await panel.getByText('Cancelar', { exact: true }).click();
  assert.equal(await page.evaluate(() => S.bots.length), 1);

  const channelUrl = 'https://www.youtube.com/@Bijanbowen';
  await page.evaluate(() => botNewDialog());
  await input.fill('Um bot para avisar quando o canal https://youtu.be/Vxc5N9nhoVI postar video');
  await send.click();
  await panel.getByText(/Envie o link do canal/).waitFor({ timeout: 10000 });
  await input.fill(channelUrl);
  await send.click();
  await panel.getByRole('button', { name: '08:00', exact: true }).click({ timeout: 10000 });
  await preview.waitFor({ timeout: 10000 });
  assert((await preview.innerText()).includes(channelUrl + '/videos'));
  assert.match(await preview.innerText(), /08:00/);
  assert.doesNotMatch(await preview.innerText(), /youtu\.be|\/live/);
  assert.equal(await accept.isChecked(), false);
  await panel.getByText('Cancelar', { exact: true }).click();

  // A resposta que precedeu uma geração inválida continua no próximo pedido.
  await page.evaluate(() => {
    botNewDialog();
    plans.push({ question: 'Qual projeto?' }, null, null, { question: 'Qual horário devo usar?' });
  });
  await input.fill('Quero um resumo do projeto');
  await send.click();
  await log.getByText('Qual projeto?').waitFor({ timeout: 10000 });
  await input.fill('Projeto Aurora');
  await send.click();
  await log.getByRole('alert').waitFor({ timeout: 10000 });
  await input.fill('08:00');
  await send.click();
  await log.getByText('Qual horário devo usar?').waitFor({ timeout: 10000 });
  assert.equal(await page.evaluate(() => request.request), 'Quero um resumo do projeto\nProjeto Aurora\n08:00');
  await panel.getByText('Cancelar', { exact: true }).click();

  const channel = 'https://www.youtube.com/@Semlimitesnigth';
  await page.evaluate(() => botNewDialog());
  await input.fill('Quero criar um bot que me avise de lives do canal ' + channel);
  await send.click();
  await preview.waitFor({ timeout: 4000 });
  assert((await preview.innerText()).includes(channel + '/live'));
  await preview.getByText('5 min', { exact: true }).click();
  await preview.getByText('A cada 5 min', { exact: true }).waitFor({ timeout: 10000 });
  assert.match(await preview.innerText(), /288/);
  await page.evaluate(() => {
    window.beforeProbe = api;
    botToolsCache = { web: [{}], browser: [{}] };
    api = async (path, body) => path === '/api/schedules/probe' ? { status: body.mode === 'live' ? 'offline' : 'ok' } : beforeProbe(path, body);
  });
  await preview.getByText('Testar acesso à página').click();
  await preview.getByText(/Nenhuma live identificada/).waitFor({ timeout: 10000 });
  await panel.getByText('Cancelar', { exact: true }).click();
  await page.evaluate(() => botNewDialog());
  await input.fill('Me avise quando a página mudar https://example.org/news a cada 15 minutos');
  await send.click();
  await preview.getByText('A cada 15 min').waitFor({ timeout: 10000 });
  await preview.getByText('Testar acesso à página').click();
  await preview.getByText(/Página lida/).waitFor({ timeout: 10000 });
  const filter = preview.getByRole('checkbox', { name: /Consultar o modelo/ });
  await filter.uncheck();
  assert.equal(await preview.getByText('Verificação leve').count(), 0);
  await filter.check();
  assert.equal(await preview.getByText('Verificação leve').count(), 1);
  await page.setViewportSize({ width: 320, height: 760 });
  assert(await preview.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await page.evaluate(() => { api = beforeProbe; });
  assert(await preview.locator('.primary').isDisabled());
  assert.equal(await page.evaluate(() => S.bots.length), 1);
  await panel.getByText('Cancelar', { exact: true }).click();
  await page.evaluate(async ({ channel, plan }) => {
    const prompt = 'me avise de lives do canal ' + channel;
    if (!youtubeLiveDraft('Notify me when this channel goes live ' + channel + '.')) throw Error('Live alert');
    const draft = youtubeLiveDraft(prompt + ', use o navegador talvez');
    if (!draft?.onlyNews || draft.when.every !== 1 || draft.groups.join() !== 'browser') throw Error('Alerta de live');
    for (const other of [prompt + ' a cada 4 horas', prompt + ' por email', prompt.replace('youtube.com', 'youtube.com.example')]) {
      if (youtubeLiveDraft(other)) throw Error(other);
    }
    const designer = botDesigner(null);
    const signal = new AbortController().signal;
    plans.push({ ...plan, groups: ['web_fetch','web_search'], schedule: { kind:'interval', unit:'minutes', every:'10' } });
    const normalized = await designer.plan('A cada 10 minutos, pesquisar notícias', null, signal);
    if (normalized.when.every !== 10 || normalized.groups.join() !== 'web') throw Error('Normalização');
    plans.push({ ...plan, groups: ['foo'] }, { ...plan, groups: ['read'] });
    const repaired = await designer.plan('Ler documentos', null, signal);
    if (repaired.groups.join() !== 'read') throw Error('Correção');
    const wrapped = parseBotProposal('Segue a proposta: {"instructions":"Revisar as notas","tools":["read_file"]}\nPronto.');
    plans.push(wrapped);
    const notes = await designer.plan('Revisar as notas', null, signal);
    if (notes.role !== 'Revisar as notas' || notes.name !== notes.role || notes.groups.join() !== 'read' || notes.when) throw Error('Metadados da proposta');
    const savedApi = api;
    try {
      api = async path => { if (path !== '/api/telegram') throw Error(path); return { paired: true }; };
      const edited = await designer.plan('Agora verifique a cada 10 minutos e me avise pelo Telegram.', draft, signal);
      if (!edited.telegram || edited.when.kind !== 'minutes' || edited.when.every !== 10 || !edited.probe) throw Error('Telegram');
    } finally { api = savedApi; }
    const original = sideAsk;
    let attempts = 0;
    try {
      sideAsk = async () => ({ text: ++attempts === 1 ? '{' : JSON.stringify(plan) });
      const retry = await botDesigner(null).plan('Pesquisar notícias', null, new AbortController().signal);
      if (attempts !== 2 || retry.name !== plan.name) throw Error('Recuperação do JSON');
    } finally { sideAsk = original; }
  }, { channel, plan });

  const triggers = await page.evaluate(async data => {
    S.emailAccounts = [{ id: 'test' }];
    const results = [];
    for (const when of [{ kind: 'manual' }, { kind: 'hours', every: 3 }, { kind: 'boot', bootDaily: true },
      { kind: 'email', filter: 'news' }, { kind: 'taskdone' }, { kind: 'watch', type: 'folder', target: 'C:/Inbox' }]) {
      plans.push({ ...data, groups: [], when });
      const draft = await botDesigner(null).plan('C:/Inbox', null, new AbortController().signal);
      results.push([draft.when?.kind || 'manual', draft.groups]);
    }
    return results;
  }, plan);
  assert.deepEqual(triggers, [['manual', []], ['hours', []], ['boot', []], ['email', ['email']], ['taskdone', []], ['watch', ['read']]]);
  await page.evaluate(async () => {
    const prior = api;
    try {
      api = async (path, body) => path === '/api/schedules/state'
        ? { ['bot-' + S.bots[0].id]: { checks: 42, checked: Date.now(), next: Date.now() + 300000, failures: 2, lastError: 'HTTP 503' } }
        : prior(path, body);
      await updateBotChecks();
    } finally { api = prior; }
  });
  await page.locator('.bot-pane').getByText('HTTP 503', { exact: true }).waitFor({ timeout: 10000 });
  assert.match(await page.locator('.bot-pane').innerText(), /42 verificações/);
  await page.evaluate(() => {
    const bot = S.bots[0];
    const today = new Date();
    const start = +new Date(today.getFullYear(), today.getMonth(), today.getDate());
    S.schedules = [
      { id:'interval', botId:bot.id, on:true, name:'Plantão', when:{kind:'minutes', every:5, from:start} },
      { id:'event', botId:bot.id, on:true, name:'Chegada', when:{kind:'boot'} },
      { id:'off', botId:bot.id, on:false, name:'Suspenso', when:{kind:'hours',every:2} },
      { id:'one', on:true, name:'Avulsa', when:{kind:'once',at:start+3600000} },
    ];
    botConv(bot).botLog = [{at:Date.now()-60000,ok:false,via:'auto',ms:5000},{at:Date.now(),ok:true,via:'manual',ms:6500}];
    NB.set(CAL_KEY,{next:3,cards:[{id:2,title:'Post preservado',date:isoDay(today),status:'pronto'}]});
  });
  const tabs = page.locator('.robot-tabs');
  await tabs.getByText('Agenda').click();
  const agenda = page.locator('#calendar-page');
  await agenda.getByText('Dia', {exact:true}).click();
  for (const title of ['Post preservado','Plantão','Chegada','Suspenso','Avulsa']) {
    assert.equal(await agenda.getByText(title, {exact:true}).count(), 1, title);
  }
  await agenda.getByText('Post preservado').click();
  const theme = page.getByRole('dialog').getByRole('textbox', { name: 'Tema', exact: true });
  await theme.fill('Post atualizado');
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar', exact: true }).click();
  await agenda.getByText('Post atualizado').waitFor({ timeout: 10000 });
  assert.equal(await page.evaluate(() => NB.get(CAL_KEY).cards.length), 1);
  await agenda.getByText('Semana', {exact:true}).click();
  assert.equal(await agenda.getByText('Avulsa', {exact:true}).count(), 1);
  await agenda.getByText('Mês', {exact:true}).click();
  assert(await agenda.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await tabs.getByText('Histórico').click();
  const rows = page.locator('.bot-logbook .bot-agenda-row');
  assert.equal(await rows.count(), 2);
  assert.match(await rows.first().innerText(), /deu certo/);
  await page.locator('.bot-logbook input').check();
  assert.equal(await rows.count(), 1);
  await rows.first().click();
  await page.locator('.bot-pane').waitFor();
  await page.evaluate(() => {
    const b = S.bots[0], c = botConv(b), now = Date.now();
    c.botSeen = now - 5000;
    c.botAsks = [{id:'pergunta',q:'Salvar preferência?',ts:now,state:'open'}];
    c.messages.push(
      {role:'assistant',t1:now-4000,content:'Passo interno',tool_calls:[{id:'check',function:{name:'read_file',arguments:'{}'}}]},
      {role:'tool',tool_call_id:'check',status:'approval',content:''},
      {role:'assistant',notified:true,t1:now-3000,content:'Relatório disponível'},
      {role:'assistant',notified:true,inboxSkip:true,t1:now-2000,content:'Resultado de teste oculto'},
      {role:'error',notified:true,inboxAt:now-1000,content:'Falha ao consultar agenda'});
    S.approvals.set('check', () => {});
    renderBotsPage();
  });
  await tabs.getByText('Caixa de entrada').click();
  const inbox = page.locator('.bot-inbox');
  const inboxFilter = inbox.locator('select');
  await inboxFilter.selectOption('pending');
  assert.equal(await inbox.locator('article').count(), 2);
  await page.evaluate(() => { S.approvals.delete('check'); });
  await inbox.getByText(/read_file/).waitFor({state:'detached', timeout:6500});
  await inbox.getByRole('button',{name:'Não', exact:true}).click();
  assert.equal(await page.evaluate(() => botConv(S.bots[0]).botAsks[0].state), 'no');
  await inboxFilter.selectOption('unread');
  assert.equal(await inbox.locator('article').count(), 2);
  assert(await inbox.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await inbox.locator('article').filter({hasText:'Relatório disponível'}).getByText('Marcar como lida').click();
  assert.equal(await page.evaluate(() => botUnread(S.bots[0])), 1);
  await inbox.locator('input').fill('Falha');
  await inbox.getByText('Marcar resultados filtrados como lidos').click();
  assert.equal(await page.evaluate(() => botUnread(S.bots[0])), 0);
  await inboxFilter.selectOption('errors');
  await inbox.getByText('Abrir a conversa').click();
  assert(await page.evaluate(() => S.view === 'chat' && cur().id === S.bots[0].convId));
  console.log('Robôs por prompt, confirmação, simulação e edição incremental: ok.');
};
