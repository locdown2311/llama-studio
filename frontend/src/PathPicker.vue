<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps({ model: Object, close: Function });
const input = ref(props.model.start);
const listing = ref(null);
const selected = ref(null);
const list = ref(null);
const busy = ref(false);
const error = ref('');
let request;

const current = computed(() => selected.value?.path || (props.model.mode === 'dir' ? listing.value?.path : ''));
const canConfirm = computed(() => !busy.value && current.value && (props.model.mode !== 'file' || !selected.value?.directory));

async function browse(path, focus = false) {
  request?.abort();
  const controller = new AbortController();
  request = controller;
  busy.value = true;
  error.value = '';
  selected.value = null;
  try {
    const result = await props.model.browse(path, controller.signal);
    if (controller.signal.aborted) return;
    listing.value = result;
    input.value = result.path;
    await nextTick();
    if (list.value) list.value.scrollTop = 0;
  } catch (failure) {
    if (!controller.signal.aborted) error.value = failure.message;
  } finally {
    if (!controller.signal.aborted) {
      busy.value = false;
      if (focus) { await nextTick(); list.value?.querySelector('button')?.focus(); }
    }
  }
}

function confirm(path) {
  if (!path || busy.value) return;
  props.model.confirm(path);
  props.close();
}

function enter(entry) {
  if (entry.directory) browse(entry.path, true);
  else confirm(entry.path);
}

function browseInput() { browse(input.value.trim().replace(/^"|"$/g, '')); }

onMounted(() => browse(props.model.start));
onBeforeUnmount(() => request?.abort());
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <div class="picker-places"><button v-for="(place, index) in model.places" :key="index" type="button" :title="place.path" @click="browse(place.path)">{{ place.name }}</button></div>
    <input v-model="input" class="input mono" :placeholder="model.labels.placeholder" :aria-label="model.labels.path" @keydown.enter.prevent="browseInput">
    <nav v-if="listing?.crumbs.length" class="crumbs" :aria-label="model.labels.path">
      <template v-for="(part, index) in listing.crumbs" :key="part.path">
        <i v-if="index" aria-hidden="true">/</i><button type="button" :aria-current="index === listing.crumbs.length - 1 ? 'location' : undefined" @click="browse(part.path)">{{ part.name }}</button>
      </template>
    </nav>
    <p v-if="error" class="err" role="alert">{{ error }}</p>
    <div ref="list" class="picker-list" :aria-busy="busy">
      <button v-if="listing?.parent != null && listing.path" type="button" class="pk d tw:w-full" :aria-label="model.labels.parent" :disabled="busy" @click="browse(listing.parent, true)">
        <span class="tw:contents" v-html="model.icons.parent"></span>..
      </button>
      <div v-for="entry in listing?.items" :key="entry.path" class="tw:flex tw:items-center tw:gap-1">
        <button type="button" class="pk pick-entry tw:min-w-0 tw:flex-1" :class="{ d: entry.directory, sel: selected === entry }"
          :aria-pressed="selected === entry" :disabled="busy" @click="selected = entry" @dblclick="enter(entry)" @keydown.enter.prevent="enter(entry)">
          <span class="tw:contents" v-html="entry.icon"></span><span class="tw:flex-1 tw:truncate" :title="entry.name">{{ entry.name }}</span><small v-if="entry.size" class="muted">{{ entry.size }}</small>
        </button>
        <button v-if="entry.directory" type="button" class="icon-btn pick-open" :aria-label="model.labels.open(entry.name)" :title="model.labels.open(entry.name)"
          :disabled="busy" @click="browse(entry.path, true)" v-html="model.icons.open"></button>
      </div>
      <div v-if="busy" class="tree-empty" role="status">{{ model.labels.loading }}</div>
      <div v-else-if="listing && !listing.items.length" class="tree-empty">{{ model.labels.empty }}</div>
    </div>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <span class="muted small tw:mr-auto">{{ model.labels.hint }}</span>
    <button class="btn" type="button" @click="close">{{ model.labels.cancel }}</button>
    <button class="btn primary" type="button" :disabled="!canConfirm" @click="confirm(current)">{{ model.labels.confirm }}</button>
  </footer>
</template>

<style scoped>
.pk { background: transparent; border: 0; text-align: left; }
.pk:hover { background: var(--hover); }
.pk.sel { background: var(--accent-soft); }
.picker-list { height: min(330px, 45dvh); }
.pick-open { min-width: 44px; min-height: 44px; }
</style>
