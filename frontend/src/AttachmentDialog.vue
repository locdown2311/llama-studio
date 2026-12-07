<script setup>
import { ref } from 'vue';

const props = defineProps({ model: Object, close: Function });
const busy = ref(false);
const error = ref('');

async function apply(action) {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try { if (await action()) props.close(); }
  catch (failure) { error.value = failure.message; }
  finally { busy.value = false; }
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <p class="muted tw:mt-0 tw:wrap-anywhere">{{ model.description }}</p>
    <div v-if="model.options.length" class="choose-list">
      <button v-for="option in model.options" :key="option.path" type="button" :disabled="busy" @click="apply(option.run)">
        {{ option.path }}<small>{{ option.detail }}</small>
      </button>
    </div>
    <p v-if="error" class="eng-err" role="alert">{{ error }}</p>
  </div>
  <footer class="modal-foot tw:shrink-0 tw:flex-wrap">
    <button v-for="action in model.actions" :key="action.label" type="button" class="btn" :class="action.class"
      :disabled="busy" @click="apply(() => action.run(close))">{{ action.label }}</button>
  </footer>
</template>
