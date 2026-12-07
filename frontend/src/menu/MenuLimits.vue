<script setup>
// Detalhes do medidor de Pedidos: uso de cada limite da API, com a barra de cada um.
defineProps({ block: { type: Object, required: true }, icons: { type: Object, default: null } });
const emit = defineEmits(['run']);
const width = (n) => `${Math.max(0, Math.min(100, n || 0)).toFixed(0)}%`;
const level = (n) => (n >= 80 ? 'hi' : n >= 50 ? 'mid' : '');
</script>

<template>
  <div class="lim-head"><b>{{ block.name }}</b><span v-if="block.waiting" class="muted small">{{ block.waiting }}</span></div>
  <div v-for="r in block.rows" :key="r.k" class="lim-row" :class="{ bad: r.bad }">
    <div class="lim-line"><span>{{ r.k }}</span><span class="lim-v">{{ r.v }}</span></div>
    <div v-if="r.pct != null" class="lim-bar"><i :style="{ width: width(r.pct) }" :class="level(r.pct)"></i></div>
  </div>
  <div v-if="block.why" class="lim-why">{{ block.why }}</div>
  <div class="lim-foot">
    <span class="muted">{{ block.source }}</span>
    <button type="button" class="linklike" @click="emit('run', block.adjust)">{{ block.adjust.label }}</button>
  </div>
</template>
