<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps({ model: Object, close: Function });
const { api, labels, initial } = props.model;
const query = ref(initial);
const repo = ref('');
const input = ref(null);
const backButton = ref(null);
const results = ref([]);
const files = ref([]);
const projector = ref(null);
const includeProjector = ref(true);
const info = ref(null);
const token = ref('');
const saving = ref(false);
const loading = ref(true);
const error = ref('');
const lifetime = new AbortController();
let request;
let timer;

const recommended = computed(() => files.value.find((file) => file.quant === 'Q4_K_M') || files.value.find((file) => /^Q4/.test(file.quant)));
const repoUrl = computed(() => 'https://huggingface.co/' + repo.value.split('/').map(encodeURIComponent).join('/'));

async function load(path, apply) {
  clearTimeout(timer);
  request?.abort();
  const controller = new AbortController();
  request = controller;
  loading.value = true;
  error.value = '';
  try {
    const response = await api(path, undefined, { signal: controller.signal });
    if (!controller.signal.aborted) apply(response);
  } catch (failure) {
    if (!controller.signal.aborted) error.value = failure.message;
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}

function search() {
  results.value = [];
  return load('/api/hf/search?q=' + encodeURIComponent(query.value.trim()), (response) => {
    results.value = response.models || [];
  });
}

function openRepo(id, focus = true) {
  repo.value = id;
  files.value = [];
  projector.value = null;
  includeProjector.value = true;
  if (focus) nextTick(() => backButton.value?.focus());
  return load('/api/hf/files?repo=' + encodeURIComponent(id), (response) => {
    files.value = response.files || [];
    projector.value = (response.mmproj || []).find((file) => /F16/i.test(file.quant)) || response.mmproj?.[0];
  });
}

function back() {
  repo.value = '';
  nextTick(() => input.value?.focus());
  search();
}

watch(query, () => {
  clearTimeout(timer);
  request?.abort();
  loading.value = true;
  timer = setTimeout(search, 350);
}, { flush: 'sync' });

async function saveToken() {
  if (saving.value) return;
  saving.value = true;
  try {
    await api('/api/hf', { token: token.value }, { signal: lifetime.signal });
    info.value = { ...info.value, hasToken: !!token.value.trim() };
    token.value = '';
    props.model.tokenSaved();
  } catch (failure) {
    if (!lifetime.signal.aborted) props.model.error(failure);
  } finally {
    saving.value = false;
  }
}

function download(file) {
  props.close();
  props.model.download(repo.value, file, includeProjector.value ? projector.value : null);
}

onMounted(async () => {
  if (/^[\w.-]+\/[\w.-]+$/.test(initial)) openRepo(initial);
  else search();
  try { info.value = await api('/api/hf', undefined, { signal: lifetime.signal }); }
  catch { /* the catalog is available without a token */ }
});
onBeforeUnmount(() => {
  clearTimeout(timer);
  request?.abort();
  lifetime.abort();
});
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <form v-if="!repo" class="hf-search" @submit.prevent="search">
      <span class="tw:grid" aria-hidden="true" v-html="model.icons.search"></span>
      <input ref="input" v-model="query" class="input tw:min-w-0" :placeholder="labels.search" :aria-label="labels.search">
    </form>
    <template v-else>
      <button ref="backButton" type="button" class="btn ghost sm" @click="back">{{ labels.back }}</button>
      <div class="hf-head tw:mt-2 tw:flex-wrap">
        <b class="tw:min-w-0 tw:break-all">{{ repo }}</b>
        <a class="bin-link" :href="repoUrl" target="_blank" rel="noopener noreferrer">{{ labels.repoPage }}</a>
      </div>
    </template>
    <div class="hf-list" :aria-busy="loading">
      <div v-if="loading" class="hf-empty" role="status">
        <span class="tw:grid" aria-hidden="true" v-html="model.icons.loading"></span>{{ repo ? labels.reading : labels.searching }}
      </div>
      <div v-else-if="error" class="hf-empty err" role="alert">{{ error }}</div>
      <template v-else-if="repo">
        <label v-if="projector" class="hf-mm">
          <input v-model="includeProjector" type="checkbox"><span>{{ model.projectorLabel(projector) }}</span>
        </label>
        <div v-if="!files.length" class="hf-empty">{{ labels.noFiles }}</div>
        <div v-for="file in files" :key="file.parts[0] || file.name" class="hf-file tw:max-sm:flex-wrap">
          <span class="hf-q">{{ file.quant || '?' }}</span>
          <div class="hf-f-main tw:max-sm:basis-1/2">
            <div class="hf-f-name tw:flex-wrap tw:whitespace-normal">
              <span class="tw:min-w-0 tw:break-all">{{ file.name }}</span>
              <span v-if="file === recommended" class="tag ok">{{ labels.recommended }}</span>
            </div>
            <div class="hf-f-sub">{{ model.fileSize(file) }}</div>
          </div>
          <button type="button" class="btn sm tw:max-sm:ml-auto" :class="{ primary: file === recommended }" @click="download(file)">
            <span class="tw:contents" aria-hidden="true" v-html="model.icons.download"></span>{{ labels.download }}
          </button>
        </div>
      </template>
      <template v-else>
        <div v-if="!results.length" class="hf-empty">{{ labels.empty }}</div>
        <button v-for="entry in results" :key="entry.id" type="button" class="hf-repo tw:max-sm:flex-wrap tw:max-sm:gap-2"
          :aria-label="entry.id" @click="openRepo(entry.id)">
          <span class="hf-r-main tw:max-sm:basis-full">
            <span class="hf-r-name tw:block">{{ entry.id.split('/').at(-1) }}</span>
            <span v-if="entry.id.includes('/')" class="hf-r-owner">{{ entry.id.split('/')[0] }}</span>
          </span>
          <span class="hf-r-stat" :title="labels.downloads">
            <span class="tw:contents" aria-hidden="true" v-html="model.icons.download"></span>{{ model.count(entry.downloads) }}
          </span>
          <span class="hf-r-stat" :title="labels.likes">
            <span class="tw:contents" aria-hidden="true" v-html="model.icons.likes"></span>{{ model.count(entry.likes) }}
          </span>
        </button>
      </template>
    </div>
    <details v-if="info" class="hf-token">
      <summary>{{ labels.token }}</summary>
      <form class="inline" @submit.prevent="saveToken">
        <input v-model="token" type="password" class="input mono tw:min-w-0 tw:flex-1" :aria-label="labels.token"
          :placeholder="info.hasToken ? labels.savedToken : 'hf_...'" autocomplete="off" :disabled="saving">
        <button type="submit" class="btn" :disabled="saving">{{ labels.save }}</button>
      </form>
      <small class="muted tw:break-all">{{ labels.directory(info.dir) }}</small>
    </details>
  </div>
  <footer class="modal-foot tw:shrink-0"><button type="button" class="btn" @click="close">{{ labels.close }}</button></footer>
</template>
