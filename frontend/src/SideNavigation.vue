<script setup>
import LlamaMark from './LlamaMark.vue';
import { durationFor, playMotion } from './motion.js';
import { computed, nextTick, ref, watch } from 'vue';
import { listMotion } from './listMotion.js';
import ConversationRow from './ConversationRow.vue';
import GettingStarted from './GettingStarted.vue';

const props = defineProps({ state: Object, labels: Object, icons: Object, items: Object, actions: Object });
// Filtrar ou restaurar uma lista grande não deve animar centenas de linhas.
let animateRows = false;
watch(() => props.state.rows, (rows, previous) => {
  animateRows = false;
  if (props.state.query || !previous?.length || Math.abs(rows.length - previous.length) > 12) return;
  const keys = new Set(previous.map(row => row.key));
  let added = 0;
  for (const row of rows) if (!keys.delete(row.key) && ++added > 12) return;
  animateRows = keys.size + added <= 12;
});
const rowMotion = listMotion('conversation', () => animateRows && !props.state.query);
// linhas escondidas (agentes de uma conversa recolhida): o getter lê o estado reativo da conversa
const visibleRows = computed(() => props.state.rows.filter((row) => !row.hidden));
watch(() => props.state.rows.find(r => r.kind === 'conversation' && r.active)?.key, async (key, old) => {
  if (!key || !old || !durationFor(1)) return;
  const previous = document.querySelector('#conv-list .conv.active');
  if (!previous) return;
  const y = previous.getBoundingClientRect().top;
  await nextTick();
  const marker = document.querySelector('#conv-list .conv.active .conv-marker');
  if (!marker) return;
  const delta = y - marker.parentElement.getBoundingClientRect().top;
  if (delta && Math.abs(delta) < 480) playMotion(marker, [{ transform: 'translateY(' + delta + 'px)' },
    { transform: 'none' }], { duration: 215, id: 'conversation-marker' });
});
const settingsButton = ref(null);
const favorites = ref(props.actions.favorites());
const customizing = ref(false);
const selected = ref(0);
const commands = computed(() => [
  ...props.items.main, ...props.items.more,
  { id: 'settings', label: props.labels.settings, icon: props.icons.settings },
].filter(item => item.id !== 'videos' || props.state.videos));
const shortcuts = computed(() => [commands.value[0], ...favorites.value
  .map(id => commands.value.find(item => item.id === id)).filter(Boolean)]);
const others = computed(() => commands.value.filter(item =>
  !['chat', 'settings'].includes(item.id) && !favorites.value.includes(item.id)));
const matches = computed(() => [...commands.value, ...(props.items.searchOnly || [])].filter(item =>
  item.label.toLocaleLowerCase().includes(props.state.query.trim().toLocaleLowerCase())));
watch(favorites, ids => props.actions.saveFavorites([...ids]));
watch(() => props.state.query, () => { selected.value = 0; });
function finishSearch() {
  props.state.commands = false;
  selected.value = 0;
  props.actions.search('');
}
function execute(item) {
  finishSearch();
  props.actions.navigate(item.id);
}
function keydown(event) {
  if (!props.state.commands || event.isComposing) return;
  const count = matches.value.length;
  if (event.key === 'Escape') finishSearch();
  else if (event.key === 'Enter' && matches.value[selected.value]) execute(matches.value[selected.value]);
  else if (count && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
    selected.value = (selected.value + (event.key === 'ArrowDown' ? 1 : -1) + count) % count;
    document.getElementById('command-' + selected.value)?.scrollIntoView({ block: 'nearest' });
  } else return;
  event.preventDefault();
  event.stopPropagation();
}

function dismissGettingStarted() {
  settingsButton.value?.focus({ preventScroll: true });
  props.actions.dismissGettingStarted();
}
</script>

<template>
  <div class="side-top">
    <div class="logo"><LlamaMark class="logo-mark" />Llama Studio</div>
    <span id="app-ver" class="ver" :title="state.version?.title">{{ state.version?.text }}</span>
    <button id="side-collapse" class="icon-btn sm" type="button"
      :title="state.compact ? labels.closeMenu : labels.collapse" :aria-label="state.compact ? labels.closeMenu : labels.collapse"
      @click="actions.collapse" v-html="state.compact ? icons.close : icons.panel"></button>
  </div>
  <div id="side-resize" :title="labels.resize"></div>
  <label class="search">
    <span class="search-ico" aria-hidden="true" v-html="icons.search"></span>
    <input id="search" :value="state.query" :placeholder="labels.search" autocomplete="off" @keydown="keydown"
      @blur="state.commands = false" :aria-activedescendant="state.commands && matches[selected] ? 'command-' + selected : undefined" @input="actions.search($event.target.value)">
    <kbd>Ctrl K</kbd>
  </label>
  <nav class="nav" :aria-label="labels.menu">
    <template v-if="state.commands">
      <button v-for="(item, index) in matches" :id="'command-' + index" :key="item.id" type="button"
        class="nav-item" tabindex="-1" :class="{ active: selected === index }" @pointerdown.prevent @click="execute(item)">
        <span class="nav-glyph tw:contents" v-html="item.icon"></span><span>{{ item.label }}</span>
      </button>
    </template>
    <template v-else>
      <button v-for="item in shortcuts" :id="item.id === 'chat' ? 'nav-new' : undefined" :key="item.id" type="button"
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
        <button v-for="item in others" :key="item.id" type="button" class="nav-item"
          :class="{ active: state.active === item.id }" :data-view="item.id" :hidden="item.id === 'videos' && !state.videos"
          :aria-current="state.active === item.id ? 'page' : undefined" :aria-label="item.label" :title="item.label" @click="actions.navigate(item.id)">
          <span class="nav-glyph tw:contents" aria-hidden="true" v-html="item.icon"></span><span>{{ item.label }}</span>
          <span v-if="state.badges[item.id]" class="nav-badge">{{ state.badges[item.id] }}</span>
        </button>
        <button class="nav-item" type="button" :aria-expanded="customizing" @click="customizing = !customizing">
          <span class="nav-glyph tw:contents" v-html="icons.settings"></span><span>{{ labels.customize }}</span>
        </button>
        <template v-if="customizing">
          <label v-for="item in commands.filter(item => !['chat', 'settings'].includes(item.id))" :key="item.id" class="shortcut-option">
            <input v-model="favorites" type="checkbox" :value="item.id">{{ item.label }}
          </label>
        </template>
      </div>
    </template>
  </nav>
  <TransitionGroup id="conv-list" tag="div" class="side-scroll" v-bind="rowMotion" :move-class="animateRows && state.rows.length < 100 ? 'conversation-move' : 'no-move'">
    <template v-for="row in visibleRows" :key="row.key">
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
  </TransitionGroup>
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
