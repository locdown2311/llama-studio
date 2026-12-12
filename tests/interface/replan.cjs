const assert = require('node:assert/strict');

module.exports = async function replan(page) {
  await page.setViewportSize({width: 1280, height: 800});
  const preview = await page.evaluate(() => {
    const c = newConv();
    const now = Date.now();
    c.messages.push({role:'user',content:'Atualize o painel'});
    c.goal = {text:'Atualize o painel',at:now-5000,endedAt:now,status:'paused',max:4,round:1,log:[]};
    const task = (id,status,deps=[]) => ({id,title:id,role:'pesquisar',detail:id,files:[],deps,status,tries:1});
    c.coord = {text:c.goal.text, at:c.goal.at, endedAt:now, status:'done',mail:[],tasks:[
      task('publicar','bloqueada',['testar']), task('testar','bloqueada',['corrigir']),
      {...task('corrigir','falhou',['base']),why:'Serviço indisponível'},
      {...task('base','feita'),report:'entregue'}, task('outra','fila'),task('cancelada','cancelada'),
      task('incompleta','bloqueada',['cancelada']),task('ciclo','bloqueada',['ciclo']),
      task('ausente','bloqueada',['externa'])
    ]};
    S.coordSel = c.id;
    setView('coord');
    return teamReplanPreview(c).retry.map(t=>t.id);
  });
  assert.deepEqual(preview,['corrigir','testar','publicar']);
  const open = page.locator('#view-coord .coord-acts').getByText('Replanejar',{exact:true});
  const dialog = page.getByRole('dialog',{name:'Replanejar'});
  const apply = dialog.getByText('Aplicar plano',{exact:true});
  await open.click({timeout:4000});
  await page.setViewportSize({width:320,height:740});
  assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth+1));
  await dialog.getByText('Cancelar',{exact:true}).click();
  await dialog.waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>coordFind(cur(),'corrigir').status),'falhou');
  await page.setViewportSize({width:1280,height:800});
  await open.click();
  await page.evaluate(()=>{ cur().goal.tokens = 1; cur().messages.push({role:'assistant',content:'ok',usage:{total_tokens:2}}); });
  await apply.click();
  await dialog.getByRole('alert').waitFor({timeout:2500});
  await page.evaluate(()=>{ cur().goal.tokens=0; coordFind(cur(),'corrigir').why='Falha nova'; });
  await apply.click();
  await dialog.getByText(/O plano mudou/).waitFor({timeout:2500});
  await dialog.getByText('Cancelar',{exact:true}).click();
  await dialog.waitFor({state:'detached'});
  await open.click();
  await dialog.locator('textarea').fill('Use outra fonte');
  await apply.click();
  await dialog.waitFor({state:'detached',timeout:3000});
  const result = await page.evaluate(()=>{
    const c = cur();
    coordPlan(c,{remove:['base'],tasks:[{id:'base',detail:'refazer'}]});
    const result = {states:c.coord.tasks.map(t=>t.status), report:coordFind(c,'base').report,
      idle:!running(c) && c.goal.status==='paused', note:coordNote(c)};
    coordFind(c,'corrigir').status='falhou';
    c.coord.replans.push(c.coord.replans[0]);
    result.limited = teamReplanPreview(c).retry.length;
    return result;
  });
  assert.deepEqual(result.states,['fila','fila','fila','feita','fila','cancelada','bloqueada','bloqueada','bloqueada']);
  assert.equal(result.report,'entregue');
  assert(result.idle && result.note.includes('Use outra fonte'));
  assert.equal(result.limited,0);
  await page.evaluate(()=>{
    const c=newConv();
    c.messages.push({role:'user',content:'Pesquisa'});
    c.orch={status:'paused',text:'Pesquisa',at:Date.now(),agentLimit:3,spawned:1,events:[],
      board:[{id:'a',status:'done',title:'Dados'},{id:'b',status:'blocked',title:'Análise',deps:['a']}],
      ledger:{facts:[],guesses:[],plan:[{id:'1',text:'Resumo',status:'failed',agent:'antigo'},{id:'2',text:'Pesquisa',status:'done'}]}};
    window.teamApi=async (team,op,args)=>{
      if (op!=='replan'||args.ids.join()!=='b') throw new Error('Operação inesperada');
      return {tasks:args.expected.map(t=>t.id==='b'?{...t,status:'open'}:t)};
    };
    S.coordSel=c.id;
    renderCoordPage();
  });
  await open.click({timeout:4000});
  await apply.click();
  await dialog.waitFor({state:'detached',timeout:3000});
  assert(await page.evaluate(()=>{
    const c=cur(), o=c.orch;
    const ready=o.ledger.plan[0].status==='pending' && !o.ledger.plan[0].agent;
    orchLedger({plan:[{id:'2',text:'substituir',status:'pending'}]},{conv:c});
    o.spawned=3;
    return ready && o.status==='paused' && o.board[1].status==='open' && o.ledger.plan[0].status==='pending' && o.ledger.plan[1].status==='done' && o.ledger.plan[1].text==='Pesquisa' && !!replanLimit(c);
  }));
  console.log('Replanejamento, dependências, preservação, limites, alterações concorrentes e cancelamento: ok.');
};
