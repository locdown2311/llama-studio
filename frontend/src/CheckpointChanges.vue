<script setup>
import { computed, ref } from 'vue';
import CheckpointFile from './CheckpointFile.vue';

const props = defineProps({ model: { type: Object, required: true } });

const pendingOnly = ref(false);
const pending = computed(() => props.model.files.filter(f => !props.model.state.accepted.has(f.diffKey)));
const reviewed = computed(() => props.model.files.length - pending.value.length);

function toggle(event) {
  const { open } = event.currentTarget;
  if (props.model.state.sectionOpen === open) return;
  props.model.state.sectionOpen = open;
  props.model.saveSection(open);
}
</script>

<template>
  <details class="chg" :open="model.state.sectionOpen" @toggle="toggle">
    <summary class="chg-head tw:flex tw:items-center">
      <span class="tw:contents" aria-hidden="true" v-html="model.icon"></span>
      <span>{{ model.title }}</span>
      <span class="chg-n">{{ model.count }}</span>

    </summary>
    <div class="review-tools tw:flex tw:flex-wrap tw:items-center tw:gap-2">
      <span class="muted small" role="status">{{ model.progress(reviewed) }}</span>
      <label class="small"><input type="checkbox" v-model="pendingOnly"> {{ model.pending }}</label>
      <button type="button" class="btn sm" @click="model.reload">{{ model.refresh }}</button>
      <button v-if="model.undoAll && pending.some(f => f.undo)" type="button" class="btn sm" @click="model.undoAll">{{ model.undoLabel }}</button>
    </div>
    <CheckpointFile v-for="file in pendingOnly ? pending : model.files" :key="file.path" :file="file" :model="model" />
  </details>
</template>

<style scoped>
.review-tools { padding: 0 10px 8px; }
</style>
