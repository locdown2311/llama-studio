import { createApp, h, nextTick, render, shallowReactive, shallowRef, watch } from 'vue';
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
  });
  createApp(ChatComposer, { ...props, state }).mount(element);
  return state;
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
