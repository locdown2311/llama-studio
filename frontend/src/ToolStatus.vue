<script setup>
import { computed } from 'vue';
import { useToolClock } from './tool-clock.js';

const props = defineProps({ model: { type: Object, required: true } });
const running = () => props.model.status === 'running' && !!props.model.startedAt;
const now = useToolClock(running);
const elapsed = computed(() => running() ? now.value - props.model.startedAt : 0);
</script>

<template>
  <span class="tool-state tw:flex tw:items-center tw:gap-[5px] tw:whitespace-nowrap tw:tabular-nums" role="status" :data-status="model.status">
    <span v-if="model.icon" :key="model.status" aria-hidden="true" v-html="model.icon"></span>
    <span v-if="model.label">{{ model.label }}<template v-if="elapsed > 1500"><span class="motion-number" :key="model.formatTime(elapsed)" aria-hidden="true"> · {{ model.formatTime(elapsed) }}</span></template></span>
  </span>
</template>
