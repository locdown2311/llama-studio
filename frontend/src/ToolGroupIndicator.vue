<script setup>
import { computed } from 'vue';

const props = defineProps({ model: { type: Object, required: true } });
const count = computed(() => props.model.todos.length
  ? `${props.model.todos.filter((status) => status === 'done').length}/${props.model.todos.length}`
  : props.model.steps);
</script>

<template>
  <b>{{ model.label }}</b>
  <span class="grp-n"> · {{ count }}</span>
  <span class="grp-sum">{{ model.summary }}</span>
  <span class="spacer"></span>
  <span v-if="model.spinner" class="grp-live" aria-hidden="true" v-html="model.spinner"></span>
  <span v-else-if="model.duration" class="grp-ms">{{ model.duration }}</span>
</template>
