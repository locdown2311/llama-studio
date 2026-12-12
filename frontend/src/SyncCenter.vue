<script setup>
import { computed, ref, watch } from 'vue';
const props = defineProps({ model:Object, data:Object, busy:Boolean, act:Function });
const labels = computed(() => props.model.center);
const panel = ref(null);
const choices = ref([]);
const failure = ref('');
const notice = ref('');
const live = ref(null);
const progress = computed(() => live.value || props.data.progress);
const count = computed(() => props.data.pending.length + props.data.folders.reduce((n,f) => n + f.conflicts.length, 0));
const locked = computed(() => props.busy || !!progress.value);
watch(() => props.data.portablePrefix, () => { panel.value = null; failure.value = notice.value = ''; });
watch(() => props.busy, (busy, old, cleanup) => {
  live.value = null;
  if (!busy) return;
  let stopped = false, timer;
  async function poll() {
    try {
      const p = await props.model.progress();
      if (!stopped) live.value = p;
    } catch { /* the main request reports errors */ }
    if (!stopped) timer = setTimeout(poll, 750);
  }
  timer = setTimeout(poll, 400);
  cleanup(() => { stopped = true; clearTimeout(timer); });
});
function handleError(e) {
  const key = e.message === 'workspace_changed' ? 'stale' : e.message;
  failure.value = ['order','stale','streaming'].includes(key) ? labels.value[key] : labels.value.unavailable;
  if (key === 'stale') panel.value = null;
}
function open(request, title) {
  failure.value = notice.value = '';
  return props.act(async () => {
    try {
      const response = await props.model.inspect(request);
      const rows = request.op === 'preview' ? response.rows || [response] : [];
      choices.value = rows.map(() => '');
      panel.value = { request, response, rows, title };
    } catch (e) { handleError(e); }
  });
}
function apply() {
  const {request,response} = panel.value;
  failure.value = '';
  return props.act(async () => {
    try {
      if (await props.model.applyReview({ ...request, op:'apply', stamp:response.stamp, side:choices.value[0], choices:choices.value })) {
        panel.value = null;
        notice.value = labels.value.saved;
      }
    } catch(e) { handleError(e); }
  });
}
</script>

<template>
  <section class="tw:flex tw:flex-col tw:gap-3 tw:min-w-0" data-setting="sync-center">
    <div class="tw:flex tw:items-center tw:justify-between tw:gap-2 tw:flex-wrap">
      <h3>{{ labels.title }}</h3>
      <small class="muted">{{ labels.pending }} · {{ count }}</small>
    </div>
    <div v-if="progress" role="status" class="tw:flex tw:items-center tw:gap-3">
      <span>{{ labels[progress.phase] }}</span>
      <progress class="tw:min-w-0 tw:flex-1" :aria-label="labels[progress.phase]" :max="progress.total || 1" :value="progress.total ? progress.done : undefined" />
      <small v-if="progress.total">{{ progress.done }}/{{ progress.total }}</small>
    </div>
    <small v-else-if="busy" role="status">{{ labels.busy }}</small>
    <p v-if="data.syncFailed" class="err" role="alert">{{ labels.failed }}</p>
    <small v-if="Array.isArray(data.activeDevices)" class="muted">{{ labels.activity }} · {{ data.active || labels.idle }}</small>
    <p v-if="failure" class="err" role="alert">{{ failure }}</p>
    <small v-if="notice" role="status">{{ notice }}</small>
    <template v-if="!panel">
      <p v-if="data.pendingText" class="small" role="status" style="color:var(--err)">{{ data.pendingText }}</p>
      <div v-for="p in data.pending" :key="p.key" class="backup-now">
        <span class="tw:min-w-0 tw:wrap-anywhere">{{ p.title }}<small class="muted tw:block">{{ labels[p.reason] || labels.unavailable }}</small></span>
        <button v-if="p.reason === 'conflict'" class="btn sm" :disabled="locked" @click="open({kind:'chat',id:p.key,op:'preview'},p.title)">{{ labels.compare }}</button>
      </div>
      <h3>{{ model.labels.folders }}</h3>
      <p v-if="!data.hasFolder" class="muted small">{{ model.labels.folderHint }}</p>
      <div v-if="data.currentFolder" class="backup-now">
        <span class="tw:min-w-0 tw:wrap-anywhere">{{ data.currentFolder.path }}</span>
        <button type="button" class="btn primary" :disabled="locked" @click="act(() => model.folder(data.currentFolder, true))">{{ model.labels.addFolder }}</button>
      </div>
      <div v-for="f in data.folders" :key="f.id" class="tw:flex tw:flex-col tw:gap-2 tw:min-w-0">
        <div class="backup-now">
          <span class="tw:flex tw:flex-col tw:min-w-0 tw:wrap-anywhere"><b>{{ f.path }}</b>
            <small v-if="!f.conflicts.length" role="status" :style="{color:f.warning ? 'var(--err)' : 'var(--muted)'}">{{ f.summary }}</small>
            <small v-else style="color:var(--err)">{{ labels.conflict }}</small>
          </span>
          <button type="button" class="btn sm" :disabled="locked" @click="act(() => model.folder(f,false))">{{ model.labels.stopFolder }}</button>
          <button class="btn sm" :disabled="locked" @click="open({op:'history',id:f.id},f.path)">{{ labels.history }}</button>
        </div>
        <div v-for="name in f.conflicts" :key="name" class="backup-now">
          <span class="tw:min-w-0 tw:wrap-anywhere">{{ name }}</span>
          <button class="btn sm" :disabled="locked" @click="open({id:f.id,name,op:'preview'},name)">{{ labels.compare }}</button>
        </div>
      </div>
    </template>
    <div v-else class="tw:flex tw:flex-col tw:gap-3 tw:min-w-0">
      <div class="backup-now">
        <b class="tw:min-w-0 tw:wrap-anywhere">{{ panel.title }}</b>
        <button v-if="panel.request.rev" class="btn sm" :disabled="busy" @click="open({id:panel.request.id,op:'history'},labels.history)">{{ labels.back }}</button>
        <button class="btn sm" :disabled="busy" @click="panel = null; failure = ''">{{ labels.close }}</button>
      </div>
      <template v-if="panel.response.history">
        <small class="muted">{{ panel.response.history.length ? labels.select : labels.noVersions }}</small>
        <div class="tw:grid tw:gap-1 tw:max-h-64 tw:overflow-auto">
          <button v-for="[rev,time] in panel.response.history" :key="rev" class="btn tw:justify-between" :disabled="locked"
            @click="open({id:panel.request.id,op:'files',rev},rev.slice(0,8))">
            <code>{{ rev.slice(0,8) }}</code> {{ new Date(time * 1000).toLocaleString() }}
          </button>
        </div>
      </template>
      <template v-else-if="panel.response.files">
        <small v-if="!panel.response.files.length" class="muted">{{ labels.empty }}</small>
        <div class="tw:grid tw:gap-1 tw:max-h-64 tw:overflow-auto">
          <button v-for="name in panel.response.files" :key="name" class="btn tw:truncate" :disabled="locked" @click="open({...panel.request,op:'preview',name},name)">{{ name }}</button>
        </div>
      </template>
      <template v-else>
        <small class="muted">{{ labels.review }}</small>
        <div v-for="(row,i) in panel.rows" :key="i" class="tw:grid tw:gap-2 tw:grid-cols-1 tw:sm:grid-cols-2">
          <div v-for="side in ['pc','other']" :key="side" class="tw:flex tw:flex-col tw:min-w-0 tw:gap-2 tw:border tw:border-current/15 tw:rounded-lg tw:p-3">
            <strong>{{ side === 'pc' ? labels.pc : panel.request.rev ? labels.checkpoint : labels.cloud }}</strong>
            <template v-if="row[side]">
              <small class="muted">{{ row[side].hash.slice(0,12) }} {{ row[side].bytes != null ? ' · ' + row[side].bytes + ' B' : '' }}</small>
              <pre class="tw:whitespace-pre-wrap tw:wrap-anywhere tw:text-xs tw:max-h-52 tw:overflow-auto">{{ row[side].text ?? labels.binary }}</pre>
              <small v-if="row[side].truncated">{{ labels.truncated }}</small>
              <label v-if="!panel.request.rev || side === 'other'" class="tw:flex tw:items-center tw:gap-2 tw:mt-auto">
                <input v-model="choices[i]" type="radio" :name="'version-' + i" :value="side" :disabled="locked" />{{ labels.use }}
              </label>
            </template>
            <small v-else class="muted">{{ labels.missing }}</small>
          </div>
        </div>
        <button class="btn primary tw:self-start" :disabled="locked || !choices.length || choices.some(c => !c)" @click="apply">{{ panel.request.rev ? labels.restore : labels.apply }}</button>
      </template>
    </div>
  </section>
</template>
