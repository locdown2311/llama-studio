<script setup>
import { computed } from 'vue';

// Um lugar ao redor da mesa redonda: agente sentado (nome, papel, estado)
// ou lugar vago. Posição calculada por trigonometria no pai (MesaRedonda).
const props = defineProps({
  agent: { type: Object, default: null },
  x: { type: Number, required: true },
  y: { type: Number, required: true },
  delay: { type: Number, default: 0 },
  labels: { type: Object, required: true },
  arriving: { type: Boolean, default: false },
});
const emit = defineEmits(['open', 'call']);
const initial = computed(() => (props.agent?.name || '?').trim().charAt(0).toUpperCase());
const style = computed(() => ({
  left: props.x + '%',
  top: props.y + '%',
  '--mesa-delay': props.delay + 'ms',
}));
</script>

<template>
  <button v-if="agent" type="button" class="mesa-seat mesa-piece tw:flex tw:flex-col tw:items-center tw:gap-0.5"
    :style="style" :class="{ arriving }" :title="agent.task || agent.name" @click="emit('open', agent)">
    <span class="mesa-avatar" :class="{ live: agent.live, waiting: agent.waiting }">{{ initial }}</span>
    <span class="mesa-seat-name">{{ agent.name }}</span>
    <span class="mesa-seat-role">{{ agent.role || labels.agent }}</span>
    <span class="mesa-seat-state" :class="{ waiting: agent.waiting }">{{ agent.stateLabel }}</span>
  </button>
  <button v-else type="button" class="mesa-seat mesa-piece mesa-seat-empty tw:flex tw:flex-col tw:items-center tw:gap-0.5"
    :style="style" :title="labels.callAgent" :aria-label="labels.callAgent" @click="emit('call')">
    <span class="mesa-avatar empty">+</span>
    <span class="mesa-seat-role">{{ labels.emptySeat }}</span>
  </button>
</template>

<style scoped>
.mesa-seat {
  position: absolute;
  transform: translate(-50%, -50%);
  width: 104px;
  padding: 6px 4px;
  border: 0;
  border-radius: 14px;
  background: transparent;
  color: var(--text);
  font: inherit;
  cursor: pointer;
  z-index: 3;
}
.mesa-seat:hover { background: color-mix(in srgb, var(--card) 72%, transparent); }
.mesa-seat:focus-visible { outline: 2px solid #007e60; outline-offset: 2px; }
.mesa-seat-empty { cursor: default; opacity: .55; }
.mesa-seat-empty:hover { background: transparent; }
.mesa-avatar {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: #007e60;
  color: #fff;
  font-weight: 700;
  font-size: 17px;
  border: 2px solid var(--card);
  box-shadow: 0 2px 10px rgb(0 0 0 / .16);
}
.mesa-avatar.live { background: #007e60; box-shadow: 0 0 0 3px color-mix(in srgb, #51d6ac 55%, transparent); }
.mesa-avatar.waiting { background: #b45309; }
.mesa-avatar.empty {
  background: transparent;
  color: var(--muted);
  border: 2px dashed var(--line-2);
  box-shadow: none;
  font-weight: 400;
}
.mesa-seat-name {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.25;
}
.mesa-seat-role, .mesa-seat-state {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  line-height: 1.3;
  color: var(--muted);
}
.mesa-seat-state.waiting { color: #b45309; font-weight: 600; }
@media (max-width: 760px) {
  .mesa-seat { width: 72px; padding: 2px; }
  .mesa-avatar { width: 32px; height: 32px; font-size: 14px; }
  .mesa-seat-role { display: none; }
  .mesa-seat-name { font-size: 11px; }
  .mesa-seat-state { font-size: 10px; }
}

.mesa-seat.arriving { animation: mesa-arrive .8s cubic-bezier(.2,.9,.25,1.15) both; }
@keyframes mesa-arrive {
  from { opacity:0; translate:0 -52px; scale:.65; rotate:-8deg; }
  70% { opacity:1; translate:0 3px; scale:1.05; rotate:1deg; }
  to { opacity:1; translate:0 0; scale:1; rotate:0deg; }
}
@media (prefers-reduced-motion: reduce) { .mesa-seat.arriving { animation:none; } }
</style>
