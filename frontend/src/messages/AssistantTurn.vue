<script setup>
import { computed } from 'vue';
import LlamaMark from '../LlamaMark.vue';
import AssistantBubble from '../AssistantBubble.vue';
import MessageActions from '../MessageActions.vue';
import Timeline from '../timeline/Timeline.vue';
import AgentGroupCard from './AgentGroupCard.vue';
import AbPanel from './panels/AbPanel.vue';
import VerifyPanel from './panels/VerifyPanel.vue';

// Uma resposta da conversa: cabeçalho, duração e avisos, "Concluído · N passos", a linha do tempo, a resposta
// final, o rodapé, os painéis de comparação e verificação, as sugestões de continuação e as ações.
const props = defineProps({
  turn: { type: Object, required: true },
  icons: { type: Object, required: true },
});
// o selo da personalidade: o getter lê a conversa e a personalidade, ambas reativas
const persona = computed(() => props.turn.head.persona);
</script>

<template>
  <div class="msg msg-ai" :data-start="turn.start" data-kind="ai">
    <div class="ai-head">
      <span class="ai-mark">
        <LlamaMark class="ai-avatar" />
        <span v-if="persona" class="ai-persona" :style="persona.color ? { background: persona.color } : null"
          :title="persona.name" :aria-label="persona.name" role="img">
          <span v-if="persona.icon" class="tw:contents" aria-hidden="true" v-html="persona.icon"></span>
          <template v-else>{{ persona.initial }}</template>
        </span>
      </span>
      <span class="ai-name">{{ turn.head.name }}</span>
      <span v-if="turn.head.activity" class="ai-activity" :data-kind="turn.head.activity.kind" role="status">
        {{ turn.head.activity.label }}<span class="ai-dots" aria-hidden="true"><i></i><i></i><i></i></span>
      </span>
      <span v-else class="stamp">{{ turn.head.stamp }}</span>
    </div>
    <div v-if="turn.rateLimit" class="rate-limit-bar">{{ turn.rateLimit }}</div>
    <div class="ai-card">
      <div v-if="turn.status" class="ai-status">
        <template v-if="turn.status.duration">
          <span>{{ turn.status.durationLabel }}</span><b>{{ turn.status.duration }}</b>
        </template>
        <span v-if="turn.status.tps" class="muted">{{ turn.status.tps }}</span>
        <span v-if="turn.status.first" class="muted" :title="turn.status.first.title">{{ turn.status.first.text }}</span>
        <span v-for="w in turn.status.warnings" :key="w.text" class="warn-chip" :title="w.title">
          <span class="tw:contents" aria-hidden="true" v-html="icons[w.icon]"></span>{{ w.text }}
        </span>
        <span v-if="turn.status.cache" class="muted" :class="{ 'cache-low': turn.status.cache.low }" :title="turn.status.cache.title">{{ turn.status.cache.text }}</span>
      </div>
      <Transition name="task-finish">
        <button v-if="turn.summary" type="button" class="turn-sum" :class="{ 'has-err': turn.summary.err, open: turn.summary.open }"
          :title="turn.summary.title" :aria-expanded="turn.summary.open" @click="turn.summary.toggle()">
          <span class="turn-sum-ico" v-html="icons[turn.summary.open ? 'list' : 'check']"></span>
          <span>{{ turn.summary.text }}</span>
          <span class="turn-sum-chev" aria-hidden="true" v-html="icons.down"></span>
        </button>
      </Transition>
      <Transition name="activity-reveal">
        <div v-if="turn.timeline" class="tl-host"><Timeline :timeline="turn.timeline" :icons="icons" /></div>
      </Transition>
      <div v-if="turn.agentGroups" class="agc-list">
        <AgentGroupCard v-for="g in turn.agentGroups" :key="g.key" :card="g" :icons="icons" />
      </div>
      <div v-if="turn.final" class="tw:contents" data-chat-bubble="assistant"><AssistantBubble :content="turn.final" /></div>
      <button v-if="turn.review" type="button" class="review-changes btn ghost sm" @click="turn.review.run">
        <span class="tw:contents" aria-hidden="true" v-html="icons.filePen"></span>{{ turn.review.label }}
        <span class="tw:contents" aria-hidden="true" v-html="icons.chev"></span>
      </button>
      <div v-if="turn.interrupted" class="muted">{{ turn.interrupted }}</div>
      <div v-if="turn.foot" class="ai-foot"><span v-for="t in turn.foot" :key="t">{{ t }}</span></div>
    </div>
    <AbPanel v-if="turn.ab" :ab="turn.ab" :icons="icons" />
    <VerifyPanel v-if="turn.verify" :v="turn.verify" :icons="icons" />
    <div v-if="turn.followups" class="followups">
      <button v-for="f in turn.followups" :key="f.text" type="button" class="followup" :title="f.title" @click="f.run()">
        <span class="tw:contents" aria-hidden="true" v-html="icons['arrow-right']"></span><span>{{ f.text }}</span>
      </button>
    </div>
    <div v-if="turn.actions" class="tw:contents" data-message-view="actions"><MessageActions v-bind="turn.actions" /></div>
  </div>
</template>
