const assert = require('node:assert/strict');

module.exports = async function review(page, backend) {
  await page.evaluate(() => {
    const c = newConv();
    c.messages.push({ role:'user', content:'Atualize o relatório' },
      {role:'assistant',content:'',tool_calls:[{id:'edit',type:'function',function:{name:'edit_file',arguments:'{"path":"relatorio.md"}'}}]},
      {role:'tool', name:'edit_file',tool_call_id:'edit',status:'ok',content:'Editado',cps:['teste']});
    renderChat();
    openChatHistory();
  });
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Etapas e alterações',{exact:true}).tap({timeout:4000});
  const row = dialog.locator('.chg-file').filter({hasText:'relatorio.md'});
  await row.locator('summary').tap({timeout:4000});
  const button = name => row.getByRole('button',{name,exact:true});
  await button('Aceitar alteração').tap({timeout:4000});
  await button('Reabrir revisão').waitFor({timeout:4000});
  assert.equal(await button('Desfazer').count(),0);
  await dialog.getByText('1 de 2 revisados').waitFor({timeout:4000});
  const pending = dialog.getByLabel('Só pendentes');
  await pending.check();
  assert.equal(await row.count(),0);
  await pending.uncheck();
  await dialog.locator('.review-tools').getByText('Atualizar').tap();
  await button('Reabrir revisão').tap();
  await button('Aceitar alteração').tap();
  await button('Reabrir revisão').waitFor();
  backend.externalEdit = true;
  await dialog.locator('.review-tools').getByText('Atualizar').tap();
  await row.getByText(/Arquivo alterado fora/).waitFor({timeout:4000});
  assert.equal(await button('Desfazer').count(),0);
  assert.equal(await button('Reabrir revisão').count(),0);
  assert.equal(await page.evaluate(() => cur().reviewedChanges.length),0);
  assert(await row.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  console.log('Revisão por arquivo, filtro, reabertura e edição externa: ok.');
};
