<script setup>
import { onMounted, ref } from 'vue';
import UserBubble from '../UserBubble.vue';
import MessageActions from '../MessageActions.vue';

// Uma pergunta da conversa: hora, origem (outra conversa), imagens anexadas, aviso de imagem descrita,
// o balão, o que foi ligado automaticamente e as ações (copiar, editar, salvar, voltar até aqui).
const props = defineProps({ turn: { type: Object, required: true }, icons: { type: Object, required: true } });
const entering = ref(false);
onMounted(() => { entering.value = props.turn.enter(); });
</script>

<template>
  <div class="msg msg-user" :class="{ 'message-entering': entering }" :data-start="turn.start" data-kind="user"
    @animationend="entering = false">
    <div class="stamp">{{ turn.stamp }}</div>
    <button v-if="turn.peer" type="button" class="u-peer" :title="turn.peer.title" @click="turn.peer.open()">
      <span class="tw:contents" aria-hidden="true" v-html="icons.chat"></span>{{ turn.peer.label }}
    </button>
    <div v-if="turn.images.length" class="u-imgs">
      <img v-for="img in turn.images" :key="img.title" class="u-img" :src="img.src" :alt="img.alt" :title="img.title" @click="img.open()">
    </div>
    <div v-if="turn.desc" class="u-imgdesc" :title="turn.desc.title">
      <span class="tw:contents" aria-hidden="true" v-html="icons.image"></span>{{ turn.desc.text }}
    </div>
    <div class="tw:contents" data-chat-bubble="user"><UserBubble v-bind="turn.bubble" /></div>
    <div v-if="turn.auto" class="auto-chip" :title="turn.auto.title">
      <span class="tw:contents" aria-hidden="true" v-html="icons.sparkles"></span>
      <span>{{ turn.auto.text }}</span>
      <button type="button" :title="turn.auto.missingLabel" :aria-label="turn.auto.missingLabel" @click="turn.auto.missing()" v-html="icons.plus"></button>
      <button type="button" :title="turn.auto.undoLabel" :aria-label="turn.auto.undoLabel" @click="turn.auto.undo()" v-html="icons.x"></button>
    </div>
    <div class="tw:contents" data-message-view="actions"><MessageActions v-bind="turn.actions" /></div>
  </div>
</template>
