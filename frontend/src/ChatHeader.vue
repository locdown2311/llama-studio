<script setup>
import HeaderMenu from './HeaderMenu.vue';

defineProps({
  state: { type: Object, required: true },
  labels: { type: Object, required: true },
  icons: { type: Object, required: true },
  openConversationMenu: { type: Function, required: true },
  openExportMenu: { type: Function, required: true },
  closeMenus: { type: Function, required: true },
  showConversation: { type: Function, required: true },
  showTeam: { type: Function, required: true },
  showHistory: { type: Function, required: true },
  toggleBrowser: { type: Function, required: true },
  toggleWorkspace: { type: Function, required: true },
});
</script>

<template>
  <div class="tw:min-w-0 tw:flex-1" :class="{ 'project-title': state.details.length === 1 && state.details[0].id === 'project' }">
    <div id="chat-title" class="chat-title tw:truncate">{{ state.title }}</div>
    <div v-if="state.details.length" id="chat-sub" class="chat-sub">
      <component :is="detail.action ? 'button' : 'span'" v-for="detail in state.details" :key="detail.id"
        :class="detail.className" :title="detail.title" :type="detail.action ? 'button' : undefined"
        @click.stop="detail.action?.()">
        <span class="tw:contents" aria-hidden="true" v-html="detail.icon"></span>
        <span class="t">{{ detail.label }}</span>
        <span v-if="detail.secondary" class="dim">{{ detail.secondary }}</span>
      </component>
    </div>
  </div>
  <div id="coord-seg" class="seg coord-seg" :hidden="!state.coordination">
    <template v-if="state.coordination">
      <button type="button" :class="{ on: !state.coordination.showTeam }"
        :aria-pressed="!state.coordination.showTeam" @click="showConversation">{{ labels.chat }}</button>
      <button type="button" :class="{ on: state.coordination.showTeam }"
        :aria-pressed="state.coordination.showTeam" @click="showTeam">{{ labels.team }}</button>
      <span v-if="state.coordination.running" class="coord-dot">{{ state.coordination.running }}</span>
    </template>
  </div>
  <div class="head-btns tw:flex tw:items-center tw:gap-[8px]">
    <HeaderMenu id="pop-conv" trigger-id="conv-menu-btn" :label="labels.conversation" :icon="icons.conversation"
      :menu="state.openMenu === 'pop-conv' ? state.menu : null" @toggle="openConversationMenu" @close="closeMenus" />
    <button id="chat-history-btn" class="square-btn" type="button" aria-haspopup="dialog" :hidden="!state.hasHistory"
      :title="labels.history" :aria-label="labels.history" @click="showHistory" v-html="icons.history"></button>
    <button id="browser-btn" class="square-btn" type="button"
      :class="{ on: state.browserOpen || !!state.browserTab, 'browser-live': !!state.browserTab, 'browser-busy': state.browserTab === 'busy' }"
      :data-browser="state.browserTab || 'off'"
      :title="state.browserTab === 'busy' ? labels.browserBusy : state.browserTab ? labels.browserOpen : labels.browser"
      :aria-label="labels.browser" :aria-pressed="state.browserOpen"
      @click="toggleBrowser"><span class="browser-ico" v-html="icons.browser"></span><span v-if="state.browserTab" class="browser-dot" aria-hidden="true"></span></button>
    <HeaderMenu id="pop-export" trigger-id="export-btn" :label="labels.export" :icon="icons.export"
      :menu="state.openMenu === 'pop-export' ? state.menu : null" @toggle="openExportMenu" @close="closeMenus" />
    <button id="toggle-ws" class="square-btn" type="button" :class="{ on: state.workspaceOpen }"
      :title="labels.workspaceToggle" :aria-label="labels.workspace" aria-controls="ws"
      :aria-expanded="state.workspaceOpen" @click="toggleWorkspace" v-html="icons.workspace"></button>
  </div>
</template>
