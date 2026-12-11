<script setup>
import TeamObjective from './TeamObjective.vue';
import TeamClock from './TeamClock.vue';
defineProps({ model: Object });
</script>

<template>
  <div class="goal-pane">
    <div class="cv-head">
      <div class="cv-title"><span class="cv-ico" aria-hidden="true" v-html="model.icon"></span><b :title="model.title">{{ model.title }}</b></div>
      <div class="cv-stats">
        <span class="cv-state" :class="model.status">{{ model.statusLabel }}</span>
        <span v-for="item in model.stats" :key="item">{{ item }}</span><span class="spacer"></span><TeamClock class="muted" :clock="model.clock" :fallback="model.duration" />
      </div>
      <TeamObjective :model="model" />
    </div>
    <div v-if="model.tasks.length" class="goal-progress">
      <progress :aria-label="model.progress" :value="model.tasks.filter(t => t.status === 'done').length" :max="model.tasks.length"></progress>
      <span>{{ model.progress }}</span>
    </div>
    <div v-if="model.budget" class="muted small">{{ model.budget }}</div>
    <div v-if="model.checking" role="status" class="muted">{{ model.checking }}</div>
    <div v-if="model.why" class="cv-end-why">{{ model.why }}</div>
    <div v-if="model.latest" class="goal-verdict">
      <b>{{ model.verdict }}</b><p>{{ model.latest }}</p>
    </div>
    <div v-if="model.tasks.length" class="cv-sec">
      <div class="cv-sec-label">{{ model.tasksTitle }}</div>
      <div v-for="task in model.tasks" :key="task.id" class="goal-todo" :class="'s-' + task.status">
        <span aria-hidden="true" v-html="task.icon"></span><span>{{ task.text }}</span>
      </div>
    </div>
    <details v-if="model.word" class="cv-sec"><summary>{{ model.wordTitle }}</summary><div class="md" v-html="model.word"></div></details>
    <div v-if="model.rounds.length" class="cv-sec">
      <div class="cv-sec-label">{{ model.roundsTitle }}</div>
      <div v-for="round in model.rounds" :key="round.id" class="goal-log">
        <b>{{ round.title }}</b><span class="muted">{{ round.status }}</span>
        <span v-if="round.check" class="muted">{{ round.check }}</span><span>{{ round.reason }}</span>
      </div>
    </div>
  </div>
</template>
