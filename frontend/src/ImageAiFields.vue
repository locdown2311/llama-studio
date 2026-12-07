<script setup>
import { computed, reactive, ref, useId, watch } from 'vue';

const props = defineProps({ model: { type: Object, required: true } });
const draft = reactive({ ...props.model.initial });
const result = ref(null);
const busy = ref(false);
const id = 'image-ai-' + useId();
const service = computed(() => props.model.describe(draft.provider));
let revision = 0;

function change() {
  revision++;
  result.value = null;
  props.model.save({ ...draft });
}

function useFirstAccount() {
  const accounts = service.value?.accounts || [];
  if (accounts.length && !accounts.some((account) => account.id === draft.api)) draft.api = accounts[0].id;
}

function select(provider) {
  if (draft.provider === provider) return;
  draft.provider = provider;
  delete draft.model;
  delete draft.edit_model;
  if (provider === 'none') delete draft.api;
  else useFirstAccount();
  change();
}

function setModel(key, value, fallback) {
  const name = value.trim();
  if (name && name !== fallback) draft[key] = name;
  else delete draft[key];
  change();
}

async function test() {
  if (busy.value) return;
  busy.value = true;
  const request = ++revision;
  try {
    const response = await props.model.test({ ...draft });
    if (request === revision) result.value = response;
  } catch (error) {
    if (request === revision) result.value = { error: error.message };
  } finally { busy.value = false; }
}

watch(() => props.model, (model) => {
  for (const key of Object.keys(draft)) delete draft[key];
  Object.assign(draft, model.initial);
  revision++;
  result.value = null;
  useFirstAccount();
}, { flush: 'sync' });

if (!service.value?.accounts.some((account) => account.id === draft.api)) {
  const previous = draft.api;
  useFirstAccount();
  if (previous !== draft.api) props.model.save({ ...draft });
}
</script>

<template>
  <div class="imgai" data-setting="image-ai-provider">
    <div class="seg tw:flex-wrap" role="group" :aria-label="model.labels.provider">
      <button v-for="[id, name] in model.providers" :key="id" type="button" :class="{ on: draft.provider === id }"
        :aria-pressed="draft.provider === id" @click="select(id)">{{ name }}</button>
    </div>
    <small v-if="!service" class="muted">{{ model.labels.local }}</small>
    <template v-else-if="!service.accounts.length">
      <div class="mail-err">{{ service.missing }}</div>
      <div class="inline"><button type="button" class="btn sm" @click="model.open"><span class="tw:contents" v-html="model.icons.add"></span>{{ model.labels.open }}</button></div>
    </template>
    <template v-else>
      <div class="field">
        <label :for="id + '-account'">{{ model.labels.account }}</label>
        <select :id="id + '-account'" v-model="draft.api" class="input" @change="change">
          <option v-for="account in service.accounts" :key="account.id" :value="account.id">{{ account.text }}</option>
        </select>
        <small>{{ service.note }}</small>
      </div>
      <div v-if="service.model" class="imgai-models">
        <div class="field">
          <label :for="id + '-generate'">{{ model.labels.generate }}</label>
          <input :id="id + '-generate'" class="input" :value="draft.model || ''" :placeholder="service.model" spellcheck="false" @change="setModel('model', $event.target.value, service.model)">
        </div>
        <div class="field">
          <label :for="id + '-edit'">{{ model.labels.edit }}</label>
          <input :id="id + '-edit'" class="input" :value="draft.edit_model || ''" :placeholder="service.edit" spellcheck="false" @change="setModel('edit_model', $event.target.value, service.edit)">
        </div>
      </div>
      <div class="inline"><button class="btn sm" type="button" :disabled="busy" @click="test"><span class="tw:contents" v-html="model.icons.test"></span>{{ model.labels.test }}</button></div>
      <div class="imgai-out" role="status">
        <span v-if="busy" class="muted small">{{ model.labels.progress }}</span>
        <div v-else-if="result?.error" class="mail-err">{{ result.error }}</div>
        <template v-else-if="result"><img class="imgai-thumb" :src="result.image" alt=""><span class="small">{{ result.text }}</span></template>
      </div>
    </template>
  </div>
</template>
