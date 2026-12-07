/* llama studio - servidor llama-server, tela de abertura, atualizações e status */
'use strict';

/* ============================================================ servidor (llama-server) */
async function startLlama() {
  try { S.llama = await api('/api/llama/start', {}); showSplash(); }
  catch (e) { toast(e.message, 'err'); setView('server'); }
  lastHealth = ''; checkHealth(); if (S.view === 'server') drawServerStatus();
}
async function stopLlama() {
  try { S.llama = await api('/api/llama/stop', {}); toast(L('Servidor parado')); } catch (e) { toast(e.message, 'err'); }
  lastHealth = ''; checkHealth(); if (S.view === 'server') drawServerStatus();
}

let serverPage;
let serverSession = 0;
let srvTimer;
let logNext = 0;

async function renderServerPage() {
  const host = $('#server-page');
  if (!host) return;
  serverPage ||= window.StudioChat.mountServerPage(host, {
    labels: {
      title: L('Servidor'), lead: L('O llama-server que roda o modelo. A configuração é a mesma do llama-gui (llama-gui.json).'),
      settings: L('Configuração'), nim: L('Status do rate limit NIM'), loading: L('Carregando...'), copy: L('Copiar'),
      catalog: {
        engineTitle: L('Motor (llama.cpp)'), engineLead: L('O programa que roda o modelo. Instale a versão certa para a sua placa de vídeo; dá para ter várias e trocar quando quiser.'),
        loading: L('Carregando...'), official: L('O oficial. Suporte a tudo que sai de novo.'), recommended: L('recomendado'),
        unsupported: L('O motor em uso é do ik_llama.cpp, que o studio não suporta mais: ele continua funcionando, mas não recebe atualização. Instale um motor do llama.cpp acima e remova este.'),
        installed: L('Também instalados:'), modelTitle: L('Modelos'),
        modelLead: L('Cadastre quantos quiser; só um fica carregado por vez. Em cada conversa você escolhe qual usar na barra do chat, e o studio troca quando precisar.'),
        search: L('Buscar e baixar do Hugging Face'), add: L('Adicionar arquivo .gguf do computador'), found: L('Encontrados perto do llama-server'),
      },
      form: {
        title: L('Servidor'), help: L('Vale para todos os modelos. Contexto, MoE, threads e argumentos ficam em cada modelo (lápis na lista de modelos).'),
        host: L('Host'), port: L('Porta'), hip: L('Placas (HIP_VISIBLE_DEVICES)'), hipPlaceholder: L('todas'), hipHelp: L('Ex.: 0 para só a primeira'),
        auto: L('Iniciar o servidor quando o studio abrir'), advanced: L('Avançado: usar outro llama-server'),
        exe: L('Executável'), exeHelp: L('Normalmente é escolhido em Motor, acima. Use para apontar uma build sua.'), browse: L('Procurar'), save: L('Salvar'),
      },
    },
    icons: { check: svg('check'), alert: svg('alert'), add: svg('plus'), download: svg('download') },
    actions: {
      search: () => openHf(), add: (path) => editModel(null, path), save: saveServerForm,
      browse: (path) => pickPath({ title: L('Escolher o llama-server'), mode: 'file', start: path ? path.replace(/[\\/][^\\/]*$/, '') : S.info.home }),
      copyLog: (log) => navigator.clipboard.writeText(log).catch((error) => toast(error.message, 'err')),
    },
  });
  const session = ++serverSession;
  clearTimeout(srvTimer);
  let status;
  try { status = await api('/api/llama'); } catch (error) { toast(error.message, 'err'); return; }
  if (session !== serverSession || S.view !== 'server') return;
  S.llama = status;
  await loadModels();
  if (session !== serverSession || S.view !== 'server') return;
  drawServerStatus(); drawServerForm(); drawModels(); pollHf(); loadEngines(true);
  serverPage.log = ''; serverPage.logCount = ''; logNext = 0;

  async function refresh() {
    if (session !== serverSession || S.view !== 'server') return;
    await pollLog(session);
    try {
      const next = await api('/api/llama');
      if (session !== serverSession || S.view !== 'server') return;
      const changed = next.state !== S.llama.state || next.running !== S.llama.running;
      S.llama = next;
      if (changed) { drawServerStatus(); drawModels(); }
    } catch { /* tenta no próximo ciclo */ }
    if (session === serverSession && S.view === 'server') srvTimer = setTimeout(refresh, 1000);
  }

  await refresh();
}

function serverAction(id, label, icon, run, extra) {
  return { id, label, icon: icon ? svg(icon) : '', run, ...extra };
}

/* ------------------------------------------------------------ lista de modelos */
function drawModels() {
  if (!serverPage) return;
  const { models, active, found } = S.models;
  const activeStatus = S.llama?.state === 'ready' ? L('carregado') : S.llama?.state?.includes('loading') ? L('carregando') : L('ativo');
  const items = models.map((model) => {
    const on = model.id === active;
    const used = S.convs.filter((conv) => conv.modelId === model.id).length;
    const remote = String(model.model || '').startsWith('remote:');
    return {
      id: 'model-' + model.id, title: model.name, path: model.model, class: on ? 'on' : '', active: on ? activeStatus : '',
      icon: svg('cpu' in ICONS ? 'cpu' : 'server'),
      description: [
        L('contexto {0}', fmtK(model.context)), model.cpuMoe ? L('{0} camadas MoE na CPU', model.cpuMoe) : '',
        model.threads ? L('{0} threads', model.threads) : '', used ? L('{0} conversa{1}', used, used > 1 ? 's' : '') : '',
      ].filter(Boolean).join(' · '),
      actions: [
        !on && serverAction('load', L('Carregar'), 'play', () => loadServerModel(model.id), { class: 'btn sm' }),
        !remote && serverAction('bench', L('Otimizar'), 'zap', () => openBench(model), {
          class: 'btn sm ghost', title: L('Mede algumas configurações no seu PC e grava a mais rápida neste modelo'),
        }),
        !remote && serverAction('edit', L('Editar'), 'edit', () => editModel(model), { class: 'icon-btn sm', iconOnly: true }),
        !on && !remote && serverAction('remove', L('Remover'), 'trash', () => removeServerModel(model), {
          class: 'icon-btn sm', iconOnly: true, title: L('Remover da lista'),
        }),
      ].filter(Boolean),
    };
  });
  serverPage.models = {
    items: [...items, ...S.hfJobs.map(serverDownloadRow)],
    found: (found || []).slice(0, 12).map(({ path, name, size }) => ({ path, title: name, size: fmtBytes(size) })),
  };
}

async function loadServerModel(id) {
  try { await activateModel(id); } catch (error) { toast(error.message, 'err'); }
}

async function removeServerModel(model) {
  if (!(await confirmBox(L('Tirar "{0}" da lista? O arquivo não é apagado.', model.name), L('Remover'), true))) return;
  try { await saveModels(S.models.models.filter((item) => item.id !== model.id)); }
  catch (error) { toast(error.message, 'err'); }
}

/* ------------------------------------------------------------ argumentos do llama-server */
// Opções conhecidas do llama-server, com explicação. O que não estiver aqui vai para "Outros".
const ARG_GROUPS = [
  ['gpu', L('Desempenho e memória'), 'cpu'],
  ['think', L('Raciocínio e formato'), 'brain'],
  ['sample', L('Amostragem (criatividade)'), 'sparkles'],
  ['vision', L('Visão'), 'eye'],
];
const ARG_DEFS = [
  { k: 'ngl', f: ['-ngl', '--gpu-layers', '--n-gpu-layers'], g: 'gpu', t: 'num', min: 0, max: 99, def: 99, l: L('Camadas na GPU'), d: L('Quantas camadas do modelo vão para a placa de vídeo. 99 = todas (mais rápido, se couber na VRAM).') },
  { k: 'fa', f: ['-fa', '--flash-attn'], g: 'gpu', t: 'sel', o: ['on', 'off', 'auto'], l: L('Flash attention'), d: L('Atenção otimizada: menos memória e mais velocidade. Deixe ligada se a placa suportar.') },
  { k: 'ctk', f: ['-ctk', '--cache-type-k'], g: 'gpu', t: 'sel', o: ['f16', 'q8_0', 'q4_0', 'q5_0', 'q5_1', 'q4_1', 'bf16', 'f32'], l: L('Cache K'), d: L('Precisão da memória do contexto (chaves). q8_0 usa metade da memória de f16 quase sem perda.') },
  { k: 'ctv', f: ['-ctv', '--cache-type-v'], g: 'gpu', t: 'sel', o: ['f16', 'q8_0', 'q4_0', 'q5_0', 'q5_1', 'q4_1', 'bf16', 'f32'], l: L('Cache V'), d: L('Precisão da memória do contexto (valores). Com q8_0/q4_0 é preciso flash attention ligada.') },
  { k: 'b', f: ['-b', '--batch-size'], g: 'gpu', t: 'num', opts: [64, 128, 256, 512, 1024, 2048, 4096, 8192], def: 2048, l: L('Lote (batch)'), d: L('Tokens processados por vez ao ler o prompt. Maior = leitura mais rápida, mais memória. Padrão 2048.') },
  { k: 'ub', f: ['-ub', '--ubatch-size'], g: 'gpu', t: 'num', opts: [32, 64, 128, 256, 512, 1024, 2048, 4096], def: 512, l: L('Microlote (ubatch)'), d: L('Pedaço físico do lote. 512 é um bom valor; maior pode acelerar em GPUs grandes.') },
  { k: 'np', f: ['-np', '--parallel'], g: 'gpu', t: 'num', min: 1, max: 8, def: 1, l: L('Conversas em paralelo'), d: L('Quantas respostas o servidor gera ao mesmo tempo (slots). Cada uma divide o contexto, a não ser com contexto unificado.') },
  { k: 'kvu', f: ['--kv-unified', '-kvu'], g: 'gpu', t: 'bool', l: L('Contexto unificado'), d: L('Os slots paralelos compartilham o mesmo contexto em vez de dividi-lo. Recomendado com mais de 1 em paralelo.') },
  { k: 'ckpt', f: ['--ctx-checkpoints'], g: 'gpu', t: 'num', min: 0, max: 64, def: 8, l: L('Checkpoints de contexto'), d: L('Pontos salvos do contexto para reaproveitar o prompt entre mensagens em modelos híbridos/SWA. Mais = menos reprocessamento, mais RAM.') },
  { k: 'creuse', f: ['--cache-reuse'], g: 'gpu', t: 'num', opts: [0, 64, 128, 256, 512, 1024], def: 0, l: L('Reaproveitar cache (cache-reuse)'), d: L('Reaproveita pedaços do cache quando o começo do prompt muda (compactação, ferramenta carregada). 256 acelera bastante conversas longas; 0 desliga.') },
  { k: 'mlock', f: ['--mlock'], g: 'gpu', t: 'bool', l: L('Travar na RAM (mlock)'), d: L('Impede o sistema de mandar o modelo para o disco. Use só se sobrar RAM.') },
  { k: 'nommap', f: ['--no-mmap'], g: 'gpu', t: 'bool', l: L('Não mapear o arquivo (no-mmap)'), d: L('Carrega o modelo inteiro na memória em vez de ler do disco sob demanda. Carrega mais devagar, pode rodar mais estável.') },
  { k: 'jinja', f: ['--jinja'], g: 'think', t: 'bool', l: L('Template Jinja'), d: L('Usa o template de chat do próprio modelo. Necessário para ferramentas (tool calling). Deixe ligado.') },
  { k: 'rbudget', f: ['--reasoning-budget'], g: 'think', t: 'num', opts: [-1, 0, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768], def: -1, fmt: (v) => (v == -1 ? L('sem limite') : v == 0 ? 'desligado' : v), l: L('Limite de raciocínio (tokens)'), d: L('Quantos tokens o modelo pode pensar antes de responder. -1 = sem limite, 0 = sem raciocínio.') },
  { k: 'rmsg', f: ['--reasoning-budget-message'], g: 'think', t: 'text', l: L('Mensagem ao estourar o limite'), d: L('Texto inserido quando o raciocínio atinge o limite, para o modelo partir para a resposta.') },
  { k: 'tkw', f: ['--chat-template-kwargs'], g: 'think', t: 'text', l: L('Parâmetros do template (JSON)'), d: L('Opções passadas ao template de chat. Ex.: {"enable_thinking":true} liga o raciocínio nos Qwen3.5 pequenos, que vêm com ele desligado.') },
  { k: 'rformat', f: ['--reasoning-format'], g: 'think', t: 'sel', o: ['auto', 'deepseek', 'none'], l: L('Formato do raciocínio'), d: L('Como separar o pensamento da resposta. auto funciona para a maioria.') },
  { k: 'temp', f: ['--temp', '--temperature'], g: 'sample', t: 'num', min: 0, max: 2, def: 0.8, step: 0.05, l: L('Temperatura'), d: L('Criatividade. Baixa (0,2-0,6) = mais preciso e repetível; alta (0,8+) = mais variado.') },
  { k: 'topk', f: ['--top-k'], g: 'sample', t: 'num', min: 0, max: 100, def: 40, l: 'Top-K', d: L('Considera só os K tokens mais prováveis. 20-40 é comum; 0 desliga.') },
  { k: 'topp', f: ['--top-p'], g: 'sample', t: 'num', min: 0, max: 1, step: 0.01, def: 0.95, step: 0.05, l: 'Top-P', d: L('Considera os tokens até somar essa probabilidade. 0,9-0,95 é comum; 1 desliga.') },
  { k: 'minp', f: ['--min-p'], g: 'sample', t: 'num', min: 0, max: 1, def: 0.05, step: 0.01, l: 'Min-P', d: L('Descarta tokens muito menos prováveis que o melhor. 0,05 é um bom valor; 0 desliga.') },
  { k: 'rpen', f: ['--repeat-penalty'], g: 'sample', t: 'num', min: 0.8, max: 2, step: 0.01, def: 1, step: 0.05, l: L('Penalidade de repetição'), d: L('Evita repetir texto. 1,0 = desligada (recomendado para modelos novos).') },
  { k: 'ppen', f: ['--presence-penalty'], g: 'sample', t: 'num', min: 0, max: 2, def: 0, step: 0.1, l: L('Penalidade de presença'), d: L('Incentiva assuntos novos. 0 = desligada; alguns modelos recomendam 1,5.') },
  { k: 'mmproj', f: ['--mmproj', '-mm'], g: 'vision', t: 'file', l: L('Projetor de visão (mmproj)'), d: L('Arquivo mmproj-*.gguf que permite ao modelo ver imagens. Vem no mesmo repositório do modelo.') },
];

function splitArgs(str) {
  const out = []; const re = /"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g; let m;
  while ((m = re.exec(str || ''))) out.push(m[1] !== undefined ? m[1].replace(/\\"/g, '"') : m[2] !== undefined ? m[2] : m[3]);
  return out;
}
const quoteArg = (v) => (/[\s"]/.test(v) || v === '' ? '"' + v.replace(/"/g, '\\"') + '"' : v);

function parseServerArgs(str) {
  const toks = splitArgs(str); const vals = {}; const rest = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const eq = t.startsWith('--') && t.includes('=') ? t.indexOf('=') : -1;
    const flag = eq > 0 ? t.slice(0, eq) : t;
    const def = ARG_DEFS.find((d) => d.f.includes(flag));
    if (!def) {
      rest.push(t);
      // valor da opção desconhecida vai junto
      if (t.startsWith('-') && eq < 0 && toks[i + 1] !== undefined && !/^-[a-zA-Z-]/.test(toks[i + 1])) rest.push(toks[++i]);
      continue;
    }
    if (def.t === 'bool') { vals[def.k] = true; continue; }
    vals[def.k] = eq > 0 ? t.slice(eq + 1) : (toks[++i] ?? '');
  }
  return { vals, rest };
}

function buildArgs(vals, restStr) {
  const parts = [];
  for (const d of ARG_DEFS) {
    const v = vals[d.k];
    if (d.t === 'bool') { if (v) parts.push(d.f[0]); continue; }
    if (v === undefined || v === null || String(v).trim() === '') continue;
    parts.push(d.f[0], quoteArg(String(v).trim()));
  }
  const rest = (restStr || '').trim();
  return [parts.join(' '), rest].filter(Boolean).join(' ');
}

/**
 * Controle deslizante com limites. Sem valor = "padrão" do llama-server (apagado);
 * mexer define o valor, e o x volta ao padrão. opts = lista de valores permitidos.
 */
function slider(d, value, { optional = true } = {}) {
  const opts = d.opts;
  const min = opts ? 0 : d.min; const max = opts ? opts.length - 1 : d.max;
  const step = opts ? 1 : (d.step || (Number.isInteger(d.min) && Number.isInteger(d.max) && d.max > 4 ? 1 : 0.05));
  const toPos = (v) => {
    if (!opts) return Math.min(max, Math.max(min, Number(v)));
    const n = Number(v); let best = 0;
    opts.forEach((o, i) => { if (Math.abs(o - n) < Math.abs(opts[best] - n)) best = i; });
    return best;
  };
  const decimals = String(step).split('.')[1]?.length || 0;
  const fromPos = (p) => (opts ? opts[p] : Number((Math.round(Number(p) / step) * step).toFixed(decimals)));
  const show = (v) => (d.fmt ? d.fmt(v) : decimals ? Number(v).toFixed(decimals).replace('.', ',') : Number(v).toLocaleString(LOCALE));
  let set = value !== undefined && value !== null && String(value).trim() !== '' && !isNaN(Number(String(value).replace(',', '.')));
  const start = set ? Number(String(value).replace(',', '.')) : (d.def ?? (opts ? opts[0] : min));
  const range = h('input', { type: 'range', min, max, step, value: toPos(start) });
  const out = h('output.sld-v');
  const reset = optional ? h('button.sld-x', { type: 'button', title: L('Voltar ao padrão do llama-server'), 'aria-label': L('Voltar ao padrão'), html: svg('x') }) : null;
  const el = h('div.sld', null, range, out, reset);
  const paint = () => {
    const pct = (Number(range.value) - min) / (max - min || 1) * 100;
    range.style.setProperty('--p', pct + '%');
    el.classList.toggle('unset', !set);
    out.textContent = set ? show(fromPos(Number(range.value))) : L('padrão');
    out.title = set ? '' : L('Não definido: o llama-server usa o próprio padrão{0}', d.def !== undefined ? ' (' + show(d.def) + ')' : '');
  };
  range.addEventListener('input', () => { set = true; paint(); });
  reset?.addEventListener('click', () => { set = false; range.value = toPos(d.def ?? min); paint(); });
  paint();
  return { el, get: () => (set ? String(fromPos(Number(range.value))) : ''), set: (v) => { set = true; range.value = toPos(v); paint(); } };
}

/** Editor visual dos argumentos extras, com troca para texto. */
function argsEditor(initial) {
  let raw = initial || '';
  let mode = 'form';
  const box = h('div.args-ed');
  const seg = h('div.seg.sm', null,
    h('button', { type: 'button', onclick: () => setMode('form') }, L('Opções')),
    h('button', { type: 'button', onclick: () => setMode('text') }, L('Texto')));
  const ta = h('textarea.textarea.mono', { rows: 4 });
  const form = h('div.args-form');
  let read = () => raw;

  const drawForm = () => {
    const { vals, rest } = parseServerArgs(raw);
    form.innerHTML = '';
    const getters = [];
    for (const [g, title, icon] of ARG_GROUPS) {
      const defs = ARG_DEFS.filter((d) => d.g === g);
      const setCount = defs.filter((d) => vals[d.k] !== undefined && vals[d.k] !== false).length;
      const body = h('div.args-grid');
      for (const d of defs) {
        let input; const v = vals[d.k];
        if (d.t === 'bool') {
          input = h('input', { type: 'checkbox', checked: !!v });
          getters.push(() => [d.k, input.checked]);
          body.append(h('label.arg.arg-bool', { title: d.d }, h('span.switch.sm', null, input, h('span')), h('span.arg-main', null, h('span.arg-l', null, d.l), h('span.arg-d', null, d.d))));
          continue;
        }
        if (d.t === 'sel') {
          input = h('select.select', null, h('option', { value: '' }, L('padrão')), ...[...new Set([...(v && !d.o.includes(v) ? [v] : []), ...d.o])].map((o) => h('option', { value: o }, o)));
          input.value = v ?? '';
        } else if (d.t === 'file') {
          input = h('input.input.mono', { value: v ?? '', placeholder: 'nenhum' });
        } else if (d.t === 'num' && (d.opts || d.max !== undefined)) {
          const sl = slider(d, v);
          input = sl.el;
          getters.push(() => [d.k, sl.get()]);
        } else {
          input = h('input.input' + (d.t === 'num' ? '.mono' : ''), { value: v ?? '', placeholder: L('padrão'), inputmode: d.t === 'num' ? 'decimal' : undefined });
        }
        if (!input.classList.contains('sld')) getters.push(() => [d.k, input.value.trim().replace(/,/g, d.t === 'num' ? '.' : ',')]);
        const pick = d.t === 'file' ? h('button.btn.sm', { type: 'button', onclick: async () => {
          const p = await pickPath({ title: L('Escolher o mmproj (.gguf)'), mode: 'file', start: input.value ? input.value.replace(/[\\/][^\\/]*$/, '') : S.info.home });
          if (p) input.value = p;
        } }, L('Procurar')) : null;
        body.append(h('div.arg' + (d.t === 'file' || d.t === 'text' ? '.wide' : ''), null,
          h('label.arg-l', { title: d.d }, d.l, h('span.arg-help', { title: d.d, html: svg('info' in ICONS ? 'info' : 'alert') })),
          pick ? h('div.inline', null, input, pick) : input,
          h('span.arg-d', null, d.d)));
      }
      const det = h('details.args-sec', { open: setCount > 0 || g === 'gpu' }, h('summary', null, ic('chev'), ic(icon in ICONS ? icon : 'gear'), h('span', null, title), setCount ? h('span.tag', null, L('{0} definida{1}', setCount, setCount > 1 ? 's' : '')) : null), body);
      form.append(det);
    }
    const restIn = h('textarea.textarea.mono', { rows: 2, value: rest.map(quoteArg).join(' '), placeholder: L('Outras opções do llama-server, como no terminal') });
    form.append(h('div.args-sec.rest', null, h('div.arg-l', null, L('Outros argumentos')), restIn, h('span.arg-d', null, L('Opções que não estão acima ficam aqui, sem mudança. Lista completa: llama-server --help.'))));
    read = () => buildArgs(Object.fromEntries(getters.map((g) => g())), restIn.value);
  };
  const setMode = (m) => {
    raw = mode === 'form' ? read() : ta.value;
    mode = m;
    seg.children[0].classList.toggle('on', m === 'form');
    seg.children[1].classList.toggle('on', m === 'text');
    if (m === 'form') { drawForm(); form.hidden = false; ta.hidden = true; }
    else { ta.value = raw; form.hidden = true; ta.hidden = false; }
  };
  box.append(h('div.args-top', null, h('span.arg-l', null, L('Argumentos do llama-server')), h('span.spacer'), seg), form, ta);
  setMode('form');
  return { el: box, get: () => (mode === 'form' ? read() : ta.value).trim() };
}

/* ------------------------------------------------------------ motores do llama.cpp */
S.engines = null;
let engTimer = 0;

async function loadEngines(check = true) {
  try { S.engines = await api('/api/engines' + (check ? '?check=1' : '')); } catch (e) { if (check) toast(e.message, 'err'); return null; }
  drawEngines();
  clearTimeout(engTimer);
  if (S.engines.jobs?.some((j) => j.status === 'downloading')) engTimer = setTimeout(() => pollEngines(), 1000);
  return S.engines;
}

async function pollEngines() {
  const before = new Map((S.engines?.jobs || []).map((j) => [j.id, j.status]));
  let r; try { r = await api('/api/engines'); } catch { return; }
  S.engines = { ...S.engines, ...r, available: S.engines?.available, suggest: r.suggest };
  for (const j of r.jobs || []) if (before.get(j.id) === 'downloading' && j.status !== 'downloading') {
    if (j.status === 'done') { toast(L('Motor {0} {1} instalado e em uso', j.variant, j.tag)); try { S.llama = await api('/api/llama'); } catch { /* ok */ } if (S.view === 'server') { drawServerStatus(); drawServerForm(); } }
    else if (j.status === 'error') toast(L('Motor {0}: {1}', j.variant, j.error), 'err');
  }
  drawEngines();
  if (r.jobs?.some((j) => j.status === 'downloading')) engTimer = setTimeout(pollEngines, 1000);
}

async function installEngine(variant) {
  try { await api('/api/engines/install', { variant, activate: true }); toast(L('Baixando o motor...')); pollEngines(); }
  catch (e) { toast(e.message, 'err'); }
}

function drawEngines() {
  if (!serverPage || !S.engines) return;
  const engines = S.engines;
  const installed = engines.installed || [];
  const items = (engines.available || []).filter((item) => (item.family || 'llama') === 'llama').map((item) => {
    const mine = installed.filter((entry) => entry.id.startsWith(item.id + '-'));
    const active = mine.some((entry) => entry.active);
    const update = !!mine.length && item.tag && !mine.some((entry) => entry.id === item.id + '-' + item.tag);
    const recommended = engines.suggest === item.id;
    const job = engines.jobs?.find((entry) => entry.variant === item.id && entry.status === 'downloading');
    const basic = { id: item.id, name: item.name, label: item.label, description: item.desc, active, recommended, missing: item.missing, actions: [] };
    if (job) return { ...basic,
      progress: { percent: job.total ? Math.min(100, job.done / job.total * 100) : 0, text: L('{0} de {1}', fmtBytes(job.done), fmtBytes(job.total)) },
      actions: [serverAction('cancel', L('Cancelar'), 'x', () => cancelEngine(job.id), { class: 'icon-btn sm', iconOnly: true })],
    };
    if (item.missing) return { ...basic, note: L('Sem pacote para Windows agora') };
    if (active && !update) return { ...basic, note: L('em uso') };
    if (mine.length && !update) return { ...basic, actions: [serverAction('use', L('Usar'), 'play', () => selectEngine(mine[0].path), { class: 'btn sm' })] };
    return { ...basic, actions: [serverAction('install', update ? L('Atualizar para {0}', item.tag) : L('Instalar · {0}', fmtBytes(item.size)),
      'download', () => installEngine(item.id), { class: recommended || update ? 'btn sm primary' : 'btn sm' })] };
  });
  serverPage.engines = {
    items, error: engines.error, current: engines.current || L('nenhum'), currentIcon: svg(engines.currentExists ? 'check' : 'alert'),
    currentLabel: engines.currentExists ? engines.managed ? L('Em uso: ') : L('Em uso (fora do studio): ') : L('O llama-server configurado não existe: '),
    gpu: engines.gpus?.length ? L(' · placa: ') + engines.gpus.join(', ') : '',
    unsupported: installed.some((entry) => entry.active && entry.id.startsWith('ik-')),
    installed: installed.filter((entry) => !entry.active).map((entry) => ({
      id: entry.id,
      actions: [
        serverAction('use', L('usar'), '', () => selectEngine(entry.path), { class: 'linkish' }),
        serverAction('remove', L('remover'), '', () => removeEngine(entry.id), { class: 'linkish' }),
      ],
    })),
  };
}

async function selectEngine(path) {
  try {
    S.llama = await api('/api/engines/use', { path });
    toast(L('Motor trocado'));
    drawServerStatus();
    drawServerForm();
    await loadEngines(false);
  } catch (error) { toast(error.message, 'err'); }
}

async function removeEngine(id) {
  if (!(await confirmBox(L('Remover o motor {0}?', id), L('Remover'), true))) return;
  try {
    S.engines = { ...S.engines, ...(await api('/api/engines/remove', { id })) };
    drawEngines();
  } catch (error) { toast(error.message, 'err'); }
}

async function cancelEngine(id) {
  try { await api('/api/engines/cancel', { id }); await loadEngines(false); }
  catch (error) { toast(error.message, 'err'); }
}

/* ------------------------------------------------------------ primeira abertura: guia */
async function maybeOnboard(force = false) {
  if (S.info.cloud) {
    if (force) openSettings('api');
    drawChatReadiness();
    return;
  }
  if (!force && store.get('onboarded', false)) return;
  if (!force && ['ok', 'loading'].includes(S.health.status)) { store.set('onboarded', true); return; }
  openOnboarding();
}

const STARTER_REPO = 'unsloth/Qwen3.5-4B-GGUF';
let localSetup;
let onboardingOpen = false;
const setupPause = () => new Promise((resolve) => setTimeout(resolve, 1000));

function initOnboarding() { localSetup = window.StudioChat.createOnboardingState(); }

function reportSetup(text) { localSetup.status = text; }

async function waitSetupDownload(url, id, label) {
  for (;;) {
    const job = (await api(url)).jobs.find((j) => j.id === id);
    if (job?.status === 'done') return job;
    if (job?.status !== 'downloading') throw new Error(job?.error || L('O download foi interrompido. Tente novamente.'));
    reportSetup(job.total ? `${label} · ${Math.min(100, Math.floor(job.done / job.total * 100))}%` : label);
    await setupPause();
  }
}

async function prepareLocalChat() {
  let server = await api('/api/llama');
  if (!['ready', 'external', 'loading', 'external-loading'].includes(server.state)) {
    reportSetup(L('Preparando o motor…'));
    const engines = await api('/api/engines');
    if (!engines.currentExists) {
      let job = engines.jobs.find((j) => j.status === 'downloading');
      if (!job) {
        const installed = engines.installed.find((e) => e.id.startsWith(engines.suggest + '-'))
          || engines.installed.find((e) => e.id.startsWith('cpu-'));
        if (installed) await api('/api/engines/use', { path: installed.path });
        else {
          const catalog = await api('/api/engines?check=1');
          if (catalog.error) throw new Error(catalog.error);
          const available = catalog.available.filter((a) => !a.missing);
          const choice = available.find((a) => a.id === catalog.suggest) || available.find((a) => a.id === 'cpu') || available[0];
          if (!choice) throw new Error(L('Nenhum motor compatível foi encontrado.'));
          job = (await api('/api/engines/install', { variant: choice.id, activate: false })).find((j) => j.variant === choice.id);
          if (!job) throw new Error(L('O download foi interrompido. Tente novamente.'));
        }
      }
      if (job) {
        const done = await waitSetupDownload('/api/engines', job.id, L('Baixando o motor…'));
        const engine = (await api('/api/engines')).installed.find((e) => e.id === `${done.variant}-${done.tag}`);
        if (!engine) throw new Error(L('O motor baixado não foi encontrado.'));
        if (!engine.active) await api('/api/engines/use', { path: engine.path });
      }
    }
    await loadModels();
    const chosen = convModel(cur());
    let id = chosen && !chosen.model.startsWith('remote:') ? chosen.id : S.models.models.find((m) => !m.model.startsWith('remote:'))?.id;
    if (!id && (!server.config?.Model || server.config.Model.startsWith('remote:'))) {
      reportSetup(L('Preparando o modelo…'));
      const { files } = await api('/api/hf/files?repo=' + encodeURIComponent(STARTER_REPO));
      const file = files.find((f) => f.quant === 'Q4_K_M') || files.find((f) => /^Q4/.test(f.quant));
      if (!file) throw new Error(L('O modelo recomendado não está disponível. Escolha outro modelo.'));
      const { jobs } = await api('/api/hf/downloads');
      const pending = jobs.find((j) => j.repo === STARTER_REPO && j.name === file.name && j.status === 'downloading');
      const job = pending || await api('/api/hf/download', { repo: STARTER_REPO, name: file.name, parts: file.parts, size: file.size });
      id = (await waitSetupDownload('/api/hf/downloads', job.id, L('Baixando o modelo…'))).profile;
      if (!id) throw new Error(L('O modelo baixado não foi encontrado.'));
    }
    reportSetup(L('Iniciando o modelo…'));
    if (id) { await loadModels(); await activateModel(id, true); }
    else S.llama = noteLlama(await api('/api/llama/start', {}));
    server = await api('/api/llama');
  }

  reportSetup(L('Verificando se o modelo responde…'));
  for (let attempt = 0; attempt < 180; attempt++) {
    if (['ready', 'external'].includes(server.state)) {
      await checkHealth();
      if (S.health.status === 'ok') return;
    }
    if (server.state === 'stopped' && attempt > 2) throw new Error(L('O modelo parou antes de ficar pronto. Verifique o servidor ou tente outra vez.'));
    await setupPause();
    server = await api('/api/llama');
  }
  throw new Error(L('O modelo ainda está carregando. Tente verificar novamente.'));
}

function openOnboarding() {
  if (onboardingOpen) return;
  onboardingOpen = true;
  localSetup.ready = S.health.status === 'ok';
  const title = L('Boas-vindas ao Llama Studio');
  modal({
    title, wide: true,
    mountContent: (element, close) => window.StudioChat.mountOnboarding(element, {
      state: localSetup, language: LANG, icons: { globe: svg('globe'), close: svg('x') },
      labels: {
        title, close: L('Fechar'),
        lead: L('O Studio pode instalar e verificar um modelo de texto para conversar no seu computador. Isso pode baixar alguns GB.'),
        details: L('Detalhes do erro'), manual: L('Configurar manualmente'),
        openServer: L('Abrir motores e modelos'), searchModels: L('Procurar outro modelo'),
        later: L('Configurar depois'), openChat: L('Abrir chat'), retry: L('Tentar novamente'),
        prepare: L('Preparar o chat'), ready: L('Modelo pronto para conversar.'),
        failure: L('Não foi possível preparar o chat. Verifique a conexão ou tente a configuração manual.'),
      },
      actions: {
        close, setLanguage: (lang) => { if (lang !== LANG) setLang(lang); },
        openServer: () => { close(); setView('server'); },
        searchModels: () => openHf(),
        prepare: () => {
          if (localSetup.busy) return;
          if (localSetup.ready) { close(); focusEditor(); return; }
          startLocalSetup();
        },
      },
    }),
    onClose: () => {
      onboardingOpen = false;
      store.set('onboarded', true);
    },
  });
}

async function startLocalSetup() {
  Object.assign(localSetup, { busy: true, error: '', status: L('Preparando o chat…') });
  try {
    await prepareLocalChat();
  } catch (error) {
    localSetup.error = error.message || String(error);
  } finally {
    Object.assign(localSetup, { busy: false, status: '', ready: S.health.status === 'ok' });
    drawChatReadiness();
  }
}

/* ------------------------------------------------------------ Hugging Face */
S.hfJobs = [];
let hfTimer = 0;

function serverDownloadRow(job) {
  const progress = job.total ? Math.min(100, job.done / job.total * 100) : 0;
  const eta = job.rate > 0 && job.total > job.done ? Math.round((job.total - job.done) / job.rate) : 0;
  const remaining = eta > 3600 ? L('{0} h {1} min', Math.floor(eta / 3600), Math.round(eta % 3600 / 60))
    : eta > 60 ? L('{0} min', Math.round(eta / 60)) : eta ? L('{0} s', eta) : '';
  const description = job.status === 'downloading'
    ? L('{0} de {1} · {2}{3}', fmtBytes(job.done), fmtBytes(job.total), job.rate ? fmtBytes(job.rate) + '/s' : 'conectando...',
      remaining ? L(' · falta ') + remaining : '')
    : job.status === 'done' ? L('Baixado e adicionado à lista')
      : job.status === 'canceled' ? L('Cancelado (o que já baixou fica guardado para continuar depois)') : (job.error || L('Erro'));
  return {
    id: 'download-' + job.id, title: job.name, repo: job.repo, class: ['dl', job.status], description,
    progress: job.status === 'downloading' ? progress : null,
    icon: svg(job.status === 'done' ? 'check' : job.status === 'error' ? 'alert' : 'download'),
    actions: [
      ['error', 'canceled'].includes(job.status) && serverAction('resume', L('Continuar'), 'refresh', () => hfDownload(job.repo, { name: job.name, parts: job.parts }), { class: 'btn sm' }),
      job.status === 'done' && job.profile && serverAction('load', L('Carregar'), 'play', () => loadServerModel(job.profile), { class: 'btn sm' }),
      serverAction('cancel', job.status === 'downloading' ? L('Cancelar') : L('Tirar da lista'), 'x', () => cancelServerDownload(job.id), {
        class: 'icon-btn sm', iconOnly: true,
      }),
    ].filter(Boolean),
  };
}

async function cancelServerDownload(id) {
  try { S.hfJobs = (await api('/api/hf/cancel', { id })).jobs || []; }
  catch (error) { toast(error.message, 'err'); }
  drawModels();
}

async function pollHf() {
  clearTimeout(hfTimer);
  let r; try { r = await api('/api/hf/downloads'); } catch { return; }
  const before = new Map(S.hfJobs.map((j) => [j.id, j.status]));
  S.hfJobs = r.jobs || [];
  for (const j of S.hfJobs) if (before.get(j.id) === 'downloading' && j.status !== 'downloading') {
    if (j.status === 'done') { toast(L('{0} baixado', j.name)); loadModels(); }
    else if (j.status === 'error') toast(`${j.name}: ${j.error}`, 'err');
  }
  if (S.view === 'server') drawModels();
  if (S.hfJobs.some((j) => j.status === 'downloading')) hfTimer = setTimeout(pollHf, 1000);
}

async function hfDownload(repo, f, mmproj) {
  try {
    await api('/api/hf/download', { repo, name: f.name, parts: f.parts, mmproj: mmproj?.path || '', size: (f.size || 0) + (mmproj?.size || 0) });
    toast(L('Baixando {0}...', f.name));
    if (S.view !== 'server') setView('server');
    pollHf();
  } catch (e) { toast(e.message, 'err'); }
}

function openHf(initial = '') {
  let timer = 0; let seq = 0;
  const q = h('input.input', { placeholder: L('Buscar modelos GGUF (ex.: qwen3 coder, gemma 3, llama 3.1 8b)'), autofocus: true, value: initial });
  const list = h('div.hf-list');
  const back = h('button.btn.ghost.sm', { hidden: true, onclick: () => { back.hidden = true; q.parentElement.hidden = false; run(); } }, ic('chev'), L('Voltar à busca'));
  back.querySelector('svg').style.transform = 'rotate(180deg)';
  const tokenBox = h('details.hf-token', null, h('summary', null, L('Token do Hugging Face (só para modelos restritos)')));
  api('/api/hf').then((i) => {
    const t = h('input.input.mono', { type: 'password', placeholder: i.hasToken ? L('Token salvo (digite para trocar)') : 'hf_...' });
    tokenBox.append(h('div.inline', null, t, h('button.btn', { onclick: async () => { await api('/api/hf', { token: t.value }); t.value = ''; toast(L('Token salvo')); } }, L('Salvar'))),
      h('small.muted', null, L('Os modelos são salvos em {0}', i.dir)));
  }).catch(() => {});
  const run = async () => {
    const my = ++seq;
    list.innerHTML = ''; list.append(h('div.hf-empty', null, h('span', { html: svg('loader', 'spin'), style: { display: 'grid' } }), 'Buscando...'));
    let r; try { r = await api('/api/hf/search?q=' + encodeURIComponent(q.value.trim())); } catch (e) { if (my === seq) { list.innerHTML = ''; list.append(h('div.hf-empty.err', null, e.message)); } return; }
    if (my !== seq) return;
    list.innerHTML = '';
    if (!r.models.length) { list.append(h('div.hf-empty', null, L('Nada encontrado.'))); return; }
    for (const m of r.models) {
      const [owner, name] = m.id.split('/');
      list.append(h('button.hf-repo', { onclick: () => openRepo(m.id) },
        h('div.hf-r-main', null, h('div.hf-r-name', null, name || m.id), h('div.hf-r-owner', null, owner)),
        h('span.hf-r-stat', { title: L('Downloads') }, ic('download'), fmtNum(m.downloads)),
        h('span.hf-r-stat', { title: L('Curtidas') }, ic('heart' in ICONS ? 'heart' : 'sparkles'), fmtNum(m.likes)),
        h('span', { html: svg('chev'), style: { display: 'grid', color: 'var(--muted)' } })));
    }
  };
  const openRepo = async (repo) => {
    ++seq; back.hidden = false; q.parentElement.hidden = true;
    list.innerHTML = ''; list.append(h('div.hf-empty', null, h('span', { html: svg('loader', 'spin'), style: { display: 'grid' } }), L('Lendo os arquivos...')));
    let r; try { r = await api('/api/hf/files?repo=' + encodeURIComponent(repo)); } catch (e) { list.innerHTML = ''; list.append(h('div.hf-empty.err', null, e.message)); return; }
    list.innerHTML = '';
    list.append(h('div.hf-head', null, h('b', null, repo), h('a.bin-link', { href: 'https://huggingface.co/' + repo, target: '_blank', rel: 'noopener' }, ic('external'), L('página'))));
    let mm = null;
    if (r.mmproj.length) {
      const pick = r.mmproj.find((x) => /F16/i.test(x.quant)) || r.mmproj[0];
      const cb = h('input', { type: 'checkbox', checked: true, onchange: () => { mm = cb.checked ? pick : null; } });
      mm = pick;
      list.append(h('label.hf-mm', null, cb, h('span', null, L('Incluir o projetor de visão ({0}, {1}) para o modelo ver imagens', pick.path.split('/').pop(), fmtBytes(pick.size)))));
    }
    if (!r.files.length) list.append(h('div.hf-empty', null, L('Este repositório não tem arquivos .gguf.')));
    const rec = r.files.find((f) => f.quant === 'Q4_K_M') || r.files.find((f) => /^Q4/.test(f.quant));
    for (const f of r.files) {
      list.append(h('div.hf-file', null,
        h('span.hf-q', null, f.quant || '?'),
        h('div.hf-f-main', null, h('div.hf-f-name', null, f.name, f === rec ? h('span.tag.ok', null, L('bom equilíbrio')) : null),
          h('div.hf-f-sub', null, fmtBytes(f.size), f.parts.length > 1 ? L(' · {0} partes', f.parts.length) : '')),
        h('button.btn.sm' + (f === rec ? '.primary' : ''), { onclick: () => { md.close(); hfDownload(repo, f, mm); } }, ic('download'), L('Baixar'))));
    }
  };
  q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 350); });
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(timer); run(); } });
  const md = modal({ title: L('Modelos do Hugging Face'), wide: true, body: [h('div.hf-search', null, h('span', { html: svg('search'), style: { display: 'grid' } }), q), back, list, tokenBox], foot: [h('button.btn', { onclick: () => md.close() }, L('Fechar'))] });
  setTimeout(() => q.focus(), 50);
  if (/^[\w.-]+\/[\w.-]+$/.test(initial)) openRepo(initial); else run();
}

function fmtNum(n) { return n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' mi' : n >= 1000 ? Math.round(n / 1000) + ' mil' : String(n); }

/* ------------------------------------------------------------ otimizar para o PC (llama-bench) */
function openBench(m) {
  const body = h('div.bench');
  let timer = 0; let started = false;
  const fmt = (x) => (x ? x.toFixed(1).replace('.', ',') : '–');
  const draw = (st) => {
    body.innerHTML = '';
    if (!started && !st?.running) {
      body.append(h('p', null, L('Mede a velocidade de {0} no seu computador com algumas combinações de microlote (ubatch) e threads, e grava a mais rápida neste modelo.', m.name)),
        h('ul.bench-notes', null, h('li', null, L('O llama-server fica parado durante o teste (alguns minutos) e volta sozinho no fim.')),
          h('li', null, L('Conta metade a velocidade de leitura do prompt e metade a de geração, que é o que mais pesa num agente.'))));
      return;
    }
    if (st.error) body.append(h('div.eng-err', null, ic('alert'), st.error));
    if (st.running) {
      const pct = st.total ? st.done / st.total * 100 : 0;
      body.append(h('div.bench-prog', null, h('span', { html: svg('loader', 'spin') }), h('span', null, L('Medindo... {0} de {1}', st.done, st.total))), h('div.dl-bar', null, h('i', { style: { width: pct + '%' } })));
    }
    const r = st.result;
    if (r) {
      const gain = (a, b) => (a && b ? ` (${a >= b ? '+' : ''}${Math.round((a / b - 1) * 100)}%)` : '');
      body.append(h('div.bench-win', null, ic('check'), h('div', null, h('b', null, L('Gravado: ubatch {0}, {1} threads', r.ub, r.threads)),
        h('div', null, L('Leitura do prompt {0} tok/s{1} · geração {2} tok/s{3}', fmt(r.pp), gain(r.pp, r.beforePp), fmt(r.tg), gain(r.tg, r.beforeTg))))));
    }
    const combos = r?.combos || [];
    const rows = combos.length ? combos : [];
    if (!rows.length && st.rows?.length) {
      const map = new Map();
      for (const x of st.rows) { const k = x.ub + '|' + x.t; const o = map.get(k) || { ub: x.ub, t: x.t }; if (x.pp) o.pp = x.ts; else o.tg = x.ts; map.set(k, o); }
      rows.push(...map.values());
    }
    if (rows.length) {
      const best = r ? rows.find((x) => x.ub === r.ub && x.t === r.threads) : null;
      body.append(h('table.bench-t', null, h('thead', null, h('tr', null, h('th', null, 'ubatch'), h('th', null, 'threads'), h('th', null, L('leitura (tok/s)')), h('th', null, L('geração (tok/s)')))),
        h('tbody', null, rows.map((x) => h('tr' + (x === best ? '.best' : ''), null, h('td', null, String(x.ub)), h('td', null, String(x.t)), h('td', null, fmt(x.pp)), h('td', null, fmt(x.tg)))))));
    }
    if (st.log?.length && (st.running || st.error)) body.append(h('pre.bench-log', null, st.log.slice(-6).join('\n')));
  };
  const poll = async () => {
    let st; try { st = await api('/api/bench'); } catch { return; }
    draw(st);
    if (st.running) timer = setTimeout(poll, 1000);
    else { goBtn.disabled = false; goBtn.textContent = L('Medir de novo'); if (st.result) { loadModels(); try { S.llama = await api('/api/llama'); } catch { /* ok */ } } }
  };
  const goBtn = h('button.btn.primary', { onclick: async () => {
    try { started = true; goBtn.disabled = true; draw(await api('/api/bench/start', { id: m.id })); poll(); } catch (e) { toast(e.message, 'err'); goBtn.disabled = false; }
  } }, L('Começar'));
  draw(null);
  api('/api/bench').then((st) => { if (st.running) { started = true; goBtn.disabled = true; poll(); } }).catch(() => {});
  const md = modal({ title: L('Otimizar {0} para o seu PC', m.name), wide: true, body: [body],
    onClose: () => clearTimeout(timer),
    foot: [h('button.btn', { onclick: async () => { const st = await api('/api/bench').catch(() => ({})); if (st.running && await confirmBox(L('Parar a medição?'), L('Parar'), true)) await api('/api/bench/cancel', {}); md.close(); } }, L('Fechar')), goBtn] });
}

async function saveModels(list) {
  try { S.models = await api('/api/models', { models: list }); } catch (e) { toast(e.message, 'err'); return; }
  drawModels(); updatePickers();
}

function editModel(m, path) {
  const d = S.models.defaults || {};
  const base = m || { id: 'm' + Date.now().toString(36), name: path ? path.split(/[\\/]/).pop().replace(/\.gguf$/i, '').replace(/-\d{5}-of-\d{5}$/, '') : '', model: path || '', context: d.context || 32768, cpuMoe: d.cpuMoe || 0, threads: d.threads || 0, extraArgs: d.extraArgs || '' };
  const inp = (v, extra = {}) => h('input.input.mono', { value: v ?? '', ...extra });
  const name = h('input.input', { value: base.name, placeholder: L('ex.: Qwen 35B rápido') });
  const file = inp(base.model, { placeholder: L('C:\\modelos\\modelo.gguf') });
  const CTX_OPTS = [2048, 4096, 8192, 16384, 24576, 32768, 49152, 65536, 98304, 131072, 196608, 262144];
  const ctx = slider({ opts: CTX_OPTS, fmt: (v) => (v >= 1024 ? v / 1024 + 'k' : v) }, base.context || 32768, { optional: false });
  const moe = slider({ min: 0, max: 99, fmt: (v) => (v == 0 ? L('nenhuma') : v) }, base.cpuMoe || 0, { optional: false });
  const thr = slider({ min: 0, max: Math.max(4, navigator.hardwareConcurrency || 16), fmt: (v) => (v == 0 ? L('automático') : v) }, base.threads || 0, { optional: false });
  const extra = argsEditor(base.extraArgs);
  const pick = h('button.btn', { type: 'button', onclick: async () => {
    const p = await pickPath({ title: L('Escolher o modelo (.gguf)'), mode: 'file', start: file.value ? file.value.replace(/[\\/][^\\/]*$/, '') : S.info.home });
    if (p) { file.value = p; if (!name.value.trim()) name.value = p.split(/[\\/]/).pop().replace(/\.gguf$/i, ''); }
  } }, L('Procurar'));
  const field = (l, i, small) => h('div.field', null, h('label', null, l), i, small ? h('small', null, small) : null);
  const md = modal({
    title: m ? L('Editar {0}', m.name) : L('Adicionar modelo'), wide: true,
    body: [h('div.form', null,
      field(L('Nome'), name),
      h('div.field', null, h('label', null, L('Arquivo (.gguf)')), h('div.inline', null, file, pick)),
      h('div.row.sld-row', null, field(L('Contexto (tokens)'), ctx.el, L('Mais contexto = conversas mais longas, mais memória.')), field(L('Camadas MoE na CPU'), moe.el, L('Só para modelos MoE: tira camadas de especialistas da GPU.')), field(L('Threads'), thr.el, L('Núcleos da CPU usados.'))),
      extra.el)],
    foot: [h('button.btn', { onclick: () => md.close() }, L('Cancelar')), h('button.btn.primary', { onclick: async () => {
      const p = { ...base, name: name.value.trim() || L('Modelo'), model: file.value.trim().replace(/^"|"$/g, ''), context: Number(ctx.get()), cpuMoe: Number(moe.get()), threads: Number(thr.get()), extraArgs: extra.get() };
      if (!p.model) { toast(L('Escolha o arquivo do modelo.'), 'err'); return; }
      const list = S.models.models.filter((x) => x.id !== p.id);
      const at = S.models.models.findIndex((x) => x.id === p.id);
      list.splice(at < 0 ? list.length : at, 0, p);
      md.close();
      await saveModels(list);
      if (p.id === S.models.active) {
        if (S.llama?.running) {
          if (await confirmBox(L('Recarregar {0} agora para aplicar as mudanças?', p.name), L('Recarregar'))) { try { await activateModel(p.id); } catch (e) { toast(e.message, 'err'); } }
          else toast(L('Salvo. Vale na próxima vez que o modelo for carregado.'));
        } else {
          try { S.llama = await api('/api/llama/config', { config: { Model: p.model, Context: p.context, CpuMoe: p.cpuMoe, Threads: p.threads, ExtraArgs: p.extraArgs } }); } catch { /* ok */ }
        }
      }
    } }, m ? L('Salvar') : L('Adicionar'))],
  });
}

function drawServerStatus() {
  if (!serverPage || !S.llama) return;
  const server = S.llama;
  const states = {
    ready: ['ok', L('Pronto'), L('Respondendo em {0}', server.url)],
    external: ['ok', L('Rodando fora do studio'), L('Alguém já iniciou um llama-server em {0} (start.bat ou llama-gui).', server.url)],
    loading: ['busy', L('Carregando o modelo...'), L('Isso pode levar alguns minutos na primeira vez.')],
    'external-loading': ['busy', L('Carregando o modelo (fora do studio)...'), L('Um llama-server iniciado fora do studio está carregando em {0}.', server.url)],
    stopped: ['err', L('Parado'), server.config?.Model ? L('Pronto para iniciar.') : L('Escolha o modelo abaixo para poder iniciar.')],
  };
  const [dot, title, detail] = states[server.state] || ['', server.state, ''];
  serverPage.status = {
    dot, title, detail: detail + (server.pid ? L('  (PID {0})', server.pid) : ''),
    actions: [
      !server.running && server.state === 'stopped' && serverAction('start', L('Iniciar'), 'play', startLlama, { class: 'btn primary' }),
      server.running && serverAction('restart', L('Reiniciar'), 'refresh', restartServer),
      server.running && serverAction('stop', L('Parar'), 'stop', stopLlama, { class: 'btn danger' }),
      serverAction('copy', L('Copiar comando'), 'copy', async () => {
        try { await navigator.clipboard.writeText(server.command || ''); toast(L('Comando copiado')); }
        catch (error) { toast(error.message, 'err'); }
      }),
    ].filter(Boolean),
  };
  if (!nimPollTimer) updateNimStatus();
}

async function restartServer() {
  try { S.llama = await api('/api/llama/restart', {}); drawServerStatus(); toast(L('Reiniciando...')); }
  catch (error) { toast(error.message, 'err'); }
}

let nimPollTimer = 0;
async function updateNimStatus() {
  clearTimeout(nimPollTimer);
  if (S.view !== 'server') { nimPollTimer = 0; return; }
  nimPollTimer = setTimeout(updateNimStatus, 15000);
  try {
    const data = await api('/api/nim-status');
    const used = data.used || 0;
    const wait = data.wait_secs || 0;
    const max = data.max || 40;
    const percent = Math.min(100, Math.max(0, Math.round((used / max) * 100)));
    const text = wait ? L('Rate limit ativo - aguarde {0}s', wait)
      : percent >= 80 ? L('Próximo request quase no limite ({0}/{1})', used, max)
      : percent >= 50 ? L('Usando {0}/{1} requests', used, max) : L('Próximo request livre - {0}/{1} usados', used, max);
    serverPage.nim = { percent, text };
  } catch { /* ignora se API fora do ar */ }
}

function drawServerForm() {
  if (!serverPage || !S.llama) return;
  const config = S.llama.config || {};
  serverPage.fields = { exe: config.ServerExe || '', host: config.BindHost || '', port: config.Port ?? '', hip: config.HipDevices || '', auto: !!config.AutoStart };
}

async function saveServerForm(draft) {
  const config = {
    ServerExe: String(draft.exe).trim().replace(/^"|"$/g, ''), BindHost: String(draft.host).trim() || '127.0.0.1',
    Port: Math.max(0, Number.parseInt(draft.port, 10) || 0) || 1235, HipDevices: String(draft.hip).trim(), AutoStart: draft.auto,
  };
  try {
    S.llama = await api('/api/llama/config', { config });
    S.info.llamaUrl = S.llama.url; lastHealth = '';
    toast(S.llama.running ? L('Salvo. Reinicie o servidor para aplicar.') : L('Configuração salva'));
    drawServerStatus(); drawServerForm(); checkHealth(); loadEngines(false);
  } catch (error) { toast(error.message, 'err'); }
}

async function pollLog(session) {
  try {
    const data = await api('/api/llama/log?since=' + logNext);
    if (session !== serverSession || S.view !== 'server') return;
    const lines = data.lines || [];
    const skipped = data.from > logNext && logNext ? '[... linhas antigas descartadas]\n' : '';
    logNext = data.next ?? logNext;
    if (!lines.length) return;
    const combined = serverPage.log + skipped + lines.join('\n') + '\n';
    serverPage.log = combined.length > 400000 ? combined.slice(-300000) : combined;
    serverPage.logCount = L('{0} linhas', logNext);
  } catch { /* tenta no próximo ciclo */ }
}

/* ============================================================ tela de abertura */
// Etapas reconhecidas no log do llama-server e onde cada uma começa na barra (%)
const LOAD_STEPS = [
  { re: /llama_model_loader|print_info|loading model/i, pct: 5, label: L('Lendo o modelo') },
  { re: /load_tensors|offload|model buffer size/i, pct: 20, label: L('Carregando os pesos na memória e na GPU') },
  { re: /llama_context|llama_kv_cache|KV self size|kv_unified|n_ctx/i, pct: 80, label: L('Preparando o contexto') },
  { re: /warming up|warmup/i, pct: 92, label: L('Aquecendo o modelo') },
  { re: /server is listening|all slots are idle|main: model loaded/i, pct: 99, label: L('Abrindo o servidor') },
];
const splash = { on: false, step: -1, logNext: 0, timer: null, t0: 0, last: '' };

function splashFmt(ms) { const s = Math.round(ms / 1000); return s < 60 ? `${s} s` : L('{0} min {1} s', Math.floor(s / 60), String(s % 60).padStart(2, '0')); }

function showSplash() {
  if (splash.on) return;
  const l = S.llama || {};
  splash.on = true; splash.step = -1; splash.logNext = 0; splash.last = '';
  splash.t0 = l.startedAt || Date.now();
  $('#sp-model').textContent = l.config?.Model ? shortModel(l.config.Model) : L('llama-server em {0}', l.url || S.info.llamaUrl);
  $('#sp-steps').innerHTML = '';
  if (l.state !== 'external-loading') for (const st of LOAD_STEPS.slice(0, 4)) $('#sp-steps').append(h('li', null, st.label));
  $('#splash').hidden = false;
  requestAnimationFrame(() => $('#splash').classList.add('show'));
  tickSplash();
  splash.timer = setInterval(tickSplash, 700);
}

function hideSplash(done) {
  if (!splash.on) return;
  splash.on = false; clearInterval(splash.timer);
  if (done) {
    $('#sp-fill').style.width = '100%'; $('#sp-stage').textContent = L('Pronto');
    $$('#sp-steps li').forEach((li) => { li.className = 'ok'; });
  }
  setTimeout(() => { $('#splash').classList.remove('show'); setTimeout(() => { $('#splash').hidden = true; }, 350); }, done ? 450 : 0);
}

async function tickSplash() {
  let l;
  try { l = S.llama = noteLlama(await api('/api/llama')); } catch { return; }
  if (l.state === 'ready' || l.state === 'external') {
    lastHealth = ''; checkHealth();
    return hideSplash(true);
  }
  if (l.state === 'stopped') { toast(L('O llama-server parou durante a carga. Veja o log.'), 'err'); hideSplash(false); setView('server'); return; }
  // log: etapa e última linha
  if (l.running) {
    try {
      const r = await api('/api/llama/log?since=' + splash.logNext);
      splash.logNext = r.next;
      for (const line of r.lines) {
        LOAD_STEPS.forEach((st, i) => { if (i > splash.step && st.re.test(line)) splash.step = i; });
        if (line.trim()) splash.last = line.trim();
      }
    } catch { /* ok */ }
  }
  const elapsed = Date.now() - splash.t0;
  const prev = store.get('loadMs', 0);
  const stage = LOAD_STEPS[splash.step];
  const floor = stage ? stage.pct : 2;
  const ceil = LOAD_STEPS[splash.step + 1]?.pct ?? 99;
  let pct = floor;
  if (prev) pct = Math.max(floor, Math.min(ceil - 1, (elapsed / prev) * 100));
  else if (stage) pct = Math.min(ceil - 1, floor + Math.log1p(elapsed / 4000) * 6);
  const known = l.running;
  $('#splash').classList.toggle('indet', !known);
  $('#sp-fill').style.width = known ? `${Math.min(99, pct).toFixed(1)}%` : '35%';
  $('#sp-stage').textContent = known ? (stage ? stage.label + '...' : L('Iniciando o servidor...')) : L('Carregando o modelo (servidor iniciado fora do studio)...');
  $('#sp-time').textContent = splashFmt(elapsed) + (prev && known ? L(' de ~{0}', splashFmt(prev)) : '');
  $$('#sp-steps li').forEach((li, i) => { li.className = i < splash.step ? 'ok' : i === splash.step ? 'now' : ''; });
  $('#sp-log').textContent = splash.last;
}

/** Guarda quanto a última carga do modelo levou (estimativa da barra). */
function noteLlama(l) {
  if (!l) return l;
  if (l.state === 'loading' && l.running && l.startedAt) S._loadingSince = l.startedAt;
  else if (l.state === 'ready' && S._loadingSince && l.startedAt === S._loadingSince) {
    const took = Date.now() - l.startedAt;
    if (took > 3000) store.set('loadMs', took);
    S._loadingSince = 0;
  }
  return l;
}

/** Espera o modelo terminar de carregar antes de responder (sem dar erro). */
async function waitModel(conv, signal) {
  const loading = () => S.llama && ['loading', 'external-loading'].includes(S.llama.state);
  if (!loading()) return;
  conv._waitingModel = true;
  const nm = modelById(S.models.active)?.name;
  conv._waitText = nm ? L('Carregando {0}. A resposta começa sozinha.', nm) : '';
  scheduleRender();
  const t0 = Date.now();
  try {
    while (loading() && !signal.aborted && Date.now() - t0 < 20 * 60 * 1000) {
      await new Promise((r) => setTimeout(r, 1000));
      try { S.llama = noteLlama(await api('/api/llama')); } catch { /* ok */ }
    }
  } finally { conv._waitingModel = false; conv._waitText = ''; scheduleRender(); lastHealth = ''; checkHealth(); }
}

/* ============================================================ atualizações */
async function checkUpdates(force = false) {
  if (S.info.cloud) return; // na nuvem quem atualiza é a imagem da central
  try { S.update = await api('/api/update' + (force ? '?force=1' : '')); } catch { return null; }
  drawUpdateBadge();
  return S.update;
}

function drawUpdateBadge() {
  const u = S.update;
  let el = $('#update-badge');
  if (!(u && (u.uiUpdate || u.exeUpdate))) { el?.remove(); return; }
  if (!el) { el = h('button.update-badge#update-badge', { onclick: openUpdate }); $('#server-status').before(el); }
  el.innerHTML = '';
  el.append(ic('download'), h('span.ub-main', null, h('b', null, L('Versão {0} disponível', u.latest)), h('span', null, u.exeUpdate ? L('Programa e interface') : L('Interface nova'))), h('span.ub-go', null, L('Ver')));
}

function openUpdate() {
  const u = S.update; if (!u) return;
  const running = S.llama?.running;
  let m;
  const busy = (b, label) => { b.disabled = true; b.textContent = label; };
  const uiBtn = u.uiUpdate ? h('button.btn' + (u.exeUpdate ? '' : '.primary'), { onclick: async (e) => {
    busy(e.currentTarget, 'Baixando...');
    try { const r = await api('/api/update/ui', {}); toast(L('Interface {0} instalada. Recarregando...', r.version)); setTimeout(() => location.reload(), 700); }
    catch (err) { toast(err.message, 'err'); m.close(); }
  } }, u.exeUpdate ? L('Só a interface') : L('Atualizar interface')) : null;
  const exeBtn = u.exeUpdate ? h('button.btn.primary', { onclick: async (e) => {
    busy(e.currentTarget, 'Baixando...');
    try {
      await api('/api/update/exe', {});
      m.close();
      modal({ title: L('Reiniciando'), body: h('p', null, L('A versão nova está abrindo. Esta janela vai fechar sozinha.')) });
      if (!S.info.native) {
        // no navegador: espera a versão nova responder e recarrega
        const t0 = Date.now();
        const wait = async () => { try { const a = await api('/api/app'); if (a.version !== u.exe) return location.reload(); } catch { /* ainda reiniciando */ } if (Date.now() - t0 < 60000) setTimeout(wait, 1000); };
        setTimeout(wait, 2500);
      }
    } catch (err) { toast(err.message, 'err'); m.close(); }
  } }, L('Atualizar e reiniciar')) : null;
  m = modal({
    title: L('Atualização {0}', u.latest),
    body: [
      h('p.muted', { style: { marginTop: 0 } }, L('Você usa o programa {0} com a interface {1}.', u.exe, u.ui)),
      u.notes ? h('div.md.update-notes', { html: md(u.notes) }) : null,
      u.exeUpdate && running ? h('p', { style: { color: 'var(--warn)', fontSize: '13.5px' } }, L('O llama-server reinicia junto e vai recarregar o modelo.')) : null,
    ],
    foot: [h('a.btn.ghost', { href: u.url, target: '_blank', style: { marginRight: 'auto' } }, L('Ver no GitHub')), h('button.btn', { onclick: () => m.close() }, L('Depois')), uiBtn, exeBtn],
  });
}

function updateSection() {
  const box = h('div.form', { style: { gap: '10px' } });
  const info = h('p.muted', { style: { margin: 0, fontSize: '13.5px' } }, L('Programa {0}, interface {1}. Atualizações vêm de github.com/{2}.', S.info.version || '?', S.info.uiVersion || '?', S.info.repo || ''));
  const btn = h('button.btn', { type: 'button', onclick: async () => {
    btn.disabled = true; btn.textContent = 'Procurando...';
    const u = await checkUpdates(true);
    btn.disabled = false; btn.textContent = L('Procurar atualizações');
    if (!u) toast(L('Não consegui verificar agora.'), 'err');
    else if (u.error) toast(u.error, 'err');
    else if (u.uiUpdate || u.exeUpdate) openUpdate();
    else toast(L('Você já está na versão mais nova ({0}).', u.latest));
  } }, L('Procurar atualizações'));
  const reset = S.info.uiVersion && S.info.uiVersion !== S.info.version ? h('button.btn.ghost', { type: 'button', onclick: async () => {
    if (!(await confirmBox(L('Voltar para a interface que veio com o programa?'), L('Voltar')))) return;
    await api('/api/update/reset-ui', {}); location.reload();
  } }, L('Voltar à interface original')) : null;
  box.append(info, h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } }, btn, reset));
  return box;
}

/* ============================================================ status do servidor */
let lastHealth = '';
async function checkHealth() {
  let status = 'offline';
  if (S.info.cloud) { /* sem llama-server na nuvem */ } else try {
    S.llama = noteLlama(await api('/api/llama'));
    status = { ready: 'ok', external: 'ok', loading: 'loading', 'external-loading': 'loading' }[S.llama.state] || 'offline';
  } catch {
    try { const r = await fetch('/health'); status = r.ok ? 'ok' : r.status === 503 ? 'loading' : 'offline'; } catch { status = 'offline'; }
  }
  if (status === 'ok' && !S.model) {
    try { const p = await (await fetch('/props')).json(); S.model = p.model_path || p.model_alias || ''; S.vision = !!(p.modalities?.vision); S.nCtx = p.default_generation_settings?.n_ctx || p.n_ctx || 0; S.nSlots = p.total_slots || 1; drawCtxMeter(); } catch { /* ok */ }
    if (!S.model) { try { const m = await (await fetch('/v1/models')).json(); S.model = m.data?.[0]?.id || ''; } catch { /* ok */ } }
  }
  if (status !== 'ok') S.model = '';
  S.health.status = status;
  localSetup.ready = status === 'ok';
  const canStart = status === 'offline' && S.llama && !S.llama.running && S.llama.config?.Model;
  // a conversa aberta pode estar usando uma API remota: aí quem manda é o ping dela, não o llama-server
  const w = convModel(cur());
  const provider = w?.model?.startsWith('remote:') ? (S.info.apis || []).find((a) => a.id === w.model.slice(7)) : null;
  const sig = status + S.model + S.info.llamaUrl + canStart + (cur()?.modelId || '') + (provider ? provider.id + provider.online : '');
  if (sig === lastHealth) return;
  lastHealth = sig;
  const el = $('#server-status'); el.innerHTML = '';
  if (provider) {
    const on = provider.online === true ? 'ok' : provider.online === false ? 'err' : 'idle';
    el.append(h('span.dot.' + on), h('div.ss-main', null,
      h('div.ss-title', null, L('API {0}', provider.name || provider.model)),
      h('div.ss-sub', { title: provider.base }, on === 'ok' ? L('conectada') : on === 'err' ? L('sem resposta') : L('verificando'))));
    el.style.cursor = 'pointer';
    el.onclick = () => setView('settings');
    updatePickers(); renderChatTitle();
    return;
  }
  el.append(h('span.dot.' + { ok: 'ok', loading: 'busy', offline: 'err' }[status]), h('div.ss-main', null,
    h('div.ss-title', null, { ok: L('llama-server pronto'), loading: L('Carregando o modelo...'), offline: L('llama-server desligado') }[status]),
    h('div.ss-sub', { title: S.model || S.info.llamaUrl }, S.model ? shortModel(S.model) : S.info.llamaUrl || '')),
    ...(canStart ? [h('button.btn.sm', { onclick: startLlama, title: L('Iniciar o llama-server') }, ic('play'), L('Iniciar'))] : []));
  el.style.cursor = 'pointer';
  el.onclick = (e) => { if (!e.target.closest('button')) setView('server'); };
  updatePickers(); renderChatTitle();
}

/* ============================================================ ping das APIs remotas */
async function pingApis() {
  const apis = S.info.apis || [];
  for (const a of apis) {
    if (!a.ready) continue;
    try {
      const r = await api('/api/remote/ping?p=' + encodeURIComponent(a.id));
      a.online = r.ok;
      a.pingError = r.ok ? null : (r.error || 'offline');
    } catch {
      a.online = false;
      a.pingError = 'offline';
    }
  }
  lastHealth = '';  // o status lateral depende do ping: força redesenhar
  checkHealth();
}
