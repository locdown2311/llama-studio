<script setup>
import TeamObjective from './TeamObjective.vue';
import TeamClock from './TeamClock.vue';
import { computed } from 'vue';
import CoordinationActions from './CoordinationActions.vue';
import AgentRoster from './AgentRoster.vue';

// Painel de uma orquestração: o registro do orquestrador (plano, fatos, palpites), os agentes (linha de cada um,
// com os passos e Abrir) e a linha do tempo dos eventos (criou, terminou, travou, disjuntor, pausa, fim).
const props = defineProps({ model: Object });
const changed = computed(() => [...new Set(props.model.agents.flatMap(a => a.files))]);
const remaining = computed(() => [...props.model.plan, ...props.model.board].filter(t => t.status !== 'done'));
</script>

<template>
  <div class="goal-pane orch-pane">
    <div class="cv-head">
      <div class="cv-title"><span class="cv-ico" aria-hidden="true" v-html="model.icon"></span><b :title="model.title">{{ model.title }}</b></div>
      <div class="cv-stats">
        <span class="cv-state" :class="model.status">{{ model.statusLabel }}</span>
        <span v-for="item in model.stats" :key="item">{{ item }}</span><span class="spacer"></span><TeamClock class="muted" :clock="model.clock" :fallback="model.duration" />
      </div>
      <TeamObjective :model="model" />
    </div>
    <div v-if="model.budget" class="muted small">{{ model.budget }}</div>
    <section v-if="model.approvals.length" class="team-approvals">
      <strong>{{ model.labels.approvals }}</strong>
      <div v-for="request in model.approvals" :key="request.key">
        <p>{{ request.name }} · {{ request.tool }}</p>
        <small>{{ request.workspace }}</small>
        <pre>{{ request.args }}</pre>
        <p v-if="request.risk">{{ request.risk }}</p>
        <CoordinationActions :actions="request.actions" />
      </div>
    </section>
    <div v-if="model.why" class="cv-end-why">{{ model.why }}</div>
    <section v-if="model.finished || model.summary" class="team-delivery">
      <div class="delivery-heading">
        <strong>{{ model.finished ? model.labels.delivery : model.labels.summary }}</strong>
        <span v-if="model.finished" :class="{ pending: remaining.length }">{{ model.labels.pending }} · {{ remaining.length }}</span>
      </div>
      <ul v-if="model.finished && remaining.length"><li v-for="(task,i) in remaining" :key="i">{{ task.text || task.title }}</li></ul>
      <div v-if="model.summary" class="md" v-html="model.summary"></div>
      <p v-if="model.finished && model.check">{{ model.labels.checked }} · <code>{{ model.check }}</code></p>
      <details v-if="model.finished && changed.length" class="delivery-files">
        <summary>{{ model.labels.files }} · {{ changed.length }}</summary>
        <ul><li v-for="file in changed" :key="file"><code>{{ file }}</code></li></ul>
      </details>
    </section>
    <div class="cv-sec">
      <div class="cv-sec-label">{{ model.labels.plan }}</div>
      <p v-if="!model.plan.length" class="muted small">{{ model.labels.noPlan }}</p>
      <div v-for="step in model.plan" :key="step.id" class="goal-todo" :class="'s-' + step.status">
        <span aria-hidden="true" v-html="step.icon"></span><span>{{ step.text }}</span><span v-if="step.agent" class="muted">· {{ step.agent }}</span>
      </div>
    </div>
    <div v-if="model.facts.length || model.guesses.length" class="cv-sec orch-notes">
      <div v-if="model.facts.length"><div class="cv-sec-label">{{ model.labels.facts }}</div><ul><li v-for="fact in model.facts" :key="fact">{{ fact }}</li></ul></div>
      <div v-if="model.guesses.length"><div class="cv-sec-label">{{ model.labels.guesses }}</div><ul><li v-for="guess in model.guesses" :key="guess">{{ guess }}</li></ul></div>
    </div>
    <div class="cv-sec">
      <div class="cv-sec-label">{{ model.labels.agents }} <span class="muted">{{ model.agentsNote }}</span></div>
      <p v-if="!model.agents.length" class="muted small">{{ model.labels.noAgents }}</p>
      <AgentRoster v-else :agents="model.agents" :root="model.root" :labels="model.labels" :icons="model.icons">
        <template #controls="{ agent }">
          <div v-if="agent.controls.length" class="tw:flex tw:flex-wrap tw:gap-[8px]"><CoordinationActions :actions="agent.controls" /></div>
        </template>
      </AgentRoster>
    </div>
    <div v-if="model.board.length" class="cv-sec">
      <div class="cv-sec-label">{{ model.labels.board }}</div>
      <div v-for="task in model.board" :key="task.id" class="goal-todo" :class="'s-' + task.status">
        <span aria-hidden="true" v-html="task.icon"></span><span><b>{{ task.id }}</b> {{ task.title }}</span>
        <span v-if="task.owner" class="muted">· {{ task.owner }}</span><span v-if="task.deps" class="muted">· {{ task.deps }}</span>
      </div>
    </div>
    <div v-if="model.mail.length" class="cv-sec">
      <div class="cv-sec-label">{{ model.labels.mail }}</div>
      <ol class="orch-events orch-mail">
        <li v-for="m in model.mail" :key="m.id"><span class="muted">{{ m.time }}</span><span><b>{{ m.from }} → {{ m.to }}</b> {{ m.text }}</span></li>
      </ol>
    </div>
    <div v-if="model.events.length" class="cv-sec">
      <div class="cv-sec-label">{{ model.labels.events }}</div>
      <ol class="orch-events">
        <li v-for="event in model.events" :key="event.id" :class="'k-' + event.kind"><span class="muted">{{ event.time }}</span><span>{{ event.text }}</span></li>
      </ol>
    </div>
  </div>
</template>
