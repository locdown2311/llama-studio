<script setup>
import PageHeader from './PageHeader.vue';
import { useBusyAction } from './messages/useBusyAction.js';

defineProps({ state: Object, labels: Object, icons: Object, actions: Object });
const { busy, act } = useBusyAction();
</script>

<template>
  <PageHeader :title="labels.title" :lead="labels.lead">
    <button type="button" class="btn" :aria-label="labels.previous" @click="actions.move(-1)">‹</button>
    <b class="cal-month" aria-live="polite">{{ state.month }}</b>
    <button type="button" class="btn" :aria-label="labels.next" @click="actions.move(1)">›</button>
    <button type="button" class="btn" :disabled="busy.has('suggest')" @click="act('suggest', actions.suggest)">
      <span class="tw:contents" aria-hidden="true" v-html="icons.suggest"></span>{{ labels.suggest }}
    </button>
  </PageHeader>
  <div id="cal" :aria-busy="state.loading">
    <p v-if="state.error" class="muted" role="alert">{{ state.error }}</p>
    <div class="cal-grid">
      <div v-for="day in labels.week" :key="day" class="cal-dow">{{ day }}</div>
      <div v-for="day in state.days" :key="day.key" class="cal-day" :class="{ out: day.outside, today: day.today }"
        @click.self="actions.edit(null, day.key)">
        <button type="button" class="cal-n tw:cursor-pointer tw:border-0 tw:bg-transparent tw:text-left"
          :aria-label="day.label" :aria-current="day.today ? 'date' : undefined" @click="actions.edit(null, day.key)">{{ day.number }}</button>
        <button v-for="post in day.posts" :key="post.id" type="button" class="cal-post" :class="'st-' + (post.status || 'ideia')"
          :title="post.caption || post.title" @click="actions.edit(post)">{{ post.good ? '★ ' : '' }}{{ post.title }}</button>
      </div>
    </div>
    <div class="cal-legend">
      <span v-for="[id, label] in labels.statuses" :key="id" class="cal-post" :class="'st-' + id">{{ label }}</span>
      <span class="muted">{{ labels.hint }}</span>
    </div>
  </div>
</template>
