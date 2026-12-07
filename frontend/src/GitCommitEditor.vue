<script setup>
import { ref } from 'vue';

const props = defineProps({ model: Object, close: Function });
const draft = ref('');
const error = ref('');
const busy = ref(false);

async function save() {
  if (busy.value || !draft.value.trim()) return;
  busy.value = true;
  error.value = '';
  try { await props.model.commit(draft.value); props.close(); }
  catch (failure) { error.value = failure.message; }
  finally { busy.value = false; }
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <form :id="model.id" class="git-commit-form" @submit.prevent="save">
      <p>{{ model.summary }}</p>
      <label for="git-commit-message">{{ model.label }}</label>
      <textarea id="git-commit-message" v-model="draft" class="textarea" rows="4" :disabled="busy" @keydown.ctrl.enter.prevent="save" @keydown.meta.enter.prevent="save"></textarea>
      <p v-if="error" class="err" role="alert">{{ error }}</p>
    </form>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button class="btn" type="button" @click="close">{{ model.cancel }}</button>
    <button class="btn primary" type="submit" :form="model.id" :disabled="busy || !draft.trim()">{{ model.submit }}</button>
  </footer>
</template>
