export { playMotion, slidePane, finishIfReduced } from './motion.js';
import { computed, createApp, h, nextTick, reactive, ref, render, shallowReactive, watch, watchEffect } from 'vue';
import ChatHeader from './ChatHeader.vue';
import ChatComposer from './ChatComposer.vue';
import ChatHistoryRail from './ChatHistoryRail.vue';
import SideNavigation from './SideNavigation.vue';
import ModelLoading from './ModelLoading.vue';
import WorkspacePanel from './WorkspacePanel.vue';
import ChatHome from './ChatHome.vue';
import ComposerNotices from './ComposerNotices.vue';
import MessageList from './messages/MessageList.vue';
import ToEndButton from './messages/ToEndButton.vue';
import Overlays from './overlays/Overlays.vue';
import VoiceMode from './voice/VoiceMode.vue';
export { encodeWav16k } from './voice/wav.js';
import InternalBrowser from './InternalBrowser.vue';
import WindowControls from './WindowControls.vue';
import SideButton from './SideButton.vue';
import StudioDialog from './StudioDialog.vue';
import ToastList from './ToastList.vue';
import ArtifactsPage from './ArtifactsPage.vue';
import PersonasPage from './PersonasPage.vue';
import SkillsPage from './SkillsPage.vue';
import ConnectorsPage from './ConnectorsPage.vue';
import SettingsNavigation from './SettingsNavigation.vue';
import SettingsContent from './SettingsContent.vue';
import PublishPage from './PublishPage.vue';
import PluginsPage from './PluginsPage.vue';
import AddonsPage from './AddonsPage.vue';
import UtilitiesPage from './UtilitiesPage.vue';
import ProcessesPage from './ProcessesPage.vue';
import CoordinationPage from './CoordinationPage.vue';
import CoordinationBoard from './CoordinationBoard.vue';
import ServerPage from './ServerPage.vue';
import BotsPage from './BotsPage.vue';
import VideosPage from './VideosPage.vue';
import MesaRedonda from './mesa/MesaRedonda.vue';
import './chat.css';

const localeRevision = ref(0);
export function refreshLocale() { localeRevision.value++; }
export { shallowReactive as observeState, watch as watchState };

export function deriveLocalized(build) {
  const current = computed(() => { localeRevision.value; return build(); });
  return () => current.value;
}

// Mantém a identidade das props de componentes já montados.
export function liveLabels(build) {
  const current = computed(() => { localeRevision.value; return build(); });
  const result = Array.isArray(current.value) ? [] : {};
  for (const key of Object.keys(current.value)) {
    Object.defineProperty(result, key, { enumerable: true, get: () => current.value[key] });
  }
  return result;
}

export function mountChatHeader(element, { title, ...props }) {
  const state = shallowReactive({
    title, details: [], coordination: null, hasHistory: false, browserOpen: false, browserTab: '', workspaceOpen: false,
    openMenu: null, menu: null,
  });
  createApp(ChatHeader, { ...props, state }).mount(element);

  return {
    setConversation(title, details) { state.title = title; state.details = details; },
    setCoordination(coordination) { state.coordination = coordination; },
    setHasHistory(visible) { state.hasHistory = visible; },
    setBrowserOpen(open) { state.browserOpen = open; },
    /** A aba da conversa no navegador interno: '' (nenhuma), 'open' (aberta) ou 'busy' (o agente está usando). */
    setBrowserTab(kind) { state.browserTab = kind; },
    setWorkspaceOpen(open) { state.workspaceOpen = open; },
    toggleMenu(id, buildMenu) {
      const wasOpen = state.openMenu === id;
      props.closeMenus();
      if (wasOpen) return;
      state.menu = buildMenu();
      state.openMenu = id;
    },
    closeMenu() { state.openMenu = null; state.menu = null; },
  };
}

export function mountChatComposer(element, { controls, ...props }) {
  const send = deriveLocalized(controls.send);
  const requests = deriveLocalized(controls.requests);
  const context = deriveLocalized(controls.context);
  const state = shallowReactive({
    model: {}, approvalShortcut: null, activeOptions: 0, optionsOpen: false, options: [],
    get send() { return send(); },
    get requests() { return requests(); },
    get context() { return context(); },
    mic: {}, ring: {}, progress: '0%',
    menu: null, mention: null, attachRev: 0, voiceOn: false, completion: '', completionTitle: '', dictation: null,
  });
  // o studio avisa que um anexo mudou fora do texto (achou o arquivo, por exemplo) aumentando state.attachRev
  const attachments = { ...props.attachments, revision: () => state.attachRev };
  createApp(ChatComposer, { ...props, attachments, state }).mount(element);
  return state;
}

/** O que fica acima da caixa de mensagem (faixas de status, plano, fila, avisos). Cada chave nula some. */
export function mountComposerNotices(element, { planModel, queueModel, agentsModel, rosterModel, boardModel, handoffModel, transferModel, ...props }) {
  const transfer = deriveLocalized(transferModel);
  const plan = deriveLocalized(planModel);
  const queue = deriveLocalized(queueModel);
  const roster = rosterModel ? deriveLocalized(rosterModel) : () => null;
  const board = boardModel ? deriveLocalized(boardModel) : () => null;
  const handoff = handoffModel ? deriveLocalized(handoffModel) : () => null;
  const agents = agentsModel ? deriveLocalized(agentsModel) : () => null;
  const state = shallowReactive({
    bg: null, goal: null, spec: null, fork: null, limit: null, readiness: null, focusReadiness: 0,
    get transfer() { return transfer(); },
    get plan() { return plan(); },
    get queue() { return queue(); },
    get agents() { return agents(); },
    get roster() { return roster(); },
    get board() { return board(); },
    get handoff() { return handoff(); },
  });
  createApp(ComposerNotices, { ...props, state }).mount(element);
  return state;
}

export function mountChatHome(element, { thinkIndex, ...props }) {
  const state = shallowReactive({ data: null, menu: null, thinkIndex, effortNote: '' });
  watch(() => state.data === null, (hidden) => { element.hidden = hidden; }, { immediate: true, flush: 'sync' });
  createApp(ChatHome, { ...props, state }).mount(element);
  return state;
}

export function createOnboardingState() {
  return shallowReactive({ busy: false, ready: false, status: '', error: '' });
}

export function mountStudioDialog(element, model) {
  const state = shallowReactive({ closing: false, draft: model.prompt?.value ?? '' });
  render(h(StudioDialog, { model, state }), element);
  return { state, unmount() { render(null, element); } };
}

let toastId = 0;
let notifications;
export function showToast(element, item, duration) {
  if (!notifications) {
    notifications = reactive([]);
    createApp(ToastList, { notifications }).mount(element);
  }
  const id = ++toastId;
  const dismiss = () => {
    const index = notifications.findIndex((toast) => toast.id === id);
    if (index !== -1) notifications.splice(index, 1);
  };
  // aviso com ação (Desfazer): tocar roda a ação e fecha o aviso
  const action = item.action ? { label: item.action.label, run: () => { dismiss(); item.action.run(); } } : null;
  notifications.push({ id, ...item, action });
  if (duration) setTimeout(dismiss, duration);
  return dismiss;
}

export function mountArtifactsPage(element, props) {
  const state = shallowReactive({ items: [], loading: false, error: '' });
  createApp(ArtifactsPage, { ...props, state }).mount(element);
  return state;
}

export function mountPersonasPage(element, props) {
  const state = shallowReactive({ items: [], defaultId: null });
  createApp(PersonasPage, { ...props, state }).mount(element);
  return state;
}

export function mountSkillsPage(element, props) {
  const state = shallowReactive({ items: [], dirs: [], loading: false });
  createApp(SkillsPage, { ...props, state }).mount(element);
  return state;
}

export function mountConnectorsPage(element, props) {
  const state = shallowReactive({ items: [], memory: '' });
  createApp(ConnectorsPage, { ...props, state }).mount(element);
  return state;
}

export function mountSettingsNavigation(element, props) {
  const state = shallowReactive({ groups: [], active: '', query: '' });
  createApp(SettingsNavigation, { ...props, state }).mount(element);
  return state;
}

export function renderSettingsContent(element, page) {
  render(h(SettingsContent, { page }), element);
}

export function settingsItem(item) { return shallowReactive(item); }

export function mountPublishPage(element, props) {
  const state = shallowReactive({
    provider: 'github', tokens: {}, busy: false, path: '', analyzedPath: '', analysis: null, choices: [], steps: null,
    repoName: '', description: '', private: true, lfs: false, result: null,
  });
  createApp(PublishPage, { ...props, state }).mount(element);
  return state;
}

export function mountPluginsPage(element, props) {
  const state = shallowReactive({ plugins: [], markets: [], suggestions: [] });
  createApp(PluginsPage, { ...props, state }).mount(element);
  return state;
}

export function mountAddonsPage(element, props) {
  const state = shallowReactive({ sections: [] });
  createApp(AddonsPage, { ...props, state }).mount(element);
  return state;
}

export function mountUtilitiesPage(element, props) {
  const state = shallowReactive({
    options: [], programs: { items: [] }, rules: { items: [], runs: [], loading: true, error: '' },
  });
  createApp(UtilitiesPage, { ...props, state }).mount(element);
  return state;
}

export function mountProcessesPage(element, { initialView, entries, ...props }) {
  const rows = deriveLocalized(() => entries(state.view));
  const state = shallowReactive({ view: initialView, get entries() { return rows(); }, error: '' });
  createApp(ProcessesPage, { ...props, state }).mount(element);
  return state;
}

export function mountCoordinationPage(element, props) {
  const state = shallowReactive({ items: [], selected: null, selectedActions: [], archive: [], archived: false, goal: null, board: null, orch: null, team: null });
  createApp(CoordinationPage, { ...props, state }).mount(element);
  return state;
}

export function renderCoordinationBoard(element, model) {
  render(h(CoordinationBoard, { key: model.id, model }), element);
}

export function mountServerPage(element, props) {
  const state = shallowReactive({ status: null, nim: null, models: { items: [], found: [] }, engines: null, fields: null, log: '', logCount: '' });
  createApp(ServerPage, { ...props, state }).mount(element);
  return state;
}

export function mountBotsPage(element, props) {
  const state = shallowReactive({ tab: 'mine', inbox: [], posts: [], loading: false, error: '', schedules: [], history: [], actions: [], notices: [], bots: [], selected: null, starter: null, designer: null, quietFrom: '', quietTo: '' });
  createApp(BotsPage, { ...props, state }).mount(element);
  return state;
}

export function mountVideosPage(element, props) {
  const state = shallowReactive({
    projects: [], creating: [], warnings: [], jobs: [], renders: [], project: null, stage: null, media: null,
    upload: null, loading: false, hasNode: false, newOpen: false,
  });
  createApp(VideosPage, { ...props, state }).mount(element);
  return state;
}

export function createBotTemplateFilter() { return reactive({ value: '' }); }

export const afterChatUpdate = nextTick;

/** Desenha a lista da conversa de forma síncrona (render() aplica as mudanças e roda os ganchos antes de voltar),
 *  então o código que mede a rolagem logo depois encontra o DOM atualizado. */
export function renderMessageList(element, props) {
  render(h(MessageList, props), element);
}

/** Modo conversa por voz; devolve o estado { on, reply }. `settings.cfg` é reativo (as escolhas de voz). */
export function mountVoiceMode(element, { settings, onToggle, ...props }) {
  const state = shallowReactive({ on: false, reply: null });
  const cfg = reactive(settings.cfg);
  // ligou ou desligou (inclusive sozinho, se o microfone for recusado): o studio acompanha
  watch(() => state.on, (on) => onToggle?.(on));
  createApp(VoiceMode, { ...props, state, settings: { ...settings, cfg } }).mount(element);
  return { state, cfg };
}

/** Camada de sobreposições (avisos dos robôs, galeria, menu flutuante, sombra de arrastar); devolve o estado. */
export function mountOverlays(element, props) {
  const state = shallowReactive({ notes: [], gallery: null, menu: null, ghost: null, proof: null });
  createApp(Overlays, { ...props, state }).mount(element);
  return state;
}

/** Botão "Ir para o fim"; devolve o estado { show, live }. */
export function mountToEnd(element, props) {
  const state = shallowReactive({ show: false, live: false });
  createApp(ToEndButton, { ...props, state }).mount(element);
  return state;
}

export function createCheckpointState(sectionOpen) {
  return reactive({ sectionOpen, open: new Set(), accepted: new Set(), diffs: new Map() });
}

/** Botões da janela sem moldura; devolve o estado { max }. */
export function mountWindowControls(element, props) {
  const state = shallowReactive({ max: false });
  createApp(WindowControls, { ...props, state }).mount(element);
  return state;
}

/** Botão do menu lateral; devolve o estado { expanded }. */
export function mountSideButton(element, props) {
  const state = shallowReactive({ expanded: false });
  createApp(SideButton, { ...props, state }).mount(element);
  return state;
}

export function mountInternalBrowser(element, { mode, ...props }) {
  const state = shallowReactive({ mode, address: '', url: '', hasPage: false, failed: false, takeover: false, cursor: null });
  const app = createApp(InternalBrowser, { ...props, state });
  app.mount(element);
  return { state, unmount: () => app.unmount() };
}

export function mountNavigation(element, { initialMore, ...props }) {
  const state = shallowReactive({
    active: 'chat', commands: false, more: initialMore, badges: reactive({}), videos: false, compact: false, query: '', rows: [],
    version: null, gettingStarted: null, serverStatus: null, update: null,
  });
  createApp(SideNavigation, { ...props, state }).mount(element);
  return state;
}

export function mountModelLoading(element, props) {
  const state = shallowReactive({ visible: false, model: '', stage: '', time: '', progress: null, steps: [], step: -1, log: '', error: '' });
  createApp(ModelLoading, { ...props, state }).mount(element);
  return state;
}

export function mountWorkspace(element, { gitModel, gitWriting, agentsModel, ...props }) {
  const git = deriveLocalized(() => gitModel(state.path));
  const agents = agentsModel ? deriveLocalized(agentsModel) : () => null;
  const state = shallowReactive({
    tab: 'files', explorer: 'tree', hidden: false, inert: false, pathName: '', path: '', hasArtifact: false,
    browserOpen: false, browserLabel: '', browserTitle: '', selected: '', tree: [], treeError: '',
    busyRows: [], busyPaths: [], marks: new Map(), markedFolders: new Set(),
    get git() { return git(); }, get gitWriting() { return gitWriting(); },
    get agents() { return agents(); },
    changes: {}, notebook: {}, preview: null, artifact: {},
  });
  watchEffect(() => {
    element.classList.toggle('hidden', state.hidden);
    element.inert = state.inert;
    element.classList.toggle('tab-activity', state.tab !== 'files');
    element.classList.toggle('tab-artifact', state.tab === 'artifact');
    element.classList.toggle('tab-browser', state.tab === 'browser');
    element.classList.toggle('has-art', state.hasArtifact || state.tab === 'artifact');
    element.classList.toggle('has-browser', state.browserOpen || state.tab === 'browser');
  }, { flush: 'sync' });
  createApp(WorkspacePanel, { ...props, state }).mount(element);
  return state;
}

export function mountChatHistory(rail, { jumpTo, labels, onExpand, initialFilter }) {
  const state = shallowReactive({ turns: [], active: null, activity: null, expanded: false, filter: initialFilter });
  createApp(ChatHistoryRail, { state, jumpTo }).mount(rail);
  watch(() => state.turns.length < 2, (hidden) => { rail.hidden = hidden; }, { immediate: true });
  watch(() => [state.active, state.turns], () => {
    if (state.active == null) return;
    const mark = rail.querySelector(`[data-turn="${state.active}"]`);
    if (!mark || !rail.offsetWidth) return;
    const offset = mark.getBoundingClientRect().top - rail.getBoundingClientRect().top;
    if (offset < 0) rail.scrollTop += offset;
    else if (offset + mark.offsetHeight > rail.clientHeight) rail.scrollTop += offset + mark.offsetHeight - rail.clientHeight;
  }, { flush: 'post' });
  return {
    state,
    dialog: {
      state, labels, jumpTo,
      setExpanded(expanded) {
        state.expanded = expanded;
        if (expanded) onExpand();
      },
    },
    closeDialog() {
      state.expanded = false;
      state.activity = null;
    },
  };
}

/** Mesa Redonda (Fase 1): vista alternativa da conversa atual. O modelo vem
 *  de ui/js/20-mesa.js (estado existente do Studio); montar de novo a cada
 *  entrada refaz a animação de explosão/encaixe. */
export function mountMesa(element, { model, ...props }) {
  const revision = ref(0);
  const derived = deriveLocalized(() => { revision.value; return model(); });
  const state = shallowReactive({
    get title() { return derived().title; },
    get providers() { return derived().providers; },
    get mentionables() { return derived().mentionables; },
    get progress() { return derived().progress; },
    get apiNotice() { return derived().apiNotice; },
    get quickReplies() { return derived().quickReplies; },
    get backstage() { return derived().backstage; },
    get agents() { return derived().agents; },
    get result() { return derived().result; },
    get cards() { return derived().cards; },
    get postits() { return derived().postits; },
    get live() { return derived().live; },
    get draft() { return derived().draft; },
  });
  const app = createApp(MesaRedonda, { ...props, state });
  app.mount(element);
  return { state, refresh: () => revision.value++, unmount: () => app.unmount() };
}
