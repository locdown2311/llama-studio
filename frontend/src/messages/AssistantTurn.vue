<script setup>
import AssistantBubble from '../AssistantBubble.vue';
import MessageActions from '../MessageActions.vue';

// Uma resposta da conversa. A moldura é Vue: cabeçalho, duração e avisos, a linha "Concluído · N passos" que
// abre e fecha os passos, a resposta final, o rodapé, as sugestões de continuação e as ações. A linha do tempo
// (raciocínio, falas e cartões de ferramenta) e os painéis de comparação e verificação ainda vêm do código
// antigo: entram por v-patch, que atualiza o nó no lugar (morph) em vez de trocar, então o streaming, o que está
// aberto e as prévias continuam como estão.
const props = defineProps({
  turn: { type: Object, required: true },
  icons: { type: Object, required: true },
  place: { type: Function, required: true },
  release: { type: Function, required: true },
});

const vPatch = {
  mounted(el, { value }) { props.place(el, value); },
  updated(el, { value }) { props.place(el, value); },
  beforeUnmount(el) { if (el.firstElementChild) props.release(el.firstElementChild); },
};
</script>

<template>
  <div class="msg msg-ai" :data-start="turn.start" data-kind="ai">
    <div class="ai-head">
      <div class="ai-avatar" :style="turn.head.color ? { background: turn.head.color, color: '#fff', borderColor: turn.head.color } : null">{{ turn.head.initial }}</div>
      <span class="ai-name">{{ turn.head.name }}</span>
      <span class="stamp">{{ turn.head.stamp }}</span>
    </div>
    <div v-if="turn.rateLimit" class="rate-limit-bar">{{ turn.rateLimit }}</div>
    <div class="ai-card">
      <div v-if="turn.status" class="ai-status">
        <template v-if="turn.status.duration">
          <span>{{ turn.status.durationLabel }}</span><b>{{ turn.status.duration }}</b>
        </template>
        <span v-if="turn.status.tps" class="muted">{{ turn.status.tps }}</span>
        <span v-if="turn.status.first" class="muted" :title="turn.status.first.title">{{ turn.status.first.text }}</span>
        <span v-for="w in turn.status.warnings" :key="w.text" class="warn-chip" :title="w.title">
          <span class="tw:contents" aria-hidden="true" v-html="icons[w.icon]"></span>{{ w.text }}
        </span>
        <span v-if="turn.status.cache" class="muted" :class="{ 'cache-low': turn.status.cache.low }" :title="turn.status.cache.title">{{ turn.status.cache.text }}</span>
      </div>
      <button v-if="turn.summary" type="button" class="turn-sum" :class="{ 'has-err': turn.summary.err, open: turn.summary.open }"
        :title="turn.summary.title" :aria-expanded="turn.summary.open" @click="turn.summary.toggle()">
        <span class="turn-sum-ico" v-html="icons[turn.summary.open ? 'list' : 'check']"></span>
        <span>{{ turn.summary.text }}</span>
        <span class="turn-sum-chev" v-html="icons[turn.summary.open ? 'up' : 'down']"></span>
      </button>
      <div v-if="turn.timeline" v-patch="turn.timeline" class="tl-host"></div>
      <div v-if="turn.final" class="tw:contents" data-chat-bubble="assistant"><AssistantBubble :content="turn.final" /></div>
      <div v-if="turn.interrupted" class="muted">{{ turn.interrupted }}</div>
      <div v-if="turn.foot" class="ai-foot"><span v-for="t in turn.foot" :key="t">{{ t }}</span></div>
    </div>
    <div v-if="turn.ab" v-patch="turn.ab" class="tw:contents"></div>
    <div v-if="turn.verify" v-patch="turn.verify" class="tw:contents"></div>
    <div v-if="turn.followups" class="followups">
      <button v-for="f in turn.followups" :key="f.text" type="button" class="followup" :title="f.title" @click="f.run()">
        <span class="tw:contents" aria-hidden="true" v-html="icons['arrow-right']"></span><span>{{ f.text }}</span>
      </button>
    </div>
    <div v-if="turn.actions" class="tw:contents" data-message-view="actions"><MessageActions v-bind="turn.actions" /></div>
  </div>
</template>
