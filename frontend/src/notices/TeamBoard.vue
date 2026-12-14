<script setup>
import { computed, reactive, ref, watch, onBeforeUnmount } from 'vue';

// Quadro da equipe da conversa (etapa 3): as tarefas que o líder escreveu com team_board e que os colegas pegam,
// conferem e marcam. Tudo vem do quadro reativo da conversa (conv.team.board): nada é redesenhado à mão.
const props = defineProps({ model: Object, icons: Object });

// aberto/recolhido por conversa, guardado fora do componente (trocar de conversa e voltar mantém)
const openByConv = reactive(new Map());
const history = ref(false);
const detail = ref(null);
const compact = computed(() => props.model.compact);
const complete = computed(() => compact.value && props.model.finished);
const open = computed(() => openByConv.get(props.model.key) ?? !complete.value);
watch(complete, () => {
  openByConv.delete(props.model.key);
  history.value = false;
  detail.value = null;
});
const rank = t => t.status === 'claimed' ? 0 : t.status === 'blocked' ? 1 : t.waiting ? 3 : t.status === 'done' ? 4 : 2;
const visible = computed(() => compact.value ? props.model.tasks
  .filter(t => t.status !== 'done' || history.value || complete.value)
  .sort((a, b) => rank(a) - rank(b)) : props.model.tasks);
function toggle() { openByConv.set(props.model.key, !open.value); }

// a linha pisca de leve quando a tarefa muda de estado (pegou, terminou, travou)
const flash = ref(new Set());
const timers = new Map();
watch(() => props.model.tasks.map((t) => t.id + ':' + t.status), (now, before) => {
  const old = new Map((before || []).map((s) => s.split(':')));
  for (const s of now) {
    const [id, st] = s.split(':');
    if (!before || old.get(id) === st) continue;
    flash.value = new Set([...flash.value, id]);
    clearTimeout(timers.get(id));
    timers.set(id, setTimeout(() => { const next = new Set(flash.value); next.delete(id); flash.value = next; }, 900));
  }
});
onBeforeUnmount(() => timers.forEach(clearTimeout));
const pct = computed(() => props.model.total ? Math.round(100 * props.model.done / props.model.total) : 0);
</script>

<template>
  <section class="team-board" :aria-label="model.title">
    <button type="button" class="tb-head" :aria-expanded="open" :title="open ? model.collapse : model.expand" @click="toggle">
      <span class="tw:contents" aria-hidden="true" v-html="icons.list"></span>
      <b class="tw:truncate">{{ model.title }}</b>
      <small>{{ model.progress }}</small>
      <span v-if="complete" class="tb-end">{{ open ? model.hideHistory : model.history }}</span>
      <span v-else class="tb-bar" role="progressbar" :aria-valuenow="pct" aria-valuemin="0" aria-valuemax="100" :aria-label="model.progress"><i :style="{ transform: `scaleX(${pct / 100})` }"></i></span>
      <span class="tb-chevron tw:contents" aria-hidden="true" v-html="icons.down"></span>
    </button>
    <Transition name="tb-open">
      <div v-if="complete && model.summary.length" class="tb-summary">
        <span v-if="model.duration">{{ model.duration }}</span>
        <span v-for="person in model.summary" :key="person.name">
          <b>{{ person.name }}</b> · {{ person.count }}<template v-if="person.files"> · {{ person.files }}</template>
          <button v-if="person.changes" type="button" @click="person.review()">{{ person.changes }}</button>
        </span>
      </div>
    </Transition>
    <p v-if="model.shared && open" class="tb-shared tw:truncate" :title="model.shared">{{ model.shared }}</p>
    <Transition name="tb-open">
      <div v-if="open" class="tb-body">
        <TransitionGroup tag="ul" name="tb-row" class="tb-list">
          <li v-for="t in visible" :key="t.id" class="tb-task" :data-task="t.id" :class="[t.status, { flash: flash.has(t.id) }]">
            <button class="tb-line" type="button" :aria-expanded="detail === t.id" :title="t.title"
              @click="detail = detail === t.id ? null : t.id">
            <Transition name="tb-pill" mode="out-in">
              <span :key="t.status + t.label" class="tb-st" :class="t.status">{{ t.label }}</span>
            </Transition>
            <span class="tb-title tw:truncate">{{ t.title }}
              <Transition name="tb-pill" mode="out-in">
                <small v-if="t.activity" class="tw:truncate" :key="t.activity">{{ t.activity }}</small>
              </Transition>
            </span>
            <span v-if="t.note" class="tb-note tw:truncate">
              <span v-if="t.checked" class="tw:contents" aria-hidden="true" v-html="icons.check"></span>{{ t.note }}
            </span>
            </button>
            <Transition name="tb-open">
              <div v-if="detail === t.id" class="tb-detail">{{ [t.owner, t.title, t.note, t.detail !== t.title && t.detail].filter(Boolean).join('\n') }}</div>
            </Transition>
          </li>
        </TransitionGroup>
        <button v-if="compact && model.done && !complete" type="button" class="tb-history" :aria-expanded="history"
          @click="history = !history">
          <svg :key="model.done" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2 8l4 4 8-8" fill="none" stroke="currentColor" stroke-width="2" pathLength="1" />
          </svg>
          {{ model.doneLabel }} <span>{{ history ? model.hideHistory : model.history }}</span>
        </button>
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.team-board { margin: 0 0 6px; font-size: 12.5px; background: var(--card); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
.tb-head { display: flex; align-items: center; gap: 8px; width: 100%; padding: 8px 12px; background: transparent; color: var(--text); border: none; font: inherit; cursor: pointer; text-align: left; }
.tb-head:hover { background: var(--hover); }
.tb-shared { margin: 0; padding: 0 12px 6px 34px; font-size: 12.5px; color: var(--text-2); }
.tb-head :deep(svg) { width: 14px; height: 14px; flex: none; }
.tb-head > :deep(svg:first-child) { color: var(--accent-ink); }
.tb-head b { font-weight: 600; white-space: nowrap; }
.tb-head small { font: inherit; color: var(--text-2); white-space: nowrap; }
.tb-bar { flex: 1; max-width: 160px; height: 5px; border-radius: 3px; background: var(--hover); overflow: hidden; margin-left: auto; }
.tb-bar i { display: block; height: 100%; background: var(--accent); transform-origin: left; transition: transform .35s ease; }
.tb-head[aria-expanded=true] .tb-chevron :deep(svg) { transform: rotate(180deg); }
.tb-chevron :deep(svg) { transition: transform .2s ease; }
.tb-body { border-top: 1px solid var(--line); }
.tb-list { list-style: none; margin: 0; padding: 4px 12px; max-height: min(34dvh, 260px); overflow: auto; position: relative; }
.tb-line, .tb-history, .tb-summary button { font: inherit; border: 0; background: transparent; color: inherit; cursor: pointer; }
.tb-line, .tb-history { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; padding: 7px 0; }
.tb-line:hover, .tb-history:hover { background: var(--hover); }
.tb-detail { white-space: pre-wrap; overflow-wrap: anywhere; padding: 6px 8px 12px; color: var(--text-2); user-select: text; }
.tb-title small { display: block; font-size: 12px; color: var(--text-2); margin-top: 2px; }
.tb-history, .tb-summary { color: var(--text-2); font-size: 12px; padding: 7px 12px; border-top: 1px solid var(--line); }
.tb-summary { display: flex; gap: 6px 16px; flex-wrap: wrap; max-height: 80px; overflow: auto; overflow-wrap: anywhere; }
.tb-summary button, .tb-history span, .tb-end { color: var(--accent-ink); margin-left: auto; font-size: 12px; }
.tb-history svg { color: var(--accent-ink); }
.tb-history path { stroke-dasharray: 1; animation: tb-check .3s ease-out; }
@keyframes tb-check { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
.tb-task { min-width: 0; border-top: 1px solid var(--line); transition: background-color .3s ease; border-radius: 6px; }
.tb-task:first-child { border-top: none; }
.tb-task.flash { background: color-mix(in srgb, #6e56cf 10%, transparent); }
.tb-task.done .tb-title { color: var(--text-2); }
.tb-title { min-width: 0; flex: 1; }
.tb-st { overflow: hidden; max-width: 36%; text-overflow: ellipsis; flex: none; font-size: 11px; padding: 1px 8px; border-radius: 9px; white-space: nowrap; background: var(--hover); color: var(--text-2); transition: background-color .25s ease, color .25s ease; }
.tb-st.claimed { background: var(--accent-soft); color: var(--accent-ink); }
.tb-st.done { background: color-mix(in srgb, var(--ok, #2f9e58) 16%, transparent); color: var(--ok, #2f9e58); }
.tb-st.blocked { background: color-mix(in srgb, var(--err, #e5484d) 14%, transparent); color: var(--err, #e5484d); }
.tb-note { flex: none; max-width: 40%; color: var(--text-2); font-size: 11.5px; display: inline-flex; align-items: center; gap: 3px; }
.tb-note :deep(svg) { width: 12px; height: 12px; color: var(--ok, #2f9e58); }
/* animações: só transform e opacity no movimento; nada com prefers-reduced-motion */
.tb-row-enter-active, .tb-row-leave-active { transition: opacity .22s ease, transform .22s ease; }
.tb-row-enter-from { opacity: 0; transform: translateY(6px); }
.tb-row-leave-to { opacity: 0; transform: translateX(-8px); }
.tb-row-leave-active { position: absolute; left: 12px; right: 12px; }
.tb-row-move { transition: transform .25s ease; }
.tb-pill-enter-active, .tb-pill-leave-active { transition: opacity .15s ease, transform .15s ease; }
.tb-pill-enter-from { opacity: 0; transform: scale(.85); }
.tb-pill-leave-to { opacity: 0; transform: scale(.85); }
.tb-open-enter-active, .tb-open-leave-active { overflow: hidden; max-height: 45dvh; transition: max-height .28s ease, opacity .18s ease, transform .18s ease; }
.tb-open-leave-active { transition-duration: .32s; }
.tb-open-enter-from, .tb-open-leave-to { max-height: 0; opacity: 0; transform: translateY(-4px); }
@media (prefers-reduced-motion: reduce) {
  .tb-history path { animation: none; }
  .tb-row-enter-active, .tb-row-leave-active, .tb-row-move, .tb-pill-enter-active, .tb-pill-leave-active, .tb-open-enter-active, .tb-open-leave-active, .tb-bar i, .tb-task, .tb-st { transition: none; }
}
@media (max-width: 500px) {
  .tb-bar { max-width: 70px; }
  .tb-note { display: none; }
}
@media (pointer: coarse) { .tb-head, .tb-line, .tb-history { min-height: 40px; } }
</style>
