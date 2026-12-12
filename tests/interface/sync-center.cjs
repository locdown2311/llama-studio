const assert = require('node:assert/strict');
module.exports = async function syncCenter(page, backend) {
  const applied = [];
  const id='conv-abc', name='src/long/path/filename.js';
  Object.assign(backend.cloud, {linked:true,enabled:true,device:'PC',activeDevices:[{cloud:true,count:2}],
    folders:{[id]:'C:/project'},workspaceReport:{[id]:{conflicts:[name]}},
    pendingChats:1,pending:[{key:'c-aa',reason:'conflict'}]});
  const pc={text:'<b>local</b>',hash:'a'.repeat(64)}, other={text:'cloud',hash:'b'.repeat(64)};
  backend.review = q => {
    if (q.op === 'history') return {history:[['a'.repeat(40),1733904000]]};
    if (q.op === 'files') return {files:['index.html']};
    if (q.op === 'preview') return q.kind === 'chat' ? {stamp:'chat',rows:[{pc,other},{pc:null,other}]} : {stamp:'file',pc,other};
    applied.push(q);
    return {ok:true};
  };
  await page.evaluate(()=>{setView('settings');showSetPage('cloud');});
  const center=page.locator('[data-setting="sync-center"]');
  const button=(name,scope=center)=>scope.getByRole('button',{name,exact:true});
  const click=async locator=>locator.click({timeout:4500});
  // o diálogo de confirmação anterior ainda pode estar saindo (animação) quando o próximo abre: confirma no
  // último e espera ele fechar antes de seguir
  const confirm=async()=>{const dialogs=page.getByRole('dialog');await click(button('Confirmar',dialogs.last()));await page.waitForFunction(()=>!document.querySelector('[role="dialog"]'),null,{timeout:4500}).catch(()=>{});};
  await center.getByText(/Cloud · 2/).waitFor({timeout:4000});
  await click(button('Comparar').first());
  const apply=button('Aplicar escolha');
  await center.locator('pre').first().waitFor({timeout:4000});
  assert.equal(await center.locator('pre').first().textContent(),pc.text);
  assert.equal(await center.locator('pre b').count(),0);
  assert.equal(await apply.isDisabled(),true);
  const radios=center.getByRole('radio');
  assert.equal(await radios.count(),3);
  await click(radios.first());
  assert.equal(await apply.isDisabled(),true);
  await click(radios.last());
  await click(apply);
  assert.equal(applied.length,0);
  await confirm();
  await button('Histórico Git').waitFor({timeout:4500});
  assert.deepEqual(applied[0].choices,['pc','other']);
  await click(button('Comparar').last());
  await center.locator('pre').first().waitFor({timeout:4000});
  await page.setViewportSize({width:360,height:780});
  assert.ok(await center.evaluate(el=>el.scrollWidth <= el.clientWidth+1));
  await click(radios.last());
  await click(apply);
  await confirm();
  await click(button('Histórico Git'));
  await click(center.getByText('aaaaaaaa',{exact:true}));
  await click(button('index.html'));
  await click(radios.first());
  await click(button('Restaurar no PC'));
  await confirm();
  await button('Histórico Git').waitFor({timeout:4500});
  assert.equal(applied.length,3);
  assert.equal(applied[1].name,name);
  assert.equal(applied[1].side,'other');
  assert.equal(applied[2].rev,'a'.repeat(40));
  assert.equal(applied[2].stamp,'file');
  console.log('Central de sincronização, comparação, escolhas e restauração a 360px: ok.');
};
