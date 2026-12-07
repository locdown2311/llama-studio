<script setup>
import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';

const props = defineProps({ model: Object, close: Function });
const draft = reactive({ ...props.model.values });
const result = ref(null);
const error = ref('');
const busy = ref('');
let request;

watch(draft, () => {
  request?.abort();
  result.value = null;
  error.value = '';
  if (busy.value === 'generate') busy.value = '';
}, { flush: 'sync' });

async function generate() {
  if (!draft.file.trim() || busy.value) return;
  const controller = new AbortController();
  request = controller;
  busy.value = 'generate';
  error.value = '';
  try {
    const made = await props.model.generate({ ...draft }, controller.signal);
    if (!controller.signal.aborted) result.value = made;
  } catch (failure) {
    if (!controller.signal.aborted) error.value = failure.message;
  } finally {
    if (!controller.signal.aborted) busy.value = '';
  }
}

async function browse() {
  const file = await props.model.pick(draft.file);
  if (file) {
    draft.file = file;
    generate();
  }
}

async function save() {
  if (busy.value || !result.value?.unique) return;
  busy.value = 'save';
  error.value = '';
  try {
    await props.model.save(draft.file, result.value);
    props.close();
  } catch (failure) { error.value = failure.message; }
  finally { busy.value = ''; }
}

onMounted(generate);
onBeforeUnmount(() => request?.abort());
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <form :id="model.id" class="form" @submit.prevent="generate">
      <p class="muted tw:m-0">{{ model.labels.description }}</p>
      <div class="field">
        <label :for="model.id + '-file'">{{ model.labels.file }}</label>
        <div class="tw:flex tw:flex-wrap tw:gap-2">
          <input :id="model.id + '-file'" v-model="draft.file" class="input mono tw:min-w-0 tw:flex-1"
            :placeholder="model.labels.filePlaceholder" :disabled="busy === 'save'">
          <button type="button" class="btn" :disabled="busy === 'save'" @click="browse">{{ model.labels.browse }}</button>
        </div>
      </div>
      <div class="tw:grid tw:grid-cols-1 tw:gap-2 tw:sm:grid-cols-3">
        <div v-for="field in model.fields" :key="field.key" class="field">
          <label :for="model.id + '-' + field.key">{{ field.label }}</label>
          <input :id="model.id + '-' + field.key" v-model="draft[field.key]" class="input mono" :placeholder="field.placeholder"
            :inputmode="field.inputmode" :disabled="busy === 'save'">
        </div>
      </div>
      <p v-if="error" class="eng-err tw:m-0" role="alert">{{ error }}</p>
      <div v-else-if="result" class="sig-out" aria-live="polite">
        <code class="sig-pat tw:wrap-anywhere">{{ result.pattern }}</code>
        <small>{{ model.labels.metadata(result) }} <b :class="result.unique ? 'ok' : 'warn'">{{ model.labels.uniqueness(result) }}</b></small>
      </div>
    </form>
  </div>
  <footer class="modal-foot tw:shrink-0 tw:flex-wrap">
    <button type="submit" :form="model.id" class="btn" :disabled="!!busy || !draft.file.trim()">
      {{ busy === 'generate' ? model.labels.generating : model.labels.generate }}
    </button>
    <button type="button" class="btn" :disabled="busy === 'save'" @click="close">{{ model.labels.cancel }}</button>
    <button type="button" class="btn primary" :disabled="!!busy || !result?.unique" @click="save">{{ model.labels.save }}</button>
  </footer>
</template>
