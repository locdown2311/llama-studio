<script setup>
import { computed, ref, watch } from 'vue';
import { useBusyAction } from './messages/useBusyAction.js';

const props = defineProps({ state: Object, labels: Object, actions: Object });
const { busy, act } = useBusyAction();
const mode = ref('month');
const date = ref(new Date());
const filter = ref('');
const failed = ref(false);
const limit = ref(30);
watch([filter, failed], () => { limit.value = 30; });
const history = computed(() => props.state.history.filter(run =>
  (!filter.value || run.botId === filter.value) && (!failed.value || run.status === 'err')));
const localDay = (d, delta = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta);
const key = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
const format = (d, options) => d.toLocaleDateString(props.labels.locale, options);
const clock = ms => new Date(ms).toLocaleTimeString(props.labels.locale, { hour: '2-digit', minute: '2-digit' });
const month = computed(() => new Date(date.value.getFullYear(), date.value.getMonth(), 1));
const start = computed(() => mode.value === 'month' ? month.value : localDay(date.value, mode.value === 'weekly' ? -date.value.getDay() : 0));
const title = computed(() => {
  if (mode.value === 'month') return format(start.value, { month: 'long', year: 'numeric' });
  if (mode.value === 'day') return format(start.value, { dateStyle: 'long' });
  return [start.value, localDay(start.value, 6)].map(d => format(d, { dateStyle: 'short' })).join(' – ');
});
function move(step) {
  const d = start.value;
  date.value = mode.value === 'month' ? new Date(d.getFullYear(), d.getMonth() + step, 1)
    : localDay(d, step * (mode.value === 'weekly' ? 7 : 1));
}

// Agrupa intervalos por dia sem materializar milhares de disparos.
// O servidor grava o fuso na criação. A exibição usa o horário do aparelho.
function slot(s, day) {
  const w = s.when || {};
  const end = +localDay(day, 1);
  const from = Math.max(+day, s.next || s.created || +day);
  if (from >= end) return;
  let at, count = 1;
  if (w.kind === 'once') at = w.at;
  else if (['minutes', 'hours'].includes(w.kind)) {
    const step = Number(w.every) * (w.kind === 'minutes' ? 60000 : 3600000);
    if (!(step > 0)) return;
    const base = s.next || w.from || s.created || +day;
    at = base + Math.max(0, Math.ceil((from - base) / step)) * step;
    count = Math.ceil((end - at) / step);
  } else if (['daily', 'weekly'].includes(w.kind)) {
    const [h, m] = (w.time || '08:00').split(':').map(Number);
    const offset = (w.tz ?? day.getTimezoneOffset()) * 60000;
    const shifted = new Date(from - offset);
    at = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate(), h, m) + offset;
    if (at < from) at += 86400000;
    if (w.kind === 'weekly' && !w.days?.includes(new Date(at - offset).getUTCDay())) return;
  }
  if (!(at >= from && at < end)) return;
  return { ...s, at, time: clock(at), count };
}
const floating = computed(() => props.state.schedules.filter(s => s.paused || ['boot','email','watch','taskdone'].includes(s.when?.kind)));
const days = computed(() => {
  const d = start.value;
  const n = mode.value === 'month' ? new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() : mode.value === 'weekly' ? 7 : 1;
  const posts = new Map();
  for (const post of props.state.posts) {
    if (!posts.has(post.date)) posts.set(post.date, []);
    posts.get(post.date).push(post);
  }
  return Array.from({ length: n }, (_, i) => {
    const day = localDay(d, i);
    const runs = props.state.schedules.flatMap(s => s.paused ? [] : slot(s, day) || []).sort((a,b) => a.at - b.at);
    return { day, id: key(day), label: format(day, { weekday: 'short', day: 'numeric', month: 'short' }),
      runs, posts: posts.get(key(day)) || [] };
  });
});
const visible = computed(() => days.value.filter(d => d.runs.length || d.posts.length));
</script>

<template>
  <section v-if="state.tab === 'history'" class="bot-logbook">
    <div class="bot-agenda-toolbar">
      <select v-model="filter" class="input" :aria-label="labels.all">
        <option value="">{{ labels.all }}</option>
        <option v-for="bot in state.bots" :key="bot.id" :value="bot.id">{{ bot.name }}</option>
      </select>
      <label><input v-model="failed" type="checkbox"> {{ labels.errors }}</label>
    </div>
    <p v-if="!history.length" class="muted">{{ labels.emptyLog }}</p>
    <button v-for="run in history.slice(0,limit)" :key="run.id" class="bot-agenda-row" @click="run.open">
      <time>{{ run.at }}</time>
      <span><b>{{ run.name }}</b><small>{{ [run.via,run.time,run.api].filter(Boolean).join(' · ') }}</small>
        <template v-if="run.diagnosis">
          <small>{{ run.diagnosis.where }}</small>
          <small class="err">{{ run.diagnosis.hint }}</small>
          <small v-if="run.diagnosis.warning">{{ run.diagnosis.warning }}</small>
        </template>
      </span>
      <span :class="run.status === 'err' ? 'err' : 'ok'">{{ run.label }}</span>
    </button>
    <button v-if="history.length > limit" class="btn" @click="limit += 30">{{ labels.more }}</button>
  </section>
  <section v-else id="calendar-page">
    <div class="bot-agenda-toolbar">
      <div class="seg">
        <button v-for="id in ['day','weekly','month']" :key="id" :class="{on: mode === id}" :aria-pressed="mode === id" @click="mode = id">{{ labels[id] }}</button>
      </div>
      <button class="btn sm" @click="date = new Date()">{{ labels.today }}</button>
      <button class="btn sm bot-new-schedule" :disabled="mode === 'day' && key(date) < key(new Date())" @click="actions.schedule(date)">+ {{ labels.schedule }}</button>
      <div class="bot-post-actions">
      <button class="btn sm" :disabled="state.loading || !!state.error" @click="actions.edit(null, key(date))">+ {{ labels.add }}</button>
      <button class="btn ghost sm" :disabled="state.loading || !!state.error || busy.has('suggest')" @click="act('suggest', actions.suggest)">{{ labels.suggest }}</button>
      </div>
    </div>
    <div class="bot-period">
      <button class="btn" :aria-label="mode === 'month' ? labels.previous : labels.back" @click="move(-1)">‹</button>
      <b class="cal-month" aria-live="polite">{{ title }}</b>
      <button class="btn" :aria-label="mode === 'month' ? labels.next : labels.forward" @click="move(1)">›</button>
    </div>
    <div v-if="mode === 'month'" class="cal-grid">
      <span v-for="label in labels.week" :key="label" class="cal-dow">{{ label }}</span>
      <button v-for="(d,i) in days" :key="d.id" class="cal-n" :aria-current="d.id === key(new Date()) ? 'date' : undefined" :class="{today: d.id === key(new Date()), scheduled: d.runs.length, posted: d.posts.length}"
        :style="i === 0 ? {gridColumnStart: d.day.getDay()+1} : {}" :aria-label="d.label + ', ' + labels.count(d.runs.length) + ', ' + labels.post + ' ' + d.posts.length"
        @click="date = d.day; mode = 'day'">{{ d.day.getDate() }}</button>
    </div>
    <p v-if="state.loading" class="muted" role="status">{{ labels.loading }}</p>
    <p v-else-if="state.error" role="alert">{{ state.error }} <button class="btn sm" @click="actions.reload">{{ labels.retry }}</button></p>
    <p v-else-if="!visible.length && !floating.length" class="muted">{{ labels.empty }}</p>
    <div v-for="d in visible" :key="d.id" class="bot-date">
      <h3 v-if="mode !== 'day'">{{ d.label }}</h3>
      <button v-for="run in d.runs" :key="run.id" class="bot-agenda-row" @click="run.open">
        <time>{{ run.time }}</time>
        <span><b>{{ run.name }}</b><small>{{ run.summary }}</small><small v-if="run.error" class="err">{{ run.error }}</small></span>
        <span v-if="run.count > 1">{{ labels.count(run.count) }}</span>
      </button>
      <button v-for="post in d.posts" :key="post.id" class="bot-agenda-row" @click="actions.edit(post)">
        <time>{{ labels.post }}</time><b>{{ post.good ? '★ ' : '' }}{{ post.title }}</b><span>{{ labels.statuses[post.status || 'ideia'] }}</span>
      </button>
    </div>
    <div v-for="paused in [false,true]" :key="String(paused)" class="bot-date">
      <h3 v-if="floating.some(s => !!s.paused === paused)">{{ paused ? labels.paused : labels.event }}</h3>
      <button v-for="s in floating.filter(s => !!s.paused === paused)" :key="s.id" class="bot-agenda-row" @click="s.open">
        <span><b>{{ s.name }}</b><small>{{ s.summary }}</small></span>
      </button>
    </div>
  </section>
</template>
