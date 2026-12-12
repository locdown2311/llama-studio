<script setup>
import { computed, ref, watch } from 'vue';

const props = defineProps({ model: { type: Object, required: true } });
const open = ref(false);
const source = ref(false);
const formatted = computed(() => props.model.formatObjective(props.model.objective));
watch(() => props.model.objective, () => { open.value = false; source.value = false; });
</script>

<template>
  <div v-if="model.objective" class="team-objective">
    <div class="tw:flex tw:flex-wrap tw:items-center tw:gap-[8px]">
      <button type="button" class="objective-toggle" :aria-expanded="open" @click="open = !open">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="m6 3 5 5-5 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        {{ open ? model.collapseLabel : model.expandLabel }}
      </button>
      <button v-if="open" type="button" class="btn ghost sm" @click="source = !source">
        {{ source ? model.formattedLabel : model.sourceLabel }}
      </button>
    </div>
    <div v-if="open" class="objective-body" tabindex="0">
      <div v-if="source" class="objective-source">{{ model.objective }}</div>
      <div v-else class="md" v-html="formatted"></div>
    </div>
  </div>
</template>
