<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps({ model: Object, close: Function });
const status = ref(null);
const token = ref('');
const message = ref('');
const error = ref('');
const pending = ref('');
const lifetime = new AbortController();
let timer;
let version = 0;

async function refresh() {
  clearTimeout(timer);
  const request = ++version;
  try {
    const next = await props.model.status(lifetime.signal);
    if (lifetime.signal.aborted || request !== version) return;
    status.value = next;
    error.value = '';
    if (next.connected && !next.paired) timer = setTimeout(refresh, 3000);
  } catch (e) {
    if (!lifetime.signal.aborted && request === version) error.value = e.message;
  }
}

async function run(action) {
  if (pending.value) return;
  clearTimeout(timer);
  version++;
  pending.value = action;
  error.value = '';
  message.value = '';
  try {
    if (action === 'connect') {
      const value = token.value.trim();
      token.value = '';
      if (value) await props.model.connect(value, lifetime.signal);
      await refresh();
    } else if (action === 'test') {
      await props.model.test(lifetime.signal);
      message.value = props.model.labels.testSent;
    } else {
      const removed = await props.model.remove(status.value?.paired, lifetime.signal);
      if (removed || !status.value?.paired) await refresh();
    }
  } catch (e) {
    if (!lifetime.signal.aborted) {
      error.value = e.message;
      if (status.value?.connected && !status.value?.paired) timer = setTimeout(refresh, 3000);
    }
  } finally { pending.value = ''; }
}

onMounted(refresh);
onBeforeUnmount(() => { clearTimeout(timer); lifetime.abort(); });
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <div class="mail-dlg">
      <p v-if="!status && !error" class="muted small" role="status">{{ model.labels.loading }}</p>
      <form v-if="status && !status.connected" class="form" @submit.prevent="run('connect')">
        <p class="muted small">{{ model.labels.description }}</p>
        <ol class="mail-steps"><li>{{ model.labels.instructionsBefore }}<a href="https://t.me/BotFather" target="_blank" rel="noopener">@BotFather</a>{{ model.labels.instructionsAfter }}</li><li>{{ model.labels.instructionsToken }}</li></ol>
        <label class="field"><span>{{ model.labels.token }}</span><input v-model="token" class="input" type="password" placeholder="123456789:AA…" autocomplete="off" required :disabled="!!pending"></label>
        <div class="inline"><button class="btn primary" type="submit" :disabled="!!pending">{{ pending ? model.labels.connecting : model.labels.connect }}</button></div>
      </form>
      <template v-else-if="status && !status.paired">
        <p class="small">{{ status.description }}</p>
        <div class="inline"><a class="btn primary" :href="status.link" target="_blank" rel="noopener">{{ model.labels.open }}</a></div>
        <small class="muted">{{ model.labels.linkHint }}</small>
        <div class="muted small" role="status">{{ model.labels.waiting }}</div>
        <div class="inline"><button class="btn sm" type="button" :disabled="!!pending" @click="run('remove')">{{ model.labels.replace }}</button></div>
      </template>
      <template v-else-if="status">
        <p class="small">{{ status.description }}</p>
        <div v-if="status.error" class="mail-err" role="alert">{{ status.error }}</div>
        <ul class="mail-steps"><li>{{ model.labels.notifications }}</li><li>{{ model.labels.requests }}</li></ul>
        <div class="inline tw:flex-wrap">
          <button class="btn sm" type="button" :disabled="!!pending" @click="run('test')">{{ model.labels.test }}</button>
          <button class="btn sm" type="button" :disabled="!!pending" @click="run('remove')">{{ model.labels.disconnect }}</button>
          <span class="muted small" role="status">{{ pending === 'test' ? model.labels.testing : message }}</span>
        </div>
      </template>
      <div v-if="error" class="mail-err" role="alert">{{ error }}</div>
    </div>
  </div>
  <footer class="modal-foot tw:shrink-0"><button class="btn" type="button" @click="close">{{ model.labels.close }}</button></footer>
</template>
