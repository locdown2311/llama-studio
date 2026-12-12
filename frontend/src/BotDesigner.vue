<script setup>
import { onBeforeUnmount, ref, shallowRef, nextTick } from 'vue';

const props = defineProps({ model: Object, labels: Object, icons: Object, cancellable: Boolean });
const input = ref(null);
const message = ref('');
const preview = shallowRef(null);
const question = ref('');
const error = ref('');
const accepted = ref(false);
const pending = shallowRef(null);
const stage = ref('');
const seconds = ref(0);
const characters = ref(0);
const local = ref(false);
const slow = ref(false);
let timer;
const history = ref([]);
const log = ref(null);
let submitted = '';
let thread = '';

function append(entry) {
  history.value.push({ ...entry, local: local.value });
  nextTick(() => {
    if (!log.value) return;
    log.value.scrollTop = log.value.scrollHeight;
    if (entry.user) log.value.nextElementSibling?.scrollIntoView({ block: 'nearest' });
  });
}

function track(controller) {
  const start = performance.now();
  let last = start;
  stage.value = 'waiting';
  local.value = slow.value = false;
  seconds.value = characters.value = 0;
  timer = setInterval(() => {
    const now = performance.now();
    seconds.value = Math.floor((now - start) / 1000);
    slow.value = now - last >= 15000;
    if (now - last >= 90000) {
      stop('timeout');
      error.value = props.labels.timeout;
    }
  }, 1000);
  return (phase, size) => {
    if (controller.signal.aborted) return;
    last = performance.now();
    slow.value = false;
    if (phase === 'fallback') local.value = true;
    if (size != null) characters.value = size;
    if (phase !== 'receiving' || size) stage.value = phase;
  };
}

function finish() {
  clearInterval(timer);
  pending.value = null;
  stage.value = '';
}

function stop(reason = 'stopped') {
  if (!pending.value) return;
  message.value = submitted;
  append({ label: reason, seconds: seconds.value, failed: reason === 'timeout' });
  pending.value.abort();
  finish();
}
onBeforeUnmount(() => {
  clearInterval(timer);
  pending.value?.abort();
});

function restart() {
  stop();
  stage.value = '';
  history.value = [];
  thread = message.value = error.value = question.value = '';
  preview.value = null;
  accepted.value = false;
  input.value.focus();
}

function example(key) {
  error.value = '';
  message.value = props.labels[key + 'Text'];
  input.value.focus();
}

async function generate() {
  if (pending.value || !message.value.trim()) return;
  error.value = '';
  accepted.value = false;
  const controller = new AbortController();
  pending.value = controller;
  submitted = message.value;
  const request = thread + submitted.trim();
  message.value = '';
  append({ user: true, text: submitted.trim() });
  try {
    const answer = await props.model.plan(request, preview.value, controller.signal, track(controller));
    if (controller.signal.aborted) return;
    question.value = answer.question || '';
    thread = question.value ? request + '\n' + question.value + '\n' : '';
    append(question.value ? { text: question.value, seconds: seconds.value } : {
      label: preview.value ? 'updated' : 'ready', text: answer.name, seconds: seconds.value,
    });
    if (!question.value) preview.value = answer;
    message.value = '';
    finish();
    await nextTick();
    if (question.value) input.value?.focus();
    else input.value?.closest('.bot-designer').querySelector('.robot-preview')?.scrollIntoView({ block: 'nearest' });
  } catch (e) {
    if (!controller.signal.aborted) {
      message.value = submitted;
      error.value = e.message;
      append({ text: e.message, failed: true });
    }
  } finally {
    if (pending.value === controller) finish();
  }
}

function save(test) {
  if (!preview.value || !accepted.value || message.value.trim() || pending.value || question.value) return;
  try { props.model.confirm(preview.value, accepted.value, test); }
  catch (e) { error.value = e.message; }
}
</script>

<template>
  <section class="bot-designer tw:mx-auto tw:flex tw:flex-col tw:gap-4">
    <div class="tw:text-center">
      <span class="robot-symbol" :class="{ working: pending }" aria-hidden="true" v-html="icons.bot"></span>
      <h2>{{ model.name || labels.title }}</h2>
    </div>
    <div v-if="history.length" ref="log" class="robot-log" role="log" :aria-label="labels.history">
      <div v-for="(entry, index) in history" :key="index" class="robot-turn" :class="{ user: entry.user, failed: entry.failed }">
        <small class="muted">{{ entry.user ? labels.you : entry.local ? labels.local : model.provider }}<template v-if="entry.seconds"> · {{ entry.seconds }} s</template></small>
        <div :role="entry.failed ? 'alert' : undefined"><strong v-if="entry.label">{{ labels[entry.label] }} </strong>{{ entry.text }}</div>
      </div>
      <div v-if="pending" class="robot-progress" role="status">
          <div class="robot-live">
            <i aria-hidden="true"></i>
            <div class="tw:min-w-0">
              <strong>{{ labels[stage] }}</strong>
              <small class="muted tw:block">{{ local ? labels.local : model.provider }} · {{ seconds }} s<span v-if="characters"> · {{ characters }} {{ labels.chars }}</span></small>
            </div>
          </div>
        <div class="robot-track" role="progressbar" :aria-label="labels[stage]"></div>
        <small v-if="slow">{{ labels.slow }}</small>
      </div>
    </div>
    <article v-if="preview && !question && !pending" class="robot-preview">
      <strong>{{ labels.review }}</strong>
      <dl>
        <div v-for="row in model.rows(preview)" :key="row.label">
          <dt class="muted">{{ row.label }}</dt>
          <dd><del v-if="row.before" class="muted tw:block">{{ row.before }}</del>{{ row.value }}</dd>
        </div>
      </dl>
      <label class="tw:flex tw:items-center tw:gap-2"><input v-model="accepted" type="checkbox" :disabled="!!pending || !!message.trim()">{{ labels.accept }}</label>
      <div class="tw:flex tw:flex-wrap tw:gap-2 tw:mt-3">
        <button class="btn primary" :disabled="!accepted || !!pending || !!message.trim()" @click="save(false)">{{ model.name ? labels.save : labels.create }}</button>
        <button v-if="model.canTest" class="btn" :disabled="!accepted || !!pending || !!message.trim()" @click="save(true)">{{ labels.test }}</button>
      </div>
      <small v-if="model.canTest" class="muted">{{ labels.warn }}</small>
    </article>
    <form class="robot-compose" :class="{ working: pending }" :aria-busy="!!pending" @submit.prevent="generate">
      <textarea ref="input" v-model="message" :rows="pending ? 1 : 3" maxlength="6000" :readonly="!!pending"
        :placeholder="pending ? labels[stage] : question ? labels.answer : model.name || preview ? labels.change : labels.hint" :aria-label="question || labels.hint"
        @input="accepted = false; error = ''" @keydown.enter.exact="!$event.isComposing && ($event.preventDefault(), generate())"></textarea>
      <div class="tw:flex tw:items-center tw:justify-between tw:gap-2 tw:flex-wrap">
        <template v-if="pending">
          <small class="muted">{{ labels.privacy }}</small>
          <button class="btn robot-stop" type="button" @click="stop()"><span aria-hidden="true"></span>{{ labels.stop }}</button>
        </template>
        <template v-else>
          <small class="muted tw:truncate">{{ model.provider }} · {{ labels.privacy }}</small>
          <button type="submit" class="btn primary" :disabled="!message.trim()">{{ error ? labels.retry : preview ? labels.refine : labels.plan }}<span v-html="icons.send"></span></button>
        </template>
      </div>
    </form>
    <div v-if="error && !history.at(-1)?.failed" class="robot-error" role="alert">{{ error }}</div>
    <div v-if="!model.name && !history.length" class="robot-examples tw:flex tw:flex-wrap tw:justify-center tw:gap-2">
      <button v-for="key in ['news','files','week']" :key="key" class="btn sm" @click="example(key)">{{ labels[key] }}</button>
    </div>
    <div v-if="!pending" class="tw:flex tw:flex-wrap tw:justify-center tw:gap-2">
      <button v-if="!model.name" class="btn ghost sm" @click="model.templates">{{ labels.templates }}</button>
      <button class="btn ghost sm" @click="model.manual(preview, message)">{{ labels.manual }}</button>
      <button v-if="history.length" class="btn ghost sm" @click="restart">{{ labels.restart }}</button>
      <button v-if="cancellable" class="btn ghost sm" @click="model.close">{{ labels.cancel }}</button>
    </div>
  </section>
</template>
