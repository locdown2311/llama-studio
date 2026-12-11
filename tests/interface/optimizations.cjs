'use strict';

const assert = require('node:assert/strict');

// node tests/interface/run.cjs --benchmark-optimizations
// Modelo e arquivos simulados. A duração mede o fluxo da interface, não a inferência.
module.exports = async function benchmark(page, backend) {
  const names = ['read_file', 'write_file', 'search_files', 'run_command'];
  const parameters = { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } } };
  backend.toolsReply = () => ({
    tools: names.map(name => ({ type: 'function', function: { name, description: name, parameters } })),
    meta: Object.fromEntries(names.map(name => [name, { source: 'builtin', mutating: ['write_file', 'run_command'].includes(name) }])),
    catalog: '',
  });
  let file, calls;
  backend.toolCallReply = req => {
    calls.push(req.name);
    if (req.name === 'write_file' || req.name === 'run_command') {
      file = 'new';
      return { content: 'ok' };
    }
    if (req.name === 'search_files') return { content: 'a.txt:1: old' };
    return { content: file };
  };
  const results = [];
  for (const scenario of ['read', 'write', 'command', 'separate', 'subagent']) {
    for (const mode of ['base', 'early', 'paste', 'both', 'quality']) {
      file = 'old';
      calls = [];
      const out = await page.evaluate(async ({ mode, scenario }) => {
        S.info.apis = [{ id: 'A', ready: true, model: 'modelo-a', name: 'API A', context: 128000 }];
        S.models.models = [{ id: 'api_A', model: 'remote:A', name: 'API A' }];
        Object.assign(S.settings, {
          approval: 'never', performanceProfile: mode === 'quality' ? 'quality' : 'balanced',
          advanced: true, specTools: ['early', 'both', 'quality'].includes(mode), pasteSpec: ['paste', 'both', 'quality'].includes(mode),
        });
        S.settings.tools.read = true;
        const c = newConv();
        c.modelId = 'api_A';
        renderChat();
        c.messages.push({ role: 'user', content: 'Atualize o arquivo e confira.', ts: Date.now() });
        const call = (name, args) => ({ id: name, type: 'function', function: { name, arguments: JSON.stringify(args) } });
        const write = call('write_file', { path: 'a.txt', content: 'new' });
        const read = call('read_file', { path: 'a.txt' });
        const mutation = ['command', 'subagent'].includes(scenario) ? call('run_command', { content: 'update' }) : write;
        const steps = [[call('search_files', { content: 'old' })]];
        if (scenario === 'read') steps.push([read]);
        else if (scenario === 'separate') steps.push([write], [read]);
        else steps.push([mutation, read]);
        const keep = { execTool, streamRaw, teamStep };
        const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
        execTool = async (...args) => {
          if (args[0] === 'read_file') await delay(60);
          return keep.execTool(...args);
        };
        let seen;
        streamRaw = async (msgs, tools, m) => {
          if (!tools?.length || !steps.length) {
            m.content = 'ok';
            if (tools?.length) seen = msgs.filter(x => x.role === 'tool').at(-1)?.content;
            return {};
          }
          m.tool_calls = steps.shift();
          await delay(180);
          return {};
        };
        const start = performance.now();
        try {
          if (scenario === 'subagent') {
            teamStep = (_, ...args) => streamRaw(...args);
            const ctx = { conv: c, groups: ['read', 'shell'], ws: 'C:/proj', signal: new AbortController().signal, ctxText: '', mcp: [] };
            await runExplorerInner({ task: 'Confira', cmd: true }, ctx, {}, null);
          } else await runAgent(c);
        } finally { Object.assign(window, keep); }
        return { ms: Math.round(performance.now() - start), seen, stats: c._pasteStats };
      }, { mode, scenario });
      const reads = calls.filter(n => n === 'read_file').length;
      const actual = out.seen?.split('\n')[0].replace(/^\[#\d+\] /, '');
      assert.equal(actual, scenario === 'read' ? 'old' : 'new', JSON.stringify({ scenario, mode, calls, out }));
      assert.equal(reads, scenario === 'read' || !['both', 'paste'].includes(mode) ? 1 : 2);
      if (scenario !== 'read') assert.equal(calls.at(-1), 'read_file');
      results.push({ scenario, mode, reads, ms: out.ms });
    }
  }
  console.table(results);
  await page.evaluate(() => {
    openSettings('economy');
    window.testRequests = [];
    streamApi = async (messages, tools, m) => {
      window.testRequests.push(messages);
      m.content = messages[0].content.match(/ID=[0-9a-f]+/g).join('\n');
    };
  });
  const profile = page.getByLabel('Perfil de desempenho', { exact: true });
  for (const mode of ['speed', 'balanced', 'quality']) {
    await profile.selectOption(mode, { timeout: 4000 });
    assert.equal(await page.evaluate(() => store.get('settings', {}).performanceProfile), mode);
  }
  await page.getByRole('button', { name: /Testar contexto A\/B/ }).click({ timeout: 4000 });
  const dialog = page.getByRole('dialog');
  await dialog.getByText('2/3', { exact: true }).last().waitFor({ timeout: 4000 });
  assert.equal(await dialog.getByText('3/3', { exact: true }).count(), 2);
  assert.deepEqual(await page.evaluate(() => window.testRequests.map(messages => messages.length)), [1, 1]);
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).last().click();

  const checks = await page.evaluate(async () => {
    const preserved = [];
    const c = cur();
    c.messages = Array.from({ length: 14 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'Mensagem ' + i }));
    c.messages[3] = { role: 'tool', content: 'x'.repeat(3000) };
    c.summary = 'anterior';
    const compact = () => maybeCompact(c, '', [], new AbortController().signal, true, { handoff: true });
    for (const finish of ['length', 'content_filter', undefined]) {
      let attempts = 0;
      streamApi = streamRaw = async (_, __, m) => {
        attempts++;
        Object.assign(m, { content: 'resumo parcial', finish });
      };
      try { await compact(); } catch {
        preserved.push(attempts === 2 && !c.compactCut && c.summary === 'anterior' && !c.messages[3].short);
      }
    }
    let tries = 0;
    streamApi = streamRaw = async (_, __, m) => Object.assign(m, ++tries === 1
      ? { content: 'parcial', finish: 'length' } : { content: 'Concluído.\n[END_SUMMARY]' });
    await compact();
    const pending = {
      ...c, compactCut: 0, compactHead: 0, summary: '',
      messages: [...c.messages, { role: 'user', content: 'pedido '.repeat(60000) }, { role: 'assistant', content: '', tool_calls: [] }],
    };
    streamApi = streamRaw = async (_, __, m) => Object.assign(m, { finish: 'stop', content: 'Histórico resumido.' });
    await maybeCompact(pending, '', [], new AbortController().signal, true);
    const code = Array.from({ length: 12 }, (_, i) => 'item ' + i + ' ' + 'const value = data;\n'.repeat(18)).join('');
    const profiles = ['balanced', 'speed', 'quality'].map(profile => {
      Object.assign(S.settings, { performanceProfile: profile, compactAt: 75 });
      const tools = Array.from({ length: 5 }, () => ({ role: 'tool', content: 'a'.repeat(3000) + 'FIM' }));
      const count = compactSubMsgs(tools);
      return [compactThreshold(), count, tools[0].content.endsWith('FIM'), specToolsOn(), pasteOn()];
    });
    return {
      pendingCut: pending.compactCut, preserved, tries, recovered: c.compactCut === 14 && c.summary.startsWith('Concluído.') && !c.summary.includes('END_SUMMARY'),
      repetition: [looping(code), looping('sem progresso '.repeat(300))], profiles,
      budgets: ['minimal', 'xhigh', 'max'].map(effort => subLocalThink({ think: 'on', effort }).reasoning_budget_tokens ?? null),
    };
  });
  assert.deepEqual(checks, {
    pendingCut: 14, preserved: [true, true, true], tries: 2, recovered: true, repetition: [false, true],
    profiles: [[75, 3, true, true, true], [60, 3, true, true, true], [75, 0, true, false, false]], budgets: [512, 16384, null],
  });
  console.log('Resumos, repetição, perfis e limites dos subagentes: ok.');
};
