<script setup>
import { ref, computed, onBeforeUnmount, watch } from 'vue';
import { useNow } from '../messages/agentGroupState.js';

const props = defineProps({ model: Object, icons: Object });
const root = ref(null);
const expanded = ref(null);
const current = computed(() => props.model.rows.find(row => row.id === expanded.value));
const now = ref(Date.now());
watch(() => props.model.rows.some(r => r.started), (running, _, cleanup) => {
  if (running) cleanup(useNow(t => { now.value = t; }));
}, { immediate: true });
function activityInfo(row) {
  return [row.modelName, row.role, row.task, row.currentAction || row.stateLabel,
    row.hasPlan && row.progress, row.started && row.format(Math.max(0, now.value - row.started))].filter(Boolean).join(' · ');
}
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
    <TransitionGroup name="roster-agent" tag="div" class="roster-scroll tw:flex tw:gap-1.5 tw:overflow-x-auto">
      <button v-for="row in model.rows" :key="row.id" type="button" class="roster-pill tw:flex tw:items-center tw:gap-1.5"
        :title="activityInfo(row)" :class="{ paused: row.paused, 'has-turn': row.turn }" :aria-expanded="expanded === row.id"
        @click="expanded = expanded === row.id ? null : row.id">
        <span class="tw:contents" aria-hidden="true" v-html="icons.robot"></span>
        <b class="tw:truncate">{{ row.name }}</b>
        <span v-if="row.role && !row.working" class="role-name tw:truncate">{{ row.role }}</span>
        <small v-if="!row.working || row.turn">{{ row.status }}</small>
        <!-- a tarefa do quadro com ele: entra e sai com transição quando ele pega a próxima -->
        <Transition name="roster-task" mode="out-in">
          <span v-if="row.working" :key="row.shortAction" class="roster-task tw:truncate">{{ row.shortAction }}</span>
        </Transition>
        <span v-if="row.activity" class="activity" :data-state="row.state" :class="{ working: row.working, idle: row.idle }" role="img" :aria-label="row.activity"></span>
        <span class="tw:contents" aria-hidden="true" v-html="icons.down"></span>
      </button>
    </TransitionGroup>
    <Transition name="activity-reveal">
      <div v-if="current" :key="current.id" class="roster-settings">
        <div class="tw:flex tw:items-center tw:gap-2">
          <b class="tw:truncate">{{ current.name }}</b>
          <small class="tw:truncate">{{ current.kind }}</small>
          <small class="roster-state"><span class="activity" :data-state="current.state"></span>{{ current.stateLabel }}</small>
        </div>
        <p v-if="current.working" class="live-detail">{{ activityInfo(current) }}</p>
        <div class="roster-modes" role="group" :aria-label="model.title">
          <button v-for="mode in model.modes" :key="mode.id" type="button" :aria-pressed="current.mode === mode.id"
            @click="current.update(mode.id)">{{ mode.label }}</button>
        </div>
        <p>{{ current.hint }}</p>
        <label>{{ model.policyLabel }}
          <select :value="current.policy" @change="current.update('policy', $event.target.value)">
            <option v-for="policy in model.policies" :key="policy.id" :value="policy.id">{{ policy.label }}</option>
          </select>
        </label>
        <p>{{ current.policyHint }}</p>
        <label>{{ model.roleLabel }}
          <input type="text" maxlength="240" :value="current.role || ''" :placeholder="model.roleExample"
            @input="current.update('role', $event.target.value)" @keydown.enter.prevent="close" />
        </label>
        <template v-if="current.mode === 'persistent' && current.role?.trim()">
          <label class="focus-toggle"><input type="checkbox" :checked="!!current.focus"
            @change="current.update('focus', $event.target.checked)" />{{ model.focusLabel }}</label>
          <p v-if="current.focus">{{ model.focusHint }}</p>
        </template>
        <template v-if="current.mode !== 'once' && current.sources.length">
          <label>{{ model.sourceLabel }}
            <select :value="current.source || ''" @change="current.update('source', $event.target.value)">
              <option value="">{{ model.off }}</option>
              <option v-for="s in current.sources" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </label>
          <template v-if="current.source">
            <label>{{ model.triggerLabel }}
              <select :value="current.after ? 'after' : 'requested'" @change="current.update('after', $event.target.value === 'after')">
                <option value="requested">{{ model.requested }}</option>
                <option value="after">{{ model.after }}</option>
              </select>
            </label>
            <p>{{ model.limit }}</p>
          </template>
        </template>
        <div class="tw:flex tw:justify-between tw:gap-2 tw:flex-wrap">
          <button v-if="!current.paused" type="button" class="btn sm turn-btn" :aria-pressed="current.turn" @click="current.update('turn'); close()">{{ current.turnLabel }}</button>
          <button type="button" class="btn ghost sm" @click="current.update('pause'); close()">{{ current.pauseLabel }}</button>
          <button type="button" class="btn ghost sm remove-agent" @click="current.update('remove'); close()">{{ model.remove }}</button>
        </div>
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.agent-roster { margin: 0 0 6px; min-width: 0; font-size: 12px; }
.activity { flex: none; width: 7px; height: 7px; border: 1px solid var(--text-3, currentColor); border-radius: 50%; }
/* trabalhando: verde cheio e pulsando (no tema escuro o currentColor era branco e não se distinguia) */
.roster-state { display: inline-flex; align-items: center; gap: 5px; margin-inline-start: auto; flex: none; }
.activity[data-state] { background: var(--text-2); border: none; }
.activity[data-state="ready"] { background: var(--ok, #2f9e58); }
.activity[data-state="working"] { background: #539bf5; }
.activity[data-state="waiting"] { background: #d69e24; }
.activity[data-state="offline"] { background: #e45e59; }
.roster-settings label.focus-toggle { display: flex; align-items: center; gap: 8px; min-height: 32px; cursor: pointer; }
.roster-settings .focus-toggle input { width: 16px; height: 16px; accent-color: var(--accent); }
.roster-pill:hover .activity { opacity: 1; }
.activity.idle { opacity: .55; border-color: var(--ok, #2f9e58); }
/* com a vez (etapa 4): borda de destaque e um anel que se expande devagar */
.roster-pill { position: relative; }
.roster-pill.has-turn { border-color: var(--accent); background: var(--accent-soft); }
.roster-pill.has-turn::after { content: ''; position: absolute; inset: -1px; border-radius: inherit; border: 1px solid var(--accent); opacity: 0; pointer-events: none; }
.turn-btn[aria-pressed=true] { background: var(--accent-soft); color: var(--accent-ink); }
.roster-task { min-width: 0; max-width: 170px; padding: 1px 7px; border-radius: 9px; background: var(--accent-soft); color: var(--accent-ink); }
.live-detail { overflow-wrap: anywhere; }
.roster-agent-enter-active, .roster-agent-leave-active, .roster-agent-move { transition: transform var(--motion-enter, .22s) ease, opacity var(--motion-fast, .18s) ease; }
.roster-agent-enter-from { transform: translateX(-8px); opacity: 0; }
.roster-agent-leave-to { transform: scale(.94); opacity: 0; }
.roster-task-enter-active, .roster-task-leave-active { transition: opacity .18s ease, transform .18s ease; }
.roster-task-enter-from { opacity: 0; transform: translateY(4px); }
.roster-task-leave-to { opacity: 0; transform: translateY(-4px); }
@media (prefers-reduced-motion: no-preference) {
  .activity.working { animation: roster-pulse 1.4s ease-in-out infinite; }
  .activity.idle { animation: roster-breathe 3.2s ease-in-out infinite; }
  .roster-pill.has-turn::after { animation: roster-ring 2.2s ease-out infinite; }
}
@keyframes roster-ring { 0% { transform: scale(1); opacity: .7; } 100% { transform: scale(1.12, 1.35); opacity: 0; } }
@keyframes roster-pulse { 50% { transform: scale(1.35); opacity: .6; } }
@keyframes roster-breathe { 50% { opacity: .25; } }
.roster-scroll { scrollbar-width: thin; padding-block: 2px; }
.roster-pill { flex: none; max-width: min(100%, 260px); background: var(--card); color: var(--text); padding: 6px 10px; border: 1px solid var(--line); border-radius: 18px; font: inherit; cursor: pointer; }
.roster-pill :deep(svg) { width: 14px; height: 14px; flex: none; }
.roster-pill small, .roster-settings small { font: inherit; color: var(--text-2); }
.roster-pill:not(.paused) :deep(svg:first-child) { color: var(--accent-ink); }
.roster-pill[aria-expanded=true], .roster-pill:hover { background: var(--hover); }
.roster-settings { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; width: min(100%, 390px); max-height: min(60dvh, 470px); overflow: auto; margin-top: 4px; }
.roster-modes { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); margin-top: 8px; }
.roster-modes button { font: inherit; background: transparent; color: var(--text-2); border: none; padding: 7px 1px; border-radius: 7px; cursor: pointer; overflow-wrap: anywhere; }
.roster-modes [aria-pressed=true] { background: var(--accent-soft); color: var(--accent-ink); font-weight: 600; }
.role-name { min-width: 0; max-width: 85px; color: var(--accent-ink); }
.roster-pill b { flex-shrink: 0; max-width: 104px; }
.roster-pill small { white-space: nowrap; }
@media (max-width: 500px) {
  .role-name { display: none; }
  .roster-task { max-width: 72px; }
  .roster-pill { padding-inline: 7px; gap: 4px; }
  .roster-pill > span:last-child { display: none; }
  .roster-settings { padding: 8px 10px; }
}
.roster-settings label { display: grid; grid-template-columns: minmax(0,1fr); gap: 4px; margin: 9px 0; color: var(--text-2); }
.roster-settings input, .roster-settings select { font: inherit; background: var(--field, var(--bg)); color: var(--text); width: 100%; min-width: 0; padding: 8px; border-radius: 8px; border: 1px solid var(--line); }
.roster-settings p { color: var(--text-2); margin: 8px 0; line-height: 1.45; }
@media (pointer: coarse) { .agent-roster button { min-height: 40px; } }
</style>
