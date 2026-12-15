<script setup>
import { computed, ref, watch } from 'vue';
import { visibleGroups, useNow } from '../messages/agentGroupState.js';

// Agentes da conversa acima da caixa (etapa 8): quando os cartões da resposta saem da tela, uma faixa só resume
// todos (quantos, há quanto tempo, tarefas, quem espera aprovação) e abre a aba Agentes. Na conversa de um agente:
// de quem ele é e voltar à conversa-mãe.
const props = defineProps({
  agents: { type: Object, required: true },
  labels: { type: Object, required: true },
  icons: { type: Object, required: true },
  actions: { type: Object, required: true },
});
const offscreen = computed(() => props.agents.groups?.filter(g => !visibleGroups.has(g.key)));
const sum = computed(() => props.agents.summary);
const now = ref(Date.now());
watch(() => !!sum.value, (on, _, cleanup) => { if (on) cleanup(useNow((t) => { now.value = t; })); }, { immediate: true });
const elapsed = computed(() => {
  if (!sum.value?.started) return '';
  const s = Math.max(0, Math.round((now.value - sum.value.started) / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
});
</script>

<template>
  <div v-if="agents.child" id="agents-strip" class="todos agents-strip agent-child" :class="{ 's-running': agents.live }">
    <div class="td-head">
      <span class="agents-ico" aria-hidden="true" v-html="agents.icon"></span>
      <span class="td-title">{{ agents.title }}</span>
      <span class="td-now">{{ agents.now }}</span>
      <button v-if="agents.back" type="button" class="btn ghost sm" @click="agents.back()">{{ labels.agentsBack }}</button>
    </div>
  </div>
  <div v-else-if="sum" v-show="offscreen?.length" id="agents-strip" class="agents-summary" :class="{ waiting: !!sum.approve }">
    <button type="button" class="as-main" :title="sum.tip" :aria-label="sum.openLabel + ': ' + sum.title" @click="sum.open()">
      <span class="as-dots" aria-hidden="true">
        <TransitionGroup name="as-dot"><i v-for="r in sum.rows.slice(0, 6)" :key="r.id" :class="{ waiting: r.waiting }"></i></TransitionGroup>
      </span>
      <b class="tw:truncate">{{ sum.title }}</b>
      <Transition name="as-text" mode="out-in"><small v-if="sum.detail" :key="sum.detail" class="as-detail tw:truncate">{{ sum.detail }}</small></Transition>
      <small class="as-meta">{{ [elapsed, sum.tasks].filter(Boolean).join(' · ') }}</small>
      <span class="as-chev tw:contents" aria-hidden="true" v-html="icons.chev"></span>
    </button>
    <button v-if="sum.approve" type="button" class="btn sm primary" @click="sum.approve.run()">{{ sum.approve.label }}</button>
  </div>
</template>

<style scoped>
.agents-summary { display: flex; align-items: center; gap: 6px; padding: 4px 6px 4px 4px; border-radius: 12px; background: var(--field); }
.agents-summary.waiting { background: var(--warn-soft); }
.as-main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 0 8px; border: 0; border-radius: 9px; background: transparent; color: var(--text); font: inherit; font-size: 13px; cursor: pointer; text-align: left; }
.as-main:hover { background: var(--hover); }
.as-main b { font-weight: 600; flex: 0 1 auto; min-width: 0; }
.as-dots { display: inline-flex; gap: 3px; flex: none; }
.as-dots i { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); animation: as-pulse 1.6s ease-in-out infinite; }
.as-dots i:nth-child(2) { animation-delay: .2s; } .as-dots i:nth-child(3) { animation-delay: .4s; } .as-dots i:nth-child(4) { animation-delay: .6s; }
.as-dots i.waiting { background: var(--warn); animation: none; }
.as-detail { color: var(--text-2); min-width: 0; flex: 1 1 auto; }
.as-meta { margin-left: auto; flex: none; color: var(--muted); font-variant-numeric: tabular-nums; }
.as-chev :deep(svg) { width: 14px; height: 14px; color: var(--muted); }
@keyframes as-pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .4; transform: scale(.75); } }
.as-dot-enter-active, .as-dot-leave-active { transition: transform .2s ease, opacity .2s ease; }
.as-dot-enter-from, .as-dot-leave-to { opacity: 0; transform: scale(.3); }
.as-text-enter-active, .as-text-leave-active { transition: opacity .18s ease, transform .18s ease; }
.as-text-enter-from, .as-text-leave-to { opacity: 0; transform: translateY(-3px); }
@media (prefers-reduced-motion: reduce) {
  .as-dots i { animation: none; }
  .as-dot-enter-active, .as-dot-leave-active, .as-text-enter-active, .as-text-leave-active { transition: none; }
}
@media (max-width: 860px) { .as-main { min-height: 44px; } .as-detail { display: none; } }
</style>
