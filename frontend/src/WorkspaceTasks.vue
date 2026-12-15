<script setup>
import { computed, reactive, ref, watch, onBeforeUnmount } from 'vue';

// Aba Tarefas do painel da direita: o quadro da equipe (conv.team.board) em grupos por estado, uma linha por
// tarefa. Tudo vem de teamBoardModelFor() (13-orquestrador.js), reativo; aqui só há estado de tela (grupo
// recolhido, tarefa aberta, a linha que pisca quando muda de estado).
const props = defineProps({ model: Object, labels: Object, icons: Object });

const GROUPS = [
  { id: 'blocked', label: 'tasksBlocked' },
  { id: 'claimed', label: 'tasksClaimed' },
  { id: 'open', label: 'tasksOpen' },
  { id: 'done', label: 'tasksDone' },
];
// recolhido por conversa e grupo, fora do componente; as feitas começam recolhidas
const closed = reactive(new Map());
const isClosed = (id) => closed.get(props.model.key + ':' + id) ?? id === 'done';
function toggle(id) { closed.set(props.model.key + ':' + id, !isClosed(id)); }
const groups = computed(() => GROUPS.map((g) => ({ ...g, label: props.labels[g.label], tasks: props.model.tasks.filter((t) => t.status === g.id) }))
  .filter((g) => g.tasks.length));
const pct = computed(() => props.model.total ? Math.round(100 * props.model.done / props.model.total) : 0);
const open = ref(null);
watch(() => props.model.key, () => { open.value = null; });

// a linha pisca de leve quando a tarefa muda de estado (pegou, terminou, travou)
const flash = ref(new Set());
const timers = new Map();
watch(() => props.model.tasks.map((t) => t.id + ':' + t.status), (now, before) => {
  const old = new Map((before || []).map((s) => s.split(':')));
  for (const s of now) {
    const [id, st] = s.split(':');
    if (!before || !old.has(id) || old.get(id) === st) continue;
    flash.value = new Set([...flash.value, id]);
    clearTimeout(timers.get(id));
    timers.set(id, setTimeout(() => { const next = new Set(flash.value); next.delete(id); flash.value = next; }, 900));
  }
});
onBeforeUnmount(() => timers.forEach(clearTimeout));
</script>

<template>
  <section class="tk-pane" :aria-label="model.title">
    <p v-if="model.shared" class="tk-shared tw:truncate" :title="model.shared">{{ model.shared }}</p>
    <TransitionGroup tag="div" name="tk-row" class="tk-groups">
      <section v-for="g in groups" :key="g.id" class="tk-group" :data-group="g.id">
        <button type="button" class="tk-head" :aria-expanded="!isClosed(g.id)" @click="toggle(g.id)">
          <span class="tk-chev" :class="{ closed: isClosed(g.id) }" aria-hidden="true" v-html="icons.down"></span>
          <span class="tk-ico" :class="g.id" aria-hidden="true"><span v-if="g.id === 'done'" class="tw:contents" v-html="icons.check"></span></span>
          <span>{{ g.label }}</span><small>{{ g.tasks.length }}</small>
        </button>
        <TransitionGroup v-if="!isClosed(g.id)" tag="ul" name="tk-row" class="tk-list">
          <li v-for="t in g.tasks" :key="t.id" class="tk-task" :data-task="t.id" :class="[t.status, { flash: flash.has(t.id) }]">
            <button type="button" class="tk-line" :aria-expanded="open === t.id" :title="t.title" @click="open = open === t.id ? null : t.id">
              <span class="tk-ico" :class="t.status" aria-hidden="true"><span v-if="t.status === 'done'" class="tw:contents" v-html="icons.check"></span></span>
              <span class="tk-id">{{ t.id }}</span>
              <span class="tk-title tw:truncate">{{ t.title }}</span>
              <span class="tk-who tw:truncate">{{ t.status === 'claimed' ? t.owner : t.note }}</span>
            </button>
            <Transition name="tk-open">
              <div v-if="open === t.id" class="tk-detail">{{ [t.label, t.activity, t.note, t.detail !== t.title && t.detail].filter(Boolean).join('\n') }}</div>
            </Transition>
          </li>
        </TransitionGroup>
      </section>
    </TransitionGroup>
    <div class="tk-foot">
      <span class="tk-bar" role="progressbar" :aria-valuenow="pct" aria-valuemin="0" aria-valuemax="100" :aria-label="model.progress"><i :style="{ transform: `scaleX(${pct / 100})` }"></i></span>
      <small>{{ model.progress }}</small>
    </div>
  </section>
</template>

<style scoped>
.tk-pane { display: flex; flex-direction: column; min-height: 100%; padding-top: 8px; box-sizing: border-box; }
.tk-shared { margin: 0 4px 8px; font-size: 13px; color: var(--text-2); }
.tk-groups { display: flex; flex-direction: column; gap: 6px; position: relative; }
.tk-group { display: flex; flex-direction: column; }
.tk-head { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 30px; padding: 0 8px; border: 0; border-radius: 8px; background: var(--hover);
  color: var(--text-2); font: inherit; font-size: 12.5px; font-weight: 500; cursor: pointer; text-align: left; }
.tk-head small { color: var(--muted); font-weight: 400; }
.tk-chev { display: inline-flex; transition: transform .18s ease; }
.tk-chev :deep(svg) { width: 11px; height: 11px; stroke-width: 2.6; }
.tk-chev.closed { transform: rotate(-90deg); }
.tk-list { list-style: none; margin: 2px 0 0; padding: 0; display: flex; flex-direction: column; position: relative; }
.tk-task { border-radius: 8px; transition: background-color .3s ease; }
.tk-task.flash { background: var(--accent-soft); }
.tk-line { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 34px; padding: 0 8px; border: 0; border-radius: 8px; background: transparent;
  color: var(--text); font: inherit; font-size: 13px; cursor: pointer; text-align: left; }
.tk-line:hover { background: var(--hover); }
.tk-id { flex: none; font-family: var(--mono, ui-monospace, monospace); font-size: 11.5px; color: var(--muted); }
.tk-title { flex: 1; min-width: 0; }
.tk-task.done .tk-title { color: var(--text-2); }
.tk-who { flex: none; max-width: 38%; font-size: 12px; color: var(--muted); }
/* o ícone de estado muda de cor e forma sem pular */
.tk-ico { flex: none; width: 12px; height: 12px; box-sizing: border-box; border-radius: 50%; border: 1.5px solid var(--muted); display: inline-flex; align-items: center; justify-content: center;
  transition: border-color .2s ease, background-color .2s ease; }
.tk-ico.claimed { border-color: var(--accent); border-right-color: transparent; animation: tk-spin 1s linear infinite; }
.tk-ico.blocked { border: 0; background: var(--warn); width: 8px; height: 8px; margin: 0 2px; }
.tk-ico.done { border: 0; color: var(--accent); }
.tk-ico.done :deep(svg) { width: 13px; height: 13px; stroke-width: 2.8; }
.tk-detail { white-space: pre-wrap; overflow-wrap: anywhere; padding: 4px 10px 10px 28px; font-size: 12.5px; line-height: 1.45; color: var(--text-2); user-select: text; }
.tk-foot { position: sticky; bottom: 0; margin-top: auto; display: flex; align-items: center; gap: 10px; padding: 12px 4px; background: var(--side, var(--bg)); border-top: 1px solid var(--line); font-size: 12.5px; color: var(--text-2); }
.tk-bar { flex: 1; height: 4px; border-radius: 999px; background: var(--hover); overflow: hidden; }
.tk-bar i { display: block; height: 100%; background: var(--accent); transform-origin: left; transition: transform .3s ease; }
@keyframes tk-spin { to { transform: rotate(360deg); } }
.tk-row-enter-active, .tk-row-leave-active, .tk-row-move { transition: transform .22s ease, opacity .22s ease; }
.tk-row-enter-from, .tk-row-leave-to { opacity: 0; transform: translateY(6px); }
.tk-row-leave-active { position: absolute; left: 0; right: 0; }
.tk-open-enter-active, .tk-open-leave-active { transition: opacity .18s ease, transform .18s ease; }
.tk-open-enter-from, .tk-open-leave-to { opacity: 0; transform: translateY(-3px); }
@media (prefers-reduced-motion: reduce) {
  .tk-ico.claimed { animation: none; }
  .tk-chev, .tk-task, .tk-ico, .tk-bar i, .tk-row-enter-active, .tk-row-leave-active, .tk-row-move, .tk-open-enter-active, .tk-open-leave-active { transition: none; }
}
@media (max-width: 860px) { .tk-head, .tk-line { min-height: 44px; } }
</style>
