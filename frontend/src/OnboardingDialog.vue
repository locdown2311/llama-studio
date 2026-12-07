<script setup>
import { computed } from 'vue';

const props = defineProps({
  state: { type: Object, required: true },
  labels: { type: Object, required: true },
  icons: { type: Object, required: true },
  actions: { type: Object, required: true },
  language: { type: String, required: true },
});

const ready = computed(() => props.state.ready && !props.state.busy);
const error = computed(() => !ready.value && props.state.error);
const status = computed(() => ready.value ? props.labels.ready : error.value ? props.labels.failure : props.state.status);
const primary = computed(() => ready.value ? props.labels.openChat : error.value ? props.labels.retry : props.labels.prepare);
const languages = [['pt', 'Português'], ['en', 'English']];
</script>

<template>
  <header class="modal-head">
    <h3>{{ labels.title }}</h3>
    <button type="button" class="icon-btn" :aria-label="labels.close" @click="actions.close" v-html="icons.close"></button>
  </header>
  <div class="modal-body tw:min-h-0">
    <div id="onb" class="onb">
      <div class="onb-lang tw:flex tw:flex-wrap tw:items-center tw:justify-end tw:gap-1.5">
        <span aria-hidden="true" v-html="icons.globe"></span>
        <button v-for="[id, name] in languages" :key="id" type="button" class="chip" :class="{ on: language === id }"
          :lang="id" :aria-pressed="language === id" @click="actions.setLanguage(id)">{{ name }}</button>
      </div>
      <p class="onb-lead">{{ labels.lead }}</p>
      <p class="onb-status tw:empty:m-0" role="status">{{ status }}</p>
      <details v-if="error" class="onb-error">
        <summary>{{ labels.details }}</summary>
        <p>{{ error }}</p>
      </details>
      <details class="onb-manual">
        <summary>{{ labels.manual }}</summary>
        <div class="onb-models tw:mt-2 tw:flex tw:flex-wrap tw:items-center tw:gap-1.5">
          <button type="button" class="btn" @click="actions.openServer">{{ labels.openServer }}</button>
          <button type="button" class="btn" @click="actions.searchModels">{{ labels.searchModels }}</button>
        </div>
      </details>
    </div>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button type="button" class="btn" @click="actions.close">{{ labels.later }}</button>
    <button type="button" class="btn primary" :disabled="state.busy" @click="actions.prepare">{{ primary }}</button>
  </footer>
</template>
