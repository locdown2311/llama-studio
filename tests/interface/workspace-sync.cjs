const assert = require('node:assert/strict');

module.exports = async function workspaceSync(page, backend) {
  Object.assign(backend.cloud, {linked:true, enabled:true, folders:{}});
  const {id,path} = await page.evaluate(() => {
    S.info.conversationWorkspaces='C:/teste/cadernos';
    S.info.sep='/';
    const c=newConv();
    setView('settings');
    showSetPage('cloud');
    return {id:c.id,path:wsOf(c)};
  });
  const section=page.locator('[data-setting="cloud-folders"]');
  const add=section.getByRole('button',{name:'Sincronizar esta pasta'});
  await add.click({timeout:5000});
  assert.deepEqual(backend.cloud.folders,{});
  await page.getByRole('dialog').getByRole('button',{name:'Sincronizar esta pasta'}).click();
  await section.getByText(/src\/app.js/).waitFor({timeout:5000});
  assert.equal(backend.cloud.folders['conv-'+id],path);
  await section.getByRole('button',{name:'Parar sincronização'}).click();
  await add.waitFor({timeout:5000});
  assert.deepEqual(backend.cloud.folders,{});
  const paths=await page.evaluate(()=>{
    const c=cur();
    S.info.cloud=true;
    S.info.cloudFolders={['conv-'+c.id]:'/cloud/notebook','project-demo':'/cloud/project'};
    S.projects=[{id:'demo',dir:'C:/teste'}];
    return [wsOf(c),wsOf({...c,projectId:'demo'}),workspaceSyncId({...c,forkWs:{dir:'C:/fork'}})];
  });
  assert.deepEqual(paths,['/cloud/notebook','/cloud/project','']);
  console.log('Sincronização opcional, indicação de conflito e pastas por ambiente: ok.');
};
