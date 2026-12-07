import { createApp, h, render, shallowReactive } from 'vue';
import ChatHeader from './ChatHeader.vue';
import ChatComposer from './ChatComposer.vue';
import AssistantBubble from './AssistantBubble.vue';
import UserBubble from './UserBubble.vue';
import ChatCodeBlock from './ChatCodeBlock.vue';
import MessageActions from './MessageActions.vue';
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

const messageViews = { user: UserBubble, assistant: AssistantBubble, code: ChatCodeBlock, actions: MessageActions };

export function renderMessageView(element, view) {
  render(view ? h(messageViews[view.kind], view.props) : null, element);
}
