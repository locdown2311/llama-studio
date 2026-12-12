<script setup>
import { computed } from 'vue';
import { visibleGroups } from '../messages/agentGroupState.js';
import AgentGroupCard from '../messages/AgentGroupCard.vue';

// Agentes da conversa acima da caixa: os grupos ao vivo (o mesmo cartão da resposta, preso aqui para não se perder
// na rolagem). Na conversa de um agente: de quem ele é e voltar à conversa-mãe.
const props = defineProps({
  agents: { type: Object, required: true },
  labels: { type: Object, required: true },
  icons: { type: Object, required: true },
  actions: { type: Object, required: true },
});
const offscreen = computed(() => props.agents.groups?.filter(g => !visibleGroups.has(g.key)));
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
  <div v-else v-show="offscreen?.length" id="agents-strip" class="agents-dock">
    <AgentGroupCard v-for="g in offscreen" :key="g.key" :card="g" :icons="icons" dock />
  </div>
</template>
