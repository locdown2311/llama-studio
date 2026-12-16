<script setup>
// O resultado vivo no centro da mesa. Apontável: clicar ancora o composer
// nele ("mudando: resultado"), em vez de obrigar a explicar onde mexer.
defineProps({
  result: { type: Object, required: true },
  labels: { type: Object, required: true },
});
const emit = defineEmits(['point']);
</script>

<template>
  <button type="button" class="mesa-result mesa-piece tw:flex tw:flex-col tw:gap-1 tw:text-left"
    :title="labels.pointHint" @click="emit('point', result)">
    <span class="mesa-result-title">{{ result.title }}</span>
    <span v-if="result.text" class="mesa-result-text">{{ result.text }}</span>
    <span v-else class="mesa-result-text muted">{{ labels.emptyResult }}</span>
  </button>
</template>

<style scoped>
.mesa-result {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: min(46%, 430px);
  max-height: 52%;
  overflow: hidden;
  padding: 16px 18px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--card);
  color: var(--text);
  font: inherit;
  cursor: pointer;
  z-index: 2;
  box-shadow: 0 8px 28px rgb(0 0 0 / .12);
}
.mesa-result:hover { border-color: #007e60; }
.mesa-result:focus-visible { outline: 2px solid #007e60; outline-offset: 2px; }
.mesa-result-title { font-size: 16px; font-weight: 700; line-height: 1.3; }
.mesa-result-text {
  font-size: 13px;
  line-height: 1.5;
  color: var(--muted);
  display: -webkit-box;
  -webkit-line-clamp: 6;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: pre-wrap;
  word-break: break-word;
}
@media (max-width: 760px) {
  .mesa-result { width: 58%; padding: 10px 12px; }
  .mesa-result-title { font-size: 13.5px; }
  .mesa-result-text { font-size: 11.5px; -webkit-line-clamp: 4; }
}
</style>
