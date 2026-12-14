<script setup>
import { ref, onBeforeUnmount, watch } from 'vue';

const props = defineProps({ data: { type: Object, required: true } });
const root = ref(null);
const trigger = ref(null);
const open = ref(false);
const thanks = ref('');
const now = ref(Date.now());
let timer, fade, pinned = false;
function close() {
  pinned = false;
  open.value = false;
}
function outside(event) {
  if (!root.value?.contains(event.target)) close();
}
function toggle() {
  if (pinned) close();
  else pinned = open.value = true;
}
function escape() {
  close();
  trigger.value?.focus();
}
watch(open, visible => {
  clearInterval(timer);
  if (visible) {
    now.value = Date.now();
    timer = setInterval(() => { now.value = Date.now(); }, 1000);
    document.addEventListener('pointerdown', outside);
  } else document.removeEventListener('pointerdown', outside);
});
watch(() => props.data.live, (live, previous) => {
  if (live.length) {
    clearTimeout(fade);
    thanks.value = '';
  } else if (previous?.length) {
    close();
    thanks.value = props.data.finished(previous);
    fade = setTimeout(() => { thanks.value = ''; }, 3500);
  }
});
onBeforeUnmount(() => {
  clearInterval(timer);
  clearTimeout(fade);
  document.removeEventListener('pointerdown', outside);
});
</script>

<template>
  <Transition name="activity-reveal">
    <div v-if="data.label || thanks" ref="root" class="agent-presence" :class="{ waiting: data.waiting }"
      @pointerenter="e => { if (e.pointerType === 'mouse' && data.label) open = true }"
      @pointerleave="() => { if (!pinned) close() }"
      @focusout="e => { if (!root?.contains(e.relatedTarget)) close() }" @keydown.esc.stop="escape">
      <button v-if="data.label" ref="trigger" type="button" class="presence-toggle tw:flex tw:items-center tw:gap-2"
        :aria-expanded="open" @click="toggle">
        <i aria-hidden="true"></i><span class="tw:truncate" role="status">{{ data.label }}</span><span aria-hidden="true">⌄</span>
      </button>
      <span v-else role="status">✓ {{ thanks }}</span>
      <div v-if="open && data.label" class="presence-panel">
        <button v-for="row in data.live" :key="row.id" type="button" :title="data.openLabel" @click="row.open">
          <b class="tw:truncate">{{ row.name }}</b>
          <small v-if="row.start">{{ data.format(Math.max(0, now - row.start)) }}</small>
          <span class="tw:truncate">{{ row.stage }}</span><span aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.agent-presence { position: relative; margin: -3px 0 7px 32px; width: fit-content; max-width: calc(100% - 32px); font-size: 12px; color: var(--accent); }
.agent-presence.waiting { color: var(--warn, #c58b32); }
.agent-presence button { background: transparent; border: 0; font: inherit; color: inherit; cursor: pointer; }
.presence-toggle { max-width: 100%; padding: 4px; min-height: 26px; }
.presence-toggle i { flex: none; width: 6px; height: 6px; background: currentColor; border-radius: 50%; }
@media (prefers-reduced-motion: no-preference) {
  .presence-toggle i { animation: helping 1.8s ease-in-out infinite; }
}
@keyframes helping { 50% { opacity: .4; } }
.presence-panel { position: absolute; z-index: 8; top: 100%; left: 0; width: min(300px, 76vw); max-height: min(250px, 40dvh); overflow: auto; padding: 5px; background: var(--card); border: 1px solid var(--line); border-radius: 12px; }
.presence-panel button { display: grid; width: 100%; text-align: left; grid-template-columns: minmax(0,1fr) auto; gap: 3px 10px; padding: 9px; border-radius: 8px; }
.presence-panel button:hover, .presence-panel button:focus-visible { background: var(--hover); }
.presence-panel b { font-size: 13px; color: var(--text); }
.presence-panel small, .presence-panel span:first-of-type { color: var(--muted); font-size: 12px; }
@media (pointer: coarse) { .presence-toggle { min-height: 36px; } }
</style>
