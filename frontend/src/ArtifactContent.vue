<script setup>
defineProps({ content: { type: Object, required: true } });
</script>

<template>
  <iframe v-if="content.frame" class="prev-frame art-frame" :srcdoc="content.frame.document"
    :sandbox="content.frame.sandbox" :title="content.frame.title" referrerpolicy="no-referrer" allow="fullscreen; clipboard-write; autoplay"></iframe>
  <div v-else class="art-md md" v-html="content.html"></div>
</template>
