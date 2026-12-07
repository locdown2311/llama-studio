<script setup>
import { ref } from 'vue';

// Página HTML/SVG que o agente escreveu: o cartão com as ações (painel de arquivos, comentar um elemento,
// atualizar, tela cheia, aba) e a prévia, que abre e fecha aqui mesmo sem redesenhar a conversa. O quadro da
// prévia é montado pelo código de prévias (mountPreviews) dentro do .html-prev.
const props = defineProps({ card: { type: Object, required: true }, icons: { type: Object, required: true } });
const view = ref(props.card.view);
const box = ref(null);
function toggle() {
  view.value = !view.value;
  props.card.setView(view.value);
}
function refresh() {
  if (!box.value) return;
  delete box.value.dataset.mounted;
  box.value.innerHTML = '';
  props.card.mount();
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
        <button type="button" class="prev-tool prev-pick" :title="card.labels.pick" :aria-label="card.labels.pick" @click="card.pick(box)" v-html="icons.chat"></button>
        <button type="button" class="prev-tool" :title="card.labels.refresh" :aria-label="card.labels.refresh" @click="refresh" v-html="icons.refresh"></button>
      </template>
      <button type="button" class="prev-tool" :title="card.labels.full" :aria-label="card.labels.full" @click="card.full()" v-html="icons.expand"></button>
      <button type="button" class="prev-tool" :title="card.labels.tab" :aria-label="card.labels.tab" @click="card.tab()" v-html="icons.external"></button>
      <button type="button" class="prev-tool" :title="view ? card.labels.hide : card.labels.show" :aria-label="card.labels.preview"
        :aria-expanded="String(view)" @click="toggle" v-html="icons[view ? 'up' : 'eye']"></button>
    </div>
    <div v-if="view" ref="box" class="html-prev" :data-keep="card.key" :data-ws="card.ws" :data-path="card.path"></div>
  </div>
</template>
