<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import SubagentList from '../timeline/tool/SubagentList.vue';
import { agentGroupOpen, trackGroup, useNow } from './agentGroupState.js';

// Cartão de um grupo de agentes (/coordenar, pesquisa em paralelo, agent_spawn): nome, tipo, quantos agentes,
// tempo e um ponto por agente (cor = estado; o que está rodando pulsa). Tocar abre a lista com os passos e o
// Abrir de cada agente. Abrir/fechar e o relógio são estado do Vue: nada redesenha a conversa.
// dock: preso acima da caixa (abre e fecha à parte do cartão da resposta, e mostra o que acontece agora).
const props = defineProps({ card: { type: Object, required: true }, icons: { type: Object, required: true }, dock: Boolean });
const completed = computed(() => props.card.rows.filter(row => row.status === 'ok').length);
const openKey = computed(() => (props.dock ? 'dock:' : '') + props.card.key);
const host = ref(null);
if (!props.dock) trackGroup(host, () => props.card);
const open = computed(() => agentGroupOpen.get(openKey.value) ?? (!props.dock && (props.card.live || !!props.card.error)));
function toggle() { agentGroupOpen.set(openKey.value, !open.value); }

// relógio: só anda enquanto o grupo está ao vivo (um intervalo compartilhado por todos os cartões)
const now = ref(Date.now());
let stop = null;
watch(() => props.card.live, (live) => {
  stop?.(); stop = null;
  if (live) stop = useNow((t) => { now.value = t; });
}, { immediate: true });
onBeforeUnmount(() => stop?.());
const time = computed(() => {
  const { t0, t1, live } = props.card;
  if (!live && props.card.duration) return props.card.duration;
  if (!t0 || (!live && !t1)) return '';
  const ms = (live ? now.value : t1) - t0;
  return ms > 1000 ? props.card.formatTime(ms) : '';
});
</script>

<template>
  <div ref="host" class="agc" :class="{ live: card.live, open, 'agc-dock': dock }">
    <button type="button" class="agc-head" :aria-expanded="String(open)" :aria-label="card.title + ' · ' + card.kind + ' · ' + card.count + ' · ' + card.progress + ' ' + card.asking + ' ' + card.error" @click="toggle">
      <span class="agc-text">
        <span class="agc-title" :title="card.title">{{ card.title }}</span>
        <span class="agc-meta">
          <span v-if="!dock">{{ card.kind }}</span><span>{{ card.count }}</span><span v-if="time" class="agc-time">{{ time }}</span>
          <span v-if="dock && !card.asking && card.now" class="agc-now" :title="card.now">{{ card.now }}</span>
          <span v-if="!dock && card.phase">{{ card.phase }}</span>
        </span>
        <span v-if="card.asking || card.error" class="agc-alert" role="status">
          <span v-if="card.asking">{{ card.asking }}</span>
          <span v-if="card.error" class="agc-error">{{ card.error }}</span>
        </span>
        <span class="agc-dots" aria-hidden="true">
          <i v-for="d in card.dots" :key="d.key" :class="'d-' + d.status" :title="d.title"></i>
        </span>
      </span>
      <span v-if="!dock" class="agent-count motion-number" :key="completed" aria-hidden="true">{{ completed }}/{{ card.rows.length }}</span>
      <span class="agc-chev" aria-hidden="true" v-html="icons.chev"></span>
    </button>
    <div v-if="open" class="agc-body">
      <div class="agc-progress">
        <progress :value="completed" :max="card.rows.length" :aria-label="card.progress"></progress>
        {{ card.progress }}
      </div>
      <SubagentList :agents="card.rows" :icons="icons" />
      <slot />
    </div>
  </div>
</template>
