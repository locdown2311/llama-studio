<script setup>
import { computed } from 'vue';

const props = defineProps({ config: Object, modelValue: [String, Number], id: String, labels: Object });
const emit = defineEmits(['update:modelValue']);
const options = computed(() => props.config.opts);
const min = computed(() => options.value ? 0 : props.config.min);
const max = computed(() => options.value ? options.value.length - 1 : props.config.max);
const step = computed(() => options.value ? 1 : (props.config.step ?? 1));
const hasValue = computed(() => props.modelValue != null && String(props.modelValue).trim() !== '' && Number.isFinite(Number(props.modelValue)));
const position = computed(() => {
  const value = hasValue.value ? Number(props.modelValue) : props.config.def ?? options.value?.[0] ?? min.value;
  if (!options.value) return Math.max(min.value, Math.min(max.value, value));
  return options.value.reduce((best, item, index) => Math.abs(value - item) < Math.abs(value - options.value[best]) ? index : best, 0);
});
const percentage = computed(() => 100 * (position.value - min.value) / (max.value - min.value || 1) + '%');
const output = computed(() => hasValue.value ? props.config.format(Number(props.modelValue)) : props.labels.default);

function change(event) {
  const value = Number(event.target.value);
  emit('update:modelValue', options.value?.[value] ?? value);
}
</script>

<template>
  <div class="sld" :class="{ unset: !hasValue }">
    <input :id="id" type="range" :min="min" :max="max" :step="step" :value="position" :style="{ '--p': percentage }"
      :aria-valuetext="String(output)" @input="change">
    <output class="sld-v" :for="id">{{ output }}</output>
    <button v-if="config.optional" type="button" class="sld-x" :title="labels.reset" :aria-label="labels.reset"
      :disabled="!hasValue" @click="$emit('update:modelValue', '')" v-html="labels.resetIcon"></button>
  </div>
</template>
