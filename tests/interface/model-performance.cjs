const assert = require('node:assert/strict');

module.exports = async function testPerformance(page) {
  const data = await page.evaluate(() => {
    const now = Date.now() - 5000;
    const call = id => ({id, function:{name:'read_file', arguments:'{"paths":["a","b"]}'}});
    const result = (id, isError, content) => ({role:'tool', tool_call_id:id, isError, content});
    const first = {role:'assistant', via:'Modelo A', content:'privado', t0:now, t1:now+2000, ttft:500,
      perf:{id:'a',profile:'quality'}, usage:{total_tokens:1200}, tps:24, rating:1,
      tool_calls:['1','2','3','4'].map(call)};
    const old = now - 10 * 86400000;
    S.convs = [
      {id:'c', messages:[first, result('1',false,'ok'), result('2',true,'erro'), result('3',true,'Cancelado'),
        {role:'assistant', via:'Modelo A', content:'', t0:old, t1:old+3000, perf:{id:'b',profile:'speed'}, looped:true},
        {role:'assistant', via:'Modelo A', content:'ainda gerando', t0:now, perf:{id:'pending'}}]},
      {id:'fork',forkOf:{id:'c',at:0},messages:[{...first},
        {role:'assistant', via:'Modelo B', content:'ok', t0:now, t1:now+4000, rating:-1, tokens:20, cacheN:40, promptN:10}]},
      {id:'legacy',modelId:'Modelo errado',messages:[{role:'assistant',content:'antiga'}]},
    ];
    return modelStats();
  });
  assert.equal(data.length, 4);
  assert.equal(data[0].ops, 8);
  assert.equal(data[0].results, 2);
  assert.equal(data[0].errors, 1);
  assert.equal(data[2].tokens, 70);
  assert.equal(data[3].model, '');
  assert(!JSON.stringify(data).includes('privado'));

  await page.keyboard.press('Control+k');
  const search = page.locator('#side #search');
  await search.fill('Desempenho dos modelos');
  await page.locator('#side #command-0').getByText('Desempenho dos modelos').click({timeout:4000});
  const dialog = page.getByRole('dialog', {name:'Desempenho dos modelos'});
  await dialog.waitFor();
  const rows = dialog.locator('tbody tr');
  const count = async expected => assert.equal(await rows.count(), expected);
  await dialog.getByRole('columnheader', {name:'Tempo médio'}).waitFor({timeout:3000});
  await count(3);
  assert.match(await rows.first().innerText(), /50%/);
  assert.match(await rows.first().innerText(), /24 tok\/s/);
  await dialog.getByRole('checkbox').check();
  await count(4);
  await dialog.getByLabel('Período').selectOption('7');
  await count(2);
  await dialog.locator('select').nth(1).selectOption('Modelo A');
  await count(1);
  assert.match(await rows.first().innerText(), /Qualidade máxima/);
  await dialog.getByLabel('Período').selectOption('30');
  await count(2);
  await dialog.locator('summary').click();
  for (const width of [320,1280]) {
    await page.setViewportSize({width,height:800});
    assert(await dialog.locator('.model-performance').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  }
  await page.evaluate(() => { S.convs = []; });
  await dialog.getByRole('button',{name:'Atualizar'}).click();
  await dialog.getByText('Nenhum passo registrado neste período.').waitFor();
  console.log('Desempenho dos modelos, filtros, ramos, cobertura e ferramentas: ok.');
};
