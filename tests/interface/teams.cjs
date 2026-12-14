const assert = require('node:assert/strict');

module.exports = async function teams(page) {
  // Nomes iguais exigem escolha. O ID do menu passa pelo ciclo normal de ferramentas.
  const lookup = await page.evaluate(() => {
    const p = newConv();
    selectConv(p.id);
    S.models.models.push({ id: 'ink-api', model: 'remote:ink', name: 'Inkling' });
    S.info.apis.push({ id: 'ink', ready: true, name: 'Inkling', model: 'inkling-2' });
    const parts = [{ t: 'text', v: 'Chame o Inkling para revisar o menu' }];
    const error = prepareAgentMentions(parts, p);
    const typed = [{ t: 'text', v: '@Inkling revise o menu' }];
    prepareAgentMentions(typed, p);
    const empty = prepareAgentMentions([{ t: 'text', v: 'Chame o Inkling' }], p);
    S.info.apis.at(-1).ready = false;
    const offline = prepareAgentMentions(typed, p);
    S.info.apis.at(-1).ready = true;
    const count = agentMentionCalls({ parts: [typed[0], ...typed] }).length;
    S.personas.push({ id: 'ink-persona', name: 'Inkling', agent: { on: true, groups: ['read'] } });
    return { error, typed: typed[0].id, empty, offline, count, id: parts[0].id, ambiguous: prepareAgentMentions([{ t: 'text', v: 'Chame o Inkling para revisar' }], p),
      api: resolveAgentTarget('inkling-2').id, nested: canMentionAgent({ agentOf: {} }) };
  });
  assert.deepEqual([lookup.error, lookup.id, lookup.api, lookup.nested], ['', 'model:ink-api', 'model:ink-api', false]);
  assert.match(lookup.ambiguous, /menu @/);
  assert.equal(lookup.typed, 'model:ink-api');
  assert.match(lookup.empty, /tarefa/);
  assert.match(lookup.offline, /indisponível/);
  assert.equal(lookup.count, 1);
  const editor = page.locator('#input');
  await editor.fill('');
  await editor.pressSequentially('@Ink');
  const options = page.locator('#pop-mention .kind.agent');
  await options.filter({ hasText: 'API' }).tap();
  await page.locator('#input .pill-agent').waitFor();
  await page.keyboard.insertText('Revise o menu');
  const bar = page.locator('.agent-roster');
  const chip = bar.locator('.roster-pill').first();
  await chip.filter({ hasText: 'Persistente' }).tap();
  await bar.getByRole('button', { name: 'Contínuo', exact: true }).tap();
  await bar.locator('[aria-pressed="true"]').filter({ hasText: 'Contínuo' }).waitFor();
  assert(await bar.evaluate(e => e.getBoundingClientRect().right <= innerWidth && e.scrollWidth <= e.clientWidth + 1));
  await bar.getByLabel('Função nesta conversa').fill('Desenvolvedor');
  await bar.screenshot({ path: '/tmp/agentes-modos-320.png' });
  const dispatched = await page.evaluate(async () => {
    const p = cur(), item = takeEditor();
    const old = { api, streamRaw, approval: S.settings.approval, bg: S.settings.bgTasks };
    try {
      S.settings.approval = 'never';
      S.settings.bgTasks = false;
      api = async (path, body) => {
        if (path === '/api/jobs/start') throw new Error('sem executor');
        return path === '/api/tools' ? {
          tools: [{ type: 'function', function: { name: 'agent_spawn', parameters: { type: 'object', properties: {} } } }],
          meta: { agent_spawn: { source: 'builtin', group: 'explore', mutating: false } },
        } : old.api(path, body);
      };
      streamRaw = async (msgs, tools, m) => {
        m.content = msgs.some(x => x.role === 'user' && String(x.content).includes('Você é um agente criado'))
          ? 'Relatório: revisão do menu concluída.' : 'Recebi os resultados.';
        return {};
      };
      p.modelId = 'ink-api';
      item.parts.splice(1, 0, { t: 'pill', kind: 'agent', id: 'persona:ink-persona', name: 'Inkling' });
      await submit(p, { ...item, content: partsToContent(item.parts), noBg: true });
      const c = agentConv(p.agents?.[0]?.id);
      const other = agentConv(p.agents?.[1]?.id);
      const until = Date.now() + 8000;
      while ((!p.messages.some(m => m.agentReports?.includes(other?.id)) || running(p)) && Date.now() < until)
        await new Promise(resolve => setTimeout(resolve, 100));
      setEditorText('Confira o tablet também.');
      S.runs.set(p.id, new AbortController());
      try { await send(false); } finally { S.runs.delete(p.id); }
      const follow = p.queue[0];
      follow.now = true;
      const automatic = follow.parts.find(part => part.kind === 'agent');
      const label = userBubblePart(automatic).label;
      const batch = [{ content: 'a' }, follow, { content: 'b' }];
      const isolated = nextExecutorBatch(batch).length === 1 && nextExecutorBatch(batch)[0] === follow && batch.length === 1;
      p.queue.push({ now: true, content: 'recado' });
      const urgent = takeUrgent(p);
      const preserved = urgent.length === 1 && urgent[0].content === 'recado' && p.queue[0] === follow;
      nextInQueue(p, false);
      const limit = Date.now() + 8000;
      while ((!p.messages.some(m => m.agentReports?.length === 1 && m.agentReports[0] === c?.id) || running(p)) && Date.now() < limit)
        await new Promise(resolve => setTimeout(resolve, 100));
      return { preserved, label, isolated, reused: p.agents?.length === 2 && c.messages.some(m => m.role === 'user' && m.content === 'Confira o tablet também.'),
        returned: p.messages.some(m => m.agentReports?.includes(c?.id) && m.content.includes('revisão do menu concluída')),
        model: c?.modelId, task: c?.messages[0].content, persona: other?.personaId,
        status: p.messages.filter(m => m.role === 'tool').map(m => m.status), errors: p.messages.filter(m => m.role === 'error') };
    } finally {
      for (const a of p.agents || []) a.delivered = true;
      api = old.api; streamRaw = old.streamRaw; S.settings.bgTasks = old.bg;
      S.settings.approval = old.approval;
      // A configuração também será testada depois de terminar a tarefa.
    }
  });
  assert.deepEqual(dispatched.errors, []);
  assert.deepEqual(dispatched.status, ['ok', 'ok', 'ok']);
  assert.equal(dispatched.reused, true);
  assert.equal(dispatched.label, 'Automático');
  assert.equal(dispatched.preserved, true);
  assert.equal(dispatched.isolated, true);
  assert.equal(dispatched.returned, true);
  assert.equal(dispatched.model, 'ink-api');
  assert.match(dispatched.task, /^Revise o menu/);
  assert.equal(dispatched.persona, 'ink-persona');
  await chip.filter({ hasText: 'Contínuo' }).waitFor();
  const parentId = await page.evaluate(() => { const id = cur().id; newConv(); return id; });
  await bar.waitFor({ state: 'detached' });
  await page.evaluate(id => selectConv(id), parentId);
  await chip.filter({ hasText: 'Contínuo' }).waitFor();
  const queued = await page.evaluate(() => {
    const p = cur();
    const item = { parts: [{ t: 'text', v: 'Nova tarefa' }], content: 'Nova tarefa' };
    bindAgentRoster(p, item);
    saveConvsNow(true);
    const restored = store.get('c-' + p.id);
    return { item, role: restored.agentRoster[0].role, mode: restored.agentRoster[0].mode, calls: agentMentionCalls(item, p).length,
      report: activeAgentParts(p.messages.find(m => m.agentReports), p).length };
  });
  assert.equal(queued.role, 'Desenvolvedor');
  assert.deepEqual([queued.mode, queued.calls, queued.report], ['continuous', 1, 0]);
  if (await chip.getAttribute('aria-expanded') !== 'true') await chip.tap();
  await bar.getByRole('button', { name: 'Pausar' }).tap();
  await chip.filter({ hasText: 'Pausado' }).waitFor();
  assert.equal(await page.evaluate(q => activeAgentParts(q, cur()).length, queued.item), 0);
  await chip.tap();
  await bar.getByRole('button', { name: 'Retomar' }).tap();
  await chip.tap();
  await bar.getByRole('button', { name: 'Persistente', exact: true }).tap();
  assert.equal(await page.evaluate(q => activeAgentParts(q, cur()).length, queued.item), 0);
  await bar.getByRole('button', { name: 'Remover' }).tap();
  await bar.waitFor({ state: 'detached' });
  assert(await page.evaluate(() => cur().agents[0].detached && !!agentConv(cur().agents[0].id)));
  await editor.fill('');
  await editor.pressSequentially('@Ink');
  await options.filter({ hasText: 'API' }).tap();
  await page.keyboard.insertText('Confira uma vez');
  await chip.tap();
  await bar.getByRole('button', { name: 'Pontual', exact: true }).tap();
  const once = await page.evaluate(async () => {
    const p = cur(), item = takeEditor(), start = agentStart, watch = agentWatch;
    try {
      commitAgentRoster(p, item);
      agentStart = async c => { c.agentOf.state = 'done'; };
      agentWatch = () => {};
      const args = JSON.parse(agentMentionCalls(item, p)[0].function.arguments);
      await runAgentSpawn({ conv: p }, args, {});
      const a = p.agents.at(-1);
      a.delivered = true;
      return [!!a.persistent, p.agentRoster.length, a.id !== p.agents[0].id];
    } finally {
      agentStart = start; agentWatch = watch;
      S.info.apis.pop(); S.models.models.pop(); S.personas.pop();
    }
  });
  assert.deepEqual(once, [false, 0, true]);
  await bar.waitFor({ state: 'detached' });
  // A regra fica só nesta conversa, inclusive depois de restaurar o estado.
  await page.evaluate(() => {
    const p = newConv();
    p.messages.push({ role: 'user', content: 'Projeto' });
    p.agentRoster = [{ id: 'model:d1', name: 'Inkling', mode: 'continuous' }, { id: 'model:d2', name: 'Step5', mode: 'persistent' }];
    S.models.models.push({ id: 'd1', name: 'Inkling' }, { id: 'd2', name: 'Step5' });
    renderChat();
  });
  await bar.locator('.roster-pill').filter({ hasText: 'Step5' }).tap();
  await bar.locator('.roster-state').filter({ hasText: 'Disponível' }).waitFor();
  assert(!await bar.locator('.roster-settings p').first().innerText().then(s => s.includes('Disponível')));
  const policy = bar.getByLabel('Autonomia');
  assert.equal(await policy.inputValue(), 'assistant');
  await bar.getByLabel('Função nesta conversa').fill('Documentar as mudanças');
  await bar.getByLabel('Participar por foco').check();
  const stepStatus = bar.locator('.roster-pill').filter({ hasText: 'Step5' }).locator('small');
  assert.equal(await stepStatus.innerText(), 'Por foco · só lê');
  await policy.selectOption('specialist');
  assert.equal(await stepStatus.innerText(), 'Por foco');
  await bar.getByLabel('Receber delegações de').selectOption('model:d1');
  await bar.getByLabel('Quando participar').selectOption('after');
  assert(await bar.evaluate(e => e.scrollWidth <= e.clientWidth + 1));
  await bar.getByLabel('Função nesta conversa').blur();
  await bar.evaluate(async e => {
    await Promise.all(e.getAnimations({ subtree: true }).filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {})));
    e.querySelector('.roster-settings').scrollTop = 0;
    e.querySelector('.roster-scroll').scrollLeft = 0;
  });
  await bar.screenshot({ path: '/tmp/agentes-funcoes-320.png' });
  const storedRule = await page.evaluate(() => {
    saveConvsNow(true);
    S.models.models.splice(-2);
    return store.get('c-' + cur().id).agentRoster[1];
  });
  assert.equal(storedRule.policy, 'specialist');
  assert.equal(storedRule.focus, true);
  assert.deepEqual([storedRule.role, storedRule.source, storedRule.after], ['Documentar as mudanças', 'model:d1', true]);
  // Atribuir funções não inicia um turno. Uma tarefa posterior usa o perfil salvo.
  const setup = await page.evaluate(async () => {
    const p = newConv();
    S.models.models.push({ id: 'demo1', name: 'Inkling' }, { id: 'demo2', name: 'Docs' });
    const old = { runAgent, startBg, agentStart, agentWatch };
    const health = S.health.status;
    S.health.status = 'ok';
    let runs = 0;
    try {
      runAgent = startBg = async () => { runs++; };
      setEditorText('@Inkling para auxiliar no codigo\n@Docs para criar documentacao e atualizar documentação. Juntamente com changelog');
      await send(false);
      const initial = [runs, p.agents?.length || 0, p.agentRoster?.map(e => e.role), p.messages.at(-1)?.role];
      if (!p.agentRoster) throw Error('As funções não foram salvas');
      setEditorText('@Inkling voce vai ajudar na programacao');
      await send(false);
      setEditorText('Quero que Docs ajude na documentação');
      await send(false);
      const route = text => {
        setEditorText(text);
        const item = takeEditor();
        if (!item) throw Error(text);
        return item;
      };
      const names = text => activeAgentParts(route(text), p).map(e => e.name);
      const code = route('Implemente o inventário');
      const focus = {
        runs, roles: p.agentRoster.map(e => e.role), code: activeAgentParts(code, p).map(e => userBubblePart(e).label),
        calls: agentMentionCalls(code, p).map(c => JSON.parse(c.function.arguments).name),
        docs: names('Atualize o changelog'), unrelated: names('Bom dia!'),
        scopes: agentMentionCalls(route('Implemente o inventário e atualize o README'), p).map(tc => JSON.parse(tc.function.arguments).part),
        both: names('Implemente o menu e atualize o README'), single: names('@Docs Implemente o menu'),
      };
      p.agentRoster[0].paused = true;
      focus.paused = activeAgentParts(code, p).length;
      p.agentRoster[0].paused = false;
      p.agentRoster[0].focus = false;
      focus.disabled = names('Refatore o código');
      focus.queued = activeAgentParts(code, p).length;
      agentStart = async c => { c.agentOf.state = 'done'; p.agents.find(a => a.id === c.id).delivered = true; };
      agentWatch = () => {};
      const task = { name: 'Inkling', model: 'model:demo1', task: 'Revise o menu' };
      await runAgentSpawn({ conv: p }, task, {});
      const child = agentConv(p.agents[0].id);
      const read = { source: 'builtin', mutating: false };
      const allowed = ['read_file', 'edit_file', 'run_command', 'multi_explore'].map(n => agentToolAllowed(child, n, read));
      const denied = await execTool('write_file', {}, { ...read, mutating: true }, { conv: child }, {});
      const prompt = agentsNote(child, []);
      p.agentRoster[0].policy = 'specialist';
      await runAgentSpawn({ conv: p }, task, {});
      const specialist = [agentPolicy(child), agentToolAllowed(child, 'edit_file', read)];
      p.agentRoster[0].policy = 'autonomous';
      await runAgentSpawn({ conv: p }, task, {});
      p.agents[0].delivered = true;
      return { focus, initial, allowed, denied: denied.isError, prompt, note: child.messages[0].content, specialist,
        final: [p.agents.length, agentPolicy(child), autonomous(child), agentPolicy({ agentOf: { team: {} } })] };
    } finally {
      S.health.status = health;
      ({ runAgent, startBg, agentStart, agentWatch } = old);
      S.models.models.splice(-2);
    }
  });
  await page.waitForFunction(() => !document.body.classList.contains('vt-home'));
  assert.deepEqual(setup.initial, [0, 0, ['auxiliar no codigo', 'criar documentacao e atualizar documentação. Juntamente com changelog'], 'notice']);
  assert.deepEqual(setup.focus, {
    runs: 0, roles: ['programacao', 'documentação'], code: ['Por foco'], calls: ['Inkling'],
    scopes: ['Implemente o inventário', 'atualize o README'],
    docs: ['Docs'], unrelated: [], both: ['Inkling', 'Docs'], single: ['Docs'], paused: 0, disabled: [], queued: 0,
  });
  assert.deepEqual(setup.allowed, [true, false, false, false]);
  assert.equal(setup.denied, true);
  assert.match(setup.prompt, /Não altere arquivos/);
  assert.doesNotMatch(setup.note, /decida sozinho/);
  assert.deepEqual(setup.specialist, ['specialist', true]);
  assert.deepEqual(setup.final, [1, 'autonomous', false, null]);
  // Fluxo completo com modelos simulados: Dev pede documentação, Docs dispara revisão.
  const routing = await page.evaluate(async () => {
    const previous = { api, streamRaw, approval: S.settings.approval, bg: S.settings.bgTasks };
    const p = newConv();
    const names = ['Dev', 'Docs', 'Review', 'Extra'];
    const rows = names.map((name, i) => {
      const id = 'test-' + name;
      S.models.models.push({ id, name, model: 'remote:' + id });
      S.info.apis.push({ id, name, ready: true, model: id, context: 128000 });
      return { id: 'model:' + id, name, role: 'role-' + name, mode: i ? 'persistent' : 'continuous' };
    });
    p.modelId = 'test-Dev';
    p.agentRoster = rows;
    const parse = text => {
      const parts = [{ t: 'text', v: text }];
      const error = prepareAgentMentions(parts, p);
      if (error) throw Error(error);
      const item = { parts, content: partsToContent(parts), refs: [], noBg: true };
      const issue = bindAgentRoster(p, item);
      if (issue) throw Error(issue);
      return item;
    };
    const calls = text => agentMentionCalls(parse(text), p).map(tc => {
      const a = JSON.parse(tc.function.arguments);
      return [a.name, a.task];
    });
    try {
      const single = calls('@Docs Documente.');
      const split = calls('@Docs Documente. @Dev Teste.');
      const shared = calls('@Docs @Dev Revisem.');
      // texto corrido com as pílulas do menu @ (como no uso real)
      const pill = n => ({ t: 'pill', kind: 'agent', name: n, id: 'model:test-' + n });
      const proseParts = [{ t: 'text', v: 'Vamos lá. usando ' }, pill('Docs'), { t: 'text', v: ' juntamente com ' }, pill('Dev'), { t: 'text', v: '. O ' }, pill('Docs'),
        { t: 'text', v: ' vai auxiliar no código. O ' }, pill('Dev'), { t: 'text', v: ' vai documentar. Faça um mecanismo de aljava realista.' }];
      const proseItem = { parts: proseParts, content: partsToContent(proseParts), refs: [], noBg: true };
      if (prepareAgentMentions(proseParts, p) || bindAgentRoster(p, proseItem)) throw Error('menções');
      const prose = agentMentionCalls(proseItem, p).map(tc => { const a = JSON.parse(tc.function.arguments); return [a.name, a.task]; }).sort((a, b) => a[0] === 'Docs' ? -1 : 1);
      rows[3].paused = true;
      const all = calls('@todos Revisem.');
      rows[3].paused = false;
      rows[1].source = rows[0].id;
      rows[2].source = rows[1].id; rows[2].after = true;
      rows[0].source = rows[1].id; rows[0].after = true;
      rows[3].source = rows[2].id; rows[3].after = true;
      const roles = [];
      S.settings.approval = 'never'; S.settings.bgTasks = false;
      api = async (path, body) => {
        if (path === '/api/jobs/start') throw Error('sem executor');
        if (path !== '/api/tools') return previous.api(path, body);
        return { tools: [{ type: 'function', function: { name: 'agent_spawn', parameters: {type:'object',properties:{}} } }],
          meta: { agent_spawn: { source: 'builtin', group: 'explore', mutating: false } } };
      };
      let asked = false;
      streamRaw = async (messages, tools, m) => {
        const system = messages.find(x => x.role === 'system')?.content || '';
        const role = system.match(/Sua função nesta conversa: role-(\w+)/)?.[1];
        if (role) roles.push(role);
        if (!asked && role === 'Dev' && tools?.some(t => t.function.name === 'agent_delegate')) {
          asked = true;
          m.tool_calls = [{ id: 'handoff1', type: 'function', function: { name: 'agent_delegate',
            arguments: JSON.stringify({ target: rows[1].id, task: 'Documente o menu.' }) } }];
        } else m.content = 'Relatório: concluído por ' + (role || 'principal');
        return {};
      };
      await submit(p, parse('Implementar menu'));
      const deadline = Date.now() + 12500;
      while (Date.now() < deadline && (running(p) || p.agents?.some(a => !a.delivered))) await new Promise(done => setTimeout(done, 100));
      const children = (p.agents || []).map(a => agentConv(a.id));
      const first = children[0];
      const repeated = requestHandoff(first, {target: rows[1].id, task: 'De novo'});
      const forbidden = requestHandoff(first, {target: rows[3].id, task: 'Outro'});
      const report = p.messages.find(m => m.handoffs?.length);
      rows[1].paused = true;
      return { single, split, shared, prose, all, asked, roles: [...new Set(roles)],
        blocked: [repeated.isError, forbidden.isError, pendingHandoffs(p, report).length],
        ids: children.map(c => c.agentOf.name), count: p.messages[0].agentFlow?.count,
        reports: p.messages.filter(m => m.agentReports).length, task: children[1]?.messages[0].content,
        errors: p.messages.filter(m => m.role === 'error').map(m => m.content) };
    } finally {
      api = previous.api; streamRaw = previous.streamRaw;
      S.settings.approval = previous.approval; S.settings.bgTasks = previous.bg;
      S.models.models.splice(-4); S.info.apis.splice(-4);
      for (const a of p.agents || []) a.delivered = true;
    }
  });
  assert.deepEqual(routing.single, [['Docs', 'Documente.']]);
  // com mais de uma parte, cada um recebe a mensagem inteira e a indicação da sua parte
  assert.equal(routing.split.length, 2);
  assert.match(routing.split[0][1], /^@Docs Documente\. @Dev Teste\.\n\n\(Você é @Docs nesta mensagem\. A sua parte: @Docs Documente\. Faça só a sua parte/);
  assert.match(routing.split[1][1], /^@Docs Documente\. @Dev Teste\.\n\n\(Você é @Dev nesta mensagem\. A sua parte: @Dev Teste\./);
  // texto corrido: ninguém recebe a frase cortada (os nomes e o pedido principal vão juntos)
  for (const [name, task] of routing.prose) {
    assert.match(task, /usando @Docs juntamente com @Dev/, name);
    assert.match(task, /Faça um mecanismo de aljava/, name);
  }
  assert.match(routing.prose[0][1], /A sua parte: O @Docs vai auxiliar no código\. Faça só/);
  assert.match(routing.prose[1][1], /A sua parte: O @Dev vai documentar\. Faça só/);
  assert.deepEqual(routing.shared, [['Docs', 'Revisem.'], ['Dev', 'Revisem.']]);
  assert.deepEqual(routing.all.map(x => x[0]), ['Dev', 'Docs', 'Review']);
  assert.deepEqual(routing.errors, []);
  assert.deepEqual(routing.ids, ['Dev', 'Docs', 'Review'], JSON.stringify(routing));
  assert.deepEqual(routing.roles, routing.ids);
  assert.deepEqual(routing.blocked, [true, true, 0]);
  assert.equal(routing.count, 2);
  assert.equal(routing.reports, 3);
  assert.match(routing.task, /Documente o menu\.[\s\S]*concluído por Dev/);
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
      child.agentOf = { ...child.agentOf, state: 'running', ts: Date.now() };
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
  const stages = await page.evaluate(() => {
    const c = { id: 'progress-demo', bg: { state: 'running' }, agentOf: { ts: Date.now() },
      messages: [{ role: 'tool', name: 'edit_file', status: 'running' }, { role: 'user', content: 'nova rodada' }] };
    const initial = agentActivity(c).text;
    BG.jobs.set(c.id, { state: 'running', progress: 'Conferindo a entrega' });
    try {
      const progress = agentActivity(c).text;
      c.messages.push({ role: 'tool', name: 'read_file', status: 'running' });
      const read = agentActivity(c).short;
      c.messages.at(-1).status = 'approval';
      return [initial, progress, read, agentActivity(c).asking];
    } finally { BG.jobs.delete(c.id); }
  });
  assert.deepEqual(stages, ['Aguardando resposta do modelo', 'Conferindo a entrega', 'Lendo', true]);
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
