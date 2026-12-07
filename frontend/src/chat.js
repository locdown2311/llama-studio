import { createApp, h, nextTick, reactive, render, shallowReactive, shallowRef, watch, watchEffect } from 'vue';
import ChatHeader from './ChatHeader.vue';
import ChatComposer from './ChatComposer.vue';
import AssistantBubble from './AssistantBubble.vue';
import UserBubble from './UserBubble.vue';
import ChatCodeBlock from './ChatCodeBlock.vue';
import MessageActions from './MessageActions.vue';
import ToolStatus from './ToolStatus.vue';
import ToolGroupIndicator from './ToolGroupIndicator.vue';
import ChatHistoryRail from './ChatHistoryRail.vue';
import ChatHistoryDialog from './ChatHistoryDialog.vue';
import SideNavigation from './SideNavigation.vue';
import WorkspacePanel from './WorkspacePanel.vue';
import ChatHome from './ChatHome.vue';
import ComposerNotices from './ComposerNotices.vue';
import MessageList from './messages/MessageList.vue';
import ToEndButton from './messages/ToEndButton.vue';
import InternalBrowser from './InternalBrowser.vue';
import OnboardingDialog from './OnboardingDialog.vue';
import StudioDialog from './StudioDialog.vue';
import LegacyContent from './LegacyContent.vue';
import ToastList from './ToastList.vue';
import ArtifactContent from './ArtifactContent.vue';
import ArtifactsPage from './ArtifactsPage.vue';
import PersonasPage from './PersonasPage.vue';
import CalendarPage from './CalendarPage.vue';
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
import BotTemplates from './BotTemplates.vue';
import VideosPage from './VideosPage.vue';
import './chat.css';

export function mountChatHeader(element, { title, ...props }) {
  const state = shallowReactive({
    title, details: [], coordination: null, hasHistory: false, browserOpen: false, workspaceOpen: false,
    openMenu: null, menu: null,
  });
  createApp(ChatHeader, { ...props, state }).mount(element);

  return {
    setConversation(title, details) { state.title = title; state.details = details; },
    setCoordination(coordination) { state.coordination = coordination; },
    setHasHistory(visible) { state.hasHistory = visible; },
    setBrowserOpen(open) { state.browserOpen = open; },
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

export function mountChatComposer(element, { initialSend, ...props }) {
  const state = shallowReactive({
    model: {}, approvalShortcut: null, activeOptions: 0, optionsOpen: false, options: [],
    requests: null, context: null, mic: {}, send: initialSend, ring: {}, progress: '0%',
    menu: null, mention: null,
  });
  createApp(ChatComposer, { ...props, state }).mount(element);
  return state;
}

/** O que fica acima da caixa de mensagem (faixas de status, plano, fila, avisos). Cada chave nula some. */
export function mountComposerNotices(element, props) {
  const state = shallowReactive({
    bg: null, goal: null, spec: null, fork: null, plan: null, queue: null, limit: null, readiness: null, focusReadiness: 0,
  });
  createApp(ComposerNotices, { ...props, state }).mount(element);
  return state;
}

export function mountChatHome(element, { thinkIndex, ...props }) {
  const state = shallowReactive({ data: null, menu: null, thinkIndex });
  watch(() => state.data === null, (hidden) => { element.hidden = hidden; }, { immediate: true, flush: 'sync' });
  createApp(ChatHome, { ...props, state }).mount(element);
  return state;
}

export function createOnboardingState() {
  return shallowReactive({ busy: false, ready: false, status: '', error: '' });
}

export function mountOnboarding(element, props) {
  render(h(OnboardingDialog, props), element);
  return () => render(null, element);
}

export function mountStudioDialog(element, model) {
  const state = shallowReactive({ closing: false, draft: model.prompt?.value ?? '' });
  const content = model.mountContent ? document.createElement('div') : model.body;
  if (model.mountContent) content.className = 'tw:contents';
  const dispose = model.mountContent?.(content, model.close);
  render(h(StudioDialog, { model: { ...model, custom: !!model.mountContent }, state },
    content ? { default: () => h(LegacyContent, { nodes: content }) } : undefined), element);
  return { state, unmount() { dispose?.(); render(null, element); } };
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
  notifications.push({ id, ...item });
  if (duration) setTimeout(dismiss, duration);
  return dismiss;
}

export function mountArtifactContent(element, content) {
  render(h(ArtifactContent, { content }), element);
  return () => render(null, element);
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

export function mountCalendarPage(element, props) {
  const state = shallowReactive({ month: '', days: [], loading: false, error: '' });
  createApp(CalendarPage, { ...props, state }).mount(element);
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

export function mountProcessesPage(element, { initialView, ...props }) {
  const state = shallowReactive({ view: initialView, entries: [], error: '' });
  createApp(ProcessesPage, { ...props, state }).mount(element);
  return state;
}

export function mountCoordinationPage(element, props) {
  const state = shallowReactive({ items: [], selected: null, selectedActions: [], archive: [], archived: false, goal: null, board: null });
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
  const state = shallowReactive({ actions: [], notices: [], bots: [], selected: null, templates: null, quietFrom: '', quietTo: '' });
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

export function mountBotTemplates(element, model) {
  render(h(BotTemplates, { model }), element);
  return () => render(null, element);
}

const messageViews = {
  user: UserBubble, assistant: AssistantBubble, code: ChatCodeBlock, actions: MessageActions,
  'tool-status': ToolStatus, 'tool-group': ToolGroupIndicator,
};
const mountedViews = new WeakMap();
const ReactiveMessageView = {
  props: ['view'],
  setup(props) {
    return () => {
      const { kind, props: data } = props.view.value;
      return h(messageViews[kind], data);
    };
  },
};

export function updateMessageView(element, view) {
  if (!view) {
    render(null, element);
    mountedViews.delete(element);
    return;
  }
  const current = mountedViews.get(element);
  if (current) {
    current.value = view;
    return;
  }
  const state = shallowRef(view);
  mountedViews.set(element, state);
  render(h(ReactiveMessageView, { view: state }), element);
}

export const afterChatUpdate = nextTick;

/** Desenha a lista da conversa de forma síncrona (render() aplica as mudanças e roda os ganchos antes de voltar),
 *  então o código que mede a rolagem logo depois encontra o DOM atualizado. */
export function renderMessageList(element, props) {
  render(h(MessageList, props), element);
}

/** Botão "Ir para o fim"; devolve o estado { show, live }. */
export function mountToEnd(element, props) {
  const state = shallowReactive({ show: false, live: false });
  createApp(ToEndButton, { ...props, state }).mount(element);
  return state;
}

export function createCheckpointState(sectionOpen) {
  return reactive({ sectionOpen, open: new Set(), diffs: new Map() });
}

export function mountInternalBrowser(element, { mode, ...props }) {
  const state = shallowReactive({ mode, address: '', url: '', hasPage: false, failed: false, takeover: false });
  const app = createApp(InternalBrowser, { ...props, state });
  app.mount(element);
  return { state, unmount: () => app.unmount() };
}

export function mountNavigation(element, { initialMore, ...props }) {
  const state = shallowReactive({
    active: 'chat', more: initialMore, badges: reactive({}), videos: false, compact: false, query: '', rows: [],
    version: null, gettingStarted: null,
  });
  createApp(SideNavigation, { ...props, state }).mount(element);
  return state;
}

export function mountWorkspace(element, props) {
  const state = shallowReactive({
    tab: 'files', explorer: 'tree', hidden: false, inert: false, pathName: '', path: '', hasArtifact: false,
    browserOpen: false, browserLabel: '', browserTitle: '', selected: '', tree: [], treeError: '',
    busyRows: [], busyPaths: [], marks: new Map(), markedFolders: new Set(),
    git: {}, gitWriting: false, changes: {}, notebook: {}, preview: null, artifact: {},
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
    mountDialog(element) {
      render(h(ChatHistoryDialog, {
        state, labels, jumpTo,
        setExpanded(expanded) {
          state.expanded = expanded;
          if (expanded) onExpand();
        },
      }), element);
    },
    closeDialog(element) {
      state.expanded = false;
      state.activity = null;
      render(null, element);
    },
  };
}
