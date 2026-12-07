<script setup>
import { reactive, ref, useId, watch } from 'vue';

const props = defineProps({ model: { type: Object, required: true } });
const id = useId();
const result = ref(null);
const busy = ref(false);
const error = ref('');
const draft = reactive({ folder: '', keep: 10, everyHours: 0, includeKeys: false });

function loadDraft() {
  if (result.value) Object.assign(draft, result.value.settings);
}

async function refresh() {
  error.value = '';
  try { result.value = await props.model.load(); }
  catch (e) { error.value = e.message; }
  loadDraft();
}

async function run(action) {
  if (busy.value) return;
  busy.value = true;
  try { await action(); await refresh(); }
  catch (e) { props.model.error(e); loadDraft(); }
  finally { busy.value = false; }
}

function save(patch) { return run(() => props.model.save(patch)); }

async function browse() {
  try {
    const folder = await props.model.browse(draft.folder);
    if (folder) save({ folder });
  } catch (e) { props.model.error(e); }
}

watch(() => props.model, refresh, { immediate: true });
</script>

<template>
  <div class="backup-box">
    <div v-if="error" class="err" role="alert">{{ error }}</div>
    <div v-else-if="!result" class="muted" role="status">{{ model.labels.loading }}</div>
    <template v-if="result">
      <div class="field" data-setting="backup-folder">
        <label :for="id + '-folder'">{{ model.labels.folder }}</label>
        <div class="tw:flex tw:gap-2">
          <input :id="id + '-folder'" v-model="draft.folder" class="input mono tw:min-w-0" :disabled="busy"
            :placeholder="result.detected[0] || model.labels.folderPlaceholder" @change="save({ folder: draft.folder.trim() })">
          <button class="btn" type="button" :disabled="busy" @click="browse">{{ model.labels.browse }}</button>
        </div>
        <small>{{ model.labels.folderHint }}</small>
        <button v-if="result.detected[0] && result.detected[0] !== result.settings.folder" class="btn sm tw:self-start" type="button" :disabled="busy"
          @click="save({ folder: result.detected[0] })">
          <span class="tw:contents" v-html="model.icons.drive"></span>{{ model.labels.drive(result.detected[0]) }}
        </button>
      </div>
      <div class="row">
        <div class="field" data-setting="backup-every">
          <label :for="id + '-every'">{{ model.labels.every }}</label>
          <select :id="id + '-every'" v-model="draft.everyHours" class="select" :disabled="busy" @change="save({ everyHours: Number(draft.everyHours) })">
            <option v-for="[value, label] in model.intervals" :key="value" :value="value">{{ label }}</option>
          </select>
        </div>
        <div class="field" data-setting="backup-keep">
          <label :for="id + '-keep'">{{ model.labels.keep }}</label>
          <input :id="id + '-keep'" v-model="draft.keep" class="input tw:max-w-[90px]" inputmode="numeric" :disabled="busy"
            @change="save({ keep: Number(draft.keep) || 10 })">
        </div>
      </div>
      <label class="tcard" data-setting="backup-keys">
        <span class="tc-main"><span class="tc-title">{{ model.labels.keys }}</span><span class="tc-desc">{{ model.labels.keysHint }}</span></span>
        <span class="switch"><input v-model="draft.includeKeys" type="checkbox" :disabled="busy" @change="save({ includeKeys: draft.includeKeys })"><span></span></span>
      </label>
      <div class="backup-now">
        <button class="btn primary" type="button" :disabled="!result.settings.folder || busy" @click="run(model.create)">
          <span class="tw:contents" v-html="model.icons.backup"></span>{{ model.labels.create }}
        </button>
        <small class="muted">{{ result.last }}</small>
        <small v-if="result.settings.lastError" class="err">{{ result.settings.lastError }}</small>
      </div>
      <template v-if="result.backups.length">
        <div class="set-group-title">{{ model.labels.list }}</div>
        <div class="backup-list">
          <div v-for="backup in result.backups" :key="backup.file" class="backup-row">
            <span class="tw:contents" v-html="model.icons.backup"></span>
            <div class="br-main"><b>{{ backup.file }}</b><small class="muted">{{ backup.detail }}</small></div>
            <button type="button" class="btn sm" :disabled="busy" @click="run(() => model.restore(backup.file))">{{ model.labels.restore }}</button>
          </div>
        </div>
      </template>
    </template>
  </div>
</template>
