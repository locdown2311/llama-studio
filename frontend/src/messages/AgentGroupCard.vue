<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import SubagentList from '../timeline/tool/SubagentList.vue';
import { agentGroupOpen, useNow } from './agentGroupState.js';

// Cartão de um grupo de agentes (/coordenar, pesquisa em paralelo, agent_spawn): nome, tipo, quantos agentes,
// tempo e um ponto por agente (cor = estado; o que está rodando pulsa). Tocar abre a lista com os passos e o
// Abrir de cada agente. Abrir/fechar e o relógio são estado do Vue: nada redesenha a conversa.
const props = defineProps({ card: { type: Object, required: true }, icons: { type: Object, required: true } });
const open = computed(() => agentGroupOpen.has(props.card.key));
function toggle() { if (open.value) agentGroupOpen.delete(props.card.key); else agentGroupOpen.add(props.card.key); }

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
  if (!t0) return '';
  const ms = (live || !t1 ? now.value : t1) - t0;
  return ms > 1000 ? props.card.formatTime(ms) : '';
});
</script>

<template>
  <div class="agc" :class="{ live: card.live, open }">
    <button type="button" class="agc-head" :aria-expanded="String(open)" :aria-label="card.title + ' · ' + card.kind + ' · ' + card.count + ' · ' + card.progress" @click="toggle">
      <span class="agc-text">
        <span class="agc-title" :title="card.title">{{ card.title }}</span>
        <span class="agc-meta">
          <span>{{ card.kind }}</span><span>{{ card.count }}</span><span v-if="time" class="agc-time">{{ time }}</span>
        </span>
        <span class="agc-dots" aria-hidden="true">
          <i v-for="d in card.dots" :key="d.key" :class="'d-' + d.status" :title="d.title"></i>
        </span>
      </span>
      <span class="agc-chev" aria-hidden="true" v-html="icons.chev"></span>
    </button>
    <div v-if="open" class="agc-body">
      <div class="agc-progress">{{ card.progress }}</div>
      <SubagentList :agents="card.rows" :icons="icons" />
    </div>
  </div>
</template>
