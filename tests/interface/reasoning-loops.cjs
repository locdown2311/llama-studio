const assert = require('node:assert/strict');

module.exports = async function reasoningLoops(page) {
  const result = await page.evaluate(async () => {
    const original = { fetch, canalOn };
    const rep = 'rever a mesma hipótese. '.repeat(260);
    const chunks = (s, key = 'reasoning_content') => s.match(/[\s\S]{1,40}/g).map(part => ({ [key]: part }));
    async function run(deltas, extra = {}, stale = false) {
      const msg = { content: '', reasoning: '', tool_calls: [], _loopAt: stale ? 8000 : 0 };
      const events = deltas.map(delta => 'data: ' + JSON.stringify({ choices: [{ delta }] }) + '\n\n').join('');
      window.fetch = async () => new Response(events);
      try {
        await streamRawGo([], [], msg, new AbortController().signal, null, extra);
        return 'finished';
      } catch (e) {
        return e.code;
      }
    }
    try {
      canalOn = () => false;
      const growing = Array.from({ length: 170 }, (_, i) => 'Item ' + i + ' resultado ' + i * i + '. ').join('');
      const variable = Array.from({ length: 100 }, (_, i) => 'Tentativa ' + i + ': rever a mesma hipótese sem progresso' + (i % 2 ? '! ' : '... ')).join('');
      const prefix = 'Conclusão já verificada. ';
      const sentence = word => 'Talvez eu deva ' + word + ' novamente o raciocínio anterior para decidir qual alternativa é a mais apropriada. ';
      const similar = ['avaliar', 'verificar', 'avaliar', 'rever', 'avaliar', 'avaliar', 'rever', 'verificar', 'avaliar', 'verificar', 'rever', 'avaliar'].map(sentence).join('');
      const settings = { think: 'on', thinkLen: 'xhigh', modelId: 'local' };
      return {
        cut: reasoningLoopStart(prefix + rep),
        large: reasoningLoopStart(prefix + 'ciclo '.repeat(8000)),
        local: [requestExtras(settings, true).reasoning_budget_tokens, requestExtras(settings).reasoning_budget_tokens,
          requestExtras({ ...settings, think: 'off' }, true)._think],
        expected: prefix.length,
        loops: [
          await run(chunks(rep)), await run(chunks(rep, 'reasoning'), { _remote: true }),
          await run([{ content: '\n' }, ...chunks(rep)]),
          await run(chunks('<think>' + rep, 'content')),
          await run(chunks(rep).map(d => ({ ...d, tool_calls: [] }))),
          await run(chunks(rep), {}, true),
          await run(chunks(('início ' + 'abc'.repeat(280) + ' fim. ').repeat(6))),
          await run(chunks(similar)), await run(chunks(variable)), await run(chunks(rep.slice(0, 3400))),
          await run([{ reasoning_content: rep.slice(0, 3400) }]),
        ],
        safe: [
          await run(chunks(Array.from({ length: 70 }, (_, i) => sentence('medir ' + i)).join(''))),
          await run(chunks(rep, 'content')), await run(chunks(growing)),
          await run(chunks('<think>fim</think>' + rep, 'content')),
          await run([{ tool_calls: [{ index: 0, function: { name: 'write_file', arguments: rep } }] }, ...chunks(rep)]),
        ],
        cap: await run(chunks(growing), { _thinkCap: 900 }),
      };
    } finally { window.fetch = original.fetch; canalOn = original.canalOn; }
  });
  assert.equal(result.cut, result.expected);
  assert.equal(result.large, result.expected);
  assert.deepEqual(result.local, [1024, 16384, 'off']);
  assert.deepEqual(result.loops, Array(11).fill('LOOP'));
  assert.deepEqual(result.safe, Array(5).fill('finished'));
  assert.equal(result.cap, 'THINKCAP');

  const recovery = await page.evaluate(async () => {
    S.info.apis = [{ id: 'A', ready: true, model: 'modelo-a', name: 'API A', context: 128000 }];
    S.models.models.push({ id: 'api_A', model: 'remote:A', name: 'API A' });
    S.settings.tools.read = true;
    S.settings.maxSteps = 1;
    const c = newConv();
    c.modelId = 'api_A'; c.think = 'on'; c.thinkLen = 'xhigh';
    c.messages.push({ role: 'user', content: 'Avalie o resultado', ts: Date.now() });
    renderChat();
    const attempts = [];
    streamRaw = async (messages, tools, msg, signal, delta, extra) => {
      if (extra?._session !== c.id || attempts.length >= 3) {
        msg.content = 'Retomada concluída.'; msg.finish = 'stop'; return;
      }
      attempts.push(extra._think);
      const original = { fetch, canalOn };
      const useful = Array.from({ length: 120 }, (_, i) => 'Resultado parcial ' + i + '. ').join('') + 'fim útil. ';
      const reasoning = useful + 'ciclo descartado. '.repeat(100);
      const event = JSON.stringify({ choices: [{ delta: { reasoning_content: reasoning } }] });
      try {
        canalOn = () => false;
        window.fetch = async () => new Response('data: ' + event + '\n\n');
        return await streamRawGo(messages, tools, msg, signal, delta, extra);
      } finally { window.fetch = original.fetch; canalOn = original.canalOn; }
    };
    await runAgent(c);
    const retries = modelStats().filter(m => m.model === 'modelo-a' && m.loop && m.profile === performanceProfile() && m.retry).length;
    return { attempts, retries, mode: requestExtras(c)._think, length: c.thinkLen,
      kept: c.messages.filter(m => m.looped && m.reasoning.includes('fim útil') && !m.reasoning.includes('ciclo descartado')).length,
      stopped: c.messages.at(-1)?.reasoningLoop, retry: botTransient(c.messages.at(-1)) };
  });
  assert.deepEqual(recovery, { retries: 2, attempts: ['on', 'on', 'eco'], mode: 'on', length: 'xhigh', kept: 3, stopped: true, retry: false });
  const error = page.locator('.err-box.loop-choice');
  await error.waitFor();
  assert.equal(await page.locator('#messages').getByText('Execução interrompida.', { exact: true }).count(), 0);
  await error.getByText('Trocar de modelo', { exact: true }).click({ timeout: 4000 });
  await page.locator('#pop-model.open').waitFor({ timeout: 4000 });
  await page.keyboard.press('Escape');
  await error.getByText('Continuar', { exact: true }).click({ timeout: 4000 });
  await page.locator('#messages').getByText('Retomada concluída.', { exact: true }).waitFor({ timeout: 5000 });
  console.log('Loops de raciocínio: streaming, progresso legítimo, recuperação gradual e retomada: ok.');
};
