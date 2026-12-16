<script setup>
import { computed, ref } from 'vue';

// Bastidor em gaveta (Fase 4): busca, histórico, regras, custo e padrões
// herdados do Studio — editáveis, nunca exigidos. Só abre sob demanda.
const props = defineProps({
  data: { type: Object, required: true },
  labels: { type: Object, required: true },
});
const emit = defineEmits(['close', 'openConv', 'forgetRule', 'setSetting']);
const query = ref('');
const convs = computed(() => (props.data.convs || [])
  .filter((c) => !query.value || c.title.toLowerCase().includes(query.value.toLowerCase())));
const rules = computed(() => (props.data.rules || [])
  .filter((r) => !query.value || r.text.toLowerCase().includes(query.value.toLowerCase())));
</script>

<template>
  <aside class="mesa-drawer" :aria-label="labels.backstage">
    <header class="tw:flex tw:items-center tw:gap-2">
      <strong>{{ labels.backstage }}</strong>
      <button type="button" class="mesa-drawer-x" :aria-label="labels.close" @click="emit('close')">×</button>
    </header>
    <input v-model="query" type="search" class="mesa-drawer-search" :placeholder="labels.search"
      :aria-label="labels.search" autofocus>
    <p v-if="data.costLabel" class="mesa-drawer-cost">{{ data.costLabel }}</p>

    <h3>{{ labels.history }}</h3>
    <button v-for="c in convs" :key="c.id" type="button" class="mesa-drawer-row" @click="emit('openConv', c)">
      {{ c.title }}
    </button>

    <h3>{{ labels.rules }}</h3>
    <div v-for="r in rules" :key="r.id" class="mesa-drawer-rule">
      <span>{{ r.text }}</span>
      <button type="button" class="mesa-drawer-x" :aria-label="labels.forget" :title="labels.forget"
        @click="emit('forgetRule', r)">×</button>
    </div>

    <h3>{{ labels.inherited }}</h3>
    <label class="mesa-drawer-set">
      <span>{{ labels.approval }}</span>
      <select :value="data.settings.approval" @change="emit('setSetting', 'approval', $event.target.value)">
        <option value="writes">{{ labels.approvalWrites }}</option>
        <option value="all">{{ labels.approvalAll }}</option>
        <option value="never">{{ labels.approvalNone }}</option>
      </select>
    </label>
    <label class="mesa-drawer-set">
      <span>{{ labels.maxSteps }}</span>
      <input type="number" min="1" max="200" :value="data.settings.maxSteps"
        @change="emit('setSetting', 'maxSteps', Number($event.target.value))">
    </label>
    <label class="mesa-drawer-set">
      <span>{{ labels.memory }}</span>
      <input type="checkbox" :checked="data.settings.memory"
        @change="emit('setSetting', 'memory', $event.target.checked)">
    </label>
  </aside>
</template>

<style scoped>
.mesa-drawer {
  position: absolute; top: 0; right: 0; bottom: 0; z-index: 6;
  width: min(340px, 92vw); overflow-y: auto;
  background: var(--card); color: var(--text);
  border-left: 1px solid var(--line); padding: 14px 16px;
  box-shadow: -18px 0 44px rgb(0 0 0 / .16);
  animation: mesa-drawer-in .32s cubic-bezier(.2,.9,.25,1) both;
}
.mesa-drawer h3 { font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); margin: 16px 0 6px; }
.mesa-drawer-x { margin-left: auto; border: 0; background: transparent; color: var(--muted); font: inherit; cursor: pointer; }
.mesa-drawer-search {
  width: 100%; margin-top: 10px; border: 1px solid var(--line); border-radius: 12px;
  background: var(--bg); color: var(--text); font: inherit; padding: 8px 12px;
}
.mesa-drawer-cost { font-size: 12px; color: #007e60; font-weight: 600; }
.mesa-drawer-row {
  display: block; width: 100%; text-align: left; border: 0; background: transparent;
  color: var(--text); font: inherit; font-size: 13px; padding: 6px 8px; border-radius: 8px; cursor: pointer;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mesa-drawer-row:hover { background: color-mix(in srgb, #51d6ac 14%, transparent); }
.mesa-drawer-rule { display: flex; gap: 6px; align-items: flex-start; font-size: 12.5px; padding: 4px 8px; }
.mesa-drawer-set { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 13px; padding: 6px 0; }
.mesa-drawer-set select, .mesa-drawer-set input[type="number"] {
  border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; padding: 4px 8px; max-width: 150px;
}
.mesa-drawer button:focus-visible, .mesa-drawer input:focus-visible, .mesa-drawer select:focus-visible {
  outline: 2px solid #007e60; outline-offset: 2px;
}
@keyframes mesa-drawer-in { from { opacity: 0; translate: 40px 0; } to { opacity: 1; translate: 0 0; } }
@media (prefers-reduced-motion: reduce) { .mesa-drawer { animation: none; } }
</style>
