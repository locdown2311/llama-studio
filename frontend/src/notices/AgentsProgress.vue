<script setup>
import { computed } from 'vue';
import SubagentList from '../timeline/tool/SubagentList.vue';

// Agentes da conversa (agent_spawn e trabalhadores do /coordenar): robozinhos que pulam enquanto alguém trabalha,
// anel com quantos terminaram, o que está acontecendo agora e, aberta, uma linha por agente com Abrir.
const props = defineProps({
  agents: { type: Object, required: true },
  labels: { type: Object, required: true },
  icons: { type: Object, required: true },
  actions: { type: Object, required: true },
});
const C = 2 * Math.PI * 6;
const dash = computed(() => `${(props.agents.done / Math.max(1, props.agents.total) * C).toFixed(2)} ${C.toFixed(2)}`);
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
  <div v-else id="agents-strip" class="todos agents-strip" :class="{ 's-running': agents.live }">
    <button type="button" class="td-head" :class="{ ask: agents.asking }" :aria-expanded="agents.open" aria-controls="agents-list"
      @click="actions.agentsToggle(agents.conversationId, !agents.open)">
      <span class="agents-ico" aria-hidden="true" v-html="agents.icon"></span>
      <span class="td-title">{{ labels.agents }}<span v-if="agents.asking" class="tw:font-normal tw:text-(--accent)"> · {{ labels.agentsAsk }}</span><span v-else-if="agents.live" class="tw:font-normal tw:text-(--muted)"> · {{ labels.agentsRunning.replace('{0}', agents.live) }}</span></span>
      <span class="td-now">{{ agents.now }}</span>
      <span class="td-ring" aria-hidden="true">
        <svg viewBox="0 0 16 16" width="16" height="16">
          <circle cx="8" cy="8" r="6" fill="none" stroke="var(--line-2)" stroke-width="2.2" />
          <circle cx="8" cy="8" r="6" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round"
            :stroke-dasharray="dash" transform="rotate(-90 8 8)" class="tw:transition-[stroke-dasharray] tw:duration-300 tw:motion-reduce:transition-none" />
        </svg>
      </span>
      <span class="td-count">{{ agents.done }}/{{ agents.total }}</span>
      <span class="tw:grid tw:transition-transform tw:duration-150 tw:motion-reduce:transition-none" :class="{ 'tw:rotate-90': agents.open }"
        aria-hidden="true" v-html="icons.chev"></span>
    </button>
    <div v-if="agents.open" id="agents-list" class="agents-list">
      <SubagentList :agents="agents.items" :icons="icons" />
    </div>
  </div>
</template>
