<script setup>
import { ref } from 'vue';

const props = defineProps({ model: Object, close: Function });
const pending = ref(false);
const error = ref('');

async function apply() {
  if (pending.value) return;
  pending.value = true;
  error.value = '';
  try { if (await props.model.apply()) props.close(); }
  catch (failure) { error.value = failure.message; }
  finally { pending.value = false; }
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <template v-if="model.files.length">
      <ul class="fork-files tw:list-none tw:p-0">
        <li v-for="file in model.files" :key="file.path" class="fork-file">
          <code :title="file.path">{{ file.path }}</code><span class="add">{{ file.add }}</span><span v-if="file.del" class="del">{{ file.del }}</span>
        </li>
      </ul>
      <pre class="fork-patch" tabindex="0">{{ model.patch }}</pre>
    </template>
    <p v-else class="muted tw:m-0">{{ model.empty }}</p>
    <p v-if="error" class="eng-err" role="alert">{{ error }}</p>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button type="button" class="btn" :disabled="pending" @click="close">{{ model.closeLabel }}</button>
    <button v-if="model.files.length" type="button" class="btn primary" :disabled="pending" @click="apply">{{ model.applyLabel }}</button>
  </footer>
</template>
