const assert = require('node:assert/strict');

module.exports = async function teams(page) {
  const results = await page.evaluate(async () => {
    const g = newConv(), other = newConv();
    const a = new AbortController(), b = new AbortController();
    g.goal = observeState({ text: 'Testar', status: 'active', at: Date.now(), round: 0, max: 3, log: [] });
    g.messages.push({ role: 'assistant', content: 'Teste' });
    selectConv(other.id);
    S.runs.set(g.id, a); S.runs.set(other.id, b);
    goalStopBtn(g);
    S.runs.clear();
    const original = goalJudge;
    let resolve;
    try {
      g.goal.status = 'active';
      goalJudge = () => new Promise(done => { resolve = done; });
      const pending = goalAfterTurn(g, false);
      goalStopBtn(g);
      resolve({ done: true, reason: 'ok' });
      await pending;
    } finally { goalJudge = original; }
    g.goal.round = 3;
    return [a.signal.aborted, b.signal.aborted, g.goal.status, goalRound(g.goal)];
  });
  assert.deepEqual(results, [true, false, 'stopped', 'rodada 3 de 3']);
};
