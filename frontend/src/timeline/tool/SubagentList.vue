<script setup>
import { reactive } from 'vue';
import { useLegacyPatch } from '../../messages/legacy.js';

// Subagentes de uma pesquisa em paralelo (ou da coordenação): uma linha por agente, que abre os passos dele.
// Abrir é estado do componente (guardado no próprio agente), sem redesenhar a conversa.
const props = defineProps({ agents: { type: Array, required: true }, icons: { type: Object, required: true } });
const open = reactive(new Set(props.agents.filter((a) => a.open).map((a) => a.key)));
function toggle(a) {
  if (!a.steps.length) return;
  if (open.has(a.key)) open.delete(a.key); else open.add(a.key);
  a.toggle(open.has(a.key));
}
const vLegacy = useLegacyPatch();
</script>

<template>
  <div class="substeps">
    <template v-for="a in agents" :key="a.key">
      <div class="substep" :class="['s-' + a.status, { expandable: a.steps.length }]" :role="a.steps.length ? 'button' : null"
        :tabindex="a.steps.length ? 0 : null" :aria-expanded="a.steps.length ? String(open.has(a.key)) : null"
        @click="toggle(a)" @keydown.enter.space.prevent="toggle(a)">
        <span v-if="a.steps.length" class="tw:inline-grid tw:transition-transform tw:motion-reduce:transition-none" :class="{ 'tw:rotate-90': open.has(a.key) }" v-html="icons.chev"></span>
        <span v-html="a.icon"></span>
        <span class="ss-name" :title="a.task">{{ a.task }}</span>
        <span class="ss-sub">{{ a.sub }}</span>
        <span v-if="a.stepText" class="ss-steps">{{ a.stepText }}</span>
        <span v-if="a.runOn" v-legacy="a.runOn" class="tw:contents"></span>
      </div>
      <div v-if="a.steps.length && open.has(a.key)" class="substeps-nested">
        <div v-for="(st, i) in a.steps" :key="i" class="substep" :class="'s-' + st.status">
          <span v-html="st.icon"></span><span class="ss-name">{{ st.name }}</span><span class="ss-sub">{{ st.summary }}</span>
        </div>
      </div>
    </template>
  </div>
</template>
