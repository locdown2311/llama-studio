/* llama studio - Publicar: arrastar uma pasta vira um repositório novo no GitHub ou no GitLab */
'use strict';

let pubState;
const PUB_NOME = { github: 'GitHub', gitlab: 'GitLab' };
const PUB_TOKEN_LINK = {
  github: 'https://github.com/settings/tokens',
  gitlab: 'https://gitlab.com/-/user_settings/personal_access_tokens',
};

async function pubTokenStatus() {
  const states = await Promise.all(Object.keys(PUB_NOME).map(async (provider) => {
    try { return [provider, !!(await api('/api/' + provider)).tem_token]; }
    catch { return null; }
  }));
  pubState.tokens = { ...pubState.tokens, ...Object.fromEntries(states.filter(Boolean)) };
}

async function pubSalvarToken(provider, value) {
  const token = value.trim();
  if (!token) { toast(L('Cole o token.'), 'err'); return false; }
  try {
    await api('/api/' + provider, { token });
    pubState.tokens = { ...pubState.tokens, [provider]: true };
    toast(L('Token salvo.'));
    return true;
  } catch (error) { toast(error.message, 'err'); return false; }
}

async function pubProcurar() {
  const path = await pickPath({ title: L('Escolher pasta para publicar'), mode: 'dir', start: pubState.path.trim() || S.info.home });
  if (path) { pubState.path = path; await pubAnalisar(); }
}

async function pubDrop(dataTransfer) {
  if (pubState.busy) return;
  const uris = dataTransfer.getData('text/uri-list').split(/\r?\n/).filter((line) => line && !line.startsWith('#'));
  const paths = uris.map(fileUriToPath).filter(Boolean);
  const text = dataTransfer.getData('text/plain').trim();
  const direct = paths[0] || (/^"?([A-Za-z]:[\\/]|\\\\|\/)/.test(text) ? text.replace(/^"|"$/g, '') : '');
  if (direct) { pubState.path = direct; await pubAnalisar(); return; }
  const folders = Array.from(dataTransfer.items || [], (item) => item.kind === 'file' && item.webkitGetAsEntry?.())
    .filter((entry) => entry?.isDirectory).map((entry) => entry.name);
  for (const name of folders) {
    try {
      const { matches = [] } = await api('/api/locate', { name, isDir: true });
      if (matches.length === 1) { pubState.path = matches[0].path; await pubAnalisar(); return; }
      if (matches.length > 1) { pubState.choices = matches.map(({ path }) => path); return; }
    } catch { /* tenta a próxima pasta */ }
  }
  toast(L('Não consegui ler a pasta solta — cole o caminho ou use Procurar'), 'warn');
}

function pubSummary(analysis) {
  const large = analysis.grandes || [];
  const extra = (analysis.grandes_total || 0) - large.length;
  return {
    name: analysis.nome, size: L('{0} arquivos', analysis.arquivos) + ' · ' + fmtSize(analysis.tamanho),
    hasFiles: !!analysis.arquivos, large, lfs: !!large.length && !!analysis.tem_lfs,
    ignored: analysis.ignorados ? L('{0} pastas ignoradas (node_modules, target, dist e outras).', analysis.ignorados) : '',
    more: extra > 0 ? L('e mais {0} arquivos grandes.', extra) : '',
    remote: !analysis.tem_git ? '' : analysis.remoto ? L('Essa pasta já é um repositório git (remote: {0}).', analysis.remoto)
      : L('Essa pasta já é um repositório git.'),
  };
}

async function pubAnalisar() {
  if (pubState.busy) return;
  const path = pubState.path.trim();
  if (!path) { toast(L('Cole o caminho da pasta ou arraste ela para a zona.'), 'err'); return; }
  Object.assign(pubState, { busy: true, analysis: null, choices: [], result: null, steps: { analisar: 'run' } });
  try {
    const analysis = pubSummary(await api('/api/publicar/analisar', { pasta: path }));
    Object.assign(pubState, {
      analysis, analyzedPath: path, repoName: analysis.name, description: '', private: true, lfs: analysis.lfs, steps: { analisar: 'ok' },
    });
  } catch (error) {
    pubState.steps = { analisar: 'err' };
    toast(error.message, 'err');
  } finally { pubState.busy = false; }
}

async function pubPublicar() {
  const { analyzedPath, path, analysis, provider, repoName, lfs } = pubState;
  if (pubState.busy || !analysis?.hasFiles || analyzedPath !== path.trim()) return;
  const nome = repoName.trim();
  if (!nome) { toast(L('Dê um nome ao repositório.'), 'err'); return; }
  const options = { nome, descricao: pubState.description.trim(), privado: pubState.private, provedor: provider };
  let steps = { analisar: 'ok', preparar: 'run' };
  Object.assign(pubState, { busy: true, result: null, steps });
  try {
    await api('/api/publicar/preparar', { pasta: analyzedPath, provedor: provider, lfs: analysis.lfs && lfs });
    pubState.steps = steps = { ...steps, preparar: 'ok', criar: 'run' };
    const repo = await api('/api/publicar/criar-repo', options);
    pubState.steps = steps = { ...steps, criar: 'ok', enviar: 'run' };
    await api('/api/publicar/enviar', { pasta: analyzedPath, clone_url: repo.clone_url });
    pubState.steps = { ...steps, enviar: 'ok' };
    pubState.result = { url: repo.url, label: repo.ja_existia ? L('Publicado no repositório que já existia.') : L('Publicado!') };
  } catch (error) {
    pubState.steps = Object.fromEntries(Object.entries(steps).map(([id, status]) => [id, status === 'run' ? 'err' : status]));
    toast(error.message, 'err');
  } finally { pubState.busy = false; }
}

async function renderPublicarPage() {
  const host = $('#view-publicar .page');
  if (!host) return;
  pubState ||= window.StudioChat.mountPublishPage(host, {
    labels: liveLabels(() => ({
      title: L('Publicar pasta'), lead: L('Arraste uma pasta e ela vira um repositório novo: o Studio cria o git, o commit e publica tudo.'),
      provider: L('Publicar em'), gitlabLimit: L('No GitLab cabem arquivos grandes: a cota gratuita é de 10 GB por projeto.'),
      token: L('Cole o token aqui'), saveToken: L('Salvar token'), changeToken: L('Trocar o token'),
      storage: L('. Ele fica só neste PC e nunca aparece na tela.'), drop: L('Arraste uma pasta aqui'),
      paste: L('ou cole o caminho da pasta abaixo'), path: L('Caminho da pasta'), choose: L('Procurar'),
      analyze: L('Analisar'), choices: L('Encontrei mais de uma pasta com esse nome:'),
      largeWithLfs: L('Arquivos acima de 100 MB: vão junto pelo Git LFS (instalado neste PC).'),
      noFiles: L('Nada para publicar: a pasta não tem arquivos (ou tudo está na lista de ignorados).'),
      repo: L('Nome do repositório'), description: L('Descrição (opcional)'), private: L('Repositório privado'),
      lfs: L('Enviar os arquivos grandes com Git LFS'),
      steps: [['analisar', L('Analisar a pasta')], ['preparar', L('Preparar o git')], ['criar', L('Criar o repositório')]],
      status: { ok: L('Concluído'), run: L('Em andamento'), err: L('Erro') },
    })),
    icons: { git: svg('git'), ok: svg('check'), err: svg('alert'), run: svg('loader'), wait: svg('clock') },
    providers: liveLabels(() => Object.fromEntries(Object.entries(PUB_NOME).map(([id, name]) => [id, {
      name, tokenTitle: L('Token do {0}', name), saved: L('Token do {0} salvo.', name), missing: L('Sem token do {0} salvo.', name),
      help: id === 'gitlab' ? L('Token pessoal com o escopo api, criado em ') : L('Token clássico com o escopo repo, criado em '),
      link: PUB_TOKEN_LINK[id], linkLabel: PUB_TOKEN_LINK[id].replace('https://', ''), publish: L('Publicar no {0}', name), send: L('Enviar ao {0}', name),
      largeWithoutLfs: id === 'gitlab' ? L('Arquivos acima de 100 MB, que ficam de fora (sem Git LFS instalado):')
        : L('Arquivos acima de 100 MB, que ficam de fora (o GitHub bloqueia):'),
    }]))),
    actions: { saveToken: pubSalvarToken, chooseFolder: pubProcurar, drop: pubDrop, analyze: pubAnalisar, publish: pubPublicar },
  });
  await pubTokenStatus();
}
