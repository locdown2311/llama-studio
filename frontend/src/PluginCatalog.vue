<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps({ model: { type: Object, required: true }, close: { type: Function, required: true } });
const query = ref('');
const entries = ref([]);
const loading = ref(true);
const loadError = ref('');
const installError = ref('');
const installing = ref('');
const lifetime = new AbortController();
const limit = 200;

const results = computed(() => {
  const term = query.value.trim().toLowerCase();
  if (!term) return entries.value;
  return entries.value.filter((entry) => [entry.name, entry.description, entry.category, ...(entry.keywords || [])]
    .join(' ').toLowerCase().includes(term));
});

async function load() {
  loading.value = true;
  loadError.value = '';
  try {
    const response = await props.model.load(lifetime.signal);
    entries.value = response.plugins || [];
  } catch (error) {
    if (!lifetime.signal.aborted) loadError.value = error.message;
  } finally {
    loading.value = false;
  }
}

async function install(entry) {
  if (installing.value) return;
  installing.value = entry.name;
  installError.value = '';
  try {
    const result = await props.model.install(entry.name);
    entry.installed = true;
    await props.model.afterInstall(result);
  } catch (error) {
    if (!lifetime.signal.aborted) installError.value = error.message;
    else props.model.failure(error);
  } finally {
    installing.value = '';
  }
}

onMounted(load);
onBeforeUnmount(() => lifetime.abort());
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <div class="form">
      <input v-model="query" type="search" class="input" :placeholder="model.labels.search" :aria-label="model.labels.search">
      <p v-if="loading" class="muted tw:m-0" role="status">{{ model.labels.loading }}</p>
      <div v-else-if="loadError" class="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
        <p class="eng-err tw:m-0" role="alert">{{ loadError }}</p>
        <button type="button" class="btn sm" @click="load">{{ model.labels.retry }}</button>
      </div>
      <template v-else>
        <p v-if="installError" class="eng-err tw:m-0" role="alert">{{ installError }}</p>
        <p v-if="installing" class="muted small tw:m-0" role="status">{{ model.labels.installing(installing) }}</p>
        <div class="plug-cat">
          <p v-if="!results.length" class="muted tw:m-0">{{ model.labels.empty }}</p>
          <article v-for="entry in results.slice(0, limit)" :key="entry.name" class="plug-item">
            <div class="plug-item-main tw:max-sm:basis-full">
              <div class="tw:wrap-anywhere">
                <b>{{ entry.name }}</b><span v-if="entry.version" class="muted small"> {{ entry.version }}</span>
                <span v-if="entry.category" class="tag">{{ entry.category }}</span>
                <span v-if="entry.installed" class="tag ok">{{ model.labels.installed }}</span>
              </div>
              <div v-if="entry.description" class="small muted tw:wrap-anywhere">{{ entry.description }}</div>
            </div>
            <button type="button" class="btn sm tw:max-sm:ml-auto" :class="{ primary: !entry.installed }"
              :disabled="!!installing" @click="install(entry)">
              {{ entry.installed ? model.labels.reinstall : model.labels.install }}
            </button>
          </article>
          <p v-if="results.length > limit" class="muted small tw:m-0">{{ model.labels.limited(limit, results.length) }}</p>
        </div>
      </template>
    </div>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button type="button" class="btn" @click="close">{{ model.labels.close }}</button>
  </footer>
</template>
