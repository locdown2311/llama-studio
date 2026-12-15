/* llama studio - ferramentas internas (execute_code, explorar, histórico...) */
'use strict';

/* ============================================================ ferramentas internas */
let TOOL_INFO;
localizeData(() => {
  TOOL_INFO = {
    web: { sec: L('Busca'), title: L('Pesquisar na web'), short: L('pesquisa'), desc: L('Pesquisa e lê páginas pelo servidor, sem abrir navegador; os links aparecem na conversa.') },
    browser: { sec: L('Navegador'), title: L('Controlar o navegador'), short: 'navegador', desc: L('Abrir sites, ler páginas, clicar e preencher no navegador interno da conversa. Para sites com login ou que dependem de JavaScript.') },
    computer: { sec: L('Computador'), title: L('Controlar o computador'), short: 'computador', desc: L('Abrir programas, ver janelas e elementos da tela, clicar, digitar e atalhos. Pede permissão, a não ser que você libere em Limites.') },
    read: { sec: L('Arquivos'), title: L('Ler arquivos'), short: 'ler', desc: L('Listar pastas, ler e procurar arquivos.') },
    edit: { sec: L('Arquivos'), title: L('Editar arquivos'), short: 'editar', desc: L('Trocar trechos de arquivos existentes.') },
    write: { sec: L('Arquivos'), title: L('Escrever arquivos'), short: 'escrever', desc: L('Criar arquivos e pastas.') },
    shell: { sec: L('Shell'), title: L('Executar comandos'), short: 'comandos', desc: L('Rodar comandos no PowerShell dentro da pasta de trabalho.') },
    code: { sec: L('Shell'), title: L('Executar código de ferramentas'), short: L('código'), desc: L('JavaScript que chama várias ferramentas e combina os resultados.') },
    history: { sec: L('Busca'), title: L('Lembrar conversas'), short: L('histórico'), desc: L('Procurar no histórico desta e das outras conversas.') },
    toolsearch: { sec: L('Busca'), title: L('Buscar ferramentas'), short: L('buscar ferramentas'), desc: L('Achar e ativar ferramentas de conectores sob demanda.') },
    ask: { sec: L('Planejamento'), title: L('Perguntar com sugestões'), short: L('perguntas'), desc: L('Quando houver uma escolha sua (abordagem, escopo, formato), o modelo pergunta com opções prontas antes de seguir. Você toca numa ou escreve outra.') },
    todo: { sec: L('Planejamento'), title: L('Lista de tarefas'), short: 'tarefas', desc: L('O modelo escreve um plano e vai marcando cada passo; você acompanha acima da caixa de texto.') },
    notebook: { sec: L('Planejamento'), title: L('Caderno de investigação'), short: 'caderno', desc: L('O modelo registra achados (endereços, funções, hipóteses) num caderno do projeto e consulta antes de repetir trabalho.') },
    interface: { sec: L('Interface'), title: L('Personalizar a interface'), short: 'interface', desc: L('Temas, cores, fontes e layout do studio, pedidos ao modelo.') },
    video: { sec: L('Vídeo'), title: L('Edição de vídeo'), short: L('vídeo'), desc: L('Só nas conversas de um projeto de vídeo: editar gravações (cortes, layouts, legendas), ver quadros, gerar legendas e criar cenas animadas em equipe.') },
    peers: { sec: L('Planejamento'), title: L('Conversar com as outras conversas do projeto'), short: L('outras conversas'), desc: L('Nas conversas de um projeto: listar as outras e mandar um pedido para uma delas, que responde com o contexto dela (até 10 min de espera).') },
    artifact: { sec: L('Planejamento'), title: L('Artefatos'), short: L('artefatos'), desc: L('Páginas, documentos, diagramas e códigos num painel ao lado da conversa, com versões (página Artefatos).') },
    schedule: { sec: L('Planejamento'), title: L('Agendar tarefas'), short: L('agendar'), desc: L('Criar, listar e apagar tarefas que rodam sozinhas num horário (ex.: "todo dia às 8h, me mande um resumo das notícias").') },
    memory: { sec: L('Planejamento'), title: L('Memória'), short: L('memória'), desc: L('Guardar e esquecer fatos sobre você e o projeto entre conversas (Configurações → Memória).') },
    kb: { sec: L('Busca'), title: L('Base de conhecimento do projeto'), short: L('base de conhecimento'), desc: L('Liga em cada projeto (Configurar projeto): o modelo procura nos documentos escolhidos.') },
    email: { sec: L('Busca'), title: L('Email'), short: 'email', desc: L('Listar, ler, marcar e criar rascunhos nas contas de email ligadas em Robôs › Contas de email. Nunca envia: as respostas ficam nos Rascunhos.') },
    image: { sec: L('Busca'), title: L('Imagens'), short: L('imagens'), desc: L('Editar imagens no PC (cortar, redimensionar, texto, cores, converter) e gerar com IA (imagens e vídeos com o Cosmos3 Nano da NVIDIA, ou imagens com Alibaba e OpenAI, que também editam).') },
    monitor: { sec: L('Busca'), title: L('Estado do PC'), short: 'pc', desc: L('Ver CPU, memória, discos e os programas que mais gastam, com aviso de janela travada.') },
    explore: { sec: L('Subagentes'), title: L('Subagentes exploradores'), short: 'exploradores', desc: L('Investigação com contexto próprio, vários em paralelo. Com a escrita ligada, também criam e editam os arquivos que o modelo der a cada um.') },
  };
});
function enabledGroups() { return TOOL_GROUPS.filter((g) => S.settings.tools[g]); }

/** Liga grupos, conectores e habilidades que estavam desligados nesta conversa (ferramenta enable_tools).
   É a saída quando os recursos automáticos erram para menos: o modelo pede o que precisa. */
function enableTools(tctx, args) {
  const conv = tctx.conv;
  if (!conv) return { content: L('Sem conversa para ligar ferramentas.'), isError: true };
  const list = (v) => (Array.isArray(v) ? v : String(v || '').split(/[\s,]+/)).map((x) => String(x).trim()).filter(Boolean);
  const auto = currentRoute(conv);
  const allowed = (k, id) => tctx.manual || !auto.deny[k]?.includes(id);
  const groups = list(args.groups).filter(g => TOOL_GROUPS.includes(g) && allowed('groups',g) && (tctx.manual || S.settings.tools[g] !== false));
  const mcp = list(args.mcp).filter(n => allowed('mcp',n) && S.mcp.some(s => s.name === n && s.status === 'connected' && routeEligible(s)));
  const skills = list(args.skills).filter(id => allowed('skills',id) && S.skills.some(s => s.id === id && !s.disabled && s.enabled !== false));
  const haveG = new Set([...enabledGroups(), ...(auto.groups || [])]);
  const haveM = new Set([...activeSel(conv).mcp, ...(auto.mcp || [])]);
  const haveS = new Set([...activeSel(conv).skills, ...(auto.skills || [])]);
  const added = { groups: [], mcp: [], skills: [], profiles: [], eager: [], block: [] };
  for (const g of groups) if (!haveG.has(g)) { auto.groups.push(g); added.groups.push(g); }
  // grupo já ligado, mas com ferramentas guardadas por falta de uso neste projeto: voltam agora
  const back = (conv.pruned || []).filter((n) => groups.includes(conv.prunedGroups?.[n]));
  if (back.length) { conv.pruned = conv.pruned.filter((n) => !back.includes(n)); pruneUsed(conv, back); }
  for (const n of mcp) if (!haveM.has(n)) { auto.mcp.push(n); added.mcp.push(n); }
  for (const id of skills) if (!haveS.has(id)) { auto.skills.push(id); added.skills.push(id); }
  const msg = routeMessage(conv);
  if (tctx.manual) {
    conv.auto ||= {groups:[],mcp:[],skills:[]};
    for (const k of ['groups','mcp','skills']) conv.auto[k] = [...new Set([...(conv.auto[k] || []), ...added[k]])];
  } else if (msg) {
    msg.requested ||= {};
    for (const k of ['groups','mcp','skills']) msg.requested[k] = [...new Set([...(msg.requested[k] || []), ...added[k]])];
  }
  saveConvs();
  const names = [
    ...added.groups.map((g) => TOOL_INFO[g]?.short || TOOL_INFO[g]?.title || g),
    ...added.mcp,
    ...added.skills.map((id) => S.skills.find((s) => s.id === id)?.name || id),
  ];
  names.push(...back);
  if (!names.length) {
    const off = TOOL_GROUPS.filter((g) => !haveG.has(g));
    return { content: L('Já estava tudo ligado (ou o nome não existe). Grupos ainda desligados: {0}.', off.join(', ') || L('nenhum')), isError: false };
  }
  return { content: L('Ligado para os próximos passos: {0}.', names.join(', ')), isError: false };
}

/** A nota do prompt com os grupos desligados: o modelo sabe o que pode ligar com enable_tools. */
function offGroupsNote(groups, conv) {
  const blocked = currentRoute(conv).block;
  const off = TOOL_GROUPS.filter((g) => S.settings.tools[g] !== false && !blocked.includes(g) && !groups.includes(g) && g !== 'interface' && g !== 'video' && !(g === 'ask' && conv?.noAsk));
  if (!off.length) return '';
  return L('(Ferramentas desligadas nesta conversa: {0}. Se a tarefa precisar de uma delas, chame enable_tools com groups=[...] antes de usar.)', off.join(', '));
}
/** O modelo da conversa enxerga? (a conversa importa: com várias respondendo ao mesmo tempo, cada uma tem o seu) */
function visionOn(conv) {
  if (S.settings.vision === 'on') return true;
  if (S.settings.vision !== 'auto') return false;
  // conversa numa API externa: vale a marca "Aceita imagens" do provedor
  const ma = typeof mainApiForChat === 'function' ? mainApiForChat(conv === undefined ? cur() : conv) : null;
  return ma ? ma.vision === true : !!S.vision;
}

/** Executa uma ferramenta: as da interface aqui, as outras no servidor. */
const FILE_MUT = new Set(['write_file', 'edit_file', 'create_directory', 'apply_edit']);
/** Ferramentas só de leitura que podem rodar ao mesmo tempo (no agente e nos exploradores). */
const PARALLEL_READS = new Set(['read_file', 'list_directory', 'search_files', 'read_skill_file', 'recall_history', 'web_search', 'web_fetch']);

/** Desfaz as alterações de arquivo das mensagens de ferramenta dadas (da mais nova para a mais antiga). */
async function undoTools(conv, tmsgs) {
  const ids = []; const owners = [];
  for (const m of [...tmsgs].reverse()) {
    if (!m.cps?.length || m.undone) continue;
    ids.push(...[...m.cps].reverse()); owners.push(m);
  }
  if (!ids.length) return { done: [], errors: [] };
  const r = await api('/api/checkpoints/undo', { conv: conv.id, ids });
  const failed = new Set(r.errors.map((e) => e.id));
  for (const m of owners) if (!m.cps.some((c) => failed.has(c))) m.undone = true;
  saveConvs();
  if (wsOf(conv) === S.ws.path) refreshTree();
  return r;
}

/** Até onde a conversa já leu o arquivo (trechos "[linhas A-B de N]" dos resultados), a partir da linha 1. */
function readCoverage(conv, path, self) {
  const cut = conv.compactCut || 0; const want = normP(path);
  const calls = new Map();
  for (const m of conv.messages) if (m.role === 'assistant') for (const tc of m.tool_calls || []) calls.set(tc.id, tc);
  const spans = []; let total = 0;
  conv.messages.forEach((m, i) => {
    if (i < cut || m === self || m.role !== 'tool' || m.status !== 'ok') return;
    const tc = calls.get(m.tool_call_id); if (tc?.function?.name !== 'read_file') return;
    const a = parseArgs(tc.function.arguments) || {}; if (normP(a.path || '') !== want) return;
    const hm = /\[(?:linhas|lines) (\d+)-(\d+) (?:de|of) (\d+)/.exec(String(m.content).slice(0, 400));
    if (hm) { spans.push([+hm[1], +hm[2]]); total = +hm[3]; }
    const om = /^\[(\d+) (?:linhas|lines), /.exec(String(m.content)); if (om) total = total || +om[1];
  });
  let next = 1;
  for (const [a, b] of spans.sort((x, y) => x[0] - y[0])) if (a <= next && b >= next) next = b + 1;
  return { next, total };
}

/** Esta conversa já recebeu o sumário desse arquivo (read_file sem trecho de um arquivo grande)? */
function outlineGiven(conv, path, self) {
  const cut = conv.compactCut || 0; const want = normP(path);
  const calls = new Map();
  for (const m of conv.messages) if (m.role === 'assistant') for (const tc of m.tool_calls || []) calls.set(tc.id, tc);
  return conv.messages.some((m, i) => {
    if (i < cut || m === self || m.role !== 'tool' || m.status !== 'ok' || !/^\[\d+ (?:linhas|lines), .*(?:Sumário|Outline)/.test(String(m.content))) return false;
    const a = parseArgs(calls.get(m.tool_call_id)?.function?.arguments) || {};
    return a.offset == null && a.limit == null && normP(a.path || '') === want;
  });
}

async function execTool(name, args, info, tctx, tmsg) {
  try {
    if (!agentToolAllowed(tctx.conv, name, info)) return { isError: true, content: L('O perfil Assistente permite somente leitura e sugestões.') };
    const deny = tctx.conv && routeMessage(tctx.conv)?.routeDeny;
    if (excludedTool(deny, name, info, args)) {
      return { content: L('Recurso excluído neste pedido.'), isError: true };
    }
    // teste de robô: o que muda algo não executa; devolve uma simulação para ele seguir
    if (tctx.conv?._dry && (info?.mutating || name === 'bot_send' || name.startsWith('email_') && name !== 'email_list' && name !== 'email_read')) {
      return { content: L('[TESTE: {0} NÃO foi executado de verdade. Argumentos: {1}. Siga como se tivesse dado certo.]', name, clipText(JSON.stringify(Object.fromEntries(Object.entries(args || {}).filter(([k]) => !k.startsWith('_')))), 600)), isError: false };
    }
    if (['write_file', 'edit_file', 'create_directory', 'apply_edit'].includes(name) && args?.path && tctx.conv) {
      const why = busyBlock(tctx.conv, tmsg?.tool_call_id, joinPath(tctx.ws, args.path));
      if (why) return { content: why, isError: true };
    }
    // sumário já entregue e o modelo pede o arquivo inteiro de novo: em vez de repetir o sumário,
    // entrega o próximo trecho que ele ainda não leu (ou avisa que já leu tudo)
    if (name === 'read_file' && args?.path && args.offset == null && args.limit == null && tctx.conv && outlineGiven(tctx.conv, args.path, tmsg)) {
      const { next, total } = readCoverage(tctx.conv, args.path, tmsg);
      if (total && next > total) return { content: L('[Você já leu este arquivo inteiro nesta conversa (linhas 1-{0}); o conteúdo está mais acima. Use o que já tem, ou leia de novo só um trecho com offset/limit se ele mudou.]', total), isError: false };
      const r = await api('/api/tools/call', { name, arguments: { ...args, offset: next, limit: 600 }, allow: allowOf(tctx), ws: tctx.ws }, { signal: tctx.signal });
      return { ...r, content: L('[O sumário deste arquivo já está mais acima. Seguem as linhas a partir da {0}, que você ainda não leu; continue com offset para o resto.]\n', next) + r.content };
    }
    if (name === 'execute_code') return await runCode(args?.code ?? '', tctx, tmsg);
    if (name === 'list_workflows') return await listWorkflows();
    if (name === 'run_workflow') return await runWorkflow(args || {}, tctx, tmsg);
    if (name === 'save_workflow') return await saveWorkflow(args || {});
    if (name === 'list_plugins') return await listPlugins();
    if (name === 'enable_tools') return enableTools(tctx, args || {});
    if (name === 'apply_edit') return await runApplyEdit(args || {}, tctx, tmsg);
    if (name === 'video_scenes') return await runVideoScenes(args || {}, tctx, tmsg);
    if (name === 'video_look') return await runVideoLook(args || {}, tctx, tmsg);
    if (name === 'analyze_image') return await runAnalyzeImage(args || {}, tctx, tmsg);
    if (name === 'video_check') return await runVideoCheck(args || {}, tctx, tmsg);
    if (name === 'video_edit') return await runVideoEdit(args || {}, tctx, tmsg);
    if (name === 'video_find') return await runVideoFind(args || {}, tctx, tmsg);
    if (name === 'video_peaks') return await runVideoPeaks(args || {}, tctx, tmsg);
    if (name === 'video_thumbnail') return await runVideoThumbnail(args || {}, tctx, tmsg);
    if (name === 'video_captions') return await runVideoCaptions(args || {}, tctx, tmsg);
    if (name === 'recall_history') return recallHistory(args || {}, tctx.conv);
    if (name === 'update_todos') return await updateTodos(tctx.conv, args, tctx.signal);
    if (name === 'forget') return forgetResults(tctx.conv, args);
    if (name === 'coord_plan') return coordPlan(tctx.conv, args || {});
    if (name === 'coord_run') return await coordRun(args || {}, tctx, tmsg);
    if (name === 'orch_ledger') return orchLedger(args || {}, tctx);
    if (name === 'orch_tasks') return await orchTasks(args || {}, tctx);
    if (name === 'team_board') return await teamBoard(args || {}, tctx);
    if (name === 'agent_handoff') return await agentHandoff(args || {}, tctx);
    if (TEAM_TOOL_NAMES.has(name) && tctx.conv?.agentOf?.team) return await teamTool(name, args || {}, tctx);
    if (name === 'orch_finish') return await orchFinish(args || {}, tctx);
    if (name === 'ask_user') return await askUser(tctx, tmsg, args);
    if (name === 'memory') return runMemory(tctx, args || {});
    if (name === 'schedule') return runScheduleTool(tctx, args || {});
    if (name === 'bot_memory') return runBotMemory(tctx, args || {});
    if (name === 'bot_ask') return await runBotAsk(tctx, args || {});
    if (name === 'bot_send') return runBotSend(tctx, args || {});
    if (name === 'bots_report') return runBotsReport(tctx, args || {});
    if (name === 'bot_wake') return await runBotWake(tctx, args || {});
    if (name === 'agent_delegate') {
      if (!tctx.groups?.includes('explore')) return agentErr('Delegação indisponível ou repetida. Conclua sua etapa sem tentar novamente.');
      return requestHandoff(tctx.conv, args);
    }
    if (tctx.reportOnly && (name === 'agent_send' || name === 'agent_spawn'))
      return agentErr('Delegação indisponível ou repetida. Conclua sua etapa sem tentar novamente.');
    if (name === 'agent_spawn') return await runAgentSpawn(tctx, args || {}, tmsg);
    if (name === 'agent_wait') return await runAgentWait(tctx, args || {}, tmsg);
    if (name === 'agent_send') return await runAgentSend(tctx, args || {}, tmsg);
    if (name === 'agent_stop') return await runAgentStop(tctx, args || {}, tmsg);
    if (name === 'agent_list') return await runAgentList(tctx);
    if (name === 'bot_propose') return runBotPropose(tctx, args || {});
    if (name === 'search_knowledge') return await runSearchKnowledge(tctx, args || {});
    if (name === 'list_chats') return runListChats(tctx);
    if (name === 'send_to_chat') return await runSendToChat(tctx, tmsg, args || {});
    if (name === 'restore_tools') return restoreTools(tctx.conv, args);
    if (name === 'notebook') return await notebookTool(tctx.conv, args);
    if (name === 'search_tools') {
      const names = Array.isArray(args?.names) ? args.names : typeof args?.names === 'string' ? args.names.split(/[\s,]+/).filter(Boolean) : [];
      if (!names.length && !String(args?.query || '').trim()) return { content: L('Passe query (palavras-chave) para procurar, ou names para carregar.'), isError: true };
      const r = await api('/api/tools/search', { query: names.length ? '' : args?.query || '', names });
      if (deny?.mcp?.length) r.tools = r.tools.filter(t => !deny.mcp.includes(t.server));
      if (!r.tools.length) return { content: L('Nenhuma ferramenta encontrada para essa busca.'), isError: false };
      // a busca só mostra; carregar é com names (um conector grande não entra inteiro no contexto)
      if (!names.length) return { content: L('Encontradas (ainda não carregadas). Para usar, chame search_tools com names=[...] das que precisar:\n') + r.tools.map((t) => `- ${t.name} (${t.server}): ${t.description}`).join('\n'), isError: false };
      tctx.conv.extraTools = [...new Set([...(tctx.conv.extraTools || []), ...r.tools.map((t) => t.name)])];
      return { content: L('Carregadas para os próximos passos:\n') + r.tools.map((t) => `- ${t.name} (${t.server}): ${t.description}`).join('\n'), isError: false };
    }
    // IA de imagem: o serviço escolhido (do robô ou de Configurações) vai junto; nada é adivinhado no servidor
    if (/^(image_(generate|ai_edit)|video_generate)$/.test(name) && args && typeof args === 'object') args = { ...args, _image: imageAiCfg(tctx.conv) };
    // histórico vindo do outro dispositivo: a raiz de lá vira a pasta sincronizada daqui
    const moved = mapWsPaths(args, tctx.conv);
    args = moved.value;
    const body = { name, arguments: typeof args === 'string' ? args : JSON.stringify(args ?? {}), allow: allowOf(tctx), ws: tctx.ws };
    // ponto de restauração: o servidor guarda o arquivo antes de mexer
    const owner = tmsg?._cpOwner || tmsg;
    if (FILE_MUT.has(name) && owner?.tool_call_id && tctx.conv) {
      const cps = (owner.cps ||= []);
      body.cp = cps.length ? `${owner.tool_call_id}_${cps.length}` : owner.tool_call_id;
      body.conv = tctx.conv.id;
      cps.push(body.cp);
    }
    // a conversa é dona dos comandos (o Parar encerra os dela); o pedido cai junto se a resposta for cancelada
    if (tctx.conv) body.run = tctx.conv.id;
    // Ao vivo: o cursor da IA vai até o elemento antes de clicar ou digitar
    const navRevision = name.startsWith('browser_') && typeof NAV !== 'undefined' ? NAV.revision : null;
    if (/^browser_(click|type)$/.test(name) && typeof navBeforeTool === 'function') await navBeforeTool(name, args || {}, tctx.conv?.id || '');
    // o ícone do navegador anima enquanto o agente usa
    const navConvId = name.startsWith('browser_') && typeof navBusy === 'function' ? tctx.conv?.id || '' : '';
    if (navConvId) navBusy(navConvId, true);
    let r;
    try { r = await api('/api/tools/call', body, { signal: tctx.signal }); }
    finally { if (navConvId) navBusy(navConvId, false); }
    // caminho fora da pasta de trabalho: pergunta se libera e repete (até 3 caminhos na mesma chamada)
    for (let i = 0; i < 3 && r?.isError; i++) {
      const m = OUTSIDE_RE.exec(r.content || '');
      if (!m) break;
      // em segundo plano sem ninguém olhando (modo autônomo sem limites) não para para perguntar
      const canAsk = tctx.conv && !tctx.noAskOutside && S.settings.askOutside !== false && !(typeof autonomous === 'function' && autonomous(tctx.conv) && S.settings.autoUnlimited !== false);
      const grant = canAsk ? await outsideGate(name, tctx, tmsg, m[1], m[2]) : null;
      if (!grant) {
        r = { ...r, content: r.content.replace(OUTSIDE_RE, '') + (canAsk ? '\n' + L('O usuário não liberou esse caminho. Não tente chegar nele por outro caminho; siga dentro da pasta de trabalho ou pergunte a ele.') : '') };
        break;
      }
      body.allow = [...new Set([...(body.allow || []), grant])];
      r = await api('/api/tools/call', body, { signal: tctx.signal });
    }
    if (r?.isError && typeof r.content === 'string') r.content = r.content.replace(OUTSIDE_RE, '');
    // o painel do navegador interno acompanha o que o agente fez
    if (navRevision !== null && !r?.isError && typeof navAfterTool === 'function') navAfterTool(name, navRevision, tctx.conv?.id || '');
    if (moved.changed && r && typeof r.content === 'string')
      r = { ...r, content: r.content + '\n' + L('[Nota do studio: o caminho era do outro dispositivo; usei a pasta sincronizada daqui: {0}. Use os caminhos desta pasta.]', tctx.ws) };
    return r;
  } catch (e) {
    if (e.name === 'AbortError' || tctx.signal?.aborted) return { content: L('Cancelado pelo usuário.'), isError: true };
    return { content: L('Erro: ') + e.message, isError: true };
  }
}

function recallHistory(args, conv) {
  // at=n: a mensagem n desta conversa, inteira (é o "arquivo" da compactação: nada se perde, só sai do contexto)
  if (args.at != null && args.at !== '') {
    const i = Number(args.at);
    const m = conv.messages[i];
    if (!m || m.hidden) return { content: L('Não existe a mensagem #{0} nesta conversa (vai de 0 a {1}).', args.at, conv.messages.length - 1), isError: true };
    const who = m.role === 'tool' ? L('resultado de {0}', m.name || 'ferramenta') : m.role;
    const body = m.role === 'user' ? userContent(m) : m.role === 'assistant'
      ? [splitThink(m.content).text, ...(m.tool_calls || []).map((t) => `→ ${t.function.name}(${String(t.function.arguments).slice(0, 2000)})`)].filter(Boolean).join('\n')
      : String(m.content || '');
    const max = 16000;
    return { content: `#${i} (${who}${m.ts ? ', ' + fmtStamp(m.ts) : ''})\n${body.slice(0, max)}${body.length > max ? L('\n[... cortado em {0} caracteres]', max) : ''}`, isError: false };
  }
  const q = String(args.query || '').trim();
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return { content: L('Informe o que procurar (ou at=n para ler uma mensagem).'), isError: true };
  const here = args.scope === 'atual' || args.scope === 'current';
  const convs = here ? [conv] : S.convs;
  // endereço/hex/nome exato: procura a sequência inteira, não palavra por palavra
  const exact = /^(0x)?[0-9a-f]{4,}$|^(sub|fun|loc|dat|lab)_[0-9a-f]+$/i.test(q) ? q.toLowerCase() : null;
  const hits = [];
  for (const c of convs) {
    const cut = c.compactCut || 0;
    c.messages.forEach((m, i) => {
      if (m.hidden) return;
      const text = m.role === 'user' ? m.content : m.role === 'assistant' ? [splitThink(m.content).text, ...(m.tool_calls || []).map((t) => `${t.function.name}(${t.function.arguments})`)].join('\n') : m.role === 'tool' ? m.content : '';
      if (!text || typeof text !== 'string') return;
      const low = text.toLowerCase();
      const score = exact ? (low.includes(exact) ? 5 : 0) : words.filter((w) => low.includes(w)).length;
      if (!score) return;
      const key = exact || words.find((w) => low.includes(w));
      const at = Math.max(0, low.indexOf(key) - 200);
      hits.push({ score, c, i, archived: c === conv && i < cut, role: m.role, name: m.name, t: m.ts || c.updatedAt, snip: (at ? '...' : '') + text.slice(at, at + 600).replace(/\s+/g, ' ') + (text.length > at + 600 ? '...' : '') });
    });
  }
  hits.sort((a, b) => b.score - a.score || b.t - a.t);
  const top = hits.slice(0, Math.min(20, Number(args.limit) || 8));
  if (!top.length) return { content: L('Nada encontrado no histórico.'), isError: false };
  const role = { user: L('usuário'), assistant: 'assistente', tool: 'ferramenta' };
  return {
    content: top.map((h) => `### ${h.c === conv ? `#${h.i}` : h.c.title} (${fmtStamp(h.t)}, ${h.role === 'tool' && h.name ? h.name : role[h.role]}${h.archived ? L(', arquivada') : ''})\n${h.snip}`).join('\n\n')
      + (top.some((h) => h.c === conv) ? L('\n\nPara ler uma mensagem desta conversa inteira: recall_history com at=número.') : ''),
    isError: false,
  };
}

/** Executa JavaScript num Worker isolado; tool() chama as ferramentas de verdade. */
const CODE_HINT = () => L('execute_code roda só JavaScript, num worker do navegador: sem Node (require, fs, process), sem import estático e sem Python. Arquivos e comandos passam pelas ferramentas: `await tool(\'read_file\', {path})`, `await tool(\'run_command\', {command})`. Para rodar Python ou Node de verdade, use run_command (python arquivo.py, node -e ...).');
/** Antes de rodar: código que não é JavaScript de worker (Python, require, import) já volta com a explicação. */
function codeProblem(code) {
  const c = String(code || '');
  if (!c.trim()) return L('Código vazio.');
  const py = /^\s*(def \w+\(.*\)\s*:|from [\w.]+ import |import [\w.]+(\s+as \w+)?\s*$|elif\b|print\s+["'\w]|with open\(|if __name__\s*==)/m.test(c) && !/[{};]\s*$/m.test(c);
  if (py) return L('Isto parece Python. ') + CODE_HINT();
  if (/\brequire\s*\(\s*['"]/.test(c)) return L('require() não existe aqui. ') + CODE_HINT();
  if (/^\s*import\s+[\w{*].*\sfrom\s+['"]|^\s*import\s+['"]/m.test(c)) return L('import estático não funciona aqui (use await import(url) para um módulo da web). ') + CODE_HINT();
  return '';
}

/** describe() do execute_code: os parâmetros de uma ferramenta de conector (esquema JSON). */
async function describeTool(name) {
  if (!name) return { content: L('describe(nome): diga a ferramenta, ex.: describe(\'github__list_issues\').'), isError: true };
  try {
    const r = await api('/api/tools/search', { query: '', names: [name] });
    const t = (r.tools || []).find((x) => x.name === name) || (r.tools || [])[0];
    if (!t) return { content: L('Ferramenta não encontrada: {0}', name), isError: true };
    return { content: JSON.stringify({ name: t.name, description: t.description, parameters: t.parameters || {} }, null, 1), isError: false };
  } catch (e) { return { content: String(e.message || e), isError: true }; }
}

function runCode(code, tctx, tmsg) {
  const bad = codeProblem(code);
  if (bad) return Promise.resolve({ content: bad, isError: true });
  const src = `
    const pending = new Map(); let seq = 0;
    self.tool = (name, args = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); postMessage({ t: 'call', id, name, args }); });
    self.toolJson = async (name, args = {}) => { const t = await self.tool(name, args); try { return JSON.parse(t); } catch { return t; } };
    self.describe = (name) => self.tool('__describe', { name });
    const fmt = (a) => a.map((x) => typeof x === 'string' ? x : (() => { try { return JSON.stringify(x); } catch { return String(x); } })()).join(' ');
    console.log = console.info = console.warn = console.error = (...a) => postMessage({ t: 'log', s: fmt(a) });
    onmessage = async (e) => {
      const m = e.data;
      if (m.t === 'run') {
        try {
          const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
          const v = await new AsyncFn(m.code)();
          postMessage({ t: 'done', v: v === undefined ? null : typeof v === 'string' ? v : JSON.stringify(v, null, 2) });
        } catch (err) { postMessage({ t: 'error', s: String((err && err.stack) || err) }); }
      } else if (m.t === 'result') {
        const p = pending.get(m.id); pending.delete(m.id);
        if (m.error) p.rej(new Error(m.error)); else p.res(m.content);
      }
    };`;
  const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
  const w = new Worker(url);
  const logs = []; let calls = 0;
  tmsg._sub = [];
  return new Promise((resolve) => {
    let done = false;
    const logText = () => (logs.length ? '[console]\n' + logs.join('\n').slice(-20000) : '');
    const finish = (content, isError) => { if (done) return; done = true; clearTimeout(timer); w.terminate(); URL.revokeObjectURL(url); resolve({ content: content || L('(sem saída)'), isError }); };
    const timer = setTimeout(() => finish([logText(), L('Tempo esgotado (120 s).')].filter(Boolean).join('\n\n'), true), 120000);
    tctx.signal.addEventListener('abort', () => finish('Cancelado.', true), { once: true });
    w.onmessage = async (e) => {
      const m = e.data;
      if (m.t === 'log') logs.push(m.s);
      else if (m.t === 'call') {
        let r;
        if (++calls > 200) r = { content: L('Limite de 200 chamadas por execução.'), isError: true };
        else if (['execute_code', 'explore'].includes(m.name)) r = { content: L('{0} não pode ser chamada de dentro do código.', m.name), isError: true };
        else if (m.name === '__describe') r = await describeTool(m.args?.name);
        else {
          const step = { name: m.name, summary: toolSummary(m.name, m.args), status: 'running' };
          tmsg._sub.push(step); scheduleRender();
          r = await execTool(m.name, m.args, {}, tctx, { _cpOwner: tmsg });
          step.status = r.isError ? 'error' : 'ok'; scheduleRender();
        }
        if (!done) w.postMessage({ t: 'result', id: m.id, content: r.content, error: r.isError ? r.content : null });
      } else if (m.t === 'done') finish([logText(), m.v != null ? '[retorno]\n' + m.v : ''].filter(Boolean).join('\n\n'), false);
      else if (m.t === 'error') {
        // tira o rastro do worker (blob:..., onmessage) e, nos erros típicos de ambiente, explica o porquê
        const msg = String(m.s).split('\n').filter((l) => !/blob:|at onmessage|at new AsyncFunction|AsyncFunction \(/.test(l)).join('\n');
        const env = /require is not defined|process is not defined|Cannot use import statement|__dirname|Buffer is not defined|document is not defined|window is not defined/.test(m.s);
        finish([logText(), '[erro]\n' + msg, env ? CODE_HINT() : ''].filter(Boolean).join('\n\n'), true);
      }
    };
    w.onerror = (e) => finish('[erro]\n' + (e.message || L('falha ao executar o código')), true);
    w.postMessage({ t: 'run', code });
  });
}

/* ---- workflows salvos (dados/workflows/<nome>.mjs) ----
   Um workflow é o corpo de um execute_code guardado em disco, com frontmatter (name, description, params).
   Rodar é o mesmo caminho: o worker com `tool()`; a diferença é só que o código vem do arquivo. */
async function listWorkflows() {
  const r = await api('/api/workflows');
  const w = r.workflows || [];
  if (!w.length) return { content: L('Nenhum workflow salvo ainda. Um workflow é um .mjs em dados/workflows com frontmatter (name, description, params) e o corpo em JS, como no execute_code.'), isError: false };
  return {
    content: w.map((x) => `- ${x.name}: ${x.description || ''}${(x.params || []).length ? L(' (parâmetros: {0})', x.params.map((p) => p.name + (p.desc ? ' — ' + p.desc : '')).join(', ')) : ''}`).join('\n'),
    isError: false,
  };
}

/** Roda um workflow salvo no mesmo worker do execute_code, com `params` já definido. */
async function runWorkflow(args, tctx, tmsg) {
  const name = String(args.name || '').trim();
  if (!name) return { content: L('Informe o nome do workflow (veja list_workflows).'), isError: true };
  let w;
  try { w = await api('/api/workflows/get', { name }); } catch (e) { return { content: e.message || String(e), isError: true }; }
  const code = `const params = ${JSON.stringify(args.params || {})};\n${w.body || ''}`;
  const r = await runCode(code, tctx, tmsg);
  return { ...r, content: L('[workflow {0}]\n', w.name || name) + r.content };
}

/** Cria ou substitui um workflow (arquivo inteiro: frontmatter + corpo). */
async function saveWorkflow(args) {
  const name = String(args.name || '').trim();
  if (!name) return { content: L('Informe o nome do workflow.'), isError: true };
  if (!String(args.text || '').trim()) return { content: L('Informe o texto do workflow (frontmatter e corpo).'), isError: true };
  try {
    const w = await api('/api/workflows', { name, text: String(args.text) });
    return { content: L('Workflow {0} salvo ({1} linhas de código). Rode com run_workflow.', w.name, w.lines), isError: false };
  } catch (e) { return { content: e.message || String(e), isError: true }; }
}

/** O que está instalado em plugins (o modelo não vê a página de Plugins). */
async function listPlugins() {
  let s;
  try { s = await api('/api/plugins'); } catch (e) { return { content: e.message || String(e), isError: true }; }
  const p = s.plugins || [];
  if (!p.length) return { content: L('Nenhum plugin instalado (Configurações › Plugins).'), isError: false };
  const lines = p.map((x) => {
    const parts = [];
    if (x.skills?.length) parts.push(L('habilidades: {0}', x.skills.join(', ')));
    if (x.commands?.length) parts.push(L('comandos: {0}', x.commands.join(', ')));
    if (x.agents?.length) parts.push(L('agentes: {0}', x.agents.join(', ')));
    if (x.hooks?.length) parts.push(L('ganchos: {0}', [...new Set(x.hooks.map((h) => h.event))].join(', ')));
    if (x.mcp?.length) parts.push(L('conectores: {0}', x.mcp.map((m) => m.name).join(', ')));
    if (x.errors?.length) parts.push(L('erros: {0}', x.errors.length));
    return `- ${x.name}${x.id && x.id !== x.name ? ` (${x.id})` : ''}${x.version ? ' v' + x.version : ''} · ${x.enabled ? L('ligado') : L('desligado')}${x.description ? ' — ' + x.description : ''}${parts.length ? '\n  ' + parts.join(' · ') : ''}`;
  });
  return { content: lines.join('\n') + '\n\n' + L('Habilidades de plugin entram com use_skill; comandos (nome) são do usuário na caixa de mensagem; ganchos rodam sozinhos nos eventos; conectores .mcp.json aparecem em Conectores.'), isError: false };
}

/* ---- equipe de subagentes (exploradores e escritores de cena) ----
   As APIs marcadas em Configurações › API externa › Subagentes exploradores, na ordem de preferência. */

/** Estado de um subagente: a API em que ele está, as que já tentou e o slot local (se cair no modelo local). */
function teamStart(apiId, conv, avoid) {
  // avoid: API que não deve assumir nem quando esta falhar (a revisão nunca cai na API de quem fez o trabalho)
  const tried = new Set(avoid && avoid !== apiId ? [avoid] : []);
  const st = { tried, remote: apiId || explorerNext(tried, conv), extra: undefined, slotTried: false };
  if (st.remote) st.tried.add(st.remote);
  return st;
}
function teamRunOn(st) { return st.remote ? { api: apiLabel(apiById(st.remote) || {}), model: apiById(st.remote)?.model || '' } : { local: true }; }
/** Quem fez a parte, para o relatório: "Groq · modelo" ou "modelo local". */
function teamBy(sm) { return sm.runOn?.local ? L('modelo local') : `${sm.runOn?.api || ''} · ${sm.via || sm.runOn?.model || ''}`; }

/* ---- raciocínio dos subagentes ----
   Antes cada API usava o padrão dela (em muitos modelos, pensar bastante em todo passo, até para ler um arquivo).
   Econômico (padrão): pensa no primeiro passo (planejar a busca) e no relatório forçado, um pouco depois de um
   erro, e vai direto no meio. Configurações › API externa › Raciocínio dos subagentes. */
const SUB_THINK = ['eco', 'low', 'conv', 'high'];
function subThinkMode() { return SUB_THINK.includes(S.settings.subThink) ? S.settings.subThink : 'eco'; }
/** { think: 'on'|'eco'|'off'|null, effort } para um passo. first: primeiro passo; last: relatório forçado; err: o
 *  passo anterior teve erro de ferramenta. */
function subThinkFor({ first, last, err }, conv) {
  let mode = subThinkMode();
  if (mode === 'high') return { think: 'on', effort: 'high' };
  if (mode === 'low') return { think: 'eco' };
  if (mode === 'conv') {
    const t = thinkNow({ ...conv, _step: first ? 0 : 1, _thinkNext: last || err });
    if (t === 'eco') return { think: 'eco', effort: 'low', lightBudget: lightThinkBudget(THINK_LEN[thinkLen(conv)]) };
    if (t === 'on') return { think: 'on', effort: THINK_EFFORT[thinkLen(conv)] || 'medium' };
    if (t === 'off') return { think: 'off' };
    if (t === 'auto') return { think: null };
  }
  if (first || last) return { think: 'on', effort: 'medium' };
  return { think: err ? 'eco' : 'off' };
}
/** APIs que recusaram desligar o raciocínio ("none"): nelas o "direto" vira esforço baixo. */
const SUB_NO_OFF = new Set();
/** Campos do pedido para o modelo local: liga/desliga o raciocínio e põe um teto. */
function subLocalThink(t) {
  if (!t?.think) return {};
  if (t.think === 'off') return { chat_template_kwargs: { enable_thinking: false }, reasoning_budget_tokens: 0 };
  const level = Object.keys(THINK_EFFORT).find(k => THINK_EFFORT[k] === t.effort);
  const n = t.think === 'eco' ? (t.lightBudget || THINK_LEN.short) : THINK_LEN[level] ?? THINK_LEN.med;
  if (!n) return { chat_template_kwargs: { enable_thinking: true } };
  return { chat_template_kwargs: { enable_thinking: true }, reasoning_budget_tokens: n, reasoning_budget_message: THINK_STOP_MSG };
}
/** Tokens do pedido que vieram do cache do provedor (cada um conta de um jeito). */
function cachedTokens(u) {
  return Number(u?.prompt_tokens_details?.cached_tokens ?? u?.prompt_cache_hit_tokens ?? u?.cache_read_input_tokens ?? u?.input_tokens_details?.cached_tokens ?? 0) || 0;
}

/** Um pedido de um subagente. Se a API falhar (limite do plano, fora do ar), a próxima da equipe assume do
    ponto em que parou; o modelo local só entra quando nenhuma responde. think: o raciocínio deste passo. */
async function teamStep(st, msgs, tools, m, tctx, tmsg, think = null) {
  // a API está na fila do limite por minuto (ou o provedor mandou esperar) e outra da equipe está livre: vai para
  // ela agora, em vez de esperar. Só quando a espera é grande: trocar perde o cache do provedor.
  if (st.remote && (await apiBusySecs(st.remote)) >= API_BUSY_MOVE) {
    const free = await explorerFree(st.tried, tctx.conv);
    if (free) {
      const from = apiLabel(apiById(st.remote) || {});
      st.remote = free; st.tried.add(free);
      tmsg.runOn = { ...teamRunOn(st), moved: from, why: 'limit' };
      scheduleRender();
    }
  }
  while (st.remote) {
    const mode = think?.think === 'off' && SUB_NO_OFF.has(st.remote) ? 'eco' : think?.think;
    try {
      await streamApi(msgs, tools, m, tctx.signal, null, { _p: st.remote, _timeout: 120000, _idle: 45000, ...(mode ? { _think: mode, ...(think.effort ? { _effort: think.effort } : {}) } : {}) });
      tmsg.via = m.via; tmsg.apiTokens = (tmsg.apiTokens || 0) + (m.usage?.total_tokens || 0); scheduleRender();
      m._think = mode || '';
      return;
    } catch (e) {
      if (tctx.signal.aborted) throw e;
      // o provedor não aceita desligar o raciocínio: tenta de novo na mesma API com esforço baixo
      if (mode === 'off' && !e.local && /reasoning|effort|thinking|\bnone\b/i.test(String(e.message || e)) && !SUB_NO_OFF.has(st.remote)) {
        SUB_NO_OFF.add(st.remote);
        m.content = ''; m.reasoning = ''; m.tool_calls = [];
        continue;
      }
      if (e.local) throw e; // o studio é que caiu: trocar de API não adianta (nem pôr esta de castigo)
      apiCool(st.remote);
      const from = apiLabel(apiById(st.remote) || {});
      tmsg.apiErr = String(e.message || e).slice(0, 200);
      m.content = ''; m.reasoning = ''; m.tool_calls = [];
      st.remote = explorerNext(st.tried, tctx.conv);
      if (st.remote) { st.tried.add(st.remote); tmsg.runOn = { ...teamRunOn(st), moved: from }; }
      else tmsg.runOn = { local: true, fell: true };
      scheduleRender();
    }
  }
  // fora do slot da conversa (ela fica esperando e não pode perder o cache)
  if (!st.slotTried) { st.slotTried = true; const s = await sideSlot(tctx.conv); st.extra = s != null ? { id_slot: s } : undefined; }
  await streamRaw(msgs, tools, m, tctx.signal, null, { ...(st.extra || {}), ...subLocalThink(think) });
  m._think = think?.think || '';
}

/** Roda `count` tarefas com a equipe: cada API é um trabalhador (com tantas vagas quantas ela aguenta) que
    puxa a próxima tarefa da fila ao terminar a dele. As rápidas fazem mais; ninguém espera um lote inteiro.
    runOne(i, apiId): apiId null = modelo local (sem API na equipe, ou todas falharam). */
async function teamRun(count, runOne, signal, limit = count, conv = null) {
  let next = 0, running = 0;
  const worker = async (apiId) => {
    while (next < count && !signal.aborted) {
      if (apiId && apiCooled(apiId)) return;
      if (running >= limit) { await new Promise((r) => setTimeout(r, 150)); continue; }
      // esta API está esperando o limite por minuto: deixa a próxima tarefa para uma livre da equipe (se houver)
      if (apiId && team.length > 1 && (await apiBusySecs(apiId)) >= API_BUSY_MOVE && (await explorerFree(new Set([apiId]), conv))) {
        await new Promise((r) => setTimeout(r, 1000));
        continue;
      }
      const i = next++;
      running++;
      try { await runOne(i, apiId); } finally { running--; }
    }
  };
  // /meta: só a API da conversa; /coordenar e o resto: a equipe de exploradores inteira
  const team = teamFor(conv);
  // as vagas se alternam entre as APIs (1ª de cada, depois a 2ª de cada...): as primeiras tarefas se espalham
  const seats = [];
  for (let k = 0; k < 8; k++) for (const id of team) if (k < explorerConc(id)) seats.push(id);
  await Promise.all(seats.slice(0, count).map((id) => worker(id)));
  // sobrou fila (todas as APIs saíram, ou não há nenhuma): o modelo local termina
  if (next < count && !signal.aborted) {
    const n = Math.max(1, Math.min(limit, team.length ? 1 : count, count - next));
    await Promise.all(Array.from({ length: n }, () => worker(null)));
  }
}

/* ---- subagentes que escrevem ----
   Com `files`, o subagente também cria e edita, mas só dentro desses arquivos/pastas (dois subagentes não dividem
   arquivo). Cada alteração passa pelas mesmas regras das do agente: auditor, pedido de permissão (no cartão do
   subagente) e ponto de restauração. Configurações › Agente › "Subagentes podem escrever" desliga. */
function normPath(ws, p) { return joinPath(ws, String(p || '').trim()).replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase(); }
function inScope(ws, scope, p) {
  const a = normPath(ws, p);
  return scope.some((s) => a === s || a.startsWith(s + '\\'));
}
/** Escopos de escrita que se cruzam (um arquivo ou pasta de um agente dentro do de outro). */
function scopeClash(ws, lists) {
  const all = lists.map((l) => (l || []).map((p) => normPath(ws, p)));
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++)
    for (const a of all[i]) for (const b of all[j]) if (a === b || a.startsWith(b + '\\') || b.startsWith(a + '\\')) return L('Os agentes {0} e {1} iam escrever no mesmo lugar ({2}). Dê a cada um arquivos ou pastas diferentes.', i + 1, j + 1, a.length < b.length ? a : b);
  return '';
}
function writeScope(args) { return Array.isArray(args?.files) ? args.files.map(String).map((x) => x.trim()).filter(Boolean) : []; }
function subWriteOn(tctx) { return S.settings.subWrite !== false && !tctx.plan && (tctx.groups.includes('write') || tctx.groups.includes('edit')); }

/** Permissão para uma alteração de um subagente: auditor e/ou o usuário, no cartão de quem o chamou. */
async function subGate(name, args, info, tctx, root, who) {
  const conv = tctx.conv;
  const tc = { id: 'sub_' + uid(), function: { name, arguments: JSON.stringify(args) } };
  if (shouldAudit(info, conv)) {
    const a = await auditCall(tc, info, conv, tctx.signal);
    if (a.approve && !permissionDecision(info, conv).explicit) return null;
  } else if (!needsApproval(info, conv)) return null;
  const ask = { id: tc.id, who, name, explicitApproval: permissionDecision(info, conv).explicit, summary: toolSummary(name, args) };
  (root.asks ||= []).push(ask);
  S.waiting.add(conv.id); renderConvList(); scheduleRender();
  if (conv.id !== S.curId || S.view !== 'chat') toast(L('"{0}" está esperando sua permissão', conv.title));
  const ans = await waitApproval(tc.id, tctx.signal);
  root.asks = (root.asks || []).filter((x) => x !== ask);
  if (!root.asks.length) { delete root.asks; S.waiting.delete(conv.id); renderConvList(); }
  scheduleRender();
  if (tctx.signal.aborted) return L('Cancelado pelo usuário.');
  if (ans === 'deny') return L('O usuário negou esta alteração. Não tente de novo; diga no relatório o que faltou fazer.');
  if (ans === 'always' && !permissionDecision(info, conv).explicit) conv.autoApprove = true;
  return null;
}

/** Subagente: ciclo próprio, ferramentas de leitura (e, com files, de escrita nesses arquivos), devolve um relatório.
   apiId: força uma API externa específica (o multi_explore distribui as subtarefas entre as escolhidas).
   root: a mensagem da ferramenta que o chamou (onde aparecem os pedidos de permissão e os pontos de restauração). */
/** Subagente com vigia: passou X minutos sem nenhum passo novo (comando que não termina, API que não responde),
    é encerrado e entrega o que já fez, em vez de segurar o resto da tarefa. */
async function runExplorer(args, tctx, tmsg, apiId, root = tmsg, who = '') {
  const mins = Number(S.settings.subStallMin ?? 15);
  if (!(mins > 0)) return runExplorerInner(args, tctx, tmsg, apiId, root, who);
  const ac = new AbortController();
  const onAbort = () => ac.abort();
  tctx.signal.addEventListener('abort', onAbort, { once: true });
  let stalled = false;
  tmsg.stepAt = Date.now();
  const iv = setInterval(() => { if (!stalled && Date.now() - (tmsg.stepAt || 0) > mins * 60000) { stalled = true; ac.abort(); } }, 10000);
  let r;
  try { r = await runExplorerInner(args, { ...tctx, signal: ac.signal }, tmsg, apiId, root, who); }
  catch (e) { if (!stalled || tctx.signal.aborted) throw e; }
  finally { clearInterval(iv); tctx.signal.removeEventListener('abort', onAbort); }
  if (stalled && !tctx.signal.aborted) {
    const wrote = tmsg.wrote?.length ? ' ' + L('Arquivos que ele já tinha alterado: {0}.', tmsg.wrote.join(', ')) : '';
    return { content: L('Subagente encerrado: {0} min sem avançar (estava em: {1}, passo {2}).', mins, tmsg.doing || L('esperando o modelo'), tmsg.steps || 0) + wrote + ' ' + L('Confira o que ficou pela metade antes de seguir.'), isError: true };
  }
  return r;
}

/** Partes do contexto da conversa que o subagente não usa (diagramas, tela, navegador, perguntas ao usuário, lista
 *  de tarefas, conectores, delegação). */
const SUB_CTX_SKIP = /^(Diagramas:|Diagrams:|Computador:|Computer:|Navegador:|Browser:|Outras conversas do projeto:|Other chats in the project:|Perguntar ao usuário:|Asking the user:|Tarefas com vários passos:|Tasks with several steps:|Caderno de investigação:|Investigation notebook:|Para investigações longas|For long investigations|Conectores MCP|Available MCP connectors|MCP connectors are already|Quando o pedido indicar|When the request points|Artefatos:|Artifacts:|Base de conhecimento:|Knowledge base:)/;
/** Resultados antigos de ferramentas: os dois últimos ficam inteiros; os de antes, quando já são três ou mais
 *  grandes, viram o começo e um aviso. Encurta em lote (não a cada passo) para o cache do provedor valer. */
const SUB_SHORT = new WeakSet();
const SUB_KEEP = 2, SUB_BIG = 1500, SUB_HEAD = 450, SUB_TAIL = 250;
function compactSubMsgs(msgs) {
  if (preferQuality()) return 0;
  const tools = msgs.filter((x) => x.role === 'tool');
  const old = tools.slice(0, -SUB_KEEP).filter((x) => !SUB_SHORT.has(x) && String(x.content).length > SUB_BIG);
  if (old.length < (performanceProfile() === 'speed' ? 1 : 3)) return 0;
  for (const x of old) {
    const s = String(x.content);
    x.content = s.slice(0, SUB_HEAD) + '\n' + L('[… resultado antigo encurtado pelo studio: tinha {0} caracteres. Se precisar dele de novo, chame a ferramenta outra vez.]', s.length) + '\n' + s.slice(-SUB_TAIL);
    SUB_SHORT.add(x);
  }
  return old.length;
}
/** Desempenho de um passo do subagente (aparece no cartão): raciocínio, tempos e tokens. */
function subPerf(m, t0, remote) {
  const u = m.usage || {};
  return {
    think: m._think || '', api: !!remote, ttft: m.ttft || 0, ms: Date.now() - t0,
    in: remote ? u.prompt_tokens || u.input_tokens || 0 : (m.promptN || 0) + (m.cacheN || 0),
    cached: remote ? cachedTokens(u) : m.cacheN || 0,
    out: remote ? u.completion_tokens || u.output_tokens || 0 : m.tokens || 0,
  };
}

async function runExplorerInner(args, tctx, tmsg, apiId, root = tmsg, who = '') {
  const only = ['list_directory', 'read_file', 'search_files'];
  // subagente pesquisa pelo servidor (web_search/web_fetch), sem abrir janela; o navegador só entra se a pesquisa
  // na web estiver desligada (ou se o usuário ligar "Subagentes podem abrir o navegador")
  const web = tctx.groups.includes('web');
  if (web) only.push('web_search', 'web_fetch');
  if (tctx.groups.includes('browser') && (!web || S.settings.explorerBrowser === true)) only.push('browser_navigate', 'browser_read', 'browser_click', 'browser_back');
  // testador da coordenação: navegador com captura, para anexar evidência ao cartão
  if (args.evidence) only.push(...['browser_navigate', 'browser_read', 'browser_click', 'browser_back', 'browser_screenshot'].filter((n) => !only.includes(n)));
  if (tctx.groups.includes('history')) only.push('recall_history');
  const asked = writeScope(args);
  const scope = asked.length && subWriteOn(tctx) ? asked.map((p) => normPath(tctx.ws, p)) : [];
  const writer = scope.length > 0;
  // trabalhador do coordenador (implementar/testar/revisar): também roda comandos (build, testes)
  const cmd = args.cmd === true && tctx.groups.includes('shell') && !tctx.plan;
  if (cmd) only.push('run_command');
  // trabalhador do coordenador: recados para o resto da equipe
  const team = args.team?.conv?.coord ? args.team : null;
  if (team) only.push('team_message');
  if (writer) {
    if (tctx.groups.includes('write')) only.push('write_file', 'create_directory');
    if (tctx.groups.includes('edit')) only.push('edit_file', 'apply_edit');
  }
  const { tools } = await api('/api/tools', { groups: ['read', 'web', 'browser', 'history', ...(writer ? ['write', 'edit'] : []), ...(cmd ? ['shell'] : [])], mcp: [], skills: [], only });
  if (team) tools.push(COORD_MAIL_TOOL);
  // conectores da conversa (decompilador, debugger...): o explorador usa as ferramentas que só leem
  const mcpMeta = {};
  if (tctx.mcp?.length) {
    try {
      const r = await api('/api/tools', { groups: [], mcp: tctx.mcp, skills: [], lazy: false, eager: tctx.mcp, full: tctx.mcp });
      let ro = r.tools.filter((t) => r.meta[t.function.name]?.source === 'mcp' && r.meta[t.function.name]?.mutating === false);
      // no modelo local cada definição pesa no contexto: só as que a conversa já carregou, se forem muitas
      if (!apiFor('explorer') && ro.length > 25) {
        const used = new Set([...(tctx.conv.extraTools || []), ...tctx.conv.messages.filter((m) => m.role === 'tool').map((m) => m.name)]);
        ro = ro.filter((t) => used.has(t.function.name));
      }
      for (const t of ro) { tools.push(t); only.push(t.function.name); mcpMeta[t.function.name] = r.meta[t.function.name]; }
    } catch { /* conectores fora: segue só com as ferramentas de leitura */ }
  }
  const sys = (writer
    ? L('Você é um subagente do llama studio. Faça a tarefa com as ferramentas que recebeu: leia o que precisar e crie ou edite só estes arquivos/pastas (caminhos relativos à pasta de trabalho): {0}. Fora deles a escrita é recusada. ', asked.join(', '))
      + L('Seja eficiente: procure antes de ler, leia só o necessário, prefira edit_file a reescrever um arquivo inteiro. Não faça perguntas. Quando terminar, responda com um relatório objetivo em português: ')
      + L('o que mudou em cada arquivo, o que encontrou (com caminhos e trechos curtos) e o que ficou faltando.\n\n') + (cmd ? L('Use só as ferramentas que você recebeu (aqui não existem update_todos nem search_tools).\n\n') : L('Use só as ferramentas que você recebeu (aqui não existem run_command, update_todos nem search_tools).\n\n'))
    : L('Você é um subagente explorador do llama studio. Investigue a tarefa usando só as ferramentas de leitura disponíveis. ')
      + L('Seja eficiente: procure antes de ler, leia só o necessário. Não faça perguntas. Quando terminar, responda com um relatório objetivo em português: ')
      + L('o que encontrou, com caminhos de arquivo, trechos curtos relevantes e URLs. Se algo não existir, diga.\n\n') + L('Use só as ferramentas que você recebeu (aqui não existem update_todos, search_tools nem nada que escreva).\n\n'))
    // o contexto da conversa, sem as partes que falam de ferramentas que o explorador não tem e sem as instruções
    // que só valem para a conversa principal (cada passo do subagente manda tudo de novo: texto a menos é mais rápido)
    + tctx.ctxText.split('\n\n').filter((p) => !p.startsWith('The user turned on the sk') && !p.startsWith('O usuário ativou as skills') && !SUB_CTX_SKIP.test(p)
      && !(writer ? /\b(update_todos|search_tools|execute_code|run_command|notebook|explore)\b/ : /\b(update_todos|search_tools|execute_code|run_command|edit_file|write_file|notebook|explore)\b/).test(p)).join('\n\n');
  // pediu para escrever mas não dá: avisa o subagente (e o relatório vai dizer)
  const noWrite = asked.length && !writer
    ? '\n\n' + (tctx.plan ? L('(Modo plano: nada pode ser alterado agora; só investigue.)') : L('(Escrita por subagentes desligada nesta conversa: só investigue e diga no relatório o que mudaria.)'))
    : '';
  const cmdNote = cmd ? '\n\n' + L('Você também pode rodar comandos com run_command (compilar, testar, rodar scripts), na pasta de trabalho. Nada interativo nem que fique rodando para sempre; não use background.') : '';
  const msgs = [{ role: 'system', content: sys + cmdNote }, { role: 'user', content: args.task + (args.where ? L('\n\nComece por: {0}', args.where) : '') + noWrite }];
  tmsg._sub = [];
  if (writer) tmsg.files = asked;
  // fora do slot da conversa (ela fica esperando o relatório e não pode perder o cache)
  // equipe: a API indicada (multi_explore) ou a primeira da ordem que não falhou há pouco
  const st = teamStart(apiId, tctx.conv, args.avoid);
  // onde o subagente roda, para o cartão mostrar (API e modelo, ou local)
  tmsg.runOn = teamRunOn(st);
  tmsg.apiTokens = 0;
  const cpOwner = { _cpOwner: root, tool_call_id: root.tool_call_id, _askRoot: root, _who: who };
  const write = async (name, a) => {
    if (!a?.path) return { content: L('Falta o path.'), isError: true };
    if (!inScope(tctx.ws, scope, a.path)) return { content: L('{0} está fora dos arquivos deste subagente ({1}). Escreva só neles.', a.path, asked.join(', ')), isError: true };
    const info = { source: 'builtin', mutating: true, group: ['edit_file', 'apply_edit'].includes(name) ? 'edit' : 'write' };
    const no = await subGate(name, a, info, tctx, root, who);
    if (no) return { content: no, isError: true };
    const r = await execTool(name, a, info, tctx, cpOwner);
    if (!r.isError) { (tmsg.wrote ||= []).includes(a.path) || tmsg.wrote.push(a.path); if (tctx.ws === S.ws.path) markFresh(a.path); }
    return r;
  };
  const runCmd = async (a) => {
    delete a.background;
    const info = { source: 'builtin', mutating: true, group: 'shell' };
    const no = await subGate('run_command', a, info, tctx, root, who);
    if (no) return { content: no, isError: true };
    return execTool('run_command', a, info, tctx, { _askRoot: root, _who: who });
  };
  const max = args.maxSteps > 0 ? args.maxSteps : typeof autonomous === 'function' && autonomous(tctx.conv) ? AUTO_STEPS : Math.max(3, Number(S.settings.explorerSteps) || 20);
  const seen = new Map(); // mesma chamada com os mesmos argumentos repetida: hora de fechar o relatório
  let loop = false, prevErr = false;
  tmsg.perf = [];
  // zona de Testes, como no agente principal: ⚡ leituras que já rodam enquanto o modelo escreve o passo, e
  // 🔮 a leitura que costuma vir depois de um resultado (abrir os primeiros arquivos de um search_files, as
  // primeiras páginas de um web_search). Só leituras sem efeito; o resultado só é usado se o subagente pedir
  // exatamente aquela chamada, então o que ele vê não muda.
  const early = (name) => PARALLEL_READS.has(name) && only.includes(name) && !mcpMeta[name];
  const readRun = (name, a) => execTool(name, a, mcpMeta[name] || {}, tctx, { _askRoot: root, _who: who }).catch((e) => ({ content: String(e?.message || e), isError: true }));
  const guess = new Map(); // 🔮 chave -> { step, at, p }
  const pStats = (tctx.conv._pasteStats ||= { tried: 0, hit: 0 });
  for (let step = 0; step <= max; step++) {
    if (tctx.signal.aborted) return { content: 'Cancelado.', isError: true };
    const last = step === max || loop;
    if (last) msgs.push({ role: 'user', content: loop ? L('Você está repetindo as mesmas chamadas. Escreva agora o relatório final com o que já encontrou.') : L('Limite de passos atingido. Escreva agora o relatório final com o que já encontrou.') });
    // recados que chegaram da equipe entram antes do próximo passo
    if (team && !last) { const inbox = coordInbox(team.conv, team.id); if (inbox) msgs.push({ role: 'user', content: inbox }); }
    const m = { content: '', reasoning: '', tool_calls: [] };
    tmsg.steps = step + 1; tmsg.stepAt = Date.now(); tmsg.doing = '';
    compactSubMsgs(msgs);
    const think = subThinkFor({ first: step === 0, last, err: prevErr }, tctx.conv);
    const t0 = Date.now();
    for (const [k, v] of guess) if (v.step < step - 1) guess.delete(k);
    const spec = new Map();
    const specT = specToolsOn() && !last ? setInterval(() => {
      for (const tc of m.tool_calls || []) {
        const name = tc?.function?.name;
        if (!early(name)) break;
        const a = parseArgs(tc.function.arguments);
        if (!tc.function.arguments || !a || Array.isArray(a) || typeof a !== 'object') continue;
        const key = name + ' ' + normArgs(tc.function.arguments);
        if (!spec.has(key) && !guess.has(key)) spec.set(key, { at: Date.now(), p: readRun(name, a) });
      }
    }, 100) : null;
    try { await teamStep(st, msgs, last ? [] : tools, m, tctx, tmsg, think); }
    finally { if (specT) clearInterval(specT); }
    (tmsg.perf ||= []).push(subPerf(m, t0, st.remote));
    if (tmsg.perf.length > 60) tmsg.perf.splice(0, tmsg.perf.length - 60);
    const calls = m.tool_calls.filter((t) => t && t.function?.name);
    // o que este subagente está fazendo (aparece no andamento do segundo plano e em Processos)
    tmsg.doing = calls.map((t) => { const a = parseArgs(t.function.arguments) || {}; return toolSummary(t.function.name, a) || t.function.name; }).join(', ').slice(0, 80);
    tmsg.stepAt = Date.now();
    calls.forEach((t) => { if (!t.id) t.id = 'call_' + uid(); });
    repairCalls(calls, tools);
    const text = splitThink(m.content).text;
    if (!calls.length) {
      tmsg.sub = tmsg._sub.map((x) => ({ name: x.name, summary: x.summary, status: x.status, ...(x.spec ? { spec: x.spec } : {}) }));
      const wrote = tmsg.wrote?.length ? '\n\n' + L('[Arquivos alterados por este subagente: {0}]', tmsg.wrote.join(', ')) : '';
      return { content: (text.trim() || L('O subagente terminou sem relatório.')) + wrote, isError: false };
    }
    msgs.push({ role: 'assistant', content: text, tool_calls: calls.map((t) => ({ id: t.id, type: 'function', function: { name: t.function.name, arguments: validArgs(t.function.arguments, () => {}) } })) });
    for (const t of calls) { const k = t.function.name + ':' + t.function.arguments; seen.set(k, (seen.get(k) || 0) + 1); if (seen.get(k) >= 4) loop = true; }
    // leituras do mesmo passo rodam juntas; o navegador (uma página só) e as escritas vão em ordem
    const results = new Array(calls.length);
    const predictNext = pasteOn() && !last && calls.every(t => early(t.function.name));
    const pend = [];
    for (let i = 0; i < calls.length; i++) {
      const t = calls[i];
      const a = parseArgs(t.function.arguments) || {};
      const st = { name: t.function.name, summary: toolSummary(t.function.name, a), status: 'running' };
      tmsg._sub.push(st); scheduleRender();
      const key = t.function.name + ' ' + normArgs(t.function.arguments);
      const hit = !t.bad && early(t.function.name) ? spec.get(key) || guess.get(key) : null;
      if (hit) { st.spec = spec.get(key) ? true : 'paste'; if (st.spec === 'paste') { guess.delete(key); pStats.hit++; } }
      const run = () => (hit ? hit.p : t.bad ? Promise.resolve({ content: t.bad, isError: true }) : !only.includes(t.function.name) ? Promise.resolve({ content: L('Ferramenta não disponível para o subagente. Use uma destas: {0}', only.join(', ')), isError: true })
        : FILE_MUT.has(t.function.name) ? write(t.function.name, a)
        : t.function.name === 'run_command' ? runCmd(a)
        : t.function.name === 'team_message' && team ? Promise.resolve(coordMail(team.conv, team.id, a.to, a.text))
        : execTool(t.function.name, a, mcpMeta[t.function.name] || {}, tctx, { _askRoot: root, _who: who }))
        .then((r) => {
          results[i] = r; st.status = r.isError ? 'error' : 'ok';
          // 🔮 a leitura que costuma vir depois já começa, enquanto o subagente lê este resultado
          if (predictNext && !r.isError) for (const pr of pastePredict(t.function.name, r.content)) {
            const k = pr.name + ' ' + normArgs(JSON.stringify(pr.args));
            if (!early(pr.name) || guess.has(k)) continue;
            pStats.tried++;
            guess.set(k, { step, at: Date.now(), p: readRun(pr.name, pr.args) });
          }
          // captura de tela: o caminho vai para o cartão (evidência)
          if (!r.isError && /screenshot$/.test(t.function.name)) { const p = /(?:salva em|saved to)\s+(.+?)\s*$/im.exec(String(r.content || ''))?.[1]; if (p) (tmsg.shots ||= []).push(p); }
          scheduleRender();
        });
      if (PARALLEL_READS.has(t.function.name)) pend.push(run());
      else { await Promise.all(pend); pend.length = 0; spec.clear(); guess.clear(); await run(); }
    }
    await Promise.all(pend);
    calls.forEach((t, i) => msgs.push({ role: 'tool', tool_call_id: t.id, content: String(results[i].content).slice(0, 16000) }));
    prevErr = results.some((r) => r?.isError);
  }
  return { content: L('O subagente não concluiu.'), isError: true };
}

/** multi_explore: dispara vários subagentes em paralelo e consolida os relatórios. */
async function runMultiExplore(args, tctx, tmsg) {
  const task = String(args.task || '').trim();
  const subs = Array.isArray(args.subtasks) ? args.subtasks.filter((s) => s && String(s.task).trim()) : [];
  if (!subs.length) return { content: L('multi_explore precisa de pelo menos uma subtarefa.'), isError: true };
  if (subWriteOn(tctx)) { const clash = scopeClash(tctx.ws, subs.map(writeScope)); if (clash) return { content: clash, isError: true }; }
  // prioridade: arg explícito > config do usuário > ilimitado
  let limit = Number(args.maxConcurrentExplorers);
  if (!Number.isFinite(limit) || limit < 1) limit = Number(S.settings?.maxConcurrentExplorers) || subs.length;
  const mainId = tmsg.tool_call_id;
  // o cartão do multi_explore mostra cada agente, onde ele rodou e o relatório dele
  tmsg.subs = subs.map((sub, idx) => ({
    tool_call_id: `${mainId}-sub-${idx}`,
    agentId: `${tmsg.agentId || 'a'}s${idx}`,
    status: 'queued',
    task: String(sub.task),
    where: String(sub.where || ''),
    files: writeScope(sub),
  }));
  scheduleRender();
  const all = new Array(subs.length);
  await teamRun(subs.length, async (i, apiId) => {
    const sub = subs[i], subMsg = tmsg.subs[i];
    subMsg.status = 'running'; scheduleRender();
    let r;
    try { r = await runExplorer({ task: sub.task, where: sub.where || '', files: sub.files }, tctx, subMsg, apiId, tmsg, L('Agente {0}', i + 1)); }
    catch (e) { if (tctx.signal.aborted) throw e; r = { content: String(e.message || e), isError: true }; }
    subMsg.status = r.isError ? 'error' : 'ok';
    subMsg.content = r.content;
    scheduleRender();
    all[i] = { task: String(sub.task), where: String(sub.where || ''), content: r.content, isError: !!r.isError, by: teamBy(subMsg) };
  }, tctx.signal, limit, tctx.conv);
  if (tctx.signal.aborted) return { content: 'Cancelado.', isError: true };
  const sections = all.map((p, i) => {
    const head = `## Agente ${i + 1} (${p.by}): ${p.task}${p.where ? ' (' + p.where + ')' : ''}`;
    return `${head}\n${p.content}`;
  }).join('\n\n---\n\n');
  return {
    content: `# Pesquisa: ${task}\n\n${sections}\n\n---\n\nResponda ao usuário com um relatório consolidado citando achados de cada agente. Se algum agente falhou, mencione e peça se deve reenviar.`,
    isError: false,
  };
}

/* ============================================================ edição por rascunho (fast apply) */
// O modelo escreve só o que muda, com marcadores "... código existente ..." no lugar do resto. O studio acha onde
// o rascunho encaixa pelas linhas de contexto; se cada pedaço começa e termina em linhas que existem no arquivo, a
// troca é direta. Senão, um modelo rápido (função "Aplicar edições", ou a de tarefas de fundo) junta o rascunho só
// no trecho do arquivo onde ele cai, e o resultado é gravado como write_file (com ponto de restauração).
const APPLY_MARK = /^\s*(?:\/\/|#|--|;+|\/\*+|<!--|\*|')?\s*(?:\.\.\.|…)\s*(?:(?:existing|rest|unchanged|same|keep|other|código|codigo|resto|o resto|mantém|mantem|sem mudança)[^\n]*)?(?:\*\/|-->)?\s*$/i;
const sq = (l) => l.trim().replace(/\s+/g, ' ');

function applySketch(orig, sketch) {
  const crlf = orig.includes('\r\n');
  const lines = orig.replace(/\r\n/g, '\n').split('\n');
  const sk = sketch.replace(/\r\n/g, '\n').replace(/^```[\w-]*\n|\n```\s*$/g, '').split('\n');
  // pedaços entre marcadores
  const chunks = [];
  let curC = [];
  for (const l of sk) { if (APPLY_MARK.test(l)) { if (curC.length) chunks.push(curC); curC = []; } else curC.push(l); }
  if (curC.length) chunks.push(curC);
  const trimC = chunks.map((c) => { let a = 0, b = c.length; while (a < b && !c[a].trim()) a++; while (b > a && !c[b - 1].trim()) b--; return c.slice(a, b); }).filter((c) => c.length);
  if (!trimC.length) return { err: L('O rascunho está vazio.') };
  const find = (l, from, min = 4) => { const k = sq(l); if (k.length < min) return -1; for (let i = from; i < lines.length; i++) if (sq(lines[i]) === k) return i; return -1; };
  // onde o rascunho cai: as linhas dele que existem no arquivo, em ordem
  let pos = -1; const hits = [];
  for (const c of trimC) for (const l of c) { const i = find(l, pos + 1); if (i >= 0) { hits.push(i); pos = i; } }
  if (!hits.length) return { err: L('Não achei onde o rascunho encaixa: nenhuma linha dele existe no arquivo. Inclua algumas linhas existentes antes e depois da mudança (sem alterar), com marcadores "// ... código existente ..." no lugar do resto.') };
  // troca direta: cada pedaço começa e termina em linhas do arquivo (em ordem e sem ambiguidade)
  let direct = true; const repl = []; pos = -1;
  for (const c of trimC) {
    // começo: linha existente e sem outra igual antes do fim do pedaço; fim: a primeira ocorrência depois das linhas
    // do meio que existem no arquivo (um "}" curto vale, desde que venha depois delas)
    const a = find(c[0], pos + 1, 1);
    if (a < 0) { direct = false; break; }
    let mid = a;
    for (const l of c.slice(1, -1)) { const i = find(l, mid + 1); if (i >= 0) mid = i; }
    const b = c.length === 1 ? a : find(c[c.length - 1], mid + 1, 1);
    const again = find(c[0], a + 1, 1);
    if (b < 0 || (again >= 0 && again <= b)) { direct = false; break; }
    repl.push([a, b, c]); pos = b;
  }
  if (direct) {
    const out = [...lines];
    for (const [a, b, c] of repl.reverse()) out.splice(a, b - a + 1, ...c);
    return { text: out.join(crlf ? '\r\n' : '\n'), from: repl[repl.length - 1][0] + 1, to: repl[0][1] + 1, how: 'direto' };
  }
  const lo = Math.max(0, Math.min(...hits) - 25); const hi = Math.min(lines.length - 1, Math.max(...hits) + 25);
  if (hi - lo > 700) return { err: L('O rascunho cobre um trecho grande demais do arquivo (linhas {0}–{1}). Divida em edições menores.', lo + 1, hi + 1) };
  return { window: { lo, hi, text: lines.slice(lo, hi + 1).join('\n') }, lines, crlf, sketch: trimC.map((c) => c.join('\n')).join('\n// ... código existente ...\n') };
}

async function runApplyEdit(args, tctx, tmsg) {
  const path = String(args.path || '').trim();
  const edit = String(args.edit ?? args.code ?? args.content ?? '');
  if (!path || !edit.trim()) return { content: L('apply_edit precisa de path e edit (o rascunho com os marcadores).'), isError: true };
  const f = await api(`/api/ws/read?ws=${encodeURIComponent(tctx.ws)}&path=${encodeURIComponent(path)}`, undefined, { signal: tctx.signal }).catch((e) => ({ err: e.message }));
  if (f.err) return { content: L('Não consegui ler {0}: {1}. Para criar um arquivo novo use write_file.', path, f.err), isError: true };
  if (f.binary || f.tooBig) return { content: L('{0} é binário ou grande demais para apply_edit; use edit_file.', path), isError: true };
  const plan = applySketch(f.text || '', edit);
  if (plan.err) return { content: plan.err, isError: true };
  let text = plan.text, from = plan.from, to = plan.to, how = L('troca direta');
  if (!text) {
    // junta com um modelo rápido, só no trecho onde o rascunho cai
    const w = plan.window;
    const sys = L('Você aplica edições em código. Recebe um TRECHO de um arquivo e uma EDIÇÃO em rascunho, em que linhas como "// ... código existente ..." significam "o que já existe aqui, sem mudança". Devolva o TRECHO inteiro com a edição aplicada: mantenha exatamente igual (inclusive espaços e indentação) tudo o que a edição não muda. Responda só com um bloco ``` contendo o trecho final, sem marcadores e sem comentários seus.');
    const user = L('TRECHO (linhas {0}–{1} de {2}):\n```\n{3}\n```\n\nEDIÇÃO:\n```\n{4}\n```', w.lo + 1, w.hi + 1, path, w.text, plan.sketch);
    const msgs = [{ role: 'system', content: sys }, { role: 'user', content: user }];
    const m = { content: '', reasoning: '', tool_calls: [] };
    const ex = { temperature: 0, max_tokens: Math.min(32000, Math.ceil((w.text.length + plan.sketch.length) / 2.5) + 800), _fixed: true, chat_template_kwargs: { enable_thinking: false }, _think: 'off' };
    const p = apiFor('apply') || apiFor('background') || mainApiForChat(tctx.conv)?.id;
    try {
      if (p) await streamApi(msgs, [], m, tctx.signal, null, { ...ex, _p: p, _timeout: 180000 });
      else await sideRun(tctx.conv, ex, () => streamRaw(msgs, [], m, tctx.signal, null, ex));
    } catch (e) { return { content: L('O modelo que aplica a edição falhou: {0}. Use edit_file.', e.message), isError: true }; }
    const out = splitThink(m.content || '').text;
    const block = /```[\w-]*\n([\s\S]*?)\n?```/.exec(out)?.[1] ?? out.trim();
    if (!block.trim() || block.split('\n').some((l) => APPLY_MARK.test(l) && /exist|resto|código|codigo|unchanged|rest/i.test(l))) return { content: L('A junção não saiu limpa (sobrou marcador ou veio vazia). Use edit_file para esta mudança.'), isError: true };
    const ratio = block.length / Math.max(1, w.text.length);
    if (ratio < 0.3 && w.text.length > 400) return { content: L('A junção encolheu demais o trecho ({0}% do original); não gravei para não perder código. Use edit_file.', Math.round(ratio * 100)), isError: true };
    const all = [...plan.lines.slice(0, w.lo), ...block.split('\n'), ...plan.lines.slice(w.hi + 1)];
    text = all.join(plan.crlf ? '\r\n' : '\n');
    from = w.lo + 1; to = w.hi + 1; how = L('juntado por {0}', m.via || L('modelo local'));
  }
  if (text === f.text) return { content: L('O rascunho não muda nada em {0}.', path), isError: true };
  const r = await execTool('write_file', { path, content: text }, { source: 'builtin', mutating: true }, tctx, tmsg);
  if (r.isError) return r;
  const a = (f.text || '').split('\n').length, b = text.split('\n').length;
  if (tctx.ws === S.ws?.path) markFresh(path);
  return { content: L('Aplicado em {0} ({1}; trecho das linhas {2}–{3}; o arquivo foi de {4} para {5} linhas).', path, how, from, to, a, b), isError: false };
}

/* ============================================================ perguntas com sugestões (ask_user) */
S.questions = new Map(); // id da chamada -> texto da primeira pergunta (para a notificação)
S.askDraft = new Map();  // id da chamada -> { sel: [Set], other: [], focus } (sobrevive aos redesenhos)

/** Normaliza o que o modelo mandou: aceita uma pergunta solta, opções em texto e campos faltando. */
function normQuestions(args) {
  let qs = Array.isArray(args?.questions) ? args.questions : args?.question ? [args] : [];
  if (typeof args?.questions === 'string') { try { qs = JSON.parse(args.questions); } catch { qs = []; } }
  return qs.slice(0, 4).map((q) => {
    const options = (Array.isArray(q?.options) ? q.options : []).slice(0, 6)
      .map((o) => (typeof o === 'string' ? { label: o } : { label: String(o?.label ?? o?.text ?? ''), description: String(o?.description ?? '') }))
      // "Outro" vira o campo de escrever, que sempre vem no fim
      .filter((o) => o.label.trim() && !/^(outr[oa]s?|other|something else|algo diferente)\b[\s.:()…-]*$/i.test(o.label.trim()));
    return { question: String(q?.question || '').trim(), header: String(q?.header || '').trim().slice(0, 24), multiSelect: !!q?.multiSelect, options };
  }).filter((q) => q.question);
}

/** "Tal coisa (Recomendado)" -> rótulo limpo + marca. */
function askLabel(label) {
  const m = /\s*\((recomendad[oa]|recommended)\)\s*$/i.exec(label);
  return m ? { text: label.slice(0, m.index).trim(), rec: true } : { text: label, rec: false };
}

/** Ajuste de quanto perguntar (Configurações → Ferramentas), somado à instrução padrão. */
function askLevelNote(conv) {
  if (!S.settings.tools.ask || conv?.noAsk) return '';
  if (S.settings.askLevel === 'pouco') return L('Perguntas (ask_user): pergunte só quando errar a escolha sairia caro ou seria difícil de desfazer; no resto, decida e diga o que decidiu.');
  if (S.settings.askLevel === 'muito') return L('Perguntas (ask_user): antes de começar qualquer tarefa com mais de um caminho razoável, confirme com ask_user a abordagem, o escopo e o formato; em dúvida, pergunte em vez de supor.');
  return '';
}

async function askUser(tctx, tmsg, args) {
  const qs = normQuestions(args);
  if (!qs.length) return { content: L('Passe questions: 1 a 4 perguntas, cada uma com question e 2 a 4 options ({label, description}).'), isError: true };
  const conv = tctx.conv, id = tmsg.tool_call_id;
  tmsg.askQs = qs; tmsg.status = 'question';
  saveConvs(); scheduleRender();
  S.questions.set(id, qs[0].question);
  S.waiting.add(conv.id); renderConvList();
  if (conv.id !== S.curId || S.view !== 'chat') toast(L('"{0}" tem uma pergunta para você', conv.title));
  plugHook('Notification', conv, { message: qs[0].question });
  // em segundo plano, sem ninguém olhando: depois do tempo configurado, segue com a recomendada
  const mins = EXECUTOR ? Number(S.settings.askTimeout) || 0 : 0;
  let timer = 0;
  const a = await Promise.race([
    waitApproval(id, tctx.signal),
    ...(mins ? [new Promise((r) => { timer = setTimeout(() => { S.approvals.delete(id); r({ timeout: mins }); }, mins * 60000); })] : []),
  ]);
  clearTimeout(timer);
  S.questions.delete(id); S.askDraft.delete(id);
  S.waiting.delete(conv.id); renderConvList();
  tmsg.status = 'running';
  if (tctx.signal.aborted) throw new DOMException('abort', 'AbortError');
  if (a?.timeout) {
    tmsg.askA = []; tmsg.askTimeout = a.timeout;
    return { content: L('O usuário não respondeu em {0} min (tarefa em segundo plano). Siga com a opção recomendada de cada pergunta e diga no texto o que escolheu, para ele poder corrigir depois.', a.timeout) };
  }
  if (!a || typeof a !== 'object' || !Array.isArray(a.answers)) {
    tmsg.askA = [];
    return { content: L('O usuário pulou as perguntas. Siga com a opção recomendada (ou a que fizer mais sentido) e diga no texto qual escolheu.') };
  }
  tmsg.askA = a.answers;
  const lines = a.answers.map((x) => {
    const parts = [...(x.chosen || []), ...(x.other ? [L('outra resposta: "{0}"', x.other)] : [])];
    return `- ${x.q}\n  → ${parts.length ? parts.join('; ') : L('(sem resposta)')}`;
  });
  return { content: L('Respostas do usuário:\n{0}\n\nSiga com essas escolhas, sem perguntar de novo.', lines.join('\n')) };
}

/** Resumo curto das respostas (no título do cartão). */
function askSummary(ans, res) {
  if (!ans?.length) return res?.askTimeout ? L('sem resposta, seguiu a recomendada') : L('pulou');
  return ans.map((x) => [...(x.chosen || []), ...(x.other ? [x.other] : [])].join(', ') || '—').join(' · ');
}

/** A pergunta do modelo como dados para o AskQuestions (Vue): opções para tocar, "outra resposta", Pular e Responder. */
function askData(tc, res) {
  const id = tc.id, qs = res?.askQs || normQuestions(parseArgs(tc.function?.arguments));
  // já respondida: pergunta → resposta
  if (res?.status !== 'question') {
    if (!res?.askA) return null;
    if (!res.askA.length) return { id, done: { text: res.askTimeout ? L('Sem resposta em {0} min: o modelo seguiu com a opção recomendada.', res.askTimeout) : L('Você pulou estas perguntas.') } };
    return { id, done: { qa: res.askA.map((x) => ({ q: x.q, a: [...(x.chosen || []), ...(x.other ? [x.other] : [])].join(', ') || '—' })) } };
  }
  let d = S.askDraft.get(id);
  if (!d) { d = { sel: qs.map(() => new Set()), other: qs.map(() => ''), focus: -1, page: 0 }; S.askDraft.set(id, d); }
  if (d.page == null || d.page >= qs.length) d.page = 0;
  return {
    id, draft: d,
    questions: qs.map((q) => ({ question: q.question, header: q.header, options: q.options.map((o) => { const lb = askLabel(o.label); return { text: lb.text, rec: lb.rec, description: o.description || '' }; }) })),
    collect: (dr) => ({ answers: qs.map((q, i) => ({ q: q.question, header: q.header, chosen: q.options.filter((_, j) => dr.sel[i].has(j)).map((o) => askLabel(o.label).text), other: (dr.other[i] || '').trim() })) }),
    answer: (a) => {
      const fn = S.approvals.get(id);
      if (fn) { S.approvals.delete(id); fn(a); } else remoteAnswer(id, a);
      S.askDraft.delete(id);
    },
    labels: {
      question: (n) => L('Pergunta {0}', n), of: (i, n) => L('{0} de {1}', i, n), many: L('marque uma ou mais'), recommended: L('recomendado'),
      other: L('Outra resposta: escreva aqui...'), skip: L('Pular'), skipTitle: L('O modelo segue com a opção recomendada'),
      back: L('Voltar'), next: L('Próxima'), send: L('Responder'),
    },
  };
}

/* ============================================================ caminhos fora da pasta de trabalho
   As ferramentas de arquivo só leem e gravam dentro da pasta de trabalho (e nos anexos). Em vez de só bloquear,
   o servidor marca o erro com [outside:read|write:<caminho>] e aqui o usuário decide: "Permitir" libera a
   pasta só nesta chamada; "Liberar a pasta nesta conversa" guarda em conv.allowDirs ("w:" = também gravar). */
const OUTSIDE_RE = /\n\[outside:(read|write):([^\]\n]+)\]\s*$/;

function allowOf(tctx) {
  return [...new Set([...(tctx.refs || []), ...(tctx.conv?.allowDirs || [])])];
}

function parentDir(p) {
  const i = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/'));
  return i > 0 ? p.slice(0, i) : p;
}

async function outsideGate(name, tctx, tmsg, mode, path) {
  const conv = tctx.conv;
  const dir = ['list_directory', 'search_files', 'create_directory'].includes(name) && mode === 'read' ? path : parentDir(path);
  const entry = (mode === 'write' ? 'w:' : '') + dir;
  const out = { mode, path, dir };
  const root = tmsg?._askRoot;
  const host = !root && (tmsg?.role === 'tool' ? tmsg : tmsg?._cpOwner?.role === 'tool' ? tmsg._cpOwner : null);
  if (!root && !host) return null;
  const id = host ? host.tool_call_id : 'out_' + uid();
  const ask = root ? { id, who: tmsg._who, name, summary: path, outside: out } : null;
  const prevStatus = host?.status;
  if (host) { host.outside = out; host.status = 'approval'; } else (root.asks ||= []).push(ask);
  S.waiting.add(conv.id); renderConvList(); scheduleRender();
  plugHook?.('Notification', conv, { message: L('O agente quer acessar uma pasta fora da de trabalho: {0}', dir) });
  if (conv.id !== S.curId || S.view !== 'chat') toast(L('"{0}" está esperando sua permissão', conv.title));
  const ans = await waitApproval(id, tctx.signal);
  if (host) { delete host.outside; host.status = prevStatus || 'running'; }
  else { root.asks = (root.asks || []).filter((x) => x !== ask); if (!root.asks.length) delete root.asks; }
  if (!conv.messages.some((m) => m.status === 'approval' || m.asks?.length)) S.waiting.delete(conv.id);
  renderConvList(); scheduleRender();
  if (tctx.signal?.aborted || ans === 'deny' || !ans) return null;
  if (ans === 'always') {
    // gravar libera ler também; a mesma pasta não entra duas vezes
    const cur = (conv.allowDirs || []).filter((x) => x !== dir && x !== 'w:' + dir);
    const had = (conv.allowDirs || []).includes('w:' + dir);
    conv.allowDirs = [...cur, had ? 'w:' + dir : entry];
    saveConvs();
  }
  return entry;
}

/* ============================================================ agentes reais (agent_spawn, agent_wait, agent_send, agent_stop)
   Diferente do explore (um loop dentro da ferramenta, só leitura), o agente é uma CONVERSA de verdade, filha desta:
   roda o mesmo runAgent (todas as ferramentas, conectores, skills, memória, compactação, aprovações e especulação),
   na mesma pasta e com as mesmas permissões, em segundo plano (executor), e a mãe segue trabalhando. Dá para abrir a
   conversa do agente, falar com ele, mandar instruções no meio (agent_send) e continuar depois que ele terminou.
   Regras: agentes não criam agentes; até AGENT_MAX rodando por conversa; dois agentes não recebem os mesmos arquivos.
   Quando a mãe está parada e todos os agentes dela terminam, os relatórios voltam sozinhos numa mensagem nova. */
const AGENT_MAX = 4;
/** Espera máxima de agent_wait numa conversa com o usuário (segundos): passa disso, a vez acaba e os relatórios chegam sozinhos. */
const AGENT_WAIT_SOFT = 20;
/** Vagas: agentes rodando ao mesmo tempo numa conversa (Configurações › Ferramentas › Limites; padrão 4, até 8). */
function agentMax() { const n = Math.round(Number(S.settings?.agentMax)); return n >= 1 ? Math.min(8, n) : AGENT_MAX; }
const AGENT_LIVE = new Set(['queued', 'running']);
/** Agentes que um agent_wait está esperando agora: a entrega automática não pega esses. */
const AGENT_WAITING = new Set();
function agentStateLabel(st) {
  return { done: L('concluído'), error: L('deu erro'), stopped: L('parado'), gone: L('apagado'), running: L('ainda rodando'), queued: L('na fila') }[st] || st;
}
function agentConv(id) { return S.convs.find((c) => c.id === id) || null; }
/** Estado do agente: rodando aqui, no executor (bg) ou o que ele gravou ao terminar. */
function agentState(c) {
  if (!c) return 'gone';
  if (running(c)) return 'running';
  if (c.bg?.state === 'running' || c.bg?.state === 'queued') return c.bg.state;
  const st = c.agentOf?.state || 'queued';
  // o executor já terminou (ou falhou) há mais de 1 min e o estado gravado ainda diz rodando: não é trabalho de
  // verdade, o indicador mostra parado (o caso "recarregou a página" é tratado ao carregar as conversas)
  if ((st === 'running' || st === 'queued') && c.bg?.state && c.agentOf?.ts && Date.now() - c.agentOf.ts > AGENT_LOST_MS) return 'stopped';
  return st;
}
const AGENT_LOST_MS = 60000;
function agentReport(c) {
  if (!c) return L('(a conversa do agente foi apagada)');
  if (c.agentOf?.report) return c.agentOf.report;
  const last = c.messages.findLast((m) => m.role === 'assistant' && String(m.content || '').trim());
  return last ? splitThink(String(last.content)).text.trim() : '';
}
/* Resultado do agente com campos fixos (motor único, etapa 1). Passos e arquivos vêm das chamadas de verdade, não do
   texto: o modelo pode esquecer de citar um arquivo, a chamada não. Pendências vêm da seção do relatório. */
const AGENT_WRITE_TOOLS = new Set(['write_file', 'edit_file', 'apply_edit']);
function agentPending(report) {
  const lines = String(report || '').split('\n');
  const i = lines.findIndex((l) => /^\W*(pend[êe]ncias?|o que falta|falta|pending|to ?do)\b/i.test(l));
  if (i < 0) return '';
  const rest = lines[i].replace(/^\W*(pend[êe]ncias?|o que falta|falta|pending|to ?do)\b\W*/i, '').trim();
  const items = rest ? [rest] : [];
  for (const l of lines.slice(i + 1, i + 6)) { if (!/^\s*([-*•]|\d+[.)])\s+/.test(l)) break; items.push(l.replace(/^\s*([-*•]|\d+[.)])\s+/, '').trim()); }
  const text = items.join('; ').replace(/\*\*/g, '').trim();
  return /^(nenhuma?|nada|none|nothing)\b\W*$/i.test(text) ? '' : clipText(text, 300);
}
/* Prova (ideia 1): quem muda arquivos mostra que funciona. A prova vem das chamadas, não do texto: o último
   run_command depois da última mudança, com o código de saída. Mudou arquivos e não rodou nada depois: sem prova. */
const AGENT_NO_PROOF = new Set(['explorar', 'pesquisar', 'revisar']);
/* Capturas (ideia 1, parte 2): o que o agente fez no navegador interno depois da última mudança vira a gravação da
   prova — os passos (abriu, clicou, digitou, apertou) e as capturas que tirou, cada uma com o passo que veio antes. */
const AGENT_PROOF_BROWSER = new Set(['browser_navigate', 'browser_click', 'browser_type', 'browser_press', 'browser_back', 'browser_screenshot']);
function agentProofShots(content) {
  const text = String(content || '');
  const one = /(?:Captura salva em|Screenshot saved to) (.+)$/m.exec(text);
  if (one) return [one[1].trim()];
  return [...text.matchAll(/^- (.+?\.(?:jpe?g|png|webp)) \(/gim)].map((m) => m[1].trim());
}
function agentProofStep(name, a, before) {
  if (name === 'browser_navigate') return L('Abriu {0}', clipText(String(a.url || ''), 80));
  if (name === 'browser_click' || name === 'browser_type') {
    // o nome do elemento vem da última leitura da página ("[3] botão Jogar")
    const label = new RegExp('^\\s*\\[' + Number(a.id) + '\\]\\s*(.+)$', 'm').exec(before || '')?.[1]?.trim();
    const what = clipText(label || '[' + a.id + ']', 60);
    return name === 'browser_click' ? L('Clicou em {0}', what) : L('Digitou "{0}" em {1}', clipText(String(a.text || ''), 40), what);
  }
  if (name === 'browser_press') return L('Apertou {0}', String(a.key || ''));
  if (name === 'browser_back') return L('Voltou à página anterior');
  return L('Capturou a tela');
}
function agentProofOf(c, wrote) {
  let test = null, lastWrite = -1, i = 0, steps = [], shots = [], page = '', t0 = 0;
  const results = new Map();
  for (const m of c.messages || []) if (m.role === 'tool') results.set(m.tool_call_id, m);
  for (const m of c.messages || []) {
    if (m.role !== 'assistant' || !m.tool_calls?.length) continue;
    for (const tc of m.tool_calls) {
      i++;
      const name = tc.function?.name, res = results.get(tc.id);
      if (AGENT_WRITE_TOOLS.has(name) && res && !res.isError && res.status !== 'error') { lastWrite = i; test = null; steps = []; shots = []; t0 = 0; continue; }
      if (!res || res.status === 'running' || res.status === 'approval') continue;
      let a = {};
      try { a = JSON.parse(tc.function.arguments || '{}'); } catch { continue; }
      if (name?.startsWith('browser_') && !res.isError) {
        if (AGENT_PROOF_BROWSER.has(name)) {
          const t = Number(res.ts || m.ts) || 0;
          if (!t0) t0 = t;
          const step = agentProofStep(name, a, page);
          const at = t && t0 ? Math.max(0, Math.round((t - t0) / 1000)) : null;
          if (name !== 'browser_screenshot') steps.push({ text: step, at });
          for (const path of agentProofShots(res.content)) shots.push({ path, step: steps.at(-1)?.text || step, at });
        }
        if (/\[\d+\]/.test(String(res.content || ''))) page = String(res.content);
        continue;
      }
      if (name !== 'run_command') continue;
      if (a.background || !a.command) continue;
      const code = /\[(?:exit code|código de saída) (\S+)/i.exec(String(res.content || ''))?.[1] ?? null;
      if (code === null && !res.isError) continue;
      const out = String(res.content || '').split('\n').slice(1).join('\n').trim();
      test = { cmd: clipText(String(a.command).trim(), 200), ok: !res.isError && code === '0', code: code ?? '?', out: clipText(out.slice(-1500), 1500), at: i };
    }
  }
  const need = wrote && !AGENT_NO_PROOF.has(c.agentOf?.profile || '');
  const p = {};
  if (test && test.at > lastWrite) { delete test.at; p.test = test; }
  if (shots.length) { p.shots = shots.slice(-12); p.steps = steps.slice(-12); }
  if (p.test || p.shots) return p;
  return need ? { missing: true } : null;
}
function agentResult(c) {
  if (!c) return null;
  const files = new Set();
  let steps = 0;
  for (const m of c.messages || []) {
    if (m.role !== 'assistant' || !m.tool_calls?.length) continue;
    steps++;
    for (const tc of m.tool_calls) {
      if (!AGENT_WRITE_TOOLS.has(tc.function?.name)) continue;
      let a = {};
      try { a = JSON.parse(tc.function.arguments || '{}'); } catch { /* argumentos quebrados: a chamada falhou */ }
      const failed = c.messages.some((x) => x.role === 'tool' && x.tool_call_id === tc.id && (x.isError || x.status === 'error'));
      if (a.path && !failed) files.add(String(a.path));
    }
  }
  const looped = c.messages.some((m) => m.role === 'error' && m.reasoningLoop);
  const pending = [agentPending(agentReport(c)), looped ? L('parou por repetição do raciocínio') : ''].filter(Boolean).join('; ');
  return { state: agentState(c), steps, files: [...files].slice(0, 30), limit: c.messages.some((m) => m.role === 'error' && m.limit), pending, level: agentLevelOf(c), looped, proof: agentProofOf(c, files.size > 0) };
}
function agentStepsLabel(n) { return n === 1 ? L('1 passo') : L('{0} passos', n); }
/** O bloco que volta para quem criou o agente: cabeçalho, campos fixos e o relatório. */
function agentResultText(a, c) {
  const r = agentResult(c), st = r?.state || 'gone';
  const head = `## ${a.name} (${a.id}) — ${agentStateLabel(st)}` + (r?.steps ? ' · ' + agentStepsLabel(r.steps) : '') + (r ? ' · ' + L('pensamento {0}', agentLevelLabel(r.level).toLowerCase()) : '');
  if (AGENT_LIVE.has(st)) return head + '\n\n' + L('Segue trabalhando; o relatório chega sozinho quando terminar (para mudar o rumo, use agent_send).');
  if (!r) return head + '\n\n' + agentReport(c);
  const fields = [L('Arquivos alterados: {0}', r.files.length ? r.files.join(', ') : L('nenhum'))];
  if (r.limit) fields.push(L('Parou no limite de passos: o trabalho pode estar incompleto. Para continuar de onde parou, use agent_send com "continue".'));
  if (r.proof?.test) fields.push(L('Prova: `{0}` {1} (código {2})', r.proof.test.cmd, r.proof.test.ok ? L('passou') : L('falhou'), r.proof.test.code));
  if (r.proof?.shots?.length) fields.push(L('Capturas da prova: {0}', r.proof.shots.map((s) => s.path + ' (' + s.step + ')').join('; ')));
  if (r.proof?.missing) fields.push(L('Prova: nenhuma. Mudou arquivos sem rodar um teste ou comando depois; confira antes de confiar (ou peça com agent_send).'));
  if (r.pending) fields.push(L('Pendências: {0}', r.pending));
  return head + '\n' + fields.join('\n') + '\n\n' + clipText(agentReport(c) || L('(terminou sem relatório)'), 12000);
}
function agentErr(msg, ...a) { return { content: L(msg, ...a), isError: true }; }
function agentPathHit(a, b) {
  const n = (p) => String(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const x = n(a), y = n(b);
  return x === y || x.startsWith(y + '/') || y.startsWith(x + '/');
}
// IDs tipados mantêm a escolha do @ mesmo com nomes iguais ou após restaurar a fila.
function agentTargets() {
  const entries = agentPersonas().map(persona => ({
    id: 'persona:' + persona.id, name: persona.name, persona, aliases: [persona.name, persona.id],
    label: L('Personalidade'), desc: persona.agent.desc || L('Personalidade'),
  }));
  for (const model of S.models.models || []) {
    const remote = String(model.model || '').startsWith('remote:');
    const api = remote && apiById(model.model.slice(7));
    const name = model.name || api?.name || model.id;
    entries.push({ id: 'model:' + model.id, name, model, unavailable: remote && !api?.ready,
      aliases: [name, model.id, api?.name, api?.model, api?.id].filter(Boolean),
      label: remote ? L('API') : L('Modelo local'), desc: api?.model || model.id });
  }
  for (const entry of entries) {
    const modelId = entry.persona?.agent.modelId;
    if (modelId) entry.unavailable = !entries.some(t => t.model?.id === modelId && !t.unavailable);
  }
  return entries;
}

function resolveAgentTarget(value, { modelsOnly = false, exactOnly = false } = {}) {
  const key = norm(String(value || '').trim().replace(/^@/, ''));
  if (!key) return {};
  const targets = agentTargets().filter(t => !modelsOnly || t.model);
  const direct = targets.find(t => t.id === value);
  if (direct) return direct;
  const exact = targets.filter(t => t.aliases.some(a => norm(a) === key));
  if (!exact.length && /^(persona|model):/.test(key)) return {};
  const matches = exact.length || exactOnly || key.length < 3 ? exact : targets.filter(t => t.aliases.some(a => norm(a).includes(key)));
  if (matches.length > 1) return { error: L('Mais de um agente corresponde a “{0}”. Escolha pelo menu @.', value) };
  return matches[0] || {};
}
/** Põe o agente para rodar: no executor (segundo plano) e, sem executor, nesta página mesmo. */
async function agentStart(c) {
  c.bg = observeState({ state: 'queued', at: Date.now() });
  c.updatedAt = Date.now();
  saveConvsNow(true);
  try {
    await uiFlush();
    await api('/api/jobs/start', { conv: c.id, title: c.title, origin: typeof DEV_ID !== 'undefined' ? DEV_ID : '' });
  } catch {
    c.bg = null; saveConvsNow(true);
    runAgent(c).catch(() => {});
  }
}

/** Cria a conversa do agente, filha de P (sem pôr para rodar). opts: task, name, files, persona, model, ws, groups,
 *  delivered (quem criou já pega o relatório, como o /coordenar), extra (texto a mais na nota). */
function agentCreate(P, opts) {
  const persona = opts.persona || null;
  const spec = persona?.agent?.on ? persona.agent : null;
  const files = opts.files || [];
  const groups = (opts.groups || spec?.groups || []).filter((g) => TOOL_GROUPS.includes(g));
  const model = opts.model || (spec?.modelId ? (S.models.models || []).find((m) => m.id === spec.modelId) : null);
  const note = (opts.route ? L('(Você é um agente criado pela conversa "{0}". Responda somente à tarefa recebida.', P.title) : L('(Você é um agente criado pela conversa "{0}" para esta tarefa. Ninguém está olhando agora e ninguém responde perguntas no meio: decida sozinho e trabalhe até terminar.', P.title))
    + (files.length ? ' ' + L('Só altere estes arquivos: {0}.', files.join(', ')) : '')
    + (opts.extra ? ' ' + opts.extra : '')
    + ' ' + L('Termine com um relatório curto, nesta ordem: Resposta (o que fez ou descobriu), Arquivos alterados, Conferência (como conferiu) e Pendências (o que falta, ou "nenhuma").)');
  const content = opts.task + '\n\n' + note;
  const id = uid();
  const c = observeConversation({
    id, title: opts.name + ' · ' + clipText(opts.task.split('\n')[0], 60), messages: [{ role: 'user', content, parts: [{ t: 'text', v: content }], refs: [], ts: Date.now() }],
    createdAt: Date.now(), updatedAt: Date.now(), autoApprove: !!P.autoApprove, confirmChanges: [...(P.confirmChanges || [])], projectId: P.projectId || null,
    ...(opts.route ? { approval: P.approval } : {}),
    privateWorkspace: false, workspace: opts.ws || wsOf(P), ...(P.forkWs && !opts.ws ? { forkWs: P.forkWs } : {}),
    personaId: persona ? persona.id : P.personaId ?? null, modelId: model?.id || P.modelId || null, ...agentThinkFor(P, model, AGENT_PROFILES[opts.profile]),
    agentOf: { parent: P.id, name: opts.name, files, ...(opts.route ? { route: opts.route } : {}), ...(groups.length ? { groups } : {}), ...(opts.team ? { team: opts.team } : {}), ...(opts.pool ? { pool: true } : {}), state: 'queued', ts: Date.now() },
  });
  S.convs.unshift(c);
  P.agents = [...(P.agents || []), { id, name: opts.name, files, ts: Date.now(), ...(opts.targetId ? { targetId: opts.targetId } : {}), ...(opts.persistent ? { persistent: true } : {}), ...(opts.delivered ? { delivered: true } : {}), ...(opts.iso ? { iso: opts.iso } : {}) }];
  return c;
}
/** Espera um agente terminar (ou o sinal parar: aí para o agente também). Devolve { state, report }. */
async function agentUntilDone(id, signal, secs = 3600) {
  const until = Date.now() + secs * 1000;
  AGENT_WAITING.add(id);
  try {
    while (Date.now() < until && AGENT_LIVE.has(agentState(agentConv(id)))) {
      if (signal?.aborted) {
        const c = agentConv(id);
        if (c) { if (running(c)) stop(c); else await api('/api/jobs/answer', { stop: c.id }).catch(() => {}); c.agentOf = { ...c.agentOf, state: 'stopped' }; }
        throw new DOMException('abort', 'AbortError');
      }
      await new Promise((ok) => setTimeout(ok, 1500));
    }
  } finally { AGENT_WAITING.delete(id); }
  const c = agentConv(id);
  return { state: agentState(c), report: agentReport(c) };
}
// O agente só solicita. A conversa-mãe valida a autorização de novo ao receber o
// relatório e executa a próxima etapa pelo fluxo normal de permissões.
const MAX_HANDOFFS = 2;
function beginAgentFlow(conv, request) {
  const ids = [...new Set(activeAgentParts(request, conv).map(p => p.id))];
  const edges = (conv.agentRoster || []).filter(r => r.source && r.source !== r.id && !r.paused && r.mode !== 'once')
    .map(r => ({ from: r.source, to: r.id, after: !!r.after }));
  return request.agentFlow ||= { id: uid(), visited: ids, edges, count: 0 };
}

function allowedHandoffs(parent, flow, source) {
  if (!flow || flow.count >= MAX_HANDOFFS || !canMentionAgent(parent)) return [];
  const rows = parent.agentRoster || [];
  const active = id => rows.find(r => r.id === id && !r.paused && r.mode !== 'once');
  if (!active(source)) return [];
  const targets = agentTargets();
  return flow.edges.filter(e => {
    const row = active(e.to);
    return e.from === source && !flow.visited.includes(e.to) && row?.source === source &&
      !!row.after === e.after && targets.some(t => t.id === e.to && !t.unavailable);
  }).map(e => active(e.to));
}

function agentRoute(parent, flow, targetId) {
  if (!targetId) return null;
  const row = parent.agentRoster?.find(r => r.id === targetId);
  if (!row || row.paused) return null;
  const recipients = allowedHandoffs(parent, flow, targetId).filter(r => !r.after)
    .map(r => ({ id: r.id, name: r.name, role: r.role || '' }));
  return { id: targetId, policy: rosterPolicy(row), flow: flow?.id, role: row.role?.trim(), recipients };
}

function delegateTool(conv) {
  const recipients = conv.agentOf?.route?.recipients;
  if (!recipients?.length) return null;
  return { type: 'function', function: {
    name: 'agent_delegate',
    description: L('Solicite ajuda após concluir sua etapa. Escolha um ID autorizado. Destinatários: {0}', JSON.stringify(recipients)),
    parameters: { type: 'object', properties: {
      target: { type: 'string', enum: recipients.map(r => r.id) }, task: { type: 'string', maxLength: 1500 },
    }, required: ['target', 'task'], additionalProperties: false },
  } };
}

function requestHandoff(child, args) {
  const route = child.agentOf?.route;
  const task = String(args?.task || '').trim();
  if (!task || task.length > 1500 || !route?.flow || !route.recipients.some(r => r.id === args.target) ||
      route.pending?.length >= MAX_HANDOFFS || route.pending?.some(p => p.target === args.target))
    return agentErr('Delegação indisponível ou repetida. Conclua sua etapa sem tentar novamente.');
  const pending = [...(route.pending || []), { target: args.target, task }];
  child.agentOf = { ...child.agentOf, route: { ...route, pending } };
  saveConvs();
  return { content: L('Solicitação registrada. Termine seu relatório sem aguardar o outro agente.') };
}

function collectHandoffs(parent, list) {
  const handoffs = [];
  let routed = false;
  for (const a of list) {
    const child = agentConv(a.id), route = child?.agentOf?.route;
    if (!route?.flow || child.agentOf.parent !== parent.id || a.targetId !== route.id) continue;
    routed = true;
    if (a.detached || agentState(child) !== 'done' || !child.agentOf.report || wsOf(child) !== wsOf(parent)) continue;
    const flow = parent.messages.findLast(m => m.agentFlow?.id === route.flow)?.agentFlow;
    for (const row of allowedHandoffs(parent, flow, route.id)) {
      if (flow.count >= MAX_HANDOFFS || handoffs.length >= agentMax()) break;
      const task = row.after ? row.role?.trim() || L('Revise a entrega e informe o que ainda falta.')
        : route.pending?.find(p => p.target === row.id)?.task;
      if (!task) continue;
      flow.visited.push(row.id);
      flow.count++;
      handoffs.push({ flow: flow.id, source: route.id, fromName: a.name, after: !!row.after, id: row.id, name: row.name,
        task: task + '\n\n' + L('Relatório de {0} para referência: {1}', a.name, clipText(child.agentOf.report, 5000)) });
    }
  }
  return routed ? { routed: true, handoffs } : {};
}

function pendingHandoffs(parent, request) {
  if (!request?.agentReports || !request.routed || !canMentionAgent(parent)) return [];
  const active = id => parent.agentRoster?.find(r => r.id === id && !r.paused && r.mode !== 'once');
  return (request.handoffs || []).filter(h => active(h.source) && active(h.id)?.source === h.source &&
    !!active(h.id).after === h.after);
}

/* Perfis do motor (etapa 3): um só jeito de delegar. O perfil escolhe as ferramentas (por grupo), o modelo e a instrução;
   a autonomia continua com a conversa e com a barra. Os trabalhadores do /coordenar usam os mesmos nomes de papel. */
const AGENT_PROFILES = {
  explorar: { level: 'eco', groups: ['read', 'todo', 'history'], api: 'explorer', note: 'Perfil Explorar: só leia e procure, sem alterar nada. No relatório, diga o que encontrou com caminhos e linhas.' },
  pesquisar: { level: 'eco', groups: ['read', 'web', 'todo', 'history'], api: 'explorer', note: 'Perfil Pesquisar: leia, procure e pesquise na web, sem alterar arquivos. Cite as fontes no relatório.' },
  implementar: { groups: null, api: '', note: 'Perfil Implementar: faça a mudança e, depois da última alteração, rode o teste ou o comando que prova que funciona (com run_command); o resultado mostra essa saída como prova. Se a mudança aparece no navegador (página, app web, jogo), abra com browser_navigate, use como uma pessoa usaria e tire browser_screenshot do que funciona: as capturas viram a gravação da prova. Sem prova ele sai marcado "sem prova". Depois relate.' },
  testar: { groups: ['read', 'shell', 'code', 'todo'], api: '', note: 'Perfil Testar: rode os testes e comandos que conferem o trabalho, sem corrigir o código. Relate o que passou e o que falhou, com a saída.' },
  revisar: { level: 'high', groups: ['read', 'todo'], api: 'auditor', note: 'Perfil Revisar: revise o trabalho pedido sem alterar nada. Termine com VEREDITO: APROVADO ou VEREDITO: REPROVADO e o motivo.' },
};
/* Nível de pensamento dos agentes (etapa 7). Quatro degraus, a mesma escala do seletor da conversa:
   Desligado, Econômico (pensa no plano, depois de erro e no relatório; direto no meio), Médio e Alto.
   Padrão: o do perfil (explorar/pesquisar Econômico, revisar Alto); sem perfil, o da conversa (modo e tamanho, no
   máximo Alto); com um modelo diferente do da conversa, o que você usou por último naquele modelo.
   Desce quando o problema é o pensamento (recusa, teto, laço); sobe um degrau, uma vez, quando o problema é a
   entrega (parou no limite, deu erro, revisão reprovou) e alguém manda continuar. */
const AGENT_LEVELS = ['off', 'eco', 'med', 'high'];
const AGENT_LEVEL_THINK = { off: { think: 'off' }, eco: { think: 'eco', thinkLen: 'med' }, med: { think: 'on', thinkLen: 'med' }, high: { think: 'on', thinkLen: 'long' } };
function agentLevelLabel(lv) { return { off: L('Desligado'), eco: L('Econômico'), med: L('Médio'), high: L('Alto') }[lv] || lv; }
/** O degrau em que a conversa (ou o agente) está, pela escolha gravada nela ou pela memória do modelo. */
function agentLevelOf(c) {
  const t = typeof thinkOf === 'function' ? thinkOf(c) : c?.think;
  if (t === 'off') return 'off';
  if (t === 'eco' || t === 'sand') return 'eco';
  const len = typeof thinkLen === 'function' ? thinkLen(c) : c?.thinkLen;
  return ['long', 'xhigh', 'max'].includes(len) ? 'high' : 'med';
}
/** { think, thinkLen } para um agente novo, ou {} (fica com a memória do modelo dele). */
function agentThinkFor(P, model, profile) {
  if (profile?.level) return { ...AGENT_LEVEL_THINK[profile.level] };
  if (model && model.id !== (P.modelId || null)) return {};
  const t = P.think, len = typeof thinkLen === 'function' ? thinkLen(P) : P.thinkLen;
  return { ...(t ? { think: t } : {}), ...(len ? { thinkLen: ['xhigh', 'max'].includes(len) ? 'long' : len } : {}) };
}
/** Põe o agente num degrau (escolha na aba ou subida automática). */
function agentSetLevel(c, lv) {
  const v = AGENT_LEVEL_THINK[lv];
  if (!c || !v) return;
  c.think = v.think;
  if (v.thinkLen) c.thinkLen = v.thinkLen; else delete c.thinkLen;
}

/** Modelo do perfil: a API da função (exploradores, auditor) quando há uma pronta; senão o da conversa. */
function agentProfileModel(p) {
  const a = p?.api && typeof apiFor === 'function' ? apiFor(p.api) : null;
  return a ? (S.models.models || []).find((m) => m.model === 'remote:' + a.id) || null : null;
}

/** Personas que podem ser chamadas como agente (agent_spawn com agent). */
function agentPersonas() { return (S.personas || []).filter((p) => p.agent?.on); }
/** Nota do sistema: os agentes sob medida que existem e quando usar cada um. */
// Sem rota, a execução pertence ao motor original (metas, equipes e orquestrações).
function agentPolicy(conv) {
  const route = conv?.agentOf?.route;
  return route ? rosterPolicy(route) : null;
}

// as ferramentas da equipe não mexem em arquivos: o Assistente também pega, comenta e marca tarefas do quadro
const ASSISTANT_TOOLS = new Set(['read_file', 'list_directory', 'search_files', 'read_skill_file', 'agent_delegate', 'team_tasks', 'team_claim', 'team_done', 'team_message']);
function agentToolAllowed(conv, name, info) {
  if (agentPolicy(conv) !== 'assistant') return true;
  return ASSISTANT_TOOLS.has(name) && info?.source === 'builtin' && !info.mutating &&
    (name !== 'agent_delegate' || !!conv.agentOf.route.recipients?.length);
}

function agentsNote(conv, groups) {
  const policy = agentPolicy(conv);
  if (policy) {
    const role = conv.agentOf.route.role;
    const instruction = policy === 'assistant'
      ? L('Analise apenas o necessário e apresente sugestões. Não altere arquivos, não execute comandos e não invente tarefas.')
      : policy === 'specialist'
      ? L('Execute apenas a tarefa recebida dentro da sua função. Se faltar escopo ou houver conflito, relate a dúvida e pare. Não inicie melhorias por conta própria.')
      : L('Planeje, execute e valide a tarefa recebida até concluir ou encontrar um bloqueio. Respeite sua função e as permissões.');
    return [role && L('Sua função nesta conversa: {0}', role), instruction].filter(Boolean).join('\n');
  }
  if (conv.agentOf || !groups.includes('explore')) return '';
  const list = agentPersonas().filter(p => !conv.agentRoster?.some(r => r.id === 'persona:' + p.id && r.paused));
  const notes = [];
  const roles = (conv.agentRoster || []).filter(r => !r.paused && r.role?.trim()).map(r => ({ name: r.name, role: r.role }));
  if (roles.length) notes.push(L('Funções dos agentes nesta conversa: {0}', JSON.stringify(roles)));
  if (list.length) notes.push(L('# Agentes sob medida (agent_spawn com agent)') + '\n' + list.map((p) => `- ${p.name}: ${p.agent.desc || (p.prompt || '').split('\n')[0]}`).join('\n'));
  // passar a vez (etapa 4): quem está com a vez sabe que pode devolver; com agentes na barra, o líder sabe que pode passar
  if (conv.handoff) notes.push(L('Você está com a vez nesta conversa como {0}, passada pelo líder{1}. Converse direto com o usuário dentro da sua função. Quando terminar, ou se o assunto sair dela, devolva com agent_handoff to: "líder".', conv.handoff.name, conv.handoff.why ? ' (' + conv.handoff.why + ')' : ''));
  else if (conv.agentRoster?.some((r) => !r.paused) && !conv.orch && !conv.coord) notes.push(L('Mantenha a liderança e sintetize as contribuições. Só use agent_handoff se o usuário pedir para falar diretamente com outro agente.'));
  // equipe: trabalho com várias partes vai para o quadro, e os agentes pegam de lá
  if (conv.agentMode === 'team' && !conv.orch && !conv.coord && !conv.team?.board?.length) notes.push(L('Modo Equipe ligado nesta conversa: para trabalho com várias partes, escreva as tarefas com team_board e chame agentes com agent_spawn pool: true; eles pegam uma de cada vez, inclusive as que ficam livres depois. Para falar com um agente, use agent_send.'));
  else if (!conv.orch && !conv.coord && !teamModeOff(conv) && (conv.team || conv.agents?.length || conv.agentRoster?.length)) notes.push(conv.team?.board?.length
    ? L('Quadro da equipe desta conversa: {0} tarefa(s), {1} aberta(s). Veja e atualize com team_board; agentes chamados daqui pegam tarefas dele e mandam recados para "líder".', conv.team.board.length, conv.team.board.filter((t) => t.status === 'open').length)
    : L('Trabalho com várias partes independentes: escreva as tarefas com team_board e chame agentes com agent_spawn pool: true (ou os da barra); eles pegam uma de cada vez, conferem e marcam.'));
  if (!conv.orch && !conv.coord) {
    const available = (conv.agents || []).filter(a => a.persistent && agentCompatible(conv, a, agentConv(a.id)));
    if (available.length) notes.push(L('Para continuar uma tarefa relacionada ou pedir uma segunda revisão, use agent_send com o ID abaixo. Para trabalho independente, use outro nome com agent_spawn.') + '\n' +
      available.slice(-8).map(a => JSON.stringify({ id: a.id, name: a.name, files: (a.files || []).slice(0, 6) })).join('\n'));
  }
  return notes.join('\n');
}

// Identidade local à conversa. Nunca herdar uma equipe, cópia isolada ou outro projeto.
function agentCompatible(P, a, c, includeLive = false) {
  return !a.detached && !P.agentRoster?.some(r => r.id === a.targetId && r.paused) &&
    c?.agentOf?.parent === P.id && !a.iso && (!c.agentOf.team || (c.agentOf.team === P.id && !P.orch)) && !c.agentOf.review &&
    ((agentState(c) === 'done' && a.delivered) || (includeLive && AGENT_LIVE.has(agentState(c)))) && wsOf(c) === wsOf(P) &&
    (c.projectId || null) === (P.projectId || null) && (c.forkWs?.dir || null) === (P.forkWs?.dir || null);
}

function sameAgentScope(left, right) {
  return JSON.stringify([...left].sort()) === JSON.stringify([...right].sort());
}

/** Pedido que pede edição ou execução (para avisar quando vai para um agente que só lê). */
const AGENT_EDIT_ASK = /\b(implement|edit|alter|cri[ae]|crie|adicion|acrescent|corrij|corrig|escrev|atualiz|mud[ae]|refator|remov|apag|instal|rod[ae]|execut|fix|add|create|write|update|change|refactor|remove|run)\w*/i;
async function runAgentSpawn(tctx, args, tmsg) {
  const P = tctx.conv;
  if (P.agentOf) return agentErr('Agentes não criam agentes. Faça você mesmo, ou diga no relatório o que falta para a conversa que criou você.');
  const task = String(args.task || '').trim();
  if (!task) return agentErr('Passe task: o pedido completo (o agente não vê esta conversa).');
  const kids = (P.agents || []).map((a) => ({ a, c: agentConv(a.id) }));
  const live = kids.filter((k) => AGENT_LIVE.has(agentState(k.c)));
  const orch = orchOn(P);
  const max = orch ? orchMaxLive() : agentMax();
  const files = (Array.isArray(args.files) ? args.files : []).map((f) => String(f).trim()).filter(Boolean).slice(0, 40);
  // orquestrador: arquivos que se cruzam não barram; o agente novo vai para uma cópia isolada (orchSpawnPrep)
  if (!orch) for (const k of live) for (const f of files) {
    const g = (k.a.files || []).find((x) => agentPathHit(x, f));
    if (g) return agentErr('"{0}" já é do agente "{1}", que ainda está rodando. Dê outros arquivos, ou espere ele terminar.', f, k.a.name);
  }
  const profileId = String(args.profile || '').trim().toLowerCase();
  const profile = AGENT_PROFILES[profileId] || null;
  if (profileId && !profile) return agentErr('Perfil "{0}" não existe. Perfis: {1}.', args.profile, Object.keys(AGENT_PROFILES).join(', '));
  const target = args.agent ? resolveAgentTarget(args.agent) : {};
  if (target.error) return { isError: true, content: target.error };
  if (args.agent && !target.id) return agentErr('Agente indisponível. Escolha uma personalidade ou modelo pelo menu @.');
  const persona = target.persona || null;
  const selected = args.model ? resolveAgentTarget(args.model, { modelsOnly: true }) : target;
  if (selected.error) return { isError: true, content: selected.error };
  if (args.model && !selected.model) return agentErr('Modelo "{0}" não existe. Modelos: {1}', args.model, (S.models.models || []).map((m) => m.name).filter(Boolean).slice(0, 20).join(', '));
  if (target.model && args.model && target.model.id !== selected.model.id)
    return agentErr('Agente indisponível. Escolha uma personalidade ou modelo pelo menu @.');
  const model = selected.model || null;
  if (selected.unavailable)
    return agentErr('Agente indisponível. Escolha uma personalidade ou modelo pelo menu @.');
  if (P._dry) return { content: L('(Teste) Criaria o agente para: {0}', clipText(task, 200)) };
  const name = String(args.name || '').trim().slice(0, 40) || target.name || L('agente {0}', kids.length + 1);
  const targetId = !P.orch && !P.coord && (target.id || selected.id);
  const association = targetId && P.agentRoster?.find(r => r.id === targetId);
  if (association?.paused) return agentErr('Retome o agente pausado antes de chamá-lo.');
  const flow = tctx.flows?.get(targetId);
  if (tctx.flows && !flow) return agentErr('Delegação indisponível ou repetida. Conclua sua etapa sem tentar novamente.');
  const route = agentRoute(P, flow, targetId);
  const once = association?.mode === 'once';
  const persistent = !once && !P.orch && !P.coord && !!(String(args.name || '').trim() || targetId);
  const check = !orch && typeof args.check === 'string' ? args.check.trim() : '';
  const assignment = check ? task + '\n\n' + L('Como conferir: {0}', check) : task;
  // uma instância por agente associado: se ele já está rodando nesta conversa, o pedido entra no próximo passo dele
  // (com a tarefa no quadro), em vez de abrir outro agente com o mesmo nome e estado separado
  const twin = targetId && !args.fresh && !orch && !P.coord && kids.findLast(({ a, c }) => a.targetId === targetId && !a.detached && c?.agentOf?.parent === P.id && AGENT_LIVE.has(agentState(c)));
  if (twin) {
    const autoId = await teamAutoTask(P, twin.a.name, assignment, args.part);
    twin.c.agentOf = agentActivation({ ...twin.c.agentOf, finalOnly: false, ...(autoId ? { autoTask: autoId } : {}) }, 'pedido', clipText(args.part || task, 120));
    return runAgentSend(tctx, { id: twin.a.id, message: assignment + (autoId ? '\n\n' + teamAutoNote(autoId) : '') }, tmsg, route);
  }
  if (persistent && !args.fresh) {
    const spec = persona?.agent?.on ? persona.agent : null;
    const modelId = model?.id || S.models.models?.find(m => m.id === spec?.modelId)?.id || P.modelId || null;
    const groups = (spec?.groups || []).filter(g => TOOL_GROUPS.includes(g));
    const match = kids.findLast(({ a, c }) => a.persistent && (!a.targetId || a.targetId === targetId) && a.name.toLowerCase() === name.toLowerCase() &&
      agentCompatible(P, a, c, !!association) && c.personaId === (persona?.id || P.personaId || null) && c.modelId === modelId &&
      sameAgentScope(a.files, files) && sameAgentScope(c.agentOf.groups || [], groups));
    if (match) {
      if (association && !match.a.targetId) match.a.targetId = targetId;
      // toda delegação vira tarefa no quadro, em nome dele (cria o quadro se ainda não há)
      const autoId = await teamAutoTask(P, match.a.name, assignment, args.part);
      if (autoId) match.c.agentOf = { ...match.c.agentOf, autoTask: autoId };
      // a conversa tem quadro (ou pediu pool): o agente retomado entra na equipe dela
      const joins = !teamModeOff(P) && (teamModeOn(P) || args.pool) && !match.c.agentOf.team;
      if (joins) match.c.agentOf = { ...match.c.agentOf, team: P.id, ...(args.pool ? { pool: true } : {}) };
      else if (args.pool && match.c.agentOf.team === P.id) match.c.agentOf = { ...match.c.agentOf, pool: true, wakes: 0 };
      // as notas da equipe vão como nota oculta: a mensagem dele continua sendo o pedido
      const notes = [joins ? teamNote(args.pool, 'líder') : '', joins && args.pool ? teamPoolNote() : '', autoId ? teamAutoNote(autoId) : ''].filter(Boolean);
      if (notes.length) match.c.messages.push({ role: 'user', hidden: true, note: true, content: notes.join('\n\n'), ts: Date.now() });
      const message = assignment;
      const sent = await runAgentSend(tctx, { id: match.a.id, message }, tmsg, route);
      if (sent.isError) return sent;
      if (args.wait) return runAgentWait(tctx, { ids: [match.a.id], timeout: args.timeout }, tmsg);
      return { content: sent.content + ' (id ' + match.a.id + ')' };
    }
  }
  if (live.length >= max) return agentErr('Já há {0} agentes rodando nesta conversa (o máximo). Espere algum terminar (agent_wait) antes de criar outro.', live.length);
  let prep = null;
  if (orch) {
    prep = await orchSpawnPrep(P, args, tctx, files, live);
    if (prep.err) return agentErr(prep.err);
    P.orch.spawned = (P.orch.spawned || 0) + 1;
  }
  if (once) {
    detachAgent(P, targetId);
    P.agentRoster = P.agentRoster.filter(r => r.id !== targetId);
  }
  // perfil Assistente com um pedido de edição: ele só vai ler e sugerir; avisa na conversa como mudar (uma vez por agente)
  if (route?.policy === 'assistant' && targetId && !P.assistantWarned?.[targetId] && AGENT_EDIT_ASK.test(String(args.part || assignment))) {
    P.assistantWarned = { ...(P.assistantWarned || {}), [targetId]: true };
    P.messages.push({ role: 'notice', content: L('{0} está com o perfil Assistente: só lê e sugere, sem editar nem rodar comandos. Para ele implementar, abra a pílula dele e mude a autonomia para Especialista ou Autônomo.', name), ts: Date.now() });
  }
  // toda delegação vira tarefa no quadro, em nome do agente (cria o quadro se ainda não há); com pool ele só pega do quadro
  const autoId = !orch && !P.coord && !args.pool ? await teamAutoTask(P, name, assignment, args.part) : null;
  // equipe da conversa: com quadro (team_board) ou pool, o agente pega tarefas dele e troca recados com o líder
  const joinTeam = !orch && !P.coord && !teamModeOff(P) && (teamModeOn(P) || args.pool);
  const teamExtra = joinTeam ? teamNote(args.pool, 'líder') + (args.pool ? ' ' + teamPoolNote() : '') + (autoId ? ' ' + teamAutoNote(autoId) : '') : '';
  const profileExtra = profile ? L(profile.note) : '';
  const c = agentCreate(P, { profile: profile ? profileId : undefined, persistent, targetId, route, task: prep ? prep.task : assignment, name, files, persona, model: model || prep?.model || (profile && !persona ? agentProfileModel(profile) : null) || null, ws: prep?.ws || undefined, iso: prep?.iso || undefined, extra: [profileExtra, prep?.extra || teamExtra].filter(Boolean).join(' '), team: prep?.team || (joinTeam ? P.id : undefined), pool: !!args.pool, ...(profile?.groups && !persona?.agent?.groups?.length ? { groups: profile.groups } : {}) });
  if (profile) c.agentOf = { ...c.agentOf, profile: profileId };
  if (autoId) c.agentOf = { ...c.agentOf, autoTask: autoId };
  c.agentOf = agentActivation(c.agentOf, 'pedido', clipText(args.part || task, 120));
  if (tmsg) tmsg.agents = [c.id];
  await agentStart(c);
  agentWatch();
  const id = c.id;
  if (orch) orchEvent(P, 'spawn', L('criou "{0}"{1}', name, (c.modelId ? ' · ' + (convModel(c)?.name || '') : '') + (prep?.iso ? ' · ' + L('cópia isolada') : '')));
  if (orch) return { content: L('Agente "{0}" criado (id {1}){2} e trabalhando. Crie os outros independentes agora e encerre a vez: o relatório chega sozinho, como evento.', name, id, (c.modelId ? ' · ' + (convModel(c)?.name || '') : '') + (prep?.iso ? ' · ' + L('cópia isolada') : '')) };
  if (args.wait) return runAgentWait(tctx, { ids: [id], timeout: args.timeout }, tmsg);
  return { content: L('Agente "{0}" criado (id {1}) e trabalhando em segundo plano, na mesma pasta. Siga com outra coisa; o relatório vem com agent_wait (ou sozinho, numa mensagem nova, se você terminar antes). Para corrigir o rumo dele: agent_send.', name, id) };
}

async function runAgentWait(tctx, args, tmsg) {
  const P = tctx.conv;
  const mine = P.agents || [];
  let ids = (Array.isArray(args.ids) ? args.ids : []).map(String).filter((id) => mine.some((a) => a.id === id));
  if (!ids.length) ids = mine.filter((a) => !a.delivered || AGENT_LIVE.has(agentState(agentConv(a.id)))).map((a) => a.id);
  if (!ids.length) return { content: L('Nenhum agente para esperar nesta conversa.') };
  if (tmsg) tmsg.agents = ids;
  // Numa conversa com o usuário a espera é curta e não prende a conversa: depois de AGENT_WAIT_SOFT segundos (ou
  // na hora, se o usuário mandou mensagem ou se já esperou nesta resposta) devolve o estado e o modelo encerra a
  // vez; os relatórios chegam sozinhos (agentWatch). Meta e orquestração continuam esperando (o juiz precisa deles).
  const soft = !(P.goal?.status === 'active') && !orchOn(P);
  const asked = Math.min(3600, Math.max(5, Number(args.timeout) || 600));
  const secs = soft ? (tctx.agentWaited ? 0 : Math.min(asked, AGENT_WAIT_SOFT)) : asked;
  const until = Date.now() + secs * 1000;
  for (const id of ids) AGENT_WAITING.add(id);
  try {
    while (Date.now() < until && !tctx.signal?.aborted) {
      if (ids.every((id) => !AGENT_LIVE.has(agentState(agentConv(id))))) break;
      if (soft && P.queue?.length) break;
      scheduleRender();
      await new Promise((ok) => setTimeout(ok, 1000));
    }
  } finally { for (const id of ids) AGENT_WAITING.delete(id); }
  const out = [];
  for (const id of ids) {
    const a = mine.find((x) => x.id === id), c = agentConv(id), st = agentState(c);
    const done = !AGENT_LIVE.has(st);
    if (done) a.delivered = true;
    out.push(agentResultText(a, c));
  }
  saveConvs();
  const still = ids.some((id) => AGENT_LIVE.has(agentState(agentConv(id))));
  // esperou e eles seguem rodando: outra espera nesta mesma resposta volta na hora (o modelo não fica aguardando)
  if (soft) tctx.agentWaited = still;
  const note = soft && still ? '\n\n' + L('(Os agentes seguem trabalhando. Encerre sua vez agora com uma frase curta ao usuário dizendo o que eles estão fazendo; não chame agent_wait de novo. Os relatórios chegam sozinhos quando terminarem, e você continua a partir deles.)') : '';
  return { content: agentVagas(P) + '\n\n' + out.join('\n\n') + note };
}

/** A prova pronta para desenhar (cartão da conversa e aba Agentes): selo verde, vermelho ou o aviso sem prova. */
function agentProofView(c, res) {
  const p = res?.proof;
  if (!c || !p || agentState(c) !== 'done') return null;
  const P = agentConv(c.agentOf?.parent);
  const shots = (p.shots || []).map((s) => agentProofShot(c, s));
  const open = (p.test || shots.length || res.files?.length || c.todos?.length) ? (tab) => { overlays().proof = agentProofViewer(c, res, tab); } : null;
  const queued = agentCommentList(c).length;
  // o cartão do resultado (como no esboço): passos, arquivos, pendências e de onde veio a prova
  const names = (res.files || []).map((f) => basename(f));
  const card = {
    title: L('Prova'), steps: (p.steps || []).slice(-3).map((s) => s.text),
    source: shots.length ? L('gravado no navegador do studio') : p.test ? L('saída do teste') : '',
    rows: [names.length && { k: L('Arquivos'), v: names.slice(0, 4).join(', ') + (names.length > 4 ? ' +' + (names.length - 4) : '') }, { k: L('Pendências'), v: res.pending || L('nenhuma') }].filter(Boolean),
    missing: L('{0} terminou sem prova: mudou arquivos, mas não mostrou que funciona.', c.agentOf?.name || ''),
  };
  const base = { card, shot: shots[0] || null, more: shots.length > 1 ? shots.length : 0, open, openLabel: L('Ver a prova'), comment: open ? () => open(res.files?.length ? 'files' : 'shots') : null, commentLabel: queued ? L('Comentários ({0})', queued) : L('Comentar') };
  if (p.test) {
    const cmd = agentCmdShort(p.test.cmd);
    return { ...base, kind: p.test.ok ? 'ok' : 'fail', icon: svg(p.test.ok ? 'check' : 'alert'), label: p.test.ok ? L('{0} passou', cmd) : L('{0} falhou', cmd), title: p.test.cmd + '\n\n' + p.test.out };
  }
  if (shots.length) return { ...base, kind: 'ok', icon: svg('check'), label: shots.length === 1 ? L('1 captura') : L('{0} capturas', shots.length), title: (p.steps || []).map((s) => s.text).join('\n') };
  return { card, kind: 'missing', icon: '', label: L('sem prova'), title: L('Mudou arquivos sem rodar um teste ou comando depois.'),
    ask: P ? () => agentAskProof(P, c.id) : null, askLabel: L('Pedir prova'), open: null, comment: open ? () => open('files') : null, commentLabel: queued ? L('Comentários ({0})', queued) : L('Comentar') };
}
/** O comando no selo: curto como está ("npm test"); laço, script ou várias linhas viram "o teste". */
function agentCmdShort(cmd) {
  const s = String(cmd || '').trim();
  return !s.includes('\n') && s.length <= 30 && !/[{};|]|foreach|for\s*\(/i.test(s) ? s : L('o teste');
}
/** Uma captura da prova: carrega a imagem da pasta do agente quando alguém for desenhá-la. */
function agentProofShot(c, s) {
  const ws = wsOf(c);
  return { path: s.path, step: s.step, at: s.at, title: basename(s.path),
    load: () => loadImg(s.path, ws).then((src) => src || '') };
}
/* Comentários (ideia 4): comentar uma linha das mudanças, um item do plano ou uma captura; os comentários esperam
   numa fila do agente e vão juntos, numa mensagem só (agent_send). Terminado, o agente continua de onde parou. */
const AGENT_COMMENT_LISTS = new WeakSet();
function agentCommentList(c) {
  const cur = c.agentOf.comments;
  if (cur && AGENT_COMMENT_LISTS.has(cur)) return cur;
  const list = observeState(Array.isArray(cur) ? cur : []);
  AGENT_COMMENT_LISTS.add(list);
  c.agentOf.comments = list;
  return list;
}
function agentCommentWhere(x) {
  if (x.kind === 'file') return x.line ? L('Em {0}, linha {1}', x.path, x.line) : L('Em {0}', x.path);
  if (x.kind === 'plan') return L('No plano, "{0}"', x.item);
  // o agente vê o ponto: o arquivo da captura (analyze_image) e o lugar em porcentagem da largura e da altura
  return L('Na captura {0} ({1}, arquivo {2}), no ponto a {3}% da largura e {4}% da altura', x.shot, [x.time, x.step].filter(Boolean).join(' · '), x.path, x.x, x.y);
}
/** A mensagem que leva os comentários ao agente. */
function agentCommentsText(list) {
  const items = list.map((x, i) => `${i + 1}. ${agentCommentWhere(x)}${x.quote ? ' (`' + clipText(x.quote.trim(), 160) + '`)' : ''}: ${x.text.trim()}`);
  const shots = list.some((x) => x.kind === 'shot') ? '\n' + L('Para ver os pontos marcados, abra as capturas com analyze_image.') : '';
  return L('Comentários sobre o seu trabalho. Ajuste o que cada um pede, confira de novo (com a prova) e relate o que mudou:') + '\n' + items.join('\n') + shots;
}
async function agentSendComments(c) {
  const P = agentConv(c.agentOf?.parent), list = agentCommentList(c);
  if (!P || !list.length) return false;
  const r = await runAgentSend({ conv: P }, { id: c.id, message: agentCommentsText(list) }, null);
  if (r.isError) { toast(r.content, 'err'); return false; }
  list.splice(0);
  toast(L('Comentários enviados a {0}.', c.agentOf.name));
  saveConvs(); AGENTS_TICK.n++;
  return true;
}
/** As mudanças de um arquivo do agente, em trechos com 3 linhas de contexto e os números da linha. */
/** O primeiro ponto de restauração de um arquivo do agente: o da primeira chamada que o alterou (o ponto guarda o
 *  caminho absoluto, a chamada o caminho como o modelo escreveu); sem ele, procura pelo fim do caminho. */
async function agentFirstCheckpoint(c, path) {
  const results = new Map();
  for (const m of c.messages || []) if (m.role === 'tool') results.set(m.tool_call_id, m);
  for (const m of c.messages || []) {
    if (m.role !== 'assistant') continue;
    for (const tc of m.tool_calls || []) {
      if (!AGENT_WRITE_TOOLS.has(tc.function?.name)) continue;
      let a = {};
      try { a = JSON.parse(tc.function.arguments || '{}'); } catch { continue; }
      const res = results.get(tc.id);
      if (String(a.path) === path && res?.cps?.length && !res.undone) return res.cps[0];
    }
  }
  const n = (p) => String(p || '').replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
  const want = n(path);
  const list = await api('/api/checkpoints', { conv: c.id });
  const items = Object.entries(list || {}).filter(([, v]) => { const p = n(v.path); return p === want || p.endsWith('/' + want); })
    .sort((x, y) => String(x[1].at || '').localeCompare(String(y[1].at || '')));
  return items[0]?.[0] || null;
}
async function agentFileDiff(c, path) {
  const id = await agentFirstCheckpoint(c, path);
  if (!id) return { note: L('A diferença deste arquivo não está mais guardada.') };
  const r = await api('/api/checkpoints/diff', { conv: c.id, id });
  if (r.error) return { note: r.error };
  if (r.before?.tooBig || r.after?.tooBig) return { note: L('Arquivo grande demais para mostrar a diferença.') };
  if (r.before?.binary || r.after?.binary) return { note: L('Arquivo binário: a diferença não é mostrada.') };
  if (r.after === null) return { note: L('O arquivo não existe mais.') };
  const a = typeof r.before?.text === 'string' ? r.before.text : '', b = typeof r.after?.text === 'string' ? r.after.text : '';
  if (a === b) return { note: L('Sem diferença: o arquivo está igual ao original.') };
  const ops = lineDiff(a, b);
  let na = 0, nb = 0;
  const rows = ops.map(([t, text]) => { if (t !== '+') na++; if (t !== '-') nb++; return { t, text, n: t === '-' ? na : nb }; });
  const keep = new Set();
  rows.forEach((x, i) => { if (x.t !== ' ') for (let k = i - 3; k <= i + 3; k++) keep.add(k); });
  const out = [];
  rows.forEach((x, i) => { if (!keep.has(i)) return; if (out.length && !keep.has(i - 1)) out.push({ sep: true, key: 's' + i }); out.push({ ...x, key: x.t + x.n + ':' + i }); });
  return { rows: out.slice(0, 600), plus: rows.filter((x) => x.t === '+').length, minus: rows.filter((x) => x.t === '-').length };
}
/** O visualizador do resultado (Gravação, Teste, Mudanças, Plano), com a fila de comentários: dados prontos para o
 *  ProofViewer.vue. */
function agentProofViewer(c, res, tab) {
  const p = res.proof || {};
  const shots = (p.shots || []).map((s) => agentProofShot(c, s));
  const todos = (c.todos || []).map((t, i) => ({ id: 'p' + i, text: t.text, done: t.status === 'completed' || t.status === 'done' }));
  const tabs = [shots.length && { id: 'shots', label: L('Gravação') }, p.test && { id: 'test', label: L('Teste') }, res.files?.length && { id: 'files', label: L('Mudanças') }, todos.length && { id: 'plan', label: L('Plano') }].filter(Boolean);
  const at = (n) => n == null ? '' : Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
  const queue = agentCommentList(c), name = c.agentOf?.name || c.title;
  return {
    key: c.id + ':' + Date.now(), title: (p.test || shots.length ? L('Prova · {0}', name) : L('Resultado · {0}', name)), tabs, tab: tabs.some((t) => t.id === tab) ? tab : tabs[0]?.id,
    test: p.test ? { ...p.test, label: p.test.ok ? L('passou') : L('falhou'), codeLabel: L('código {0}', p.test.code) } : null,
    badge: p.test ? { ok: p.test.ok, text: agentCmdShort(p.test.cmd) + ' ' + (p.test.ok ? L('passou') : L('falhou')) } : null,
    shots: shots.map((s) => ({ ...s, time: at(s.at) })),
    steps: (p.steps || []).map((s) => ({ ...s, time: at(s.at) })),
    files: (res.files || []).map((f) => ({ path: f, name: basename(f) })),
    diff: (path) => agentFileDiff(c, path).catch((e) => ({ note: e.message || String(e) })),
    todos,
    queue,
    where: (x) => agentCommentWhere(x),
    add: (x) => { queue.push({ id: uid(), ...x, text: String(x.text || '').trim() }); saveConvs(); },
    remove: (id) => { const i = queue.findIndex((x) => x.id === id); if (i >= 0) queue.splice(i, 1); saveConvs(); },
    send: () => agentSendComments(c),
    openConv: () => { overlays().proof = null; selectConv(c.id); },
    labels: { close: L('Fechar'), steps: L('Passos'), noSteps: L('Sem passos no navegador.'), prev: L('Anterior'), next: L('Próxima'), command: L('Comando'), output: L('Saída'), files: L('Arquivos alterados'), openConv: L('Abrir a conversa do agente'), shot: (i, n) => L('Captura {0} de {1}', i, n),
      comment: L('Comentar'), commentLine: (n) => L('Comentar a linha {0}', n), placeholder: L('O que o agente deve mudar aqui?'), save: L('Guardar'), cancel: L('Cancelar'), remove: L('Remover'),
      ready: (n) => n === 1 ? L('1 comentário pronto') : L('{0} comentários prontos', n), sendTo: L('Enviar ao agente {0}', name), sending: L('Enviando…'),
      hint: L('Junta tudo numa mensagem só. O agente continua de onde parou.'), pin: (n) => L('Comentário {0}', n), pinHint: L('Toque na imagem para comentar um ponto'), pinHere: L('Comentar neste ponto'), yours: L('Seus comentários'), lineHint: L('Toque numa linha para comentar.'), loading: L('Carregando a diferença…'), plan: L('Plano do agente') },
  };
}
/** "Pedir prova": o recado que pede ao agente para mostrar que funciona. */
function agentProofAsk(c) {
  const visual = c && agentLooksVisual(c, agentResultOf(c)?.files || []);
  return L('Mostre que funciona: rode agora (com run_command) o teste ou o comando que prova a sua mudança e relate a saída. Se algo falhar, corrija e rode de novo.')
    + (visual ? ' ' + L('A mudança aparece no navegador: suba o projeto se precisar (servidor com run_command em segundo plano), abra com browser_navigate, use como uma pessoa usaria (clique, digite, aperte as teclas) e tire browser_screenshot de cada coisa funcionando. As capturas viram a gravação da prova.') : '');
}
/** O resultado guardado do agente; nos guardados antes da prova existir, só a prova é calculada de novo. */
function agentResultOf(c) {
  const stored = c?.agentOf?.result;
  if (!stored) return agentResult(c);
  return 'proof' in stored ? stored : { ...stored, proof: agentResult(c)?.proof ?? null };
}
/* A mudança tem cara de interface (página, jogo, tela)? Pela extensão do arquivo, ou por um .js/.ts num pedido que
   fala de tela, página ou jogo. Os arquivos de teste não contam. */
const AGENT_VISUAL_EXT = /\.(html?|css|scss|vue|jsx|tsx|svelte)$/i;
function agentLooksVisual(c, files) {
  const real = (files || []).filter((f) => !/(^|[\\/])(tests?|__tests__)[\\/]|\.(test|spec)\./i.test(f));
  if (real.some((f) => AGENT_VISUAL_EXT.test(f))) return true;
  if (!real.some((f) => /\.(m?js|ts)$/i.test(f))) return false;
  // o projeto tem página: o agente leu ou mexeu num .html (index.html de um jogo web, por exemplo)
  for (const m of c.messages || []) for (const tc of m.tool_calls || []) if (/\.html?\b/i.test(tc.function?.arguments || '')) return true;
  const P = agentConv(c.agentOf?.parent);
  const ask = [c.messages?.find((m) => m.role === 'user')?.content, P?.messages?.findLast((m) => m.role === 'user' && !m.hidden)?.content].join(' ');
  return /\b(jogo|game|clone|p[áa]gina|page|site|website|tela|screen|navegador|browser|bot[ãa]o|button|interface|ui|html|canvas|webgl|three|3d|layout|visual|personagem|player|level|fase|sprite|anima)/i.test(ask);
}
/* Prova dentro do próprio agente (vale para agent_wait, Equipe, Orquestrador e o executor): quando ele vai
   encerrar tendo mudado arquivos, o studio confere a prova e, se faltar, pede uma vez antes do relatório. Devolve
   a nota a mandar, ou '' quando a prova está boa (ou não dá para provar com as ferramentas que ele tem). */
function agentProofGap(c, toolNames) {
  if (!c?.agentOf || c.agentOf.proofAsked || AGENT_NO_PROOF.has(c.agentOf.profile || '')) return '';
  const r = agentResult(c);
  if (!r?.files?.length) return '';
  const canRun = toolNames.includes('run_command'), canSee = toolNames.includes('browser_navigate') && toolNames.includes('browser_screenshot');
  const visual = canSee && agentLooksVisual(c, r.files);
  const needTest = canRun && !r.proof?.test;
  const needShots = visual && !r.proof?.shots?.length;
  if (!needTest && !needShots) return '';
  const parts = [];
  if (needTest) parts.push(L('rode agora (com run_command) o teste ou o comando que prova a sua mudança; se algo falhar, corrija e rode de novo'));
  if (needShots) parts.push(L('a mudança aparece no navegador: suba o projeto se precisar (servidor com run_command em segundo plano), abra com browser_navigate, use como uma pessoa usaria (clique, digite, aperte as teclas) e tire browser_screenshot de cada coisa funcionando'));
  return L('(Nota do studio: antes do relatório, mostre que funciona — {0}. O que você rodar e capturar agora vira a prova no resultado; sem isso ele sai marcado "sem prova". Depois relate.)', parts.join('; '));
}
/** O agente terminou e o studio pede a prova uma vez antes de entregar: mudou arquivos sem prova, ou mudou algo que
 *  aparece no navegador e não tirou capturas. */
function agentNeedsProofAsk(c, r) {
  if (!c?.agentOf || c.agentOf.proofAsked || r?.state !== 'done' || AGENT_NO_PROOF.has(c.agentOf.profile || '') || !r.files?.length) return false;
  return !!(r.proof?.missing || (!r.proof?.shots?.length && agentLooksVisual(c, r.files)));
}
const AGENT_PROOF_PENDING = new Set();
async function agentAskProof(P, id, auto) {
  AGENT_PROOF_PENDING.add(id);
  try {
    const r = await runAgentSend({ conv: P }, { id, message: agentProofAsk(agentConv(id)) }, null);
    if (!auto || r.isError) toast(r.isError ? r.content : L('Pedido de prova enviado.'), r.isError ? 'err' : undefined);
  } finally {
    AGENT_PROOF_PENDING.delete(id);
    saveConvs(); AGENTS_TICK.n++;
  }
}
async function runAgentSend(tctx, args, tmsg, route) {
  const P = tctx.conv;
  const a = (P.agents || []).find((x) => x.id === String(args.id || ''));
  if (!a) return agentErr('Agente "{0}" não é desta conversa. Agentes: {1}', args.id, (P.agents || []).map((x) => x.id + ' (' + x.name + ')').join(', ') || '-');
  if (a.detached || P.agentRoster?.some(r => r.id === a.targetId && r.paused))
    return agentErr('Agente pausado ou removido desta conversa.');
  const c = agentConv(a.id);
  if (!c) return agentErr('A conversa do agente "{0}" foi apagada.', a.name);
  const text = String(args.message || '').trim();
  if (!text) return agentErr('Passe message.');
  if (P._dry) return { content: L('(Teste) Criaria o agente para: {0}', clipText(text, 200)) };
  const st = agentState(c);
  if (c.agentOf?.parent !== P.id) return agentErr('Agente "{0}" não é desta conversa. Agentes: {1}', args.id, '');
  const nextRoute = route ?? agentRoute(P, null, a.targetId);
  if (AGENT_LIVE.has(st) && nextRoute && agentPolicy(c) !== nextRoute.policy)
    return agentErr('Aguarde a tarefa atual terminar antes de enviar outra com o novo perfil.');
  if (!P.orch && !P.coord && !AGENT_LIVE.has(st)) {
    const live = P.agents.filter(x => AGENT_LIVE.has(agentState(agentConv(x.id))));
    if (live.length >= agentMax()) return agentErr('Já há {0} agentes rodando nesta conversa (o máximo). Espere algum terminar (agent_wait) antes de criar outro.', live.length);
    if (wsOf(P) !== wsOf(c) || (P.projectId || null) !== (c.projectId || null) || (P.forkWs?.dir || null) !== (c.forkWs?.dir || null))
      return agentErr('O espaço de trabalho mudou. Crie outro agente.');
    for (const other of live) for (const file of a.files || []) {
      if (other.files?.some(path => agentPathHit(path, file)))
        return agentErr('"{0}" já é do agente "{1}", que ainda está rodando. Dê outros arquivos, ou espere ele terminar.', file, other.name);
    }
    // Limite por pedido real, mesmo quando os relatórios acordam a conversa várias vezes.
    const request = P.messages.findLast(m => m.role === 'user' && !m.hidden && !m.agentReports);
    if (request) {
      const requestId = request.syncId || (request.agentRequestId ||= uid());
      const rounds = a.requestId === requestId ? a.rounds || 0 : 0;
      if (rounds >= 2) return agentErr('Limite de revisões atingido. Informe o resultado e as pendências ao usuário.');
      a.requestId = requestId;
      a.rounds = rounds + 1;
    }
    if (nextRoute) c.approval = P.approval;
    c.autoApprove = !!P.autoApprove;
    c.confirmChanges = [...(P.confirmChanges || [])];
  }
  if (tmsg) tmsg.agents = [a.id];
  const item = { content: text, parts: [{ t: 'text', v: text }], refs: [], qid: uid() };
  if (running(c)) { c.queue = [...(c.queue || []), { ...item, id: uid(), ts: Date.now(), now: true }]; saveConvs(); return { content: L('Mensagem entregue a "{0}": entra no próximo passo dele.', a.name) }; }
  if (st === 'running') { await api('/api/jobs/answer', { say: c.id, item }); return { content: L('Mensagem entregue a "{0}": entra no próximo passo dele.', a.name) }; }
  if (st === 'queued') return agentErr('"{0}" ainda não começou. Mande de novo daqui a pouco.', a.name);
  // terminou: continua com todo o contexto que já tinha. A entrega falhou (parou no limite, deu erro, revisão
  // reprovou)? Sobe um degrau de pensamento, uma vez por agente.
  let bump = '';
  const failed = st === 'error' || agentResult(c)?.limit || (a.reviewed && !a.reviewed.ok);
  if (failed && !c.agentOf?.levelUp) {
    const from = agentLevelOf(c), to = AGENT_LEVELS[Math.min(AGENT_LEVELS.length - 1, AGENT_LEVELS.indexOf(from) + 1)];
    if (to !== from) { agentSetLevel(c, to); c.agentOf = { ...c.agentOf, levelUp: { from, to, at: Date.now() } }; bump = ' ' + L('Pensamento: {0} → {1}.', agentLevelLabel(from), agentLevelLabel(to)); }
  }
  c.messages.push({ role: 'user', ...item, ts: Date.now() });
  c.agentOf = agentActivation({ ...c.agentOf, route: nextRoute, state: 'queued', checking: false, report: '', ts: Date.now(), finished: null, finalOnly: false }, 'retomado', clipText(text, 120));
  a.delivered = false;
  // orquestrador: trabalho novo na cópia isolada precisa de revisão nova
  delete a.reviewed; delete a.reviewer;
  await agentStart(c);
  agentWatch();
  return { content: L('"{0}" voltou a trabalhar com a sua mensagem (com todo o contexto que já tinha). O relatório novo vem com agent_wait.', a.name) + bump };
}

/** Para um agente (aqui ou no executor) e devolve ao quadro as tarefas que ele segurava. Devolve se ele estava rodando. */
async function agentStopOne(P, a, why, back) {
  const c = agentConv(a.id);
  if (!c) return false;
  const was = AGENT_LIVE.has(agentState(c));
  if (was) {
    if (running(c)) stop(c);
    else { await api('/api/jobs/answer', { stop: c.id }).catch(() => {}); if (c.bg?.state === 'queued') c.bg = null; }
    c.agentOf = agentActivation({ ...c.agentOf, state: 'stopped' }, why);
  }
  if (P.team?.board?.length && typeof teamApi === 'function') {
    const me = String(c.agentOf?.name || a.name).toLowerCase();
    const mine = P.team.board.filter((t) => t.status === 'claimed' && String(t.owner).toLowerCase() === me);
    for (const t of mine) await teamApi(P.id, 'done', { who: c.agentOf?.name || a.name, id: t.id, status: 'open', result: back }).catch(() => {});
    if (mine.length) P.team = { ...P.team, board: (await teamApi(P.id, 'list').catch(() => ({}))).tasks || P.team.board, ts: Date.now() };
  }
  return was;
}

async function runAgentStop(tctx, args, tmsg) {
  const P = tctx.conv;
  const list = (P.agents || []).filter((a) => !args.id || a.id === String(args.id));
  if (!list.length) return agentErr('Nenhum agente com esse id nesta conversa.');
  if (tmsg) tmsg.agents = list.map((a) => a.id);
  const stopped = [];
  for (const a of list) if (await agentStopOne(P, a, 'parado', L('Devolvida: o agente foi parado.'))) stopped.push(a.name);
  saveConvsNow(true);
  return { content: (stopped.length ? L('Parado(s): {0}.', stopped.join(', ')) : L('Nenhum agente estava rodando.')) + ' ' + agentVagas(P) };
}

/** "Vagas: 1/4 em uso." para as respostas das ferramentas de agentes. */
function agentVagas(P) {
  const live = (P.agents || []).filter((a) => !a.detached && AGENT_LIVE.has(agentState(agentConv(a.id)))).length;
  return L('Vagas: {0}/{1} em uso.', live, orchOn(P) ? orchMaxLive() : agentMax());
}

/** agent_list: os agentes desta conversa (e os de cada um, quando houver), com estado, tarefa, passos e campos. */
function agentListRow(a, c, indent, depth) {
  const r = agentResult(c), st = r?.state || 'gone';
  const ask = c?.messages?.findLast((m) => m.role === 'user' && !m.hidden && !m.note);
  const task = clipText(String(ask?.content || '').split('\n')[0].trim(), 100);
  let row = `${indent}- ${a.name} (${a.id})` + (c?.agentOf?.profile ? ` [${c.agentOf.profile}]` : '') + ` — ${agentStateLabel(st)}` + (r?.steps ? ' · ' + agentStepsLabel(r.steps) : '') + (task ? ' · ' + task : '');
  if (r && !AGENT_LIVE.has(st)) {
    const bits = [L('arquivos: {0}', r.files.length ? r.files.slice(0, 6).join(', ') : L('nenhum'))];
    if (r.limit) bits.push(L('parou no limite'));
    if (r.pending) bits.push(L('pendências: {0}', clipText(r.pending, 120)));
    row += `\n${indent}  ` + bits.join(' · ');
  }
  if (depth < 3) for (const k of (c?.agents || []).filter((x) => !x.detached)) row += '\n' + agentListRow(k, agentConv(k.id), indent + '  ', depth + 1);
  return row;
}
async function runAgentList(tctx) {
  const P = tctx.conv;
  const mine = (P.agents || []).filter((a) => !a.detached);
  if (!mine.length) return { content: agentVagas(P) + '\n' + L('Nenhum agente nesta conversa ainda. Crie com agent_spawn.') };
  const rows = mine.slice(-20).map((a) => agentListRow(a, agentConv(a.id), '', 1));
  return { content: agentVagas(P) + '\n' + rows.join('\n') + '\n\n' + L('Para falar com um agente: agent_send com o id. Para o relatório completo: agent_wait.') };
}

/** Fim de uma rodada do agente (aqui ou no executor): grava o estado e o relatório para a mãe. */
function agentAfterRun(conv, aborted) {
  const last = conv.messages.at(-1);
  const state = aborted ? 'stopped' : last?.role === 'error' ? 'error' : 'done';
  let report = agentReport({ ...conv, agentOf: null }) || (last?.role === 'error' ? String(last.content || '') : '');
  // sem relatório de verdade (só narração do próximo passo): avisa quem lê, em vez de passar por relatório
  if (state === 'done' && !agentLooksFinal(report)) report = L('(O agente terminou sem relatório final. Última mensagem dele:)') + '\n\n' + report;
  conv.agentOf = { ...conv.agentOf, state, checking: false, report: clipText(report, 20000), finished: Date.now() };
  const result = agentResult(conv);
  conv.agentOf.result = { steps: result.steps, files: result.files, limit: result.limit, pending: result.pending, level: result.level, proof: result.proof };
  if (agentNeedsProofAsk(conv, result)) conv.agentOf.proofAsk = true;
  // a tarefa automática dele no quadro: se ele não marcou, o studio marca
  if (typeof teamAutoClose === 'function') teamAutoClose(conv, state);
}

/** Mãe parada e todos os agentes dela terminaram: os relatórios voltam numa mensagem nova e ela continua. */
let AGENT_WATCH = 0;
function agentWatch() {
  if (EXECUTOR || AGENT_WATCH) return;
  AGENT_WATCH = setInterval(() => {
    let any = false;
    for (const P of S.convs) {
      // orquestrador: um evento por agente que termina (não espera todos) e lembrete quando nada mais roda
      if (P.orch?.status === 'active') { any = true; if (P.id === S.curId && (P.agents || []).some((a) => !a.delivered)) scheduleRender(); orchTick(P); continue; }
      if (P.orch) continue; // uma equipe pausada não pode acordar pelo caminho de agentes avulsos
      // equipe da conversa (etapa 2): colegas ociosos acordam com tarefa livre ou recado; enquanto houver o que
      // distribuir, o relatório ao líder espera (a conversa principal não acorda a cada tarefa)
      const teamBusy = teamTick(P);
      if (teamBusy) any = true;
      const list = (P.agents || []).filter((a) => !a.delivered && !AGENT_WAITING.has(a.id));
      if (!list.length) continue;
      any = true;
      if (P.id === S.curId) scheduleRender();
      // prova (etapa 1 da correção): antes de entregar, o studio pede uma vez a prova que faltou
      for (const a of list) {
        const c = agentConv(a.id);
        if (!c?.agentOf?.proofAsk || AGENT_PROOF_PENDING.has(a.id) || agentState(c) !== 'done') continue;
        c.agentOf.proofAsked = true;
        delete c.agentOf.proofAsk;
        agentAskProof(P, a.id, true);
      }
      if (list.some((a) => AGENT_PROOF_PENDING.has(a.id) || AGENT_LIVE.has(agentState(agentConv(a.id))))) continue;
      if (teamBusy || running(P) || P.bg) continue;
      for (const a of list) a.delivered = true;
      const body = L('Os agentes que você criou terminaram. Relatórios:') + '\n\n' + list.map((a) => agentResultText(a, agentConv(a.id))).join('\n\n') + '\n\n' + L('(Mensagem automática do studio. Confira o trabalho deles e continue a tarefa; se já estiver tudo pronto, responda ao usuário com o resultado.)');
      const routing = collectHandoffs(P, list);
      const transfers = routing.handoffs?.map(h => L('Delegação de {0} para {1}', h.fromName, h.name)) || [];
      const content = [body, ...transfers].join('\n');
      P.messages.push({ role: 'user', ...routing, content, parts: [{ t: 'text', v: content }], refs: [], ts: Date.now(), agentReports: list.map((a) => a.id) });
      P.updatedAt = Date.now();
      saveConvs();
      if (P.id === S.curId) renderMessages(false);
      (bgMode() ? startBg(P) : runAgent(P)).catch(() => {});
    }
    if (!any) { clearInterval(AGENT_WATCH); AGENT_WATCH = 0; }
  }, 2000);
}
