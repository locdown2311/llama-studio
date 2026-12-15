<script setup>
import TimelineStep from './TimelineStep.vue';

// A árvore dos agentes chamados: o título ("Chamou 5 agentes"), um tronco à esquerda e um galho até cada agente
// (o último fecha num canto arredondado). O ícone de ferramenta dá lugar ao estado do agente; o galho de quem
// trabalha fica na cor de destaque e o de quem espera você, laranja. Agente novo entra animado; o estado muda
// no lugar, pela reatividade do cartão.
defineProps({ steps: { type: Array, required: true }, label: String, icons: { type: Object, required: true } });
const tone = (s) => {
  const g = s.tool?.group;
  if (g?.asking) return 'ask';
  const st = g?.rows?.[0]?.status;
  return st === 'running' || st === 'queued' || st === 'pending' ? 'live' : st === 'error' ? 'err' : 'done';
};
</script>

<template>
  <div class="agent-tree">
    <div v-if="label" class="at-head">
      <span class="at-root" aria-hidden="true"></span>{{ label }}
    </div>
    <TransitionGroup tag="div" name="at-row" class="at-list">
      <div v-for="s in steps" :key="s.key" class="at-row" :class="'t-' + tone(s)">
        <TimelineStep :step="s" :icons="icons" />
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.agent-tree { --at-line: color-mix(in srgb, var(--text) 28%, transparent); --at-mid: 17px; display: flex; flex-direction: column; padding: 2px 0 6px; }
.at-head { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--muted); padding: 2px 0 2px 7px; min-height: 22px; }
/* a raiz: um pontinho de onde sai o tronco */
.at-root { width: 7px; height: 7px; border-radius: 50%; border: 1.5px solid var(--at-line); box-sizing: border-box; flex: none; }
.at-list { position: relative; display: flex; flex-direction: column; margin-left: 10px; }
.at-row { position: relative; padding-left: 14px; }
/* tronco: desce pela altura da linha; no último agente para no galho e fecha num canto arredondado */
.at-row::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; border-left: 1.5px solid var(--at-line); }
.at-row:last-child::before { bottom: auto; height: var(--at-mid); width: 16px; border-bottom: 1.5px solid var(--at-line); border-bottom-left-radius: 8px; }
/* o tronco sobe até a raiz do título */
.at-row:first-child::before { top: -9px; }
.at-row:first-child:last-child::before { height: calc(var(--at-mid) + 9px); }
/* galho: do tronco até o ícone do agente */
.at-row::after { content: ''; position: absolute; left: 0; top: var(--at-mid); width: 16px; border-top: 1.5px solid var(--at-line); transition: border-color .25s ease; }
.at-row:last-child::after { display: none; }
.at-row.t-live::after { border-top-color: color-mix(in srgb, var(--accent) 70%, transparent); }
.at-row.t-ask::after { border-top-color: var(--warn, #c58b32); }
.at-row.t-live:last-child::before { border-bottom-color: color-mix(in srgb, var(--accent) 70%, transparent); }
.at-row.t-ask:last-child::before { border-bottom-color: var(--warn, #c58b32); }
.at-row :deep(.tl-item) { gap: 0; padding-bottom: 0; }
.at-row :deep(.tl-node), .at-row :deep(.tl-item::before) { display: none; }
@media (prefers-reduced-motion: no-preference) {
  .at-row-enter-active { transition: transform .2s ease, opacity .2s ease; }
  .at-row-enter-from { opacity: 0; transform: translateX(-4px); }
}
@media (prefers-reduced-motion: reduce) { .at-row::after { transition: none; } }
</style>
