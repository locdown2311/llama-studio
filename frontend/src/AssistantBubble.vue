<script setup>
import { ref, watch } from 'vue';
import MarkdownBody from './MarkdownBody.js';

const props = defineProps({
  content: { type: Object, required: true },
});
const imageFailed = ref(false);
watch(() => props.content.thumbnail?.src, () => { imageFailed.value = false; });
</script>

<template>
  <div class="md tw:text-[15px] tw:leading-[1.65] tw:[overflow-wrap:anywhere]" :class="{ 'md-live': content.live }">
    <button v-if="content.thumbnail && !imageFailed" class="ans-thumb" type="button" :title="content.thumbnail.title"
      :aria-label="content.thumbnail.title" @click="content.thumbnail.open">
      <img :src="content.thumbnail.src" alt="" loading="lazy" referrerpolicy="no-referrer" @error="imageFailed = true">
      <span v-if="content.thumbnail.more" class="ans-n">+{{ content.thumbnail.more }}</span>
    </button>
    <MarkdownBody :content="content" />
  </div>
</template>
