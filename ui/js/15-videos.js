/* llama studio - Vídeos: app opcional com o Remotion (vídeos feitos em React, escritos pelo agente) */
'use strict';

/* ------------------------------------------------------------ estado e ativação */
const VID = { data: null, sel: store.get('vidSel', null), comps: {}, compErr: {}, media: {}, up: null, poll: 0, busy: false };
const VIDEO_SKILL = 'remotion-best-practices';
// método de edição por situação (receitas), gravado pelo studio na pasta de skills
const EDITOR_SKILL = 'editor-de-video';
const VIDEO_NOTE = L('Este projeto é um vídeo do Remotion (React). Para editar gravações que estão em public/ (cortes, tirar pausas, recorte vertical, react com facecam em cima, legendas, transições, zoom, música), use video_edit com uma lista de edição: o studio monta com um modelo pronto, sem você escrever React. Antes de escolher os tempos, veja o vídeo com video_look, a fala com video_find (gere a legenda com video_captions) e os momentos barulhentos (tiros, gritos, risadas) com video_peaks. Miniaturas: video_thumbnail. Para animações criadas do zero, use video_scenes: você escreve o roteiro e a equipe escreve as cenas em paralelo. Depois de mudar código à mão, confira com video_check. A prévia do Remotion Studio atualiza sozinha.');

function videosOn() { return S.settings.videos === true; }
function applyVideosNav() {
  if (navigation) navigation.videos = videosOn();
  if (!videosOn() && S.view === 'videos') setView('chat');
  renderHomeExtras();
}

/** Liga ou desliga o app (em Utilitários). Ligar baixa as habilidades oficiais do Remotion. */
async function setVideosOn(on) {
  S.settings.videos = on; store.set('settings', S.settings);
  applyVideosNav();
  if (on) {
    const d = await api('/api/videos').catch(() => null);
    if (d && !d.skills?.length) {
      toast(L('Baixando as habilidades do Remotion...'));
      try { const r = await api('/api/videos/skills', {}); toast(L('{0} habilidades do Remotion instaladas', r.installed)); loadSkills().catch(() => {}); }
      catch (e) { toast(e.message, 'err'); }
    }
  } else {
    api('/api/videos/studio', { action: 'stop' }).catch(() => {});
  }
}

/* ------------------------------------------------------------ página */
async function loadVideos() {
  try { VID.data = await api('/api/videos'); } catch (e) { VID.data = { error: e.message, projects: [], jobs: [] }; }
  // a lista grava a skill do editor na primeira vez; recarrega as skills para ela aparecer
  if (!VID.data.error && !S.skills.some((s) => s.id === EDITOR_SKILL)) loadSkills().catch(() => {});
}

let videosPage;

async function renderVideos() {
  const host = $('#vid-body');
  if (!host) return;
  videosPage ||= window.StudioChat.mountVideosPage(host, {
    labels: {
      title: L('Vídeos'), project: L('Projeto de vídeo'), new: L('Novo projeto'), composition: L('Composição'), loading: L('Carregando...'),
      empty: L('Crie um projeto. O studio monta um projeto do Remotion em branco; depois, numa conversa ligada a ele, você pede o vídeo (ou envia gravações para editar) e acompanha na prévia.'),
      noRenders: L('Nenhum vídeo renderizado ainda. Escolha a composição na barra e clique em Renderizar MP4.'),
      form: { name: L('Nome do vídeo (ex.: abertura do canal)'), create: L('Criar') },
      stage: {
        download: L('Baixar'), reload: L('Recarregar'), openExternal: L('Abrir no navegador'), preview: L('Prévia do Remotion Studio'),
        log: L('Ver o que o Remotion está fazendo'),
        loadingHelp: L('A primeira vez empacota o projeto e pode levar um ou dois minutos; projetos com muita mídia em public/ demoram mais.'),
      },
      media: {
        media: L('Mídia'), mediaHelp: L('Vídeos, áudios e imagens em public/ para o vídeo usar. O modelo pode olhar os quadros e gerar legendas.'),
        add: L('Adicionar'), captions: L('Legendas:'), model: L('Modelo de fala do Whisper'), language: L('Idioma da fala'),
        languages: [['', L('detectar idioma')], ['pt', 'português'], ['en', 'english'], ['es', 'español']],
        installWhisper: L('na primeira vez baixa o Whisper e o modelo escolhido'), watch: L('Assistir no palco'),
        captionTag: L('legendas'), downloadCaptions: L('Baixar as legendas (.srt)'),
        noMedia: L('Nada em public/ ainda. Adicione gravações, músicas, logos ou fotos que o vídeo deve usar.'),
      },
    },
    icons: { add: svg('plus'), download: svg('download'), film: svg('film'), refresh: svg('refresh'), external: svg('external') },
    actions: { select: selectVideoProject, create: createVideoProject },
  });
  if (!VID.data) { videosPage.loading = true; await loadVideos(); }
  videosPage.loading = false;
  drawVideos();
  pollVideos();
}

function pollVideos() {
  clearTimeout(VID.poll);
  if (S.view !== 'videos') return;
  const studio = VID.data?.studio;
  const busy = VID.data?.jobs?.some((job) => !job.done) || (studio && !studio.ready && !studio.error);
  VID.poll = setTimeout(async () => {
    if (S.view !== 'videos') return;
    const captions = new Set((VID.data?.jobs || []).filter((job) => job.kind === 'captions' && !job.done).map(videoJobKey));
    await loadVideos();
    if (S.view !== 'videos') return;
    for (const job of VID.data?.jobs || []) {
      if (job.kind === 'captions' && job.done && captions.has(videoJobKey(job))) delete VID.media[job.project];
    }
    drawVideos();
    pollVideos();
  }, busy ? 1200 : 6000);
}

function vidProject(id) { return (VID.data?.projects || []).find((project) => project.id === id); }
function videoJobKey(job) { return job.id || [job.project, job.kind, job.out, job.started].join(':'); }

function selectVideoProject(id) {
  if (!id || VID.sel === id) return;
  VID.sel = id;
  VID.watch = null;
  store.set('vidSel', id);
  drawVideos();
}

async function createVideoProject(name) {
  try {
    const { id } = await api('/api/videos/create', { name });
    VID.sel = id;
    store.set('vidSel', id);
    videosPage.newOpen = false;
    toast(L('Criando "{0}"... (baixa o modelo e instala as dependências, alguns minutos na primeira vez)', id));
    await refreshVideoData();
  } catch (error) { toast(error.message, 'err'); }
}

function videoAction(id, label, icon, run, extra) {
  return { id, label, icon: svg(icon), run, ...extra };
}

function drawVideos() {
  if (!videosPage) return;
  const data = VID.data || {};
  const projects = data.projects || [];
  const jobs = data.jobs || [];
  const creating = jobs.filter((job) => job.kind === 'create' && !job.done);
  const project = vidProject(VID.sel) || projects[0];
  if (project && VID.sel !== project.id && !creating.some((job) => job.project === VID.sel)) VID.sel = project.id;
  const warning = (id, icon, text, extra) => ({ id, text, icon: svg(icon), ...extra });
  const warnings = [
    data.error && warning('error', 'alert', data.error),
    !data.node && warning('node', 'alert', L('O Node.js não foi encontrado neste PC. O Remotion precisa do Node 18 ou mais novo (nodejs.org) e do Git para criar projetos. Depois de instalar, reabra o studio.')),
    !data.skills?.length && warning('skills', 'sparkles', L('As habilidades do Remotion não estão instaladas: sem elas o modelo escreve vídeos piores.'), {
      actions: [videoAction('install', L('Instalar'), 'download', installVideoSkills, { class: 'btn sm' })],
    }),
    ...jobs.filter((job) => job.kind === 'create' && job.done && !job.ok).map((job) =>
      warning(videoJobKey(job), 'alert', L('Não consegui criar "{0}"', job.project), { log: job.tail })),
    project && VID.compErr[project.id] && warning('comp', 'alert', L('Não consegui listar as composições: {0}', VID.compErr[project.id]), {
      actions: [videoAction('retry', L('Tentar de novo'), 'refresh', () => {
        delete VID.comps[project.id]; delete VID.compErr[project.id]; drawVideos();
      }, { class: 'btn sm' })],
    }),
    project && !project.ready && warning('dependencies', 'alert', L('As dependências deste projeto não estão instaladas. Rode "npm install" na pasta dele (pela conversa do projeto, por exemplo).')),
  ].filter(Boolean);
  Object.assign(videosPage, {
    hasNode: !!data.node, warnings,
    projects: projects.map(({ id }) => ({ id, label: id + (data.studio?.project === id ? ' · ' + L('prévia') : '') })),
    creating: creating.map((job) => ({ id: videoJobKey(job), label: L('Criando "{0}"...', job.project) })),
    project: project ? videoProjectData(project, data) : null, stage: project ? videoStageData(project, data) : null,
    jobs: project ? jobs.filter((job) => job.project === project.id && ['render', 'captions'].includes(job.kind)).map(videoJobData) : [],
    renders: project ? renderVideoItems(project) : [], media: project ? videoMediaData(project) : null,
  });
  drawUpload();
}

async function refreshVideoData() {
  await loadVideos();
  if (S.view !== 'videos') return;
  drawVideos();
  pollVideos();
}

async function installVideoSkills() {
  try {
    const result = await api('/api/videos/skills', {});
    toast(L('{0} habilidades do Remotion instaladas', result.installed));
    loadSkills().catch(() => {});
    await refreshVideoData();
  } catch (error) { toast(error.message, 'err'); }
}

function videoProjectData(project, data) {
  const live = data.studio?.project === project.id;
  const rendering = (data.jobs || []).some((job) => job.project === project.id && job.kind === 'render' && !job.done);
  const available = VID.comps[project.id];
  const compositions = available || [];
  if (available === undefined && project.ready) {
    VID.comps[project.id] = null;
    api('/api/videos/compositions?id=' + encodeURIComponent(project.id)).then((result) => {
      VID.comps[project.id] = result.compositions || [];
      if (S.view === 'videos') drawVideos();
    }).catch((error) => {
      VID.comps[project.id] = [];
      VID.compErr[project.id] = error.message;
      if (S.view === 'videos') drawVideos();
    });
  }
  const chosen = VID.comp?.[project.id];
  const composition = compositions.includes(chosen) ? chosen : compositions.includes('Video') ? 'Video' : compositions[0];
  return {
    id: project.id, path: project.path, compositions, composition,
    setComposition(value) { (VID.comp ||= {})[project.id] = value; drawVideos(); },
    actions: [
      videoAction('chat', L('Conversa do projeto'), 'chat', () => videoChat(project)),
      videoAction('preview', live ? L('Fechar prévia') : L('Abrir prévia'), live ? 'stop' : 'play', () => toggleVideoPreview(project, live),
        { class: live ? 'btn' : 'btn primary', disabled: !project.ready || VID.busy }),
    ],
    renders: [
      videoAction('render', L('Renderizar MP4'), 'download', () => renderVideoProject(project, composition),
        { disabled: !project.ready || !compositions.length || rendering, title: available === null ? L('Listando as composições...') : '' }),
      compositions.length > 1 && videoAction('all', L('Renderizar todos'), 'layers', () => renderVideoProject(project, compositions),
        { disabled: !project.ready || rendering, title: L('Renderiza todas as composições, uma depois da outra (as miniaturas ficam de fora)') }),
    ].filter(Boolean),
    destructive: [videoAction('delete', L('Apagar projeto'), 'trash', () => deleteVideoProject(project), { class: 'icon-btn', iconOnly: true })],
  };
}

async function toggleVideoPreview(project, live, restart = false) {
  if (VID.busy) return;
  VID.busy = true;
  drawVideos();
  try {
    if (live || restart) await api('/api/videos/studio', { action: 'stop' });
    if (!live || restart) {
      VID.watch = null;
      await api('/api/videos/studio', { id: project.id });
    }
    await refreshVideoData();
  } catch (error) { toast(error.message, 'err'); }
  finally { VID.busy = false; if (S.view === 'videos') drawVideos(); }
}

async function renderVideoProject(project, composition) {
  const all = Array.isArray(composition);
  try {
    const result = await api(all ? '/api/videos/render-all' : '/api/videos/render',
      all ? { id: project.id, comps: composition } : { id: project.id, comp: composition });
    if (all) toast(L('{0} vídeo(s) na fila', result.jobs.length));
    await refreshVideoData();
  } catch (error) { toast(error.message, 'err'); }
}

async function deleteVideoProject(project) {
  if (!(await confirmBox(L('Apagar o projeto "{0}" e os vídeos dele? Não dá para desfazer.', project.id), L('Apagar'), true))) return;
  try {
    await api('/api/videos/delete', { id: project.id });
    VID.sel = null; VID.watch = null;
    await refreshVideoData();
  } catch (error) { toast(error.message, 'err'); }
}
function videoStageData(project, data) {
  const studio = data.studio?.project === project.id ? data.studio : null;
  const watch = VID.watch?.project === project.id ? VID.watch : null;
  if (watch) {
    const url = watch.from === 'public' ? mediaUrl(project.id, watch.file) : renderVideoUrl(project.id, watch.file);
    return {
      mode: 'watch', key: ['watch', project.id, watch.from, watch.file].join(':'), file: watch.file, name: watch.file.split('/').pop(),
      url, download: url + (watch.from === 'public' ? '&dl=1' : ''),
      media: /\.(png|jpe?g|gif|webp|svg)$/i.test(watch.file) ? 'image' : /\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i.test(watch.file) ? 'audio' : 'video',
      actions: [videoAction('close', studio ? L('Voltar à prévia') : L('Fechar'), 'x', () => { VID.watch = null; drawVideos(); }, { class: 'btn sm' })],
    };
  }
  if (!studio) return {
    mode: 'idle', key: 'idle:' + project.id, icon: svg('play'),
    detail: L('A prévia está fechada. Abra para ver o vídeo ao vivo enquanto o modelo edita, ou escolha um vídeo no painel ao lado para assistir.'),
    actions: [videoAction('preview', L('Abrir prévia'), 'play', () => toggleVideoPreview(project, false),
      { class: 'btn primary', disabled: !project.ready || VID.busy })],
  };
  const log = (studio.log || '').trim().split('\n');
  if (studio.error) return {
    mode: 'error', key: 'error:' + project.id, icon: svg('alert'), title: L('A prévia não abriu.'), detail: studio.error, log: log.slice(-30).join('\n'),
    actions: [
      videoAction('retry', L('Tentar de novo'), 'refresh', () => toggleVideoPreview(project, true, true), { class: 'btn primary', disabled: VID.busy }),
      videoAction('fix', L('Pedir para o agente corrigir'), 'chat', () => videoChat(project, L('A prévia do Remotion Studio não abre. Erro: {0}\n\nFim do log:\n~~~\n{1}\n~~~\nDescubra a causa (rode video_check) e corrija.', studio.error, log.slice(-40).join('\n')))),
    ],
  };
  if (!studio.ready) return {
    mode: 'loading', key: 'loading:' + project.id, icon: svg('loader', 'spin'), title: (studio.phase || L('Abrindo a prévia')) + '...',
    detail: studio.secs ? fmtMs(studio.secs * 1000) : '', log: log.slice(-30).join('\n'),
  };
  const host = /^(127\.|localhost$|\[?::1\]?$)/.test(location.hostname) ? '127.0.0.1' : location.hostname;
  return {
    mode: 'live', key: ['live', project.id, studio.port].join(':'),
    url: 'http://' + host + ':' + studio.port + '/',
    detail: L('Remotion Studio na porta {0}. Atualiza sozinho quando o agente edita os arquivos.', studio.port),
  };
}

function videoJobData(job) {
  const percent = Math.min(100, Math.max(0, Math.round((job.progress || 0) * 100)));
  const label = job.kind === 'captions'
    ? job.done ? job.ok ? L('Legendas prontas: {0}', job.out) : L('As legendas falharam') : L('Gerando legendas... {0}%', percent)
    : job.done ? job.ok ? L('Renderizado: {0}', job.out) : L('O render falhou')
      : !job.progress && !String(job.tail || '').trim() ? L('Na fila: {0}', job.out) : L('Renderizando {0}... {1}%', job.out, percent);
  return {
    id: videoJobKey(job), label, class: job.done ? job.ok ? 'ok' : 'err' : '', progress: job.done ? null : percent,
    error: job.done && !job.ok ? job.err : '', log: !job.done || (!job.ok && !job.err) ? job.tail : '',
  };
}

function renderVideoUrl(id, file) {
  return '/api/videos/file?id=' + encodeURIComponent(id) + '&f=' + encodeURIComponent(file);
}

function watchVideo(project, file, from) {
  VID.watch = { project: project.id, file, from };
  drawVideos();
}

function renderVideoItems(project) {
  return (project.renders || []).slice(0, 30).map((item) => {
    const url = renderVideoUrl(project.id, item.file);
    const image = /\.(png|gif)$/i.test(item.file);
    return {
      path: item.file, url, image, thumb: image ? url : url + '#t=1',
      selected: VID.watch?.project === project.id && VID.watch.file === item.file,
      detail: fmtBytes(item.size) + ' · ' + new Date(item.mtime * 1000).toLocaleString(LOCALE, { dateStyle: 'short', timeStyle: 'short' }),
      watch: () => watchVideo(project, item.file, 'out'),
    };
  });
}

/** Conversa ligada ao projeto: um projeto do studio com a pasta do vídeo, a habilidade do Remotion e a nota. */
function videoChat(p, text) {
  const fill = () => { if (text) setTimeout(() => { setEditorText(text); $('#input')?.focus?.(); }, 60); };
  let proj = S.projects.find((x) => x.dir && x.dir.replace(/[\\/]+$/, '').toLowerCase() === String(p.path).replace(/[\\/]+$/, '').toLowerCase());
  if (!proj) {
    proj = { id: uid(), name: L('Vídeo: {0}', p.id), dir: p.path, instructions: VIDEO_NOTE, personaId: null, createdAt: Date.now(), open: true, video: p.id };
    S.projects.push(proj); saveProjects();
  }
  if (proj.video !== p.id) { proj.video = p.id; saveProjects(); }
  // projetos criados antes: a nota do projeto acompanha a versão atual (com as ferramentas novas)
  if (/^(Este projeto é um vídeo do Remotion|This project is a Remotion)/.test(proj.instructions || '') && proj.instructions !== VIDEO_NOTE) { proj.instructions = VIDEO_NOTE; saveProjects(); }
  // a última conversa do projeto, ou uma nova
  const last = S.convs.filter((c) => c.projectId === proj.id).sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const editor = S.skills.some((s) => s.id === EDITOR_SKILL);
  if (last) {
    // conversas de antes: o método de edição entra junto
    if (editor && last.auto?.skills && !last.auto.skills.includes(EDITOR_SKILL)) { last.auto.skills.push(EDITOR_SKILL); saveConvs(); }
    if (!last.personaId && S.personas.some((x) => x.id === 'diretor-de-video')) { last.personaId = 'diretor-de-video'; saveConvs(); }
    selectConv(last.id); setView('chat'); fill(); return;
  }
  const conv = newConv(proj.id);
  const sk = S.skills.some((s) => s.id === VIDEO_SKILL) ? [VIDEO_SKILL] : S.skills.filter((s) => /^remotion/i.test(s.id)).slice(0, 1).map((s) => s.id);
  if (editor) sk.push(EDITOR_SKILL);
  conv.auto = { groups: ['read', 'edit', 'write', 'shell', 'video'], mcp: [], skills: sk };
  // a personalidade de editor, se existir (o usuário pode trocar ou apagar)
  if (!conv.personaId && S.personas.some((x) => x.id === 'diretor-de-video')) conv.personaId = 'diretor-de-video';
  conv.title = L('Vídeo: {0}', p.id); saveConvs(); renderConvList();
  setView('chat'); fill();
}

/* ------------------------------------------------------------ cenas em equipe (ferramenta video_scenes) */
// O modelo da conversa escreve o roteiro (estilo comum + cenas com duração e descrição). Cada cena vira um
// subagente que escreve só o arquivo dela, rodando nas APIs da equipe em paralelo (teamRun). Depois: monta a
// sequência, registra a composição "Video" no Root.tsx, confere os tipos e devolve os erros a quem escreveu.

const SCENE_TOOLS_READ = ['list_directory', 'read_file', 'search_files'];
const WRITE_SCENE = { type: 'function', function: { name: 'write_scene', description: 'Grava o código completo da sua cena (substitui o arquivo inteiro). Chame quando o código estiver pronto.', parameters: { type: 'object', properties: { code: { type: 'string', description: 'O arquivo .tsx inteiro' } }, required: ['code'] } } };
let VIDEO_SKILL_TEXT = null;

/** Regras do Remotion para os escritores: a habilidade oficial, se instalada (resumida). */
async function videoSkillText() {
  if (VIDEO_SKILL_TEXT != null) return VIDEO_SKILL_TEXT;
  try { const s = await api('/api/skills/get?id=' + encodeURIComponent(VIDEO_SKILL)); VIDEO_SKILL_TEXT = String(s.body || '').slice(0, 9000); }
  catch { VIDEO_SKILL_TEXT = ''; }
  return VIDEO_SKILL_TEXT;
}

function sceneFrames(sc, fps) { return Math.max(1, Math.round((Number(sc.seconds) || 3) * fps)); }

/** Escreve (ou corrige) uma cena. sm guarda a conversa do escritor (sm._msgs) para a rodada de correção. */
async function runSceneWriter(sc, plan, tctx, sm, apiId, owner) {
  const path = `src/scenes/${sc.name}.tsx`;
  const frames = sceneFrames(sc, plan.fps);
  if (!sm._msgs) {
    const list = plan.scenes.map((x, i) => `${i + 1}. ${x.name} (${x.seconds}s): ${x.description}`).join('\n');
    const skill = await videoSkillText();
    const sys = L('Você escreve UMA cena de um vídeo do Remotion (React + TypeScript), como parte de uma equipe: cada cena é escrita por um subagente diferente, ao mesmo tempo.') + '\n\n'
      + L('Regras:') + '\n'
      + L('- Arquivo: {0}. Exporte exatamente: export const {1}: React.FC = () => {...}', path, sc.name) + '\n'
      + L('- A cena começa no frame 0 e dura {0} frames ({1}s a {2} fps). Tela {3}x{4}. A raiz é <AbsoluteFill>.', frames, sc.seconds, plan.fps, plan.width, plan.height) + '\n'
      + L('- Tudo deriva do frame: useCurrentFrame(), useVideoConfig(), interpolate (com extrapolateLeft/extrapolateRight: "clamp") e spring. Nada de animação CSS, setTimeout, fetch ou Math.random (use random("semente") do remotion).') + '\n'
      + L('- Importe de "react", "remotion" e dos pacotes @remotion/* que já estão no projeto (ex.: @remotion/captions). Imagens, vídeos e sons só de public/ com staticFile(); se não houver, desenhe com formas, gradientes e texto.') + '\n'
      + L('- Estilos inline (objetos style). Fonte: as do sistema (ex.: "Inter, system-ui, sans-serif") ou a que o estilo pedir, se for do sistema.') + '\n'
      + L('- interpolate: a faixa de entrada tem que ser crescente. Para algo que diminui (partícula subindo, contagem regressiva), inverta as duas listas juntas: interpolate(y, [0, h * 0.7, h + 30], [0, 1, 0]), nunca [h + 30, h * 0.7, 0]. Com valores calculados, garanta a ordem para qualquer duração.') + '\n'
      + L('- Termine a cena de um jeito que emende na próxima (a descrição diz como).') + '\n\n'
      + (plan.media?.length ? L('Mídia em public/ (use com staticFile, sem o "public/"; vídeo com <OffthreadVideo>, áudio com <Audio>, recorte com trimBefore/trimAfter em frames):') + '\n' + plan.media.map((f) => `- ${f.file}${f.duration ? ' (' + fmtDur(f.duration) + ')' : ''}${f.captions ? ' · ' + L('legenda: {0}', f.captions) : ''}`).join('\n') + '\n\n' : '')
      + L('Estilo comum a todas as cenas:') + '\n' + plan.style + '\n\n'
      + L('Roteiro completo (para continuidade; você escreve só a cena {0}):', sc.name) + '\n' + list + '\n\n'
      + L('Pode olhar o projeto antes (list_directory, read_file), mas seja breve. Quando o código estiver pronto, chame write_scene com o arquivo inteiro. Não escreva explicações.')
      + (skill ? '\n\n' + L('Boas práticas do Remotion (habilidade oficial):') + '\n' + skill : '');
    sm._msgs = [{ role: 'system', content: sys }, { role: 'user', content: L('Cena {0} ({1}s): {2}', sc.name, sc.seconds, sc.description) }];
  }
  const msgs = sm._msgs;
  const { tools: readTools } = await api('/api/tools', { groups: ['read'], mcp: [], skills: [], only: SCENE_TOOLS_READ });
  const tools = [...readTools, WRITE_SCENE];
  const st = teamStart(apiId);
  sm.runOn = teamRunOn(st);
  sm._sub = sm._sub || [];
  for (let step = 0; step < 10; step++) {
    if (tctx.signal.aborted) return { ok: false, content: L('Cancelado.') };
    const last = step === 9;
    if (last) msgs.push({ role: 'user', content: L('Último passo: chame write_scene agora com o código completo.') });
    const m = { content: '', reasoning: '', tool_calls: [] };
    await teamStep(st, msgs, tools, m, tctx, sm);
    const calls = m.tool_calls.filter((t) => t && t.function?.name);
    calls.forEach((t) => { if (!t.id) t.id = 'call_' + uid(); });
    const text = splitThink(m.content).text;
    if (!calls.length) {
      // respondeu com o código no texto em vez de chamar a ferramenta: aproveita se for um componente
      const code = (text.match(/```(?:tsx|ts|jsx|typescript)?\n([\s\S]*?)```/) || [])[1];
      if (code && code.includes(`export const ${sc.name}`)) calls.push({ id: 'call_' + uid(), function: { name: 'write_scene', arguments: JSON.stringify({ code }) } });
      else { msgs.push({ role: 'assistant', content: text }, { role: 'user', content: L('Chame write_scene com o código completo da cena.') }); continue; }
    }
    msgs.push({ role: 'assistant', content: text, tool_calls: calls.map((t) => ({ id: t.id, type: 'function', function: { name: t.function.name, arguments: validArgs(t.function.arguments, () => {}) } })) });
    let wrote = null;
    for (const t of calls) {
      const a = parseArgs(t.function.arguments) || {};
      const row = { name: t.function.name, summary: t.function.name === 'write_scene' ? path : toolSummary(t.function.name, a), status: 'running' };
      sm._sub.push(row); scheduleRender();
      let r;
      if (t.function.name === 'write_scene') {
        const code = String(a.code || '');
        if (!new RegExp(`export\\s+const\\s+${sc.name}\\b`).test(code)) r = { content: L('O arquivo precisa exportar: export const {0}: React.FC = () => ...', sc.name), isError: true };
        else {
          // ponto de restauração no cartão do video_scenes: desfazer volta as cenas
          r = await execTool('write_file', { path, content: code.endsWith('\n') ? code : code + '\n' }, {}, tctx, { _cpOwner: owner });
          if (!r.isError) wrote = code;
        }
      } else if (SCENE_TOOLS_READ.includes(t.function.name)) r = await execTool(t.function.name, a, {}, tctx, {});
      else r = { content: L('Ferramenta não disponível aqui. Use: {0}, write_scene', SCENE_TOOLS_READ.join(', ')), isError: true };
      row.status = r.isError ? 'error' : 'ok'; scheduleRender();
      msgs.push({ role: 'tool', tool_call_id: t.id, content: String(r.content).slice(0, 16000) });
    }
    if (wrote != null) {
      sm.sub = sm._sub.map((x) => ({ name: x.name, summary: x.summary, status: x.status }));
      return { ok: true, content: L('{0}: {1} linhas', path, wrote.split('\n').length) };
    }
  }
  return { ok: false, content: L('O subagente não gravou a cena.') };
}

/** A sequência das cenas (src/scenes/Video.tsx), com as medidas que o Root.tsx lê. */
function videoSeries(plan) {
  const total = plan.scenes.reduce((n, sc) => n + sceneFrames(sc, plan.fps), 0);
  return '// Gerado pelo llama studio (video_scenes): a ordem e a duração de cada cena.\n'
    + 'import { Series } from "remotion";\n'
    + plan.scenes.map((sc) => `import { ${sc.name} } from "./${sc.name}";`).join('\n') + '\n\n'
    + `export const VIDEO = { fps: ${plan.fps}, width: ${plan.width}, height: ${plan.height}, durationInFrames: ${total} };\n\n`
    + 'export const Video: React.FC = () => {\n  return (\n    <Series>\n'
    + plan.scenes.map((sc) => `      <Series.Sequence durationInFrames={${sceneFrames(sc, plan.fps)}}>\n        <${sc.name} />\n      </Series.Sequence>`).join('\n')
    + '\n    </Series>\n  );\n};\n';
}

/** Erros do tsc por cena: { Abertura: ['src/scenes/Abertura.tsx(12,5): ...'], _outros: [...] }. */
function tscByScene(out, names) {
  const by = {};
  for (const line of String(out).split(/\r?\n/)) {
    if (!/error TS\d+/.test(line)) continue;
    const m = line.match(/src[\\/]scenes[\\/](\w+)\.tsx\(/);
    const k = m && names.includes(m[1]) ? m[1] : '_outros';
    (by[k] ||= []).push(line.trim());
  }
  return by;
}

async function runVideoScenes(args, tctx, tmsg) {
  const proj = projectOf(tctx.conv);
  const vid = proj?.video;
  if (!vid) return { content: L('video_scenes só funciona numa conversa de projeto de vídeo (abra pela página Vídeos › Conversa do projeto).'), isError: true };
  const plan = {
    style: String(args.style || '').trim(),
    fps: Math.max(1, Math.min(120, Number(args.fps) || 30)),
    width: Math.max(16, Math.min(7680, Number(args.width) || 1920)),
    height: Math.max(16, Math.min(7680, Number(args.height) || 1080)),
    scenes: (Array.isArray(args.scenes) ? args.scenes : []).map((s) => ({ name: String(s?.name || '').trim(), seconds: Math.max(0.2, Math.min(600, Number(s?.seconds) || 3)), description: String(s?.description || '').trim() })),
  };
  const bad = plan.scenes.filter((s) => !/^[A-Z][A-Za-z0-9]{0,40}$/.test(s.name) || s.name === 'Video');
  if (!plan.scenes.length) return { content: L('Passe pelo menos uma cena em scenes.'), isError: true };
  if (plan.scenes.length > 30) return { content: L('No máximo 30 cenas por vez.'), isError: true };
  if (bad.length) return { content: L('Nomes de cena inválidos: {0}. Use PascalCase só com letras e números (ex.: Abertura, Grafico2), sem "Video".', bad.map((s) => s.name || '""').join(', ')), isError: true };
  if (new Set(plan.scenes.map((s) => s.name)).size !== plan.scenes.length) return { content: L('Há nomes de cena repetidos.'), isError: true };
  try { plan.media = (await api('/api/videos/media', { id: vid })).files.filter((f) => f.kind !== 'other'); } catch { plan.media = []; }
  const only = Array.isArray(args.only) && args.only.length ? plan.scenes.filter((s) => args.only.includes(s.name)) : plan.scenes;
  if (!only.length) return { content: L('Nenhuma cena de only está em scenes.'), isError: true };

  // o cartão mostra cada cena como um agente da equipe
  tmsg.subs = only.map((sc, i) => ({ tool_call_id: `${tmsg.tool_call_id}-scene-${i}`, status: 'queued', task: `${sc.name} · ${sc.seconds}s`, where: '' }));
  scheduleRender();
  const results = new Array(only.length);
  const write = (idxs) => teamRun(idxs.length, async (k, apiId) => {
    const i = idxs[k], sc = only[i], sm = tmsg.subs[i];
    sm.status = 'running'; scheduleRender();
    let r;
    try { r = await runSceneWriter(sc, plan, tctx, sm, apiId, tmsg); }
    catch (e) { if (tctx.signal.aborted) throw e; r = { ok: false, content: String(e.message || e) }; }
    results[i] = r; sm.status = r.ok ? 'ok' : 'error'; sm.content = r.content; scheduleRender();
  }, tctx.signal);
  await write(only.map((_, i) => i));
  if (tctx.signal.aborted) return { content: L('Cancelado.'), isError: true };

  // sequência + composição no Root (uma vez)
  const lines = [];
  const w = await execTool('write_file', { path: 'src/scenes/Video.tsx', content: videoSeries(plan) }, {}, tctx, tmsg);
  if (w.isError) lines.push(L('Não consegui gravar src/scenes/Video.tsx: {0}', w.content));
  try { const r = await api('/api/videos/wire', { id: vid }); if (r.changed) lines.push(L('Registrei a composição "Video" em src/Root.tsx.')); }
  catch (e) { lines.push(L('Registre a composição você mesmo em src/Root.tsx (importe Video e VIDEO de "./scenes/Video"): {0}', e.message)); }

  // tipos: até 2 rodadas devolvendo os erros a quem escreveu cada cena
  let errs = {}, checked = false;
  for (let round = 0; round < 3; round++) {
    tmsg.phase = L('Conferindo os tipos...'); scheduleRender();
    let c;
    try { c = await api('/api/videos/check', { id: vid }); } catch (e) { lines.push(L('Não consegui conferir os tipos: {0}', e.message)); break; }
    checked = true;
    errs = c.ok ? {} : tscByScene(c.out, plan.scenes.map((s) => s.name));
    const fix = only.map((sc, i) => (errs[sc.name] && results[i]?.ok ? i : -1)).filter((i) => i >= 0);
    if (!fix.length || round === 2 || tctx.signal.aborted) break;
    for (const i of fix) {
      const sm = tmsg.subs[i];
      sm._msgs?.push({ role: 'user', content: L('O tsc encontrou erros na sua cena. Corrija e chame write_scene de novo com o arquivo inteiro:\n{0}', errs[only[i].name].slice(0, 12).join('\n')) });
      sm.status = 'queued'; sm.fixes = (sm.fixes || 0) + 1;
    }
    tmsg.phase = L('Corrigindo {0} cena(s)...', fix.length); scheduleRender();
    await write(fix);
  }

  // em execução: o que o tsc não vê (interpolate fora de ordem, undefined, arquivo que falta). Até 2 cenas
  // voltam para quem as escreveu; o resto vai no relatório para o modelo da conversa
  let smoke = null;
  if (checked && !Object.keys(errs).length) {
    for (let round = 0; round < 3 && !tctx.signal.aborted; round++) {
      tmsg.phase = L('Testando o vídeo rodando...'); scheduleRender();
      try { smoke = await api('/api/videos/smoke', { id: vid }); } catch (e) { smoke = { ok: false, message: e.message, skipped: true }; break; }
      if (smoke.ok) break;
      const i = only.findIndex((sc) => sc.name === smoke.scene);
      if (i < 0 || round === 2 || !results[i]?.ok) break;
      const sm = tmsg.subs[i];
      sm._msgs?.push({ role: 'user', content: L('Sua cena quebra ao renderizar (quadro {0} do vídeo, {1}): {2}\nCorrija e chame write_scene de novo com o arquivo inteiro.', smoke.frame ?? '?', smoke.at || only[i].name, smoke.message) });
      sm.status = 'queued'; sm.fixes = (sm.fixes || 0) + 1;
      tmsg.phase = L('Corrigindo {0}...', only[i].name); scheduleRender();
      await write([i]);
      // a correção não pode ter quebrado os tipos
      try { const c = await api('/api/videos/check', { id: vid }); errs = c.ok ? {} : tscByScene(c.out, plan.scenes.map((s) => s.name)); } catch { /* segue */ }
      if (Object.keys(errs).length) break;
    }
  }
  tmsg.phase = '';

  // a página Vídeos relista as composições (a "Video" acabou de entrar)
  delete VID.comps[vid]; delete VID.compErr[vid];
  const total = plan.scenes.reduce((n, sc) => n + sceneFrames(sc, plan.fps), 0);
  const rows = only.map((sc, i) => {
    const sm = tmsg.subs[i], r = results[i];
    const e = errs[sc.name];
    const state = !r?.ok ? L('falhou: {0}', String(r?.content || '').slice(0, 160)) : e ? L('{0} erro(s) de tipo', e.length) : sm.fixes ? L('ok (corrigida {0}x)', sm.fixes) : 'ok';
    return `| ${sc.name} | ${sc.seconds}s | ${teamBy(sm)} | ${state} |`;
  });
  const left = Object.entries(errs).flatMap(([, v]) => v).slice(0, 20);
  const content = `# ${L('Cenas do vídeo')}\n\n| ${L('cena')} | ${L('duração')} | ${L('escrita por')} | ${L('estado')} |\n|---|---|---|---|\n${rows.join('\n')}\n\n`
    + L('Sequência: src/scenes/Video.tsx ({0} cenas, {1} frames = {2}s a {3} fps, {4}x{5}).', plan.scenes.length, total, (total / plan.fps).toFixed(1), plan.fps, plan.width, plan.height) + '\n'
    + (lines.length ? lines.join('\n') + '\n' : '')
    + (!checked ? '' : left.length ? '\n' + L('Erros de tipo que sobraram (corrija você com edit_file):') + '\n```\n' + left.join('\n') + '\n```\n' : L('Tipos: ok.') + '\n')
    + (!smoke ? '' : smoke.ok ? L('Teste rodando (um quadro por segundo): ok.') + '\n' : smoke.skipped ? L('Não consegui testar o vídeo rodando: {0}', smoke.message) + '\n'
      : '\n' + L('O vídeo quebra ao rodar, no quadro {0} ({1}): {2}\nCorrija com edit_file e confira com video_check.', smoke.frame ?? '?', smoke.at || smoke.scene || '?', smoke.message) + '\n')
    + '\n' + L('A prévia do Remotion Studio atualiza sozinha (composição "Video"). Para ajustar uma cena, edite o arquivo dela ou chame video_scenes de novo com a lista completa e only com os nomes. Para gerar o MP4, o usuário usa Renderizar na página Vídeos.');
  const failed = only.filter((_, i) => !results[i]?.ok).length;
  return { content, isError: failed === only.length };
}

/* ------------------------------------------------------------ mídia do projeto (public/) */
const WHISPER_LABEL = { base: 'base · 150 MB', small: 'small · 470 MB', medium: 'medium · 1,5 GB', 'large-v3-turbo': 'large-v3-turbo · 1,6 GB' };

function fmtDur(sec) {
  if (sec == null || !isFinite(sec)) return '';
  const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec - Math.floor(sec / 60) * 60;
  const ss = (s < 10 ? '0' : '') + s.toFixed(1).replace(/\.0$/, '');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

function mediaUrl(id, file, dl) {
  const f = String(file).replace(/^public\//, '');
  return `/api/videos/file?id=${encodeURIComponent(id)}&in=public&f=${encodeURIComponent(f)}${dl ? '&dl=1' : ''}`;
}

/** Envia arquivos para public/ (direto para o disco, sem limite de tamanho), com progresso. */
function uploadMedia(p, files) {
  if (VID.up) return;
  const list = [...files];
  const one = (f) => new Promise((ok, fail) => {
    const x = new XMLHttpRequest();
    x.open('POST', `/api/videos/upload?id=${encodeURIComponent(p.id)}&name=${encodeURIComponent(f.name)}`);
    x.setRequestHeader('X-Studio', '1');
    x.upload.onprogress = (e) => { if (e.lengthComputable) { VID.up = { project: p.id, name: f.name, pct: Math.round(e.loaded / e.total * 100) }; drawUpload(); } };
    x.onload = () => (x.status < 300 ? ok() : fail(new Error((() => { try { return JSON.parse(x.responseText).error; } catch { return 'HTTP ' + x.status; } })())));
    x.onerror = () => fail(new Error(L('Falha ao enviar {0}', f.name)));
    x.send(f);
  });
  (async () => {
    for (const f of list) {
      VID.up = { project: p.id, name: f.name, pct: 0 }; drawUpload();
      try { await one(f); } catch (e) { toast(e.message, 'err'); }
    }
    VID.up = null; delete VID.media[p.id];
    if (S.view === 'videos') drawVideos();
  })();
}
function drawUpload() {
  if (!videosPage) return;
  const upload = VID.up;
  videosPage.upload = upload && videosPage.project?.id === upload.project
    ? { text: L('Enviando {0}... {1}%', upload.name, upload.pct), percent: upload.pct } : null;
}

function videoMediaData(project) {
  const media = VID.media[project.id];
  if (media === undefined && project.ready) {
    VID.media[project.id] = null;
    api('/api/videos/media', { id: project.id }).then((result) => {
      VID.media[project.id] = result;
      if (S.view === 'videos') drawVideos();
    }).catch(() => {
      VID.media[project.id] = { files: [] };
      if (S.view === 'videos') drawVideos();
    });
  }
  const active = (VID.data?.jobs || []).some((job) => job.kind === 'captions' && !job.done);
  const model = S.settings.whisperModel || 'small';
  const language = S.settings.whisperLang ?? 'pt';
  function set(key, value) {
    S.settings[key] = value;
    store.set('settings', S.settings);
    drawVideos();
  }
  return {
    ready: project.ready, loaded: !!media, whisperInstalled: !!media?.whisperInstalled, model, language,
    models: (media?.whisperModels || ['base', 'small', 'medium', 'large-v3-turbo']).map((id) =>
      [id, (WHISPER_LABEL[id] || id) + (media?.models?.includes(id) ? ' ✓' : '')]),
    setModel: (value) => set('whisperModel', value), setLanguage: (value) => set('whisperLang', value),
    add: (files) => uploadMedia(project, files),
    items: (media?.files || []).map((item) => ({
      path: item.file, name: item.file.replace(/^public\//, ''), kind: item.kind,
      src: mediaUrl(project.id, item.file) + (item.kind === 'video' ? '#t=1' : ''),
      icon: svg(item.kind === 'audio' ? 'mic' : 'file'),
      selected: VID.watch?.project === project.id && VID.watch.file === item.file,
      detail: [fmtBytes(item.size), item.duration ? fmtDur(item.duration) : ''].filter(Boolean).join(' · '),
      watch: () => watchVideo(project, item.file, 'public'),
      captions: item.captions ? mediaUrl(project.id, item.captions.replace(/\.json$/, '.srt'), true) : '',
      actions: [
        item.captions && videoAction('edit', L('Corrigir a legenda'), 'edit', () => editCaptions(project, item.file),
          { class: 'icon-btn sm', iconOnly: true }),
        ['video', 'audio'].includes(item.kind) && videoAction('captions', item.captions ? L('Refazer legendas') : L('Gerar legendas'), 'captions',
          () => generateProjectCaptions(project.id, item.file, model, language), {
            disabled: active, class: 'btn sm', title: L('Transcrever a fala com o Whisper (no seu PC)'),
          }),
      ].filter(Boolean),
    })),
  };
}

async function generateProjectCaptions(id, file, model, language) {
  try { await api('/api/videos/captions', { id, file, model, lang: language }); await refreshVideoData(); }
  catch (error) { toast(error.message, 'err'); }
}

/* ------------------------------------------------------------ ferramentas: video_look e video_captions */

/** Junta os quadros numa folha (4 colunas) com o tempo de cada um no canto: uma imagem só para o modelo. */
async function contactSheet(frames, cols = 4) {
  const imgs = await Promise.all(frames.map((f) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = f.data; })));
  const ok = imgs.map((im, k) => im && { im, t: frames[k].t }).filter(Boolean);
  if (!ok.length) return null;
  const w = ok[0].im.naturalWidth, hh = ok[0].im.naturalHeight, gap = 4;
  const rows = Math.ceil(ok.length / cols), c = Math.min(cols, ok.length);
  const cv = document.createElement('canvas');
  cv.width = c * w + (c - 1) * gap; cv.height = rows * hh + (rows - 1) * gap;
  const g = cv.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height);
  const fs = Math.max(14, Math.round(w / 14));
  g.font = `600 ${fs}px Inter, system-ui, sans-serif`; g.textBaseline = 'top';
  ok.forEach(({ im, t }, k) => {
    const x = (k % cols) * (w + gap), y = Math.floor(k / cols) * (hh + gap);
    g.drawImage(im, x, y, w, hh);
    const label = `${fmtDur(t)} · ${Math.round(t)}s`, tw = g.measureText(label).width;
    g.fillStyle = 'rgba(0,0,0,.72)'; g.fillRect(x + 6, y + 6, tw + 12, fs + 8);
    g.fillStyle = '#ffd84d'; g.fillText(label, x + 12, y + 10);
  });
  return cv.toDataURL('image/jpeg', 0.82);
}

/** Linhas da legenda (Caption[] do Remotion) agrupadas como no .srt. */
function captionLines(caps) {
  const lines = []; let cur = null;
  for (const c of caps || []) {
    if (!cur || (cur.text + c.text).trim().length > 42 || c.endMs - cur.startMs > 3500) { if (cur) lines.push(cur); cur = { startMs: c.startMs, endMs: c.endMs, text: String(c.text).trimStart() }; }
    else { cur.text += c.text; cur.endMs = c.endMs; }
  }
  if (cur) lines.push(cur);
  return lines;
}

async function videoProjectOf(tctx) {
  const vid = projectOf(tctx.conv)?.video;
  if (!vid) throw new Error(L('Esta ferramenta só funciona numa conversa de projeto de vídeo (abra pela página Vídeos › Conversa do projeto).'));
  return vid;
}

async function runVideoLook(args, tctx, tmsg) {
  let vid;
  try { vid = await videoProjectOf(tctx); } catch (e) { return { content: e.message, isError: true }; }
  let file = String(args.file || '').trim().replace(/^\.?\//, '');
  const count = Math.max(1, Math.min(24, Number(args.count) || 12));
  const from = Math.max(0, Number(args.from) || 0), to = Math.max(0, Number(args.to) || 0);
  let r;
  try { r = await api('/api/videos/frames', { id: vid, file, count, from, to, width: 360 }); }
  catch (e) { return { content: e.message, isError: true }; }
  const sheets = [];
  for (let i = 0; i < r.frames.length; i += 12) sheets.push(await contactSheet(r.frames.slice(i, i + 12)));
  const times = r.frames.map((f) => `${f.t.toFixed(1)}s`);
  const asked = file; file = r.file || file;
  let text = (asked !== file ? L('("{0}" não existe com esse nome; usei {1}.) ', asked, file) : '') + L('{0}: {1} de duração. {2} quadros em {3} folha(s), da esquerda para a direita e de cima para baixo, cada um com o tempo no canto: {4}.', file, r.duration ? `${r.duration.toFixed(1)}s (${fmtDur(r.duration)})` : '?', r.frames.length, sheets.length, times.join(', ')) + ' ' + L('Na lista de edição, use os tempos em segundos (175.5) ou como texto "2:55.5"; nunca 2.55 para dizer 2:55.');
  // a fala do trecho, se o vídeo já tem legenda
  const stem = file.split('/').pop().replace(/\.[^.]+$/, '');
  try {
    const res = await fetch(mediaUrl(vid, `captions/${stem}.json`));
    if (res.ok) {
      const end = to || r.duration || 1e9;
      const lines = captionLines(await res.json()).filter((l) => l.endMs / 1000 >= from && l.startMs / 1000 <= end).slice(0, 80);
      if (lines.length) text += '\n\n' + L('Fala nesse trecho (da legenda):') + '\n' + lines.map((l) => `[${(l.startMs / 1000).toFixed(1)}s] ${l.text.trim()}`).join('\n');
    }
  } catch { /* sem legenda */ }
  const imgs = sheets.filter(Boolean);
  if (visionOn(tctx?.conv)) return { content: text, isError: false, images: imgs };
  // o modelo da conversa não enxerga: uma API da equipe (ou outra pronta) que enxergue descreve os quadros
  const seer = [...apiForAll('explorer'), ...(S.info.apis || []).filter((a) => a.ready).map((a) => a.id)].map(apiById).find((a) => a?.vision && !apiCooled(a.id));
  if (!seer) return { content: text + '\n\n' + L('O modelo desta conversa não recebe imagens, e nenhuma API marcada como "Aceita imagens" está disponível para descrever os quadros. Os tempos e a fala acima ainda servem para planejar os cortes.'), isError: false };
  tmsg.phase = L('{0} está descrevendo os quadros...', apiLabel(seer)); scheduleRender();
  const m = { content: '', reasoning: '', tool_calls: [] };
  try {
    await streamApi([{ role: 'user', content: [{ type: 'text', text: L('Descreva o que aparece em cada quadro destas folhas, um por linha começando pelo tempo escrito no canto do quadro. Diga pessoas, textos na tela, ambiente, cortes de cena, telas pretas ou borradas. Seja objetivo.') }, ...imgs.map((url) => ({ type: 'image_url', image_url: { url } }))] }], [], m, tctx.signal, null, { _p: seer.id, _timeout: 120000 });
  } catch (e) { tmsg.phase = ''; return { content: text + '\n\n' + L('Não consegui a descrição dos quadros ({0}).', e.message), isError: false }; }
  tmsg.phase = '';
  tmsg._images = imgs;
  return { content: text + '\n\n' + L('O que aparece (descrito por {0}):', `${apiLabel(seer)} · ${seer.model}`) + '\n' + splitThink(m.content).text.trim(), isError: false };
}

async function runVideoCaptions(args, tctx, tmsg) {
  let vid;
  try { vid = await videoProjectOf(tctx); } catch (e) { return { content: e.message, isError: true }; }
  const file = String(args.file || '').trim().replace(/^\.?\//, '');
  const model = String(args.model || S.settings.whisperModel || 'small');
  const lang = String(args.language ?? S.settings.whisperLang ?? 'pt');
  let start;
  try { start = await api('/api/videos/captions', { id: vid, file, model, lang }); } catch (e) { return { content: e.message, isError: true }; }
  let j;
  for (;;) {
    if (tctx.signal.aborted) return { content: L('Cancelado. As legendas continuam sendo geradas na página Vídeos.'), isError: true };
    await new Promise((r) => setTimeout(r, 1500));
    try { j = await api('/api/videos/job?id=' + encodeURIComponent(start.job)); } catch { continue; }
    const pct = Math.round((j.progress || 0) * 100);
    const stage = (j.progress || 0) < 0.1 ? L('instalando o Whisper') : j.progress < 0.4 ? L('baixando o modelo {0}', model) : L('transcrevendo');
    tmsg.phase = `${stage} · ${pct}%`; scheduleRender();
    if (j.done || j.missing) break;
  }
  tmsg.phase = '';
  if (!j.ok) return { content: j.err || L('As legendas falharam:\n{0}', String(j.log || '').split('\n').slice(-12).join('\n')), isError: true };
  delete VID.media[vid];
  const srtPath = start.out.replace(/\.json$/, '.srt');
  let preview = '';
  try { const res = await fetch(mediaUrl(vid, srtPath.replace(/^public\//, ''))); if (res.ok) preview = (await res.text()).split('\n\n').slice(0, 25).join('\n\n'); } catch { /* sem prévia */ }
  return {
    content: L('Legendas prontas: {0} (palavras com startMs/endMs, formato Caption do @remotion/captions) e {1}.', start.out, srtPath) + '\n\n'
      + L('Para usar numa cena: carregue com fetch(staticFile("{0}")) dentro de delayRender/continueRender (ou useDelayRender) e mostre o trecho em que startMs <= tempo atual < endMs; para legendas no estilo TikTok, createTikTokStyleCaptions de "@remotion/captions" agrupa as palavras em páginas.', start.out.replace(/^public\//, '')) + '\n\n'
      + (preview ? L('Começo do .srt:') + '\n```\n' + preview + '\n```' : ''),
    isError: false,
  };
}

/** video_check: tipos (tsc) e o teste rodando, para o modelo conferir depois de editar à mão. */
async function runVideoCheck(args, tctx, tmsg) {
  let vid;
  try { vid = await videoProjectOf(tctx); } catch (e) { return { content: e.message, isError: true }; }
  tmsg.phase = L('Conferindo os tipos...'); scheduleRender();
  let c;
  try { c = await api('/api/videos/check', { id: vid }); } catch (e) { tmsg.phase = ''; return { content: L('Não consegui conferir os tipos: {0}', e.message), isError: true }; }
  if (!c.ok) {
    tmsg.phase = '';
    const lines = String(c.out).split(/\r?\n/).filter((l) => /error TS\d+/.test(l)).slice(0, 25);
    return { content: L('Erros de tipo (corrija antes do teste rodando):') + '\n```\n' + (lines.join('\n') || String(c.out).slice(0, 3000)) + '\n```', isError: true };
  }
  tmsg.phase = L('Testando o vídeo rodando...'); scheduleRender();
  let r;
  try { r = await api('/api/videos/smoke', { id: vid, comp: String(args.composition || 'Video') }); } catch (e) { tmsg.phase = ''; return { content: L('Tipos: ok. Não consegui testar o vídeo rodando: {0}', e.message), isError: true }; }
  tmsg.phase = '';
  delete VID.comps[vid];
  if (r.ok) return { content: L('Tipos: ok. Teste rodando (um quadro por segundo): ok.'), isError: false };
  return { content: L('Tipos: ok. O vídeo quebra ao rodar, no quadro {0} ({1}): {2}', r.frame ?? '?', r.at || r.scene || '?', r.message), isError: true };
}

/* ------------------------------------------------------------ edição de vídeos de verdade (video_edit, video_find) */

/** video_edit: o studio confere e grava a lista de edição, registra a composição e testa. */
async function runVideoEdit(args, tctx, tmsg) {
  let vid;
  try { vid = await videoProjectOf(tctx); } catch (e) { return { content: e.message, isError: true }; }
  const name = String(args.name || '').trim();
  let edl = args.edl;
  if (typeof edl === 'string') { try { edl = JSON.parse(edl); } catch { return { content: L('edl precisa ser um objeto JSON.'), isError: true }; } }
  tmsg.phase = L('Conferindo a lista de edição...'); scheduleRender();
  let r;
  try { r = await api('/api/videos/edit', { id: vid, name, edl: edl || {} }); } catch (e) { tmsg.phase = ''; return { content: e.message, isError: true }; }
  if (!r.ok) { tmsg.phase = ''; return { content: L('A lista de edição tem problemas; corrija e chame de novo:') + '\n' + r.errors.map((x) => '- ' + x).join('\n'), isError: true }; }
  tmsg.edit = { name, seconds: r.seconds, clips: r.clips, width: r.width, height: r.height, cut: r.silenceCut };
  delete VID.comps[vid]; delete VID.compErr[vid];
  // tipos e o teste rodando, na composição nova
  tmsg.phase = L('Conferindo os tipos...'); scheduleRender();
  let check = '';
  try {
    const c = await api('/api/videos/check', { id: vid });
    if (!c.ok) check = L('Erros de tipo:') + '\n```\n' + String(c.out).split(/\r?\n/).filter((l) => /error TS\d+/.test(l)).slice(0, 15).join('\n') + '\n```';
    else {
      tmsg.phase = L('Testando o vídeo rodando...'); scheduleRender();
      const s = await api('/api/videos/smoke', { id: vid, comp: name });
      check = s.ok ? L('Teste rodando (um quadro por segundo): ok.') : L('O vídeo quebra ao rodar, no quadro {0} ({1}): {2}', s.frame ?? '?', s.at || '?', s.message);
    }
  } catch (e) { check = L('Não consegui testar o vídeo rodando: {0}', e.message); }
  tmsg.phase = '';
  const cut = r.silenceCut > 0.05 ? ' ' + L('Pausas cortadas: {0}s.', r.silenceCut.toFixed(1)) : '';
  const short = r.seconds < 12 ? '\n\n' + L('⚠ O vídeo ficou com só {0}s. Confira se from/to cobrem o momento inteiro (os tempos são do arquivo original; um corte de live costuma ter de 40 a 120 s). Se o pedido tinha uma duração, refaça com o trecho certo.', r.seconds.toFixed(1)) : '';
  return {
    content: L('Composição "{0}": {1}x{2}, {3} trecho(s), {4} no total.{5}', name, r.width, r.height, r.clips, fmtDur(r.seconds), cut) + '\n'
      + L('Lista gravada em {0} (dá para ajustar tempos ali com edit_file; o modelo de montagem é src/edit/EditVideo.tsx, não edite). A prévia do Remotion Studio mostra "{1}", e o usuário renderiza na página Vídeos; o MP4 sai em out/{1}-<data>.mp4 (para olhar, video_look com file "out/{1}" acha o mais recente).', r.file, name) + short + '\n\n' + check,
    isError: /quebra|Erros de tipo/.test(check),
  };
}

/** video_find: frase por frase com o tempo de cada uma (e busca por palavras), pela legenda. */
async function runVideoFind(args, tctx) {
  let vid;
  try { vid = await videoProjectOf(tctx); } catch (e) { return { content: e.message, isError: true }; }
  const query = String(args.query || '').trim();
  let r;
  try { r = await api('/api/videos/speech', { id: vid, file: String(args.file || ''), gap: Number(args.gap) || 0, from: Number(args.from) || 0, to: Number(args.to) || 0, query }); }
  catch (e) { return { content: e.message, isError: true }; }
  const line = (s) => `[${s.from.toFixed(1)}–${s.to.toFixed(1)}s | ${fmtDur(s.from)}] ${s.text}`;
  // cabe no contexto: o começo da lista e o aviso de como ver o resto
  let body = '', shown = 0;
  for (const s of r.segments) { const l = line(s) + '\n'; if (body.length + l.length > 14000) break; body += l; shown++; }
  const more = shown < r.segments.length ? '\n' + L('… mais {0} falas. Use from/to (ex.: a partir de {1}) ou query para ver o resto.', r.segments.length - shown, Math.floor(r.segments[shown].from)) : '';
  const sil = r.silences.filter((s) => s.to - s.from >= 1).slice(0, 60).map((s) => `${s.from.toFixed(1)}–${s.to.toFixed(1)}s`);
  const head = query
    ? L('public/{0}: {1} de {2} falas com "{3}".', r.file, r.segments.length, r.total, query)
    : L('public/{0}: {1} falas, frase por frase (tempos em segundos do arquivo | m:ss).', r.file, r.total);
  return {
    content: head + '\n\n' + (r.segments.length ? body + more : L('Nada encontrado. Tente outras palavras (sem acento também vale) ou veja a lista inteira sem query.'))
      + (!query && sil.length ? '\n\n' + L('Pausas de 1 s ou mais:') + ' ' + sil.join(', ') : '')
      + '\n\n' + L('Para um corte, o trecho começa alguns segundos antes da fala que dá contexto e termina logo depois da reação.'),
    isError: false,
  };
}

/** video_peaks: trechos barulhentos do áudio (tiros, explosões, gritos), que a legenda não pega. */
async function runVideoPeaks(args, tctx, tmsg) {
  let vid;
  try { vid = await videoProjectOf(tctx); } catch (e) { return { content: e.message, isError: true }; }
  if (tmsg) tmsg.phase = L('Medindo o áudio...');
  let r;
  try { r = await api('/api/videos/peaks', { id: vid, file: String(args.file || ''), from: Number(args.from) || 0, to: Number(args.to) || 0, min: Number(args.min) || 0 || undefined, top: Number(args.top) || undefined }); }
  catch (e) { if (tmsg) tmsg.phase = ''; return { content: e.message, isError: true }; }
  if (tmsg) tmsg.phase = '';
  const f = (x) => x.toFixed(1);
  const segs = r.segments.map((s, i) => L('{0}. {1}–{2}s ({3}) · pico em {4}s, +{5} dB · {6} pico(s)', i + 1, f(s.start), f(s.end), fmtDur(s.start), f(s.peak), f(s.over), s.hits));
  const loud = r.minutes.filter((m) => m.db >= 3).map((m) => `${fmtDur(m.t)} (+${f(m.db)} dB)`);
  return {
    content: L('public/{0}: {1} trecho(s) barulhento(s) em {2}; os {3} mais fortes (tempos em segundos do arquivo):', r.file, r.total, fmtDur(r.seconds), r.segments.length) + '\n'
      + (segs.length ? segs.join('\n') : L('Nenhum pico. Tente min menor (ex.: 5) ou veja se o vídeo tem som.'))
      + (loud.length ? '\n\n' + L('Minutos mais agitados que o normal: {0}', loud.join(', ')) : '')
      + '\n\n' + L('Vários picos seguidos costumam ser tiroteio, explosões ou gritaria; um pico isolado, um susto ou uma batida. Confirme cada trecho com video_look (from alguns segundos antes do início, to depois do fim) antes de usar.'),
    isError: false,
  };
}

/** video_thumbnail: um quadro com texto grande por cima, exportado em out/<name>.png. */
async function runVideoThumbnail(args, tctx, tmsg) {
  let vid;
  try { vid = await videoProjectOf(tctx); } catch (e) { return { content: e.message, isError: true }; }
  const name = String(args.name || '').trim();
  if (tmsg) { tmsg.phase = L('Gerando a miniatura...'); scheduleRender(); }
  let r;
  try { r = await api('/api/videos/thumbnail', { ...args, id: vid, name }); }
  catch (e) { if (tmsg) tmsg.phase = ''; return { content: e.message, isError: true }; }
  if (tmsg) tmsg.phase = '';
  if (!r.ok) return { content: L('A miniatura tem problemas; corrija e chame de novo:') + '\n' + (r.errors || []).map((x) => '- ' + x).join('\n'), isError: true };
  const text = L('Miniatura pronta: {0} (aparece na lista de vídeos da página Vídeos). A composição "{1}" fica no projeto: para ajustar, chame de novo com o mesmo name.', r.file, r.name);
  let img = null;
  try { const f = await api('/api/videos/frames', { id: vid, file: r.file, times: [0], width: 540 }); img = f.frames[0]?.data || null; } catch { /* sem prévia */ }
  if (img && tmsg) tmsg._images = [img];
  if (img && visionOn(tctx?.conv)) return { content: text + ' ' + L('Confira: texto legível, rosto ou ação visível, nada importante coberto.'), isError: false, images: [img] };
  return { content: text, isError: false };
}

/* ------------------------------------------------------------ corrigir a legenda à mão */
// Frase por frase (a mesma divisão do video_find): só as frases mudadas são gravadas; as palavras novas
// dividem o tempo da frase antiga. O .srt é refeito junto.
async function editCaptions(p, file) {
  let r;
  try { r = await api('/api/videos/speech', { id: p.id, file, gap: 0, from: 0, to: 0, query: '' }); }
  catch (e) { toast(e.message, 'err'); return; }
  const rows = r.segments.map((s) => ({ ...s, orig: s.text }));
  const list = h('div.cap-list');
  const filter = h('input.input', { placeholder: L('Filtrar frases...'), type: 'search' });
  const count = h('small.muted');
  const draw = () => {
    const q = norm(filter.value.trim());
    list.innerHTML = '';
    const shown = rows.filter((x) => !q || norm(x.text).includes(q) || norm(x.orig).includes(q)).slice(0, 400);
    for (const x of shown) {
      const ta = h('textarea.input.cap-text' + (x.text !== x.orig ? '.changed' : ''), { rows: 1, value: x.text });
      ta.addEventListener('input', () => { x.text = ta.value; ta.classList.toggle('changed', x.text.trim() !== x.orig.trim()); upd(); });
      const play = h('button.icon-btn.sm', { type: 'button', title: L('Ouvir este trecho no palco'), 'aria-label': L('Ouvir'), html: svg('play'), onclick: () => {
        VID.watch = { project: p.id, file, from: 'public' }; drawVideos();
        setTimeout(() => { const v = $('.vid-stage-media video, .vid-stage-media audio'); if (v) { v.currentTime = x.from; v.play().catch(() => {}); } }, 150);
      } });
      list.append(h('div.cap-row', null, h('code.cap-time', null, fmtDur(x.from)), ta, play));
    }
    if (rows.length > shown.length && !q) list.append(h('small.muted', null, L('Mostrando 400 de {0} frases: use o filtro para achar as outras.', rows.length)));
  };
  const changed = () => rows.filter((x) => x.text.trim() !== x.orig.trim() && x.text.trim());
  const upd = () => { const n = changed().length; count.textContent = n ? L('{0} frase(s) alterada(s)', n) : ''; save.disabled = !n; };
  filter.addEventListener('input', draw);
  const save = h('button.btn.primary', { type: 'button', disabled: true, onclick: async () => {
    save.disabled = true;
    try {
      const res = await api('/api/videos/captions-save', { id: p.id, file, edits: changed().map((x) => ({ from: x.from, to: x.to, text: x.text.trim() })) });
      toast(L('Legenda salva ({0} frase(s)). Os vídeos que usam esta legenda já mostram a correção.', res.changed));
      m.close();
    } catch (e) { toast(e.message, 'err'); save.disabled = false; }
  } }, L('Salvar'));
  const m = modal({
    title: L('Legenda de {0}', file.replace(/^public\//, '')), wide: true,
    body: h('div.cap-edit', null, h('p.muted.small', null, L('Corrija o que o Whisper errou (nomes, gírias, termos do jogo). Se mudar o número de palavras, o tempo da frase é dividido entre as palavras novas.')), filter, list),
    foot: [count, h('span.spacer'), h('button.btn', { type: 'button', onclick: () => m.close() }, L('Cancelar')), save],
  });
  draw();
}
