<script setup>
defineProps({
  content: { type: Object, required: true },
});

// O renderer de Markdown preserva os nós existentes entre fragmentos do stream.
const vMarkdown = {
  mounted(element, { value }) {
    value.patch(element, value);
  },
  updated(element, { value, oldValue }) {
    if (value.html !== oldValue.html || value.images || oldValue.images) value.patch(element, value);
  },
};
</script>

<template>
  <div v-markdown="content" class="md tw:text-[15px] tw:leading-[1.65] tw:[overflow-wrap:anywhere]"></div>
</template>
