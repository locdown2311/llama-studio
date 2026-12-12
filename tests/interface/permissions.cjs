const assert = require('node:assert/strict');

module.exports = async function permissions(page) {
  const checks = await page.evaluate(() => {
    const c = newConv();
    c.autoApprove = true;
    S.settings.tools = { ...S.settings.tools, shell:true };
    S.settings.trustedMcp = ['sample'];
    const info = { source:'builtin', group:'shell', mutating:true };
    const mcp = { source:'mcp', server:'sample', mutating:true };
    const bot = { id:'sample', name:'Demo', groups:['shell','browser'], approve:'none', rules:{ shell:'ask' } };
    S.bots = [bot];
    const b = { botId:bot.id };
    const decisions = [needsApproval(info,b), needsApproval(info,{...b,_dry:true}), needsApproval(info,c),
      needsApproval(mcp,{approval:'writes'}), needsApproval(mcp,{approval:'all'}),
      permissionDecision(mcp,{autoApprove:true,confirmChanges:['mcp:sample']}).explicit];
    bot.approve = 'all'; bot.rules.shell = 'auto';
    decisions.push(needsApproval(info,b));
    c.messages.push({role:'tool', status:'ok', name:'private-name', content:'private-output', server:'private-server',
      permission:{at:Date.now(), group:'shell', origin:'conversation'}});
    setView('procs');
    return decisions;
  });
  assert.deepEqual(checks,[true,false,false,false,true,true,false]);
  const panel = page.locator('#view-procs .permissions');
  await page.locator('#procs-seg [data-v="permissions"]').click({timeout:5000});
  await panel.waitFor({timeout:4000});
  assert.doesNotMatch(await panel.innerText(),/private-/);
  const rule = panel.locator('.proc-row').filter({hasText:'Executar comandos'}).first();
  await rule.getByText('Exigir confirmação').click({timeout:4000});
  await rule.getByText(/Confirmação obrigatória/).waitFor({timeout:3000});
  assert(await page.evaluate(()=>permissionDecision({source:'builtin',group:'shell',mutating:true},cur()).explicit));
  const denied = await page.evaluate(async () => {
    const c = cur(), old = window.auditCall;
    c.autoApprove = false;
    S.settings.auditor = true;
    window.auditCall = async () => ({approve:true});
    const root = {};
    try {
      const result = subGate('run_command', {command:'echo ok'}, {source:'builtin',group:'shell',mutating:true},
        {conv:c,signal:new AbortController().signal},root,'Demo');
      await Promise.resolve();
      const id = root.asks?.[0]?.id;
      if (!id) return false;
      S.approvals.get(id)('deny');
      S.approvals.delete(id);
      return !!(await result);
    } finally {
      S.settings.auditor = false;
      window.auditCall = old;
    }
  });
  assert(denied, 'confirmação explícita prevalece sobre a auditoria do subagente');
  await rule.getByText('Remover exceção').click();
  await page.getByRole('dialog').getByRole('button',{name:'Remover',exact:true}).click({timeout:3000});
  await rule.getByText('Exigir confirmação').waitFor({timeout:3000});
  assert.deepEqual(await page.evaluate(()=>cur().confirmChanges),[]);
  await panel.locator('select').selectOption('sample');
  await rule.getByText('Exigir confirmação').click({timeout:4000});
  assert(await page.evaluate(()=>S.bots[0].rules.shell === 'ask'));
  await panel.getByText('Pausar automações',{exact:true}).click();
  await panel.getByText('Retomar automações',{exact:true}).waitFor({timeout:3000});
  assert(await page.evaluate(()=>S.pauseAutomations && store.get('pauseAutomations')));
  await panel.getByText('Retomar automações',{exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Retomar',exact:true}).click({timeout:3000});
  await panel.getByText('Pausar automações',{exact:true}).waitFor({timeout:3000});
  assert.equal(await page.evaluate(()=>store.get('pauseAutomations')),false);
  await page.setViewportSize({width:320,height:700});
  assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  console.log('Permissões, precedência, revogação, pausa e histórico sem dados brutos: ok.');
};
