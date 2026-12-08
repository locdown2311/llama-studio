<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import HtmlPreview from './preview/HtmlPreview.vue';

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

// HTML, SVG e diagramas: Visualizar mostra a página (só então ela roda), Código volta ao texto; comentar um elemento
// liga a prévia antes, se precisar. A escolha fica guardada pelo studio (setView).
const shown = ref(!!props.model.preview?.shown);
watch(() => props.model.preview?.shown, (v) => { shown.value = !!v; });
const previewRef = ref(null);
function setView(on) {
  shown.value = on;
  props.model.preview.setView(on);
}
async function runTool(id) {
  if (id === 'pick') {
    if (!shown.value) { setView(true); await nextTick(); }
    previewRef.value?.togglePick();
  } else props.model.preview.run(id);
}

onBeforeUnmount(() => { alive = false; clearTimeout(copiedTimer); });
</script>

<template>
  <div class="code" :data-code="model.id"
    :class="{ live: model.live, collapsed, expanded: model.expandable && !collapsed,
      'has-prev': model.preview, 'show-prev': model.preview && shown }">
    <div v-if="!model.live" class="code-head">
      <span class="code-lang" :style="{ '--lang': model.languageColor }"><i></i>{{ model.language }}</span>
      <span v-if="model.preview" class="prev-tabs">
        <button type="button" :class="{ on: shown }" :aria-pressed="String(shown)" @click="setView(true)">{{ model.preview.view }}</button>
        <button type="button" :class="{ on: !shown }" :aria-pressed="String(!shown)" @click="setView(false)">{{ model.preview.code }}</button>
      </span>
      <span class="spacer"></span>
      <span class="code-lines">{{ model.lines }}</span>
      <button v-for="tool in model.preview?.tools" :key="tool.id" type="button" class="prev-tool"
        :class="{ 'prev-pick': tool.id === 'pick', on: tool.id === 'pick' && previewRef?.picking }" :title="tool.label"
        :aria-label="tool.label" @click="runTool(tool.id)" v-html="tool.icon"></button>
      <button type="button" class="copy-btn" :class="{ done: copiedId === model.id }"
        :aria-label="copiedId === model.id ? model.copied : model.copy" @click.stop="copy">
        <span class="code-copy-icon tw:contents" aria-hidden="true" v-html="model.copyIcon"></span>
        <span>{{ copiedId === model.id ? model.copied : model.copy }}</span>
      </button>
    </div>
    <HtmlPreview v-if="model.preview && shown" ref="previewRef" :key="model.id" :preview="model.preview.page" />
    <pre class="tw:overflow-x-auto"><code v-if="model.live">{{ model.text }}</code><code v-else class="hljs" v-html="model.highlighted"></code></pre>
    <button v-if="collapsed" type="button" class="code-more" @click="expand">{{ model.showAll }}</button>
  </div>
</template>
