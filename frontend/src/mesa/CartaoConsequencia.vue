<script setup>
// Cartão de consequência ÚNICO (Fase 3): mesmo formato para regra,
// tarefa/robô e ferramenta criados por fala — o que muda, escopo, duração,
// custo/permissão e Desfazer. Nada executa antes de confirmar aqui.
defineProps({
  card: { type: Object, required: true },
  labels: { type: Object, required: true },
});
const emit = defineEmits(['confirm', 'cancel', 'undo']);
</script>

<template>
  <section class="mesa-card-cons" role="alertdialog" :aria-label="card.title">
    <strong>{{ card.title }}</strong>
    <dl>
      <div><dt>{{ labels.whatChanges }}</dt><dd>{{ card.change }}</dd></div>
      <div><dt>{{ labels.scope }}</dt><dd>{{ card.scope }}</dd></div>
      <div><dt>{{ labels.duration }}</dt><dd>{{ card.duration }}</dd></div>
      <div><dt>{{ labels.costPermission }}</dt><dd>{{ card.cost }}</dd></div>
    </dl>
    <div class="tw:flex tw:gap-2 tw:justify-end">
      <button v-if="card.done && card.undoId" type="button" class="mesa-cons-btn undo" @click="emit('undo')">{{ labels.undo }}</button>
      <button type="button" class="mesa-cons-btn" @click="emit('cancel')">{{ card.done ? labels.close : labels.cancel }}</button>
      <button v-if="!card.done" type="button" class="mesa-cons-btn primary" @click="emit('confirm')">{{ labels.confirm }}</button>
    </div>
  </section>
</template>

<style scoped>
.mesa-card-cons {
  width: min(560px, 100%);
  border: 1px solid color-mix(in srgb, #007e60 45%, var(--line));
  background: var(--card);
  color: var(--text);
  border-radius: 16px;
  padding: 14px 16px;
  box-shadow: 0 14px 36px rgb(0 0 0 / .14);
  animation: mesa-cons-in .35s cubic-bezier(.2,.9,.25,1.12) both;
}
.mesa-card-cons dl { margin: 8px 0 12px; display: grid; gap: 4px; font-size: 12.5px; }
.mesa-card-cons dl div { display: flex; gap: 8px; }
.mesa-card-cons dt { color: var(--muted); min-width: 118px; }
.mesa-card-cons dd { margin: 0; }
.mesa-cons-btn {
  border: 1px solid var(--line); background: transparent; color: var(--text);
  border-radius: 999px; padding: 5px 14px; font: inherit; font-size: 12.5px; cursor: pointer;
}
.mesa-cons-btn.primary { background: #007e60; border-color: #007e60; color: #fff; font-weight: 600; }
.mesa-cons-btn.undo { color: #b45309; border-color: #b45309; }
.mesa-cons-btn:focus-visible { outline: 2px solid #007e60; outline-offset: 2px; }
@keyframes mesa-cons-in { from { opacity: 0; translate: 0 18px; scale: .96; } to { opacity: 1; translate: 0 0; scale: 1; } }
@media (prefers-reduced-motion: reduce) { .mesa-card-cons { animation: none; } }
</style>
