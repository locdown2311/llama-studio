<script setup>
// Botão que abre a barra lateral (celular) ou traz de volta a barra recolhida (PC). O lugar dele muda com o layout
// (cabeçalho do chat ou canto da página): quem muda é o contêiner. O `inert` (gaveta aberta) é posto pelo layout na
// hora, para o foco poder voltar ao botão logo depois de fechar a gaveta.
defineProps({ state: { type: Object, required: true }, labels: { type: Object, required: true }, icon: { type: String, required: true }, actions: { type: Object, required: true } });
</script>

<template>
  <button id="side-btn" class="square-btn" type="button" :title="labels.menu" :aria-label="labels.open" aria-controls="side"
    :aria-expanded="String(state.expanded)" @click="actions.toggle()" v-html="icon"></button>
</template>
