<script setup>
import MessageAction from './MessageAction.vue';

defineProps({
  actions: { type: Array, required: true },
  mobile: { type: Object, default: null },
});
</script>

<template>
  <details v-if="mobile" class="msg-mobile-actions">
    <summary :aria-label="mobile.label" v-html="mobile.icon"></summary>
    <MessageAction :action="mobile.action" mobile />
  </details>
  <div class="chips tw:flex tw:flex-wrap tw:gap-[6px]">
    <template v-for="action in actions" :key="action.id">
      <span v-if="action.items" class="rate">
        <MessageAction v-for="item in action.items" :key="item.id" :action="item" />
      </span>
      <MessageAction v-else :action="action" />
    </template>
  </div>
</template>
