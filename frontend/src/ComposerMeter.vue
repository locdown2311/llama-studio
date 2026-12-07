<script setup>
import { computed } from 'vue';

const props = defineProps({
  meter: { type: Object, default: null },
  radius: { type: Number, required: true },
  center: { type: Number, required: true },
  tracks: { type: Array, required: true },
});
const dash = computed(() => {
  const circumference = 2 * Math.PI * props.radius;
  return `${((props.meter?.percent || 0) / 100 * circumference).toFixed(2)} ${circumference.toFixed(2)}`;
});
</script>

<template>
  <button type="button" :hidden="!meter" :class="meter?.level" :title="meter?.title" :aria-label="meter?.title">
    <template v-if="meter">
      <svg :viewBox="`0 0 ${center * 2} ${center * 2}`" aria-hidden="true">
        <circle :cx="center" :cy="center" :r="radius" :class="tracks[0]" />
        <circle :cx="center" :cy="center" :r="radius" :class="tracks[1]"
          :stroke-dasharray="dash" :transform="`rotate(-90 ${center} ${center})`" />
      </svg>
      <span><span class="meter-label">{{ meter.label }}</span>{{ meter.text }}</span>
    </template>
  </button>
</template>
