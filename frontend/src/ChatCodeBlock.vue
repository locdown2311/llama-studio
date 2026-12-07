<script setup>
import { computed, onBeforeUnmount, ref } from 'vue';

const props = defineProps({ model: { type: Object, required: true } });
const copiedId = ref(null);
const openedId = ref(null);
const collapsed = computed(() => props.model.collapsed && openedId.value !== props.model.id);
let copiedTimer;
let alive = true;

async function copy() {
  const { id, text, copyError } = props.model;
  try { await navigator.clipboard.writeText(text); }
  catch (error) { if (alive) copyError(error); return; }
  if (!alive || props.model.id !== id) return;
  copiedId.value = id;
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => { copiedId.value = null; }, 1400);
}

function expand() {
  props.model.expand();
  openedId.value = props.model.id;
}

onBeforeUnmount(() => { alive = false; clearTimeout(copiedTimer); });
</script>

<template>
  <div class="code" :data-code="model.id"
    :class="{ live: model.live, collapsed, expanded: model.expandable && !collapsed,
      'has-prev': model.preview, 'show-prev': model.preview?.shown }">
    <div v-if="!model.live" class="code-head">
      <span class="code-lang" :style="{ '--lang': model.languageColor }"><i></i>{{ model.language }}</span>
      <span v-if="model.preview" class="prev-tabs">
        <button type="button" data-prevact="view" :class="{ on: model.preview.shown }">{{ model.preview.view }}</button>
        <button type="button" data-prevact="code" :class="{ on: !model.preview.shown }">{{ model.preview.code }}</button>
      </span>
      <span class="spacer"></span>
      <span class="code-lines">{{ model.lines }}</span>
      <button v-for="tool in model.preview?.tools" :key="tool.id" type="button" class="prev-tool"
        :class="{ 'prev-pick': tool.id === 'pick' }" :data-prevact="tool.id" :title="tool.label"
        :aria-label="tool.label" v-html="tool.icon"></button>
      <button type="button" class="copy-btn" :class="{ done: copiedId === model.id }"
        :aria-label="copiedId === model.id ? model.copied : model.copy" @click.stop="copy">
        <span class="code-copy-icon tw:contents" aria-hidden="true" v-html="model.copyIcon"></span>
        <span>{{ copiedId === model.id ? model.copied : model.copy }}</span>
      </button>
    </div>
    <div v-if="model.preview" :key="model.id" class="html-prev" :data-keep="model.id" :data-lang="model.preview.lang"></div>
    <pre class="tw:overflow-x-auto"><code v-if="model.live">{{ model.text }}</code><code v-else class="hljs" v-html="model.highlighted"></code></pre>
    <button v-if="collapsed" type="button" class="code-more" @click="expand">{{ model.showAll }}</button>
  </div>
</template>
