<script setup>
import { onMounted, onBeforeUnmount, ref } from 'vue';

const props = defineProps({ model: Object, close: Function });
const output = ref('');
const error = ref('');
const busy = ref(true);
const lifetime = new AbortController();

async function refresh() {
  busy.value = true;
  error.value = '';
  try { output.value = await props.model.read(lifetime.signal); }
  catch (failure) { if (!lifetime.signal.aborted) error.value = failure.message; }
  finally { busy.value = false; }
}

onMounted(refresh);
onBeforeUnmount(() => lifetime.abort());
</script>

<template>
  <div class="modal-body tw:min-h-0" :aria-busy="busy">
    <p v-if="error" role="alert" class="eng-err">{{ error }}</p>
    <p v-else-if="busy && !output" class="muted" role="status">{{ model.loading }}</p>
    <pre v-else class="proc-out" tabindex="0">{{ output || model.empty }}</pre>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button type="button" class="btn" :disabled="busy" @click="refresh">{{ model.refresh }}</button>
    <button type="button" class="btn primary" @click="close">{{ model.closeLabel }}</button>
  </footer>
</template>
