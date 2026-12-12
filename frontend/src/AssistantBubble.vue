<script setup>
import { ref, watch } from 'vue';
import { playMotion } from './motion.js';
import MarkdownBody from './MarkdownBody.js';

const props = defineProps({
  content: { type: Object, required: true },
});
const body = ref(null);
// Apenas blocos recém-acrescentados. Nunca recriar texto, atrasar tokens ou animar o histórico.
watch(() => props.content.html, (_, previous) => {
  if (!props.content.live || !previous) return;
  const count = body.value?.childElementCount || 0;
  const root = body.value;
  queueMicrotask(() => {
    if (!root?.isConnected || !count || root.childElementCount <= count) return;
    const end = root.childElementCount;
    for (let i = Math.max(count, end - 4); i < end; i++) {
      playMotion(root.children[i], [{ opacity: .55 }, { opacity: 1 }], { duration: 115 + (i - end + 4) * 25, id: 'stream-block' });
    }
  });
});
const imageFailed = ref(false);
watch(() => props.content.thumbnail?.src, () => { imageFailed.value = false; });
</script>

<template>
  <div ref="body" class="md tw:text-[15px] tw:leading-[1.65] tw:[overflow-wrap:anywhere]" :class="{ 'md-live': content.live }">
    <button v-if="content.thumbnail && !imageFailed" class="ans-thumb" type="button" :title="content.thumbnail.title"
      :aria-label="content.thumbnail.title" @click="content.thumbnail.open">
      <img :src="content.thumbnail.src" alt="" loading="lazy" referrerpolicy="no-referrer" @error="imageFailed = true">
      <span v-if="content.thumbnail.more" class="ans-n">+{{ content.thumbnail.more }}</span>
    </button>
    <MarkdownBody :content="content" />
  </div>
</template>
