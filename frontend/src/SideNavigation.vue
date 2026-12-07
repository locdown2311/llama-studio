<script setup>
import { ref } from 'vue';
import ConversationRow from './ConversationRow.vue';
import GettingStarted from './GettingStarted.vue';

const props = defineProps({ state: Object, labels: Object, icons: Object, items: Object, actions: Object });
const settingsButton = ref(null);

function dismissGettingStarted() {
  settingsButton.value?.focus({ preventScroll: true });
  props.actions.dismissGettingStarted();
}
</script>

<template>
  <div class="side-top">
    <div class="logo"><span class="logo-mark">L</span>llama studio</div>
    <span id="app-ver" class="ver" :title="state.version?.title">{{ state.version?.text }}</span>
    <button id="side-collapse" class="icon-btn sm" type="button"
      :title="state.compact ? labels.closeMenu : labels.collapse" :aria-label="state.compact ? labels.closeMenu : labels.collapse"
      @click="actions.collapse" v-html="state.compact ? icons.close : icons.panel"></button>
  </div>
  <div id="side-resize" :title="labels.resize"></div>
  <label class="search">
    <span class="search-ico" aria-hidden="true" v-html="icons.search"></span>
    <input id="search" :value="state.query" :placeholder="labels.search" autocomplete="off" @input="actions.search($event.target.value)">
    <kbd>Ctrl K</kbd>
  </label>
  <nav class="nav" :aria-label="labels.menu">
    <button v-for="item in items.main" :id="item.id === 'chat' ? 'nav-new' : undefined" :key="item.id" type="button"
      class="nav-item" :class="{ active: state.active === item.id && item.id !== 'chat' }" :data-view="item.id"
      :aria-current="state.active === item.id && item.id !== 'chat' ? 'page' : undefined"
      :aria-label="item.label" :title="item.label" @click="actions.navigate(item.id)">
      <span class="nav-glyph tw:contents" aria-hidden="true" v-html="item.icon"></span><span>{{ item.label }}</span>
      <span v-if="state.badges[item.id]" class="nav-badge">{{ state.badges[item.id] }}</span>
    </button>
    <button id="nav-more" class="nav-item nav-more-btn" type="button" :class="{ open: state.more }" :aria-expanded="state.more" aria-controls="nav-more-list" @click="actions.more">
      <span class="nav-glyph tw:contents" aria-hidden="true" v-html="icons.more"></span><span>{{ labels.more }}</span>
      <span class="nav-glyph nav-chevron tw:contents" aria-hidden="true" v-html="icons.chevron"></span>
    </button>
    <div id="nav-more-list" class="nav-more" :class="{ open: state.more }" :hidden="!state.more">
      <button v-for="item in items.more" :key="item.id" type="button" class="nav-item"
        :class="{ active: state.active === item.id }" :data-view="item.id" :hidden="item.id === 'videos' && !state.videos"
        :aria-current="state.active === item.id ? 'page' : undefined" :aria-label="item.label" :title="item.label" @click="actions.navigate(item.id)">
        <span class="nav-glyph tw:contents" aria-hidden="true" v-html="item.icon"></span><span>{{ item.label }}</span>
        <span v-if="state.badges[item.id]" class="nav-badge">{{ state.badges[item.id] }}</span>
      </button>
    </div>
  </nav>
  <div id="conv-list" class="side-scroll">
    <template v-for="row in state.rows" :key="row.key">
      <ConversationRow v-if="row.kind === 'conversation'" :item="row" />
      <div v-else-if="row.kind === 'tags'" class="tag-bar">
        <button v-for="tag in row.tags" :key="tag.id" class="tag-chip" type="button" :class="{ on: tag.active }"
          :title="tag.title" :style="{ '--c': tag.color }" :aria-pressed="tag.active" @click="tag.run">
          <i :style="{ background: tag.color }"></i>{{ tag.name }}<small>{{ tag.count }}</small>
        </button>
        <button class="icon-btn sm" type="button" :title="row.label" :aria-label="row.label" @click="row.run" v-html="row.icon"></button>
      </div>
      <div v-else-if="row.kind === 'section'" class="sec-row">
        <button type="button" class="sec-head" :aria-expanded="row.open" @click="row.run">
          <span class="tw:contents" aria-hidden="true" v-html="icons.chevron"></span><span>{{ row.label }}</span>
        </button>
        <span v-if="row.count" class="prio-n">{{ row.count }}</span>
        <button v-if="row.extra" type="button" class="icon-btn sm" :class="{ on: row.extra.active }"
          :title="row.extra.title || row.extra.label" :aria-label="row.extra.label" @click="row.extra.run" v-html="row.extra.icon"></button>
      </div>
      <button v-else-if="row.kind === 'priority'" class="prio" type="button" :title="row.sub" @click="row.run">
        <span class="prio-ico" aria-hidden="true" v-html="row.icon"></span>
        <span class="conv-text"><span class="conv-name">{{ row.name }}</span><span class="conv-prev">{{ row.sub }}</span></span>
      </button>
      <div v-else-if="row.kind === 'folder'" class="proj" :class="row.classes" :title="row.title" tabindex="0" role="group"
        @click="row.run" @keydown.enter.self="row.run">
        <span v-if="row.color" class="fm-dot" :style="{ background: row.color }"></span>
        <span v-if="row.icon" class="tw:contents" aria-hidden="true" v-html="row.icon"></span>
        <span class="conv-name">{{ row.label }}</span>
        <span v-if="row.busy" class="run-dot" :title="row.busy"></span>
        <span v-else class="proj-count">{{ row.count || '' }}</span>
        <span v-if="row.chevron" class="tw:contents" aria-hidden="true" v-html="row.chevron"></span>
        <button v-for="button in row.buttons" :key="button.id" type="button" class="icon-btn"
          :title="button.label" :aria-label="button.label" @click.stop="button.run" v-html="button.icon"></button>
      </div>
      <button v-else-if="row.run" type="button" :class="row.classes" @click="row.run">{{ row.label }}</button>
      <div v-else :class="row.classes">{{ row.label }}</div>
    </template>
  </div>
  <div class="side-foot">
    <GettingStarted v-if="state.gettingStarted" :steps="state.gettingStarted" :labels="labels.gettingStarted"
      :check-icon="icons.check" @dismiss="dismissGettingStarted" />
    <button v-if="state.update" id="update-badge" class="update-badge" type="button" @click="actions.update">
      <span class="tw:contents" aria-hidden="true" v-html="icons.download"></span>
      <span class="ub-main"><b>{{ state.update.title }}</b><span>{{ state.update.detail }}</span></span>
      <span class="ub-go">{{ state.update.action }}</span>
    </button>
    <div v-if="state.serverStatus" id="server-status" class="server-status">
      <button class="ss-open" type="button" @click="actions.navigate(state.serverStatus.view)">
        <span class="dot" :class="state.serverStatus.dot" aria-hidden="true"></span>
        <span class="ss-main">
          <span class="ss-title">{{ state.serverStatus.title }}</span>
          <span class="ss-sub" :title="state.serverStatus.detailTitle">{{ state.serverStatus.detail }}</span>
        </span>
      </button>
      <button v-if="state.serverStatus.start" class="btn sm" type="button" :title="state.serverStatus.start.title" @click="actions.startServer">
        <span class="tw:contents" aria-hidden="true" v-html="icons.play"></span>{{ state.serverStatus.start.label }}
      </button>
    </div>
    <button ref="settingsButton" class="nav-item" :class="{ active: state.active === 'settings' }" type="button" data-view="settings"
      :aria-current="state.active === 'settings' ? 'page' : undefined" :title="labels.settings" :aria-label="labels.settings"
      @click="actions.navigate('settings')"><span class="nav-glyph tw:contents" aria-hidden="true" v-html="icons.settings"></span><span>{{ labels.settings }}</span></button>
  </div>
</template>
