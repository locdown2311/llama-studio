<script setup>
import TeamClock from './TeamClock.vue';
import { ref } from 'vue';

defineProps({ agents: Array, labels: Object, icons: Object, root: String });
const view = ref('cards');
</script>

<template>
  <div class="roster-tabs tw:flex tw:flex-wrap tw:gap-1">
    <button v-for="mode in ['cards','tree','compare']" :key="mode" class="btn ghost sm" type="button"
      :aria-pressed="view === mode" @click="view = mode">{{ labels[mode] }}</button>
  </div>
  <div v-if="view === 'compare'" class="roster-comparison">
    <table>
      <thead><tr><th v-for="col in labels.columns" :key="col">{{ col }}</th></tr></thead>
      <tbody><tr v-for="a in agents" :key="a.key">
        <td>{{ a.task }}<small>{{ a.stateLabel }}</small></td><td>{{ a.model }}</td><td><TeamClock :clock="a.clock" :fallback="a.duration" /></td>
        <td>{{ a.tokens || '—' }}</td><td>{{ a.files.length }}</td>
      </tr></tbody>
    </table>
  </div>
  <div v-else class="roster" :class="{ hierarchy: view === 'tree' }">
    <div v-if="view === 'tree'" class="team-root"><span v-html="icons.users"></span>{{ labels.root }} · {{ root }}</div>
    <article v-for="a in agents" :key="a.key" class="agent-entry" :class="'state-' + (a.asking ? 'wait' : a.status)">
      <div class="substep roster-row">
        <span class="roster-symbol" aria-hidden="true" v-html="a.icon"></span>
        <strong>{{ a.task }}</strong>
        <span class="roster-state">{{ a.stateLabel }}</span>
        <button v-if="a.openConv" type="button" class="btn ghost sm ss-open" @click="a.openConv">{{ a.openLabel }}</button>
      </div>
      <div class="roster-meta tw:flex tw:flex-wrap tw:gap-x-[12px]">
        <span v-if="a.model">{{ a.model }}</span><TeamClock v-if="a.duration" :clock="a.clock" :fallback="a.duration" />
        <span v-if="a.stepText">{{ a.stepText }}</span><span v-if="a.tokensLabel">{{ a.tokensLabel }}</span>
      </div>
      <div v-if="!a.asking && a.sub !== a.stateLabel" class="roster-current">{{ a.sub }}</div>
      <details v-if="a.steps.length || a.files.length || a.report">
        <summary>{{ labels.details }}</summary>
        <div v-for="(step,index) in a.steps" :key="index" class="roster-step">
          <span aria-hidden="true" v-html="step.icon"></span><code>{{ step.name }}</code> {{ step.summary }}
        </div>
        <p v-if="a.files.length">{{ labels.files }} · {{ a.files.join(', ') }}</p>
        <p v-if="a.report" class="tw:whitespace-pre-wrap">{{ a.report }}</p>
      </details>
      <slot name="controls" :agent="a" />
    </article>
  </div>
</template>
