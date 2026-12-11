<script setup>
import { computed } from 'vue';

const props = defineProps({ block: { type: Object, required: true }, icons: { type: Object, default: null } });
const label = computed(() => props.block.options[props.block.value]);
const progress = computed(() => `${props.block.value / (props.block.options.length - 1) * 100}%`);
</script>

<template>
  <div class="think-length" :title="block.title">
    <div class="think-length-caption">
      <label :for="block.id">{{ block.label }}</label>
      <span class="think-length-value" aria-hidden="true">{{ label }}</span>
    </div>
    <input :id="block.id" type="range" min="0" :max="block.options.length - 1" step="1" :value="block.value"
      :aria-valuetext="label" :aria-describedby="block.note ? block.id + '-note' : undefined" :style="{ '--think-length-progress': progress }" @input="block.run(Number($event.target.value))">
    <small v-if="block.note" :id="block.id + '-note'" class="think-length-note">{{ block.note }}</small>
  </div>
</template>
