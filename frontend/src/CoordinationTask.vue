<script setup>
import CoordinationActions from './CoordinationActions.vue';
defineProps({ task: { type: Object, required: true } });
</script>

<template>
  <article class="cv-card" :class="['r-' + task.role, 's-' + task.status, { compact: task.compact, live: task.live }]" @click="task.open">
    <div class="cv-top">
      <span class="cv-id">{{ task.id }}</span>
      <button type="button" class="linklike tw:min-w-0 tw:flex-1 tw:truncate tw:text-left" :title="task.title" @click.stop="task.open"><b>{{ task.title }}</b></button>
      <template v-if="task.compact">
        <span v-for="mark in task.marks" :key="mark.title" class="cv-okmark" :title="mark.title" v-html="mark.icon"></span>
        <span v-if="task.duration" class="muted cv-dur">{{ task.duration }}</span>
      </template>
    </div>
    <template v-if="!task.compact">
      <div class="cv-meta">
        <span v-for="item in task.meta" :key="item.id" :class="item.class" :title="item.title">{{ item.label }}</span>
      </div>
      <div v-if="task.steps.length" class="cv-log">
        <div v-for="step in task.steps" :key="step.id" class="cv-step" :class="{ cur: step.current }">
          <span aria-hidden="true" v-html="step.icon"></span><span>{{ step.text }}</span>
        </div>
      </div>
      <div v-for="line in task.notes" :key="line.id" class="cv-sub">{{ line.label }}</div>
      <div v-if="task.files.length" class="kb-files">
        <span v-for="(file, index) in task.files.slice(0, 3)" :key="index" class="kb-file">{{ file }}</span>
        <span v-if="task.files.length > 3" class="kb-file">+{{ task.files.length - 3 }}</span>
      </div>
      <div v-if="task.review" class="cv-rev" :class="task.review.class">
        <span aria-hidden="true" v-html="task.review.icon"></span>{{ task.review.text }}
      </div>
      <div v-if="task.shots.length" class="cv-shots" @click.stop>
        <button v-for="shot in task.shots" :key="shot.path" type="button" class="tw:border-0 tw:bg-transparent tw:p-0"
          :disabled="!shot.src" :title="shot.title" :aria-label="shot.title" @click="shot.open">
          <img v-if="shot.src" class="cv-shot" :src="shot.src" alt="">
          <span v-else class="cv-shot wait"></span>
        </button>
      </div>
    </template>
    <div v-if="task.actions.length" class="cv-acts"><CoordinationActions :actions="task.actions" /></div>
  </article>
</template>
