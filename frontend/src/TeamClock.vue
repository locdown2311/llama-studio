<script setup>
import { ref, watch } from 'vue';
import { useNow } from './messages/agentGroupState.js';

const props = defineProps({ clock: Object, fallback: String });
const now = ref(Date.now());
watch(() => props.clock?.start, (start, _, cleanup) => {
  if (!start) return;
  now.value = Date.now();
  cleanup(useNow(t => { if (!document.hidden) now.value = t; }));
}, { immediate: true });
</script>

<template>
  <span class="tw:tabular-nums">{{ clock?.start ? clock.format(now - clock.start) : fallback }}</span>
</template>
