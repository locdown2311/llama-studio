const assert = require('node:assert/strict');

module.exports = async function portable(page, backend) {
  Object.assign(backend.cloud, { linked:true, portablePrefix:'port-test-' });
  await page.evaluate(() => {
    S.bots = [{ id:'test', name:'Relatório', task:'Resumir', groups:['shell'], on:true, approve:'never', token:'private' }];
    setView('settings');
    showSetPage('portable');
  });
  const pane = page.locator('#set-portable');
  await pane.locator('select').selectOption('bots:test', {timeout:5000});
  await pane.locator('button.primary').click();
  await pane.getByText('Resumir', {exact:true}).waitFor({timeout:5000});
  assert.doesNotMatch(await pane.locator('dl').innerText(), /private|shell|never/);
  await pane.locator('button.primary').click();
  await pane.getByRole('button', { name:/Relatório/ }).click({timeout:5000});
  assert.equal(await page.evaluate(() => S.bots.length), 1);
  await pane.locator('button.primary').click();
  await page.waitForFunction(() => S.bots.length === 2, null, {timeout:5000});
  const bot = await page.evaluate(() => S.bots[1]);
  assert.notEqual(bot.id, 'test');
  assert.equal(bot.on, false);
  assert.equal(bot.approve, 'all');
  assert.deepEqual(bot.groups, []);
  assert.equal(bot.when, null);
  assert.equal(bot.token, undefined);
  const checks = await page.evaluate(async () => {
    const project = portableData('memory', {scope:'missing', text:'project only'});
    const key = 'port-test-' + 'a'.repeat(32);
    UI.srv[key] = {t:Date.now(), v:{version:1,kind:'memory',data:project}};
    const model = portableSettings();
    let blocked = 0;
    try { await model.confirm(await model.review('port-test-', {key})); } catch { blocked++; }
    try { portableData('personas', {name:'name',prompt:'token=secret'}); } catch { blocked++; }
    try { await model.review('port-other-', {key}); } catch { blocked++; }
    return {blocked, look:portableData('look', {theme:'light', approval:'never', apiKey:'no'}),
      skill:portableData('skills', {name:'Test',body:'Instruction',toolsText:'unsafe',scripts:{}})};
  });
  assert.deepEqual(checks, {blocked:3,look:{theme:'light'},skill:{name:'Test',description:'',body:'Instruction'}});
  console.log('Versões, importação explícita e isolamento de permissões e contas: ok.');
};
