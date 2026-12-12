<script setup>
import { ref, watch } from 'vue';
import { useSettingsPane } from './useSettingsPane.js';

const props = defineProps({ model: { type: Object, required: true } });
const selected = ref('');
const draft = ref(null);
const { data, error, busy, act } = useSettingsPane(() => props.model);
watch(() => data.value?.account, () => { selected.value = ''; draft.value = null; });

function review(item) {
  if (item) act(async () => { draft.value = await props.model.review(data.value.account, item); });
}

async function confirmVersion(remove = false) {
  if (await act(() => props.model.confirm(draft.value, remove))) draft.value = null;
}
</script>

<template>
  <div class="backup-box tw:flex tw:flex-col tw:gap-3" :aria-busy="busy">
    <p v-if="error" role="alert" class="err">{{ error }}</p>
    <p v-else-if="!data" role="status">{{ model.labels.loading }}</p>
    <p v-else-if="!data.account">{{ model.labels.link }}</p>
    <template v-else-if="draft">
      <strong>{{ model.kinds[draft.kind] }}</strong>
      <p class="muted">{{ model.labels.warning }}</p>
      <dl class="tw:max-h-72 tw:overflow-auto tw:rounded-lg tw:border tw:border-current/15 tw:p-3">
        <template v-for="(value, field) in draft.data" :key="field">
          <dt class="muted tw:text-xs">{{ model.fields[field] }}</dt>
          <dd class="tw:mb-2 tw:whitespace-pre-wrap tw:break-all">{{ value }}</dd>
        </template>
      </dl>
      <small v-if="draft.key">{{ model.labels.hint }}</small>
      <div class="tw:flex tw:flex-wrap tw:gap-2">
        <button class="btn primary" :disabled="busy" @click="confirmVersion()">{{ draft.key ? model.labels.apply : model.labels.publish }}</button>
        <button class="btn" :disabled="busy" @click="draft = null">{{ model.labels.cancel }}</button>
        <button v-if="draft.key" class="btn tw:ml-auto" :disabled="busy" @click="confirmVersion(true)">{{ model.labels.remove }}</button>
      </div>
    </template>
    <template v-else>
      <form class="tw:flex tw:flex-wrap tw:gap-2" @submit.prevent="review(data.options.find(o => o.kind + ':' + o.id === selected))">
        <select v-model="selected" class="input tw:min-w-0 tw:flex-1" :aria-label="model.labels.choose" :disabled="busy">
          <option disabled value="">{{ model.labels.choose }}</option>
          <option v-for="o in data.options" :key="o.kind + ':' + o.id" :value="o.kind + ':' + o.id">{{ o.label }}</option>
        </select>
        <button class="btn primary" :disabled="busy || !selected">{{ model.labels.review }}</button>
      </form>
      <strong>{{ model.labels.history }}</strong>
      <p v-if="!data.rows.length" class="muted">{{ model.labels.empty }}</p>
      <button v-for="row in data.rows" :key="row.key" :disabled="busy" class="btn tw:flex tw:flex-wrap tw:justify-between tw:gap-2" @click="review(row)">
        <span class="tw:truncate">{{ row.label }}</span>
        <small class="muted">{{ row.date }}</small>
      </button>
    </template>
  </div>
</template>
