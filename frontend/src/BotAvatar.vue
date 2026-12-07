<script setup>
defineProps({ avatar: { type: Object, required: true }, size: { type: Number, default: 32 } });
</script>

<template>
  <span class="bot-av" aria-hidden="true" :style="{ background: avatar.color, width: size + 'px', height: size + 'px',
    fontSize: Math.round(size * .42) + 'px' }">{{ avatar.initial }}</span>
</template>
