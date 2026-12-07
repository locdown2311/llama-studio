<script setup>
import TimelineStep from './TimelineStep.vue';
import StepGroup from './StepGroup.vue';

// Linha do tempo de uma resposta: raciocínio, falas intermediárias e ferramentas num trilho só. Cada passo tem
// chave estável (o id da ferramenta, a mensagem): um passo novo no meio não refaz os outros.
defineProps({ timeline: { type: Object, required: true }, icons: { type: Object, required: true } });
</script>

<template>
  <div class="tl" :class="{ live: timeline.live }">
    <button v-if="timeline.more" type="button" class="tl-more" @click="timeline.more.run()">
      <span class="tl-node" v-html="icons.list"></span>{{ timeline.more.label }}
    </button>
    <template v-for="e in timeline.entries" :key="e.key">
      <StepGroup v-if="e.steps" :group="e" :icons="icons" />
      <TimelineStep v-else :step="e" :icons="icons" />
    </template>
  </div>
</template>
