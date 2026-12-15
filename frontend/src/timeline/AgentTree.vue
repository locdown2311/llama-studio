<script setup>
import TimelineStep from './TimelineStep.vue';

// A árvore dos agentes chamados: o título ("Chamou 5 agentes") e um traço à esquerda com cada agente pendurado,
// o ícone do estado dele (anel, visto, ponto laranja) no lugar do ícone de ferramenta. Um agente novo entra
// animado; o estado de cada um muda no lugar, pela reatividade do cartão.
defineProps({ steps: { type: Array, required: true }, label: String, icons: { type: Object, required: true } });
</script>

<template>
  <div class="agent-tree">
    <div v-if="label" class="at-head">{{ label }}</div>
    <TransitionGroup tag="div" name="at-row" class="at-list">
      <TimelineStep v-for="s in steps" :key="s.key" :step="s" :icons="icons" />
    </TransitionGroup>
  </div>
</template>

<style scoped>
.agent-tree { display: flex; flex-direction: column; gap: 1px; padding: 2px 0 6px; }
.at-head { font-size: 12.5px; color: var(--muted); padding: 2px 4px 4px; }
.at-list { display: flex; flex-direction: column; margin-left: 10px; padding-left: 6px; border-left: 1px solid var(--line-2); }
.at-list :deep(.tl-item) { gap: 0; padding-bottom: 0; }
.at-list :deep(.tl-node), .at-list :deep(.tl-item::before) { display: none; }
@media (prefers-reduced-motion: no-preference) {
  .at-row-enter-active { transition: transform .2s ease, opacity .2s ease; }
  .at-row-enter-from { opacity: 0; transform: translateY(4px); }
}
</style>
