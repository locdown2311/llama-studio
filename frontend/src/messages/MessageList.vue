<script setup>
import { provide } from 'vue';
import { LEGACY } from './legacy.js';
import CompactMark from './CompactMark.vue';
import ErrorBlock from './ErrorBlock.vue';
import NoticeLine from './NoticeLine.vue';
import UserTurn from './UserTurn.vue';
import AssistantTurn from './AssistantTurn.vue';

// A lista da conversa. O Vue cuida da ordem e da reconciliação por chave (o início do bloco). As perguntas são
// componentes (UserTurn, AssistantTurn); o conteúdo antigo que sobra (tela inicial, linha do tempo) vem pronto do código antigo e são "adotados" por v-adopt, sem recriar o nó: a
// atualização no lugar (streaming), a seleção de texto e o que está aberto continuam valendo.
// Esta lista é desenhada por render() síncrono: quem chama renderMessages() já encontra o DOM pronto.
const props = defineProps({
  items: { type: Array, required: true },
  more: { type: Object, default: null },
  icons: { type: Object, required: true },
  release: { type: Function, required: true },
  place: { type: Function, required: true },
});

provide(LEGACY, { place: (el, node) => props.place(el, node), release: (node) => props.release(node) });

const vAdopt = {
  mounted(el, { value }) { el.replaceChildren(value); },
  updated(el, { value }) {
    const old = el.firstElementChild;
    if (old === value) return;
    if (old) props.release(old);
    el.replaceChildren(value);
  },
  beforeUnmount(el) { props.release(el); },
};
</script>

<template>
  <div v-if="more" class="msg-more">
    <button type="button" class="btn sm" @click="more.showMore()"><span class="tw:contents" aria-hidden="true" v-html="icons.up"></span>{{ more.label }}</button>
    <button v-if="more.allLabel" type="button" class="link small" @click="more.showAll()">{{ more.allLabel }}</button>
  </div>
  <template v-for="item in items" :key="item.key">
    <CompactMark v-if="item.kind === 'mark'" :mark="item" :icons="icons" />
    <ErrorBlock v-else-if="item.kind === 'error'" :block="item" :icons="icons" />
    <NoticeLine v-else-if="item.kind === 'notice'" :block="item" :icons="icons" />
    <UserTurn v-else-if="item.kind === 'user'" :turn="item" :icons="icons" />
    <AssistantTurn v-else-if="item.kind === 'ai'" :turn="item" :icons="icons" />
    <div v-else v-adopt="item.node" class="msg-block" :data-start="item.start" :data-kind="item.type"></div>
  </template>
</template>
