<script setup>
import { reactive, ref, watch } from 'vue';
import BotAvatar from './BotAvatar.vue';
import BotMemory from './BotMemory.vue';
import { vBotDrop } from './bot-drop.js';
import { useBusyAction } from './messages/useBusyAction.js';

const props = defineProps({ model: Object, labels: Object, icons: Object });
const upload = ref(null);
const draft = ref(props.model.draft);
const expanded = reactive(new Set());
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
      <BotAvatar :avatar="model.avatar" :size="44" /><div><h2>{{ model.name }}</h2><div class="muted">{{ model.role }}</div></div>
      <span class="spacer"></span><span class="bot-state" :class="model.status">{{ model.statusLabel }}</span>
    </div>
    <div class="bot-acts">
      <button v-for="action in model.actions" :key="action.id" type="button" class="btn sm" :class="action.class" :title="action.title"
        :disabled="action.disabled || busy.has(action.id)" @click="act(action.id, action.run)">
        <span class="tw:contents" aria-hidden="true" v-html="action.icon"></span>
        <template v-if="action.short"><span class="lbl-full">{{ action.label }}</span><span class="lbl-short">{{ action.short }}</span></template>
        <template v-else>{{ action.label }}</template>
      </button>
    </div>
    <div class="bot-facts">
      <div v-for="fact in model.facts" :key="fact.label"><span class="muted">{{ fact.label }}</span><b>{{ fact.value }}</b></div>
    </div>
    <details v-if="model.revisions.length" class="small muted">
      <summary>{{ model.revisionLabel }}</summary>
      <div v-for="(entry, i) in model.revisions" :key="i">{{ entry.at }} · {{ entry.changes }}</div>
    </details>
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
          <tr v-for="entry in model.history" :key="entry.id">
            <td>{{ entry.at }}</td><td>{{ entry.via }}</td><td>{{ entry.time }}</td><td>{{ entry.tools }}</td>
            <td :title="entry.api">{{ entry.tokens }}</td><td><span class="bot-dot" :class="entry.status" :title="entry.label"></span></td>
          </tr>
        </tbody>
      </table>
      <div v-else class="muted small">{{ labels.noHistory }}</div>
    </div>
    <BotMemory :model="model.memory" :labels="labels.memory" :icons="icons" />
  </section>
</template>
