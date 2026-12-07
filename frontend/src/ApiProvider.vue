<script setup>
import { onBeforeUnmount, ref } from 'vue';
import ApiProviderField from './ApiProviderField.vue';
import ApiKeys from './ApiKeys.vue';

const props = defineProps({ card: { type: Object, required: true }, labels: Object, icons: Object });
const models = ref(null);
const listing = ref(false);
const probing = ref(false);
const ping = ref('');
const testing = ref(false);
const output = ref(null);
let timer;
let controller;
let active = true;

async function list(inputId) {
  listing.value = true;
  try {
    const choices = await props.card.list();
    if (choices) models.value = choices;
    if (active) document.getElementById(inputId)?.focus();
  } finally { listing.value = false; }
}

async function probe() {
  probing.value = true;
  try { ping.value = await props.card.ping() ? 'ok' : 'err'; }
  finally {
    probing.value = false;
    clearTimeout(timer);
    if (active) timer = setTimeout(() => { ping.value = ''; }, 3000);
  }
}

async function test() {
  if (testing.value) return;
  testing.value = true;
  controller = new AbortController();
  try { await props.card.test(controller, (value) => { if (active) output.value = value; }); }
  finally { testing.value = false; controller = null; }
}

onBeforeUnmount(() => { active = false; clearTimeout(timer); controller?.abort(); });
</script>

<template>
  <div class="api-card" :class="{ closed: !card.open }">
    <div class="api-head">
      <button type="button" class="tw:flex tw:min-w-0 tw:flex-1 tw:items-center tw:gap-2 tw:border-0 tw:bg-transparent tw:p-0 tw:text-left"
        :aria-expanded="card.open" @click="card.toggle()">
        <span class="api-chev" :class="{ open: card.open }" v-html="icons.chevron"></span>
        <span class="api-title">
          <span class="api-name"><b>{{ card.title }}</b><span v-if="!card.ready" class="tag off">{{ labels.incomplete }}</span></span>
          <small class="muted mono" :title="card.model">{{ card.model || labels.noModel }}</small>
        </span>
      </button>
      <div class="api-badges">
        <span v-for="badge in card.badges" :key="badge.key" class="tag" :class="badge.class" :title="badge.title">
          <span v-if="badge.icon" class="tw:contents" v-html="badge.icon"></span>{{ badge.text }}
        </span>
      </div>
      <div class="api-acts">
        <button class="icon-btn sm" type="button" :class="[ping, { spinning: probing }]" :disabled="probing" :title="labels.pingHint"
          :aria-label="labels.ping" @click="probe" v-html="icons.ping"></button>
        <button class="icon-btn sm" type="button" :title="labels.remove" :aria-label="labels.remove" @click="card.remove" v-html="icons.remove"></button>
      </div>
    </div>
    <div v-show="card.open" class="api-body">
      <div class="api-grid"><ApiProviderField v-for="field in card.identity" :key="field.key" :field="field" /></div>
      <ApiKeys v-if="card.rotation" :rotation="card.rotation" />
      <ApiProviderField v-if="card.address" :field="card.address" />
      <ApiProviderField :field="card.modelField" v-slot="{ inputId }">
        <datalist :id="card.modelField.attrs.list"><option v-for="name in models || card.suggestions" :key="name" :value="name"></option></datalist>
        <button class="btn sm" type="button" :disabled="listing" @click="list(inputId)"><span class="tw:contents" v-html="icons.list"></span>{{ labels.list }}</button>
        <button class="btn sm" type="button" :disabled="testing || !card.ready" @click="test"><span class="tw:contents" v-html="icons.test"></span>{{ labels.test }}</button>
      </ApiProviderField>
      <div v-if="output" class="api-test" :class="{ err: output.error }" role="status">{{ output.text }}</div>
      <div v-for="row in card.rows" :key="row[0].key" class="api-grid" :class="{ three: row.length === 3 }">
        <ApiProviderField v-for="field in row" :key="field.key" :field="field" />
      </div>
      <label v-for="toggle in card.toggles" :key="toggle.key" class="tcard wrap" :data-setting="toggle.searchKey">
        <span class="tc-main"><span class="tc-title">{{ toggle.title }}</span><span class="tc-desc">{{ toggle.description }}</span></span>
        <span class="switch"><input type="checkbox" :checked="toggle.value" @change="toggle.save($event.target.checked)"><span></span></span>
      </label>
      <details class="api-params" :open="card.params.count > 0">
        <summary>{{ labels.params }}{{ card.params.count ? ' (' + card.params.count + ')' : '' }}</summary>
        <div v-if="card.params.recommended" class="api-rec small">
          <span class="tw:contents" v-html="card.params.recommended.icon"></span>
          <span>{{ card.params.recommended.text }}<span v-if="card.params.recommended.note" class="muted"> — {{ card.params.recommended.note }}</span></span>
          <span v-if="card.params.recommended.active" class="muted">{{ labels.applied }}</span>
          <button v-else type="button" class="btn sm" @click="card.params.recommended.apply">{{ labels.apply }}</button>
        </div>
        <div v-for="row in card.params.rows" :key="row[0].key" class="api-params-row">
          <ApiProviderField v-for="field in row" :key="field.key" :field="field" />
        </div>
        <ApiProviderField :field="card.params.extra" />
      </details>
      <small class="muted">{{ card.usage }}</small>
    </div>
  </div>
</template>
