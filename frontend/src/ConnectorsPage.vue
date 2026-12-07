<script setup>
import PageHeader from './PageHeader.vue';
import McpTools from './McpTools.vue';
import { useBusyAction } from './messages/useBusyAction.js';

defineProps({ state: Object, labels: Object, icons: Object, actions: Object, presets: Array, loadModes: Array });
const { busy, act } = useBusyAction();
</script>

<template>
  <PageHeader :title="labels.title" :lead="labels.lead">
    <button id="mcp-json" type="button" class="btn" @click="actions.editJson"><span class="tw:contents" aria-hidden="true" v-html="icons.json"></span>{{ labels.json }}</button>
    <button id="mcp-reconnect" type="button" class="btn" :disabled="busy.has('all')" @click="act('all', actions.reconnectAll)">
      <span class="tw:contents" aria-hidden="true" v-html="icons.refresh"></span>{{ labels.reconnectAll }}</button>
    <button id="mcp-new" type="button" class="btn primary" @click="actions.create"><span class="tw:contents" aria-hidden="true" v-html="icons.add"></span>{{ labels.add }}</button>
  </PageHeader>
  <h2 class="h-small">{{ labels.quick }}</h2>
  <div id="mcp-presets" class="presets">
    <button v-for="preset in presets" :key="preset.name" type="button" class="preset" @click="preset.choose">
      <span class="preset-top"><span class="tw:contents" aria-hidden="true" v-html="preset.icon"></span>{{ preset.title }}<span class="tag">{{ preset.tag }}</span></span>
      <span class="desc">{{ preset.desc }}</span>
    </button>
  </div>
  <h2 class="h-small">{{ labels.yours }}</h2>
  <div id="mcp-list" class="server-list">
    <p v-if="!state.items.length" class="empty-card">{{ labels.empty }}</p>
    <div v-if="state.memory" class="srv-memsum"><span class="tw:contents" aria-hidden="true" v-html="icons.cpu"></span>{{ state.memory }}</div>
    <article v-for="item in state.items" :key="item.name" class="srv">
      <div class="srv-head">
        <div class="srv-ico" aria-hidden="true" v-html="item.icon"></div>
        <div class="srv-main">
          <div class="srv-name"><span class="tw:min-w-0 tw:truncate">{{ item.name }}</span>
            <span v-for="tag in item.tags" :key="tag.text" class="tag" :title="tag.title">{{ tag.text }}</span>
          </div>
          <div class="srv-cmd" :title="item.command">{{ item.command }}</div>
        </div>
        <div class="srv-status"><span class="dot" :class="item.dot"></span>{{ item.status }}</div>
        <div class="srv-actions">
          <button v-for="action in item.actions" :key="action.id" type="button" class="icon-btn sm" :class="{ on: action.pressed }"
            :title="action.title || action.label" :aria-label="action.label" :aria-pressed="action.pressed" :disabled="busy.has(item.name)"
            @click="act(item.name, action.run)" v-html="action.icon"></button>
        </div>
        <label class="switch" :title="labels.toggle">
          <input type="checkbox" :aria-label="labels.toggleItem(item.name)" :checked="item.enabled" :disabled="busy.has(item.name)"
            @click.prevent="act(item.name, () => actions.toggle(item.name, !item.enabled))"><span></span>
        </label>
      </div>
      <div v-if="item.error" class="srv-err">{{ item.error }}</div>
      <div class="srv-load">
        <span>{{ labels.load }}</span>
        <select class="select sm" :title="labels.loadTitle" :aria-label="labels.loadTitle" :value="item.load"
          @change="actions.setLoad(item.name, $event.target.value)">
          <option v-for="[id, label] in loadModes" :key="id" :value="id">{{ label }}</option>
        </select>
        <small class="muted">{{ item.loadHint }}</small>
      </div>
      <McpTools v-if="item.tools.items.length" :model="item.tools" :labels="labels.tools" :icons="icons" />
      <details v-if="item.log">
        <summary><span class="tw:contents" aria-hidden="true" v-html="icons.chevron"></span>{{ item.log.label }}</summary>
        <pre class="srv-log">{{ item.log.text }}</pre>
      </details>
    </article>
  </div>
</template>

<style scoped>
@media (max-width: 640px) {
  .srv-head {
    display: grid;
    grid-template-areas: "icon main main" "status actions toggle";
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 8px;
  }
  .srv-ico { grid-area: icon; }
  .srv-main { grid-area: main; }
  .srv-name { flex-wrap: wrap; }
  .srv-status { grid-area: status; }
  .srv-actions { grid-area: actions; justify-content: end; flex-wrap: wrap; }
  .srv-head > .switch { grid-area: toggle; }
}
</style>
