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
  // histórico vindo do PC: no Cloud, um caminho do Windows dentro da pasta sincronizada vira a pasta daqui
  const calls=[];
  backend.toolCallReply=(request)=>{ calls.push(request); return {content:'ok'}; };
  const moved=await page.evaluate(async()=>{
    const c=cur();
    S.projects=[{id:'demo',dir:'C:\\Users\\Igor\\Meu Projeto'}];
    const p={...c,projectId:'demo'};
    const tctx={conv:p,ws:wsOf(p)};
    const a=await execTool('read_file',{path:'C:\\Users\\igor\\Meu Projeto\\src\\app.js'},{},tctx,null);
    const b=await execTool('run_command',{command:'cd "C:\\Users\\Igor\\Meu Projeto" && dir src'},{},tctx,null);
    const other=await execTool('read_file',{path:'C:\\Users\\Igor\\Meu Projeto 2\\x.txt'},{},tctx,null);
    await execTool('read_file',{path:'C:\\Users\\Igor\\Meu Projeto\\docs\\meu arquivo.md'},{},tctx,null);
    // e na volta: no PC, um caminho do Cloud vira a pasta do PC
    S.info.cloud=false; S.info.sep='\\';
    const back=await execTool('read_file',{path:'/home/studio/workspace/studio-sync/project-demo/src/app.js'},{},{conv:p,ws:wsOf(p)},null);
    return [a.content,b.content,other.content,back.content];
  });
  backend.toolCallReply=null;
  const args=calls.map((r)=>JSON.parse(r.arguments));
  assert.equal(args[0].path,'/cloud/project/src/app.js');
  assert.equal(args[1].command,'cd "/cloud/project" && dir src');
  assert.equal(args[2].path,'C:\\Users\\Igor\\Meu Projeto 2\\x.txt','fora da pasta sincronizada não muda');
  assert.equal(args[3].path,'/cloud/project/docs/meu arquivo.md');
  assert.equal(args[4].path,'C:\\Users\\Igor\\Meu Projeto\\src\\app.js');
  assert.match(moved[0],/pasta sincronizada daqui: \/cloud\/project/);
  assert.equal(moved[2],'ok');
  console.log('Caminhos do outro dispositivo trocados pela pasta sincronizada: ok.');
  console.log('Sincronização opcional, indicação de conflito e pastas por ambiente: ok.');
};
