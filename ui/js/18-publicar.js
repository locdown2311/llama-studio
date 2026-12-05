/* llama studio - Publicar: arrastar uma pasta vira um repositório novo no GitHub ou no GitLab */
'use strict';

let pubState = { pasta: '', analise: null, busy: false, provedor: 'github' };

const PUB_NOME = { github: 'GitHub', gitlab: 'GitLab' };
const PUB_TOKEN_LINK = {
  github: 'https://github.com/settings/tokens',
  gitlab: 'https://gitlab.com/-/user_settings/personal_access_tokens',
};

function pubSteps() {
  return [
    ['analisar', 'Analisar a pasta'],
    ['preparar', 'Preparar o git'],
    ['criar', 'Criar o repositório'],
    ['enviar', 'Enviar ao ' + PUB_NOME[pubState.provedor]],
  ];
}

function pubDrawSteps(states) {
  const box = $('#pub-passos');
  if (!box) return;
  box.innerHTML = '';
  box.append(h('div.pub-steps', null, pubSteps().map(([k, label]) => {
    const st = states[k] || '';
    const ico = st === 'ok' ? svg('check') : st === 'run' ? svg('loader') : st === 'err' ? svg('alert') : svg('clock');
    return h('div.pub-step' + (st ? '.' + st : ''), null, h('span.pub-step-ico', { html: ico }), h('span', null, L(label)));
  })));
}

function pubDrawResumo(a) {
  const box = $('#pub-resumo');
  if (!box) return;
  const linhas = [
    h('div', null, h('b', null, a.nome), ' · ', L('{0} arquivos', a.arquivos), ' · ', fmtSize(a.tamanho)),
  ];
  if (a.ignorados) linhas.push(h('div.muted.small', null, L('{0} pastas ignoradas (node_modules, target, dist e outras).', a.ignorados)));
  const lfsRow = $('#pub-lfs-row');
  if (a.grandes?.length) {
    const extra = (a.grandes_total || 0) > a.grandes.length ? h('div.muted.small', null, L('e mais {0} arquivos grandes.', (a.grandes_total || 0) - a.grandes.length)) : null;
    if (a.tem_lfs) {
      linhas.push(h('div.pub-ok', null, h('b', null, L('Arquivos acima de 100 MB: vão junto pelo Git LFS (instalado neste PC).')), h('ul', null, a.grandes.map((g) => h('li', null, g))), extra));
      if (lfsRow) { lfsRow.hidden = false; $('#pub-lfs').checked = true; }
    } else {
      const motivo = pubState.provedor === 'gitlab'
        ? L('Arquivos acima de 100 MB, que ficam de fora (sem Git LFS instalado):')
        : L('Arquivos acima de 100 MB, que ficam de fora (o GitHub bloqueia):');
      linhas.push(h('div.pub-warn', null, h('b', null, motivo), h('ul', null, a.grandes.map((g) => h('li', null, g))), extra));
      if (lfsRow) { lfsRow.hidden = true; $('#pub-lfs').checked = false; }
    }
  } else if (lfsRow) {
    lfsRow.hidden = true;
    $('#pub-lfs').checked = false;
  }
  if (a.tem_git) {
    linhas.push(h('div.muted.small', null, a.remoto ? L('Essa pasta já é um repositório git (remote: {0}).', a.remoto) : L('Essa pasta já é um repositório git.')));
  }
  if (!a.arquivos) linhas.push(h('div.pub-warn', null, L('Nada para publicar: a pasta não tem arquivos (ou tudo está na lista de ignorados).')));
  box.innerHTML = '';
  box.append(h('div.pub-resumo', null, ...linhas));
  const form = $('#pub-form');
  form.hidden = !a.arquivos;
  $('#pub-nome').value = a.nome;
  $('#pub-desc').value = '';
  $('#pub-privado').checked = true;
  $('#pub-resultado').innerHTML = '';
}

function pubDrawResultado(repo) {
  const box = $('#pub-resultado');
  if (!box) return;
  box.innerHTML = '';
  box.append(h('div.pub-ok', null,
    h('span', { html: svg('check') }),
    h('div', null,
      h('b', null, repo.ja_existia ? L('Publicado no repositório que já existia.') : L('Publicado!')),
      h('div', null, h('a', { href: repo.url, target: '_blank', rel: 'noreferrer' }, repo.url)))));
}

function pubTokenBlock(prov) {
  const nome = PUB_NOME[prov];
  const ajuda = prov === 'gitlab'
    ? [L('Token pessoal com o escopo api, criado em '), h('a', { href: PUB_TOKEN_LINK.gitlab, target: '_blank', rel: 'noreferrer' }, 'gitlab.com/-/user_settings/personal_access_tokens'), L('. Ele fica só neste PC e nunca aparece na tela.')]
    : [L('Token clássico com o escopo repo, criado em '), h('a', { href: PUB_TOKEN_LINK.github, target: '_blank', rel: 'noreferrer' }, 'github.com/settings/tokens'), L('. Ele fica só neste PC e nunca aparece na tela.')];
  return h('div.pub-token', { id: 'pub-token-' + prov, hidden: prov !== pubState.provedor },
    h('b', null, L('Token do {0}', nome)),
    h('span.muted', { id: 'pub-token-estado-' + prov }, L('Sem token do {0} salvo.', nome)),
    h('div.pub-token-form', { id: 'pub-token-form-' + prov },
      h('input.input', { id: 'pub-token-input-' + prov, type: 'password', placeholder: L('Cole o token aqui'), autocomplete: 'off' }),
      h('button.btn.sm', { type: 'button', onclick: () => pubSalvarToken(prov) }, L('Salvar token'))),
    h('button.btn.sm', { id: 'pub-token-trocar-' + prov, type: 'button', hidden: true, onclick: () => { $('#pub-token-form-' + prov).hidden = false; $('#pub-token-trocar-' + prov).hidden = true; } }, L('Trocar o token')),
    h('p.muted.small', null, ...ajuda));
}

async function pubTokenStatus() {
  for (const prov of ['github', 'gitlab']) {
    let r;
    try { r = await api('/api/' + prov); } catch { continue; }
    const estado = $('#pub-token-estado-' + prov);
    if (!estado) continue;
    estado.textContent = r.tem_token ? L('Token do {0} salvo.', PUB_NOME[prov]) : L('Sem token do {0} salvo.', PUB_NOME[prov]);
    $('#pub-token-form-' + prov).hidden = !!r.tem_token;
    $('#pub-token-trocar-' + prov).hidden = !r.tem_token;
  }
}

function pubSetProvedor(prov) {
  pubState.provedor = prov;
  for (const p of ['github', 'gitlab']) {
    const bloco = $('#pub-token-' + p);
    if (bloco) bloco.hidden = p !== prov;
  }
  const btn = $('#pub-publicar');
  if (btn) btn.textContent = L('Publicar no {0}', PUB_NOME[prov]);
  if (pubState.analise) pubDrawResumo(pubState.analise);
}

async function pubDropItems(dt) {
  const items = [...(dt.items || [])].filter((i) => i.kind === 'file');
  for (const it of items) {
    const entry = it.webkitGetAsEntry?.();
    if (!entry?.isDirectory) continue;
    try {
      const res = await api('/api/locate', { name: entry.name, isDir: true });
      const ms = res.matches || [];
      if (ms.length === 1) { $('#pub-path').value = ms[0].path; pubAnalisar(); return true; }
      if (ms.length > 1) { pubShowChoices(ms); return true; }
    } catch { /* cai no aviso do drop */ }
  }
  return false;
}

function pubShowChoices(matches) {
  const box = $('#pub-escolhas');
  if (!box) return;
  box.replaceChildren(
    h('div.pub-escolhas-titulo', null, L('Encontrei mais de uma pasta com esse nome:')),
    ...matches.map((m) => h('button.pub-escolha', { type: 'button', onclick: () => { $('#pub-path').value = m.path; box.replaceChildren(); pubAnalisar(); } }, m.path)));
}

async function pubProcurar() {
  const p = await pickPath({ title: L('Escolher pasta para publicar'), mode: 'dir', start: $('#pub-path')?.value.trim() || S.info.home });
  if (p) { $('#pub-path').value = p; pubAnalisar(); }
}

async function pubSalvarToken(prov) {
  const t = $('#pub-token-input-' + prov).value.trim();
  if (!t) { toast(L('Cole o token.'), 'err'); return; }
  try {
    await api('/api/' + prov, { token: t });
    $('#pub-token-input-' + prov).value = '';
    toast(L('Token salvo.'));
    pubTokenStatus();
  } catch (e) { toast(e.message, 'err'); }
}

async function pubAnalisar() {
  if (pubState.busy) return;
  const pasta = $('#pub-path').value.trim();
  if (!pasta) { toast(L('Cole o caminho da pasta ou arraste ela para a zona.'), 'err'); return; }
  pubState.busy = true;
  pubState.pasta = pasta;
  pubDrawSteps({ analisar: 'run' });
  try {
    const a = await api('/api/publicar/analisar', { pasta });
    pubState.analise = a;
    pubDrawSteps({ analisar: 'ok' });
    pubDrawResumo(a);
  } catch (e) {
    pubDrawSteps({ analisar: 'err' });
    toast(e.message, 'err');
  }
  pubState.busy = false;
}

async function pubPublicar() {
  if (pubState.busy || !pubState.analise) return;
  const nome = $('#pub-nome').value.trim();
  const descricao = $('#pub-desc').value.trim();
  const privado = $('#pub-privado').checked;
  const provedor = pubState.provedor;
  const lfs = !!$('#pub-lfs')?.checked;
  if (!nome) { toast(L('Dê um nome ao repositório.'), 'err'); return; }
  pubState.busy = true;
  const steps = { analisar: 'ok', preparar: 'run' };
  pubDrawSteps(steps);
  try {
    await api('/api/publicar/preparar', { pasta: pubState.pasta, provedor, lfs });
    steps.preparar = 'ok'; steps.criar = 'run'; pubDrawSteps(steps);
    const repo = await api('/api/publicar/criar-repo', { nome, descricao, privado, provedor });
    steps.criar = 'ok'; steps.enviar = 'run'; pubDrawSteps(steps);
    await api('/api/publicar/enviar', { pasta: pubState.pasta, clone_url: repo.clone_url });
    steps.enviar = 'ok'; pubDrawSteps(steps);
    pubDrawResultado(repo);
  } catch (e) {
    for (const k of ['enviar', 'criar', 'preparar']) if (steps[k] === 'run') steps[k] = 'err';
    pubDrawSteps(steps);
    toast(e.message, 'err');
  }
  pubState.busy = false;
}

async function renderPublicarPage() {
  const page = $('#view-publicar .page');
  if (!page) return;
  if (!page.firstChild) {
    page.append(
      h('header.page-head', null,
        h('div', null,
          h('h1', null, L('Publicar pasta')),
          h('p.lead', null, L('Arraste uma pasta e ela vira um repositório novo: o Studio cria o git, o commit e publica tudo.')))),
      h('div.pub-provedor', null,
        h('label', { for: 'pub-provedor' }, L('Publicar em')),
        h('select.input#pub-provedor', { onchange: (e) => pubSetProvedor(e.target.value) },
          h('option', { value: 'github', selected: pubState.provedor === 'github' }, 'GitHub'),
          h('option', { value: 'gitlab', selected: pubState.provedor === 'gitlab' }, 'GitLab')),
        h('span.muted.small', null, L('No GitLab cabem arquivos grandes: a cota gratuita é de 10 GB por projeto.'))),
      pubTokenBlock('github'),
      pubTokenBlock('gitlab'),
      h('div.pub-drop#pub-drop', null,
        h('span.pub-drop-ico', { html: svg('git') }),
        h('b', null, L('Arraste uma pasta aqui')),
        h('span.muted', null, L('ou cole o caminho da pasta abaixo'))),
      h('div.pub-path', null,
        h('input.input#pub-path', { type: 'text', placeholder: 'C:\\caminho\\da\\pasta', autocomplete: 'off' }),
        h('button.btn', { type: 'button', onclick: pubProcurar }, L('Procurar')),
        h('button.btn#pub-analisar', { type: 'button', onclick: pubAnalisar }, L('Analisar'))),
      h('div#pub-escolhas'),
      h('div#pub-resumo'),
      h('div#pub-form', { hidden: true },
        h('div.pub-field', null, h('label', { for: 'pub-nome' }, L('Nome do repositório')), h('input.input#pub-nome', { type: 'text', autocomplete: 'off' })),
        h('div.pub-field', null, h('label', { for: 'pub-desc' }, L('Descrição (opcional)')), h('input.input#pub-desc', { type: 'text', autocomplete: 'off' })),
        h('label.pub-check', null, h('input#pub-privado', { type: 'checkbox' }), h('span', null, L('Repositório privado'))),
        h('label.pub-check#pub-lfs-row', { hidden: true }, h('input#pub-lfs', { type: 'checkbox' }), h('span', null, L('Enviar os arquivos grandes com Git LFS'))),
        h('button.btn.primary#pub-publicar', { type: 'button', onclick: pubPublicar }, L('Publicar no {0}', PUB_NOME[pubState.provedor]))),
      h('div#pub-passos'),
      h('div#pub-resultado'),
    );
    $('#pub-privado').checked = true;
    const dz = $('#pub-drop');
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('over'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('over'));
    dz.addEventListener('drop', async (e) => {
      e.preventDefault();
      dz.classList.remove('over');
      const uris = (e.dataTransfer.getData('text/uri-list') || '').split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
      const paths = uris.map(fileUriToPath).filter(Boolean);
      if (paths.length) { $('#pub-path').value = paths[0]; pubAnalisar(); return; }
      const text = e.dataTransfer.getData('text/plain');
      if (text && /^"?([A-Za-z]:\\|\\\\|\/)/.test(text.trim())) { $('#pub-path').value = text.trim().replace(/^"|"$/g, ''); pubAnalisar(); return; }
      // O arraste do Explorer nem sempre entrega text/uri-list: tenta pelas
      // entradas do drop e resolve o caminho no disco via /api/locate
      // (mesma rota que acha arquivos soltos no chat).
      if (await pubDropItems(e.dataTransfer)) return;
      toast(L('Não consegui ler a pasta solta — cole o caminho ou use Procurar'), 'warn');
    });
    $('#pub-path').addEventListener('keydown', (e) => { if (e.key === 'Enter') pubAnalisar(); });
  }
  pubTokenStatus();
}
