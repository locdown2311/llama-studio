<script setup>
import { ref } from 'vue';
import HtmlPreview from '../../preview/HtmlPreview.vue';

// Página HTML/SVG que o agente escreveu: o cartão com as ações (painel de arquivos, comentar um elemento,
// atualizar, tela cheia, aba) e a prévia (HtmlPreview), que abre e fecha aqui mesmo sem redesenhar a conversa.
const props = defineProps({ card: { type: Object, required: true }, icons: { type: Object, required: true } });
const view = ref(props.card.view);
const preview = ref(null);
const revision = ref(0);
function toggle() {
  view.value = !view.value;
  props.card.setView(view.value);
}
</script>

<template>
  <div class="prev-card" :class="{ closed: !view }">
    <div class="prev-card-head">
      <span class="prev-card-ico" v-html="icons.eye"></span>
      <span class="prev-card-name" :title="card.path">{{ card.name }}</span>
      <span class="spacer"></span>
      <button type="button" class="prev-tool" :title="card.labels.files" :aria-label="card.labels.files" @click="card.openFiles()" v-html="icons.folder"></button>
      <template v-if="view">
        <button type="button" class="prev-tool prev-pick" :title="card.labels.pick" :aria-label="card.labels.pick" @click="preview?.togglePick()" v-html="icons.chat"></button>
        <button type="button" class="prev-tool" :title="card.labels.refresh" :aria-label="card.labels.refresh" @click="revision++" v-html="icons.refresh"></button>
      </template>
      <button type="button" class="prev-tool" :title="card.labels.full" :aria-label="card.labels.full" @click="card.full()" v-html="icons.expand"></button>
      <button type="button" class="prev-tool" :title="card.labels.tab" :aria-label="card.labels.tab" @click="card.tab()" v-html="icons.external"></button>
      <button type="button" class="prev-tool" :title="view ? card.labels.hide : card.labels.show" :aria-label="card.labels.preview"
        :aria-expanded="String(view)" @click="toggle" v-html="icons[view ? 'up' : 'eye']"></button>
    </div>
    <HtmlPreview v-if="view" ref="preview" :preview="{ ...card.page, revision }" />
  </div>
</template>
