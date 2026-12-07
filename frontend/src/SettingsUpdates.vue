<script setup>
import { ref } from 'vue';

const props = defineProps({ model: { type: Object, required: true } });
const loading = ref(false);

async function check() {
  loading.value = true;
  try { await props.model.check(); }
  finally { loading.value = false; }
}
</script>

<template>
  <div class="form tw:gap-2.5">
    <p class="muted tw:m-0 tw:text-[13.5px]">{{ model.info }}</p>
    <div class="tw:flex tw:flex-wrap tw:gap-2">
      <button type="button" class="btn" :disabled="loading" @click="check">{{ loading ? model.loading : model.label }}</button>
      <button v-if="model.reset" type="button" class="btn ghost" @click="model.reset">{{ model.resetLabel }}</button>
    </div>
  </div>
</template>
