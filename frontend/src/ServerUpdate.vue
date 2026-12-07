<script setup>
import { ref } from 'vue';

const props = defineProps({ model: Object, close: Function });
const pending = ref('');
const error = ref('');

async function update(action) {
  if (pending.value) return;
  pending.value = action.id;
  error.value = '';
  try { await action.run(props.close); }
  catch (failure) { error.value = failure.message; pending.value = ''; }
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <p class="muted tw:mt-0" :role="model.restarting ? 'status' : undefined">{{ model.description }}</p>
    <div v-if="model.notes" class="md update-notes" v-html="model.notes"></div>
    <p v-if="model.warning" class="tw:text-[var(--warn)] tw:text-sm">{{ model.warning }}</p>
    <p v-if="error" class="eng-err" role="alert">{{ error }}</p>
  </div>
  <footer v-if="model.actions" class="modal-foot tw:shrink-0 tw:flex-wrap">
    <a class="btn ghost tw:mr-auto" :href="model.url" target="_blank" rel="noopener noreferrer">{{ model.linkLabel }}</a>
    <button type="button" class="btn" :disabled="!!pending" @click="close">{{ model.closeLabel }}</button>
    <button v-for="action in model.actions" :key="action.id" class="btn" :class="{ primary: action.primary }"
      type="button" :disabled="!!pending" @click="update(action)">
      {{ pending === action.id ? model.busyLabel : action.label }}
    </button>
  </footer>
</template>
