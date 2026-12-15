<script setup>
import TimelineStep from './TimelineStep.vue';
import StepGroup from './StepGroup.vue';
import AgentTree from './AgentTree.vue';
import { computed } from 'vue';
import { treeParts } from './agentTree.js';

// Linha do tempo de uma resposta: raciocínio, falas intermediárias e ferramentas num trilho só. Cada passo tem
// chave estável (o id da ferramenta, a mensagem): um passo novo no meio não refaz os outros.
const props = defineProps({ timeline: { type: Object, required: true }, icons: { type: Object, required: true } });
// agentes seguidos fora de um bloco (visual sem blocos) também viram árvore; os blocos passam como estão
const parts = computed(() => treeParts(props.timeline.entries));
</script>

<template>
  <TransitionGroup tag="div" name="activity-step" class="tl" :css="timeline.live" :class="{ live: timeline.live }">
    <button v-if="timeline.more" key="more" type="button" class="tl-more" @click="timeline.more.run()">
      <span class="tl-node" v-html="icons.list"></span>{{ timeline.more.label }}
    </button>
    <template v-for="p in parts" :key="p.key">
      <StepGroup v-if="p.step?.steps" :group="p.step" :icons="icons" />
      <AgentTree v-else-if="p.tree" :steps="p.steps" :label="timeline.called?.(p.steps.length)" :icons="icons" />
      <TimelineStep v-else :step="p.step" :icons="icons" />
    </template>
  </TransitionGroup>
</template>
