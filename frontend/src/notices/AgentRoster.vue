<script setup>
import { ref, computed, onBeforeUnmount, watch } from 'vue';

const props = defineProps({ model: Object, icons: Object });
const root = ref(null);
const expanded = ref(null);
const current = computed(() => props.model.rows.find(row => row.id === expanded.value));
function outside(event) {
  if (!root.value?.contains(event.target)) expanded.value = null;
}
function close() {
  root.value?.querySelector('[aria-expanded="true"]')?.focus();
  expanded.value = null;
}
watch(current, row => {
  if (row) document.addEventListener('pointerdown', outside);
  else {
    expanded.value = null;
    document.removeEventListener('pointerdown', outside);
  }
});
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside));
</script>

<template>
  <section ref="root" class="agent-roster" :aria-label="model.title" @keydown.esc.stop="close">
    <div class="roster-scroll tw:flex tw:gap-1.5 tw:overflow-x-auto">
      <button v-for="row in model.rows" :key="row.id" type="button" class="roster-pill tw:flex tw:items-center tw:gap-1.5"
        :class="{ paused: row.paused }" :aria-expanded="expanded === row.id"
        @click="expanded = expanded === row.id ? null : row.id">
        <span class="tw:contents" aria-hidden="true" v-html="icons.robot"></span>
        <b class="tw:truncate">{{ row.name }}</b>
        <small>{{ row.status }}</small>
        <span class="tw:contents" aria-hidden="true" v-html="icons.down"></span>
      </button>
    </div>
    <Transition name="activity-reveal">
      <div v-if="current" class="roster-settings">
        <div class="tw:flex tw:items-center tw:gap-2">
          <b class="tw:truncate">{{ current.name }}</b>
          <small class="tw:truncate">{{ current.kind }}</small>
        </div>
        <div class="roster-modes" role="group" :aria-label="model.title">
          <button v-for="mode in model.modes" :key="mode.id" type="button" :aria-pressed="current.mode === mode.id"
            @click="current.update(mode.id)">{{ mode.label }}</button>
        </div>
        <p>{{ current.hint }}</p>
        <div class="tw:flex tw:justify-between tw:gap-2">
          <button type="button" class="btn ghost sm" @click="current.update('pause'); close()">{{ current.pauseLabel }}</button>
          <button type="button" class="btn ghost sm remove-agent" @click="current.update('remove'); close()">{{ model.remove }}</button>
        </div>
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.agent-roster { margin: 0 0 6px; min-width: 0; font-size: 12px; }
.roster-scroll { scrollbar-width: thin; padding-block: 2px; }
.roster-pill { flex: none; max-width: min(100%, 260px); background: var(--card); color: var(--text); padding: 6px 10px; border: 1px solid var(--line); border-radius: 18px; font: inherit; cursor: pointer; }
.roster-pill :deep(svg) { width: 14px; height: 14px; flex: none; }
.roster-pill small, .roster-settings small { font: inherit; color: var(--text-2); }
.roster-pill:not(.paused) :deep(svg:first-child) { color: var(--accent-ink); }
.roster-pill[aria-expanded=true], .roster-pill:hover { background: var(--hover); }
.roster-settings { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; width: min(100%, 390px); max-height: 34dvh; overflow: auto; margin-top: 4px; }
.roster-modes { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); margin-top: 8px; }
.roster-modes button { font: inherit; background: transparent; color: var(--text-2); border: none; padding: 7px 1px; border-radius: 7px; cursor: pointer; overflow-wrap: anywhere; }
.roster-modes [aria-pressed=true] { background: var(--accent-soft); color: var(--accent-ink); font-weight: 600; }
.roster-settings p { color: var(--text-2); margin: 8px 0; line-height: 1.45; }
@media (pointer: coarse) { .agent-roster button { min-height: 40px; } }
</style>
