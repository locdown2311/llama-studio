/* ============================================================ robôs
   Robôs com nome e uma função só (ler email, vigiar um site, resumir notícias...), no estilo do Grok Bot. Cada
   um é um perfil (função, tarefa de quando acorda, ferramentas, conectores, aprovação, limite por dia, modelo) e
   tem uma conversa própria, que é o canal com você: ele posta o que fez ali, e você responde ali para corrigir.
   Acorda por horário (a Agenda do studio, no executor em segundo plano: funciona com a janela fechada, o studio
   na bandeja) ou na hora, pelo botão. O caderno (bot_memory) guarda as preferências que você ensinou e entra no
   prompt dele em toda execução. Os perfis ficam em "bots" no estado da interface; o caderno e a contagem do dia
   ficam na conversa (o executor grava nela). */

S.bots = store.get('bots', []);
function saveBots() { store.set('bots', S.bots); uiFlush(); }
// horário de um robô que não existe mais sai da Agenda
{
  const ids = new Set(S.bots.map((b) => b.id));
  const n = S.schedules.length;
  S.schedules = S.schedules.filter((x) => !x.botId || ids.has(x.botId));
  if (S.schedules.length !== n && !new URLSearchParams(location.search).has('executor')) saveSchedules();
}
// chefe de gabinete criado antes da 3.3.21 ganha Ler arquivos e Pesquisar (o modelo novo já nasce com eles)
{
  let changed = false;
  for (const b of S.bots) {
    if (!b.observe) continue;
    b.groups ||= [];
    for (const g of ['read', 'web']) if (!b.groups.includes(g)) { b.groups.push(g); changed = true; }
  }
  if (changed && !new URLSearchParams(location.search).has('executor')) saveBots();
}
// chefe de gabinete criado antes da 3.3.37 ganha o resumo da manhã e a faxina semanal
setTimeout(() => {
  if (new URLSearchParams(location.search).has('executor')) return;
  for (const b of S.bots || []) if (b.observe && b.on !== false && ((b.brief !== false && !S.schedules.some((x) => x.id === 'bot-' + b.id + '-brief')) || (b.tidy !== false && !S.schedules.some((x) => x.id === 'bot-' + b.id + '-tidy')))) botSyncSchedule(b);
}, 3000);
function botOf(conv) { return conv?.botId ? S.bots.find((b) => b.id === conv.botId) || null : null; }
function botConv(b) { return b?.convId ? S.convs.find((c) => c.id === b.convId) || null : null; }

const BOT_COLORS = ['#5b5bd6', '#0e7490', '#2f9e58', '#c2410c', '#b4366b', '#7c4dcc', '#a16207', '#475569'];
// ferramentas que fazem sentido escolher por robô (o resto entra pelos conectores)
const BOT_GROUPS = () => [
  ['web', L('Pesquisar e abrir páginas')], ['read', L('Ler arquivos')], ['write', L('Criar arquivos')], ['edit', L('Editar arquivos')],
  ['email', L('Email (ler e rascunhar)')], ['monitor', L('Estado do PC')], ['image', L('Imagens (editar e gerar)')], ['shell', L('Rodar comandos')], ['browser', L('Navegador')], ['computer', L('Controlar o PC')], ['notebook', L('Caderno de notas')], ['artifact', L('Artefatos')],
];

/** Ferramentas por grupo, do servidor (POST /api/tools já devolve o grupo em meta).
    Cacheada: a lista só muda quando o studio atualiza. */
let botToolsCache = null;
function botFirstSentence(s) {
  let t = String(s || '').trim();
  const i = t.indexOf('. ');
  if (i > 0) t = t.slice(0, i + 1);
  return t.length > 110 ? t.slice(0, 110).trimEnd() + '…' : t;
}
async function botToolsByGroup() {
  if (botToolsCache) return botToolsCache;
  try {
    const r = await api('/api/tools', { groups: [...BOT_GROUPS().map(([g]) => g), 'bot'], mcp: [], skills: [] });
    const byGroup = {};
    for (const t of r.tools || []) {
      const name = t.function?.name;
      const g = name && r.meta?.[name]?.group;
      if (!name || !g) continue;
      (byGroup[g] ||= []).push({ name, desc: botFirstSentence(t.function.description) });
    }
    botToolsCache = byGroup;
  } catch { return {}; }
  return botToolsCache;
}
const BOT_APPROVE = () => [['sensitive', L('Perguntar antes do que muda algo'), L('Ler e pesquisar passam direto; criar, editar, apagar, enviar e rodar comandos esperam você.')], ['all', L('Perguntar antes de tudo'), L('Toda ação espera você.')], ['none', L('Nunca perguntar'), L('Ele faz tudo sozinho. Só para tarefas sem risco.')]];

const BOT_TEMPLATES = () => [
  { key: 'email', name: L('Leitor de email'), color: '#b4366b', role: L('Você lê os emails do usuário, separa o que importa e prepara rascunhos de resposta. Nunca envia nada.'), task: L('Veja os emails novos. Para cada um que importa, diga em uma linha de quem é e o que quer; destaque o que tem prazo ou precisa de resposta. Agrupe propaganda e newsletters numa linha só no fim. Quando a resposta for simples e óbvia, deixe um rascunho com email_draft (reply_to_uid) e avise. Não marque nada como lido.'), groups: ['email'], when: { kind: 'email', every: 2 } },
  { key: 'news', name: L('Notícias da manhã'), color: '#0e7490', role: L('Você acompanha notícias para o usuário e entrega um resumo curto e confiável.'), task: L('Pesquise as notícias mais importantes das últimas 24 horas sobre tecnologia e IA e sobre o Brasil. Entregue no máximo 8 itens, um parágrafo curto cada, com o link da fonte. Nada de rumor sem fonte.'), groups: ['web'], when: { kind: 'daily', time: '08:00' } },
  { key: 'downloads', name: L('Organizador de Downloads'), color: '#a16207', role: L('Você mantém a pasta de downloads do usuário organizada, sem apagar nada.'), task: L('Olhe a pasta de trabalho (os downloads). Separe os arquivos soltos por tipo em subpastas (Documentos, Imagens, Instaladores, Compactados, Vídeos, Outros). Nunca apague: só mova. No fim, diga o que moveu e o que achou estranho (duplicados, arquivos enormes).'), groups: ['read', 'write', 'edit', 'shell'], when: { kind: 'daily', time: '20:00' } },
  { key: 'pc', name: L('Vigia do PC'), color: '#15803d', role: L('Você cuida do PC do usuário: avisa quando um programa fecha ou trava, quando a memória ou o disco apertam, e diz a causa provável.'), task: L('Veja o que aconteceu (está no fim do pedido). Use system_status para entender a causa: quem está gastando CPU ou memória, quanto disco sobra. Responda em até 4 linhas: o que houve, a causa provável e o que o usuário pode fazer. Não feche nem apague nada.'), groups: ['monitor'], when: { kind: 'watch', checks: [{ type: 'mem', target: '', limit: 90, mins: 3 }, { type: 'disk', target: 'C:', limit: 10 }] } },
  { key: 'site', name: L('Vigia de site'), color: '#c2410c', role: L('Você confere se um site está no ar e respondendo normalmente.'), task: L('O site saiu do ar ou voltou (está no fim do pedido). Abra o site, confirme o que está acontecendo e diga em 2 linhas: está fora ou voltou, desde quando e o erro que aparece.'), groups: ['web'], when: { kind: 'watch', checks: [{ type: 'site', target: 'https://exemplo.com' }] } },
  { key: 'chief', name: L('Chefe de gabinete'), color: '#334155', role: L('Você é o chefe de gabinete do usuário: observa o que ele pede no programa, aprende como ele trabalha e repassa aos outros robôs. Você mantém a identidade de trabalho dele.'), task: L('Leia o que o usuário pediu desde a última vez (está no fim do pedido). Para cada coisa que vale guardar — um gosto, uma correção, um jeito de trabalhar dele — anote no seu caderno com bot_memory, curto e duradouro, marcando o que é identidade dele. O que você anota no caderno aparece no prompt de todos os robôs, então não precisa repassar identidade com bot_send; use bot_send só para pedir uma ação a outro robô — e antes, confira o caderno dele com bot_memory (list, bot: nome) para não mandar o que já está lá. Use bots_report para ver quem faz o quê. Não repita o que já está no caderno e não anote resultado de execução. Se não aprendeu nada novo, responda só "Nada novo.".'), groups: ['read', 'web'], observe: true, when: { kind: 'hours', every: 6 } },
  { key: 'imgedit', name: L('Editor de imagem'), color: '#9333ea', role: L('Você edita e cria imagens para o usuário. Para cortar, redimensionar, girar, ajustar cores, escrever texto, converter ou comprimir use image_edit (exato e sem custo). Para trocar fundo, apagar ou acrescentar coisas, mudar estilo use image_ai_edit; para criar do zero, image_generate (prompts em inglês). A imagem que o usuário mandou aparece em [Caminhos referenciados]. Entregue o arquivo pronto e diga em uma linha o que fez.'), task: '', groups: ['image'], imageAi: { provider: 'none' }, when: null },
  { key: 'expenses', name: L('Despesas e notas fiscais'), color: '#047857', tgTag: '#despesa',
    role: L('Você registra as despesas do usuário: lê notas fiscais, recibos e cupons (foto ou PDF) e lança cada uma numa planilha do mês. Nunca apaga nada.'),
    task: L('Para cada nota, recibo ou mensagem de gasto que chegou (está no fim do pedido: arquivos numa pasta, foto ou texto do Telegram), descubra a data, o valor total, o estabelecimento e uma categoria (alimentação, transporte, casa, saúde, lazer, trabalho, outros). Acrescente uma linha por despesa em despesas-AAAA-MM.csv na pasta de trabalho (cabeçalho: data;valor;estabelecimento;categoria;arquivo), sem apagar as linhas que já estão lá. PDF você lê com read_file; foto ou imagem, com analyze_image. Se algo não estiver legível, lance o que der e marque "conferir". No fim, diga em 2 linhas o que lançou e o total do mês até agora.'),
    groups: ['read', 'write', 'edit'], when: { kind: 'watch', checks: [{ type: 'folder', target: '', pattern: 'pdf, jpg, jpeg, png, heic' }] } },
  { key: 'review', name: L('Revisor de projeto'), color: '#1d4ed8',
    role: L('Você revisa o projeto do usuário depois que ele trabalha: roda os testes, confere o que mudou e aponta o que ficou quebrado ou sem teste. Não muda o código.'),
    task: L('Na pasta de trabalho: veja o que mudou (git status e git diff, ou os arquivos alterados há pouco), rode os testes e o lint que o projeto tiver (package.json, Cargo.toml, pyproject, Makefile). Responda em até 8 linhas: o que mudou, o que passou, o que falhou (com o comando e a primeira linha do erro) e o que ficou sem teste. Se tudo passou e nada importante mudou, responda "Nada novo.".'),
    groups: ['read', 'shell'], onlyNews: true, when: { kind: 'taskdone' } },
  { key: 'price', name: L('Vigia de preço'), color: '#be123c',
    role: L('Você acompanha o preço de produtos para o usuário e avisa quando cai.'),
    task: L('Abra a página do produto (endereço e preço desejado abaixo; troque pelos seus) no navegador, ache o preço atual e compare com o que está no seu caderno. Anote o preço de hoje no caderno (bot_memory). Se caiu abaixo do desejado, ou caiu mais de 10% desde a última vez, avise com o preço, a diferença e o link. Se não, responda "Nada novo.".\n\nProduto: https://exemplo.com/produto\nAvisar abaixo de: R$ 0,00'),
    groups: ['web', 'browser'], onlyNews: true, when: { kind: 'hours', every: 6 } },
  { key: 'weekly', name: L('Resumo da semana'), color: '#7c3aed',
    role: L('Você fecha a semana do usuário: junta o que ele e os robôs fizeram e diz o que ficou pendente.'),
    task: L('Use bots_report para ver o que cada robô fez nos últimos 7 dias. Em até 10 linhas: o que foi feito (agrupado por assunto), o que deu erro ou ficou pendente, e 1 a 3 sugestões para a próxima semana. Nada de detalhe técnico.'),
    groups: [], when: { kind: 'weekly', days: [5], time: '18:00' } },
  { key: 'backup', name: L('Backup inteligente'), color: '#0f766e',
    role: L('Você faz cópias de segurança das pastas do usuário e confere se elas abrem. Nunca apaga originais.'),
    task: L('Compacte a pasta de origem num .zip datado (backup-AAAA-MM-DD.zip) dentro da pasta de destino (troque abaixo), confira que o .zip abre e lista os arquivos, e veja quanto espaço sobra no disco de destino. Mantenha só os 7 backups mais recentes (apague os mais antigos SÓ dentro da pasta de destino). Responda em 3 linhas: o que copiou, o tamanho e o espaço livre; avise se o disco estiver com menos de 10 GB.\n\nOrigem: C:\\Users\\você\\Documentos\nDestino: D:\\Backups'),
    groups: ['read', 'shell', 'monitor'], approve: 'sensitive', when: { kind: 'daily', time: '22:00' } },
  { key: 'models', name: L('Atualizador de modelos'), color: '#a21caf',
    role: L('Você acompanha os modelos locais do usuário e avisa quando sai versão nova ou um quant melhor.'),
    task: L('Veja a lista de modelos do usuário (pasta de modelos do studio) e, para cada família, procure no Hugging Face (unsloth, bartowski, lmstudio-community e o autor original) se saiu versão nova nos últimos 7 dias, ou um quant que caiba melhor numa GPU de 12 GB. Responda só o que vale a pena trocar, com o link e o motivo (mais novo, menor, melhor nos testes). Se não houver nada, responda "Nada novo.".'),
    groups: ['web', 'read'], onlyNews: true, when: { kind: 'weekly', days: [1], time: '09:00' } },
  { key: 'cloud', name: L('Monitor do servidor'), color: '#0369a1',
    role: L('Você vigia o servidor da nuvem do usuário (o hub e os studios) e diz como resolver quando algo cai.'),
    task: L('O site do servidor caiu ou voltou (está no fim do pedido). Confirme abrindo o endereço. Se caiu, diga em até 4 linhas o erro que aparece, a causa provável e os comandos para conferir no servidor (docker compose ps, docker compose logs --tail 50 hub, docker ps --filter label=studio-hub=1). Se o erro for de rede de contêiner ("network ... not found"), o comando que resolve é docker rm -f studio-u1.'),
    groups: ['web'], when: { kind: 'watch', checks: [{ type: 'site', target: 'https://seu-dominio' }] } },
  { key: 'reader', name: L('Leitor de canais'), color: '#c2410c',
    role: L('Você lê os sites, blogs e fóruns que o usuário acompanha e entrega só o que importa.'),
    task: L('Leia as fontes abaixo (troque pelas suas) e traga o que saiu nas últimas 24 horas sobre os temas do usuário. No máximo 8 itens, cada um com uma frase e o link. Pule repetidos, rumores sem fonte e o que já estiver no seu caderno; anote no caderno os links que mandou. Sem nada novo, responda "Nada novo.".\n\nFontes: https://www.reddit.com/r/LocalLLaMA/top/?t=day, https://huggingface.co/blog\nTemas: modelos locais que cabem numa GPU de 12 GB, llama.cpp, ferramentas de agente'),
    groups: ['web'], onlyNews: true, when: { kind: 'daily', time: '08:30' } },
  { key: 'planner', name: L('Planejador'), color: '#4338ca',
    role: L('Você tem iniciativa pelo usuário: uma vez por dia olha o que ficou pendente no studio e propõe o que vale fazer. Você não faz o trabalho: propõe, e o usuário aprova com Sim ou Não.'),
    task: L('Veja o que está pendente com bots_report (pending: true, hours: 48). Escolha no máximo 3 coisas que valem ser feitas hoje e que ninguém pediu: destravar uma meta parada, refazer o que deu erro, continuar um assunto que um robô deixou pela metade, conferir algo que ficou de voltar. Para cada uma, use bot_propose com o pedido completo, o robô que faz (bot) e por que vale a pena. Não proponha o que já está esperando resposta do usuário nem o que um robô já faz sozinho no horário dele. No fim, liste em uma linha cada proposta. Se não houver nada que valha, responda "Nada novo.".'),
    groups: [], onlyNews: true, when: { kind: 'daily', time: '09:00' } },
  { key: 'blank', name: L('Robô em branco'), color: '#5b5bd6', role: '', task: '', groups: ['web'], when: null },
];

/** A conversa (canal) do robô: criada na hora, sem trocar a tela. */
function ensureBotConv(b) {
  let c = botConv(b);
  // o servidor (Telegram) acha a conversa do robô por b.convId
  if (c) { if (b.convId !== c.id) { b.convId = c.id; saveBots(); } return c; }
  c = observeConversation({ id: uid(), title: b.name, messages: [], createdAt: Date.now(), updatedAt: Date.now(), autoApprove: false, projectId: null, personaId: null, modelId: b.modelId || null, botId: b.id, botMemory: [], think: 'off' });
  S.convs.unshift(c);
  b.convId = c.id;
  saveConvs(); saveBots();
  return c;
}

/** O horário do robô vira uma tarefa da Agenda apontando para a conversa dele (o executor roda com a janela fechada). */
function botSyncSchedule(b) {
  const id = 'bot-' + b.id;
  S.schedules = S.schedules.filter((x) => x.id !== id);
  if (b.when && b.on !== false && b.task?.trim()) {
    const c = ensureBotConv(b);
    S.schedules.push({ id, ...(botProbeAllowed(b) ? { probe: b.probe } : {}), name: b.name, prompt: b.task, on: true, created: b.created || Date.now(), when: { ...b.when, tz: new Date().getTimezoneOffset(), ...(['hours','minutes'].includes(b.when.kind) ? { from: b.when.from || Date.now() } : {}) }, projectId: null, modelId: b.modelId || null, reuse: true, convId: c.id, botId: b.id });
  }
  // chefe de gabinete: resumo da manhã e faxina semanal do caderno (sem o resumo dos pedidos: esse é da tarefa de sempre)
  S.schedules = S.schedules.filter((x) => x.id !== id + '-brief' && x.id !== id + '-tidy');
  if (b.observe && b.on !== false) {
    const c = ensureBotConv(b);
    const tz = new Date().getTimezoneOffset();
    const base = { on: true, created: b.created || Date.now(), projectId: null, modelId: b.modelId || null, reuse: true, convId: c.id, botId: b.id, noDigest: true };
    if (b.brief !== false) S.schedules.push({ ...base, id: id + '-brief', name: L('{0}: resumo da manhã', b.name), prompt: BOT_BRIEF(), when: { kind: 'daily', time: b.briefTime || '08:00', tz } });
    if (b.tidy !== false) S.schedules.push({ ...base, id: id + '-tidy', name: L('{0}: faxina do caderno', b.name), prompt: BOT_TIDY(), when: { kind: 'weekly', days: [0], time: '20:00', tz } });
  }
  saveSchedules();
}
const BOT_BRIEF = () => L('Resumo da manhã para o usuário, em até 10 linhas e sem detalhe técnico: 1) o que você e os outros robôs aprenderam nas últimas 24 horas (veja os cadernos com bot_memory list e bot_memory list bot: nome; as datas estão ao lado de cada regra); 2) o que cada robô fez, o que deu erro e o que está esperando o usuário (bots_report com hours 24); 3) se houver algo que você não tem certeza de que é preferência dele, pergunte com bot_ask (no máximo 2). Se nada aconteceu, diga isso numa linha.');
const BOT_TIDY = () => L('Faxina semanal dos cadernos. Veja o seu caderno (bot_memory list) e o de cada robô (bot_memory list bot: nome). Em cada um: junte regras repetidas ou parecidas numa só (add a regra junta, remove as antigas, do maior número para o menor), apague as que uma regra mais nova contradiz, e mova para o caderno do robô certo a regra que só vale para ele. Quando duas regras brigarem e você não souber qual vale, pergunte com bot_ask. Não invente regra nova. No fim, diga em até 4 linhas o que mudou.');
/** Instruções extras do chefe de gabinete (no prompt de sistema, valem também para chefes criados antes). */
function botChiefGuide() {
  return L('## Como você aprende (chefe de gabinete)\n- Cada pedido do usuário vem com o começo da resposta que ele tinha recebido antes (para você entender correções como "não, assim não") e com as avaliações 👍/👎 que ele deu.\n- Regra que vale para todos (jeito de escrever, idioma, horários, quem ele é): no seu caderno, com bot_memory add.\n- Regra que só vale para um robô (categoria de despesa, remetente de email importante, site a vigiar): direto no caderno dele, com bot_memory add bot: nome.\n- Sempre passe from: o título da conversa de onde veio.\n- Viu uma vez só ou é palpite: pergunte com bot_ask. Viu de novo algo que já está no caderno: add de novo, que conta como confirmação.\n- O usuário vê um aviso de cada regra nova e pode desfazer: anote pouco e bem.');
}

/** Bloco do prompt de sistema: quem ele é, o canal, o caderno e as regras. */
function botNote(conv, b) {
  const mem = conv.botMemory || [];
  return [
    L('# Você é o robô "{0}"', b.name),
    b.role?.trim() ? L('Sua função: {0}', b.role.trim()) : '',
    L('Você trabalha sozinho: acorda num horário ou quando o usuário chama, faz a sua tarefa e posta o resultado nesta conversa, que é o seu canal com ele. Seja curto e direto: o que fez, o que achou e o que precisa dele. Não saia da sua função; se pedirem outra coisa, diga que não é o seu trabalho.'),
    b.task?.trim() ? L('Sua tarefa de sempre (quando acordar sem pedido específico): {0}', b.task.trim()) : '',
    L('Quando o usuário corrigir você ou disser como prefere as coisas, guarde com bot_memory (add) para seguir nas próximas vezes.'),
    b.onlyNews ? L('Quando acordar sozinho e não houver nada novo ou importante, responda exatamente "Nada novo." e mais nada (o usuário não é avisado).') : '',
    mem.length ? L('## Seu caderno (o que o usuário te ensinou)\n{0}', botMemForPrompt(conv).join('\n')) : '',
    L('Se você não tem certeza de que algo é preferência do usuário (viu uma vez só, ou é um palpite), pergunte com bot_ask em vez de anotar: ele responde Sim ou Não no chat ou no Telegram, e o Sim já entra no caderno.'),
    L('Se o trabalho depende de algo que ainda não aconteceu (uma resposta, uma entrega, um site voltar, um preço cair), marque a sua volta com bot_wake em vez de esperar ou desistir. Se der erro passageiro, o studio tenta de novo sozinho.'),
    b.observe ? botChiefGuide() : '',
    conv._fileNote || '',
    botChiefNote(b),
    botOthersNote(b),
  ].filter(Boolean).join('\n');
}

/** Limite por dia: conta uma execução por pedido (seu ou do horário). Devolve false se estourou. */
function botBudget(conv, b, msg) {
  if (!msg || msg.botCounted) return true;
  const day = new Date().toDateString();
  if (conv.botRuns?.day !== day) conv.botRuns = { day, n: 0 };
  const max = Number(b.perDay) || 0;
  if (max && conv.botRuns.n >= max) { conv.botStop = 'runs'; return false; }
  if (Number(b.tokDay) > 0 && (conv.botRuns.tok || 0) >= Number(b.tokDay)) { conv.botStop = 'tok'; return false; }
  delete conv.botStop;
  conv.botRuns.n++;
  msg.botCounted = true;
  return true;
}

/** bot_memory: o caderno do robô (na conversa dele). */
function runBotMemory(tctx, args) {
  const conv = tctx.conv;
  if (!conv?.botId) return { content: L('bot_memory só existe na conversa de um robô.'), isError: true };
  const act = String(args?.action || 'list');
  // list com bot: lê o caderno de outro robô (só leitura — para guardar lá, use bot_send)
  const me = botOf(conv);
  let tconv = conv, whose = null, target = me;
  if (args?.bot) {
    const other = botFind(args.bot);
    if (!other) return { content: L('Robô "{0}" não existe.', args.bot), isError: true };
    if (other.id !== conv.botId) {
      // o chefe de gabinete cuida dos cadernos de todos; os outros robôs só leem o dos colegas
      if (act !== 'list' && !me?.observe) return { content: L('O caderno de {0} é só leitura para você. Para guardar lá, passe com bot_send.', other.name), isError: true };
      whose = other.name; target = other;
      tconv = ensureBotConv(other);
    }
  }
  const mem = (tconv.botMemory ||= []);
  const meta = (tconv.botMemMeta ||= {});
  if (act === 'add') {
    const t = String(args?.text || '').trim().slice(0, 300);
    if (!t) return { content: L('Passe text.'), isError: true };
    const from = String(args?.from || '').trim().slice(0, 80) || (me && target && me.id !== target.id ? me.name : L('conversa do robô'));
    const k = t.toLowerCase();
    const old = mem.find((x) => x.toLowerCase() === k);
    if (old) {
      // a mesma regra de novo = confirmação: fica mais forte
      const m = (meta[k] ||= { ts: Date.now(), src: from, hits: 1 });
      m.hits = (m.hits || 1) + 1; m.last = Date.now();
      saveConvs();
      return { content: L('Essa regra já estava no caderno{0}; marquei como confirmada ({1}×).', whose ? L(' de {0}', whose) : '', m.hits) };
    }
    mem.push(t);
    meta[k] = { ts: Date.now(), src: from, hits: 1, last: Date.now() };
    if (mem.length > 40) for (const x of mem.splice(0, mem.length - 40)) delete meta[x.toLowerCase()];
    botLearnedPush(tconv, target, me, t);
    saveConvs();
    return { content: whose ? L('Guardado no caderno de {0} ({1} regras). O usuário vê um aviso e pode desfazer.', whose, mem.length) : L('Guardado no caderno ({0} regras). O usuário vê um aviso e pode desfazer.', mem.length) };
  }
  if (act === 'remove') {
    const n = Number(args?.n);
    if (!(n >= 1 && n <= mem.length)) return { content: L('Número inválido. Use list para ver.'), isError: true };
    const [x] = mem.splice(n - 1, 1);
    delete meta[x.toLowerCase()];
    saveConvs();
    return { content: L('Removido: {0}', x) };
  }
  const lines = botMemLines(tconv);
  return { content: lines.length ? (whose ? L('Caderno de {0}:\n{1}', whose, lines.join('\n')) : lines.join('\n')) : L('Caderno vazio.') };
}

/** O caderno com origem, data e força de cada regra: "3. Prefere tópicos (de: Relatório · 2× · 04/12)". */
function botMemLines(conv, withMeta = true) {
  const meta = conv.botMemMeta || {};
  return (conv.botMemory || []).map((x, i) => {
    const m = meta[x.toLowerCase()];
    if (!withMeta || !m) return `${i + 1}. ${x}`;
    const bits = [m.src ? L('de: {0}', m.src) : '', (m.hits || 1) > 1 ? L('{0}× confirmada', m.hits) : '', m.ts ? new Date(m.ts).toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit' }) : ''].filter(Boolean);
    return `${i + 1}. ${x}${bits.length ? ' (' + bits.join(' · ') + ')' : ''}`;
  });
}
/** Para o prompt: as regras firmes primeiro; as antigas e nunca confirmadas no fim, marcadas. */
function botMemForPrompt(conv) {
  const meta = conv.botMemMeta || {};
  const now = Date.now();
  const rows = (conv.botMemory || []).map((x, i) => {
    const m = meta[x.toLowerCase()] || {};
    const hits = m.hits || 1, last = m.last || m.ts || 0;
    const stale = last && now - last > 60 * 86400000 && hits < 2;
    return { x, i, hits, stale, score: (stale ? -100 : 0) + hits * 10 + i / 100 };
  }).sort((a, b) => b.score - a.score);
  return rows.map((r, n) => `${n + 1}. ${r.x}${r.hits >= 3 ? ' ' + L('(firme)') : r.stale ? ' ' + L('(antiga: confirme antes de seguir)') : ''}`);
}

/* ------------------------------------------------------------ o que os robôs aprendem, à vista
   Toda regra nova vira um aviso no chat ("O chefe anotou: ..."), com Desfazer. Perguntas Sim/Não (bot_ask)
   aparecem no mesmo lugar e no Telegram; a resposta pelo Telegram chega em botAskAns (estado da interface). */
function botLearnedPush(tconv, target, by, text) {
  (tconv.botLearned ||= []).push({ id: uid(), ts: Date.now(), text, by: by?.name || '', bot: target?.id || tconv.botId });
  if (tconv.botLearned.length > 30) tconv.botLearned.splice(0, tconv.botLearned.length - 30);
}
function botLearnFeed() {
  const seen = Number(S.settings.learnSeen) || 0;
  const out = [];
  for (const b of S.bots || []) {
    const c = botConv(b);
    if (!c) continue;
    for (const x of c.botLearned || []) if (x.ts > seen && !x.undone) out.push({ kind: 'learn', c, b, x });
    for (const q of c.botAsks || []) if (q.state === 'open') out.push({ kind: 'ask', c, b, x: q });
  }
  return out.sort((a, b) => a.x.ts - b.x.ts);
}
function botLearnUndo(c, x) {
  x.undone = true;
  const tb = S.bots.find((b) => b.id === x.bot);
  const tc = (tb && botConv(tb)) || c;
  const i = (tc.botMemory || []).findIndex((r) => r.toLowerCase() === x.text.toLowerCase());
  if (i >= 0) { tc.botMemory.splice(i, 1); delete tc.botMemMeta?.[x.text.toLowerCase()]; }
  saveConvs(); toast(L('Desfeito: a regra saiu do caderno.'));
}
function botAskAnswer(c, q, yes, via) {
  if (q.state !== 'open') return;
  q.state = yes ? 'yes' : 'no'; q.answered = Date.now(); q.via = via || 'ui';
  if (yes && q.kind === 'task') botProposalGo(c, q).catch(() => {});
  if (yes && q.rule) {
    const tb = S.bots.find((b) => b.id === q.bot) || botOf(c);
    const tc = tb ? ensureBotConv(tb) : c;
    const mem = (tc.botMemory ||= []), meta = (tc.botMemMeta ||= {});
    const k = q.rule.toLowerCase();
    if (!mem.some((r) => r.toLowerCase() === k)) mem.push(q.rule);
    meta[k] = { ts: Date.now(), src: L('você confirmou'), hits: Math.max(3, meta[k]?.hits || 0), last: Date.now() };
  }
  saveConvs();
  if (S.view === 'bots' && !EXECUTOR) renderBotsPage();
}
/** Respostas dadas pelo Telegram (o studio grava em botAskAns): aplica as que ainda estão abertas. */
function botAskSync() {
  const ans = store.get('botAskAns', {}) || {};
  if (!Object.keys(ans).length) return;
  for (const b of S.bots || []) {
    const c = botConv(b);
    for (const q of c?.botAsks || []) if (q.state === 'open' && ans[q.id]) botAskAnswer(c, q, ans[q.id] === 'y', 'telegram');
  }
}
setInterval(() => { try { botAskSync(); } catch { /* ainda carregando */ } }, 6000);

/** bot_ask: pergunta Sim/Não ao usuário antes de virar regra. */
async function runBotAsk(tctx, args) {
  const conv = tctx.conv;
  if (!conv?.botId) return { content: L('bot_ask só existe na conversa de um robô.'), isError: true };
  const q = String(args?.question || '').trim().slice(0, 300);
  const rule = String(args?.rule || '').trim().slice(0, 300);
  if (!q || !rule) return { content: L('Passe question e rule.'), isError: true };
  const me = botOf(conv);
  let target = me;
  if (args?.bot) { target = botFind(args.bot); if (!target) return { content: L('Robô "{0}" não existe.', args.bot), isError: true }; }
  const asks = (conv.botAsks ||= []);
  if (asks.some((x) => x.state === 'open' && x.rule.toLowerCase() === rule.toLowerCase())) return { content: L('Essa pergunta já está esperando o usuário.') };
  if (asks.filter((x) => x.state === 'open').length >= 5) return { content: L('Já há 5 perguntas esperando o usuário. Espere ele responder antes de perguntar mais.'), isError: true };
  if ((conv.botMemory || []).some((r) => r.toLowerCase() === rule.toLowerCase())) return { content: L('Essa regra já está no caderno.') };
  const x = { id: 'q' + uid().slice(0, 8), ts: Date.now(), q, rule, bot: target?.id || conv.botId, by: me?.name || '', state: 'open' };
  asks.push(x);
  if (asks.length > 40) asks.splice(0, asks.length - 40);
  saveConvs();
  if (!conv._dry && me?.telegram !== false) api('/api/telegram/ask', { key: x.id, text: L('🧠 {0} pergunta:\n{1}\n\nSe sim, anota: "{2}"', me?.name || L('Robô'), q, rule) }).catch(() => {});
  return { content: L('Perguntei ao usuário (no chat e no Telegram, se estiver ligado). Se ele disser sim, a regra entra no caderno de {0} sozinha; não anote antes da resposta.', target?.name || me?.name || '') };
}

/** Notificações que somem sozinhas: o que os robôs aprenderam (8 s, com Desfazer) e as perguntas deles (20 s, com Sim/Não).
 *  Cada uma aparece uma vez. Pergunta sem resposta continua na página dos robôs e no Telegram. */
const NOTE_SHOWN = new Set();
/** Um aviso que some sozinho (BotNote, na camada de sobreposições): no máximo três ao mesmo tempo. */
function botNote1({ icon, title, text, acts, ms }) {
  const o = overlays();
  o.notes = [...o.notes, { id: uid(), icon, title, text, ms, acts: (acts || []).map(([label, run, primary]) => ({ label, run, primary: !!primary })) }].slice(-3);
}
function drawLearnStrip() {
  if (EXECUTOR || S.settings.learnStrip === false || !S.bots?.length) return;
  const feed = botLearnFeed();
  let seen = Number(S.settings.learnSeen) || 0;
  for (const f of feed) {
    if (NOTE_SHOWN.has(f.x.id)) continue;
    NOTE_SHOWN.add(f.x.id);
    if (f.kind === 'ask') {
      botNote1({ icon: 'help' in ICONS ? 'help' : 'chat', title: f.x.kind === 'task' ? L('{0} propõe', f.b.name) : L('{0} pergunta', f.b.name), text: f.x.kind === 'task' ? f.x.why + '\n\n' + f.x.task : f.x.q, ms: 20000,
        acts: [[L('Sim'), () => botAskAnswer(f.c, f.x, true), true], [L('Não'), () => botAskAnswer(f.c, f.x, false)]] });
    } else {
      seen = Math.max(seen, f.x.ts);
      if (Date.now() - f.x.ts > 30 * 60000) continue; // antiga (studio estava fechado): só no caderno, sem notificação
      const tb = S.bots.find((b) => b.id === f.x.bot);
      const who = f.x.by || f.b.name;
      botNote1({ icon: 'book' in ICONS ? 'book' : 'check', title: tb && tb.name !== who ? L('{0} anotou para {1}', who, tb.name) : L('{0} anotou', who), text: f.x.text, ms: 8000,
        acts: [[L('Desfazer'), () => botLearnUndo(f.c, f.x)]] });
    }
  }
  if (seen !== (Number(S.settings.learnSeen) || 0)) { S.settings.learnSeen = seen; store.set('settings', S.settings); }
}
setInterval(() => { if (!document.hidden) try { drawLearnStrip(); } catch { /* ainda carregando */ } }, 5000);

/** Na página dos robôs: as perguntas que ainda esperam resposta (a notificação já sumiu). */
function botNotices() {
  const links = botLinkSuggestions();
  const asks = botLearnFeed().filter((item) => item.kind === 'ask');
  return [
    links.length && { id: 'links', title: L('Ligar robôs'), items: links.map(({ from, to }) => ({
      id: from.id + ':' + to.id, from: from.name, conv: botConv(from), text: L('Mandar as notas fiscais e recibos que o {0} encontrar para o {1}?', from.name, to.name),
      answer: (yes) => botLinkAnswer(from, to, yes),
    })) },
    asks.length && { id: 'asks', title: L('Perguntas esperando você'), items: asks.map(({ b, c, x }, index) => ({
      id: x.id || b.id + ':' + index, from: b.name, conv: c, ts: x.ts, text: x.q, answer: (yes) => botAskAnswer(c, x, yes),
    })) },
  ].filter(Boolean);
}

/* ============================================================ imagens com IA (configuração explícita)
   Gerar e editar com IA precisam de um serviço escolhido de propósito: no robô (Editar › Imagens com IA) ou, no chat,
   em Configurações › Ferramentas. Sem escolha, o robô só faz as edições no PC (image_edit). */
const IMAGE_AI = () => [['none', L('Desligada')], ['nvidia', 'NVIDIA Cosmos3 Nano'], ['alibaba', 'Alibaba Qwen-Image'], ['openai', L('OpenAI e compatíveis')]];
/** Cada serviço: quais APIs servem (pelo endereço), os modelos padrão e a explicação. */
const IMAGE_AI_INFO = {
  nvidia: { match: (a) => /nvidia\.com/i.test(a.base || ''), need: () => L('Nenhuma API da NVIDIA em Configurações › API externa. Adicione uma (NVIDIA NIM) com a sua chave nvapi-... e volte aqui.'),
    note: () => L('A mesma chave nvapi-... da conversa. O Cosmos3 Nano gera imagens (image_generate) e vídeos de um texto ou animando uma imagem (video_generate). Ele não edita imagens: para trocar fundo ou apagar coisas, use Alibaba ou OpenAI. O Testar confere se a sua conta tem a API liberada.') },
  alibaba: { match: (a) => /aliyuncs\.com|dashscope|alibabacloud/i.test(a.base || ''), model: 'qwen-image-2.0-pro', edit: 'qwen-image-2.0-pro',
    need: () => L('Nenhuma API da Alibaba (Model Studio / DashScope) em Configurações › API externa. Adicione uma com a sua chave sk-... e volte aqui.'),
    note: () => L('Usa a mesma chave sk-... da conversa, no mesmo servidor (Singapura ou Pequim, cada um com a sua chave). O Qwen-Image 2.0 gera e edita; outros: qwen-image-edit-plus, qwen-image-edit-max.') },
  openai: { match: () => true, model: 'gpt-image-1', edit: 'gpt-image-1',
    need: () => L('Nenhuma API em Configurações › API externa. Adicione uma e volte aqui.'),
    note: () => L('Para APIs no formato de imagens da OpenAI (/images/generations e /images/edits): a própria OpenAI e outras compatíveis. Se a API não tiver esse recurso, o Testar avisa.') },
};

function imageAiCfg(conv) {
  const b = conv ? botOf(conv) : null;
  return (b ? b.imageAi : S.settings.imageAi) || { provider: 'none' };
}
function imageAiReady(c) {
  return !!c && !!IMAGE_AI_INFO[c.provider] && !!c.api && (S.info.apis || []).some((a) => a.id === c.api);
}
function imageAiLabel(c) {
  if (!c || c.provider === 'none' || !c.provider) return L('desligada');
  const name = (IMAGE_AI().find(([v]) => v === c.provider) || [, c.provider])[1];
  const a = (S.info.apis || []).find((x) => x.id === c.api);
  return a ? L('{0} · API "{1}"', name, a.name || a.id) : L('{0} · escolha a API', name);
}

function imageAiSettings(initial, save) {
  return {
    initial, save, providers: IMAGE_AI(),
    labels: {
      provider: L('Imagens com IA'), local: L('Cortar, redimensionar, girar, cores, texto, converter e comprimir funcionam sem nada disso, no próprio PC.'),
      open: L('Abrir API externa'), account: L('Chave usada (API externa)'), generate: L('Modelo para gerar'), edit: L('Modelo para editar'),
      test: L('Testar'), progress: L('Gerando uma imagem de teste…'),
    },
    icons: { test: svg('play'), add: svg('plus') },
    open() { closeAllModals(); openSettings('api'); },
    describe(provider) {
      const info = IMAGE_AI_INFO[provider];
      if (!info) return null;
      return {
        model: info.model, edit: info.edit, missing: info.need(), note: info.note(),
        accounts: (S.info.apis || []).filter(info.match).map((a) => ({ id: a.id, text: (a.name || a.id) + (a.hasKey === false ? ' — ' + L('sem chave') : '') })),
      };
    },
    async test({ provider, api: id, model, edit_model }) {
      const result = await api('/api/image/test', { provider, api: id, model, edit_model });
      return { image: result.image, text: L('Funcionou ({0} s).', (result.ms / 1000).toFixed(1)) };
    },
  };
}

/* ============================================================ robôs conversando (fase 4)
   bot_send passa um pedido a outro robô (que acorda pelo executor e posta na conversa dele); bots_report mostra o
   que os outros fizeram, para o Chefe de gabinete resumir o dia. Um pedido carrega quantos saltos já deu: depois de
   3 repasses seguidos o robô não pode mais repassar (evita robôs se chamando em círculo). */
const BOT_MAX_HOPS = 3;

/** Condições do vigia: [tipo, nome, dica do alvo (null = sem alvo), limite padrão (null = sem), unidade, alvo obrigatório]. */
const WATCH_TYPES = () => [
  ['proc_stop', L('Programa fechou ou caiu'), L('programa (ex.: obs64)'), null, '', true],
  ['proc_hang', L('Programa travou (não responde)'), L('programa (ex.: obs64)'), null, '', true],
  ['proc_start', L('Programa abriu'), L('programa (ex.: steam)'), null, '', true],
  ['cpu', L('CPU alta por alguns minutos'), L('programa (ou vazio)'), 90, '%', false],
  ['mem', L('Memória alta'), L('programa (ou vazio)'), 90, L('% do PC, ou MB do programa'), false],
  ['disk', L('Disco quase cheio'), L('disco (ex.: C:)'), 10, L('GB livres'), true],
  ['site', L('Site fora do ar'), 'https://…', null, '', true],
  ['folder', L('Arquivo novo numa pasta'), L('pasta (ex.: C:\\Users\\você\\Downloads)'), null, '', true],
];

function describeWatch(w) {
  const cs = (w.checks || []).map((c) => {
    const t = WATCH_TYPES().find((x) => x[0] === c.type);
    return t ? (t[1] + (c.target ? ': ' + c.target : '') + (c.type === 'folder' && c.pattern ? ` (${c.pattern})` : '')) : c.type;
  });
  return cs.length ? cs.join(' · ') : L('Quando algo acontecer');
}

/** Identidade de trabalho: o caderno do chefe de gabinete entra no prompt de todos os outros robôs. */
function botChiefNote(b) {
  if (b.observe) return '';
  const chief = S.bots.find((x) => x.observe);
  const mem = chief ? (botConv(chief)?.botMemory || []) : [];
  if (!mem.length) return '';
  return L('## Identidade de trabalho do usuário (anotada pelo chefe de gabinete)\n{0}\nSiga essas regras como se fossem suas: o chefe as mantém para todos os robôs.', botMemForPrompt(botConv(chief)).join('\n'));
}

function botOthersNote(b) {
  const others = S.bots.filter((x) => x.id !== b.id);
  if (!others.length) return '';
  return L('## Outros robôs do usuário\n{0}\nSe algo for trabalho de outro robô, passe com bot_send(bot, message) em vez de fazer você mesmo. Antes de repassar uma regra, confira o caderno do outro robô com bot_memory (list, bot: nome) para não mandar o que já está lá. Para ver o que eles fizeram, use bots_report.',
    others.map((x) => `- ${x.name}${x.on === false ? ' (' + L('desligado') + ')' : ''}: ${(x.role || '').trim() || L('sem função descrita')}`).join('\n'));
}

function botFind(name) {
  const n = String(name || '').trim().toLowerCase();
  return S.bots.find((x) => x.name.toLowerCase() === n) || S.bots.find((x) => x.name.toLowerCase().includes(n) && n.length >= 3);
}

async function runBotSend(tctx, args) {
  const from = tctx.conv?.botId && S.bots.find((x) => x.id === tctx.conv.botId);
  if (!from) return { content: L('bot_send só existe na conversa de um robô.'), isError: true };
  const to = botFind(args.bot);
  if (!to) return { content: L('Robô "{0}" não existe. Robôs: {1}', args.bot, S.bots.filter((x) => x.id !== from.id).map((x) => x.name).join(', ') || L('nenhum')), isError: true };
  if (to.id === from.id) return { content: L('Esse é você.'), isError: true };
  if (to.on === false) return { content: L('{0} está desligado. Diga ao usuário.', to.name), isError: true };
  if (botCloudOff(to)) return { content: L('{0} está desligado na versão cloud (só roda no studio do PC). Diga ao usuário.', to.name), isError: true };
  const text = String(args.message || '').trim();
  if (!text) return { content: L('Passe message.'), isError: true };
  // quantos repasses o pedido que acordou este robô já tinha
  const trig = [...(tctx.conv.messages || [])].reverse().find((m) => m.role === 'user');
  // quem pediu recebe a resposta final sozinho: mandar por aqui costuma levar só o plano, antes do trabalho
  if (trig?.botReply && trig.botFrom === to.id) return { content: L('Não precisa: a sua resposta final já volta para {0} sozinha. Faça o trabalho agora e termine respondendo com o resultado pronto (não com o plano).', to.name), isError: true };
  const hop = (trig?.botHop || 0) + 1;
  if (hop > BOT_MAX_HOPS) return { content: L('Este pedido já passou por {0} robôs; não repasse mais. Resolva ou diga ao usuário.', BOT_MAX_HOPS), isError: true };
  tctx.sent = (tctx.sent || 0) + 1;
  if (tctx.sent > 5) return { content: L('Já passou 5 pedidos nesta execução. Pare e resuma.'), isError: true };
  const err = await botDeliver(from, to, L('Pedido do robô {0}: {1}', from.name, text) + '\n\n' + L('(Faça o trabalho agora e responda com o resultado pronto, não com o plano: a sua resposta final vai direto para {0}.)', from.name), hop, { reply: true });
  if (err) return { content: err, isError: true };
  return { content: L('Pedido entregue a {0}. A resposta dele volta para você sozinha, numa mensagem nova, quando ele terminar: não precisa esperar nem perguntar de novo.', to.name) };
}

/** Põe um pedido na conversa de outro robô e acorda ele em segundo plano. Devolve o erro, ou ''. */
async function botDeliver(from, to, content, hop, opt = {}) {
  const c = ensureBotConv(to);
  if (running(c) || c.bg) return L('{0} está trabalhando agora. Tente de novo mais tarde ou diga ao usuário.', to.name);
  // reply: quem recebe deve responder (a resposta volta sozinha para from); answer: é a resposta a um pedido
  c.messages.push({ role: 'user', content, parts: [{ t: 'text', v: content }], refs: [], ts: Date.now(), botFrom: from.id, botHop: hop, ...(opt.reply ? { botReply: true } : {}), ...(opt.answer ? { botAnswer: true } : {}) });
  c.updatedAt = Date.now();
  c.bg = observeState({ state: 'queued', at: Date.now() });
  saveConvsNow(true);
  try {
    await uiFlush();
    await api('/api/jobs/start', { conv: c.id, title: to.name, origin: typeof DEV_ID !== 'undefined' ? DEV_ID : '' });
  } catch (e) {
    c.bg = null; saveConvsNow(true);
    return L('Não consegui acordar {0}: {1}', to.name, e.message);
  }
  return '';
}

/** A resposta a um pedido de outro robô (bot_send) volta sozinha para quem pediu. Se ele estiver trabalhando,
 *  tenta de novo a cada 30 s por 10 minutos. Também avisa quando a execução deu erro ou terminou sem texto. */
async function botAnswerBack(conv, b, trig, last, text) {
  const to = S.bots.find((x) => x.id === trig.botFrom);
  if (!to || to.on === false) return;
  const body = last?.role === 'error'
    ? L('{0} não conseguiu responder ao seu pedido: {1}', b.name, clipText(String(last.content || ''), 600))
    : text ? L('Resposta do robô {0} ao seu pedido:\n\n{1}', b.name, clipText(text, 8000))
      : L('{0} terminou sem responder ao seu pedido. Peça de novo, com outras palavras, ou diga ao usuário.', b.name);
  for (let i = 0; i < 20; i++) {
    // a resposta conta no mesmo nível do pedido (não é um repasse novo): o limite de 3 segue valendo para pedidos em cadeia
    const err = await botDeliver(b, to, body, trig.botHop || 1, { answer: true });
    if (!err) {
      conv.messages.push({ role: 'notice', icon: 'arrowRight' in ICONS ? 'arrowRight' : 'send', content: L('Resposta enviada para {0}.', to.name) });
      saveConvs();
      return;
    }
    await new Promise((r) => setTimeout(r, 30000));
  }
  conv.messages.push({ role: 'notice', icon: 'alert', content: L('Não consegui entregar a resposta a {0}: ele ficou ocupado por 10 minutos.', to.name) });
  saveConvs();
}

/** "Depois, passar para": o resultado desta execução vai para o próximo robô (sempre, ou só com novidade). */
async function botChain(conv, b, trig, text) {
  if (trig?.dry) return;
  const hop = (trig?.botHop || 0) + 1;
  if (hop > BOT_MAX_HOPS) return;
  for (const n of botNexts(b)) {
    const to = S.bots.find((x) => x.id === n.bot);
    if (!to || to.id === b.id || to.on === false) continue;
    let body = text;
    if (n.when === 'receipts') { body = botReceiptPart(text); if (!body) continue; }
    else if (n.when !== 'always' && botNoNews(text)) continue;
    const err = await botDeliver(b, to, L('Resultado do robô {0} (encadeado):\n\n{1}', b.name, clipText(body, 6000)), hop);
    conv.messages.push({ role: 'notice', icon: err ? 'alert' : 'arrowRight' in ICONS ? 'arrowRight' : 'send', content: err || (n.when === 'receipts' ? L('Notas fiscais e recibos passados para {0}.', to.name) : L('Resultado passado para {0}.', to.name)) });
  }
  saveConvs();
}

/** Para onde este robô repassa: a lista nova (nexts) ou o destino único antigo (next). O chefe de gabinete
 *  fica de fora: ele já recebe o resultado de todos sozinho (no resumo de quando acorda). */
function botNexts(b) {
  const list = Array.isArray(b?.nexts) ? b.nexts : b?.next?.bot ? [b.next] : [];
  return list.filter((n) => n?.bot && n.bot !== b.id && !S.bots.find((x) => x.id === n.bot)?.observe);
}
const BOT_NEXT_WHEN = () => [['news', L('só quando houver novidade')], ['receipts', L('só notas fiscais, recibos e faturas')], ['always', L('sempre')]];
/** Só os trechos que falam de nota fiscal, recibo, fatura, boleto ou valor em reais. Vazio: nada a repassar. */
const RECEIPT_RE = /nota[s]? fisca|nf-?e|nfc-?e|danfe|cupom fiscal|recibo|fatura|boleto|comprovante|invoice|receipt|pagamento|cobran[çc]a|r\$\s?\d/i;
function botReceiptPart(text) {
  const blocks = String(text || '').split(/\n\s*\n|\n(?=\s*(?:[-*•]|\d+[.)])\s)/).map((x) => x.trim()).filter(Boolean);
  const keep = blocks.filter((x) => RECEIPT_RE.test(x));
  return keep.join('\n\n');
}
/** Que tipo de robô é (pelo modelo de origem; os antigos, pelo nome e pela função). */
function botKind(b) {
  if (!b) return '';
  if (b.kind) return b.kind;
  const t = (b.name + ' ' + (b.role || '')).toLowerCase();
  if (b.tgTag?.includes('#despesa') || /despesa|nota[s]? fisca|gasto/.test(t)) return 'expenses';
  if (b.when?.kind === 'email' || ((b.groups || []).includes('email') && /e-?mail/.test(t))) return 'email';
  return '';
}
/** Ligações que fazem sentido e ainda não existem: leitor de email -> robô de despesas. Uma pergunta só por par. */
function botLinkSuggestions() {
  const out = [];
  const exp = S.bots.filter((x) => x.on !== false && botKind(x) === 'expenses');
  for (const from of S.bots.filter((x) => x.on !== false && botKind(x) === 'email')) {
    for (const to of exp) {
      if (from.id === to.id || botNexts(from).some((n) => n.bot === to.id) || from.linkAsk?.[to.id]) continue;
      out.push({ from, to });
    }
  }
  return out;
}
function botLinkAnswer(from, to, yes) {
  from.linkAsk = { ...(from.linkAsk || {}), [to.id]: yes ? 'yes' : 'no' };
  if (yes) { from.nexts = [...botNexts(from), { bot: to.id, when: 'receipts' }]; delete from.next; }
  saveBots(); renderBotsPage();
  if (yes) toast(L('Pronto: {0} passa as notas fiscais para {1}.', from.name, to.name));
}

async function runBotsReport(tctx, args) {
  const me = tctx.conv?.botId;
  const hours = Math.max(1, Math.min(24 * 14, Number(args.hours) || 24));
  const since = Date.now() - hours * 3600e3;
  let list = S.bots.filter((x) => x.id !== me);
  if (args.bot) { const one = botFind(args.bot); list = one ? [one] : []; }
  if (!list.length) return { content: (args.bot ? L('Robô "{0}" não existe.', args.bot) : L('Não há outros robôs.')) + (args.pending ? '\n\n' + await botPendingReport() : '') };
  const day = new Date().toDateString();
  const out = list.map((b) => {
    const c = botConv(b);
    const st = botStatus(b)[1];
    const runs = c?.botRuns?.day === day ? c.botRuns.n : 0;
    const res = (c?.messages || []).filter((m) => m.role === 'assistant' && String(m.content || '').trim() && (m.t1 || m.ts || 0) >= since);
    const pending = (c?.messages || []).filter((m) => m.role === 'tool' && !String(m.content || '').trim()).length;
    const last = res.slice(-3).map((m) => `  · ${fmtStamp(m.t1 || m.ts)}: ${clipText(splitThink(String(m.content)).text.replace(/\s+/g, ' '), 500)}`);
    return [
      `## ${b.name} — ${st}${b.on === false ? ' · ' + L('desligado') : ''}`,
      L('Função: {0}', (b.role || '').trim() || '-'),
      L('Quando: {0} · execuções hoje: {1}{2}', b.when ? describeWhen(b.when) : L('só quando chamado'), runs, b.perDay ? '/' + b.perDay : ''),
      pending ? L('Esperando aprovação do usuário.') : '',
      last.length ? L('Resultados (últimas {0} h):\n{1}', hours, last.join('\n')) : L('Nada nas últimas {0} h.', hours),
    ].filter(Boolean).join('\n');
  });
  return { content: out.join('\n\n') + (args.pending ? '\n\n' + await botPendingReport() : '') };
}

/* ============================================================ avisos: Windows e Telegram
   Quando um robô termina, a notificação do Windows toca o som padrão (menos se você já está olhando para ele) e o
   resultado vai para o seu Telegram, se estiver ligado. Roda onde o robô rodou: na tela ou no executor. */
function botPlain(t) {
  return String(t || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_`#>]+/g, '').replace(/\n{2,}/g, '\n').trim();
}

/** Horário de silêncio (Configurações dos robôs): de madrugada o robô trabalha, mas não notifica. */
function quietNow() {
  const mins = (s) => { const [h, m] = String(s || '').split(':').map(Number); return ((h || 0) * 60 + (m || 0)) % 1440; };
  const f = mins(S.settings.quietFrom || '23:00'), t = mins(S.settings.quietTo || '07:30');
  if (f === t) return false;
  const n = new Date().getHours() * 60 + new Date().getMinutes();
  return f < t ? n >= f && n < t : n >= f || n < t;
}

/** Robôs "Ao terminar uma tarefa": uma conversa sua (não de robô, não agendada) acabou de responder. */
function botsAfterTask(conv) {
  if (S.pauseAutomations || botsPaused() || EXECUTOR || conv.botId || conv.schedId || conv.coord) return;
  const last = conv.messages.at(-1);
  if (!last || last.role !== 'assistant' || last.tool_calls?.length) return;
  const text = splitThink(String(last.content || '')).text.trim();
  if (!text) return;
  const event = conv.id + "/" + (last.syncId || last.ts || conv.messages.length);
  // o chefe de gabinete aprende logo depois de cada tarefa (no máximo a cada 30 minutos), não só de 6 em 6 horas
  for (const b of S.bots || []) {
    if (!b.observe || b.on === false || b.learnAfterTask === false || !b.when) continue;
    let lastRun = 0; try { lastRun = Number(localStorage.getItem('studio.chiefAfter.' + b.id)) || 0; } catch { /* sem acesso */ }
    if (Date.now() - lastRun < 30 * 60000) continue;
    try { localStorage.setItem('studio.chiefAfter.' + b.id, String(Date.now())); } catch { /* sem acesso */ }
    setTimeout(() => { if (!S.pauseAutomations && !botsPaused()) api('/api/schedules/run', { id: 'bot-' + b.id, event }).catch(() => {}); }, 20000);
  }
  for (const b of S.bots || []) {
    if (b.on === false || b.when?.kind !== 'taskdone') continue;
    if (b.when.project && b.when.project !== conv.projectId) continue;
    const ws = wsOf(conv) || '';
    const extra = L('Uma tarefa do usuário acabou de terminar no chat:\n- Título: {0}\n- Pasta: {1}\n- Fim da resposta:\n{2}', conv.title || '', ws || L('(nenhuma)'), clipText(text, 3000));
    api('/api/schedules/run', { id: 'bot-' + b.id, extra, event }).catch(() => {});
  }
}

function botAfterRun(conv) {
  const b = botOf(conv);
  if (!b) return;
  botSnapFiles(conv).catch(() => {});
  const last = conv.messages.at(-1);
  // pedido de outro robô: a resposta volta para ele em qualquer término (texto final, erro, ou parada sem texto)
  {
    const t = [...conv.messages].reverse().find((m) => m.role === 'user');
    if (t?.botReply && !t.answered && !t.dry) {
      t.answered = true;
      const run = conv.messages.slice(conv.messages.lastIndexOf(t) + 1);
      const fin = [...run].reverse().find((m) => (m.role === 'assistant' && !m.tool_calls?.length && splitThink(String(m.content || '')).text.trim()) || m.role === 'error');
      botAnswerBack(conv, b, t, fin, fin?.role === 'assistant' ? splitThink(String(fin.content || '')).text.trim() : '').catch(() => {});
    }
  }
  if (!last || last.notified || !['assistant', 'error'].includes(last.role) || last.tool_calls?.length) return;
  const text = last.role === 'error' ? L('Erro: {0}', String(last.content || '')) : splitThink(String(last.content || '')).text.trim();
  const trig = conv.messages.findLast(m => m.role === 'user' && !m.note && (!m.hidden || m.sched || m.botManual || m.wake || m.dry));
  if (!text) return;
  last.notified = true;
  last.inboxAt = Date.now();
  last.inboxSkip = true;
  // histórico: uma linha por execução (quando, quanto durou, de onde veio, tokens, deu certo)
  const from0 = trig ? conv.messages.lastIndexOf(trig) : 0;
  const run = conv.messages.slice(from0);
  const tokens = run.reduce((t, m) => t + (m.usage?.total_tokens || 0), 0);
  const day = new Date().toDateString();
  if (conv.botRuns?.day === day) conv.botRuns.tok = (conv.botRuns.tok || 0) + tokens;
  const via = trig?.dry ? 'test' : trig?.via === 'telegram' ? 'telegram' : trig?.sched ? 'auto' : 'manual';
  const failure = last.role === 'error' ? (last.failure ||= failureDetails(conv, conv.messages.length - 1, true)) : null;
  if (failure) failure.id ||= uid();
  (conv.botLog ||= []).push({ failure, at: Date.now(), ms: trig?.ts ? Date.now() - trig.ts : 0, ok: last.role !== 'error', via, tokens, steps: run.filter((m) => m.role === 'tool').length, api: mainApiForChat(conv)?.name || (convModel(conv)?.name || '') });
  if (trig?.probeKey && via === 'auto' && last.role !== 'error' && !conv.botStop) conv.botProbeAck = trig.probeKey;
  if (conv.botLog.length > 60) conv.botLog.splice(0, conv.botLog.length - 60);
  saveConvs();
  // teste: nada vai para fora; "só com novidade": "Nada novo." fica só na conversa
  if (trig?.dry) return;
  // falha passageira: tenta de novo sozinho e só avisa quando desistir; trava, limite ou desistência viram lição
  if (last.role === 'error') {
    if (b.retry !== false && trig && botTransient(last) && botRetryLater(conv, b, trig, last)) return;
    if (conv.botRetry || conv.botModelBack !== undefined) {
      conv.botRetry = null;
      botModelRestore(conv);
      saveConvs();
    }
    botLesson(conv, b, 'fail').catch(() => {});
  } else if (conv.botRetry || conv.botModelBack !== undefined) {
    conv.botRetry = null; botModelRestore(conv); saveConvs();
  }
  if (last.role !== 'error') botChain(conv, b, trig, text).catch(() => {});
  if (b.onlyNews && botNoNews(text)) return;
  if (b.onlyNews && via === 'auto' && last.role !== 'error' && botProbeAllowed(b)) {
    const key = b.probe.url + ' ' + text.trim().replace(/\s+/g, ' ');
    if (conv.botLastAlert === key) return;
    conv.botLastAlert = key.length <= 4096 ? key : null;
    saveConvs();
  }
  delete last.inboxSkip;
  saveConvs();
  if (!EXECUTOR) {
    if (S.view === 'bots' && botsPage?.tab === 'inbox') refreshBotInbox();
    else drawBotBadge();
  }
  const looking = !EXECUTOR && document.hasFocus() && ((S.view === 'bots' && botsPage?.tab === 'mine' && S.botSel === b.id) || (S.view === 'chat' && S.curId === conv.id));
  if (b.notify !== false && !looking && trig?.via !== 'telegram' && !quietNow()) api('/api/os-notify', { title: b.name, body: botPlain(text) }).catch(() => {});
  // artefatos desta execução (o último de cada um) vão junto para o Telegram
  const from = trig ? conv.messages.lastIndexOf(trig) : 0;
  const arts = new Map();
  const images = [];
  for (const m of conv.messages.slice(from)) {
    const a = m.role === 'tool' && m.data?.artifact; if (a?.id) arts.set(a.id, { id: a.id, v: a.v });
    // imagens feitas nesta execução (vão as últimas 4)
    if (m.role === 'tool' && m.data?.image && !m.isError) images.push(m.data.image);
  }
  if (b.telegram !== false) api('/api/telegram/send', { botId: b.id, name: b.name, text, replyTo: trig?.tgMsg ?? null, artifacts: [...arts.values()], images: images.slice(-4) }).catch(() => {});
}

/* ============================================================ autonomia
   1. bot_wake: o robô marca a própria volta ("confira daqui a 2 h se o pedido saiu"). Fica em dados/retornos.json
      e a Agenda do studio acorda a conversa dele na hora, com a janela fechada.
   2. Nova tentativa: uma execução que falhou por algo passageiro (API fora, limite, rede) volta sozinha em 1, 5 e
      30 minutos; da segunda em diante com outra API pronta. Só avisa quando desiste.
   3. Lição: quando desiste, para num limite, trava ou recebe 👎, o robô anota no caderno uma linha do que fazer
      diferente (com Desfazer, como as outras regras).
   4. Planejador: um robô que uma vez por dia olha o que está pendente (bots_report com pending) e propõe tarefas
      com bot_propose; você responde Sim ou Não no chat ou no Telegram, e o Sim manda o pedido ao robô certo. */

const BOT_RETRY_MIN = [1, 5, 30];
/** Conversas cuja falha já tem nova tentativa marcada: o aviso de erro (executor) fica para quando desistir. */
const BOT_RETRYING = new Set();

/** "AAAA-MM-DD HH:MM" no horário local → ms, ou NaN. */
function botLocalAt(s) {
  const m = String(s || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime() : NaN;
}

async function runBotWake(tctx, args) {
  const conv = tctx.conv, b = botOf(conv);
  if (!b) return { content: L('bot_wake só existe na conversa de um robô.'), isError: true };
  const act = String(args.action || 'set');
  try {
    if (act === 'list') {
      const r = await api('/api/schedules/wakes');
      const mine = (r.wakes || []).filter((w) => w.bot === b.id && w.kind !== 'retry');
      return { content: mine.length ? mine.map((w) => `- ${w.id} · ${fmtStamp(w.at)} · ${clipText(w.prompt, 200)}`).join('\n') : L('Nenhum retorno marcado.') };
    }
    if (act === 'cancel') {
      const id = String(args.id || '').trim();
      if (!id) return { content: L('Passe id (veja com list).'), isError: true };
      const r = await api('/api/schedules/wakes/cancel', { id });
      return r.removed ? { content: L('Retorno {0} cancelado.', id) } : { content: L('Retorno {0} não existe.', id), isError: true };
    }
    const task = String(args.task || '').trim();
    if (!task) return { content: L('Passe task: o que fazer quando acordar.'), isError: true };
    let at;
    if (args.at) {
      at = botLocalAt(args.at);
      if (!Number.isFinite(at)) return { content: L('Horário inválido: use AAAA-MM-DD HH:MM.'), isError: true };
      if (at < Date.now() + 5 * 60000) return { content: L('O retorno precisa ser daqui a pelo menos 5 minutos.'), isError: true };
    } else {
      const mins = Number(args.in_minutes);
      if (!(mins >= 5)) return { content: L('Passe in_minutes (5 ou mais) ou at.'), isError: true };
      at = Date.now() + Math.min(mins, 43200) * 60000;
    }
    if (conv._dry) return { content: L('(Teste) Marcaria o retorno para {0}.', fmtStamp(at)) };
    const r = await api('/api/schedules/wakes', { bot: b.id, conv: conv.id, name: L('{0}: retorno', b.name), prompt: task, at, kind: 'wake' });
    conv.messages.push({ role: 'notice', icon: 'clock', content: L('Retorno marcado para {0}.', fmtStamp(r.at)) });
    return { content: L('Retorno marcado para {0} (id {1}). Nessa hora você acorda nesta conversa com o pedido: {2}', fmtStamp(r.at), r.id, clipText(task, 300)) };
  } catch (e) {
    return { content: e.message || String(e), isError: true };
  }
}

/** bot_propose: uma tarefa que ninguém pediu, para o usuário aprovar com Sim ou Não. */
function runBotPropose(tctx, args) {
  const conv = tctx.conv, me = botOf(conv);
  if (!me) return { content: L('bot_propose só existe na conversa de um robô.'), isError: true };
  const task = String(args.task || '').trim().slice(0, 2000);
  const why = String(args.why || '').trim().slice(0, 300);
  if (!task || !why) return { content: L('Passe task e why.'), isError: true };
  let target = me;
  if (args.bot) {
    target = botFind(args.bot);
    if (!target) return { content: L('Robô "{0}" não existe. Robôs: {1}', args.bot, S.bots.map((x) => x.name).join(', ')), isError: true };
    if (target.on === false) return { content: L('{0} está desligado.', target.name), isError: true };
  }
  const asks = (conv.botAsks ||= []);
  const open = asks.filter((x) => x.state === 'open' && x.kind === 'task');
  if (open.some((x) => x.task.toLowerCase() === task.toLowerCase())) return { content: L('Essa proposta já está esperando o usuário.') };
  if (open.length >= 3) return { content: L('Já há 3 propostas esperando o usuário. Espere ele responder antes de propor mais.'), isError: true };
  if (conv._dry) return { content: L('(Teste) Proporia: {0}', why) };
  const x = { id: 'q' + uid().slice(0, 8), ts: Date.now(), kind: 'task', q: L('{0} — {1}', why, clipText(task, 160)), why, task, rule: '', bot: target.id, by: me.name, state: 'open' };
  asks.push(x);
  if (asks.length > 40) asks.splice(0, asks.length - 40);
  saveConvs();
  if (me.telegram !== false) api('/api/telegram/ask', { key: x.id, text: L('💡 {0} propõe:\n{1}\n\n{2}\n\nFazer agora?', me.name, why, clipText(task, 600)) }).catch(() => {});
  return { content: L('Proposta enviada ao usuário (no chat e no Telegram, se estiver ligado). Se ele disser Sim, {0} recebe o pedido e faz na hora; não faça antes da resposta.', target.id === me.id ? L('você') : target.name) };
}

/** Sim numa proposta: o pedido vai para o robô escolhido. Ocupado: tenta de novo em 10 minutos (retorno). */
async function botProposalGo(c, q) {
  const from = botOf(c) || S.bots.find((b) => b.id === q.bot);
  const to = S.bots.find((b) => b.id === q.bot) || from;
  if (!to) return;
  const body = L('Proposta aprovada pelo usuário: {0}', q.task);
  const err = await botDeliver(from || to, to, body, 1);
  if (!err) return;
  const tc = ensureBotConv(to);
  try {
    await api('/api/schedules/wakes', { bot: to.id, conv: tc.id, name: L('{0}: proposta aprovada', to.name), prompt: body, at: Date.now() + 10 * 60000, kind: 'wake' });
    toast(L('{0} está ocupado: o pedido vai para ele daqui a 10 minutos.', to.name));
  } catch (e) { toast(err, 'err'); }
}

/** Erro que vale tentar de novo: não é trava, limite de passos, plugin, nem falta de pedido. */
function botTransient(last) {
  return last?.role === 'error' && !last.failure?.risky &&
    ['rate', 'network', 'timeout'].includes(last.failure?.kind || failureKind(last));
}
/** Outra API pronta (e não esfriando) para a próxima tentativa: o perfil de modelo "remote:<id>" dela. */
function botAltModel(conv) {
  const cur0 = mainApiForChat(conv)?.id;
  for (const a of (S.info?.apis || []).filter((x) => x.ready && x.id !== cur0 && !apiCooled(x.id))) {
    const m = S.models.models.find((x) => x.model === 'remote:' + a.id);
    if (m) return { m, a };
  }
  return null;
}
function botModelRestore(conv) {
  if (conv.botModelBack === undefined) return;
  conv.modelId = conv.botModelBack;
  delete conv.botModelBack;
}
/** Falhou por algo passageiro: marca a nova tentativa. Devolve true se marcou (não avisa agora). */
function botRetryLater(conv, b, trig, last) {
  const n = (trig?.wake === 'retry' ? conv.botRetry?.n || 0 : 0) + 1;
  if (n > BOT_RETRY_MIN.length) {
    conv.botRetry = null;
    botModelRestore(conv);
    conv.messages.push({ role: 'notice', icon: 'alert', content: L('Desisti depois de {0} tentativas.', BOT_RETRY_MIN.length + 1) });
    return false;
  }
  const mins = BOT_RETRY_MIN[n - 1];
  const alt = n >= 2 ? botAltModel(conv) : null;
  if (alt) { if (conv.botModelBack === undefined) conv.botModelBack = conv.modelId ?? null; conv.modelId = alt.m.id; }
  const retryAt = Date.now() + mins * 60000;
  conv.botRetry = { n, at: retryAt };
  BOT_RETRYING.add(conv.id);
  conv.messages.push({ role: 'notice', icon: 'refresh', retry: n, content: alt
    ? L('Deu erro. Tento de novo em {0} min com {1} (tentativa {2} de {3}).', mins, alt.a.name || alt.m.name, n + 1, BOT_RETRY_MIN.length + 1)
    : L('Deu erro. Tento de novo em {0} min (tentativa {1} de {2}).', mins, n + 1, BOT_RETRY_MIN.length + 1) });
  saveConvs();
  const code = failureHttpCode(last.content);
  const reason = (code ? 'HTTP ' + code + ' · ' : '') + failureHint(failureKind(last));
  api('/api/schedules/wakes', { bot: b.id, conv: conv.id, name: L('{0}: nova tentativa', b.name), prompt: L('Continue a tarefa de onde parou. O erro foi: {0}', reason), at: conv.botRetry.at, kind: 'retry', n }).catch((e) => {
    if (conv.botRetry?.at !== retryAt) return;
    BOT_RETRYING.delete(conv.id);
    conv.botRetry = null;
    botModelRestore(conv);
    conv.messages.push({ role: 'notice', icon: 'alert', content: L('Não consegui marcar a nova tentativa: {0}', e.message) });
    saveConvs();
  });
  return true;
}

/** Lição: uma linha no caderno do que fazer diferente. why: 'fail' (desistiu ou trava) ou 'down' (👎). */
async function botLesson(conv, b, why, msg) {
  if (!b || b.lessons === false || conv._dry) return;
  const at = msg ? conv.messages.indexOf(msg) : conv.messages.length - 1;
  const trig = conv.messages.slice(0, at + 1).findLast((m) => m.role === 'user');
  if (!trig || trig.lesson) return;
  trig.lesson = true;
  const run = conv.messages.slice(conv.messages.indexOf(trig) + 1, at + 1);
  const trail = [];
  for (const m of run) {
    if (m.role === 'assistant') for (const tc of m.tool_calls || []) trail.push('→ ' + tc.function.name + ' ' + String(tc.function.arguments || '').slice(0, 200));
    else if (m.role === 'tool') trail.push('← ' + (m.isError ? 'ERRO ' : '') + String(m.content || '').replace(/\s+/g, ' ').slice(0, 220));
  }
  const end = msg || run.findLast((m) => m.role === 'error' || (m.role === 'assistant' && String(m.content || '').trim()));
  const sys = L('Você ajuda um robô de IA a aprender com os próprios erros. Leia o pedido, os passos e o resultado e escreva UMA regra curta (no máximo 25 palavras), no imperativo, que faria a próxima execução dar certo: o que fazer diferente, onde procurar, o que evitar. Generalize: não cite valores que só valem desta vez. Se o problema foi passageiro (internet, servidor fora, limite de uso) ou não houver lição útil, responda só NADA.');
  const user = L('FUNÇÃO DO ROBÔ: {0}\n\nPEDIDO:\n{1}\n\nPASSOS (→ chamada, ← resultado):\n{2}\n\nRESULTADO:\n{3}\n\nO QUE ACONTECEU: {4}', b.role || b.name, clipText(String(trig.content || ''), 1500), trail.slice(-14).join('\n') || '-', clipText(splitThink(String(end?.content || '')).text, 1200), why === 'down' ? L('o usuário deu 👎 nesta resposta') : L('a execução falhou'));
  let rule = '';
  try { rule = await sideAsk(conv, sys, user, { maxTokens: 120, timeout: 45000 }); } catch { return; }
  rule = String(rule || '').split('\n').map((x) => x.trim()).find(Boolean)?.replace(/^[-*•\d.)\s]+/, '').replace(/^["'“]|["'”]$/g, '').trim() || '';
  if (!rule || /^nada\b|^none\b/i.test(rule) || rule.length < 8) return;
  rule = rule.slice(0, 300);
  const mem = (conv.botMemory ||= []), meta = (conv.botMemMeta ||= {});
  const k = rule.toLowerCase();
  if (mem.some((x) => x.toLowerCase() === k)) { const m = (meta[k] ||= { ts: Date.now(), src: L('lição'), hits: 1 }); m.hits = (m.hits || 1) + 1; m.last = Date.now(); saveConvs(); return; }
  mem.push(rule);
  meta[k] = { ts: Date.now(), src: why === 'down' ? L('lição: 👎') : L('lição: falha'), hits: 1, last: Date.now() };
  if (mem.length > 40) for (const x of mem.splice(0, mem.length - 40)) delete meta[x.toLowerCase()];
  botLearnedPush(conv, b, b, rule);
  conv.messages.push({ role: 'notice', icon: 'book' in ICONS ? 'book' : 'check', content: L('Lição anotada no caderno: {0}', rule) });
  saveConvs();
}

/** O que está pendente no studio (bots_report com pending): metas, perguntas e propostas, retornos e erros. */
async function botPendingReport() {
  const out = [];
  const goals = S.convs.filter((c) => c.goal && ['active', 'stuck', 'review', 'limit'].includes(c.goal.status));
  if (goals.length) out.push(L('## Metas abertas') + '\n' + goals.slice(0, 12).map((c) => `- ${clipText(c.goal.text, 160)} · ${c.goal.status}${c.goal.why ? ' (' + clipText(c.goal.why, 100) + ')' : ''} · ${L('conversa')} "${c.title}"`).join('\n'));
  const asks = botLearnFeed().filter((i) => i.kind === 'ask');
  if (asks.length) out.push(L('## Esperando o usuário responder') + '\n' + asks.map(({ b, x }) => `- ${b.name}: ${clipText(x.q, 200)}${x.kind === 'task' ? ' ' + L('(proposta)') : ''}`).join('\n'));
  try {
    const r = await api('/api/schedules/wakes');
    const ws = (r.wakes || []);
    if (ws.length) out.push(L('## Retornos marcados') + '\n' + ws.map((w) => `- ${S.bots.find((b) => b.id === w.bot)?.name || w.bot} · ${fmtStamp(w.at)} · ${w.kind === 'retry' ? L('nova tentativa') : clipText(w.prompt, 160)}`).join('\n'));
  } catch { /* sem a lista */ }
  const failed = S.bots.filter((b) => { const l = botConv(b)?.botLog?.at(-1); return l && !l.ok; });
  if (failed.length) out.push(L('## Última execução deu erro') + '\n' + failed.map((b) => { const e = botConv(b).messages.findLast((m) => m.role === 'error'); return `- ${b.name}: ${clipText(String(e?.content || ''), 200)}`; }).join('\n'));
  return out.length ? out.join('\n\n') : L('Nada pendente.');
}

/** A resposta é "nada novo" (o robô olhou e não achou nada)? */
function botNoNews(text) {
  const t = String(text || '').trim().toLowerCase().replace(/[*_`#>]/g, '');
  return t.length < 160 && /^(nada (de )?novo|sem novidades?|nenhuma novidade|nada a (relatar|reportar)|nothing new|no news|no updates?)\b/.test(t);
}

/** Pausa de todos os robôs (só os gatilhos automáticos; pedir na mão e pelo Telegram continua valendo). */
function botsPausedUntil() { return Number(S.settings.botsPausedUntil) || 0; }
function botsPaused() { return botsPausedUntil() > Date.now(); }
function botsPause(ms) {
  S.settings.botsPausedUntil = ms ? Date.now() + ms : 0;
  store.set('settings', S.settings); // o servidor lê daqui (agenda, vigia e email não acordam robôs pausados)
  renderBotsPage();
  toast(ms ? L('Robôs pausados até {0}.', new Date(S.settings.botsPausedUntil).toLocaleString(LOCALE, { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })) : L('Robôs de volta.'));
}
function botsPauseMenu(anchor) {
  const r = anchor.getBoundingClientRect();
  const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(7, 0, 0, 0); return d - Date.now(); };
  floatMenu(r.right, r.bottom + 4, [
    botsPaused() ? { label: L('Retomar agora'), icon: 'play', onclick: () => botsPause(0) } : null,
    { label: L('Pausar por 1 hora'), icon: 'clock', onclick: () => botsPause(3600e3) },
    { label: L('Pausar por 2 horas'), icon: 'clock', onclick: () => botsPause(7200e3) },
    { label: L('Pausar por 4 horas'), icon: 'clock', onclick: () => botsPause(4 * 3600e3) },
    { label: L('Pausar até amanhã às 7h'), icon: 'clock', onclick: () => botsPause(tomorrow()) },
  ], { align: 'right' });
}

function botMemoryBadge(conv, text) {
  const meta = conv?.botMemMeta?.[String(text).toLowerCase()];
  if (!meta) return null;
  const hits = meta.hits || 1;
  const date = meta.last || meta.ts;
  const stale = date && Date.now() - date > 60 * 86400000 && hits < 2;
  return {
    tone: hits >= 3 ? 'mem-firm' : stale ? 'mem-old' : '', label: hits >= 3 ? L('firme') : stale ? L('antiga') : '',
    detail: [meta.src ? L('de: {0}', meta.src) : '', hits > 1 ? L('{0}× confirmada', hits) : '',
      meta.ts ? new Date(meta.ts).toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit' }) : ''].filter(Boolean).join(' · '),
  };
}

function botMemoryData(bot, conv) {
  const rules = conv?.botMemory || [];
  const chief = S.bots.find((item) => item.observe);
  const identity = chief ? botConv(chief)?.botMemory || [] : [];
  const change = (index, previous, value) => {
    if (rules[index] !== previous) return;
    if (value) rules[index] = value;
    else rules.splice(index, 1);
    saveConvs();
    renderBotsPage();
  };
  return {
    identity: bot.observe ? { own: true } : identity.length ? {
      rules: identity, detail: L('{0} regra(s) do {1}', identity.length, chief.name),
      editLabel: L('Corrigir no {0}', chief.name), edit: () => selectBot(chief.id),
    } : null,
    items: rules.map((text, index) => ({
      id: index + ':' + text, text, badge: botMemoryBadge(conv, text),
      save: (value) => change(index, text, value), remove: () => change(index, text, ''),
    })),
    add(text) {
      const chat = ensureBotConv(bot);
      (chat.botMemory ||= []).push(text);
      saveConvs();
      renderBotsPage();
    },
  };
}

function botHistoryData(conv, limit = 12) {
  const sources = { auto: L('automático'), manual: L('você'), telegram: 'Telegram', test: L('teste') };
  return (conv?.botLog || []).slice(-limit).reverse().map((run, index) => ({
    diagnosis: run.failure ? describeFailure(run.failure) : null,
    locate: run.failure?.id ? () => {
      const index = conv.messages.findIndex(m => m.role === 'error' && m.failure?.id === run.failure.id);
      if (index < 0) return false;
      selectConv(conv.id);
      setView('chat');
      jumpTo(index);
      return true;
    } : null,
    timestamp: run.at, id: run.at + ':' + index, at: fmtStamp(run.at), via: sources[run.via] || run.via,
    time: run.ms >= 60000 ? L('{0} min', Math.round(run.ms / 60000)) : L('{0} s', Math.max(1, Math.round(run.ms / 1000))),
    tools: run.steps || 0, api: run.api, tokens: run.tokens ? run.tokens.toLocaleString(LOCALE) : '—',
    status: run.ok ? 'ok' : 'err', label: run.ok ? L('deu certo') : L('deu erro'),
  }));
}

function telegramDialog() {
  modal({
    title: 'Telegram',
    editor: {
      type: 'telegram',
      labels: {
        loading: L('Carregando...'), description: L('Os robôs mandam os resultados para o seu Telegram, e você pode pedir coisas a eles de lá. Funciona enquanto o studio está aberto (na bandeja serve).'),
        instructionsBefore: L('No Telegram, abra '), instructionsAfter: L(', mande /newbot e escolha um nome (ex.: Meus Robôs).'),
        instructionsToken: L('Ele responde com um token (números, dois-pontos e letras). Cole aqui.'),
        token: L('Token do bot'), connect: L('Conectar'), connecting: L('Conferindo…'),
        open: L('Abrir no Telegram'), linkHint: L('O link leva um código só seu: mensagens de qualquer outra pessoa para esse bot são ignoradas.'),
        waiting: L('Esperando você tocar em Começar…'), replace: L('Trocar o bot'),
        notifications: L('Cada robô manda o resultado quando termina (dá para desligar em Editar › Avisos).'),
        requests: L('Para pedir algo, responda a uma mensagem do robô, ou escreva "Nome: pedido". /robos lista todos.'),
        test: L('Testar'), testing: L('Mandando…'), testSent: L('Mandei uma mensagem de teste.'), disconnect: L('Desligar'), close: L('Fechar'),
      },
      async status(signal) {
        const status = await api('/api/telegram', undefined, { signal });
        const description = status.paired ? L('Conectado: @{0} fala com {1}.', status.bot, status.who || L('você'))
          : L('Bot @{0} conectado. Falta ligar o seu chat: abra o link abaixo no celular ou no computador e toque em Começar.', status.bot);
        return { ...status, description };
      },
      connect: (token, signal) => api('/api/telegram/token', { token }, { signal }),
      test: (signal) => api('/api/telegram/test', {}, { signal }),
      async remove(paired, signal) {
        if (paired && !await confirmBox(L('Desligar o Telegram? Os robôs param de mandar mensagens lá.'), L('Desligar'), true)) return false;
        await api('/api/telegram/remove', {}, { signal });
        return true;
      },
    },
  });
}

// Um resultado por execução. Ignore passos intermediários, testes e alertas suprimidos.
function botResultAt(m) { return m.inboxAt || m.t1 || m.ts || 0; }
function botResult(m, bot) {
  if (m.inboxSkip || m.tool_calls?.length || !botResultAt(m)) return false;
  if (m.role !== 'assistant' && !(m.role === 'error' && m.notified)) return false;
  if (!m.notified && (!m.t1 || m.looped)) return false;
  return !!String(m.content || '').trim() && !(bot.onlyNews && botNoNews(m.content));
}
function botResultUnread(c, m) { return !m.botRead && botResultAt(m) > (c.botSeen || 0); }
function botUnread(b) {
  const c = botConv(b);
  return c?.messages.filter(m => botResultUnread(c, m) && botResult(m, b)).length || 0;
}
function botMarkSeen(conv) {
  if (!conv?.botId) return;
  conv.botSeen = Date.now();
  drawBotBadge();
}

function botInboxData(previous) {
  // A verificação periódica de aprovações não precisa reler o histórico.
  const rows = previous ? previous.filter(row => !row.pending) : [];
  const openChat = c => () => { selectConv(c.id); setView('chat'); };
  for (const group of botNotices()) for (const item of group.items) {
    rows.push({
      key: group.id + ':' + item.id, pending: true, name: item.from, label: group.title,
      at: item.ts || 0, time: item.ts ? fmtStamp(item.ts) : '', text: item.text,
      open: item.conv && openChat(item.conv), answer: item.answer,
    });
  }
  for (const bot of S.bots) {
    const c = botConv(bot);
    if (!c) continue;
    for (const req of approvalQueue(c)) {
      rows.push({ key: 'approval:' + req.key, name: bot.name, label: L('Aprovação'), at: 0,
        pending: true, request: req, text: req.name + ' · ' + req.tool, open: openChat(c) });
    }
    if (previous) continue;
    for (const [index, m] of c.messages.entries()) {
      if (!botResult(m, bot)) continue;
      const error = m.role === 'error';
      const text = error ? String(m.content) : splitThink(String(m.content)).text.trim();
      if (!text) continue;
      const at = botResultAt(m);
      rows.push({
        key: c.id + ':' + (m.perf?.id || at + ':' + index), at, time: fmtStamp(at),
        name: bot.name, label: error ? L('Erro') : L('Resultado'), error,
        text: clipText(text, 360), unread: botResultUnread(c, m), open: openChat(c),
        read: () => { m.botRead = true; },
      });
    }
  }
  return rows.sort((a,b) => Number(!!b.pending) - Number(!!a.pending) || b.at - a.at);
}

function refreshBotInbox(pendingOnly = false) {
  if (S.view !== 'bots' || botsPage?.tab !== 'inbox') return;
  botsPage.inbox = botInboxData(pendingOnly ? botsPage.inbox : null);
  if (!pendingOnly) drawBotBadge();
}
function readBotResults(rows) {
  for (const row of rows) if (row.unread) row.read();
  saveConvs();
  refreshBotInbox();
}
function drawBotBadge() {
  if (!navigation) return;
  const n = S.bots.reduce((t, b) => t + botUnread(b), 0);
  navigation.badges.bots = n > 9 ? '9+' : n;
}

/* ---- rodar agora ---- */
const botDrafts = new Map();
const botSendingFiles = new Set();
const botRequestErrors = new Map();

/** Quanto tempo o aviso de pedido concluído fica na tela. */
const BOT_DONE_MS = 60000;
let botFeedbackTimer = 0;
/** Redesenha o aviso quando ele deve sumir. */
function botFeedbackLater(ms) {
  clearTimeout(botFeedbackTimer);
  botFeedbackTimer = setTimeout(() => updateBotRequest(), Math.max(500, ms + 200));
}

function botRequestState(b) {
  const c = botConv(b);
  let kind = '', text = '';
  if (botSendingFiles.has(b.id)) { kind = 'run'; text = L('Enviando arquivos ao robô…'); }
  else if (running(c) || c?.bg) { kind = 'run'; text = c?.bg?.state === 'queued' ? L('Pedido enviado. Aguardando execução…') : L('Pedido enviado. Robô trabalhando…'); }
  else if (botRequestErrors.has(b.id)) { kind = 'error'; text = botRequestErrors.get(b.id); }
  else {
    const messages = c?.messages || [];
    const sent = messages.findLastIndex((m) => m.botManual);
    // o aviso é sobre o último pedido feito aqui: depois de outra execução (a agendada), ele não vale mais
    const next = sent === -1 ? -1 : messages.findIndex((m, i) => i > sent && m.role === 'user');
    if (sent !== -1 && next === -1) {
      const last = messages.slice(sent + 1).findLast((m) =>
        m.role === 'error' || (m.role === 'notice' && m.icon === 'alert') || (m.role === 'assistant' && !m.tool_calls?.length && String(m.content || '').trim()));
      const job = BG.jobs.get(c.id);
      const age = Date.now() - (last?.t1 || last?.ts || messages[sent].ts || 0);
      if (last?.role === 'assistant') {
        // "concluído" é só um aviso de momento: some sozinho depois de um minuto
        if (age < BOT_DONE_MS) { kind = 'done'; text = L('Pedido concluído. Veja o resultado abaixo.'); botFeedbackLater(BOT_DONE_MS - age); }
      } else if (last || (job?.state === 'error' && job.finished >= messages[sent].ts)) {
        kind = 'error';
        text = last?.content || job?.note || L('O robô não conseguiu concluir o pedido.');
        if (last?.failure) text += ' · ' + failureHint(last.failure.kind);
      } else if (age < BOT_DONE_MS) { kind = 'sent'; text = L('Pedido registrado na conversa.'); botFeedbackLater(BOT_DONE_MS - age); }
    }
  }
  const icon = kind ? svg({ run: 'loader', error: 'alert', done: 'check', sent: 'check' }[kind], kind === 'run' ? 'spin' : '') : '';
  return { kind, text, icon };
}

function updateBotRequest() {
  if (!botsPage?.selected) return;
  const bot = S.bots.find((item) => item.id === botsPage.selected.id);
  if (!bot) return;
  const conv = botConv(bot);
  const disabled = !!(running(conv) || conv?.bg || botSendingFiles.has(bot.id) || bot.on === false);
  botsPage.selected = { ...botsPage.selected, disabled, feedback: botRequestState(bot) };
}

function botRequestError(b, message) {
  botRequestErrors.set(b.id, message);
  updateBotRequest();
  toast(message, 'err');
}

function clearBotDraft(b, text) {
  if (botDrafts.get(b.id) !== text) return;
  botDrafts.delete(b.id);
  if (botsPage?.selected?.id === b.id) botsPage.selected = { ...botsPage.selected, draft: '' };
}

/** Robô desligado só na versão cloud (Editar › Mais opções › Versão cloud): lá ele não roda nem acorda. */
function botCloudOff(b) { return !!(S.info?.cloud && b?.cloudOff); }

async function botRunNow(b, text, opt = {}) {
  if (b.on === false) { botRequestError(b, L('{0} está desligado.', b.name)); return false; }
  if (botCloudOff(b)) { botRequestError(b, L('{0} está desligado na versão cloud. Ligue em Editar › Mais opções, ou use pelo studio do PC.', b.name)); return false; }
  const c = ensureBotConv(b);
  if (running(c) || c.bg || (botSendingFiles.has(b.id) && !opt.refs?.length)) { toast(L('{0} já está trabalhando.', b.name)); return false; }
  let prompt = String(text || b.task || '').trim();
  if (!prompt) { botRequestError(b, L('Escreva a tarefa do robô primeiro (Editar).')); return false; }
  // teste: as ferramentas que mudam algo não executam de verdade (o studio responde como simulação)
  if (opt.dry) prompt += '\n\n' + L('(Execução de TESTE: ferramentas que criam, movem, apagam, enviam ou mudam algo não são executadas de verdade; o studio devolve uma simulação. Siga como se tivessem funcionado e, no fim, liste o que você faria de verdade.)');
  // auto: o texto não foi o usuário que escreveu (tarefa de sempre, arquivos soltos sem pedido): o chefe não aprende com ele
  const refs = opt.refs || [];
  const parts = [{ t: 'text', v: prompt }, ...refs.flatMap(({ name, path }) => [{ t: 'text', v: ' ' }, { t: 'pill', kind: 'file', name, path }])];
  const msg = { role: 'user', content: prompt, parts, refs, botManual: true, ts: Date.now(), ...(opt.dry ? { dry: true } : {}), ...(!String(text || '').trim() || opt.auto ? { autoText: true } : {}) };
  botRequestErrors.delete(b.id);
  c.messages.push(msg);
  c.updatedAt = Date.now();
  saveConvs();
  // pelo celular (central): em segundo plano, pode fechar o app; no PC roda aqui na hora (o horário usa o executor)
  // (o teste roda sempre aqui, para você ver)
  const task = bgMode() && !opt.dry ? startBg(c) : runAgent(c);
  task.catch((error) => botRequestError(b, error.message)).finally(() => {
    if (S.view === 'bots') renderBotsPage();
    drawBotBadge();
  });
  if (S.view === 'bots') renderBotsPage();
  return true;
}

/** Arquivos soltos no robô (ou escolhidos no celular): vão para a pasta de trabalho e ele roda com eles. */
async function botFiles(b, files, text) {
  files = [...files].filter((f) => typeof f === 'string' ? !!f : f?.size != null);
  if (!files.length) { botRequestError(b, L('Nenhum arquivo foi recebido. Selecione arquivos e tente de novo.')); return false; }
  if (b.on === false) { botRequestError(b, L('{0} está desligado.', b.name)); return false; }
  if (botCloudOff(b)) { botRequestError(b, L('{0} está desligado na versão cloud. Ligue em Editar › Mais opções, ou use pelo studio do PC.', b.name)); return false; }
  const c = ensureBotConv(b);
  if (running(c) || c.bg || botSendingFiles.has(b.id)) { toast(L('{0} já está trabalhando.', b.name)); return false; }
  const ws = wsOf(c) || S.ws.path || '';
  const refs = [];
  botRequestErrors.delete(b.id);
  botSendingFiles.add(b.id);
  updateBotRequest();
  if (files.length > 10) toast(L('Só os primeiros 10 arquivos serão enviados.'));
  try {
    for (const f of files.slice(0, 10)) {
      const native = typeof f === 'string';
      const name = (native ? basename(f) : f.name) || 'arquivo';
      try {
        if (!native && f.size > 200 * 1024 * 1024) throw new Error(L('maior que 200 MB'));
        const up = native ? await api('/api/ws/import-file', { ws, path: f })
          : await api('/api/ws/upload?' + new URLSearchParams({ name, ws }), f);
        refs.push({ id: uid(), name: basename(up.path), path: up.path, status: 'ok' });
      } catch (e) { toast(L('Não consegui enviar {0}: {1}', name, e.message), 'err'); }
    }
  } finally {
    botSendingFiles.delete(b.id);
    updateBotRequest();
  }
  if (!refs.length) { botRequestError(b, L('Nenhum arquivo foi enviado.')); return false; }
  const ask = String(text || '').trim() || L('Trabalhe nestes arquivos, dentro da sua função: {0}', refs.map((r) => r.name).join(', '));
  const sent = await botRunNow(b, ask, { refs, auto: !String(text || '').trim() });
  toast(sent ? L('Arquivos enviados para {0}.', b.name) : L('Os arquivos foram copiados para Anexos, mas o robô não iniciou o pedido.'));
  return sent;
}

let botFileTarget = null;
function setBotFileTarget(el) {
  if (botFileTarget === el) return;
  botFileTarget?.classList.remove('bot-file-over');
  botFileTarget = el;
  el?.classList.add('bot-file-over');
}

function isBotFileDrag(e) { return [...(e.dataTransfer?.types || [])].includes('Files'); }

function botDropZone(el, id) {
  el.dataset.botDrop = id;
  el.botDropFiles = async (files) => {
    const bot = S.bots.find((item) => item.id === id);
    if (!bot) return;
    const text = botDrafts.get(id) || '';
    if (await botFiles(bot, files, text)) clearBotDraft(bot, text);
  };
  const hover = (e) => {
    if (!isBotFileDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setBotFileTarget(el);
  };
  el.addEventListener('dragenter', hover);
  el.addEventListener('dragover', hover);
  el.addEventListener('dragleave', (e) => { if (botFileTarget === el && !el.contains(e.relatedTarget)) setBotFileTarget(null); });
  el.addEventListener('drop', (e) => {
    if (!isBotFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    setBotFileTarget(null);
    const items = [...e.dataTransfer.items].filter((item) => item.kind === 'file');
    const files = items.length ? items.filter((item) => !item.webkitGetAsEntry?.()?.isDirectory).map((item) => item.getAsFile()) : e.dataTransfer.files;
    el.botDropFiles(files);
  });
  return () => { if (botFileTarget === el) setBotFileTarget(null); };
}

/* ------------------------------------------------------------ aprender com o que você muda nos arquivos do robô
   Depois de cada execução, guarda uma cópia dos arquivos que ele criou ou editou (até 6, 40 KB cada). Na próxima vez
   que ele acorda, o que você mudou neles entra no prompt: uma categoria corrigida na planilha vira lição. */
const SNAP_MAX = 40 * 1024;
function botFilesTouched(conv) {
  const lastU = conv.messages.map((m) => m.role).lastIndexOf('user');
  const paths = new Set();
  for (const m of conv.messages.slice(lastU + 1)) for (const tc of m.tool_calls || []) {
    if (!['write_file', 'edit_file', 'apply_edit'].includes(tc.function?.name)) continue;
    try { const a = JSON.parse(tc.function.arguments || '{}'); if (a.path) paths.add(String(a.path)); } catch { /* argumentos quebrados */ }
  }
  return [...paths];
}
async function botReadRaw(conv, path) {
  const ws = wsOf(conv) || '';
  try {
    const r = await api('/api/ws/read?ws=' + encodeURIComponent(ws) + '&path=' + encodeURIComponent(path));
    return typeof r?.text === 'string' && r.text.length <= SNAP_MAX ? r.text : null;
  } catch {
    // fora da pasta de trabalho (o robô gravou num caminho absoluto): lê pela ferramenta, só a pasta do arquivo
    if (!/^([a-zA-Z]:)?[\\/]/.test(path)) return null;
    try {
      const dir = path.replace(/[\\/][^\\/]*$/, '') || '/';
      const r = await api('/api/tools/call', { name: 'read_file', arguments: { path }, allow: [dir], ws });
      const t = String(r?.content || '');
      return !r?.isError && t.length <= SNAP_MAX && !/^\[(linhas|lines) \d/.test(t) ? t : null;
    } catch { return null; }
  }
}
async function botSnapFiles(conv) {
  if (conv._dry) return;
  const paths = botFilesTouched(conv);
  if (!paths.length) return;
  const snaps = (conv.botSnaps ||= {});
  for (const p of paths) { const t = await botReadRaw(conv, p); if (t != null) snaps[p] = { t, at: Date.now() }; }
  const keys = Object.keys(snaps).sort((a, b) => snaps[b].at - snaps[a].at);
  for (const k of keys.slice(6)) delete snaps[k];
  saveConvs();
}
/** Linhas que saíram e que entraram (sem a ordem): basta para "trocou alimentação por mercado". */
function botLineDiff(a, b) {
  const count = (arr) => { const m = new Map(); for (const l of arr) m.set(l, (m.get(l) || 0) + 1); return m; };
  const A = a.split('\n').map((l) => l.trimEnd()), B = b.split('\n').map((l) => l.trimEnd());
  const ca = count(A), cb = count(B);
  const gone = [], added = [];
  for (const l of A) { if ((cb.get(l) || 0) > 0) cb.set(l, cb.get(l) - 1); else if (l.trim()) gone.push(l); }
  const ca2 = count(A);
  for (const l of B) { if ((ca2.get(l) || 0) > 0) ca2.set(l, ca2.get(l) - 1); else if (l.trim()) added.push(l); }
  return { gone, added };
}
async function botFileNote(conv) {
  const snaps = conv.botSnaps || {};
  const parts = [];
  for (const [p, s] of Object.entries(snaps)) {
    const now = await botReadRaw(conv, p);
    if (now == null || now === s.t) continue;
    const { gone, added } = botLineDiff(s.t, now);
    if (!gone.length && !added.length) continue;
    parts.push(L('Arquivo {0}:', p) + (gone.length ? '\n' + gone.slice(0, 12).map((l) => '- ' + clipText(l, 200)).join('\n') : '') + (added.length ? '\n' + added.slice(0, 12).map((l) => '+ ' + clipText(l, 200)).join('\n') : ''));
    s.t = now; s.at = Date.now();
  }
  if (!parts.length) return '';
  saveConvs();
  return L('## O usuário mexeu nos seus arquivos desde a última vez\n{0}\nLinhas com - eram suas e ele tirou ou trocou; com + são dele. Se a mudança mostra uma preferência (ex.: trocou a categoria que você deu), guarde com bot_memory add para acertar das próximas vezes, e corrija o resto do mesmo jeito se fizer sentido.', parts.join('\n\n'));
}

/* ============================================================ tela */
let botsPage;
let botTemplateFilter;

let botCheckRequest = false;
async function updateBotChecks() {
  if (botCheckRequest || S.view !== 'bots' || !botsPage) return;
  if (botsPage.tab === 'history') Object.assign(botsPage, botWorkspaceData());
  if (!S.schedules.length) return;
  botCheckRequest = true;
  try {
    const data = await api('/api/schedules/state');
    if (!data || S.view !== 'bots') return;
    scheduleResults = data;
    botsPage.bots = S.bots.map(botRow);
    if (botsPage.tab === 'agenda') Object.assign(botsPage, botWorkspaceData());
    const selected = S.bots.find(b => b.id === botsPage.selected?.id);
    if (selected) botsPage.selected = botDetails(selected);
  } catch { /* mantém a leitura anterior enquanto reconecta */ }
  finally { botCheckRequest = false; }
}
if (!EXECUTOR) setInterval(updateBotChecks, 15000);

function botChecks(bot) {
  return bot.on !== false && bot.when ? scheduleResults['bot-' + bot.id] || {} : {};
}

function botWorkspaceData() {
  const byId = new Map(S.bots.map(bot => [bot.id, bot]));
  const schedules = S.schedules.map(s => {
    const bot = byId.get(s.botId);
    const status = scheduleResults[s.id] || {};
    const paused = S.pauseAutomations || s.on === false || (bot && (botsPaused() || bot.on === false || botCloudOff(bot)));
    return {
      id: s.id, name: s.name, when: s.when, created: s.created, next: status.next,
      summary: describeWhen(s.when), paused, error: status.lastError,
      open: () => bot ? selectBot(bot.id) : editSchedule(s),
    };
  });
  // Desligar o robô remove o agendamento no servidor, mas preserva sua configuração.
  for (const bot of S.bots) {
    if (bot.on !== false || !bot.when || schedules.some(s => s.id === 'bot-' + bot.id)) continue;
    schedules.push({ id: 'bot-' + bot.id, name: bot.name, summary: describeWhen(bot.when), paused: true, open: () => selectBot(bot.id) });
  }
  const history = S.bots.flatMap(bot => botHistoryData(botConv(bot), 60).map(run => ({
    ...run, id: bot.id + ':' + run.id, name: bot.name, botId: bot.id, open: () => { if (!run.locate?.()) selectBot(bot.id); },
  }))).sort((a, b) => b.timestamp - a.timestamp);
  return { schedules, history };
}

function showBotTab(tab) {
  if (!botsPage) return;
  setBotFileTarget(null);
  if (botsPage.tab !== tab) $('#view-bots').scrollTop = 0;
  botsPage.tab = tab;
  if (tab === 'inbox') { refreshBotInbox(); return; }
  if (tab === 'mine') { botsPage.bots = S.bots.map(botRow); botsPage.inbox = []; }
  if (tab === 'agenda') renderCalendar();
  if (tab !== 'mine') {
    Object.assign(botsPage, botWorkspaceData());
    void updateBotChecks();
  }
}

function renderBotsPage() {
  const host = $('#view-bots .bots-page');
  if (!host) return;
  botsPage ||= window.StudioChat.mountBotsPage(host, {
    labels: liveLabels(() => ({
      designer: {
        title: L('O que seu robô vai fazer?'),
        hint: L('Descreva a tarefa e quando ela deve acontecer.'),
        change: L('O que você quer mudar?'),
        manual: L('Editor manual'),
        templates: L('Modelos prontos'),
        plan: L('Gerar prévia'),
        history: L('Conversa de criação e edição'), ready: L('Prévia pronta para revisão.'), updated: L('Prévia atualizada.'), you: L('Você'),
        pageFilter: L('Consultar o modelo só quando o texto da página mudar'),
        intervals: [5, 15, 30, 60].map(n => ({ kind: n === 60 ? 'hours' : 'minutes', every: n === 60 ? 1 : n,
          label: n === 60 ? '1 h' : n + ' min', value: n === 60 ? '1 h' : n + ' min' })),
        checkPage: L('Testar acesso à página'), simulate: L('Simular sem salvar'), checking: L('Verificando a proposta…'),
        repairing: L('Corrigindo a configuração…'),
        waiting: L('Aguardando o modelo…'),
        receiving: L('Recebendo a configuração…'),
        validating: L('Conferindo a configuração…'),
        fallback: L('Tentando com o modelo local…'),
        chars: L('caracteres recebidos'),
        stopped: L('Geração interrompida. Seu texto foi mantido.'),
        slow: L('Ainda aguardando resposta. Você pode parar sem perder o texto.'),
        timeout: L('O modelo parou de responder. Tente novamente ou abra o editor manual.'),
        local: L('Modelo local'), retry: L('Tentar novamente'),
        news: L('Notícias de IA'),
        newsText: L('Todo dia às 8h, resuma as notícias de IA com links das fontes.'),
        files: L('Revisar arquivos'),
        filesText: L('Quando eu pedir, leia os arquivos anexados e destaque pendências e prazos.'),
        week: L('Planejar a semana'),
        weekText: L('Toda segunda às 9h, pergunte minhas prioridades e monte um plano semanal.'),
        review: L('Confira antes de salvar'),
        accept: L('Confirmo a tarefa, os acessos e a programação acima.'),
        test: L('Salvar e simular'),
        more: L('Preferências dos robôs'),
        refine: L('Atualizar prévia'),
        warn: L('Ao salvar, o robô fica ativo mesmo se você escolher simular.'),
        privacy: L('Evite senhas e chaves de API.'),
        restart: L('Recomeçar'), answer: L('Responda à pergunta acima'),
        create: L('Criar robô'), save: L('Salvar'), cancel: L('Cancelar'), stop: L('Parar'),
      },
      tabs: { mine: L('Meus robôs'), inbox: L('Caixa de entrada'), agenda: L('Agenda'), history: L('Histórico') },
      inbox: {
        title: L('Caixa de entrada'), more: L('Mostrar mais'), search: L('Buscar robô ou mensagem'), all: L('Tudo'), pending: L('Pendências'),
        results: L('Resultados'), errors: L('Erros'), unread: L('Não lidas'), read: L('Marcar como lida'),
        bulk: L('Marcar resultados filtrados como lidos'), empty: L('Nenhuma mensagem neste filtro.'),
        open: L('Abrir a conversa'), yes: L('Sim'), no: L('Não'),
      },
      agenda: {
        locale: LOCALE, week: WEEKDAYS(), day: L('Dia'), weekly: L('Semana'), month: L('Mês'),
        schedule: L('Nova tarefa agendada'), today: L('Hoje'), back: L('Anterior'), forward: L('Próximo'),
        previous: L('Mês anterior'), next: L('Próximo mês'), add: L('Novo post'), suggest: L('Sugerir temas'),
        event: L('Por evento'), paused: L('Pausado'), empty: L('Nenhum horário ou post neste período.'),
        post: L('Post'), statuses: Object.fromEntries(CAL_ST), loading: L('Carregando...'),
        all: L('Todos os robôs'), errors: L('Só falhas'), emptyLog: L('Nenhuma execução encontrada.'),
        more: L('Mostrar mais'), count: n => L('{0} horários', n), retry: L('Tentar novamente'),
      },
      title: L('Robôs'),
      quietFrom: L('Silêncio das'), quietTo: L('às'),
      quietHelp: L('De madrugada os robôs trabalham, mas não tocam notificação. O resultado fica na conversa deles.'),
      yes: L('Sim'), no: L('Não'),
      details: {
        actionsMenu: L('Mais opções'),
        send: L('Enviar pedido ao robô'), upload: L('Mandar arquivos'), drop: L('Arraste arquivos para cá ou clique para escolher'),
        choose: L('Escolher arquivos'), results: L('Últimos resultados'), more: L('Mostrar tudo'), less: L('Mostrar menos'),
        noResults: L('Ainda não trabalhou. Clique em Rodar agora para ver como ele se sai.'),
        history: L('Histórico'), noHistory: L('As execuções aparecem aqui: quando, de onde, quanto durou e quanto gastou.'),
        historyColumns: [L('Quando'), L('Origem'), L('Duração'), L('Ferramentas'), L('Tokens'), ''],
        memory: {
          forAll: L('Para todos os robôs'),
          ownIdentity: L('O que está no caderno abaixo entra no prompt de todos os outros robôs como a sua identidade de trabalho. Clique num item para corrigir; o x apaga.'),
          identity: L('Identidade de trabalho'), memory: L('Caderno'), memoryHint: L('o que você ensinou; entra em toda execução'),
          empty: L('Vazio. Quando você corrigir o robô na conversa dele ("newsletter não é importante"), ele anota aqui.'),
          edit: L('Clique para corrigir'), forget: L('Esquecer'), teach: L('Ensinar uma regra (ex.: Responda sempre em tópicos)'), add: L('Adicionar'),
        },
      },
    })),
    icons: { more: svg('more'), bot: svg('bot' in ICONS ? 'bot' : 'users'), send: svg('send'), download: svg('download'), close: svg('x'), add: svg('plus') },
    actions: {
      schedule(day) {
        const d = new Date(day);
        d.setHours(9, 0, 0, 0);
        editSchedule(null, cur(), d > new Date() ? d : new Date(Date.now() + 3600000));
      },
      switchTab: showBotTab, refreshInbox: refreshBotInbox, readResults: readBotResults, edit: editPost, suggest: calSuggest, reload: renderCalendar,
      quiet(key, value) {
        S.settings[key] = value || (key === 'quietFrom' ? '23:00' : '07:30');
        S.settings.quietTz = new Date().getTimezoneOffset();
        store.set('settings', S.settings);
        renderBotsPage();
      },
    },
  });
  drawBotBadge();
  if (!S.emailAccounts) loadEmailAccounts();
  const selected = S.bots.find(({ id }) => id === S.botSel) || S.bots[0];
  S.botSel = selected?.id || null;
  const paused = botsPaused();
  Object.assign(botsPage, {
    actions: [
      botPageAction('pause', paused ? L('Pausados até {0}', new Date(botsPausedUntil()).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })) : L('Pausar todos'),
        paused ? 'play' : 'pause' in ICONS ? 'pause' : 'stop', botsPauseMenu, { class: paused ? 'warn' : '', title: L('Pausar os gatilhos automáticos de todos os robôs') }),
      botPageAction('telegram', 'Telegram', 'plane', () => telegramDialog()),
      botPageAction('email', L('Contas de email'), 'mail' in ICONS ? 'mail' : 'link', () => emailAccountsDialog()),
      botPageAction('new', L('Novo robô'), 'plus', () => botNewDialog(), { class: 'primary' }),
    ],
    ...(botsPage.tab === 'inbox' ? { inbox: botInboxData() } : botsPage.tab !== 'mine' ? botWorkspaceData() : {}),
    quietFrom: S.settings.quietFrom || '23:00', quietTo: S.settings.quietTo || '07:30',
    notices: botNotices(), bots: S.bots.map(botRow), selected: selected ? botDetails(selected) : null,
    starter: selected ? null : (botsPage.starter?.source === botDesignerProvider() ? botsPage.starter : botDesigner(null)),
  });
  void updateBotChecks();
}

function botPageAction(id, label, icon, run, extra) {
  return { id, label, icon: svg(icon), run, ...extra };
}

const TPL_TAGS = { email: ['work'], news: ['news'], downloads: ['pc', 'home'], pc: ['pc'], site: ['dev'], chief: ['work'], imgedit: ['home'], expenses: ['home', 'work'], review: ['dev'], price: ['home'], weekly: ['work'], backup: ['pc'], models: ['dev', 'news'], cloud: ['dev'], reader: ['news'], planner: ['work'], blank: [] };
const TPL_TAG_NAMES = () => [['', L('Todos')], ['home', L('Casa')], ['work', L('Trabalho')], ['pc', L('PC')], ['dev', L('Programação')], ['news', L('Notícias')]];

function botTemplateData(pick) {
  botTemplateFilter ||= window.StudioChat.createBotTemplateFilter();
  const filters = TPL_TAG_NAMES();
  return {
    filter: botTemplateFilter, filters, tagNames: Object.fromEntries(filters), filtersLabel: L('Filtrar modelos'),
    items: BOT_TEMPLATES().map((template) => ({
      id: template.key, blank: template.key === 'blank', avatar: botAvatar(template), tags: TPL_TAGS[template.key] || [],
      name: template.name, role: template.role || L('Você define a função e a tarefa.'), pick: () => pick(template),
    })),
  };
}

function botAvatar(bot) {
  const symbols = { email: 'mail', news: 'globe', review: 'code', downloads: 'folder', pc: 'cpu', site: 'globe', imgedit: 'image', planner: 'calendar', expenses: 'dollar', backup: 'archive', weekly: 'calendar', reader: 'book', models: 'layers', cloud: 'cloud', chief: 'users', price: 'tag' };
  const symbol = symbols[bot.key || botKind(bot)];
  return { icon: symbol ? svg(symbol) : '', color: bot.color || '#5b5bd6', initial: String(bot.name || '?').trim().charAt(0).toUpperCase() };
}

function botStatus(b) {
  const c = botConv(b);
  if (b.on === false) return ['off', L('desligado')];
  if (botCloudOff(b)) return ['off', L('desligado na versão cloud')];
  if (c && (running(c) || c.bg)) return ['run', L('trabalhando')];
  if (S.pauseAutomations || botsPaused()) return ['off', L('Pausado')];
  if (c?.botStop && c.botRuns?.day === new Date().toDateString()) return ['off', L('Limite diário')];
  if (botChecks(b).lastError || c?.botLog?.at(-1)?.ok === false) return ['error', L('Atenção')];
  return ['idle', b.when?.kind === 'email' ? L('vigiando o email') : b.when?.kind === 'watch' ? L('vigiando') : b.when?.kind === 'taskdone' ? L('esperando uma tarefa terminar') : b.when?.kind === 'boot' ? L('roda ao ligar o PC') : b.when ? L('esperando') : L('manual')];
}

function selectBot(id, scroll = false) {
  showBotTab('mine');
  S.botSel = id;
  renderBotsPage();
  if (scroll) narrowScrollTo('#view-bots .bot-pane');
}

function moveBot(id, target) {
  const from = S.bots.findIndex((bot) => bot.id === id);
  const to = S.bots.findIndex((bot) => bot.id === target);
  if (from < 0 || to < 0 || from === to) return;
  const [bot] = S.bots.splice(from, 1);
  S.bots.splice(to, 0, bot);
  saveBots();
  renderBotsPage();
}

function botRow(bot) {
  const conv = botConv(bot);
  const last = conv?.messages.filter((message) => message.role === 'assistant' && String(message.content || '').trim()).at(-1);
  const [status, statusLabel] = botStatus(bot);
  return {
    id: bot.id, name: bot.name, status, statusLabel, avatar: botAvatar(bot), unread: botUnread(bot),
    description: last ? clipText(splitThink(String(last.content)).text.replace(/\s+/g, ' '), 90) : bot.role || L('ainda não trabalhou'),
    trigger: botChecks(bot).next ? L('próxima: {0}', fmtStamp(botChecks(bot).next)) : bot.on !== false && bot.when ? describeWhen(bot.when) : '',
    dropLabel: L('Solte os arquivos para {0}', bot.name), select: () => selectBot(bot.id, true),
    bindDrop: (element) => botDropZone(element, bot.id), moveFrom: (id) => moveBot(id, bot.id),
  };
}

function botDetails(bot) {
  const state = botChecks(bot);
  const conv = botConv(bot);
  const [status, statusLabel] = botStatus(bot);
  const today = conv?.botRuns?.day === new Date().toDateString() ? conv.botRuns : null;
  const runs = today?.n || 0;
  const tokens = today?.tok || 0;
  const capacity = b => b.toLocaleString(LOCALE);
  const results = (conv?.messages || []).filter((message) => message.role === 'assistant' && String(message.content || '').trim()).slice(-4).reverse();
  const busy = running(conv) || conv?.bg || botSendingFiles.has(bot.id);
  const disabled = !!busy || bot.on === false;
  return {
    id: bot.id, name: bot.name, role: bot.role, avatar: botAvatar(bot), status, statusLabel, disabled,
    requestLabel: L('Pedido para {0}', bot.name), requestHint: L('Pedir algo a {0} agora (ou deixe vazio para a tarefa de sempre)', bot.name),
    dropLabel: L('Solte os arquivos para {0}', bot.name),
    draft: botDrafts.get(bot.id) || '', setDraft: (text) => botDrafts.set(bot.id, text),
    async send(text) { if (await botRunNow(bot, text)) clearBotDraft(bot, text); },
    async upload(files, text) { if (await botFiles(bot, files, text)) clearBotDraft(bot, text); },
    bindDrop: (element) => botDropZone(element, bot.id), feedback: botRequestState(bot),
    actions: [
      botPageAction('run', L('Rodar agora'), 'play', () => botRunNow(bot), { class: 'primary', disabled }),
      botPageAction('dry', L('Testar sem mudar nada'), 'eye', () => botRunNow(bot, '', { dry: true }), {
        short: L('Testar'), title: L('Roda a tarefa sem mudar nada: criar, mover, apagar e enviar viram simulação. Você vê o que ele faria.'), disabled: !!busy,
      }),
      botPageAction('chat', L('Abrir a conversa'), 'chat', () => { const chat = ensureBotConv(bot); selectConv(chat.id); setView('chat'); }),
      botPageAction('prompt', L('Ajustar por texto'), 'chat', () => botNewDialog(bot)),
      botPageAction('edit', L('Editar'), 'edit' in ICONS ? 'edit' : 'gear', () => botEditDialog(bot)),
      botPageAction('power', bot.on === false ? L('Ligar') : L('Desligar'), bot.on === false ? 'play' : 'stop', () => {
        bot.on = bot.on === false; saveBots(); botSyncSchedule(bot); renderBotsPage();
      }),
      botPageAction('delete', L('Apagar'), 'trash', () => botDelete(bot), { class: 'danger' }),
    ],
    revisionLabel: L('Alterações do robô'),
    revisions: (bot.revisions || []).slice().reverse().map(r => ({
      at: fmtStamp(r.at), changes: r.fields.map(k => k === 'created' ? L('Criado') : botFields()[k]).join(', ') || L('Mais opções'),
    })),
    facts: [
      state.lastError && { label: L('Falhas seguidas') + ' · ' + (state.failures || 1), value: state.lastError },
      state.checked && { label: L('Última verificação'), value: fmtStamp(state.checked) + ' · ' + L('{0} verificações', state.checks) },
      state.success && { label: L('Última consulta bem-sucedida'), value: fmtStamp(state.success) },
      state.outcome && !state.lastError && { label: L('Resultado'), value: state.outcome === 'quiet' ? L('Sem novidades') : state.outcome === 'browser' ? L('Conferir no navegador') : L('Mudança detectada') },
      state.next && !botsPaused() && { label: L('Próxima verificação'), value: fmtStamp(state.next) },
      conv?.botLog?.length && { label: L('Última execução'), value: fmtStamp(conv.botLog.at(-1).at) },
      { label: bot.on !== false && bot.when ? L('Próximo gatilho') : L('Quando'), value: bot.when ? describeWhen(bot.when) : L('Só quando você chama') },
      { label: L('Hoje'), value: [bot.perDay ? L('{0} de {1} execuções', runs, bot.perDay) : L('{0} execuções', runs),
        bot.tokDay ? L('{0} de {1} tokens', capacity(tokens), capacity(Number(bot.tokDay))) : tokens ? L('{0} tokens', capacity(tokens)) : ''].filter(Boolean).join(' · ') },
      { label: L('Ferramentas'), value: [...(bot.groups || []).map((key) => BOT_GROUPS().find(([id]) => id === key)?.[1] || key), ...(bot.mcp || [])].join(', ') || L('só caderno e outros robôs') },
      { label: L('Aprovação'), value: BOT_APPROVE().find(([id]) => id === (bot.approve || 'sensitive'))?.[1] },
      (bot.groups || []).includes('image') && { label: L('Imagens com IA'), value: imageAiLabel(bot.imageAi) },
    ].filter(Boolean),
    results: results.map((message, index) => {
      const text = splitThink(String(message.content)).text;
      return {
        id: message.ts || message.t1 || text.slice(0, 60) + index,
        when: fmtStamp(message.t1 || message.ts || conv.updatedAt), html: md(text),
        long: text.length > 900 || text.split('\n').length > 18,
      };
    }),
    history: botHistoryData(conv), memory: botMemoryData(bot, conv),
  };
}

async function botDelete(b) {
  if (!(await confirmBox(L('Apagar o robô "{0}"? A conversa dele continua nas conversas.', b.name), L('Apagar'), true))) return;
  S.bots = S.bots.filter((x) => x !== b);
  botDrafts.delete(b.id);
  botRequestErrors.delete(b.id);
  S.schedules = S.schedules.filter((x) => x.id !== 'bot-' + b.id);
  saveSchedules(); saveBots();
  const c = botConv(b); if (c) { delete c.botId; saveConvs(); }
  renderBotsPage(); renderConvList();
}

function botNewDialog(bot = null) {
  if (S.view !== 'bots') setView('bots');
  showBotTab('mine');
  botsPage.designer = botDesigner(bot);
}

function botFields() {
  return { name: L('Nome'), role: L('Função'), task: L('Tarefa'), when: L('Quando'), groups: L('Ferramentas'), approve: L('Aprovação'), on: L('Ativo') };
}

function botDesignerProvider() {
  return apiFor('background') || mainApiForChat(null)?.id || null;
}

// Uma transmissão não é uma queda de site. Monte uma proposta revisável
// para pedidos simples e deixe restrições adicionais para o planejador.
function youtubeLiveDraft(request) {
  const match = request.match(/https?:\/\/(?:(?:www|m)\.)?youtube\.com\/(@[\p{L}\p{N}_.-]*[\p{L}\p{N}_-]|channel\/UC[\w-]+)(?:\/(?:live|streams)?)?(?=$|[\s,!]|\.(?:\s|$))/iu);
  if (!match || match[1].length > 65) return null;
  const intent = request.replace(match[0], '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  if (!/(?:\blives?\b|\blivestreams?\b|ao vivo|直播)/.test(intent) ||
      !/(?:\b(?:avise|avisar|alerta|notifique|notify|alert|tell me)\b|提醒|通知)/.test(intent)) return null;
  const extra = intent.replace(/\b(?:quero|criar|um|uma|o|a|robo|bot|que|me|avise|avisar|alerta|notifique|de|das?|dos?|quando|estiver|entrar|em|fizer|canal|lives?|ao vivo|youtube|use|usar|navegador|talvez|por favor|please|create|notify|alert|tell|when|this|the|channel|goes|is|livestreams?|on|using|browser)\b/gu, '')
    .replace(/(?:请|提醒|通知|我|频道|开始|直播|时|这个)/g, '');
  if (/[^\s,!.?]/u.test(extra)) return null;
  const url = 'https://www.youtube.com/' + match[1] + '/live';
  return {
    name: L('Ao vivo · {0}', match[1]),
    role: L('Verificar se o canal está ao vivo. Lives curtas podem passar entre verificações.'),
    probe: { mode: 'live', url },
    task: L('Abra {0} no navegador. Confirme que a transmissão está ao vivo agora, não agendada ou gravada. Se for nova, avise na conversa com título e link e anote o ID no caderno. Se estiver offline ou já tiver avisado desse ID, responda apenas “Nada novo.” Se não conseguir verificar, explique o erro.', url),
    groups: ['browser'], onlyNews: true,
    when: robotEditorWhen(null, { kind: 'hours', every: 1 }, new Set()),
  };
}

// A prévia não executa ferramentas do agente. Sondagens só usam alvos fornecidos pelo usuário.
function botPublicUrl(text) {
  const links = text.match(/https:\/\/[^\s<>"']+/gi) || [];
  if (links.length !== 1) return '';
  try {
    const u = new URL(links[0].replace(/[.,!)]+$/, ''));
    return u.username || u.password || u.port || u.hash ? '' : u.href;
  } catch { return ''; }
}

function botInterval(text) {
  const m = text.trim().match(/^(?:(?:a cada|cada|every|de|每)\s*)?(\d+)\s*(min(?:uto[s]?|ute[s]?)?|分钟|h(?:oras?|ours?)?|小时)[.!]?$/i);
  if (!m) return null;
  const kind = /^(?:h|小时)/i.test(m[2]) ? 'hours' : 'minutes';
  return robotEditorWhen(null, { kind, every: Number(m[1]) }, new Set());
}

// Só as mensagens do usuário podem definir o canal e o horário.
function youtubeUploadDraft(request) {
  const links = request.match(/https?:\/\/[^\s<>"']+/gi) || [];
  const channels = [];
  for (const link of links) {
    let url;
    try { url = new URL(link.replace(/[,.!)]*$/, '')); } catch { return null; }
    if (url.username || url.password || url.port) return null;
    if (url.hostname === 'youtu.be') continue;
    if (!['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)) return null;
    const channel = url.pathname.match(/^\/(@[\p{L}\p{N}_.-]{1,65}|channel\/UC[\w-]{1,55})(?:\/(?:videos|featured)?)?\/?$/u);
    if (channel) channels.push(channel[1]);
    else if (!/^\/(?:watch|shorts\/|live\/)/.test(url.pathname)) return null;
  }
  const intent = request.replace(/https?:\/\/\S+/gi, ' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (!links.length && !/youtube/.test(intent)) return null;
  if (!/\b(?:videos?|uploads?)\b|视频/.test(intent) ||
      !/\b(?:avis\w*|notifi\w*|notify|alert\w*|monitor\w*)\b|提醒|通知/.test(intent) ||
      !/\b(?:post\w*|public\w*|lancar|nov[oa]s?|new|uploads?)\b|发布|新视频/.test(intent)) return null;
  // Não descarte filtros, destinos ou calendários mais complexos.
  const rest = intent.replace(/\b(?:quero|crie|criar|um|uma|o|a|bot|robo|que|para|pra|me|avisar|avise|notificar|notifique|alerta|quando|assim|canal|youtube|de|do|os|no|na|videos?|novos?|postar|poste|publicar|publique|lancar|todo|todos|dia|dias|diariamente|as|a cada|every|daily|at|notify|when|this|channel|uploads?|posts?|new|on|the|please|monitorar|monitore)\b/g, '')
    .replace(/(?:请|当|频道|发布|新视频|时|通知|提醒|我|每天)/g, '')
    .replace(/\b\d{1,2}:\d{2}\b|\b\d+\s*(?:minutos?|minutes?|min|horas?|hours?|h)\b/g, '');
  if (/[^\s,.!?]/.test(rest) || new Set(channels).size > 1) return null;
  if (!channels.length) return { question: L('Envie o link do canal do YouTube, como https://www.youtube.com/@canal. O link de um vídeo não identifica o canal para este monitor.') };
  const url = 'https://www.youtube.com/' + channels[0] + '/videos';
  const time = intent.match(/\b(\d{1,2}:\d{2})\b/g)?.at(-1);
  const interval = intent.match(/\b\d+\s*(?:minutos?|minutes?|min|horas?|hours?|h)\b/g)?.at(-1);
  if (time && interval) return null;
  if (!time && !interval) return { question: L('Quando devo verificar se há vídeos novos? Escolha um horário diário ou um intervalo.') };
  if (time && !/^([01]?\d|2[0-3]):[0-5]\d$/.test(time)) return { question: L('Qual horário devo usar?') };
  return {
    name: L('Vídeos novos · {0}', channels[0]),
    role: L('Avisar quando o canal publicar vídeos novos.'),
    task: L('Abra {0} no navegador. Na primeira consulta, registre no caderno os IDs dos vídeos publicados sem avisar sobre os antigos. Depois, avise na conversa apenas sobre vídeos novos, com título e link. Atualize os IDs no caderno. Ignore lives, estreias futuras e repetições. Sem novidades, responda “Nada novo.” Se a leitura falhar, informe o erro e preserve o registro.', url),
    when: time ? { kind: 'daily', time: time.padStart(5, '0') } : botInterval(interval),
    groups: ['browser'], onlyNews: true, telegram: false,
  };
}

function parseBotProposal(text) {
  const raw = text.trim();
  try { return JSON.parse(raw); } catch {
    // Uma única proposta com introdução ou cercas Markdown. Nunca juntar objetos parciais.
    const start = raw.indexOf('{'), end = raw.lastIndexOf('}');
    if (start < 0 || end < start || raw.startsWith('[')) return null;
    return JSON.parse(raw.slice(start, end + 1));
  }
}

function botCapabilityPlan(request) {
  const url = botPublicUrl(request);
  if (!url) return null;
  const live = youtubeLiveDraft(request);
  if (live) return live;
  const intent = request.replace(/https:\/\/\S+/i, '').trim();
  if (!/^(?:(?:me )?(?:avise|alerte|notifique) (?:quando|se) (?:a |o |esta |este )?(?:página|site|link)?\s*(?:mudar|for alterad[ao])|(?:monitorar|monitore|acompanhe) (?:as )?(?:mudanças|alterações)(?: n[ao] (?:site|página))?|notify me (?:when|if) (?:this page |the page |it )?changes|monitor (?:page )?changes|网页变化时通知我)[.!]?$/i.test(intent)) return null;
  return {
    name: L('Mudanças · {0}', new URL(url).hostname.slice(0, 65)),
    role: L('Acompanhar mudanças no texto da página.'),
    task: L('Leia {0} e compare com o último registro do caderno. Na primeira leitura, guarde uma referência. Depois, resuma apenas mudanças relevantes e atualize o registro. Se não houver novidades, responda “Nada novo.”', url),
    groups: ['web'], onlyNews: true, pageUrl: url, when: robotEditorWhen(null, { kind: 'hours', every: 1 }, new Set()),
    probe: { mode: 'page', url },
  };
}

function normalizeBotPlan(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return result;
  const aliases = { tools: 'groups', schedule: 'when', instructions: 'task', description: 'role' };
  for (const [key, field] of Object.entries(aliases)) {
    if (key in result && !(field in result)) { result[field] = result[key]; delete result[key]; }
  }
  const groups = { web_fetch: 'web', web_search: 'web', browser_navigate: 'browser', browser_screenshot: 'browser', read_file: 'read', list_directory: 'read' };
  if (typeof result.groups === 'string') result.groups = result.groups.split(',');
  if (Array.isArray(result.groups)) result.groups = result.groups.map(group => {
    if (typeof group !== 'string') return group;
    const key = group.trim().toLowerCase();
    return Object.hasOwn(groups, key) ? groups[key] : key;
  });
  const w = result.when;
  if (typeof w === 'string' && ['manual','boot','taskdone'].includes(w)) result.when = { kind: w };
  if (w && typeof w === 'object') {
    if (w.kind === 'hourly') { w.kind = 'hours'; w.every ??= 1; }
    if (w.kind === 'interval' && ['minutes', 'hours'].includes(w.unit)) w.kind = w.unit;
    if (typeof w.every === 'string' && /^\d+$/.test(w.every)) w.every = Number(w.every);
    if (typeof w.time === 'string' && /^\d:\d\d$/.test(w.time)) w.time = '0' + w.time;
  }
  return result;
}

function botProbeAllowed(bot) {
  const probe = bot.probe;
  const group = probe?.mode === 'live' ? 'browser' : 'web';
  return probe?.url && bot.task.includes(probe.url) && bot.groups.includes(group) &&
    bot.approve !== 'all' && (!bot.rules?.[group] || bot.rules[group] === 'auto') &&
    ['minutes','hours'].includes(bot.when?.kind);
}

async function simulateBotPlan(next, provider, signal) {
  const catalog = await botToolsByGroup();
  const missing = next.groups.filter(id => !catalog[id]?.length);
  if (missing.length) throw new Error(L('Ferramentas indisponíveis: {0}', missing.join(', ')));
  if (signal.aborted) return;
  if (next.probe) {
    const { status } = await api('/api/schedules/probe', next.probe, { signal });
    if (status === 'browser') return L('Página acessível. O navegador ainda precisa confirmar a transmissão.');
    if (status === 'offline') return L('Canal acessível. Nenhuma live identificada agora.');
    if (status !== 'ok') throw new Error(L('Não foi possível verificar a página.'));
    return L('Página lida. Verificação concluída sem enviar avisos.');
  }
  const { text } = await sideAsk(null, 'Simulate this automation in the user language. Describe the expected steps and missing prerequisites in at most 3 short sentences. No tools are executed. Never claim you accessed data or completed any step.',
    JSON.stringify({ task: next.task, groups: next.groups, schedule: next.when?.kind || 'manual' }),
    { provider, signal, timeout: 30000, maxTokens: 600, withFinish: true });
  if (!text?.trim()) throw new Error(L('O modelo não respondeu.'));
  return L('Simulação sem executar ferramentas: {0}', text.trim().slice(0, 800));
}

function botDesigner(original) {
  const provider = botDesignerProvider();
  const base = original || { groups: [], when: null, approve: 'sensitive', on: true };
  const fields = ['name', 'role', 'task', 'groups', 'when'];
  const initial = Object.fromEntries(fields.map(k => [k, base[k]]));
  const current = () => {
    if (original && !S.bots.includes(original)) throw new Error(L('O robô mudou. Abra a edição novamente.'));
  };
  return {
    id: uid(), source: provider, name: original?.name, provider: provider ? S.info.apis.find(a => a.id === provider)?.name || provider : L('Modelo local'),
    close() { botsPage.designer = null; },
    templates: botTemplatesDialog,
    manual(draft, message) {
      if (original && !S.bots.includes(original)) return toast(L('O robô mudou. Abra a edição novamente.'), 'err');
      const seed = draft || (!original && message.trim() ? { ...BOT_TEMPLATES().at(-1), task: message.trim() } : null);
      botEditDialog(original, seed);
    },
    pageOption(next) {
      if (next.probe?.mode === 'live' || !next.pageUrl) return false;
      return botProbeAllowed({ ...base, ...next, probe: { mode: 'page', url: next.pageUrl } });
    },
    choices(question) {
      if (question === L('Quando devo verificar se há vídeos novos? Escolha um horário diário ou um intervalo.')) return ['08:00', '12:00', '18:00', '15 min', '1 h'];
      if (/interval|frequ[eê]ncia|quanto tempo|how often|frequency|频率|间隔/i.test(question)) return ['5 min','15 min','30 min','1 h'];
      if (/horário|what time|几点|时刻/i.test(question)) return ['08:00','12:00','18:00'];
      return [];
    },
    simulate: (draft, signal) => simulateBotPlan(draft, provider, signal),
    async plan(request, draft, signal, onProgress, turns = []) {
      current();
      const previous = draft || { ...initial, probe: base.probe, pageUrl: base.pageUrl, telegram: original ? base.telegram !== false : false };
      // O modelo não decide canais externos. Só o pedido explícito pode ativar o Telegram.
      const delivery = request.match(/(?:^|,?\s+)(?:e |and )?(?:me avise (?:pelo|no|via)|avise pelo|notify me (?:on|via)|via) telegram[.!]?$/i);
      if (delivery && !/\b(?:no|not|never|sem|não|nao|don.t)\s*$/i.test(request.slice(0, delivery.index))) {
        const status = await api('/api/telegram', undefined, { signal });
        if (!status.paired) throw new Error(L('Conecte o Telegram nas preferências dos robôs e tente novamente.'));
        const rest = request.slice(0, delivery.index).trim();
        const simple = rest.replace(/^(?:agora )?(?:verifique|confira|check)\s+/i, '');
        const schedule = botInterval(simple);
        if (previous.task && (!rest || (schedule && ['minutes','hours'].includes(previous.when?.kind)))) return { ...previous, telegram: true, when: schedule || previous.when };
        if (!rest) return { question: L('O que seu robô vai fazer?') };
        const proposal = await this.plan(rest, draft, signal, onProgress, turns);
        return proposal.question ? proposal : { ...proposal, telegram: true };
      }
      if (previous.task && /^([01]?\d|2[0-3]):[0-5]\d$/.test(request.trim()) && previous.when?.kind === 'daily') {
        return { ...previous, when: { ...previous.when, time: request.trim().padStart(5, '0') } };
      }
      const interval = botInterval(request);
      if (interval && previous.task && (!original || draft || ['hours', 'minutes'].includes(previous.when?.kind))) return { ...previous, when: interval };
      if (!original && !draft) {
        const uploads = youtubeUploadDraft(request);
        if (uploads) return uploads;
        const parts = request.match(/^(.*?)(?:\s+(?:a cada|every|每)\s*(\d+\s*(?:minutos?|minutes?|min|horas?|hours?|h|分钟|小时)))[.!]?$/i);
        const preset = botCapabilityPlan(parts ? parts[1] : request);
        if (preset) {
          preset.telegram = false;
          if (parts) preset.when = botInterval(parts[2]);
          return preset;
        }
      }
      const system = 'Design a Llama Studio bot. User messages in request are chronological. Later corrections override earlier details. Use turns to interpret short answers. Never ask again for details already supplied. Return ONLY JSON in the user language. Ask one concrete question as {"question":"..."} if necessary details are missing, a schedule lacks a time or a capability is unsupported. Never request secrets. Otherwise return {"name":"short","role":"one sentence","task":"complete standalone instructions","groups":[],"when":{"kind":"manual"}}. For edits return only changed fields. Use minimal groups from ' +
        BOT_GROUPS().map(([id, label]) => id + ' (' + label + ')').join(', ') +
        '. Schedule only if explicitly requested. Supported kinds: manual (default), daily (time HH:MM), weekly (time HH:MM and days array 0 Sunday to 6 Saturday), minutes (every integer 1-1440), hours (every integer 1-720), boot (bootDaily boolean), taskdone (all projects), email (filter string, default account), watch (type folder for new file or site for outage, target absolute path or URL supplied by user). No external delivery, only post in bot chat. Never invent targets. Prefer web for static pages, feeds and prices, browser for interactive pages and live status, read for local files, email for mail, monitor for PC health. Never use a site outage watch for content changes. Ask for a missing URL or interval. Never add permissions just to fix formatting.';
      const context = Object.fromEntries(fields.map(k => [k, previous[k]]));
      // Nunca envie identificadores internos, filtros de email ou caminhos de monitoramento ao gerador.
      if (['watch', 'email', 'taskdone'].includes(context.when?.kind)) context.when = { kind: context.when.kind };
      const ask = (instructions, maxTokens) => sideAsk(null, instructions, JSON.stringify({ current: context, request, turns }), {
        provider, signal, onProgress, maxTokens, timeout: 60000, withFinish: true,
      }).catch(() => { throw new Error(L('Não foi possível gerar a prévia. Confira o modelo ou use o editor manual.')); });
      const invalid = () => { throw new Error(L('O modelo não retornou uma configuração completa. Mantive suas respostas. Tente novamente ou acrescente detalhes.')); };
      let result, correction = 'Incomplete or malformed JSON. Return one short JSON object.';
      for (let attempt = 0; attempt < 2; attempt++) {
        const { text, finish } = await ask(attempt ? system + ' Correct the previous proposal. ' + correction : system, attempt ? 2200 : 1100);
        if (signal?.aborted) return;
        onProgress?.('validating');
        if (finish === 'length' || typeof text !== 'string') continue;
        try {
          result = parseBotProposal(text);
          result = normalizeBotPlan(result);
          if (!result || typeof result !== 'object' || Array.isArray(result)) continue;
          if (result.question || Object.keys(result).some(k => !fields.includes(k))) break;
          // Título e descrição são apresentação. Nunca inferir permissões ou horário de campos ausentes.
          if (!previous.task && typeof result.task === 'string' && result.task.trim()) {
            const summary = botFirstSentence(result.task.replace(/https?:\/\/\S+/g, '').trim());
            if (result.role == null || result.role === '') result.role = summary;
            if (result.name == null || result.name === '') result.name = summary.slice(0, 65).trim();
          }
          if (typeof result.name === 'string' && result.name.length > 90) result.name = result.name.slice(0, 89).trim() + '…';
          const proposal = { ...previous, ...result };
          const missing = ['name','role','task'].filter(k => !(k === 'role' && original) && !String(proposal[k] || '').trim());
          const invalidInterval = ['minutes','hours'].includes(proposal.when?.kind) &&
            (!Number.isInteger(proposal.when.every) || proposal.when.every < 1 || proposal.when.every > (proposal.when.kind === 'minutes' ? 1440 : 720));
          const unknownTool = result.groups !== undefined && (!Array.isArray(result.groups) ||
            result.groups.some(g => !BOT_GROUPS().some(([id]) => id === g)));
          if (unknownTool) correction = 'Unavailable tool group. Use only the listed capability IDs, or ask a question. Do not substitute shell or computer.';
          else if (missing.length) correction = 'Missing mandatory fields: ' + missing.join(', ');
          else if (invalidInterval) correction = 'Invalid interval. Use integer minutes or hours within range, or ask a question.';
          else if (proposal.when?.kind && !['minutes','hours','daily','weekly','manual','boot','watch','taskdone','email'].includes(proposal.when.kind)) correction = 'Unsupported schedule kind. Use a listed kind or ask for clarification.';
          else break;
          if (!attempt) { onProgress?.('repairing'); result = null; }
        } catch { /* Repete uma vez sem reenviar a saída inválida. */ }
      }
      if (!result || typeof result !== 'object' || Array.isArray(result)) invalid();
      if (typeof result.question === 'string' && result.question.trim()) return { question: result.question.slice(0, 400) };
      if (Object.keys(result).some(k => !fields.includes(k))) {
        throw new Error(L('A proposta inclui configurações que exigem o editor manual. Nenhuma alteração foi salva.'));
      }
      const next = { ...previous, ...result };
      const changedWhen = 'when' in result && JSON.stringify(result.when) !== JSON.stringify(context.when);
      if (!changedWhen) next.when = previous.when;
      if (original && !('role' in result) && !previous.role) next.role = '';
      if (!('groups' in result)) next.groups ??= [];
      for (const key of ['name', 'role', 'task']) {
        if (key === 'role' && original && !previous.role && next.role === '') continue;
        if (typeof next[key] !== 'string' || !next[key].trim() || (key === 'name' && next[key].length > 90)) invalid();
        next[key] = next[key].trim();
      }
      if (!Array.isArray(next.groups) || next.groups.some(k => !BOT_GROUPS().some(([id]) => id === k))) {
        throw new Error(L('O modelo sugeriu uma ferramenta indisponível. Tente novamente ou escolha as ferramentas no editor manual.'));
      }
      const groups = new Set(next.groups);
      if (!original && !draft && !groups.size) {
        if (/\b(browser|navegador)\b|浏览器/i.test(request)) groups.add('browser');
        else if (botPublicUrl(request)) groups.add('web');
      }
      if (changedWhen) {
        const w = result.when ?? { kind: 'manual' };
        const schedule = { kind: w.kind };
        switch (w.kind) {
          case 'manual': break;
          case 'weekly':
            if (!Array.isArray(w.days) || !w.days.length || w.days.some(d => !Number.isInteger(d) || d < 0 || d > 6)) return { question: L('Em quais dias da semana?') };
            schedule.days = [...new Set(w.days)];
            // falls through
          case 'daily':
            if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(w.time) || typeof w.time !== 'string') return { question: L('Qual horário devo usar?') };
            schedule.time = w.time;
            break;
          case 'minutes':
            if (!Number.isInteger(w.every) || w.every < 1 || w.every > 1440) return { question: L('Escolha um intervalo de 1 a 1440 minutos.') };
            schedule.every = w.every;
            break;
          case 'hours':
            if (!Number.isInteger(w.every) || w.every < 1 || w.every > 720) return { question: L('Qual intervalo devo usar entre verificações?') };
            schedule.every = w.every;
            break;
          case 'boot': schedule.bootDaily = w.bootDaily === true; break;
          case 'taskdone': break;
          case 'email':
            if (S.emailAccounts?.length !== 1) throw new Error(L('Configure ou escolha uma conta de email no editor manual.'));
            schedule.account = S.emailAccounts[0].id;
            schedule.filter = typeof w.filter === 'string' ? w.filter : '';
            break;
          case 'watch': {
            if (!['folder', 'site'].includes(w.type)) invalid();
            const target = typeof w.target === 'string' ? w.target.trim() : '';
            if (!target || !request.includes(target) || (w.type === 'site' ? !/^https?:\/\/[^\s]+$/i.test(target) : !/^(?:[a-z]:[\\/]|\/)/i.test(target)))
              return { question: w.type === 'site' ? L('Qual é a URL completa do site?') : L('Qual é o caminho completo da pasta?') };
            schedule.checks = [{ type: w.type, target }];
            break;
          }
          default: return { question: L('Qual intervalo devo usar entre verificações?') };
        }
        next.when = robotEditorWhen(base.when, schedule, groups);
      }
      if (next.when?.kind === 'email' || groups.has('email')) {
        if (!S.emailAccounts?.length) throw new Error(L('Adicione uma conta de email primeiro.'));
        groups.add('email');
      }
      if (next.when?.checks?.some(x => x.type === 'folder')) groups.add('read');
      if (next.when?.checks?.some(x => !['folder', 'site'].includes(x.type))) groups.add('monitor');
      next.groups = [...groups];
      const link = botPublicUrl(request);
      if (link && next.task.includes(link)) next.pageUrl = link;
      else if (!next.pageUrl || !next.task.includes(next.pageUrl)) delete next.pageUrl;
      if (next.probe && (!botProbeAllowed({ ...base, ...next }) || next.task !== previous.task)) next.probe = undefined;
      if (original && fields.every(k => JSON.stringify(next[k]) === JSON.stringify(base[k]))) throw new Error(L('Nenhuma alteração encontrada.'));
      return next;
    },
    rows(next) {
      const labels = botFields();
      const show = (k, value) => {
        if (k === 'when') return value ? describeWhen(value) : L('Só quando você chama');
        if (k === 'groups') return [...(value || []).map(g => BOT_GROUPS().find(([id]) => id === g)?.[1]), ...(base.mcp || [])].join(', ') || L('só caderno e outros robôs');
        return value || '—';
      };
      const overrides = next.groups.filter(k => base.rules?.[k]).map(k =>
        BOT_GROUPS().find(([id]) => id === k)?.[1] + ' · ' + (base.rules[k] === 'auto' ? L('Pode sozinho') : L('Pergunta antes')));
      const limit = original ? base.perDay : 24;
      const extra = [{ label: L('Avisos'), value: (base.notify === false ? L('Só na conversa') : 'Llama Studio') + (next.telegram ? ' · Telegram' : '') }];
      if (next.probe) extra.push({ label: L('Verificação leve'), value: next.probe.url + ' · ' + L('Só chama o modelo se houver mudança ou dúvida.') });
      if (next.when?.kind === 'minutes') extra.push({ label: L('Limite diário'), value: L('Até {0} verificações por dia.', Math.ceil(1440 / next.when.every)) + (limit ? ' ' + L('Limite de {0} execuções com modelo.', limit) : '') });
      return fields.map(k => ({ label: labels[k], value: show(k, next[k]), before: original && show(k, base[k]) !== show(k, next[k]) ? show(k, base[k]) : '' }))
        .concat(extra).concat({ label: labels.approve, value: BOT_APPROVE().find(([id]) => id === (base.approve || 'sensitive'))?.[1] })
        .concat(overrides.length ? [{ label: L('Exceções de aprovação'), value: overrides.join(', ') }] : []);
    },
    confirm(next, accepted, test) {
      current();
      if (!accepted) return;
      const bot = original ? { ...original, ...next } : {
        id: 'b' + uid().slice(0, 8), created: Date.now(), color: BOT_COLORS[S.bots.length % BOT_COLORS.length],
        on: true, approve: 'sensitive', perDay: 24, mcp: [], ...next,
      };
      saveBotDefinition(bot, original);
      if (test && bot.on) void botRunNow(bot, '', { dry: true });
    },
    canTest: base.on !== false && !botCloudOff(base),
  };
}

function botTemplatesDialog() {
  modal({ title: L('Novo robô'), wide: true, editor: {
    type: 'botTemplates', gallery: botTemplateData((template) => botEditDialog(null, template)),
  } });
}

function robotScheduleEditor() {
  return {
    kinds: [
      ['manual', 'hand', L('Só quando eu chamar'), L('Você aperta Rodar ou pede pelo Telegram')],
      ['daily', 'clock', L('Todo dia'), L('Num horário fixo')],
      ['weekly', 'calendar', L('Dias da semana'), L('Ex.: segunda a sexta às 8h')],
      ['minutes', 'clock', L('A cada N minutos'), L('Ex.: a cada 15 minutos')],
      ['hours', 'refresh', L('A cada N horas'), L('Ex.: de 6 em 6 horas')],
      ['email', 'mail', L('Quando chegar email'), L('Só com email novo')],
      ['watch', 'eye', L('Quando algo acontecer'), L('Arquivo numa pasta, programa, disco, site')],
      ['taskdone', 'check', L('Ao terminar uma tarefa'), L('Depois que você usa o chat')],
      ['boot', 'zap', L('Ao ligar o PC'), L('Quando o studio abre')],
    ].map(([id, icon, label, hint]) => ({ id, icon: svg(icon in ICONS ? icon : 'play'), label, hint })),
    checkTypes: WATCH_TYPES().map(([id, label, target, limit, unit]) => ({ id, label, target, limit, unit })),
    newCheck: () => ({ id: uid(), type: 'proc_stop', target: '' }),
    days: WEEKDAYS(), icons: { remove: svg('x') },
    projects: [['', L('qualquer conversa')], ...S.projects.map((p) => [p.id, L('projeto {0}', p.name)])],
    accounts: () => S.emailAccounts || loadEmailAccounts(), editAccounts: emailAccountsDialog,
    labels: {
      when: L('Quando ele acorda'), at: L('às'), every: L('a cada'), hours: L('horas'),
      noAccount: L('Nenhuma conta de email ligada.'), addAccount: L('Adicionar conta'), account: L('na caixa de entrada de'),
      filter: L('Filtro opcional: ana@empresa.com, fatura, boleto'), checkEvery: L('olhar a cada'), minutes: L('minutos'),
      emailHint: L('Ele só acorda quando chega email novo que passe no filtro (remetente ou assunto contém um dos termos). Sem email novo, não gasta nada.'),
      condition: L('Condição'), remove: L('Remover'), pattern: L('tipos (ex.: pdf, jpg) ou vazio'),
      watchHint: L('O studio confere isso a cada 15 segundos (sites a cada minuto), sem usar o modelo. O robô só acorda quando uma condição passa a valer, e no máximo uma vez a cada 30 minutos por condição. Programas: use o nome do processo (obs64, chrome, steam). Pastas: o robô acorda a cada arquivo novo ou alterado (os que chegam juntos vêm num aviso só), com o caminho de cada um.'),
      project: L('de'), taskHint: L('Quando uma tarefa sua no chat termina (sem erro), o robô acorda com o título, a pasta e o fim da resposta. Não vale para as conversas dos robôs.'),
      bootDaily: L('Só a primeira vez no dia'), bootHint: L('Roda um minuto depois de o studio abrir (com o Windows, se ele inicia junto). Bom para o resumo do dia.'),
      hint: L('Com horário, ele roda em segundo plano mesmo com a janela fechada (o studio precisa estar aberto na bandeja).'),
    },
  };
}

function robotEditorOptions(bot, groups) {
  return {
    tools: botToolsByGroup, groupLabels: Object.fromEntries([...groups.map(({ id, label }) => [id, label]), ['bot', L('Caderno e outros robôs')]]),
    connectors: S.mcp.map((item) => ({ id: item.name, label: item.name + (item.status === 'connected' ? '' : ' (' + L('desconectado') + ')') })),
    approvals: BOT_APPROVE(), models: S.models.models.map((entry) => [entry.id, entry.name || entry.model]),
    ruleGroups: [['write', L('Criar arquivos')], ['edit', L('Editar arquivos')], ['email', L('Email (enviar)')], ['shell', L('Rodar comandos')], ['browser', L('Navegador')], ['computer', L('Controlar o PC')], ['image', L('Imagens')], ['notebook', L('Caderno de notas')], ['artifact', L('Artefatos')]],
    ruleModes: [['', L('Segue o modo')], ['auto', L('Pode sozinho')], ['ask', L('Pergunta antes')]],
    others: S.bots.filter((entry) => entry.id !== bot.id && !entry.observe),
    hasObserver: S.bots.some((entry) => entry.id !== bot.id && entry.observe),
    nextModes: BOT_NEXT_WHEN(), newNext: (entry) => ({ id: uid(), bot: entry.id, when: botKind(entry) === 'expenses' ? 'receipts' : 'news' }),
    icons: { remove: svg('x') },
    labels: {
      more: L('Mais opções'), moreHint: L('aprovação, limites, autonomia, avisos, Telegram, encadear, modelo, versão cloud'),
      cloud: L('Versão cloud'), cloudToggle: L('Rodar este robô na versão cloud'),
      cloudHint: L('Desligado, ele continua funcionando no studio do PC, mas na versão cloud não acorda (horário, email, vigia, Telegram) nem roda pelo botão. Use para robôs que precisam do PC: arquivos locais, tela, programas instalados.'),
      tools: L('O que cada ferramenta faz'), loading: L('Carregando…'), toolEmail: L('Ligue uma conta de email para usar estas ferramentas.'), noTools: L('Nenhuma ferramenta disponível.'),
      observe: L('Observador'), observeToggle: L('Observar os pedidos do usuário e aprender com eles'),
      observeHint: L('A cada vez que acorda, ele recebe o que o usuário pediu desde a última vez (com a resposta que estava na tela e as suas avaliações 👍/👎) e anota o que vale guardar, no caderno dele ou no do robô certo.'),
      learn: L('Aprender logo depois de cada tarefa no chat (no máximo a cada 30 min)'), brief: L('Resumo da manhã às'), tidy: L('Faxina semanal dos cadernos (domingo, 20h)'),
      connectors: L('Conectores'), noConnectors: L('Nenhum conector configurado. Conectores (MCP) dão acesso a serviços como email, agenda e Slack.'),
      approval: L('Aprovação'), rules: L('Regras por ferramenta'), noRules: L('Ative uma ferramenta que muda algo (criar arquivos, email, comandos...) para criar uma regra.'),
      rulesHint: L('Valem mais que o modo de aprovação: "Pode sozinho" nunca pergunta, "Pergunta antes" sempre pergunta.'),
      notifications: L('Avisos quando terminar'), windows: L('Notificação do Windows com som'), telegram: L('Mandar no Telegram (se estiver ligado)'),
      tag: L('Palavra-chave no Telegram'), tagExample: L('#despesa'),
      tagHint: L('Mensagem ou foto com essa palavra (ex.: "almoço 32 reais #despesa") vai direto para este robô, sem escolher no menu. Separe várias com vírgula.'),
      limits: L('Limite por dia'), runs: L('execuções'), tokens: L('tokens'),
      limitsHint: L('Execuções (as suas e as automáticas) e tokens de API por dia; ao chegar no limite, ele para até amanhã e avisa. 0 = sem limite.'),
      next: L('Depois, passar para'), nextWhen: L('Quando passar o resultado'), remove: L('Tirar'),
      addNext: L('Passar para um robô'), addOther: L('Passar também para outro robô'),
      observerNext: L('O chefe de gabinete já recebe o resultado de todos os robôs sozinho: não precisa estar aqui.'),
      nextHint: L('O resultado de cada execução vai para estes robôs, que acordam com ele (ex.: o Leitor de email passa as notas fiscais para o robô de Despesas). No máximo 3 robôs em cadeia.'),
      onlyNews: L('Quando não houver nada novo, ele responde "Nada novo." e não manda notificação nem Telegram'), model: L('Modelo'),
      autonomy: L('Autonomia'), retry: L('Tentar de novo sozinho quando der erro passageiro'),
      retryHint: L('API fora, limite ou rede: ele tenta de novo em 1, 5 e 30 minutos (da segunda vez em diante, com outra API pronta) e só avisa quando desistir.'),
      lessons: L('Anotar uma lição no caderno quando falhar ou receber 👎'),
      lessonsHint: L('Uma linha do que fazer diferente na próxima vez. Aparece um aviso com Desfazer, como as outras regras.'),
    },
  };
}

function robotEditorWhen(initial, schedule, groups) {
  const { kind } = schedule;
  if (kind === 'manual') return null;
  if (kind === 'daily') return { kind, time: schedule.time || '08:00' };
  if (kind === 'weekly') {
    if (!schedule.days.length) throw new Error(L('Escolha pelo menos um dia.'));
    return { kind, time: schedule.time || '08:00', days: [...schedule.days].sort() };
  }
  if (kind === 'minutes') {
    const every = Number(schedule.every);
    if (!Number.isInteger(every) || every < 1 || every > 1440) throw new Error(L('Escolha um intervalo de 1 a 1440 minutos.'));
    return { kind, every, from: initial?.kind === kind && initial.every === every ? initial.from : Date.now() };
  }
  if (kind === 'hours') return { kind, every: Math.max(1, Math.min(720, Number(schedule.every) || 6)), from: initial?.kind === 'hours' ? initial.from : Date.now() };
  if (kind === 'email') {
    if (!(S.emailAccounts || []).some(({ id }) => id === schedule.account)) throw new Error(L('Adicione uma conta de email primeiro.'));
    groups.add('email');
    return { kind, account: schedule.account, filter: schedule.filter.trim(), every: Math.max(1, Math.min(60, Number(schedule.minutes) || 2)) };
  }
  if (kind === 'watch') {
    const checks = schedule.checks.flatMap(({ id, ...entry }) => {
      const t = WATCH_TYPES().find(([type]) => type === entry.type);
      const target = String(entry.target || '').trim();
      if (!t || (t[5] && !target)) return [];
      return [{ ...entry, target, ...(entry.type === 'folder' ? { pattern: String(entry.pattern || '').trim() } : {}) }];
    });
    if (!checks.length) throw new Error(L('Escreva pelo menos uma condição completa (o programa, o disco ou o site).'));
    if (checks.some((entry) => entry.type === 'folder')) groups.add('read');
    if (checks.some((entry) => !['site', 'folder'].includes(entry.type))) groups.add('monitor');
    return { kind, checks };
  }
  if (kind === 'taskdone') return { kind, project: schedule.project || undefined };
  if (kind === 'boot') return { kind, daily: schedule.bootDaily };
  return initial;
}

function saveBotDefinition(b, b0) {
  const changed = Object.keys(botFields()).filter(k => JSON.stringify(b0?.[k]) !== JSON.stringify(b[k]));
  b.revisions = [...(b0?.revisions || []), { at: Date.now(), fields: b0 ? changed : ['created'] }].slice(-12);
  const index = S.bots.findIndex((entry) => entry.id === b.id);
  if (index >= 0) S.bots[index] = b;
  else { S.bots.push(b); api('/api/nivel/sinal', { sinal: 'robo' }).catch(() => {}); }
  const conv = ensureBotConv(b);
  conv.title = b.name;
  if (b.modelId) conv.modelId = b.modelId;
  saveConvs(); saveBots(); botSyncSchedule(b);
  S.botSel = b.id;
  if (botsPage) botsPage.designer = null;
  if (S.view !== 'bots') setView('bots');
  else renderBotsPage();
  toast(b0 ? L('Robô salvo.') : L('{0} criado. Clique em Rodar agora para testar.', b.name));
}

function botEditDialog(b0, tpl) {
  const b = b0 ? JSON.parse(JSON.stringify({ ...b0, ...tpl })) : { id: 'b' + uid().slice(0, 8), created: Date.now(), on: true, approve: 'sensitive', perDay: 24, mcp: [], ...JSON.parse(JSON.stringify(tpl || BOT_TEMPLATES().at(-1))) };
  if (!b0 && tpl?.key && tpl.key !== 'blank') b.kind = tpl.key;
  delete b.key;
  if (!b0) b.color = tpl?.color || BOT_COLORS[S.bots.length % BOT_COLORS.length];
  const schedule = robotScheduleEditor(), initialWhen = b.when || {};
  const icons = { web: 'globe', read: 'file', write: 'plus', edit: 'edit', email: 'mail', monitor: 'cpu', image: 'image', shell: 'terminal', browser: 'globe', computer: 'cursor', notebook: 'book', artifact: 'layers' };
  const groups = BOT_GROUPS().map(([id, label]) => ({ id, label, icon: svg(icons[id] in ICONS ? icons[id] : 'check') }));
  const image = { provider: 'none', ...b.imageAi };
  const options = robotEditorOptions(b, groups);
  const defaultModel = b.modelId || convModel(null)?.id;
  if (defaultModel && !options.models.some(([id]) => id === defaultModel)) options.models.push([defaultModel, defaultModel]);
  modal({
    title: b0 ? L('Editar {0}', b0.name) : L('Novo robô'), wide: true,
    editor: {
      type: 'robot', groups, options, schedule, checkIcon: svg('check'),
      image: imageAiSettings(image, (values) => { for (const key of Object.keys(image)) delete image[key]; Object.assign(image, values); }),
      initial: {
        name: b.name || '', role: b.role || '', task: b.task || '', groups: [...(b.groups || [])], mcp: [...(b.mcp || [])],
        schedule: {
          kind: initialWhen.kind || 'manual', time: initialWhen.time || '08:00', every: initialWhen.every || 6, days: initialWhen.days || [1, 2, 3, 4, 5],
          account: initialWhen.account || '', filter: initialWhen.filter || '', minutes: initialWhen.kind === 'email' ? initialWhen.every || 2 : 2,
          project: initialWhen.project || '', bootDaily: initialWhen.daily !== false,
          checks: initialWhen.kind === 'watch' ? (initialWhen.checks || []).map((entry) => ({ ...entry, id: uid() })) : [schedule.newCheck()],
        },
        approve: b.approve || 'sensitive', rules: { ...b.rules }, observe: !!b.observe, learnAfterTask: b.learnAfterTask !== false,
        brief: b.brief !== false, briefTime: b.briefTime || '08:00', tidy: b.tidy !== false, perDay: b.perDay ?? 24, tokDay: b.tokDay || 0,
        onlyNews: !!b.onlyNews, nexts: botNexts(b).map((entry) => ({ ...entry, when: entry.when || 'news', id: uid() })),
        modelId: defaultModel || options.models[0]?.[0] || '', notify: b.notify !== false, telegram: b.telegram !== false, tgTag: b.tgTag || '',
        cloud: b.cloudOff !== true, retry: b.retry !== false, lessons: b.lessons !== false,
      },
      labels: {
        work: L('O que ele faz'), name: L('Nome'), nameExample: L('Ex.: Leitor de email'),
        role: L('Função'), roleExample: L('Ex.: Você lê os emails do usuário e separa o que é importante. Nunca envia nada.'),
        roleHint: L('Um trabalho só. Quanto mais focado, melhor ele faz.'),
        task: L('Tarefa de quando acorda'), taskExample: L('O que ele faz cada vez que acorda. Escreva completo: ele não vê outras conversas.'),
        tools: L('O que ele pode usar'), toolsHint: L('Toque para ligar ou desligar. Só o que a função pede: um robô de notícias não precisa rodar comandos.'),
        imageHint: L('Para trocar fundo, apagar ou acrescentar coisas, mudar estilo e criar imagens do zero.'),
        cancel: L('Cancelar'), save: b0 ? L('Salvar') : L('Criar robô'),
      },
      error: (error) => toast(error.message, 'err'),
      save(draft, close) {
        const name = draft.name.trim();
        if (!name) throw new Error(L('Dê um nome ao robô.'));
        const enabled = new Set(draft.groups);
        const when = robotEditorWhen(b0?.when, draft.schedule, enabled);
        const seen = new Set();
        const nexts = draft.nexts.flatMap(({ bot, when }) => {
          if (!bot || seen.has(bot)) return [];
          seen.add(bot);
          return [{ bot, when }];
        });
        Object.assign(b, {
          name, role: draft.role.trim(), task: draft.task.trim(), groups: [...enabled], mcp: [...draft.mcp], approve: draft.approve,
          rules: Object.fromEntries(Object.entries(draft.rules).filter(([key, value]) => (enabled.has(key) || draft.mcp.some(name => key === 'mcp:' + name)) && value)),
          observe: draft.observe, learnAfterTask: draft.observe && !draft.learnAfterTask ? false : undefined,
          brief: draft.observe && !draft.brief ? false : undefined, briefTime: draft.observe && draft.briefTime && draft.briefTime !== '08:00' ? draft.briefTime : undefined,
          tidy: draft.observe && !draft.tidy ? false : undefined, perDay: Math.max(0, Number(draft.perDay) || 0),
          tokDay: Math.max(0, Number(draft.tokDay) || 0) || undefined, onlyNews: draft.onlyNews || undefined,
          next: undefined, nexts: nexts.length ? nexts : undefined, modelId: draft.modelId || null,
          notify: draft.notify, telegram: draft.telegram, cloudOff: draft.cloud ? undefined : true,
          retry: draft.retry ? undefined : false, lessons: draft.lessons ? undefined : false,
          tgTag: draft.tgTag.trim().split(/[,\s]+/).filter(Boolean).map((s) => (s.startsWith('#') ? s : '#' + s).toLowerCase()).join(', ') || undefined,
          imageAi: enabled.has('image') ? { ...image } : undefined, when,
        });
        if (b.probe && (!botProbeAllowed(b) || b.task !== (tpl || b0)?.task)) delete b.probe;
        close();
        saveBotDefinition(b, b0);
      },
    },
  });
}

/* ============================================================ contas de email
   Gmail: senha de app (com a verificação em duas etapas ligada). Outlook/Hotmail: a Microsoft não aceita mais senha
   no IMAP, então é login pelo código (OAuth) com o ID de um app registrado no Azure. Outro: IMAP com TLS. A senha ou
   o token ficam no Gerenciador de Credenciais do Windows, nunca na interface. */
async function loadEmailAccounts() {
  try { S.emailAccounts = await api('/api/email/accounts'); } catch { S.emailAccounts = S.emailAccounts || []; }
  return S.emailAccounts;
}

// resultados longos que você abriu (continuam abertos quando a tela redesenha)

function emailAccountsDialog(onChange) {
  modal({
    title: L('Contas de email'), wide: true,
    editor: {
      type: 'email', initial: S.emailAccounts || [], clientId: store.get('msClientId', ''),
      providers: [['gmail', 'Gmail'], ['outlook', 'Outlook / Hotmail'], ['imap', L('Outro (IMAP)')]],
      providerNames: { gmail: 'Gmail', outlook: 'Outlook', imap: 'IMAP' },
      addressExamples: { gmail: 'voce@gmail.com', outlook: 'voce@outlook.com', imap: 'voce@provedor.com' },
      icons: { remove: svg('trash') },
      labels: {
        description: L('Os robôs (e o chat, se você ligar Email nas ferramentas) podem listar, ler, marcar e deixar rascunhos de resposta. Nada é enviado sozinho: as respostas ficam nos Rascunhos para você revisar.'),
        empty: L('Nenhuma conta ainda.'), add: L('Adicionar conta'), test: L('Testar'), testing: L('testando…'), remove: L('Remover'),
        address: L('Endereço'), host: L('Servidor IMAP (TLS)'), port: L('Porta'), user: L('Usuário'), userHint: L('igual ao endereço'),
        appPassword: L('Senha de app'), password: L('Senha'), client: L('ID do aplicativo (cliente) no Azure'),
        clientHelp: L('Como conseguir o ID (uma vez só, grátis)'),
        outlookHelp: L('Se o Azure disser que a conta não tem diretório, crie a conta gratuita do Azure com o mesmo login e tente de novo.'),
        outlookSecurity: L('A Microsoft desligou a senha comum no IMAP do Outlook em 2024; por isso o login é pelo site dela. O studio guarda só o token de acesso, no Gerenciador de Credenciais do Windows.'),
        codeHint: (address) => L('Abra o site da Microsoft, digite este código e entre com {0}:', address),
        copy: L('Copiar'), open: (url) => L('Abrir {0}', url.replace(/^https?:\/\//, '')),
        waiting: L('Esperando você entrar…'), microsoft: L('Entrar com a Microsoft'), connect: L('Conectar'), connecting: L('Conectando…'), close: L('Fechar'),
      },
      gmailSteps: [
        [L('Ligue a verificação em duas etapas na conta Google, se ainda não estiver ligada.')],
        [L('Crie uma senha de app em '), { href: 'https://myaccount.google.com/apppasswords', text: 'myaccount.google.com/apppasswords' }, L(' (nome: Llama Studio) e cole aqui as 16 letras.')],
        [L('No Gmail (web) › Configurações › Encaminhamento e POP/IMAP, confira se o IMAP está ativado.')],
      ],
      outlookSteps: [
        [L('Entre em '), { href: 'https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade', text: L('Azure › Registros de aplicativo') }, L(' com a sua conta Microsoft e clique em Novo registro.')],
        [L('Nome: Llama Studio. Tipos de conta: "contas em qualquer diretório organizacional e contas pessoais da Microsoft". Registrar.')],
        [L('Em Autenticação › Adicionar uma plataforma › Aplicativos móveis e da área de trabalho, marque o endereço https://login.microsoftonline.com/common/oauth2/nativeclient e salve.')],
        [L('Ainda em Autenticação, ligue "Permitir fluxos de clientes públicos" e salve.')],
        [L('Em Permissões de API › Adicionar › Microsoft Graph › Delegadas, marque IMAP.AccessAsUser.All e offline_access.')],
        [L('Copie o "ID do aplicativo (cliente)" da Visão geral e cole aqui.')],
        [L('No Outlook.com › Configurações › Email › Encaminhamento e IMAP, ative o IMAP.')],
      ],
      load: (signal) => api('/api/email/accounts', undefined, { signal }),
      hydrate(accounts) { S.emailAccounts = accounts; },
      changed(accounts) { S.emailAccounts = accounts; onChange?.(); },
      announce: (outlook) => toast(outlook ? L('Outlook conectado.') : L('Conta conectada.')),
      async copy(code) {
        try { await navigator.clipboard.writeText(code); toast(L('Código copiado.')); }
        catch (error) { toast(error.message, 'err'); }
      },
      async add(kind, values, signal) {
        const data = { kind, ...values, address: values.address.trim() };
        if (kind === 'imap') data.port = Number(values.port) || 993;
        return (await api('/api/email/add', data, { signal })).accounts;
      },
      begin({ address, clientId }, signal) {
        const id = clientId.trim();
        store.set('msClientId', id);
        return api('/api/email/outlook/start', { address: address.trim(), clientId: id }, { signal });
      },
      poll: (flow, signal) => api('/api/email/outlook/poll', { flow }, { signal }),
      async test(id, signal) {
        const result = await api('/api/email/test', { id }, { signal });
        return L('ok · {0} emails, {1} não lidos', result.exists, result.unseen);
      },
      async remove(account, signal) {
        const used = S.bots.filter((b) => b.when?.kind === 'email' && b.when.account === account.id).map((b) => b.name);
        const question = used.length ? L('Remover {0}? Estes robôs param de acordar por email: {1}.', account.address, used.join(', '))
          : L('Remover {0}? A senha ou o login guardados são apagados.', account.address);
        if (!await confirmBox(question, L('Remover'), true)) return null;
        return (await api('/api/email/remove', { id: account.id }, { signal })).accounts;
      },
    },
  });
}

// atualiza a tela e o contador quando algo muda (o executor grava as conversas dos robôs)
setInterval(() => {
  if (document.hidden) return;
  drawBotBadge();
  if (S.view !== 'bots' || document.querySelector('.modal-back')) return;
  renderBotsPage();
}, 4000);
