<script setup>
import ArtifactContent from './ArtifactContent.vue';

defineProps({ model: Object, close: Function, closing: Boolean });
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <div :class="model.class">
      <ArtifactContent v-if="!closing || !model.content.frame" :content="model.content" />
    </div>
  </div>
  <footer v-if="model.openTab" class="modal-foot tw:shrink-0">
    <button type="button" class="btn" @click="model.openTab.run">
      <span class="tw:contents" aria-hidden="true" v-html="model.openTab.icon"></span>{{ model.openTab.label }}
    </button>
    <button type="button" class="btn primary" @click="close">{{ model.closeLabel }}</button>
  </footer>
</template>
