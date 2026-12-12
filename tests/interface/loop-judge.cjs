const assert = require('node:assert/strict');

module.exports = async function loopJudgeTest(page) {
  const result = await page.evaluate(async () => {
    const saved = { judgeApi, streamRaw, enabled: S.settings.loopJudge };
    let seq = 0;
    function fixture() {
      const conv = { messages: [{ role: 'user', content: 'Ajuste a posição do personagem no jogo.' }] };
      const guard = stepGuard(60);
      function call(name, args, status = 'ok', content = 'ok', observation = '') {
        const id = String(++seq);
        const msg = { role: 'assistant', content: observation, tool_calls: [{ id, function: { name, arguments: JSON.stringify(args) } }] };
        conv.messages.push(msg, { role: 'tool', tool_call_id: id, name, content, status });
        guardStep(conv, msg, { edit_file: { mutating: true } }, guard, seq);
      }
      const edit = (x, status) => call('edit_file', { path: 'game.js', old: 'x=' + (x - 1), new: 'x=' + x }, status);
      const reload = () => call('browser_navigate', { url: 'http://localhost/game' });
      return { conv, guard, call, edit, reload };
    }
    try {
      S.settings.loopJudge = true;
      const capture = { name: 'browser_screenshot', role: 'tool', status: 'ok', content: 'captura '.repeat(50) };
      const second = { ...capture };
      dedupeResults({ messages: [capture, second] }, [second]);
      const game = fixture();
      for (let i = 1; i <= 6; i++) {
        game.edit(i);
        game.reload();
        game.call('browser_eval', { script: 'player.x' }, 'ok', String(i));
        game.call('browser_screenshot', {}, 'ok', 'captura salva', 'Posição observada ' + i);
      }
      const progress = [!!game.guard.judge, game.guard.stop, game.conv.messages.filter(m => m.role === 'notice').length];
      game.reload();
      game.reload();
      let prompt;
      judgeApi = () => null;
      streamRaw = async (msgs, tools, msg) => {
        prompt = msgs[1].content;
        msg.content = JSON.stringify({ stuck: true, confidence: 0.95, why: 'mesma página', redirect: 'meça a posição' });
      };
      await loopJudge(game.conv, game.guard, new AbortController().signal);
      game.reload();

      const errors = fixture(), failed = fixture(), repeated = fixture(), bounded = fixture();
      for (let i = 1; i <= 3; i++) {
        errors.edit(i);
        errors.call('browser_eval', { script: 'foo' + i }, 'error', 'ReferenceError');
        failed.edit(i, 'error');
        failed.reload();
        repeated.edit(1);
        repeated.reload();
      }
      for (let i = 1; i <= 12; i++) {
        bounded.edit(i);
        bounded.reload();
      }
      const plain = fixture();
      S.settings.loopJudge = false;
      for (let i = 0; i < 4; i++) plain.reload();
      return { deduped: !!second.apiContent, progress, prompt, stopped: !!game.guard.stop, redirects: game.guard.redirects,
        error: errors.guard.judge?.kind, failed: failed.guard.seen.get([...failed.guard.seen.keys()].find(k => k.startsWith('browser_navigate '))),
        repeated: repeated.guard.judge?.kind, bounded: bounded.guard.judge?.kind, fixed: !!plain.guard.stop };
    } finally {
      judgeApi = saved.judgeApi;
      streamRaw = saved.streamRaw;
      if (saved.enabled === undefined) delete S.settings.loopJudge;
      else S.settings.loopJudge = saved.enabled;
    }
  });
  assert.equal(result.deduped, false);
  assert.deepEqual(result.progress, [false, '', 0]);
  assert.match(result.prompt, /Posição observada 6/);
  assert.doesNotMatch(result.prompt, /modelo foi avisado/i);
  assert.equal(result.redirects, 1);
  assert.equal(result.stopped, true);
  assert.equal(result.error, 'err');
  assert.equal(result.failed, 3);
  assert.equal(result.repeated, 'loop');
  assert.equal(result.bounded, 'loop');
  assert.equal(result.fixed, true);
  console.log('Juiz de loop: iterações visuais, contexto, erros, repetição e limite de tolerância: ok.');
};
