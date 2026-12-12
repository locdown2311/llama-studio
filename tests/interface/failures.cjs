const assert = require('node:assert/strict');

module.exports = async function testFailures(page) {
  const data = await page.evaluate(() => {
    const bot = { id:'test-failures', name:'Relatórios', lessons:false, notify:false, telegram:false, on:true, groups:[] };
    S.bots = [bot];
    const c = ensureBotConv(bot);
    const retries = [];
    const original = api;
    window.api = async (url, payload) => {
      if (url === '/api/schedules/wakes') { retries.push(payload); return {}; }
      return original(url, payload);
    };
    function fail(content, tool) {
      c.messages.push({ role:'user', content:'Verifique o relatório', botManual:true, ts:Date.now() });
      if (tool) c.messages.push(
        { role:'assistant', content:'', via:'Modelo A', tool_calls:[{id:'id-' + tool, type:'function', function:{name:tool, arguments:'{"path":"private.txt"}'}}] },
        { role:'tool', name:tool, tool_call_id:'id-' + tool, source:'builtin', status:'error', isError:true, content:'timeout' },
        { role:'user', hidden:true, note:true, content:'Continue' }
      );
      c.messages.push({ role:'error', content });
      botAfterRun(c);
    }
    fail('HTTP 502 - segredo-teste');
    fail('HTTP 401');
    fail('HTTP 503', 'write_file');
    const records = JSON.parse(JSON.stringify(c.botLog));
    const classified = ['HTTP 429','insufficient_quota 429','context_length_exceeded','CUDA out of memory','permission denied','ENOENT','falha','Modelo com 500 tokens','A API não respondeu (502).'].map(content => failureKind({content}));
    setView('bots');
    showBotTab('history');
    return { retries, records, classified, retry:c.botRetry };
  });
  assert.equal(data.retries.length,1);
  assert.match(data.retries[0].prompt, /Continue a tarefa de onde parou.*502/);
  assert(!JSON.stringify(data).includes('segredo-teste'));
  assert(!JSON.stringify(data.records).includes('private.txt'));
  assert.equal(data.retry,null);
  assert.deepEqual(data.classified,['rate','quota','context','memory','access','missing','unknown','unknown','network']);
  const info = data.records.at(-1).failure;
  assert(info.risky && info.step === 1 && info.model === 'Modelo A');
  const rows = page.locator('.bot-logbook .bot-agenda-row');
  await rows.filter({hasText:'Falha de autenticação'}).waitFor({timeout:4000});
  const write = rows.filter({hasText:'write_file'});
  await write.tap({timeout:4000});
  const error = page.locator('.err-box').last();
  await error.getByText(/Uma ação pode/).waitFor({timeout:4000});
  assert(await error.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await error.getByText('Tentar de novo',{exact:true}).tap();
  await page.getByRole('dialog').getByText('Cancelar',{exact:true}).tap({timeout:4000});
  assert(await page.evaluate(() => cur().messages.at(-1).role === 'error' && !running(cur())));
  console.log('Diagnóstico local, histórico, repetição segura e confirmação de efeitos externos: ok.');
};
