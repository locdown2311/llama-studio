<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps({ model: Object, close: Function });
const { api, labels } = props.model;
const status = ref(null);
const loading = ref(true);
const starting = ref(false);
const closing = ref(false);
const error = ref('');
const lifetime = new AbortController();
let timer;

const result = computed(() => status.value?.result);
const rows = computed(() => {
  if (result.value?.combos?.length) return result.value.combos;
  const combinations = new Map();
  for (const row of status.value?.rows || []) {
    const key = row.ub + '|' + row.t;
    const combo = combinations.get(key) || { ub: row.ub, t: row.t };
    combo[row.pp ? 'pp' : 'tg'] = row.ts;
    combinations.set(key, combo);
  }
  return [...combinations.values()];
});

function fmt(speed) { return speed ? speed.toFixed(1).replace('.', ',') : '–'; }
function gain(current, before) {
  return current && before ? ' (' + (current >= before ? '+' : '') + Math.round((current / before - 1) * 100) + '%)' : '';
}

async function poll() {
  clearTimeout(timer);
  try {
    const snapshot = await api('/api/bench', undefined, { signal: lifetime.signal });
    const sameModel = !snapshot.model || snapshot.model === props.model.name;
    status.value = snapshot.running || sameModel ? snapshot : null;
    error.value = '';
    if (snapshot.running) timer = setTimeout(poll, 1000);
    else if (result.value) props.model.finished();
  } catch (failure) {
    if (lifetime.signal.aborted) return;
    error.value = failure.message;
    if (status.value?.running) timer = setTimeout(poll, 1000);
  } finally {
    loading.value = false;
  }
}

async function start() {
  if (starting.value || status.value?.running) return;
  starting.value = true;
  error.value = '';
  try {
    status.value = await api('/api/bench/start', { id: props.model.profile }, { signal: lifetime.signal });
    await poll();
  } catch (failure) {
    if (!lifetime.signal.aborted) error.value = failure.message;
  } finally {
    starting.value = false;
  }
}

async function closeOrCancel() {
  if (closing.value) return;
  if (!status.value?.running) return props.close();
  closing.value = true;
  try {
    if (await props.model.confirmStop() && status.value?.running) {
      await api('/api/bench/cancel', {}, { signal: lifetime.signal });
    }
    props.close();
  } catch (failure) {
    if (!lifetime.signal.aborted) error.value = failure.message;
  } finally {
    closing.value = false;
  }
}

onMounted(poll);
onBeforeUnmount(() => {
  clearTimeout(timer);
  lifetime.abort();
});
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <div class="bench">
      <template v-if="!status?.running && !rows.length && !result && !status?.error">
        <p>{{ labels.description }}</p>
        <ul class="bench-notes"><li v-for="note in labels.notes" :key="note">{{ note }}</li></ul>
      </template>
      <div v-if="error || status?.error" class="eng-err" role="alert">
        <span class="tw:contents" aria-hidden="true" v-html="model.icons.error"></span>{{ error || status.error }}
      </div>
      <div v-if="status?.running">
        <p v-if="status.model && status.model !== model.name" class="muted small">{{ labels.activeModel(status.model) }}</p>
        <div class="bench-prog" role="status">
          <span class="tw:contents" aria-hidden="true" v-html="model.icons.loading"></span>
          {{ labels.progress(status.done, status.total) }}
        </div>
        <div class="dl-bar" aria-hidden="true">
          <i :style="{ width: (status.total ? Math.min(100, status.done / status.total * 100) : 0) + '%' }"></i>
        </div>
      </div>
      <div v-if="result" class="bench-win" role="status">
        <span class="tw:contents" aria-hidden="true" v-html="model.icons.check"></span>
        <div>
          <b>{{ labels.result(result.ub, result.threads) }}</b>
          <div>{{ labels.speed(fmt(result.pp), gain(result.pp, result.beforePp), fmt(result.tg), gain(result.tg, result.beforeTg)) }}</div>
        </div>
      </div>
      <div v-if="rows.length" class="tw:overflow-x-auto">
        <table class="bench-t">
          <thead><tr><th v-for="label in labels.columns" :key="label" scope="col">{{ label }}</th></tr></thead>
          <tbody>
            <tr v-for="row in rows" :key="row.ub + '|' + row.t" :class="{ best: row.ub === result?.ub && row.t === result?.threads }">
              <td>{{ row.ub }}</td><td>{{ row.t }}</td><td>{{ fmt(row.pp) }}</td><td>{{ fmt(row.tg) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <pre v-if="status?.log?.length && (status.running || status.error)" class="bench-log">{{ status.log.slice(-6).join('\n') }}</pre>
    </div>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button class="btn" type="button" :disabled="starting || closing" @click="closeOrCancel">{{ labels.close }}</button>
    <button class="btn primary" type="button" :disabled="loading || starting || closing || status?.running" @click="start">
      {{ result || status?.error ? labels.again : labels.start }}
    </button>
  </footer>
</template>
