const assert = require('node:assert/strict');

module.exports = async function routing(page) {
  const selections = [], prompts = [], toggles = [];
  page.on('request', req => {
    const path = new URL(req.url()).pathname;
    if (path === '/api/tools') selections.push(req.postDataJSON());
    if (path === '/api/mcp/toggle') toggles.push(req.postDataJSON());
    if (path === '/v1/chat/completions') prompts.push(req.postDataJSON());
  });
  await page.evaluate(() => {
    newConv();
    S.skills = [{id:'rev',name:'Revisão de código',triggers:['revisar PR'],description:'Inspeção de mudanças'}];
    S.mcp = ['github','google-drive','arquivado'].map(name => ({
      name,status:name === 'arquivado' ? 'disabled' : 'connected',tools:[],
    }));
    S.settings.autoLevel = 'equilibrado';
    S.settings.autoRoute = true;
    S.settings.routeModel = '';
    renderChat();
  });
  async function ask(text) {
    const from = prompts.length;
    await page.evaluate(async t => { S.health.status = 'ok'; setEditorText(t); await send(); }, text);
    await page.waitForFunction(() => !running(cur()) && cur().messages.at(-1)?.role === 'assistant');
    const payload = prompts.slice(from).find(p => p.messages.at(-1)?.content?.startsWith(text));
    assert.ok(payload, text);
    return payload.messages.filter(m => m.role === 'user').map(m => m.content);
  }
  const first = await ask('Quero revisar PR 25 no GitHub');
  assert.match(first[0], /Conector:github/);
  assert.deepEqual(selections.at(-1).skills,['rev']);
  assert.deepEqual(selections.at(-1).mcp,['github']);
  const chip = page.locator('#messages .auto-chip').first();
  await chip.locator('summary').tap();
  assert.match(await chip.innerText(), /Revisão de código/);
  assert.match(await chip.innerText(), /Nome ou apelido/);
  assert.ok(await chip.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth));
  const second = await ask('Qual a capital da Itália?');
  assert.deepEqual(selections.at(-1).skills,[]);
  assert.deepEqual(selections.at(-1).mcp,[]);
  assert.doesNotMatch(second.join(' '), /Conector:github|Habilidade:Revisão/);
  await chip.getByRole('button',{name:'Desfazer'}).tap();
  await chip.waitFor({state:'detached'});
  await page.evaluate(() => { S.sel.mcp = ['github']; });
  const third = await ask('Não use o GitHub nem arquivado');
  assert.deepEqual(selections.at(-1).mcp,[]);
  assert.doesNotMatch(third.join(' '), /Conector:github/);
  await ask('Consulte arquivado');
  assert.deepEqual(selections.at(-1).mcp,['github']);
  assert.deepEqual(toggles,[]);
  // A correção enviada durante o trabalho deve substituir os recursos no passo seguinte.
  const queue = await page.evaluate(async () => {
    S.sel.mcp = [];
    const c = newConv();
    const original = {streamRaw,api};
    const turns = [];
    try {
      window.api = async (path, data, ...rest) => {
        if (path === '/api/tools') {
          turns.push({mcp:[...data.mcp], skills:[...data.skills]});
          return {tools:[{type:'function',function:{name:'todo',parameters:{type:'object',properties:{}}}}],
            meta:{todo:{source:'builtin',group:'todo',mutating:false}}};
        }
        return original.api(path,data,...rest);
      };
      let once = false;
      window.streamRaw = async (messages,tools,out) => {
        if (tools.length && !once) {
          once = true;
          c.queue = [{now:true,content:'Use Google Drive sem GitHub',parts:[],refs:[]}];
          out.tool_calls = [{id:'route-t1',type:'function',function:{name:'todo',arguments:'{"items":[]}'}}];
          out.finish = 'tool_calls';
        } else { out.content = 'Concluído'; out.finish = 'stop'; }
      };
      const m = {role:'user',content:'Revise o PR no GitHub'};
      c.messages.push(m);
      await autoRoute(c,m);
      S.health.status = 'ok';
      await runAgent(c);
      return turns;
    } finally { Object.assign(window,original); }
  });
  assert.deepEqual(queue[0],{mcp:['github'],skills:['rev']});
  assert.deepEqual(queue.at(-1),{mcp:['google-drive'],skills:[]});
  const results = await page.evaluate(async () => {
    S.sel.mcp = [];
    S.settings.routeModel = 'local';
    const original = streamRaw;
    let answer, calls = 0, leaked = false;
    window.streamRaw = async (messages, tools, out, ...rest) => {
      if (!messages[0]?.content?.startsWith('Match the request')) return original(messages,tools,out,...rest);
      calls++;
      if (JSON.stringify(messages).includes('private-path')) leaked = true;
      if (tools.length || messages.length !== 2) throw Error('unexpected input');
      if (answer === 'timeout') return new Promise(resolve => setTimeout(resolve, 5000));
      out.content = answer;
    };
    const result = [];
    try {
      for (answer of ['[1]', '[99]', 'não é JSON', '[0,1,2]', '["0"]', 'timeout']) {
        const m = {role:'user',content:'Preciso organizar o acervo private-path',parts:[{t:'text',v:'Preciso organizar o acervo'},{kind:'file',name:'dados',path:'private-path'}]};
        const c = {messages:[m]};
        await autoRoute(c,m);
        await semanticRoute(c,m,new AbortController().signal);
        result.push(currentRoute(c).mcp);
      }
      const msg = {role:'user',content:'Use o GitHub'};
      const c = {messages:[msg]};
      await autoRoute(c,msg);
      c.autoLevel = 'desligado';
      result.push(currentRoute(c).mcp);
      const next = {role:'user',content:'Não use o GitHub',steer:true};
      c.messages.push(next);
      await autoRoute(c,next);
      enableTools({conv:c},{mcp:['github']});
      result.push(currentRoute(c).mcp);
      return {result,calls,leaked};
    } finally { window.streamRaw = original; }
  });
  assert.deepEqual(results,{result:[['google-drive'],[],[],[],[],[],[],[]],calls:6,leaked:false});
  await page.evaluate(() => openSettings('auto'));
  const select = page.getByRole('combobox',{name:'Classificação semântica', exact:true});
  for (const [width,theme] of [[320,'light'],[1366,'dark']]) {
    await page.setViewportSize({width,height:800});
    await page.evaluate(value => { S.settings.theme = value; applyTheme(); }, theme);
    await select.scrollIntoViewIfNeeded();
    const layout = await select.evaluate(el => {
      const field = el.closest('.field');
      const label = el.labels[0].getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return { fits: field.scrollWidth <= field.clientWidth + 1 && box.right <= innerWidth,
        inline: box.left >= label.right, rounded: parseFloat(getComputedStyle(el).borderRadius) > 0 };
    });
    assert.deepEqual(layout,{fits:true,inline:width > 320,rounded:true},theme);
  }
  await select.selectOption('');
  assert.equal(await page.evaluate(() => S.settings.routeModel),'');
  console.log('Roteamento por pedido, indicador a 320 px, escolhas manuais, negativas e classificação opcional: ok.');
};
