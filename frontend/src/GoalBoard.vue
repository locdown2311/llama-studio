<script setup>
defineProps({ model: Object });
</script>

<template>
  <div class="goal-pane">
    <div class="cv-head">
      <div class="cv-title"><span class="cv-ico" aria-hidden="true" v-html="model.icon"></span><b :title="model.title">{{ model.title }}</b></div>
      <div class="cv-stats">
        <span class="cv-state" :class="model.status">{{ model.statusLabel }}</span>
        <span v-for="item in model.stats" :key="item">{{ item }}</span><span class="spacer"></span><span class="muted">{{ model.duration }}</span>
      </div>
    </div>
    <div v-if="model.why" class="cv-end-why">{{ model.why }}</div>
    <div v-if="model.word" class="cv-sec"><div class="cv-sec-label">{{ model.wordTitle }}</div><div class="md" v-html="model.word"></div></div>
    <div v-if="model.tasks.length" class="cv-sec">
      <div class="cv-sec-label">{{ model.tasksTitle }}</div>
      <div v-for="task in model.tasks" :key="task.id" class="goal-todo" :class="'s-' + task.status">
        <span aria-hidden="true" v-html="task.icon"></span><span>{{ task.text }}</span>
      </div>
    </div>
    <div v-if="model.rounds.length" class="cv-sec">
      <div class="cv-sec-label">{{ model.roundsTitle }}</div>
      <div v-for="round in model.rounds" :key="round.id" class="goal-log">
        <b>{{ round.title }}</b><span class="muted">{{ round.status }}</span>
        <span v-if="round.check" class="muted">{{ round.check }}</span><span>{{ round.reason }}</span>
      </div>
    </div>
  </div>
</template>
