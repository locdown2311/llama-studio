<script setup>
defineProps({
  action: { type: Object, required: true },
  mobile: { type: Boolean, default: false },
});
</script>

<template>
  <button type="button" :class="mobile ? 'btn ghost' : ['chip', action.classes]"
    :title="action.title || action.label || action.text" :aria-label="action.label || action.text" :aria-pressed="action.pressed" @click="action.run">
    <span class="tw:contents" aria-hidden="true" v-html="action.icon"></span>
    <span v-if="action.text" :class="{ 'action-caption': !mobile && action.icon && action.classes !== 'primary' }">{{ action.text }}</span>
  </button>
</template>
