<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps({ model: { type: Object, required: true }, close: { type: Function, required: true } });
const installed = ref(null);
const loadError = ref('');
const query = ref('');
const results = ref(null);
const searchError = ref('');
const searching = ref(false);
const log = ref('');
const busy = ref(false);

async function load() {
  try { installed.value = await props.model.load(); loadError.value = ''; }
  catch (error) { loadError.value = error.message; }
}

watch(query, (value, previous, cleanup) => {
  const term = value.trim();
  results.value = null;
  searchError.value = '';
  searching.value = term.length >= 2;
  if (!searching.value) return;
  let current = true;
  const timer = setTimeout(async () => {
    try { const found = await props.model.search(term); if (current) results.value = found; }
    catch (error) { if (current) searchError.value = error.message; }
    finally { if (current) searching.value = false; }
  }, 350);
  cleanup(() => { current = false; clearTimeout(timer); });
});

let active = true;
async function apply(name, add) {
  if (busy.value) return;
  busy.value = true;
  try {
    if (!add && !await props.model.confirmRemove(name)) return;
    log.value = props.model.command(name, add);
    log.value = await props.model.apply(name, add);
    if (active) await load();
  } catch (error) { log.value += '\n' + error.message; props.model.error(error); }
  finally { busy.value = false; }
}

onMounted(load);
onBeforeUnmount(() => { active = false; });
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <div class="pkg-box">
      <div class="pkg-list">
        <div v-if="loadError" class="err" role="alert">{{ loadError }}</div>
        <div v-else-if="!installed" class="muted">{{ model.labels.loading }}</div>
        <template v-else>
          <small class="muted">{{ installed.summary }}</small>
          <div class="pkg-chips">
            <span v-for="name in installed.names" :key="name" class="pkg-chip">
              {{ name }}<button class="icon-btn sm" type="button" :disabled="busy" :title="model.labels.remove(name)"
                :aria-label="model.labels.remove(name)" @click="apply(name, false)" v-html="model.icons.remove"></button>
            </span>
          </div>
        </template>
      </div>
      <input v-model="query" class="input" type="search" :aria-label="model.labels.search" :placeholder="model.labels.search">
      <div class="pkg-list" :aria-busy="searching">
        <div v-if="searching" class="muted">{{ model.labels.searching }}</div>
        <div v-else-if="searchError" class="err" role="alert">{{ searchError }}</div>
        <div v-else-if="results && !results.length" class="muted">{{ model.labels.empty }}</div>
        <div v-for="entry in results" :key="entry.name" class="pkg-row">
          <div class="pr-main"><b>{{ entry.name }}</b><small class="muted">{{ entry.version }} · {{ entry.desc }}</small></div>
          <button type="button" class="btn sm" :disabled="busy" @click="apply(entry.name, true)"><span class="tw:contents" v-html="model.icons.add"></span>{{ model.labels.add }}</button>
        </div>
      </div>
      <pre v-if="log" class="term pkg-log" role="status">{{ log }}</pre>
    </div>
  </div>
  <footer class="modal-foot tw:shrink-0"><button class="btn" type="button" @click="close">{{ model.labels.close }}</button></footer>
</template>
