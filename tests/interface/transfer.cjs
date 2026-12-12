const assert = require('node:assert/strict');

module.exports = async function transferTest(page) {
  const result = await page.evaluate(async () => {
    const c = newConv();
    S.info.cloud = false;
    S.models.models = [{id:'test', name:'Test',model:'local'}];
    S.models.active = c.modelId = 'test';
    S.health.status = 'ok';
    c.messages.push({role:'user',content:'Prepare a report'},
      {role:'assistant',tool_calls:[{id:'call',function:{name:'read_file',arguments:'{}'}}]});
    c.todos = [{text:'Read', status:'done'}, {text:'Summarize',status:'pending'}];
    c.stepBudget = {limit:7,used:2};
    const events = [], errors = [];
    let missing = false, stale = false;
    const original = api;
    window.api = async (path, body) => {
      if (path === '/api/tools') return {tools:missing ? [] : [{function:{name:'read_file'}}]};
      if (path !== '/api/cloud/transfer') return original(path, body);
      events.push(body.op);
      if (stale) throw new Error('transfer_changed');
      return body.op === 'claim' ? {ok:true} : {history:'hash',files:{count:2,hash:'test'}};
    };
    window.toast = message => errors.push(message);
    window.confirmBox = async () => true;
    window.submit = async (conv,item) => {
      events.push([conv._transferLimit, conv.approval, item.noBg, permissionDecision({mutating:true},conv).ask]);
    };
    const open = () => conversationHeaderMenu().items.find(i => i.id === 'transfer').action();
    await open();
    c.messages.push({role:'tool',tool_call_id:'call',name:'read_file',status:'ok',content:'done'});
    await open();
    if (!c.transfer) return {events,errors};
    await new Promise(resolve => requestAnimationFrame(resolve));
    const snapshot = JSON.parse(JSON.stringify(c.transfer));
    snapshot.bar = document.querySelector('#transferbar')?.textContent;
    S.info.cloud = true;
    await open();
    S.info.cloud = false;
    c.transfer.cloud = true;
    missing = true;
    await open();
    missing = false;
    stale = true;
    await open();
    stale = false;
    await open();
    return {events,errors,snapshot,cleared:!c.transfer};
  });
  assert.deepEqual(result.events, ['prepare','prepare','review','review','claim',[5,'all',true,true]], JSON.stringify(result));
  assert.match(result.errors.join(' '), /sem confirmação/);
  assert.match(result.errors.join(' '), /modelo de origem/);
  assert.match(result.errors.join(' '), /read_file/);
  assert.match(result.errors.join(' '), /arquivos mudaram/);
  assert.match(result.snapshot.bar, /Cancelar transferência/);
  assert.equal(result.snapshot.results.length,1);
  assert.equal(result.snapshot.plan.length,2);
  assert.equal(result.cleared,true);
  console.log('Transferência com plano, orçamento, confirmação, modelo, ferramentas e bloqueio de divergência: ok.');
};
