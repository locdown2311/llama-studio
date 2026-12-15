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
const single = computed(() => props.card.single && !props.dock);
const open = computed(() => agentGroupOpen.get(openKey.value) ?? (!props.dock && ((!single.value && props.card.live) || !!props.card.asking || !!props.card.error)));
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
  <div ref="host" class="agc" :class="{ live: card.live, single, open, 'agc-dock': dock }">
    <button type="button" class="agc-head" :aria-expanded="String(open)" :aria-label="card.title + ' · ' + card.kind + ' · ' + card.count + ' · ' + card.progress + ' ' + card.asking + ' ' + card.error" @click="toggle">
      <template v-if="single">
        <Transition name="agc-step" mode="out-in">
          <span v-if="card.asking" key="ask" class="single-ask" aria-hidden="true"><i></i></span>
          <span v-else :key="card.rows[0].status" class="single-icon" :class="'s-' + card.rows[0].status" aria-hidden="true" v-html="card.rows[0].icon"></span>
        </Transition>
        <span class="agc-title">{{ card.title }}</span>
        <Transition name="agc-step" mode="out-in">
          <span class="agc-now" :key="card.rows[0].sub" :title="card.rows[0].sub">{{ card.rows[0].sub }}</span>
        </Transition>
        <span class="agc-time">{{ time }}</span>
      </template>
      <span v-else class="agc-text">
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
      <span v-if="!dock && !single" class="agent-count motion-number" :key="completed" aria-hidden="true">{{ completed }}/{{ card.rows.length }}</span>
      <span class="agc-chev" aria-hidden="true" v-html="icons.chev"></span>
    </button>
    <Transition name="agc-step">
    <div v-if="open" class="agc-body">
      <div v-if="!single" class="agc-progress">
        <progress :value="completed" :max="card.rows.length" :aria-label="card.progress"></progress>
        {{ card.progress }}
      </div>
      <SubagentList :agents="card.rows" :icons="icons" />
      <slot />
    </div>
    </Transition>
  </div>
</template>
<style scoped>
.agc.single { background: transparent; border: 0; margin-block: 0; }
.single .agc-head { padding: 7px 6px; gap: 8px; align-items: center; }
.single .agc-title { max-width: 36%; font-size: 13px; }
.single .agc-now { flex: 1; min-width: 0; }
.single .agc-time { font-size: 12px; color: var(--text-2); white-space: nowrap; }
.single-icon { display: inline-flex; color: var(--accent-ink); }
.single-icon :deep(svg) { width: 14px; height: 14px; }
.single-icon.s-ok { color: var(--accent); }
.single-icon.s-error { color: var(--err); }
/* quem espera você: ponto laranja no lugar do anel */
.single-ask { display: inline-flex; width: 14px; justify-content: center; }
.single-ask i { width: 8px; height: 8px; border-radius: 50%; background: var(--warn, #c58b32); }
@media (prefers-reduced-motion: no-preference) {
  .agc-step-enter-active, .agc-step-leave-active { transition: transform var(--motion-enter, .18s) ease, opacity var(--motion-fast, .14s) ease; }
  .agc-step-enter-from { opacity: 0; transform: translateY(4px); }
  .agc-step-leave-to { opacity: 0; transform: translateY(-3px); }
}
</style>
