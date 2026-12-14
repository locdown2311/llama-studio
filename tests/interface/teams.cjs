const assert = require('node:assert/strict');

module.exports = async function teams(page) {
  // O mesmo agente conserva contexto no mesmo escopo, inclusive após recarregar o estado.
  const continuity = await page.evaluate(async () => {
    const start = agentStart, watch = agentWatch;
    try {
      agentStart = async c => {
        c.agentOf = { ...c.agentOf, state: 'done', finished: Date.now() };
        agentConv(c.agentOf.parent).agents.find(a => a.id === c.id).delivered = true;
      };
      agentWatch = () => {};
      const p = newConv();
      p.messages.push({ role: 'user', content: 'Corrija o menu' }, { role: 'assistant', content: 'Vou verificar.' });
      const spawn = async (options = {}) => {
        const msg = {};
        await runAgentSpawn({ conv: agentConv(p.id) }, { name: 'Inkling', task: 'Corrija o menu', files: ['menu.css'], ...options }, msg);
        return msg.agents[0];
      };
      const first = await spawn();
      saveConvsNow(true);
      for (const id of [p.id, first]) {
        const saved = JSON.parse(JSON.stringify(store.get('c-' + id)));
        S.convs.splice(S.convs.findIndex(c => c.id === id), 1, observeConversation(saved));
      }
      const second = await spawn({ task: 'Confira no celular', check: '320 px' });
      const fresh = await spawn({ fresh: true });
      const other = await spawn({ files: ['desktop.css'] });
      const child = agentConv(first);
      child.agentOf = { ...child.agentOf, state: 'running' };
      child.messages.push({ role: 'tool', status: 'approval', name: 'edit_file' });
      selectConv(p.id);
      renderChat();
      return { first, second, fresh, other, text: child.messages.at(-2).content };
    } finally { agentStart = start; agentWatch = watch; }
  });
  assert.equal(continuity.first, continuity.second);
  assert.equal(new Set([continuity.first, continuity.fresh, continuity.other]).size, 3);
  assert.match(continuity.text, /Confira no celular.*320 px/s);
  const indicator = page.locator('#messages .presence-toggle');
  await indicator.filter({ hasText: 'Inkling aguarda sua aprovação' }).waitFor();
  await indicator.tap();
  const panel = page.locator('#messages .presence-panel');
  await panel.waitFor();
  assert(await panel.evaluate(e => e.getBoundingClientRect().right <= innerWidth));
  await panel.locator('button').tap();
  assert.equal(await page.evaluate(() => S.curId), continuity.first);
  await page.evaluate(() => {
    const c = cur();
    c.messages.at(-1).status = 'ok';
    c.agentOf = { ...c.agentOf, state: 'done' };
  });
  const results = await page.evaluate(async () => {
    const other = newConv();
    other.messages.push({ role: 'user', content: 'Outra' });
    const g = newConv();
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
  const checks = await page.evaluate(async () => {
    const parent = newConv();
    parent.title = 'Entrega';
    parent.messages.push({ role: 'user', content: 'Teste' });
    parent.orch = observeState({ text: 'Revisão geral', at: Date.now() - 20000, status: 'active',
      spawned: 1, agentLimit: 1, events: [], ledger: { plan: [{ id: 'p', text: 'Verificar', status: 'pending' }] } });
    const kid = agentCreate(parent, { task: 'Testar', name: 'Validação' });
    kid.agentOf.state = 'running';
    kid.bg = observeState({ state: 'running' });
    kid.messages.push({ role: 'assistant', usage: { total_tokens: 27 }, tool_calls: [
      { id: 'test-id', function: { name: 'read_file', arguments: '{"path":"test.md"}' } },
    ] }, { role: 'tool', name: 'read_file', tool_call_id: 'test-id', status: 'approval' });
    S.approvals.set('test-id', a => { window.testApproval = a; kid.messages.at(-1).status = 'ok'; });
    const g = S.convs.find(c => c.goal);
    const stopped = g.goal.status;
    Object.assign(g.goal, { status: 'active', tokens: 5, round: 0 });
    g.messages.push({ role: 'assistant', tokens: 6 });
    const limited = enforceTeamBudget(g);
    S.coordSel = parent.id;
    setView('coord');
    window.testParent = parent.id;
    return [stopped, limited, g.goal.status, orchMaxAgents(parent), teamTokens(kid),
      orchPageActions(parent).some(a => a.id === 'archive'), coordArchived({ ...parent, coordArchived: 1 })];
  });
  assert.deepEqual(checks, ['stopped', true, 'paused', 1, 27, false, false]);
  const pane = page.locator('#view-coord .orch-pane');
  await pane.waitFor();
  await pane.getByRole('button', { name: 'Permitir uma vez' }).click();
  assert.equal(await page.evaluate(() => window.testApproval), 'allow');
  await pane.locator('.team-approvals').waitFor({ state: 'hidden' });
  await pane.getByText('Hierarquia', { exact: true }).click();
  await pane.locator('.hierarchy').waitFor();
  await pane.getByText('Comparar', { exact: true }).click();
  assert.match(await pane.locator('table').innerText(), /27/);
  await pane.getByText('Cartões', { exact: true }).click();
  assert(await pane.locator('.roster-meta').first().evaluate(el => getComputedStyle(el).display === 'flex' && parseFloat(getComputedStyle(el).columnGap) >= 8));
  await pane.locator('summary').first().click();
  await page.evaluate(() => { window.testRow = document.querySelector('.agent-entry'); });
  await page.waitForTimeout(1200);
  assert(await page.evaluate(() => window.testRow === document.querySelector('.agent-entry') && window.testRow.querySelector('details').open));
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    assert(await pane.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  }
  const search = page.locator('.team-tools input');
  await search.fill('revisao');
  assert.equal(await page.locator('.coord-item').count(), 1);
  await search.fill('Testar');
  await page.locator('#view-coord .goal-pane:not(.orch-pane)').waitFor();
  await search.fill('');
  await page.locator('.coord-item:not(.is-goal)').first().click();
  await page.evaluate(() => {
    const p = agentConv(window.testParent);
    const kid = agentConv(p.agents[0].id);
    kid.bg = null;
    S.runs.set(kid.id, new AbortController());
    renderCoordPage();
  });
  const dialog = page.getByRole('dialog');
  await pane.getByRole('button', { name: 'Orientar', exact: true }).click();
  await dialog.getByLabel('Orientação').fill('Teste a pasta src.');
  await dialog.getByRole('button', { name: 'Enviar', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => {
    const p = agentConv(window.testParent);
    const kid = agentConv(p.agents[0].id);
    const text = kid.queue.at(-1).content;
    S.runs.delete(kid.id);
    kid.agentOf = { ...kid.agentOf, state: 'error', finished: Date.now() };
    S.models.models = [{ id: 'local', name: 'Modelo local', model: 'teste.gguf' }];
    window.previousAgentStart = agentStart;
    agentStart = async c => { window.retryModel = c.modelId; };
    renderCoordPage();
    return text;
  }), 'Teste a pasta src.');
  await pane.getByRole('button', { name: 'Repetir', exact: true }).click();
  await dialog.getByLabel('Modelo', { exact: true }).selectOption('local');
  await dialog.getByRole('button', { name: 'Repetir', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => {
    agentStart = window.previousAgentStart;
    return window.retryModel;
  }), 'local');
  const retry = await page.evaluate(async () => {
    const p = agentConv(window.testParent);
    const g = S.convs.find(c => c.goal);
    const original = { api, submit, runAgent, startBg };
    const log = [];
    try {
      p.orch.status = 'paused';
      p.messages.push({ role: 'error', content: 'teste' });
      runAgent = startBg = async () => { log.push('retry'); };
      orchResume(p);
      api = async path => path.startsWith('/api/metas/carregar') ? { meta: { rodada: 3 } } : {};
      submit = async (conv, item) => { log.push(goalRound(conv.goal), !conv.goal.endedAt); };
      Object.assign(g.goal, { status: 'limit', round: 3, max: 3, tokens: 0 });
      goalCommand(g, '/meta continuar');
      await new Promise(resolve => setTimeout(resolve, 30));
      pauseGoal(g);
      return [...log, g.goal.status];
    } finally {
      ({ api, submit, runAgent, startBg } = original);
      p.orch.status = 'stopped';
    }
  });
  assert.deepEqual(retry, ['retry', 'rodada 4 de 4', true, 'paused']);
  const paused = await page.evaluate(async () => {
    const p = agentConv(window.testParent);
    const kid = agentConv(p.agents[0].id);
    kid.bg = null;
    kid.agentOf.state = 'done';
    p.agents[0].delivered = false;
    p.orch.status = 'paused';
    const n = p.messages.length;
    agentWatch();
    await new Promise(resolve => setTimeout(resolve, 2150));
    return [p.messages.length === n, p.agents[0].delivered, p.orch.status];
  });
  assert.deepEqual(paused, [true, false, 'paused']);
  await page.evaluate(() => {
    const p = agentConv(window.testParent);
    p.orch.text = 'Crie um protótipo jogável em 3D, em um só arquivo HTML, de um jogo de aventura chamado “LayerCraft”.'
      + '\n\n### Cenário\n' + '**Impressão 3D** no cânion. '.repeat(220) + 'Zeta-999';
    p.orch.status = 'done';
    p.orch.summary = 'Entregue em **LayerCraft.html**.';
    p.orch.endedAt = Date.now();
    S.coordSel = p.id;
    renderCoordPage();
  });
  await search.fill('Zeta-999');
  assert.equal(await page.locator('.coord-item').count(), 1);
  assert.equal(await page.locator('.ci-title').innerText(), 'LayerCraft');
  assert.equal(await pane.locator('.cv-title b').innerText(), 'LayerCraft');
  for (const width of [320, 1366]) {
    await page.setViewportSize({ width, height: 820 });
    assert(await page.locator('.coord-item').evaluate(el => el.offsetHeight < 190));
    assert(await pane.locator('.team-delivery').evaluate(el => el.offsetTop - el.parentElement.offsetTop < 300));
    await pane.getByRole('button', { name: 'Ver objetivo completo' }).click();
    assert.equal(await pane.locator('.objective-body h3').innerText(), 'Cenário');
    await pane.getByRole('button', { name: 'Texto original' }).click();
    assert(await page.evaluate(() => document.querySelector('.objective-source').textContent === agentConv(window.testParent).orch.text));
    assert(await pane.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await pane.getByRole('button', { name: 'Formatado' }).click();
    await pane.getByRole('button', { name: 'Ocultar objetivo' }).click();
  }
  await search.fill('');
  await page.evaluate(() => {
    const g = S.convs.find(c => c.goal);
    g.goal.text = '测'.repeat(3000);
    S.coordSel = g.id;
    renderCoordPage();
  });
  assert(await page.locator('.goal-pane:not(.orch-pane) .cv-title b').evaluate(el => el.textContent.length <= 80));
  assert.equal(await page.locator('.objective-body').count(), 0);
  console.log('Equipes, ações, limites, aprovações, pausa e retomada: ok.');
};
