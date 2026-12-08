<script setup>
// Botões da janela no app de PC sem moldura (o Windows não desenha a barra de título): minimizar, maximizar ou
// restaurar e fechar. Os comandos vão para o programa por window.ipc (actions.send).
defineProps({ state: { type: Object, required: true }, labels: { type: Object, required: true }, actions: { type: Object, required: true } });
</script>

<template>
  <div id="win-ctrl">
    <button type="button" class="win-btn" :title="labels.min" :aria-label="labels.min" @click="actions.send('min')">
      <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0 5h10" /></svg>
    </button>
    <button type="button" class="win-btn" :title="state.max ? labels.restore : labels.max" :aria-label="state.max ? labels.restore : labels.max" @click="actions.send('max')">
      <svg v-if="state.max" viewBox="0 0 10 10" aria-hidden="true"><rect x=".5" y="2.5" width="7" height="7" /><path d="M2.5 2.5V.5h7v7h-2" /></svg>
      <svg v-else viewBox="0 0 10 10" aria-hidden="true"><rect x=".5" y=".5" width="9" height="9" /></svg>
    </button>
    <button type="button" class="win-btn close" :title="labels.close" :aria-label="labels.close" @click="actions.send('close')">
      <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0 0l10 10M10 0 0 10" /></svg>
    </button>
  </div>
</template>
