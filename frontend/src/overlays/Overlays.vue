<script setup>
import { listMotion } from '../listMotion.js';
const motion = listMotion('bot');
import BotNote from './BotNote.vue';
import ImageGallery from './ImageGallery.vue';
import FloatingMenu from './FloatingMenu.vue';
import ProofViewer from './ProofViewer.vue';

// O que flutua sobre a página inteira: avisos dos robôs, galeria de imagens, menus flutuantes e a sombra do arquivo
// arrastado do explorador para o chat. O JS do studio só muda o estado.
const props = defineProps({ state: { type: Object, required: true }, icons: { type: Object, required: true }, labels: { type: Object, required: true } });
const dismiss = (id) => { props.state.notes = props.state.notes.filter((n) => n.id !== id); };
</script>

<template>
  <TransitionGroup id="bot-notes" tag="div" aria-live="polite" v-bind="motion">
    <BotNote v-for="n in state.notes" :key="n.id" :note="n" :icons="icons" :labels="labels" @close="dismiss(n.id)" />
  </TransitionGroup>
  <ImageGallery v-if="state.gallery" :gallery="state.gallery" :icons="icons" :labels="labels.gallery" @close="state.gallery = null" />
  <ProofViewer v-if="state.proof" :key="state.proof.key" :proof="state.proof" :icons="icons" @close="state.proof = null" />
  <FloatingMenu v-if="state.menu" :key="state.menu.id" :menu="state.menu" :icons="icons" @close="state.menu = null" />
  <div v-if="state.ghost" class="drag-ghost" :style="{ transform: `translate(${state.ghost.x + 14}px, ${state.ghost.y + 10}px)` }">
    <span class="tw:grid" :style="{ color: state.ghost.color }" v-html="icons[state.ghost.icon] || icons.file"></span>{{ state.ghost.name }}
  </div>
</template>
