<script setup>
import { nextTick, ref, watch } from 'vue';
import StatusBar from './notices/StatusBar.vue';
import PlanProgress from './notices/PlanProgress.vue';
import MessageQueue from './notices/MessageQueue.vue';
import AgentRoster from './notices/AgentRoster.vue';
import TeamBoard from './notices/TeamBoard.vue';
import AgentsProgress from './notices/AgentsProgress.vue';

// Tudo o que fica acima da caixa de mensagem, numa ordem fixa: tarefa em segundo plano, meta, especificação,
// ramo, agentes, progresso do plano, fila, aviso de limite de pedidos e aviso de modelo indisponível.
const props = defineProps({
  state: { type: Object, required: true },
  labels: { type: Object, required: true },
  icons: { type: Object, required: true },
  actions: { type: Object, required: true },
});
const readinessButton = ref(null);
// send() pede o foco no "Configurar modelo" quando não há modelo: só aumenta o contador
watch(() => props.state.focusReadiness, async () => { await nextTick(); readinessButton.value?.focus(); });

const fade = {
  enterFromClass: 'tw:opacity-0 tw:translate-y-1', enterActiveClass: 'tw:transition tw:duration-150 tw:motion-reduce:transition-none',
  leaveToClass: 'tw:opacity-0', leaveActiveClass: 'tw:transition-opacity tw:duration-100 tw:motion-reduce:transition-none',
};
</script>

<template>
  <TransitionGroup v-bind="fade">
    <StatusBar v-for="key in ['handoff', 'bg', 'goal', 'spec', 'fork', 'transfer'].filter((k) => state[k])" :key="key" :bar="state[key]" :icons="icons" />
    <AgentsProgress v-if="state.agents" key="agents" :agents="state.agents" :labels="labels" :icons="icons" :actions="actions" />
    <PlanProgress v-if="state.plan" key="plan" :plan="state.plan" :labels="labels" :icons="icons" :actions="actions" />
    <MessageQueue v-if="state.queue" key="queue" :queue="state.queue" :labels="labels" :icons="icons" :actions="actions" />
    <div v-if="state.limit" id="lim-warn" key="limit" class="lim-warn" :class="state.limit.level" role="status">
      <span class="tw:contents" aria-hidden="true" v-html="icons.clock || icons.info"></span><span>{{ state.limit.text }}</span>
    </div>
    <div v-if="state.readiness" id="chat-readiness" key="readiness" class="chat-readiness" :data-state="state.readiness.state">
      <p role="status"><strong>{{ state.readiness.title }}</strong><small>{{ state.readiness.sub }}</small></p>
      <button v-if="state.readiness.canConfigure" ref="readinessButton" type="button" class="btn sm" @click="actions.configureModel()">{{ labels.configureModel }}</button>
    </div>
    <TeamBoard v-if="state.board" :key="'board-' + state.board.key" :model="state.board" :icons="icons" />
    <AgentRoster v-if="state.roster" :key="'roster-' + state.roster.key" :model="state.roster" :icons="icons" />
  </TransitionGroup>
</template>
