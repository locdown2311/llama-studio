<script setup>
import CompactMark from './CompactMark.vue';
import ErrorBlock from './ErrorBlock.vue';
import NoticeLine from './NoticeLine.vue';
import UserTurn from './UserTurn.vue';
import AssistantTurn from './AssistantTurn.vue';
import HomeWelcome from './HomeWelcome.vue';

// A lista da conversa. O Vue cuida da ordem e da reconciliação por chave (o início do bloco); cada bloco é um
// componente. Esta lista é desenhada por render() síncrono para quem mede a rolagem logo após renderMessages().
defineProps({
  items: { type: Array, required: true },
  more: { type: Object, default: null },
  icons: { type: Object, required: true },
});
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
    <HomeWelcome v-else-if="item.kind === 'empty'" :welcome="item" :icons="icons" />
  </template>
</template>
