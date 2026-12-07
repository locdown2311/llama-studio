<script setup>
import PluginRuns from './PluginRuns.vue';

const props = defineProps({ model: { type: Object, required: true }, close: { type: Function, required: true } });

function approve() {
  props.model.accept();
  props.close();
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <p class="tw:mt-0 tw:break-words">{{ model.description }}</p>
    <PluginRuns :runs="model.runs" />
  </div>
  <footer class="modal-foot tw:shrink-0 tw:flex-wrap">
    <button type="button" class="btn" @click="close">{{ model.cancelLabel }}</button>
    <button type="button" class="btn primary" @click="approve">{{ model.acceptLabel }}</button>
  </footer>
</template>
