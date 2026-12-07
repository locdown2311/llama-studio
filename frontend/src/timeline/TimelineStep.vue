<script setup>
import ThinkStep from './ThinkStep.vue';
import ToolCard from './ToolCard.vue';
import WaitProgress from '../messages/panels/WaitProgress.vue';

// Um passo da linha do tempo: o ponto com o ícone e o conteúdo (raciocínio, fala, espera ou o cartão da
// ferramenta).
defineProps({ step: { type: Object, required: true }, icons: { type: Object, required: true } });
const vMarkdown = {
  mounted(el, { value }) { value.patch(el, value); },
  updated(el, { value, oldValue }) { if (value.html !== oldValue.html) value.patch(el, value); },
};
</script>

<template>
  <div class="tl-item" :class="step.cls" :data-k="step.key">
    <span class="tl-node"><span v-if="step.icon" v-html="step.icon"></span><span v-else-if="step.dot" class="tl-dot"></span></span>
    <div class="tl-body">
      <ThinkStep v-if="step.think" :think="step.think" :icons="icons" />
      <div v-else-if="step.say" v-markdown="step.say" class="md"></div>
      <div v-else-if="step.text" class="tl-wait">{{ step.text }}</div>
      <ToolCard v-else-if="step.tool" :tool="step.tool" :icons="icons" />
      <WaitProgress v-else-if="step.wait" :wait="step.wait" />
    </div>
  </div>
</template>
