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
let thread = '';

function stop() {
  pending.value?.abort();
  pending.value = null;
}
onBeforeUnmount(stop);

function restart() {
  stop();
  thread = message.value = error.value = question.value = '';
  preview.value = null;
  accepted.value = false;
  input.value.focus();
}

function example(key) {
  message.value = props.labels[key + 'Text'];
  input.value.focus();
}

async function generate() {
  if (pending.value || !message.value.trim()) return;
  error.value = '';
  accepted.value = false;
  const controller = new AbortController();
  pending.value = controller;
  const request = thread + message.value.trim();
  try {
    const answer = await props.model.plan(request, preview.value, controller.signal);
    if (controller.signal.aborted) return;
    question.value = answer.question || '';
    thread = question.value ? request + '\n' + question.value + '\n' : '';
    if (!question.value) preview.value = answer;
    message.value = '';
    await nextTick();
    if (question.value) input.value.focus();
    else input.value.closest('.bot-designer').querySelector('.robot-preview')?.scrollIntoView({ block: 'nearest' });
  } catch (e) {
    if (!controller.signal.aborted) error.value = e.message;
  } finally {
    if (pending.value === controller) pending.value = null;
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
      <span class="robot-symbol" aria-hidden="true" v-html="icons.bot"></span>
      <h2>{{ model.name || labels.title }}</h2>
    </div>
    <article v-if="preview && !question" class="robot-preview">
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
    <p v-if="question" role="status" class="robot-question">{{ question }}</p>
    <form class="robot-compose" @submit.prevent="generate">
      <textarea ref="input" v-model="message" rows="3" maxlength="6000" :readonly="!!pending"
        :placeholder="question ? labels.answer : model.name || preview ? labels.change : labels.hint" :aria-label="question || labels.hint"
        @input="accepted = false" @keydown.enter.exact="!$event.isComposing && ($event.preventDefault(), generate())"></textarea>
      <div class="tw:flex tw:items-center tw:justify-between tw:gap-2 tw:flex-wrap">
        <small class="muted tw:truncate">{{ model.provider }} · {{ labels.privacy }}</small>
        <button v-if="pending" class="btn" type="button" @click="stop">{{ labels.stop }}</button>
        <button v-else type="submit" class="btn primary" :disabled="!message.trim()">{{ preview ? labels.refine : labels.plan }}<span v-html="icons.send"></span></button>
      </div>
    </form>
    <div v-if="pending" class="muted tw:text-center" role="status">{{ labels.busy }}</div>
    <div v-if="error" role="alert">{{ error }}</div>
    <div v-if="!model.name && !preview && !question && !pending" class="robot-examples tw:flex tw:flex-wrap tw:justify-center tw:gap-2">
      <button v-for="key in ['news','files','week']" :key="key" class="btn sm" @click="example(key)">{{ labels[key] }}</button>
    </div>
    <div class="tw:flex tw:flex-wrap tw:justify-center tw:gap-2">
      <button v-if="!model.name" class="btn ghost sm" :disabled="!!pending" @click="model.templates">{{ labels.templates }}</button>
      <button class="btn ghost sm" :disabled="!!pending" @click="model.manual(preview, message)">{{ labels.manual }}</button>
      <button v-if="(question || preview || error) && !pending" class="btn ghost sm" @click="restart">{{ labels.restart }}</button>
      <button v-if="cancellable" class="btn ghost sm" @click="model.close">{{ labels.cancel }}</button>
    </div>
  </section>
</template>
