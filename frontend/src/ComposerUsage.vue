<script setup>
import { computed } from 'vue';

// Pedidos por minuto e contexto num ícone só. Longe dos limites, fica só o ícone (um anel discreto); perto de um
// deles (contexto a partir de ~70% ou do limite de compactação, pedidos a partir de 70% ou esperando vaga),
// aparece o número de quem está perto, com a cor do nível. Um clique abre o painel com os dois.
const props = defineProps({
  requests: { type: Object, default: null },
  context: { type: Object, default: null },
  labels: { type: Object, required: true },
  open: { type: Boolean, default: false },
});
const R = 7, C = 9, LEN = 2 * Math.PI * R;
const ORDER = { lo: 0, mid: 1, hi: 2 };
const near = computed(() => [props.requests, props.context].filter((m) => m?.near));
// o anel mostra quem está mais perto do limite (sem ninguém perto, o contexto, apagado)
const ring = computed(() => [...near.value].sort((a, b) => (ORDER[b.level] || 0) - (ORDER[a.level] || 0))[0] || props.context || props.requests);
const level = computed(() => (near.value.length ? ring.value?.level : 'calm'));
const dash = computed(() => `${(((ring.value?.percent || 0) / 100) * LEN).toFixed(2)} ${LEN.toFixed(2)}`);
const title = computed(() => [props.requests?.title, props.context?.title].filter(Boolean).join('\n') || props.labels.usage);
</script>

<template>
  <button id="usage-btn" type="button" class="usage-btn" :hidden="!requests && !context" :class="level" :data-near="near.length"
    aria-controls="pop-usage" :aria-expanded="open" :title="title" :aria-label="labels.usage">
    <svg :viewBox="`0 0 ${C * 2} ${C * 2}`" aria-hidden="true">
      <circle :cx="C" :cy="C" :r="R" class="trk" />
      <circle :cx="C" :cy="C" :r="R" class="val" :stroke-dasharray="dash" :transform="`rotate(-90 ${C} ${C})`" />
    </svg>
    <span v-for="m in near" :key="m.label" class="usage-item" :class="m.level"><span class="meter-label">{{ m.label }}</span><span :key="m.text" class="motion-number">{{ m.text }}</span></span>
  </button>
</template>
