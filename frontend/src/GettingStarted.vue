<script setup>
import { computed, ref } from 'vue';

const props = defineProps({
  steps: { type: Array, required: true },
  labels: { type: Object, required: true },
  checkIcon: { type: String, required: true },
});
const emit = defineEmits(['dismiss']);
const open = ref(false);
const trigger = ref(null);
const done = computed(() => props.steps.filter((step) => step.done).length);

function run(step) {
  open.value = false;
  trigger.value?.focus({ preventScroll: true });
  step.run();
}
</script>

<template>
  <section v-if="steps.length && done < steps.length" id="getting-started" class="gs" :aria-label="labels.title">
    <button ref="trigger" type="button" class="gs-head tw:flex tw:w-full tw:items-center tw:gap-2"
      :aria-expanded="open" aria-controls="getting-started-steps" @click="open = !open">
      <span class="gs-ring tw:grid" aria-hidden="true">
        <svg viewBox="0 0 16 16" width="15" height="15">
          <circle cx="8" cy="8" r="6" fill="none" stroke="var(--line-2)" stroke-width="2.2" />
          <circle cx="8" cy="8" r="6" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round"
            pathLength="100" :stroke-dasharray="`${done / steps.length * 100} 100`" transform="rotate(-90 8 8)" />
        </svg>
      </span>
      <b class="tw:flex-1 tw:text-left">{{ labels.title }}</b>
      <span class="gs-n" role="status">{{ labels.progress(done, steps.length) }}</span>
    </button>
    <Transition enter-active-class="tw:transition-opacity tw:duration-150 tw:motion-reduce:transition-none"
      enter-from-class="tw:opacity-0">
      <div v-show="open" id="getting-started-steps" class="gs-list tw:flex tw:flex-col">
        <button v-for="step in steps" :key="step.id" type="button" class="gs-item tw:flex tw:items-start tw:gap-2 tw:text-left"
          :class="{ done: step.done }" @click="run(step)">
          <span class="gs-box" aria-hidden="true" v-html="step.done ? checkIcon : ''"></span>
          <span class="conv-text">
            <span class="conv-name">{{ step.label }}</span><span class="conv-prev">{{ step.description }}</span>
            <span v-if="step.done" class="tw:sr-only">{{ labels.done }}</span>
          </span>
        </button>
        <button type="button" class="gs-hide tw:self-end" @click="emit('dismiss')">{{ labels.dismiss }}</button>
      </div>
    </Transition>
  </section>
</template>
