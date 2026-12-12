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
    { ...data, approve: 'none' }, { ...data, groups: ['unknown'] },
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
  await preview.getByText('Salvar e simular').click();
  await page.locator('.bot-pane').waitFor();
  const menu = page.locator('.bot-overflow');
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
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

  const channel = 'https://www.youtube.com/@Semlimitesnigth';
  await page.evaluate(() => botNewDialog());
  await input.fill('Quero criar um bot que me avise de lives do canal ' + channel);
  await send.click();
  await preview.waitFor({ timeout: 4000 });
  assert((await preview.innerText()).includes(channel + '/live'));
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
  console.log('Robôs por prompt, confirmação, simulação e edição incremental: ok.');
};
