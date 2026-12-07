<script setup>
defineProps({
  action: { type: Object, required: true },
  mobile: { type: Boolean, default: false },
});
</script>

<template>
  <button type="button" :class="mobile ? 'btn ghost' : ['chip', action.classes]"
    :title="action.title" :aria-label="action.label" :aria-pressed="action.pressed" @click="action.run">
    <span class="tw:contents" aria-hidden="true" v-html="action.icon"></span>
    {{ action.text }}
  </button>
</template>
