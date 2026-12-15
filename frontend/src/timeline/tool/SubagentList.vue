<script setup>
import { reactive } from 'vue';
import RunOnChip from './RunOnChip.vue';
import StepPerf from './StepPerf.vue';
import ProofThumb from '../../overlays/ProofThumb.vue';

// Subagentes de uma pesquisa em paralelo (ou da coordenação): uma linha por agente, que abre os passos dele.
// Agentes reais (agent_spawn) têm também Abrir, que leva à conversa do agente.
// Abrir é estado do componente (guardado no próprio agente), sem redesenhar a conversa.
const props = defineProps({ agents: { type: Array, required: true }, icons: { type: Object, required: true } });
const open = reactive(new Set(props.agents.filter((a) => a.open).map((a) => a.key)));
function expandable(a) { return a.steps.length > 0 || a.task?.length > 36 || !!a.perf; }
function toggle(a) {
  if (!expandable(a)) return;
  if (open.has(a.key)) open.delete(a.key); else open.add(a.key);
  a.toggle(open.has(a.key));
}
</script>

<template>
  <div class="substeps">
    <template v-for="a in agents" :key="a.key">
      <div class="substep" :class="['s-' + a.status, { expandable: expandable(a) }]" :role="expandable(a) ? 'button' : null"
        :tabindex="expandable(a) ? 0 : null" :aria-expanded="expandable(a) ? String(open.has(a.key)) : null"
        :aria-label="expandable(a) ? a.task : null" @click="toggle(a)" @keydown.enter.space.self.prevent="toggle(a)">
        <span v-if="expandable(a)" class="tw:inline-grid tw:transition-transform tw:motion-reduce:transition-none" :class="{ 'tw:rotate-90': open.has(a.key) }" v-html="icons.chev"></span>
        <span class="agent-symbol" aria-hidden="true" v-html="a.icon"></span>
        <span class="ss-name" :class="{ expanded: open.has(a.key) }" :title="a.task">{{ a.task }}</span>
        <span class="ss-sub">{{ a.sub }}</span>
        <span v-if="a.stepText" class="ss-steps">{{ a.stepText }}</span>
        <ProofThumb v-if="a.proof?.shot" :shot="a.proof.shot" :more="a.proof.more" :label="a.proof.openLabel" @open="a.proof.open('shots')" />
        <Transition name="ss-proof">
          <component :is="a.proof.open ? 'button' : 'span'" v-if="a.proof" :type="a.proof.open ? 'button' : null" class="ss-proof" :class="['p-' + a.proof.kind, { open: a.proof.open }]" :title="a.proof.title" @click.stop="a.proof.open?.()"><span v-if="a.proof.icon" class="tw:contents" aria-hidden="true" v-html="a.proof.icon"></span>{{ a.proof.label }}</component>
        </Transition>
        <button v-if="a.proof?.ask" type="button" class="btn ghost sm ss-ask" @click.stop="a.proof.ask()">{{ a.proof.askLabel }}</button>
        <RunOnChip v-if="a.runOn" :chip="a.runOn" :icons="icons" />
        <button v-if="a.openConv" type="button" class="btn ghost sm ss-open" :class="{ 'tw:text-[var(--warn,#d97706)]': a.asking }" :title="a.openTitle" @click.stop="a.openConv()">{{ a.openLabel }}</button>
      </div>
      <div v-if="(a.steps.length || a.perf) && open.has(a.key)" class="substeps-nested">
        <StepPerf v-if="a.perf" :perf="a.perf" class="tw:mb-[4px]" />
        <div v-for="(st, i) in a.steps" :key="i" class="substep" :class="'s-' + st.status">
          <span v-html="st.icon"></span><span class="ss-name">{{ st.name }}</span><span class="ss-sub">{{ st.summary }}</span>
        </div>
      </div>
    </template>
  </div>
</template>
