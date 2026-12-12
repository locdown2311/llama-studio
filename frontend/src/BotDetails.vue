<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import BotAvatar from './BotAvatar.vue';
import BotMemory from './BotMemory.vue';
import { vBotDrop } from './bot-drop.js';
import { useBusyAction } from './messages/useBusyAction.js';

const props = defineProps({ model: Object, labels: Object, icons: Object });
const upload = ref(null);
const draft = ref(props.model.draft);
const expanded = reactive(new Set());
const overflow = ref(null);
const primaryIds = new Set(['run', 'chat', 'prompt']);
const primary = computed(() => props.model.actions.filter(a => primaryIds.has(a.id)));
const secondary = computed(() => props.model.actions.filter(a => !primaryIds.has(a.id)));

function closeMenu() {
  overflow.value.open = false;
  overflow.value.querySelector('summary').focus();
}
function leaveMenu(event) {
  if (event.relatedTarget && !overflow.value.contains(event.relatedTarget)) overflow.value.open = false;
}
function outside(event) {
  if (!overflow.value.contains(event.target)) overflow.value.open = false;
}
onMounted(() => document.addEventListener('pointerdown', outside));
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside));
function runMore(action) {
  closeMenu();
  act(action.id, action.run);
}
const { busy, act } = useBusyAction();
watch(() => props.model.draft, (value) => { draft.value = value; });

function files(event) {
  const list = Array.from(event.target.files);
  event.target.value = '';
  if (list.length) props.model.upload(list, draft.value);
}

function toggle(key) {
  if (expanded.has(key)) expanded.delete(key);
  else expanded.add(key);
}
</script>

<template>
  <section class="bot-pane" v-bot-drop="model.bindDrop">
    <div class="bot-head">
      <BotAvatar :avatar="model.avatar" :size="36" />
      <h2>{{ model.name }}</h2>
      <span class="bot-state" :class="model.status">{{ model.statusLabel }}</span>
      <span class="spacer"></span>
      <details ref="overflow" class="bot-overflow" @keydown.esc.prevent="closeMenu" @focusout="leaveMenu">
        <summary :aria-label="labels.actionsMenu" :title="labels.actionsMenu" v-html="icons.more"></summary>
        <div>
          <button v-for="action in secondary" :key="action.id" type="button" class="btn ghost" :class="action.class"
            :title="action.title || action.label" :disabled="action.disabled || busy.has(action.id)" @click="runMore(action)">
            <span class="tw:contents" aria-hidden="true" v-html="action.icon"></span>{{ action.label }}
          </button>
        </div>
      </details>
    </div>
    <div v-if="model.role" class="muted bot-role">{{ model.role }}</div>
    <div class="bot-acts">
      <button v-for="action in primary" :key="action.id" type="button" class="btn" :class="action.class" :title="action.title || action.label"
        :disabled="action.disabled || busy.has(action.id)" @click="act(action.id, action.run)">
        <span class="tw:contents" aria-hidden="true" v-html="action.icon"></span>{{ action.label }}
      </button>
    </div>
    <div class="bot-facts">
      <div v-for="fact in model.facts" :key="fact.label"><span class="muted">{{ fact.label }}</span><b>{{ fact.value }}</b></div>
    </div>
    <details v-if="model.revisions.length" class="small muted">
      <summary>{{ model.revisionLabel }}</summary>
      <div v-for="(entry, i) in model.revisions" :key="i">{{ entry.at }} · {{ entry.changes }}</div>
    </details>
    <div class="bot-composer">
      <form class="bot-ask" @submit.prevent="act('request', () => model.send(draft))">
        <input v-model="draft" class="input bot-request-input" :aria-label="model.requestLabel" :placeholder="model.requestHint" @input="model.setDraft($event.target.value)">
        <button type="submit" class="btn sm" :disabled="model.disabled || busy.has('request')" :aria-label="labels.send" v-html="icons.send"></button>
      </form>
      <div class="bot-request-status" :data-kind="model.feedback.kind" role="status">
        <template v-if="model.feedback.kind"><span class="tw:contents" aria-hidden="true" v-html="model.feedback.icon"></span><span>{{ model.feedback.text }}</span></template>
      </div>
      <button type="button" class="bot-drop-box" :disabled="model.disabled" :aria-label="labels.upload" @click="upload?.click()">
        <span class="tw:contents" aria-hidden="true" v-html="icons.download"></span>
        <span class="bot-drop-idle">{{ labels.drop }}</span><span class="bot-drop-touch">{{ labels.choose }}</span>
        <span class="bot-drop-active">{{ model.dropLabel }}</span>
      </button>
      <input ref="upload" type="file" multiple hidden @change="files">
    </div>
    <div class="cv-sec">
      <div class="cv-sec-label">{{ labels.results }}</div>
      <div v-if="model.results.length" class="bot-results">
        <div v-for="result in model.results" :key="result.id" class="bot-result">
          <div class="muted small">{{ result.when }}</div>
          <div class="md" :class="{ 'bot-clip': result.long && !expanded.has(result.id) }" v-html="result.html"></div>
          <button v-if="result.long" type="button" class="link small" :aria-expanded="expanded.has(result.id)" @click="toggle(result.id)">
            {{ expanded.has(result.id) ? labels.less : labels.more }}
          </button>
        </div>
      </div>
      <div v-else class="muted small">{{ labels.noResults }}</div>
    </div>
    <div class="cv-sec">
      <div class="cv-sec-label">{{ labels.history }}</div>
      <table v-if="model.history.length" class="bot-log">
        <thead><tr><th v-for="title in labels.historyColumns" :key="title" scope="col">{{ title }}</th></tr></thead>
        <tbody>
          <template v-for="entry in model.history" :key="entry.id">
          <tr>
            <td>{{ entry.at }}</td><td>{{ entry.via }}</td><td>{{ entry.time }}</td><td>{{ entry.tools }}</td>
            <td :title="entry.api">{{ entry.tokens }}</td><td><span class="bot-dot" :class="entry.status" :title="entry.label"></span></td>
          </tr>
          <tr v-if="entry.diagnosis">
            <td colspan="6" class="tw:whitespace-normal tw:break-words">
              <small class="muted">{{ entry.diagnosis.where }}</small>
              <div>{{ entry.diagnosis.hint }}</div>
              <div v-if="entry.diagnosis.warning">{{ entry.diagnosis.warning }}</div>
            </td>
          </tr>
          </template>
        </tbody>
      </table>
      <div v-else class="muted small">{{ labels.noHistory }}</div>
    </div>
    <BotMemory :model="model.memory" :labels="labels.memory" :icons="icons" />
  </section>
</template>
