const assert = require('node:assert/strict');

module.exports = async function resumeTest(page) {
  const original = await page.evaluate(() => {
    S.settings.memory = true;
    const c = newConv();
    c.messages.push(
      {role:'user', content:'Revise o projeto', ts:Date.now()},
      {role:'assistant', content:'', tool_calls:[{id:'write',function:{name:'edit_file',arguments:'{"path":"ui/app.js"}'}}]},
      {role:'tool', tool_call_id:'write', status:'ok', name:'edit_file', content:'feito'},
      {role:'assistant', content:'<think>oculto</think>Decisão: Usar Vue', t1:Date.now()},
      {role:'user', hidden:true, content:'Nota interna'}
    );
    c.todos = [{text:'Revisar',status:'done'},{text:'Validar',status:'pending'}];
    renderChat();
    return c.id;
  });
  const dialog = page.getByRole('dialog',{name:'Retomar conversa'});
  const open = async () => {
    await dialog.waitFor({state:'detached',timeout:2500});
    await page.evaluate(() => conversationHeaderMenu().items.find(item => item.id === 'resume').action());
    await dialog.waitFor({timeout:3000});
  };
  await open();
  const field = name => dialog.locator('#resume-' + name);
  assert.equal(await field('request').inputValue(),'Revise o projeto');
  assert.equal(await field('changes').inputValue(),'ui/app.js');
  assert.equal(await field('next').inputValue(),'Validar');
  assert.equal(await field('decisions').inputValue(),'Usar Vue');
  assert(!(await field('reply').inputValue()).includes('oculto'));
  assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await field('decisions').fill('Manter Vue 3');
  await dialog.getByText('Salvar',{exact:true}).click();
  await page.evaluate(() => { cur().messages.push({role:'assistant',content:'Decisão: usar CSS',t1:Date.now()}); });
  await open();
  assert.equal(await field('decisions').inputValue(),'Manter Vue 3');
  await dialog.getByText('A origem mudou desde a sua correção.').waitFor({timeout:2000});
  await dialog.getByText(/Ver origem/).first().click();
  await dialog.waitFor({state:'hidden'});
  await page.evaluate(() => setEditorText('Meu rascunho'));
  await open();
  const count = await page.evaluate(() => cur().messages.length);
  await dialog.getByText('Adicionar ao rascunho').click();
  assert.match(await page.locator('#input').innerText(),/^Meu rascunho[\s\S]*Manter Vue 3/);
  assert.equal(await page.evaluate(() => cur().messages.length),count);
  await page.evaluate(() => { cur().projectId = 'outro'; });
  await open();
  assert(!(await field('decisions').inputValue()).includes('Manter Vue 3'));
  await dialog.getByRole('button',{name:'Fechar',exact:true}).last().click();
  await page.evaluate(() => { cur().projectId = null; forkConv(cur(),0); });
  assert(await page.evaluate(() => !cur().resume && !cur().todos?.length));
  await page.evaluate(id => selectConv(id),original);
  await open();
  await dialog.getByText('Descartar correções').click();
  assert(await page.evaluate(() => !cur().resume));
  await open();
  await page.evaluate(() => { S.settings.memory = false; });
  await dialog.getByText('Adicionar ao rascunho').click();
  await dialog.getByRole('alert').waitFor({timeout:2000});
  assert(await page.evaluate(() => !conversationHeaderMenu().items.some(item => item.id === 'resume')));
  console.log('Retomada local, origem, correções, rascunho, projetos, ramos e memória desativada: ok.');
};
