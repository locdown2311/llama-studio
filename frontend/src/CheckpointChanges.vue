<script setup>
import CheckpointFile from './CheckpointFile.vue';

const props = defineProps({ model: { type: Object, required: true } });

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
      <button v-if="model.undoAll" type="button" class="btn sm" @click.stop.prevent="model.undoAll">{{ model.undoLabel }}</button>
    </summary>
    <CheckpointFile v-for="file in model.files" :key="file.path" :file="file" :model="model" />
  </details>
</template>
