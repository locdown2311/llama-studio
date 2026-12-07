<script setup>
import { computed } from 'vue';

const props = defineProps({ ops: { type: Array, required: true } });
const classes = { '+': 'add', '-': 'del', ' ': 'ctx' };
const rows = computed(() => {
  const keep = new Uint8Array(props.ops.length);
  props.ops.forEach(([kind], index) => {
    if (kind !== ' ') keep.fill(1, Math.max(0, index - 2), Math.min(keep.length, index + 3));
  });

  const result = [];
  props.ops.forEach(([kind, text], index) => {
    if (keep[index]) result.push({ index, class: classes[kind], text: text || ' ' });
    else if (index === 0 || keep[index - 1]) result.push({ index, class: 'gap', text: '⋯' });
  });
  return result;
});
</script>

<template>
  <div class="diff">
    <div v-for="row in rows" :key="row.index" :class="row.class">{{ row.text }}</div>
  </div>
</template>
