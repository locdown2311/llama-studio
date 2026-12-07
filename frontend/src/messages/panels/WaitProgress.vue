<script setup>
// Espera pela primeira palavra: barra indeterminada ("Preparando a resposta") ou a leitura do contexto com a
// porcentagem, o que veio do cache e por que está relendo.
defineProps({ wait: { type: Object, required: true } });
</script>

<template>
  <div class="wprog" :class="{ indet: wait.pct == null, full: wait.pct === 100 }" :title="wait.title || null">
    <div class="wprog-bar" role="progressbar" :aria-valuenow="wait.pct ?? undefined" aria-valuemin="0" aria-valuemax="100" :aria-label="wait.text">
      <i :style="wait.pct != null ? { width: wait.pct + '%' } : null"></i>
    </div>
    <div class="wprog-txt">{{ wait.text }}</div>
    <div v-if="wait.why" class="wprog-why">{{ wait.why }}</div>
  </div>
</template>
