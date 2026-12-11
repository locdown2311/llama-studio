<script setup>
import { computed } from 'vue';

const props = defineProps({ ops: { type: Array, required: true }, unified: Boolean });
const classes = { '+': 'add', '-': 'del', ' ': 'ctx', '@': 'hunk' };
const rows = computed(() => {
  if (props.unified) {
    let before = null;
    let after = null;
    return props.ops.map(([kind, text], index) => {
      const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
      if (header) {
        before = Number(header[1]);
        after = Number(header[2]);
      }
      const row = { index, class: classes[kind], text: text || ' ' };
      if (before !== null && kind !== '@') {
        if (kind !== '+') row.before = before++;
        if (kind !== '-') row.after = after++;
      }
      return row;
    });
  }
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
  <div class="diff" :class="{ unified }">
    <div v-for="row in rows" :key="row.index" :class="row.class" :data-before="row.before" :data-after="row.after">{{ row.text }}</div>
  </div>
</template>
