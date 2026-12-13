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
    <details v-if="turn.auto" class="auto-chip">
      <summary :title="turn.auto.title">
        <span aria-hidden="true" v-html="icons.sparkles"></span>
        {{ turn.auto.text }}
        <span class="route-chevron" aria-hidden="true" v-html="icons.chev"></span>
      </summary>
      <div class="route-body tw:grid tw:gap-2">
        <div v-for="row in turn.auto.rows" :key="row.key" class="tw:min-w-0">
          <strong>{{ row.name }}</strong>
          <div class="muted">{{ row.label }} · {{ row.why }}</div>
        </div>
        <div class="tw:flex tw:flex-wrap tw:gap-2">
          <button type="button" class="btn sm" @click="turn.auto.missing()">{{ turn.auto.missingLabel }}</button>
          <button type="button" class="btn ghost sm" @click="turn.auto.undo()">{{ turn.auto.undoLabel }}</button>
        </div>
      </div>
    </details>
    <div class="tw:contents" data-message-view="actions"><MessageActions v-bind="turn.actions" /></div>
  </div>
</template>
