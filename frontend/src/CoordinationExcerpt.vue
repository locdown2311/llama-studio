<script setup>
import { computed } from 'vue';
import MarkdownBody from './MarkdownBody.js';

const props = defineProps({ text: String, limit: Number, renderMarkdown: Function, more: String, less: String });
const expanded = defineModel({ type: Boolean, default: false });
const long = computed(() => props.text.length > props.limit);
const clipped = computed(() => long.value && !expanded.value);
const content = computed(() => props.renderMarkdown(clipped.value ? props.text.slice(0, props.limit) + '…' : props.text));
</script>

<template>
  <div>
    <div class="md" :class="{ 'cv-clip': clipped }"><MarkdownBody :content="content" /></div>
    <button v-if="long" type="button" class="link small" :aria-expanded="expanded" @click="expanded = !expanded">
      {{ expanded ? less : more }}
    </button>
  </div>
</template>
