<script setup>
defineProps({ avatar: { type: Object, required: true }, size: { type: Number, default: 32 } });
</script>

<template>
  <span class="bot-av" aria-hidden="true" :style="{ '--bot-color': avatar.color, width: size + 'px', height: size + 'px',
    fontSize: Math.round(size * .42) + 'px' }">
    <span v-if="avatar.icon" class="tw:contents" v-html="avatar.icon"></span>
    <template v-else>{{ avatar.initial }}</template>
  </span>
</template>
