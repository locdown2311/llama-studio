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
  } catch { botToolsCache = {}; }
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
  { key: 'blank', name: L('Robô em branco'), color: '#5b5bd6', role: '', task: '', groups: ['web'], when: null },
];

/** A conversa (canal) do robô: criada na hora, sem trocar a tela. */
function ensureBotConv(b) {
  let c = botConv(b);
  // o servidor (Telegram) acha a conversa do robô por b.convId
  if (c) { if (b.convId !== c.id) { b.convId = c.id; saveBots(); } return c; }
  c = { id: uid(), title: b.name, messages: [], createdAt: Date.now(), updatedAt: Date.now(), autoApprove: false, projectId: null, personaId: null, modelId: b.modelId || null, botId: b.id, botMemory: [], think: 'off' };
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
    S.schedules.push({ id, name: b.name, prompt: b.task, on: true, created: b.created || Date.now(), when: { ...b.when, tz: new Date().getTimezoneOffset(), ...(b.when.kind === 'hours' ? { from: b.when.from || Date.now() } : {}) }, projectId: null, modelId: b.modelId || null, reuse: true, convId: c.id, botId: b.id });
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
function botNotesBox() {
  let box = $('#bot-notes');
  if (!box) { box = h('div#bot-notes', { 'aria-live': 'polite' }); document.body.append(box); }
  return box;
}
function botNote1({ icon, title, text, acts, ms }) {
  const close = () => { card.classList.add('out'); setTimeout(() => card.remove(), 250); };
  let timer = setTimeout(close, ms);
  const bar = h('span.bn-bar', { style: { animationDuration: ms + 'ms' } });
  const card = h('div.bot-note', { role: 'status' },
    h('span.bn-ico', { html: svg(icon) }),
    h('div.bn-main', null, h('b', null, title), h('div.bn-text', null, text),
      acts?.length ? h('div.bn-acts', null, ...acts.map(([label, fn, primary]) => h('button.btn.sm' + (primary ? '.primary' : ''), { type: 'button', onclick: () => { fn(); close(); } }, label))) : null),
    h('button.icon-btn.sm.bn-x', { type: 'button', 'aria-label': L('Fechar'), html: svg('x'), onclick: close }),
    bar);
  // com o mouse em cima, não some
  card.addEventListener('mouseenter', () => { clearTimeout(timer); card.classList.add('hold'); });
  card.addEventListener('mouseleave', () => { card.classList.remove('hold'); timer = setTimeout(close, 3000); });
  const box = botNotesBox();
  box.append(card);
  while (box.children.length > 3) box.firstElementChild.remove();
}
function drawLearnStrip() {
  if (EXECUTOR || S.settings.learnStrip === false || !S.bots?.length) return;
  const feed = botLearnFeed();
  let seen = Number(S.settings.learnSeen) || 0;
  for (const f of feed) {
    if (NOTE_SHOWN.has(f.x.id)) continue;
    NOTE_SHOWN.add(f.x.id);
    if (f.kind === 'ask') {
      botNote1({ icon: 'help' in ICONS ? 'help' : 'chat', title: L('{0} pergunta', f.b.name), text: f.x.q, ms: 20000,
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
function botAsksPanel() {
  const open = botLearnFeed().filter((f) => f.kind === 'ask');
  if (!open.length) return null;
  return h('div.bot-asks', null, h('b', null, L('Perguntas esperando você')),
    ...open.map((f) => h('div.bot-ask-row', null,
      h('div.ls-text', null, h('span.muted', null, f.b.name + ': '), f.x.q),
      h('div.ls-acts', null,
        h('button.btn.sm.primary', { type: 'button', onclick: () => { botAskAnswer(f.c, f.x, true); renderBotsPage(); } }, L('Sim')),
        h('button.btn.sm', { type: 'button', onclick: () => { botAskAnswer(f.c, f.x, false); renderBotsPage(); } }, L('Não'))))));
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

/** Caixa de configuração: serviço, qual API (chave), modelos e um botão para testar de verdade. `cfg` é alterado no lugar. */
function imageAiBox(cfg, onChange) {
  const box = h('div.imgai');
  const draw = () => {
    box.replaceChildren();
    const seg = h('div.seg', null, IMAGE_AI().map(([v, l]) => h('button', { type: 'button', class: (cfg.provider || 'none') === v ? 'on' : '', onclick: () => {
      if (cfg.provider !== v) { delete cfg.model; delete cfg.edit_model; }
      cfg.provider = v; if (v === 'none') delete cfg.api; onChange?.(cfg); draw();
    } }, l)));
    box.append(seg);
    const info = IMAGE_AI_INFO[cfg.provider || 'none'];
    if (!info) {
      box.append(h('small.muted', null, L('Cortar, redimensionar, girar, cores, texto, converter e comprimir funcionam sem nada disso, no próprio PC.')));
      return;
    }
    const all = S.info.apis || [];
    const fit = all.filter(info.match);
    if (!fit.length) {
      box.append(h('div.mail-err', null, info.need()),
        h('div.inline', null, h('button.btn.sm', { type: 'button', onclick: () => { $$('.modal-back').forEach((x) => x.remove()); openSettings('api'); } }, ic('plus'), L('Abrir API externa'))));
      return;
    }
    if (!fit.some((a) => a.id === cfg.api)) { cfg.api = fit[0].id; onChange?.(cfg); }
    const out = h('div.imgai-out');
    const sel = h('select.input', { onchange: (e) => { cfg.api = e.target.value; onChange?.(cfg); out.replaceChildren(); } }, ...fit.map((a) => h('option', { value: a.id, selected: a.id === cfg.api }, (a.name || a.id) + (a.hasKey === false ? ' — ' + L('sem chave') : ''))));
    const modelField = (k, label, def) => {
      const inp = h('input.input', { value: cfg[k] || '', placeholder: def, spellcheck: false, onchange: (e) => { const v = e.target.value.trim(); if (v && v !== def) cfg[k] = v; else delete cfg[k]; onChange?.(cfg); out.replaceChildren(); } });
      return h('div.field', null, h('label', null, label), inp);
    };
    const test = h('button.btn.sm', { type: 'button', onclick: async () => {
      test.disabled = true; out.replaceChildren(h('span.muted.small', null, L('Gerando uma imagem de teste…')));
      try {
        const r = await api('/api/image/test', { provider: cfg.provider, api: cfg.api, model: cfg.model, edit_model: cfg.edit_model });
        out.replaceChildren(h('img.imgai-thumb', { src: r.image, alt: '' }), h('span.small', null, L('Funcionou ({0} s).', (r.ms / 1000).toFixed(1))));
      } catch (e) { out.replaceChildren(h('div.mail-err', null, e.message)); }
      test.disabled = false;
    } }, ic('play'), L('Testar'));
    box.append(h('div.field', null, h('label', null, L('Chave usada (API externa)')), sel, h('small', null, info.note())));
    if (info.model) box.append(h('div.imgai-models', null, modelField('model', L('Modelo para gerar'), info.model), modelField('edit_model', L('Modelo para editar'), info.edit)));
    box.append(h('div.inline', null, test), out);
  };
  draw();
  return box;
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
  c.bg = { state: 'queued', at: Date.now() };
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
function botLinkPanel() {
  const list = botLinkSuggestions();
  if (!list.length) return null;
  return h('div.bot-asks', null, h('b', null, L('Ligar robôs')),
    ...list.map(({ from, to }) => h('div.bot-ask-row', null,
      h('div.ls-text', null, L('Mandar as notas fiscais e recibos que o {0} encontrar para o {1}?', from.name, to.name)),
      h('div.ls-acts', null,
        h('button.btn.sm.primary', { type: 'button', onclick: () => botLinkAnswer(from, to, true) }, L('Sim')),
        h('button.btn.sm', { type: 'button', onclick: () => botLinkAnswer(from, to, false) }, L('Não'))))));
}

function runBotsReport(tctx, args) {
  const me = tctx.conv?.botId;
  const hours = Math.max(1, Math.min(24 * 14, Number(args.hours) || 24));
  const since = Date.now() - hours * 3600e3;
  let list = S.bots.filter((x) => x.id !== me);
  if (args.bot) { const one = botFind(args.bot); list = one ? [one] : []; }
  if (!list.length) return { content: args.bot ? L('Robô "{0}" não existe.', args.bot) : L('Não há outros robôs.') };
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
  return { content: out.join('\n\n') };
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
  if (EXECUTOR || conv.botId || conv.schedId || conv.coord) return;
  const last = conv.messages.at(-1);
  if (!last || last.role !== 'assistant' || last.tool_calls?.length) return;
  const text = splitThink(String(last.content || '')).text.trim();
  if (!text) return;
  // o chefe de gabinete aprende logo depois de cada tarefa (no máximo a cada 30 minutos), não só de 6 em 6 horas
  for (const b of S.bots || []) {
    if (!b.observe || b.on === false || b.learnAfterTask === false || !b.when) continue;
    let lastRun = 0; try { lastRun = Number(localStorage.getItem('studio.chiefAfter.' + b.id)) || 0; } catch { /* sem acesso */ }
    if (Date.now() - lastRun < 30 * 60000) continue;
    try { localStorage.setItem('studio.chiefAfter.' + b.id, String(Date.now())); } catch { /* sem acesso */ }
    setTimeout(() => api('/api/schedules/run', { id: 'bot-' + b.id }).catch(() => {}), 20000);
  }
  for (const b of S.bots || []) {
    if (b.on === false || b.when?.kind !== 'taskdone') continue;
    if (b.when.project && b.when.project !== conv.projectId) continue;
    const ws = wsOf(conv) || '';
    const extra = L('Uma tarefa do usuário acabou de terminar no chat:\n- Título: {0}\n- Pasta: {1}\n- Fim da resposta:\n{2}', conv.title || '', ws || L('(nenhuma)'), clipText(text, 3000));
    api('/api/schedules/run', { id: 'bot-' + b.id, extra }).catch(() => {});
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
  const trig = [...conv.messages].reverse().find((m) => m.role === 'user');
  if (!text) return;
  last.notified = true;
  // histórico: uma linha por execução (quando, quanto durou, de onde veio, tokens, deu certo)
  const from0 = trig ? conv.messages.lastIndexOf(trig) : 0;
  const run = conv.messages.slice(from0);
  const tokens = run.reduce((t, m) => t + (m.usage?.total_tokens || 0), 0);
  const day = new Date().toDateString();
  if (conv.botRuns?.day === day) conv.botRuns.tok = (conv.botRuns.tok || 0) + tokens;
  const via = trig?.dry ? 'test' : trig?.via === 'telegram' ? 'telegram' : trig?.sched ? 'auto' : 'manual';
  (conv.botLog ||= []).push({ at: Date.now(), ms: trig?.ts ? Date.now() - trig.ts : 0, ok: last.role !== 'error', via, tokens, steps: run.filter((m) => m.role === 'tool').length, api: mainApiForChat(conv)?.name || (convModel(conv)?.name || '') });
  if (conv.botLog.length > 60) conv.botLog.splice(0, conv.botLog.length - 60);
  saveConvs();
  // teste: nada vai para fora; "só com novidade": "Nada novo." fica só na conversa
  if (trig?.dry) return;
  if (last.role !== 'error') botChain(conv, b, trig, text).catch(() => {});
  if (b.onlyNews && botNoNews(text)) return;
  const looking = !EXECUTOR && document.hasFocus() && ((S.view === 'bots' && S.botSel === b.id) || (S.view === 'chat' && S.curId === conv.id));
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
  const item = (t, fn) => h('button.menu-item', { type: 'button', onclick: () => { menu.remove(); fn(); } }, h('span.mi-main', null, t));
  const menu = h('div.ctx-menu.nav-menu', { style: { right: Math.max(8, innerWidth - r.right) + 'px', top: r.bottom + 4 + 'px' } },
    botsPaused() ? item(L('Retomar agora'), () => botsPause(0)) : null,
    item(L('Pausar por 1 hora'), () => botsPause(3600e3)),
    item(L('Pausar por 2 horas'), () => botsPause(7200e3)),
    item(L('Pausar por 4 horas'), () => botsPause(4 * 3600e3)),
    item(L('Pausar até amanhã às 7h'), () => botsPause(tomorrow())));
  document.body.append(menu);
  setTimeout(() => document.addEventListener('mousedown', function off(e) { if (!menu.contains(e.target)) { menu.remove(); document.removeEventListener('mousedown', off); } }), 0);
}

/** Corrigir um item do caderno no lugar (Enter grava, Esc desiste; vazio apaga). */
/** Origem, data e força de uma regra, embaixo dela no caderno. */
function botMemBadge(c, x) {
  const m = c?.botMemMeta?.[String(x).toLowerCase()];
  if (!m) return null;
  const hits = m.hits || 1;
  const stale = (m.last || m.ts) && Date.now() - (m.last || m.ts) > 60 * 86400000 && hits < 2;
  return h('span.bot-mem-meta', null,
    hits >= 3 ? h('span.mem-firm', null, L('firme')) : stale ? h('span.mem-old', null, L('antiga')) : null,
    [m.src ? L('de: {0}', m.src) : '', hits > 1 ? L('{0}× confirmada', hits) : '', m.ts ? new Date(m.ts).toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit' }) : ''].filter(Boolean).join(' · '));
}

function botMemEdit(el, mem, i) {
  const inp = h('input.input.bot-mem-in', { value: mem[i] });
  const done = (save) => {
    if (save) { const v = inp.value.trim(); if (v) mem[i] = v; else mem.splice(i, 1); saveConvs(); }
    renderBotsPage();
  };
  inp.onkeydown = (e) => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); };
  inp.onblur = () => done(true);
  el.replaceWith(inp); inp.focus(); inp.select();
}

/** Nos outros robôs: a identidade de trabalho que o chefe de gabinete repassa (só leitura, com atalho). */
function botChiefSection(b) {
  if (b.observe) return h('div.cv-sec', null, h('div.cv-sec-label', null, L('Para todos os robôs')),
    h('div.muted.small', null, L('O que está no caderno abaixo entra no prompt de todos os outros robôs como a sua identidade de trabalho. Clique num item para corrigir; o x apaga.')));
  const chief = S.bots.find((x) => x.observe);
  const mem = chief ? botConv(chief)?.botMemory || [] : [];
  if (!chief || !mem.length) return null;
  return h('details.cv-sec.bot-chief', null,
    h('summary.cv-sec-label', null, L('Identidade de trabalho'), h('span.muted', null, ' · ' + L('{0} regra(s) do {1}', mem.length, chief.name))),
    h('ol.bot-mem', null, ...mem.map((x) => h('li', null, h('span', null, x)))),
    h('button.btn.sm', { type: 'button', onclick: () => { S.botSel = chief.id; renderBotsPage(); } }, L('Corrigir no {0}', chief.name)));
}

/** Histórico do robô: as últimas execuções. */
function botHistory(c) {
  const log = (c?.botLog || []).slice(-12).reverse();
  if (!log.length) return h('div.muted.small', null, L('As execuções aparecem aqui: quando, de onde, quanto durou e quanto gastou.'));
  const VIA = { auto: L('automático'), manual: L('você'), telegram: 'Telegram', test: L('teste') };
  const dur = (ms) => (ms >= 60000 ? L('{0} min', Math.round(ms / 60000)) : L('{0} s', Math.max(1, Math.round(ms / 1000))));
  return h('table.bot-log', null,
    h('thead', null, h('tr', null, ...[L('Quando'), L('Origem'), L('Duração'), L('Ferramentas'), L('Tokens'), ''].map((x) => h('th', null, x)))),
    h('tbody', null, ...log.map((r) => h('tr', null,
      h('td', null, fmtStamp(r.at)), h('td', null, VIA[r.via] || r.via), h('td', null, dur(r.ms)), h('td', null, String(r.steps || 0)),
      h('td', { title: r.api || '' }, r.tokens ? r.tokens.toLocaleString(LOCALE) : '—'),
      h('td', null, h('span.bot-dot.' + (r.ok ? 'ok' : 'err'), { title: r.ok ? L('deu certo') : L('deu erro') }))))));
}

function telegramDialog() {
  const body = h('div.mail-dlg');
  let timer = null;
  const draw = async () => {
    let st;
    try { st = await api('/api/telegram'); } catch (e) { body.replaceChildren(h('div.mail-err', null, e.message)); return; }
    clearTimeout(timer);
    const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
    if (!st.connected) {
      const tok = h('input.input', { type: 'password', placeholder: '123456789:AA…', autocomplete: 'off' });
      const err = h('div.mail-err');
      const go = h('button.btn.primary', { type: 'button', onclick: async () => {
        go.disabled = true; err.textContent = L('Conferindo…');
        try { await api('/api/telegram/token', { token: tok.value }); tok.value = ''; draw(); }
        catch (e) { err.textContent = e.message; go.disabled = false; }
      } }, L('Conectar'));
      body.replaceChildren(
        h('p.muted.small', null, L('Os robôs mandam os resultados para o seu Telegram, e você pode pedir coisas a eles de lá. Funciona enquanto o studio está aberto (na bandeja serve).')),
        h('ol.mail-steps', null,
          h('li', null, L('No Telegram, abra '), link('https://t.me/BotFather', '@BotFather'), L(', mande /newbot e escolha um nome (ex.: Meus Robôs).')),
          h('li', null, L('Ele responde com um token (números, dois-pontos e letras). Cole aqui.'))),
        h('div.field', null, h('label', null, L('Token do bot')), tok), err, h('div.inline', null, go));
      return;
    }
    if (!st.paired) {
      body.replaceChildren(
        h('p.small', null, L('Bot @{0} conectado. Falta ligar o seu chat: abra o link abaixo no celular ou no computador e toque em Começar.', st.bot)),
        h('div.inline', null, h('a.btn.primary', { href: st.link, target: '_blank', rel: 'noopener' }, L('Abrir no Telegram'))),
        h('small.muted', null, L('O link leva um código só seu: mensagens de qualquer outra pessoa para esse bot são ignoradas.')),
        h('div.muted.small', null, L('Esperando você tocar em Começar…')),
        h('div.inline', null, h('button.btn.sm', { type: 'button', onclick: async () => { await api('/api/telegram/remove', {}); draw(); } }, L('Trocar o bot'))));
      timer = setTimeout(() => { if (document.body.contains(body)) draw(); }, 3000);
      return;
    }
    const out = h('span.muted.small');
    body.replaceChildren(...[
      h('p.small', null, L('Conectado: @{0} fala com {1}.', st.bot, st.who || L('você'))),
      st.error ? h('div.mail-err', null, st.error) : null,
      h('ul.mail-steps', null,
        h('li', null, L('Cada robô manda o resultado quando termina (dá para desligar em Editar › Avisos).')),
        h('li', null, L('Para pedir algo, responda a uma mensagem do robô, ou escreva "Nome: pedido". /robos lista todos.'))),
      h('div.inline', null,
        h('button.btn.sm', { type: 'button', onclick: async () => { out.textContent = L('Mandando…'); try { await api('/api/telegram/test', {}); out.textContent = L('Mandei uma mensagem de teste.'); } catch (e) { out.textContent = e.message; } } }, L('Testar')),
        h('button.btn.sm', { type: 'button', onclick: async () => { if (!(await confirmBox(L('Desligar o Telegram? Os robôs param de mandar mensagens lá.'), L('Desligar'), true))) return; await api('/api/telegram/remove', {}); draw(); } }, L('Desligar')), out)].filter(Boolean));
  };
  draw();
  const m = modal({ title: 'Telegram', body, foot: [h('button.btn', { type: 'button', onclick: () => { clearTimeout(timer); m.close(); } }, L('Fechar'))] });
}

/* ---- não lidas: o que o robô postou depois da última vez que você abriu a conversa dele ---- */
function botUnread(b) {
  const c = botConv(b);
  if (!c) return 0;
  const seen = c.botSeen || 0;
  return c.messages.filter((m) => m.role === 'assistant' && (m.t1 || m.ts || 0) > seen && String(m.content || '').trim()).length;
}
function botMarkSeen(conv) { if (conv?.botId) { conv.botSeen = Date.now(); drawBotBadge(); } }
function drawBotBadge() {
  const nav = document.querySelector('.nav-item[data-view="bots"]');
  if (!nav) return;
  const n = S.bots.reduce((t, b) => t + botUnread(b), 0);
  let dot = nav.querySelector('.nav-badge');
  if (!n) { dot?.remove(); return; }
  if (!dot) { dot = h('span.nav-badge'); nav.append(dot); }
  dot.textContent = n > 9 ? '9+' : String(n);
}

/* ---- rodar agora ---- */
const botDrafts = new Map();
const botSendingFiles = new Set();
const botRequestErrors = new Map();

function paintBotRequest(box, b) {
  const c = botConv(b);
  let kind = '', text = '';
  if (botSendingFiles.has(b.id)) { kind = 'run'; text = L('Enviando arquivos ao robô…'); }
  else if (running(c) || c?.bg) { kind = 'run'; text = c?.bg?.state === 'queued' ? L('Pedido enviado. Aguardando execução…') : L('Pedido enviado. Robô trabalhando…'); }
  else if (botRequestErrors.has(b.id)) { kind = 'error'; text = botRequestErrors.get(b.id); }
  else {
    const messages = c?.messages || [];
    const sent = messages.findLastIndex((m) => m.botManual);
    if (sent !== -1) {
      const next = messages.findIndex((m, i) => i > sent && m.role === 'user');
      const last = messages.slice(sent + 1, next === -1 ? undefined : next).findLast((m) =>
        m.role === 'error' || (m.role === 'notice' && m.icon === 'alert') || (m.role === 'assistant' && !m.tool_calls?.length && String(m.content || '').trim()));
      const job = BG.jobs.get(c.id);
      if (last?.role === 'assistant') { kind = 'done'; text = L('Pedido concluído. Veja o resultado abaixo.'); }
      else if (last || (job?.state === 'error' && job.finished >= messages[sent].ts)) {
        kind = 'error';
        text = last?.content || job?.note || L('O robô não conseguiu concluir o pedido.');
      } else { kind = 'sent'; text = L('Pedido registrado na conversa.'); }
    }
  }
  if (box.dataset.kind === kind && box.textContent === text) return;
  box.dataset.kind = kind;
  box.replaceChildren(...(kind ? [ic(({ run: 'loader', error: 'alert', done: 'check', sent: 'check' })[kind], kind === 'run' ? 'spin' : ''), h('span', null, text)] : []));
}

function updateBotRequest() {
  const box = $('#view-bots .bot-request-status');
  const b = S.bots.find((item) => item.id === S.botSel);
  if (box && b) paintBotRequest(box, b);
}

function botRequestError(b, message) {
  botRequestErrors.set(b.id, message);
  updateBotRequest();
  toast(message, 'err');
}

function clearBotDraft(b, text) {
  if (botDrafts.get(b.id) !== text) return;
  botDrafts.delete(b.id);
  const input = $('#view-bots .bot-request-input');
  if (input && S.botSel === b.id && input.value === text) input.value = '';
}

async function botRunNow(b, text, opt = {}) {
  if (b.on === false) { botRequestError(b, L('{0} está desligado.', b.name)); return false; }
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

function botDropZone(el, b, readText = () => '') {
  el.dataset.botDrop = b.id;
  el.botDropFiles = async (files) => {
    const text = readText();
    if (await botFiles(b, files, text)) clearBotDraft(b, text);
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
function renderBotsPage() {
  const page = $('#view-bots .bots-page');
  if (!page || botFileTarget?.isConnected) return;
  drawBotBadge();
  if (!S.emailAccounts) loadEmailAccounts();
  if (!S.botSel || !S.bots.some((b) => b.id === S.botSel)) S.botSel = S.bots[0]?.id || null;
  page.replaceChildren(
    h('header.page-head', null,
      h('div', null, h('h1', null, L('Robôs')), h('p.lead.bots-lead', { onclick: (e) => e.currentTarget.classList.toggle('open') }, L('Cada robô tem um trabalho só e trabalha sozinho, no horário dele ou quando você chama, inclusive com a janela fechada (o studio fica na bandeja). Ele posta o resultado na conversa dele; responda ali para corrigir, e ele anota no caderno.'))),
      h('div.page-actions.bots-actions', null,
        h('button.btn' + (botsPaused() ? '.warn' : ''), { type: 'button', title: L('Pausar os gatilhos automáticos de todos os robôs'), onclick: (e) => botsPauseMenu(e.currentTarget) }, ic(botsPaused() ? 'play' : 'pause' in ICONS ? 'pause' : 'stop'), botsPaused() ? L('Pausados até {0}', new Date(botsPausedUntil()).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })) : L('Pausar todos')),
        h('button.btn', { type: 'button', onclick: () => telegramDialog() }, ic('plane'), 'Telegram'),
        h('button.btn', { type: 'button', onclick: () => emailAccountsDialog() }, ic('mail' in ICONS ? 'mail' : 'link'), L('Contas de email')),
        h('button.btn.primary', { type: 'button', onclick: () => botNewDialog() }, ic('plus'), L('Novo robô')))),
    h('div.inline.bot-quiet', { style: { alignItems: 'center', marginBottom: '14px' } }, h('span', null, L('Silêncio das')),
      h('input.input', { type: 'time', value: S.settings.quietFrom || '23:00', style: { maxWidth: '110px' }, onchange: (e) => { S.settings.quietFrom = e.target.value || '23:00'; S.settings.quietTz = new Date().getTimezoneOffset(); store.set('settings', S.settings); } }),
      h('span', null, L('às')),
      h('input.input', { type: 'time', value: S.settings.quietTo || '07:30', style: { maxWidth: '110px' }, onchange: (e) => { S.settings.quietTo = e.target.value || '07:30'; S.settings.quietTz = new Date().getTimezoneOffset(); store.set('settings', S.settings); } }),
      h('span.muted.small', null, L('De madrugada os robôs trabalham, mas não tocam notificação. O resultado fica na conversa deles.'))),
    botLinkPanel(),
    botAsksPanel(),
    S.bots.length ? h('div.bots-body', null, botList(), botPane(S.bots.find((b) => b.id === S.botSel))) : botEmpty());
}

/** Etiquetas dos modelos, para achar mais rápido. */
const TPL_TAGS = { email: ['work'], news: ['news'], downloads: ['pc', 'home'], pc: ['pc'], site: ['dev'], chief: ['work'], imgedit: ['home'], expenses: ['home', 'work'], review: ['dev'], price: ['home'], weekly: ['work'], backup: ['pc'], models: ['dev', 'news'], cloud: ['dev'], reader: ['news'], blank: [] };
const TPL_TAG_NAMES = () => [['', L('Todos')], ['home', L('Casa')], ['work', L('Trabalho')], ['pc', L('PC')], ['dev', L('Programação')], ['news', L('Notícias')]];
let TPL_FILTER = '';
/** Galeria de modelos com filtro por etiqueta. */
function botTplGallery(onPick) {
  const grid = h('div.bot-tpls');
  const draw = () => grid.replaceChildren(...BOT_TEMPLATES().filter((t) => !TPL_FILTER || t.key === 'blank' || (TPL_TAGS[t.key] || []).includes(TPL_FILTER)).map((t) => h('button.bot-tpl', { type: 'button', onclick: () => onPick(t) },
    botAvatar(t, 28), h('b', null, t.name), h('span.muted', null, t.role || L('Você define a função e a tarefa.')),
    (TPL_TAGS[t.key] || []).length ? h('span.tpl-tags', null, ...(TPL_TAGS[t.key] || []).map((g) => h('span.tpl-tag', null, TPL_TAG_NAMES().find((x) => x[0] === g)?.[1] || g))) : null)));
  const chips = h('div.tpl-filter', { role: 'tablist' }, ...TPL_TAG_NAMES().map(([v, l]) => h('button.chip' + (TPL_FILTER === v ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': String(TPL_FILTER === v), onclick: (e) => { TPL_FILTER = v; chips.querySelectorAll('.chip').forEach((x) => { x.classList.remove('on'); x.setAttribute('aria-selected', 'false'); }); e.currentTarget.classList.add('on'); e.currentTarget.setAttribute('aria-selected', 'true'); draw(); } }, l)));
  draw();
  return h('div.tpl-gallery', null, chips, grid);
}

function botEmpty() {
  return h('div.bots-empty', null,
    h('span.cv-ico', { html: svg('bot' in ICONS ? 'bot' : 'users') }),
    h('p', null, L('Nenhum robô ainda. Comece por um modelo:')),
    botTplGallery((t) => botEditDialog(null, t)));
}

function botAvatar(b, size = 32) {
  return h('span.bot-av', { style: { background: b.color || '#5b5bd6', width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.42) + 'px' } }, String(b.name || '?').trim().charAt(0).toUpperCase());
}

function botStatus(b) {
  const c = botConv(b);
  if (b.on === false) return ['off', L('desligado')];
  if (c && (running(c) || c.bg)) return ['run', L('trabalhando')];
  return ['idle', b.when?.kind === 'email' ? L('vigiando o email') : b.when?.kind === 'watch' ? L('vigiando') : b.when?.kind === 'taskdone' ? L('esperando uma tarefa terminar') : b.when?.kind === 'boot' ? L('roda ao ligar o PC') : b.when ? L('esperando') : L('manual')];
}

function botList() {
  return h('div.bot-list', null, ...S.bots.map((b) => {
    const c = botConv(b);
    const last = c?.messages.filter((m) => m.role === 'assistant' && String(m.content || '').trim()).at(-1);
    const [k, label] = botStatus(b);
    const un = botUnread(b);
    const el = h('button.bot-item' + (b.id === S.botSel ? '.on' : ''), { type: 'button', draggable: 'true', onclick: () => { S.botSel = b.id; renderBotsPage(); narrowScrollTo('#view-bots .bot-pane'); } },
      botAvatar(b),
      h('div.bot-item-main', null,
        h('div.bot-item-top', null, h('b', null, b.name), h('span.bot-state.' + k, null, label)),
        h('div.bot-item-sub', null, last ? clipText(splitThink(String(last.content)).text.replace(/\s+/g, ' '), 90) : b.role || L('ainda não trabalhou'))),
      un ? h('span.bot-unread', null, String(un)) : null,
      h('span.bot-card-drop', { 'aria-hidden': true }, ic('download'), L('Solte os arquivos para {0}', b.name)));
    // arrastar um robô sobre outro muda a ordem da lista; arquivos soltos nele viram trabalho para ele
    el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('application/x-studio-bot', b.id); e.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging'); });
    el.addEventListener('dragend', () => el.classList.remove('dragging'));
    el.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('application/x-studio-bot')) { e.preventDefault(); el.classList.add('bot-drop-on'); } });
    el.addEventListener('dragleave', () => el.classList.remove('bot-drop-on'));
    el.addEventListener('drop', (e) => {
      const id = e.dataTransfer.getData('application/x-studio-bot');
      if (!id) return;
      e.preventDefault(); el.classList.remove('bot-drop-on');
      const from = S.bots.findIndex((x) => x.id === id), to = S.bots.findIndex((x) => x.id === b.id);
      if (from < 0 || to < 0 || from === to) return;
      const [x] = S.bots.splice(from, 1); S.bots.splice(to, 0, x);
      saveBots(); renderBotsPage();
    });
    botDropZone(el, b, () => botDrafts.get(b.id) || '');
    return el;
  }));
}

function botWhenText(w) { return w ? describeWhen(w) : L('Só quando você chama'); }

function botPane(b) {
  if (!b) return null;
  const c = botConv(b);
  const [k, label] = botStatus(b);
  const runs = c?.botRuns?.day === new Date().toDateString() ? c.botRuns.n : 0;
  const msgs = (c?.messages || []).filter((m) => m.role === 'assistant' && String(m.content || '').trim());
  const mem = c?.botMemory || [];
  const busy = running(c) || c?.bg || botSendingFiles.has(b.id);
  // os resultados estão na tela: contam como vistos
  if (c && botUnread(b)) { c.botSeen = Date.now(); saveConvs(); setTimeout(drawBotBadge, 0); }
  const send = async () => {
    const text = ask.value;
    if (await botRunNow(b, text)) clearBotDraft(b, text);
  };
  const ask = h('input.input.bot-request-input', {
    value: botDrafts.get(b.id) || '', 'aria-label': L('Pedido para {0}', b.name),
    placeholder: L('Pedir algo a {0} agora (ou deixe vazio para a tarefa de sempre)', b.name),
    oninput: () => botDrafts.set(b.id, ask.value),
    onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send(); } },
  });
  const fileInput = h('input', { type: 'file', multiple: true, hidden: true, onchange: () => {
    const files = [...fileInput.files];
    const text = ask.value;
    fileInput.value = '';
    if (files.length) botFiles(b, files, text).then((sent) => { if (sent) clearBotDraft(b, text); });
  } });
  const feedback = h('div.bot-request-status', { role: 'status' });
  paintBotRequest(feedback, b);
  const pane = h('div.bot-pane', null,
    h('div.bot-head', null, botAvatar(b, 44),
      h('div', null, h('h2', null, b.name), h('div.muted', null, b.role || '')),
      h('span.spacer'),
      h('span.bot-state.' + k, null, label)),
    h('div.bot-acts', null,
      h('button.btn.primary.sm', { type: 'button', disabled: busy || b.on === false, onclick: () => botRunNow(b) }, ic('play'), L('Rodar agora')),
      h('button.btn.sm', { type: 'button', disabled: busy, title: L('Roda a tarefa sem mudar nada: criar, mover, apagar e enviar viram simulação. Você vê o que ele faria.'), onclick: () => botRunNow(b, '', { dry: true }) }, ic('eye'), h('span.lbl-full', null, L('Testar sem mudar nada')), h('span.lbl-short', null, L('Testar'))),
      h('button.btn.sm', { type: 'button', onclick: () => { const cc = ensureBotConv(b); selectConv(cc.id); setView('chat'); botMarkSeen(cc); } }, ic('chat'), L('Abrir a conversa')),
      h('button.btn.sm', { type: 'button', onclick: () => botEditDialog(b) }, ic('edit' in ICONS ? 'edit' : 'gear'), L('Editar')),
      h('button.btn.sm', { type: 'button', onclick: () => { b.on = b.on === false; saveBots(); botSyncSchedule(b); renderBotsPage(); } }, ic(b.on === false ? 'play' : 'stop'), b.on === false ? L('Ligar') : L('Desligar')),
      h('button.btn.sm.danger', { type: 'button', onclick: () => botDelete(b) }, ic('trash'), L('Apagar'))),
    h('div.bot-facts', null,
      h('div', null, h('span.muted', null, L('Quando')), h('b', null, botWhenText(b.when))),
      h('div', null, h('span.muted', null, L('Hoje')), h('b', null, (b.perDay ? L('{0} de {1} execuções', runs, b.perDay) : L('{0} execuções', runs)) + (() => { const tk = c?.botRuns?.day === new Date().toDateString() ? c.botRuns.tok || 0 : 0; return tk || b.tokDay ? ' · ' + (b.tokDay ? L('{0} de {1} tokens', tk.toLocaleString(LOCALE), Number(b.tokDay).toLocaleString(LOCALE)) : L('{0} tokens', tk.toLocaleString(LOCALE))) : ''; })())),
      h('div', null, h('span.muted', null, L('Ferramentas')), h('b', null, [...(b.groups || []).map((g) => BOT_GROUPS().find((x) => x[0] === g)?.[1] || g), ...(b.mcp || [])].join(', ') || L('só caderno e outros robôs'))),
      h('div', null, h('span.muted', null, L('Aprovação')), h('b', null, BOT_APPROVE().find((x) => x[0] === (b.approve || 'sensitive'))?.[1])),
      (b.groups || []).includes('image') ? h('div', null, h('span.muted', null, L('Imagens com IA')), h('b', null, imageAiLabel(b.imageAi))) : null),
    h('div.bot-ask', null, ask,
      h('button.btn.sm', { type: 'button', disabled: busy || b.on === false, 'aria-label': L('Enviar pedido ao robô'), onclick: send }, ic('send'))),
    feedback,
    h('button.bot-drop-box', { type: 'button', disabled: busy || b.on === false, 'aria-label': L('Mandar arquivos'), onclick: () => fileInput.click() },
      ic('download'), h('span.bot-drop-idle', null, L('Arraste arquivos para cá ou clique para escolher')),
      h('span.bot-drop-touch', null, L('Escolher arquivos')), h('span.bot-drop-active', null, L('Solte os arquivos para {0}', b.name))),
    fileInput,
    h('div.cv-sec', null, h('div.cv-sec-label', null, L('Últimos resultados')),
      msgs.length ? h('div.bot-results', null, ...msgs.slice(-4).reverse().map((m) => {
        // resultado longo: aparece inteiro (sem cortar o markdown no meio), recolhido até você abrir
        const text = splitThink(String(m.content)).text;
        const long = text.length > 900 || text.split('\n').length > 18;
        const key = m.ts || m.t1 || text.length;
        const shut = long && !BOT_OPEN.has(key);
        const body = h('div.md' + (shut ? '.bot-clip' : ''), { html: md(text) });
        const more = long ? h('button.link.small', { type: 'button', onclick: () => { const c2 = body.classList.toggle('bot-clip'); c2 ? BOT_OPEN.delete(key) : BOT_OPEN.add(key); more.textContent = c2 ? L('Mostrar tudo') : L('Mostrar menos'); } }, shut ? L('Mostrar tudo') : L('Mostrar menos')) : null;
        return h('div.bot-result', null, h('div.muted.small', null, fmtStamp(m.t1 || m.ts || c.updatedAt)), body, more);
      }))
        : h('div.muted.small', null, L('Ainda não trabalhou. Clique em Rodar agora para ver como ele se sai.'))),
    h('div.cv-sec', null, h('div.cv-sec-label', null, L('Histórico')), botHistory(c)),
    botChiefSection(b),
    h('div.cv-sec', null, h('div.cv-sec-label', null, L('Caderno'), h('span.muted', null, ' · ' + L('o que você ensinou; entra em toda execução'))),
      mem.length ? h('ol.bot-mem', null, ...mem.map((x, i) => h('li', null,
        h('div.bot-mem-main', null,
          h('span.bot-mem-t', { title: L('Clique para corrigir'), tabindex: 0, onclick: (e) => botMemEdit(e.currentTarget, mem, i), onkeydown: (e) => { if (e.key === 'Enter') botMemEdit(e.currentTarget, mem, i); } }, x),
          botMemBadge(c, x)),
        h('button.icon-btn.sm', { type: 'button', title: L('Esquecer'), onclick: () => { mem.splice(i, 1); saveConvs(); renderBotsPage(); } }, ic('x')))))
        : h('div.muted.small', null, L('Vazio. Quando você corrigir o robô na conversa dele ("newsletter não é importante"), ele anota aqui.')),
      h('div.bot-ask', null, (() => { const inp = h('input.input', { placeholder: L('Ensinar uma regra (ex.: Responda sempre em tópicos)') }); const add = () => { const v = inp.value.trim(); if (!v) return; const cc = ensureBotConv(b); (cc.botMemory ||= []).push(v); saveConvs(); renderBotsPage(); }; inp.onkeydown = (e) => { if (e.key === 'Enter') add(); }; return [inp, h('button.btn.sm', { type: 'button', onclick: add }, ic('plus'))]; })())));
  botDropZone(pane, b, () => ask.value);
  return pane;
}

function botDelete(b) {
  if (!confirm(L('Apagar o robô "{0}"? A conversa dele continua nas conversas.', b.name))) return;
  S.bots = S.bots.filter((x) => x !== b);
  botDrafts.delete(b.id);
  botRequestErrors.delete(b.id);
  S.schedules = S.schedules.filter((x) => x.id !== 'bot-' + b.id);
  saveSchedules(); saveBots();
  const c = botConv(b); if (c) { delete c.botId; saveConvs(); }
  renderBotsPage(); renderConvList();
}

function botNewDialog() {
  const m = modal({ title: L('Novo robô'), wide: true, body: botTplGallery((t) => { m.close(); botEditDialog(null, t); }) });
}

/** Criar ou editar: nome, função, tarefa, quando, ferramentas, conectores, aprovação, limite e modelo. */
function botEditDialog(b0, tpl) {
  const b = b0 ? JSON.parse(JSON.stringify(b0)) : { id: 'b' + uid().slice(0, 8), created: Date.now(), on: true, approve: 'sensitive', perDay: 24, mcp: [], ...JSON.parse(JSON.stringify(tpl || BOT_TEMPLATES().at(-1))) };
  if (!b0 && tpl?.key && tpl.key !== 'blank') b.kind = tpl.key;
  delete b.key;
  if (!b0) b.color = tpl?.color || BOT_COLORS[S.bots.length % BOT_COLORS.length];
  const name = h('input.input', { value: b.name || '', placeholder: L('Ex.: Leitor de email') });
  const role = h('textarea.textarea', { rows: 2, placeholder: L('Ex.: Você lê os emails do usuário e separa o que é importante. Nunca envia nada.') }, b.role || '');
  const task = h('textarea.textarea', { rows: 4, placeholder: L('O que ele faz cada vez que acorda. Escreva completo: ele não vê outras conversas.') }, b.task || '');
  // quando
  let kind = b.when?.kind || 'manual';
  const time = h('input.input', { type: 'time', value: b.when?.time || '08:00', style: { maxWidth: '120px' } });
  const every = h('input.input', { type: 'number', min: 1, max: 720, value: b.when?.every || 6, style: { maxWidth: '90px' } });
  const days = new Set(b.when?.days || [1, 2, 3, 4, 5]);
  const dayBox = h('div.sched-days');
  const drawDays = () => { dayBox.replaceChildren(...WEEKDAYS().map((l, d) => h('button.chip' + (days.has(d) ? '.on' : ''), { type: 'button', onclick: () => { days.has(d) ? days.delete(d) : days.add(d); drawDays(); } }, l))); };
  drawDays();
  const whenBox = h('div.sched-when');
  // email: conta, filtro e de quantos em quantos minutos olhar
  let acct = b.when?.account || '';
  const filter = h('input.input', { value: b.when?.filter || '', placeholder: L('Filtro opcional: ana@empresa.com, fatura, boleto') });
  const mins = h('input.input', { type: 'number', min: 1, max: 60, value: b.when?.every && b.when?.kind === 'email' ? b.when.every : 2, style: { maxWidth: '80px' } });
  // vigia: lista de condições (programa fechou, CPU alta, site fora...)
  const checks = b.when?.kind === 'watch' ? JSON.parse(JSON.stringify(b.when.checks || [])) : [{ type: 'proc_stop', target: '' }];
  const drawChecks = () => {
    const rows = checks.map((c, i) => {
      const t = WATCH_TYPES().find((x) => x[0] === c.type) || WATCH_TYPES()[0];
      const sel = h('select.input', { style: { maxWidth: '230px' }, onchange: (e) => { c.type = e.target.value; const nt = WATCH_TYPES().find((x) => x[0] === c.type); if (nt[3] != null) c.limit = nt[3]; else delete c.limit; drawWhen(); } }, ...WATCH_TYPES().map(([v, l]) => h('option', { value: v, selected: v === c.type }, l)));
      const tg = t[2] ? h('input.input', { value: c.target || '', placeholder: t[2], oninput: (e) => { c.target = e.target.value; } }) : null;
      const lim = t[3] != null ? h('input.input', { type: 'number', min: 0, value: c.limit ?? t[3], style: { maxWidth: '80px' }, title: t[4], oninput: (e) => { c.limit = Number(e.target.value); } }) : null;
      const pat = c.type === 'folder' ? h('input.input', { value: c.pattern || '', placeholder: L('tipos (ex.: pdf, jpg) ou vazio'), style: { maxWidth: '170px' }, oninput: (e) => { c.pattern = e.target.value; } }) : null;
      return h('div.watch-row', null, sel, tg, pat, lim, lim ? h('span.muted.small', null, t[4]) : null,
        h('button.icon-btn.sm', { type: 'button', title: L('Remover'), 'aria-label': L('Remover'), onclick: () => { checks.splice(i, 1); drawWhen(); } }, ic('x')));
    });
    return h('div.watch-list', null, ...rows,
      h('button.btn.sm', { type: 'button', onclick: () => { checks.push({ type: 'proc_stop', target: '' }); drawWhen(); } }, ic('plus'), L('Condição')),
      h('small.muted', null, L('O studio confere isso a cada 15 segundos (sites a cada minuto), sem usar o modelo. O robô só acorda quando uma condição passa a valer, e no máximo uma vez a cada 30 minutos por condição. Programas: use o nome do processo (obs64, chrome, steam). Pastas: o robô acorda a cada arquivo novo ou alterado (os que chegam juntos vêm num aviso só), com o caminho de cada um.')));
  };
  const drawWhen = () => {
    whenBox.replaceChildren();
    if (kind === 'watch') { whenBox.append(drawChecks()); return; }
    if (kind === 'email') {
      const accs = S.emailAccounts || [];
      if (!accs.length) {
        whenBox.append(h('div.inline', null, h('span.muted', null, L('Nenhuma conta de email ligada.')), h('button.btn.sm', { type: 'button', onclick: () => emailAccountsDialog(() => drawWhen()) }, ic('plus'), L('Adicionar conta'))));
        return;
      }
      if (!accs.some((a) => a.id === acct)) acct = accs[0].id;
      const sel = h('select.input', { style: { maxWidth: '260px' }, onchange: (e) => { acct = e.target.value; } }, ...accs.map((a) => h('option', { value: a.id, selected: a.id === acct }, a.address)));
      whenBox.append(h('div.inline', null, h('span', null, L('na caixa de entrada de')), sel), filter, h('div.inline', null, h('span', null, L('olhar a cada')), mins, h('span', null, L('minutos'))),
        h('small.muted', null, L('Ele só acorda quando chega email novo que passe no filtro (remetente ou assunto contém um dos termos). Sem email novo, não gasta nada.')));
      return;
    }
    if (kind === 'taskdone') {
      whenBox.append(h('div.inline', null, h('span', null, L('de')), projSel),
        h('small.muted', null, L('Quando uma tarefa sua no chat termina (sem erro), o robô acorda com o título, a pasta e o fim da resposta. Não vale para as conversas dos robôs.')));
      return;
    }
    if (kind === 'boot') {
      whenBox.append(h('label.kb-on', null, bootDaily, h('span', null, L('Só a primeira vez no dia'))),
        h('small.muted', null, L('Roda um minuto depois de o studio abrir (com o Windows, se ele inicia junto). Bom para o resumo do dia.')));
      return;
    }
    if (kind === 'daily') whenBox.append(h('div.inline', null, h('span', null, L('às')), time));
    if (kind === 'weekly') whenBox.append(dayBox, h('div.inline', null, h('span', null, L('às')), time));
    if (kind === 'hours') whenBox.append(h('div.inline', null, h('span', null, L('a cada')), every, h('span', null, L('horas'))));
  };
  // ao terminar uma tarefa: de qualquer conversa ou só de um projeto
  let tdProj = b.when?.kind === 'taskdone' ? b.when.project || '' : '';
  const projSel = h('select.input', { style: { maxWidth: '260px' }, onchange: (e) => { tdProj = e.target.value; } }, h('option', { value: '' }, L('qualquer conversa')), ...(S.projects || []).map((p) => h('option', { value: p.id, selected: p.id === tdProj }, L('projeto {0}', p.name))));
  const bootDaily = h('input', { type: 'checkbox', checked: b.when?.kind === 'boot' ? b.when.daily !== false : true });
  // cartões selecionáveis: ícone, nome e uma linha do que é (mais fácil que uma fileira de botões)
  const WHEN_CARDS = [
    ['manual', 'hand' in ICONS ? 'hand' : 'play', L('Só quando eu chamar'), L('Você aperta Rodar ou pede pelo Telegram')],
    ['daily', 'clock' in ICONS ? 'clock' : 'calendar', L('Todo dia'), L('Num horário fixo')],
    ['weekly', 'calendar', L('Dias da semana'), L('Ex.: segunda a sexta às 8h')],
    ['hours', 'refresh', L('A cada N horas'), L('Ex.: de 6 em 6 horas')],
    ['email', 'mail' in ICONS ? 'mail' : 'link', L('Quando chegar email'), L('Só com email novo')],
    ['watch', 'eye', L('Quando algo acontecer'), L('Arquivo numa pasta, programa, disco, site')],
    ['taskdone', 'check', L('Ao terminar uma tarefa'), L('Depois que você usa o chat')],
    ['boot', 'zap' in ICONS ? 'zap' : 'play', L('Ao ligar o PC'), L('Quando o studio abre')],
  ];
  const seg = h('div.when-cards', { role: 'radiogroup' }, WHEN_CARDS.map(([v, icon, l, d]) => h('button.when-card', { type: 'button', role: 'radio', 'aria-checked': String(kind === v), class: kind === v ? 'on' : '', onclick: (e) => { kind = v; e.currentTarget.parentElement.querySelectorAll('.when-card').forEach((x) => { x.classList.remove('on'); x.setAttribute('aria-checked', 'false'); }); e.currentTarget.classList.add('on'); e.currentTarget.setAttribute('aria-checked', 'true'); drawWhen(); drawRules(); } },
    h('span.wc-ico', { html: svg(icon) }), h('b', null, l), h('span.wc-sub', null, d))));
  drawWhen();
  if (!S.emailAccounts) loadEmailAccounts().then(() => { if (kind === 'email') drawWhen(); });
  // ferramentas e conectores
  const gset = new Set(b.groups || []);
  const imgCfg = { provider: 'none', ...(b.imageAi || {}) };
  const imgRow = h('div.field', { hidden: !gset.has('image') }, h('label', null, L('Imagens com IA')), imageAiBox(imgCfg), h('small', null, L('Para trocar fundo, apagar ou acrescentar coisas, mudar estilo e criar imagens do zero.')));
  const G_ICON = { web: 'globe', read: 'file', write: 'plus', edit: 'edit' in ICONS ? 'edit' : 'file', email: 'mail' in ICONS ? 'mail' : 'link', monitor: 'cpu' in ICONS ? 'cpu' : 'eye', image: 'image', shell: 'terminal' in ICONS ? 'terminal' : 'play', browser: 'globe', computer: 'cursor' in ICONS ? 'cursor' : 'eye', notebook: 'book', artifact: 'layers' };
  // etiquetas que liga e desliga com um toque
  const gBox = h('div.tool-tags', null, ...BOT_GROUPS().map(([g, l]) => h('button.tool-tag' + (gset.has(g) ? '.on' : ''), { type: 'button', 'aria-pressed': String(gset.has(g)), onclick: (e) => {
    gset.has(g) ? gset.delete(g) : gset.add(g);
    e.currentTarget.classList.toggle('on', gset.has(g)); e.currentTarget.setAttribute('aria-pressed', String(gset.has(g)));
    imgRow.hidden = !gset.has('image'); drawRules(); drawToolsHint();
  } }, h('span.tt-ico', { html: svg(G_ICON[g] || 'check') }), l, h('span.tt-on', { html: svg('check') }))));
  // sugestões: o que cada ferramenta marcada faz (nomes reais, do servidor)
  const toolsHint = h('div.bot-tools-hint', null, h('div.muted.small', null, L('Carregando…')));
  const drawToolsHint = async () => {
    const byGroup = await botToolsByGroup();
    toolsHint.replaceChildren(...[...gset, 'bot'].map((g) => {
      const label = g === 'bot' ? L('Caderno e outros robôs') : BOT_GROUPS().find((x) => x[0] === g)?.[1] || g;
      const tools = byGroup[g] || [];
      return h('div.bot-tools-group', null,
        h('div.bot-tools-name', null, label, g === 'bot' ? h('span.muted.small', null, ' ' + L('(todo robô tem)')) : null),
        tools.length ? tools.map((t) => h('div.bot-tools-item', null, h('code', null, t.name), ' — ' + t.desc))
          : h('div.muted.small', null, g === 'email' ? L('Ligue uma conta de email para usar estas ferramentas.') : L('Nenhuma ferramenta disponível.')));
    }));
  };
  drawToolsHint();
  const mset = new Set(b.mcp || []);
  const mBox = S.mcp.length ? h('div.bot-checks', null, ...S.mcp.map((s) => h('label.kb-on', null, h('input', { type: 'checkbox', checked: mset.has(s.name), onchange: (e) => { e.target.checked ? mset.add(s.name) : mset.delete(s.name); } }), h('span', null, s.name + (s.status === 'connected' ? '' : ' (' + L('desconectado') + ')'))))) : h('small.muted', null, L('Nenhum conector configurado. Conectores (MCP) dão acesso a serviços como email, agenda e Slack.'));
  let approve = b.approve || 'sensitive';
  const apBox = h('div.bot-checks', null, ...BOT_APPROVE().map(([v, l, d]) => h('label.kb-on', { title: d }, h('input', { type: 'radio', name: 'bot-ap', checked: approve === v, onchange: () => { approve = v; } }), h('span', null, l))));
  const obs = h('input', { type: 'checkbox', checked: b.observe === true, onchange: () => { chiefBox.hidden = !obs.checked; } });
  // chefe de gabinete: quando ele aprende e quando ele aparece
  const lat = h('input', { type: 'checkbox', checked: b.learnAfterTask !== false });
  const brf = h('input', { type: 'checkbox', checked: b.brief !== false });
  const brfT = h('input.input', { type: 'time', value: b.briefTime || '08:00', style: { maxWidth: '120px' } });
  const tdy = h('input', { type: 'checkbox', checked: b.tidy !== false });
  const chiefBox = h('div.bot-checks.col', { hidden: b.observe !== true },
    h('label.kb-on', null, lat, h('span', null, L('Aprender logo depois de cada tarefa no chat (no máximo a cada 30 min)'))),
    h('div.inline', { style: { alignItems: 'center', gap: '8px' } }, h('label.kb-on', null, brf, h('span', null, L('Resumo da manhã às'))), brfT),
    h('label.kb-on', null, tdy, h('span', null, L('Faxina semanal dos cadernos (domingo, 20h)'))));
  // regras por ferramenta: valem mais que o modo de aprovação (só as que mudam algo)
  const RULE_GROUPS = [['write', L('Criar arquivos')], ['edit', L('Editar arquivos')], ['email', L('Email (enviar)')], ['shell', L('Rodar comandos')], ['browser', L('Navegador')], ['computer', L('Controlar o PC')], ['image', L('Imagens')], ['notebook', L('Caderno de notas')], ['artifact', L('Artefatos')]];
  const rules = { ...(b.rules || {}) };
  const rulesBox = h('div', null);
  const drawRules = () => {
    const implied = kind === 'email' ? ['email'] : [];
    const enabled = RULE_GROUPS.filter(([g]) => gset.has(g) || implied.includes(g));
    rulesBox.replaceChildren(...enabled.map(([g, l]) => {
      const cur = rules[g] || '';
      return h('div.inline', { style: { alignItems: 'center', justifyContent: 'space-between' } }, h('span', null, l),
        h('div.seg.sm', null, [['', L('Segue o modo')], ['auto', L('Pode sozinho')], ['ask', L('Pergunta antes')]].map(([v, ll]) => h('button', { type: 'button', class: cur === v ? 'on' : '', onclick: () => { if (v) rules[g] = v; else delete rules[g]; drawRules(); } }, ll))));
    }), enabled.length ? null : h('small.muted', null, L('Ative uma ferramenta que muda algo (criar arquivos, email, comandos...) para criar uma regra.')));
  };
  drawRules();
  const perDay = h('input.input', { type: 'number', min: 0, max: 1000, value: b.perDay ?? 24, style: { maxWidth: '100px' } });
  const tokDay = h('input.input', { type: 'number', min: 0, step: 1000, value: b.tokDay || 0, style: { maxWidth: '130px' } });
  const onlyNews = h('input', { type: 'checkbox', checked: b.onlyNews === true });
  // "Depois, passar para": vários robôs, cada um com quando repassa (o chefe de gabinete não entra: ele recebe tudo sozinho)
  const nexts = botNexts(b).map((n) => ({ ...n }));
  const nextBox = h('div.bot-nexts');
  const drawNexts = () => {
    const others = S.bots.filter((x) => x.id !== b.id && !x.observe);
    nextBox.replaceChildren(
      ...nexts.map((n, i) => h('div.inline.bot-next-row', null,
        h('select.input', { style: { maxWidth: '240px' }, onchange: (e) => { n.bot = e.target.value; } }, ...others.map((x) => h('option', { value: x.id, selected: n.bot === x.id }, x.name))),
        h('select.input', { style: { maxWidth: '260px' }, onchange: (e) => { n.when = e.target.value; } }, ...BOT_NEXT_WHEN().map(([v, l]) => h('option', { value: v, selected: (n.when || 'news') === v }, l))),
        h('button.icon-btn.sm', { type: 'button', title: L('Tirar'), 'aria-label': L('Tirar'), html: svg('x'), onclick: () => { nexts.splice(i, 1); drawNexts(); } }))),
      others.length > nexts.length ? h('button.btn.sm', { type: 'button', onclick: () => { const free = others.find((x) => !nexts.some((n) => n.bot === x.id)) || others[0]; nexts.push({ bot: free.id, when: botKind(free) === 'expenses' ? 'receipts' : 'news' }); drawNexts(); } }, ic('plus'), nexts.length ? L('Passar também para outro robô') : L('Passar para um robô')) : null,
      S.bots.some((x) => x.observe && x.id !== b.id) ? h('small.muted', null, L('O chefe de gabinete já recebe o resultado de todos os robôs sozinho: não precisa estar aqui.')) : null);
  };
  drawNexts();
  const ntf = h('input', { type: 'checkbox', checked: b.notify !== false });
  const tgo = h('input', { type: 'checkbox', checked: b.telegram !== false });
  const avisos = h('div.bot-checks', null, h('label.kb-on', null, ntf, h('span', null, L('Notificação do Windows com som'))), h('label.kb-on', null, tgo, h('span', null, L('Mandar no Telegram (se estiver ligado)'))));
  const tgTag = h('input.input', { value: b.tgTag || '', placeholder: L('#despesa'), style: { maxWidth: '220px' } });
  const def = b.modelId || convModel(null)?.id;
  const model = h('select.input', null, ...S.models.models.map((x) => h('option', { value: x.id, selected: x.id === def }, x.name || x.model)));
  const row = (label, el, hint) => h('div.field', null, h('label', null, label), el, hint ? h('small', null, hint) : null);
  const m = modal({
    title: b0 ? L('Editar {0}', b0.name) : L('Novo robô'), wide: true,
    body: h('div.form.bot-form', null,
      h('div.bot-step', null, h('span.bs-n', null, '1'), h('b', null, L('O que ele faz'))),
      row(L('Nome'), name),
      row(L('Função'), role, L('Um trabalho só. Quanto mais focado, melhor ele faz.')),
      row(L('Tarefa de quando acorda'), task),
      h('div.bot-step', null, h('span.bs-n', null, '2'), h('b', null, L('Quando ele acorda'))),
      h('div.field', null, seg, whenBox, h('small', null, L('Com horário, ele roda em segundo plano mesmo com a janela fechada (o studio precisa estar aberto na bandeja).'))),
      h('div.bot-step', null, h('span.bs-n', null, '3'), h('b', null, L('O que ele pode usar'))),
      h('div.field', null, gBox, h('small', null, L('Toque para ligar ou desligar. Só o que a função pede: um robô de notícias não precisa rodar comandos.'))),
      imgRow,
      h('details.bot-adv', null, h('summary', null, L('Mais opções'), h('span.muted', null, ' · ' + L('aprovação, limites, avisos, Telegram, encadear, modelo'))),
      row(L('O que cada ferramenta faz'), toolsHint, L('Os nomes reais, com uma frase do que cada uma faz. Use esses nomes na tarefa do robô.')),
      row(L('Observador'), h('div', null, h('div.bot-checks', null, h('label.kb-on', null, obs, h('span', null, L('Observar os pedidos do usuário e aprender com eles')))), chiefBox), L('A cada vez que acorda, ele recebe o que o usuário pediu desde a última vez (com a resposta que estava na tela e as suas avaliações 👍/👎) e anota o que vale guardar, no caderno dele ou no do robô certo.')),
      row(L('Conectores'), mBox),
      row(L('Aprovação'), apBox),
      row(L('Regras por ferramenta'), rulesBox, L('Valem mais que o modo de aprovação: "Pode sozinho" nunca pergunta, "Pergunta antes" sempre pergunta.')),
      row(L('Avisos quando terminar'), avisos),
      row(L('Palavra-chave no Telegram'), tgTag, L('Mensagem ou foto com essa palavra (ex.: "almoço 32 reais #despesa") vai direto para este robô, sem escolher no menu. Separe várias com vírgula.')),
      row(L('Limite por dia'), h('div.inline', null, perDay, h('span.muted', null, L('execuções')), tokDay, h('span.muted', null, L('tokens'))), L('Execuções (as suas e as automáticas) e tokens de API por dia; ao chegar no limite, ele para até amanhã e avisa. 0 = sem limite.')),
      row(L('Depois, passar para'), nextBox, L('O resultado de cada execução vai para estes robôs, que acordam com ele (ex.: o Leitor de email passa as notas fiscais para o robô de Despesas). No máximo 3 robôs em cadeia.')),
      row(L('Só avisar com novidade'), h('label.kb-on', null, onlyNews, h('span', null, L('Quando não houver nada novo, ele responde "Nada novo." e não manda notificação nem Telegram')))),
      row(L('Modelo'), model))),
    foot: [
      h('button.btn', { type: 'button', onclick: () => m.close() }, L('Cancelar')),
      h('button.btn.primary', { type: 'button', onclick: () => {
        const nm = name.value.trim();
        if (!nm) { name.focus(); return; }
        if (kind === 'weekly' && !days.size) { toast(L('Escolha pelo menos um dia.'), 'err'); return; }
        if (kind === 'email') {
          if (!(S.emailAccounts || []).length) { toast(L('Adicione uma conta de email primeiro.'), 'err'); return; }
          gset.add('email');
        }
        if (kind === 'watch') {
          const ok = checks.filter((c) => { const t = WATCH_TYPES().find((x) => x[0] === c.type); return t && (!t[5] || String(c.target || '').trim()); });
          if (ok.some((c) => c.type === 'folder')) for (const g of ['read']) gset.add(g);
          if (!ok.length) { toast(L('Escreva pelo menos uma condição completa (o programa, o disco ou o site).'), 'err'); return; }
          checks.splice(0, checks.length, ...ok);
          if (checks.some((c) => !['site', 'folder'].includes(c.type))) gset.add('monitor');
        }
        for (const g of Object.keys(rules)) if (!gset.has(g)) delete rules[g];
        Object.assign(b, { name: nm, role: role.value.trim(), task: task.value.trim(), groups: [...gset], mcp: [...mset], approve, rules, observe: obs.checked, learnAfterTask: obs.checked && !lat.checked ? false : undefined, brief: obs.checked && !brf.checked ? false : undefined, briefTime: obs.checked && brfT.value && brfT.value !== '08:00' ? brfT.value : undefined, tidy: obs.checked && !tdy.checked ? false : undefined, perDay: Math.max(0, Number(perDay.value) || 0), tokDay: Math.max(0, Number(tokDay.value) || 0) || undefined, onlyNews: onlyNews.checked || undefined, next: undefined, nexts: nexts.filter((n, i) => n.bot && nexts.findIndex((x) => x.bot === n.bot) === i).length ? nexts.filter((n, i) => n.bot && nexts.findIndex((x) => x.bot === n.bot) === i) : undefined, modelId: model.value || null, notify: ntf.checked, telegram: tgo.checked, tgTag: tgTag.value.trim().split(/[,\s]+/).filter(Boolean).map((t) => (t.startsWith('#') ? t : '#' + t).toLowerCase()).join(', ') || undefined, imageAi: gset.has('image') ? { ...imgCfg } : undefined });
        b.when = kind === 'manual' ? null : { kind, ...(kind === 'daily' || kind === 'weekly' ? { time: time.value || '08:00' } : {}), ...(kind === 'weekly' ? { days: [...days].sort() } : {}), ...(kind === 'hours' ? { every: Math.max(1, Math.min(720, Number(every.value) || 6)), from: b0?.when?.kind === 'hours' ? b0.when.from : Date.now() } : {}), ...(kind === 'email' ? { account: acct, filter: filter.value.trim(), every: Math.max(1, Math.min(60, Number(mins.value) || 2)) } : {}), ...(kind === 'watch' ? { checks: checks.map((c) => ({ ...c, target: String(c.target || '').trim(), ...(c.type === 'folder' ? { pattern: String(c.pattern || '').trim() } : {}) })) } : {}), ...(kind === 'taskdone' ? { project: tdProj || undefined } : {}), ...(kind === 'boot' ? { daily: bootDaily.checked } : {}) };
        const i = S.bots.findIndex((x) => x.id === b.id);
        if (i >= 0) S.bots[i] = b; else { S.bots.push(b); api("/api/nivel/sinal", { sinal: "robo" }).catch(() => {}); }
        const c = ensureBotConv(b);
        c.title = b.name; if (b.modelId) c.modelId = b.modelId;
        saveConvs(); saveBots(); botSyncSchedule(b);
        S.botSel = b.id;
        m.close();
        if (S.view !== 'bots') setView('bots'); else renderBotsPage();
        toast(b0 ? L('Robô salvo.') : L('{0} criado. Clique em Rodar agora para testar.', b.name));
      } }, b0 ? L('Salvar') : L('Criar robô')),
    ],
  });
  setTimeout(() => name.focus(), 30);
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
const BOT_OPEN = new Set();

function emailAccountsDialog(onChange) {
  let kind = 'gmail';
  let busy = false;
  const list = h('div.mail-accs');
  const form = h('div.form');
  const changed = () => { drawList(); onChange?.(); };
  const drawList = () => {
    const accs = S.emailAccounts || [];
    list.replaceChildren(...(accs.length ? accs.map((a) => {
      const st = h('span.muted.small');
      return h('div.mail-acc', null,
        h('span.mail-kind', null, a.kind === 'gmail' ? 'Gmail' : a.kind === 'outlook' ? 'Outlook' : 'IMAP'),
        h('b', null, a.address), st, h('span.spacer'),
        h('button.btn.sm', { type: 'button', onclick: async (e) => {
          e.currentTarget.disabled = true; st.textContent = L('testando…');
          try { const r = await api('/api/email/test', { id: a.id }); st.textContent = L('ok · {0} emails, {1} não lidos', r.exists, r.unseen); }
          catch (err) { st.textContent = err.message; st.classList.add('err'); }
          e.target.closest('button').disabled = false;
        } }, L('Testar')),
        h('button.icon-btn.sm', { type: 'button', title: L('Remover'), 'aria-label': L('Remover'), html: svg('trash'), onclick: async () => {
          const used = S.bots.filter((b) => b.when?.kind === 'email' && b.when.account === a.id).map((b) => b.name);
          if (!(await confirmBox(used.length ? L('Remover {0}? Estes robôs param de acordar por email: {1}.', a.address, used.join(', ')) : L('Remover {0}? A senha ou o login guardados são apagados.', a.address), L('Remover'), true))) return;
          try { S.emailAccounts = (await api('/api/email/remove', { id: a.id })).accounts; changed(); } catch (err) { toast(err.message, 'err'); }
        } }));
    }) : [h('div.muted.small', null, L('Nenhuma conta ainda.'))]));
  };
  const row = (label, el, hint) => h('div.field', null, h('label', null, label), el, hint ? h('small', null, hint) : null);
  const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  const drawForm = () => {
    const address = h('input.input', { type: 'email', placeholder: kind === 'gmail' ? 'voce@gmail.com' : kind === 'outlook' ? 'voce@outlook.com' : 'voce@provedor.com', autocomplete: 'off' });
    const err = h('div.mail-err');
    const go = h('button.btn.primary', { type: 'button' }, kind === 'outlook' ? L('Entrar com a Microsoft') : L('Conectar'));
    const fail = (m) => { err.textContent = m; busy = false; go.disabled = false; };
    if (kind === 'gmail') {
      const pw = h('input.input', { type: 'password', placeholder: 'abcd efgh ijkl mnop', autocomplete: 'new-password' });
      form.replaceChildren(row(L('Endereço'), address), row(L('Senha de app'), pw),
        h('ol.mail-steps', null,
          h('li', null, L('Ligue a verificação em duas etapas na conta Google, se ainda não estiver ligada.')),
          h('li', null, L('Crie uma senha de app em '), link('https://myaccount.google.com/apppasswords', 'myaccount.google.com/apppasswords'), L(' (nome: Llama Studio) e cole aqui as 16 letras.')),
          h('li', null, L('No Gmail (web) › Configurações › Encaminhamento e POP/IMAP, confira se o IMAP está ativado.'))),
        err, h('div.inline', null, go));
      go.onclick = async () => {
        if (busy) return; busy = true; go.disabled = true; err.textContent = L('Conectando…');
        try { S.emailAccounts = (await api('/api/email/add', { kind: 'gmail', address: address.value, password: pw.value })).accounts; pw.value = ''; err.textContent = ''; busy = false; go.disabled = false; address.value = ''; changed(); toast(L('Conta conectada.')); }
        catch (e) { fail(e.message); }
      };
    } else if (kind === 'imap') {
      const host = h('input.input', { placeholder: 'imap.provedor.com' });
      const port = h('input.input', { type: 'number', value: 993, style: { maxWidth: '100px' } });
      const user = h('input.input', { placeholder: L('igual ao endereço'), autocomplete: 'off' });
      const pw = h('input.input', { type: 'password', autocomplete: 'new-password' });
      form.replaceChildren(row(L('Endereço'), address), row(L('Servidor IMAP (TLS)'), h('div.inline', null, host, port)), row(L('Usuário'), user), row(L('Senha'), pw), err, h('div.inline', null, go));
      go.onclick = async () => {
        if (busy) return; busy = true; go.disabled = true; err.textContent = L('Conectando…');
        try { S.emailAccounts = (await api('/api/email/add', { kind: 'imap', address: address.value, host: host.value, port: Number(port.value) || 993, user: user.value, password: pw.value })).accounts; pw.value = ''; err.textContent = ''; busy = false; go.disabled = false; changed(); toast(L('Conta conectada.')); }
        catch (e) { fail(e.message); }
      };
    } else {
      const cid = h('input.input', { value: store.get('msClientId', ''), placeholder: '00000000-0000-0000-0000-000000000000', autocomplete: 'off' });
      const codeBox = h('div.mail-code');
      form.replaceChildren(row(L('Endereço'), address), row(L('ID do aplicativo (cliente) no Azure'), cid),
        h('details.mail-how', null, h('summary', null, L('Como conseguir o ID (uma vez só, grátis)')),
          h('ol.mail-steps', null,
            h('li', null, L('Entre em '), link('https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade', L('Azure › Registros de aplicativo')), L(' com a sua conta Microsoft e clique em Novo registro.')),
            h('li', null, L('Nome: Llama Studio. Tipos de conta: "contas em qualquer diretório organizacional e contas pessoais da Microsoft". Registrar.')),
            h('li', null, L('Em Autenticação › Adicionar uma plataforma › Aplicativos móveis e da área de trabalho, marque o endereço https://login.microsoftonline.com/common/oauth2/nativeclient e salve.')),
            h('li', null, L('Ainda em Autenticação, ligue "Permitir fluxos de clientes públicos" e salve.')),
            h('li', null, L('Em Permissões de API › Adicionar › Microsoft Graph › Delegadas, marque IMAP.AccessAsUser.All e offline_access.')),
            h('li', null, L('Copie o "ID do aplicativo (cliente)" da Visão geral e cole aqui.')),
            h('li', null, L('No Outlook.com › Configurações › Email › Encaminhamento e IMAP, ative o IMAP.'))),
          h('small.muted', null, L('Se o Azure disser que a conta não tem diretório, crie a conta gratuita do Azure com o mesmo login e tente de novo.'))),
        h('small.muted', null, L('A Microsoft desligou a senha comum no IMAP do Outlook em 2024; por isso o login é pelo site dela. O studio guarda só o token de acesso, no Gerenciador de Credenciais do Windows.')),
        codeBox, err, h('div.inline', null, go));
      go.onclick = async () => {
        if (busy) return; busy = true; go.disabled = true; err.textContent = '';
        store.set('msClientId', cid.value.trim());
        let f;
        try { f = await api('/api/email/outlook/start', { address: address.value, clientId: cid.value }); }
        catch (e) { fail(e.message); return; }
        codeBox.replaceChildren(
          h('div.small', null, L('Abra o site da Microsoft, digite este código e entre com {0}:', address.value)),
          h('div.mail-code-row', null, h('code.mail-code-big', null, f.code),
            h('button.btn.sm', { type: 'button', onclick: () => { navigator.clipboard?.writeText(f.code); toast(L('Código copiado.')); } }, ic('copy'), L('Copiar')),
            h('a.btn.sm.primary', { href: f.url, target: '_blank', rel: 'noopener', onclick: () => navigator.clipboard?.writeText(f.code) }, L('Abrir {0}', f.url.replace(/^https?:\/\//, '')))),
          h('div.muted.small', null, L('Esperando você entrar…')));
        const wait = Math.max(3, f.interval || 5) * 1000;
        const poll = async () => {
          if (!document.body.contains(codeBox)) return; // fechou a janela
          try {
            const r = await api('/api/email/outlook/poll', { flow: f.flow });
            if (r.status === 'ok') { S.emailAccounts = r.accounts; codeBox.replaceChildren(); err.textContent = ''; busy = false; go.disabled = false; changed(); toast(L('Outlook conectado.')); return; }
            setTimeout(poll, wait);
          } catch (e) { codeBox.replaceChildren(); fail(e.message); }
        };
        setTimeout(poll, wait);
      };
    }
  };
  const seg = h('div.seg', null, [['gmail', 'Gmail'], ['outlook', 'Outlook / Hotmail'], ['imap', L('Outro (IMAP)')]].map(([v, l]) => h('button', { type: 'button', class: kind === v ? 'on' : '', onclick: (e) => { if (busy) return; kind = v; seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === e.currentTarget)); drawForm(); } }, l)));
  drawList(); drawForm();
  loadEmailAccounts().then(drawList);
  const m = modal({
    title: L('Contas de email'), wide: true,
    body: h('div.mail-dlg', null,
      h('p.muted.small', null, L('Os robôs (e o chat, se você ligar Email nas ferramentas) podem listar, ler, marcar e deixar rascunhos de resposta. Nada é enviado sozinho: as respostas ficam nos Rascunhos para você revisar.')),
      list,
      h('div.cv-sec-label', null, L('Adicionar conta')), seg, form),
    foot: [h('button.btn', { type: 'button', onclick: () => m.close() }, L('Fechar'))],
  });
}

// atualiza a tela e o contador quando algo muda (o executor grava as conversas dos robôs)
setInterval(() => {
  if (document.hidden) return;
  drawBotBadge();
  if (S.view !== 'bots' || document.querySelector('.modal-back')) return;
  updateBotRequest();
  const a = document.activeElement;
  if (!botSendingFiles.size && (!a || !a.closest('.bots-page') || a.tagName === 'BUTTON')) renderBotsPage();
}, 4000);
