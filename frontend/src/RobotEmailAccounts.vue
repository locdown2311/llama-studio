<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';

const props = defineProps({ model: Object, close: Function });
const accounts = ref(props.model.initial);
const forms = reactive({ gmail: { address: '', password: '' }, imap: { address: '', host: '', port: 993, user: '', password: '' }, outlook: { address: '', clientId: props.model.clientId } });
const kind = ref('gmail');
const draft = computed(() => forms[kind.value]);
const pending = ref(false);
const removing = ref(false);
const error = ref('');
const code = ref(null);
const reports = reactive({});
const working = reactive(new Set());
const lifetime = new AbortController();
let timer;
let version = 0;

async function refresh() {
  const request = ++version;
  try {
    const value = await props.model.load(lifetime.signal);
    if (request === version && !lifetime.signal.aborted) {
      accounts.value = value;
      props.model.hydrate(value);
    }
  } catch (e) { if (!lifetime.signal.aborted) error.value = e.message; }
}

function update(result) {
  ++version;
  accounts.value = result;
  props.model.changed(result);
}

function select(next) {
  if (pending.value || next === kind.value) return;
  if ('password' in draft.value) draft.value.password = '';
  error.value = '';
  kind.value = next;
}

function waitForOutlook(flow) {
  const delay = Math.max(3, flow.interval || 5) * 1000;
  const poll = async () => {
    try {
      const status = await props.model.poll(flow.flow, lifetime.signal);
      if (lifetime.signal.aborted) return;
      if (status.status !== 'ok') { timer = setTimeout(poll, delay); return; }
      update(status.accounts);
      props.model.announce(true);
    } catch (e) {
      if (!lifetime.signal.aborted) error.value = e.message;
    }
    code.value = null;
    pending.value = false;
  };
  timer = setTimeout(poll, delay);
}

async function add() {
  if (pending.value || removing.value) return;
  const mode = kind.value;
  const fields = { ...draft.value };
  if ('password' in draft.value) draft.value.password = '';
  pending.value = true;
  error.value = '';
  try {
    if (mode === 'outlook') {
      const flow = await props.model.begin(fields, lifetime.signal);
      if (lifetime.signal.aborted) return;
      code.value = { ...flow, instructions: props.model.labels.codeHint(fields.address) };
      waitForOutlook(flow);
      return;
    }
    const result = await props.model.add(mode, fields, lifetime.signal);
    if (lifetime.signal.aborted) return;
    update(result);
    if (mode === 'gmail') forms.gmail.address = '';
    props.model.announce(false);
  } catch (e) { if (!lifetime.signal.aborted) error.value = e.message; }
  finally { if (!code.value) pending.value = false; }
}

async function runAccount(account, action) {
  if (working.has(account.id) || pending.value || removing.value) return;
  if (action === 'remove') removing.value = true;
  working.add(account.id);
  try {
    if (action === 'test') {
      reports[account.id] = { text: props.model.labels.testing };
      reports[account.id] = { text: await props.model.test(account.id, lifetime.signal) };
    } else {
      const result = await props.model.remove(account, lifetime.signal);
      if (result && !lifetime.signal.aborted) update(result);
    }
  } catch (e) { if (!lifetime.signal.aborted) reports[account.id] = { text: e.message, error: true }; }
  finally { working.delete(account.id); if (action === 'remove') removing.value = false; }
}

onMounted(refresh);
onBeforeUnmount(() => { clearTimeout(timer); lifetime.abort(); });
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <div class="mail-dlg">
      <p class="muted small">{{ model.labels.description }}</p>
      <div class="mail-accs">
        <p v-if="!accounts.length" class="muted small">{{ model.labels.empty }}</p>
        <div v-for="entry in accounts" :key="entry.id" class="mail-acc tw:flex-wrap">
          <span class="mail-kind">{{ model.providerNames[entry.kind] || 'IMAP' }}</span><b class="tw:break-all">{{ entry.address }}</b>
          <span class="muted small" :class="{ err: reports[entry.id]?.error }" role="status">{{ reports[entry.id]?.text }}</span><span class="spacer"></span>
          <button type="button" class="btn sm" :disabled="pending || removing || working.has(entry.id)" @click="runAccount(entry, 'test')">{{ model.labels.test }}</button>
          <button type="button" class="icon-btn sm" :aria-label="model.labels.remove" :title="model.labels.remove" :disabled="pending || removing || working.has(entry.id)" @click="runAccount(entry, 'remove')" v-html="model.icons.remove"></button>
        </div>
      </div>
      <div class="cv-sec-label">{{ model.labels.add }}</div>
      <div class="seg tw:flex-wrap" role="group" :aria-label="model.labels.add">
        <button v-for="[value, title] in model.providers" :key="value" type="button" :class="{ on: value === kind }" :aria-pressed="value === kind" :disabled="pending" @click="select(value)">{{ title }}</button>
      </div>
      <form class="form" @submit.prevent="add">
        <label class="field"><span>{{ model.labels.address }}</span><input v-model="draft.address" class="input" type="email" :placeholder="model.addressExamples[kind]" autocomplete="off" :disabled="pending" required></label>
        <template v-if="kind === 'imap'">
          <div class="inline tw:flex-wrap">
            <label class="field tw:flex-1"><span>{{ model.labels.host }}</span><input v-model="draft.host" class="input" placeholder="imap.provedor.com" :disabled="pending" required></label>
            <label class="field tw:max-w-[100px]"><span>{{ model.labels.port }}</span><input v-model="draft.port" class="input" type="number" min="1" max="65535" :disabled="pending"></label>
          </div>
          <label class="field"><span>{{ model.labels.user }}</span><input v-model="draft.user" class="input" :placeholder="model.labels.userHint" autocomplete="off" :disabled="pending"></label>
        </template>
        <label v-if="kind !== 'outlook'" class="field"><span>{{ kind === 'gmail' ? model.labels.appPassword : model.labels.password }}</span><input v-model="draft.password" class="input" type="password" autocomplete="new-password" :disabled="pending" required></label>
        <ol v-if="kind === 'gmail'" class="mail-steps"><li v-for="(step, index) in model.gmailSteps" :key="index"><template v-for="(part, j) in step" :key="j"><a v-if="part.href" :href="part.href" target="_blank" rel="noopener">{{ part.text }}</a><template v-else>{{ part }}</template></template></li></ol>
        <template v-if="kind === 'outlook'">
          <label class="field"><span>{{ model.labels.client }}</span><input v-model="draft.clientId" class="input" placeholder="00000000-0000-0000-0000-000000000000" autocomplete="off" :disabled="pending" required></label>
          <details class="mail-how"><summary>{{ model.labels.clientHelp }}</summary>
            <ol class="mail-steps"><li v-for="(step, index) in model.outlookSteps" :key="index"><template v-for="(part, j) in step" :key="j"><a v-if="part.href" :href="part.href" target="_blank" rel="noopener">{{ part.text }}</a><template v-else>{{ part }}</template></template></li></ol>
            <small class="muted">{{ model.labels.outlookHelp }}</small>
          </details>
          <small class="muted">{{ model.labels.outlookSecurity }}</small>
          <div v-if="code" class="mail-code">
            <div class="small">{{ code.instructions }}</div>
            <div class="mail-code-row tw:flex-wrap"><code class="mail-code-big">{{ code.code }}</code>
              <button class="btn sm" type="button" @click="model.copy(code.code)">{{ model.labels.copy }}</button>
              <a class="btn sm primary" :href="code.url" target="_blank" rel="noopener" @click="model.copy(code.code)">{{ model.labels.open(code.url) }}</a>
            </div>
            <div class="muted small" role="status">{{ model.labels.waiting }}</div>
          </div>
        </template>
        <div v-if="error" class="mail-err" role="alert">{{ error }}</div>
        <div class="inline"><button class="btn primary" type="submit" :disabled="pending || removing">{{ pending ? model.labels.connecting : kind === 'outlook' ? model.labels.microsoft : model.labels.connect }}</button></div>
      </form>
    </div>
  </div>
  <footer class="modal-foot tw:shrink-0"><button type="button" class="btn" @click="close">{{ model.labels.close }}</button></footer>
</template>
