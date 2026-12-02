/* llama studio - /spec: especificação antes do código. O modelo investiga o projeto (só lendo) e entrega um
   artefato com Requisitos (critérios de aceitação), Desenho e Tarefas (com dependências). Você revisa — pode pedir
   mudanças na conversa, que ele atualiza o artefato — e manda executar: nesta conversa ou como meta, com as tarefas
   viradas plano e as independentes em paralelo. */
'use strict';

function parseSpec(raw) {
  const m = String(raw || '').trim().match(/^\/(spec|especifica[cç][aã]o|especificar)(?:\s+([\s\S]*))?$/i);
  return m ? { text: (m[2] || '').trim() } : null;
}

function specItems(f) {
  if (f && !'spec'.startsWith(f) && !'especificar'.startsWith(f)) return [];
  return [{ kind: 'prompt', id: 'spec', name: L('Especificação antes do código'), desc: L('Requisitos, desenho e tarefas para você aprovar; depois executa'), prompt: { id: 'spec', title: 'spec', text: '/spec ' } }];
}

function specStart(conv, text) {
  conv.spec = { text, status: 'drafting', at: Date.now(), from: conv.messages.length };
  saveConvs();
  drawSpecBar();
  const msg = L('[Especificação] Antes de escrever código, escreva uma especificação para o pedido acima.') + '\n\n'
    + L('Investigue o projeto só lendo (não altere arquivos nem rode comandos que mudem algo). Entregue com a ferramenta artifact (kind markdown, título "Especificação: <assunto curto>") com três seções:') + '\n'
    + L('## Requisitos — o que precisa acontecer, em histórias curtas, cada uma com critérios de aceitação verificáveis (Dado / Quando / Então).') + '\n'
    + L('## Desenho — como vai ser feito: arquivos que mudam ou nascem, dados, decisões e alternativas descartadas (com o porquê). Um diagrama mermaid se ajudar.') + '\n'
    + L('## Tarefas — lista numerada de tarefas pequenas (cada uma cabe em poucos passos), com os arquivos envolvidos e, quando houver, "(depende de N)". Tarefas sem dependência entre si podem rodar em paralelo.') + '\n\n'
    + L('Na resposta, diga em 2 ou 3 frases o que propôs e o que precisa de decisão do usuário. Não comece a implementar.');
  // na conversa aparece só o pedido; as instruções vão junto para o modelo
  const shown = L('Especificação: {0}', text);
  return { content: shown, parts: [{ t: 'text', v: shown }], refs: [], spec: true, specNote: msg };
}

/** Fim de uma resposta: se ela entregou a especificação, guarda o artefato e mostra a faixa para executar. */
function specAfterTurn(conv) {
  const sp = conv.spec;
  if (!sp || (sp.status !== 'drafting' && sp.status !== 'ready')) return;
  for (let i = conv.messages.length - 1; i >= (sp.from || 0); i--) {
    const a = conv.messages[i]?.data?.artifact;
    if (conv.messages[i]?.role === 'tool' && a) { sp.artId = a.id; sp.title = a.title; sp.status = 'ready'; break; }
  }
  saveConvs();
  drawSpecBar();
}

async function specRun(conv, asGoal) {
  const sp = conv.spec;
  if (!sp?.artId) return;
  if (running(conv) || conv.bg) { toast(L('Espere esta resposta terminar.'), 'err'); return; }
  let d;
  try { d = await api(`/api/artifacts/get?id=${encodeURIComponent(sp.artId)}`); } catch (e) { toast(e.message, 'err'); return; }
  const how = L('Primeiro passe as Tarefas para update_todos (mesma numeração e ordem). Faça respeitando as dependências; tarefas independentes podem ir juntas no mesmo passo (chamadas em paralelo) ou, se forem grandes, com multi_explore com escrita. Marque cada tarefa ao concluir. Se precisar mudar o plano, atualize também o artefato da especificação. No fim, confira cada critério de aceitação e diga quais passaram e quais não.');
  const body = L('Especificação "{0}" (versão {1}):', d.meta.title, d.v) + '\n\n' + d.content;
  sp.status = 'running'; sp.runAt = Date.now(); saveConvs(); drawSpecBar();
  if (asGoal) {
    const item = goalStart(conv, { text: L('Implementar a especificação "{0}" até todos os critérios de aceitação passarem', d.meta.title), check: '', max: S.settings.goalMax ?? GOAL_MAX, here: false });
    await submit(conv, { ...item, specNote: how + '\n\n' + body });
    return;
  }
  const shown = L('Executar a especificação: {0}', d.meta.title);
  await submit(conv, { content: shown, parts: [{ t: 'text', v: shown }], refs: [], specNote: L('Execute a especificação abaixo.') + ' ' + how + '\n\n' + body });
}

/** A faixa acima da caixa de mensagem: escrevendo / pronta para executar. */
function drawSpecBar() {
  let bar = $('#specbar');
  const c = cur();
  const sp = c?.spec;
  const show = sp && (sp.status === 'drafting' || sp.status === 'ready');
  if (!show) { bar?.remove(); return; }
  if (!bar) { bar = h('div.bgbar.specbar#specbar'); $('.composer-wrap')?.prepend(bar); }
  bar.innerHTML = '';
  if (sp.status === 'drafting') {
    bar.append(ic('fileText'), h('span.bg-text', { title: sp.text }, (running(c) || c.bg ? L('Escrevendo a especificação') : L('Especificação: a resposta não trouxe o artefato. Peça de novo ou continue a conversa.')) + (cleanUI() ? '' : ' · ' + sp.text)), h('span.spacer'),
      h('button.btn.sm', { type: 'button', onclick: () => { c.spec = null; saveConvs(); drawSpecBar(); } }, L('Descartar')));
    return;
  }
  bar.append(ic('fileText'), h('span.bg-text', { title: sp.title }, L('Especificação pronta')), h('span.spacer'),
    h('button.btn.sm', { type: 'button', onclick: () => openArtifact(sp.artId) }, L('Revisar')),
    h('button.btn.sm', { type: 'button', title: L('Peça mudanças na conversa antes, se quiser: o modelo atualiza o artefato'), onclick: () => specRun(c, false) }, L('Executar aqui')),
    h('button.btn.sm.primary', { type: 'button', title: L('Em segundo plano, em rodadas, até os critérios de aceitação passarem'), onclick: () => specRun(c, true) }, L('Executar como meta')),
    h('button.icon-btn.sm', { type: 'button', title: L('Descartar'), 'aria-label': L('Descartar'), html: svg('x'), onclick: () => { c.spec = null; saveConvs(); drawSpecBar(); } }));
}
