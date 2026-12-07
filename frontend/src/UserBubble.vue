<script setup>
defineProps({
  parts: { type: Array, default: () => [] },
  goal: { type: Object, default: null },
});
</script>

<template>
  <div class="bubble tw:max-w-[78%] tw:whitespace-pre-wrap tw:rounded-[12px] tw:bg-[var(--user-bg)]
    tw:px-[15px] tw:py-[10px] tw:text-[15px] tw:leading-[1.6] tw:[overflow-wrap:anywhere]"
    :class="{ 'goal-bubble': goal }">
    <template v-if="goal">
      <div class="goal-lab"><span class="tw:contents" aria-hidden="true" v-html="goal.icon"></span>{{ goal.label }}</div>
      <div class="goal-main">{{ goal.text }}</div>
      <details v-if="goal.instructions" class="goal-more">
        <summary>{{ goal.instructionsLabel }}</summary>
        <div class="goal-rest">{{ goal.instructions }}</div>
      </details>
    </template>
    <template v-else>
      <template v-for="(part, index) in parts" :key="index">
        <span v-if="part.kind" class="pill" :class="`pill-${part.kind}`" :title="part.title"
          @click="part.open?.()"><span class="k">{{ part.label }}:</span>{{ part.text }}</span>
        <template v-else>{{ part.text }}</template>
      </template>
    </template>
  </div>
</template>
