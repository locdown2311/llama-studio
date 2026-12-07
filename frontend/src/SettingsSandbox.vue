<script setup>
import { ref, useId } from 'vue';
import { useSettingsPane } from './useSettingsPane.js';

const props = defineProps({ model: { type: Object, required: true } });
const id = useId();
const packages = ref('');
const { data, error, busy, act } = useSettingsPane(() => props.model, (value, previous) => {
  if (!previous || previous.packages !== value.packages) packages.value = value.packages;
});

function set(patch) { return act(() => props.model.save(patch)); }
</script>

<template>
  <div class="backup-box">
    <div v-if="error" class="err" role="alert">{{ error }}</div>
    <div v-else-if="!data" class="muted" role="status">{{ model.labels.loading }}</div>
    <template v-if="data">
      <p v-if="!data.windows" class="muted">{{ model.labels.windows }}</p>
      <div v-else-if="!data.wsl" class="vid-warn">
        <span class="tw:contents" v-html="model.icons.alert"></span>
        <div><b>{{ model.labels.wslMissing }}</b> {{ model.labels.wslHelp }}<pre class="term">wsl --install --no-distribution</pre></div>
      </div>
      <template v-else>
        <div class="sb-state">
          <div class="sb-line"><span class="tw:contents" v-html="model.icons.check"></span>{{ data.wslText }}</div>
          <div class="sb-line"><span class="tw:contents" v-html="data.ready ? model.icons.check : model.icons.x"></span>{{ data.baseText }}</div>
        </div>
        <div v-if="data.job.running" class="sb-job" role="status"><span class="spin" v-html="model.icons.loading"></span>{{ data.job.step }}</div>
        <div v-else-if="data.jobError" class="err small" role="alert">{{ data.jobError }}</div>
        <div class="field" data-setting="sandbox-distro">
          <label :for="id + '-distro'">{{ model.labels.distro }}</label>
          <select :id="id + '-distro'" class="select" :value="data.distro" :disabled="busy" @change="set({ distro: $event.target.value })">
            <option v-for="distro in data.distros" :key="distro.id" :value="distro.id">{{ distro.name }}</option>
          </select>
          <small>{{ data.distroHint }}</small><small v-if="data.distroDiffers" class="err">{{ data.distroDiffers }}</small>
        </div>
        <div class="field" data-setting="sandbox-packages">
          <label :for="id + '-packages'">{{ model.labels.packages }}</label>
          <input :id="id + '-packages'" v-model="packages" class="input mono" :placeholder="data.packagesExample" :disabled="busy" @change="set({ packages })">
          <small>{{ data.packagesHint }}</small>
        </div>
        <div class="backup-now">
          <button class="btn" type="button" :class="{ primary: !data.ready }" :disabled="busy || data.job.running" @click="act(() => model.prepare(data.ready))">
            <span class="tw:contents" v-html="model.icons.download"></span>{{ data.ready ? model.labels.reprepare : model.labels.prepare }}
          </button>
        </div>
        <label class="tcard" data-setting="sandbox-enabled">
          <span class="tc-main"><span class="tc-title">{{ model.labels.enabled }}</span><span class="tc-desc">{{ model.labels.enabledHint }}</span></span>
          <span class="switch"><input type="checkbox" :checked="data.enabled" :disabled="busy || (!data.ready && !data.enabled)" @change="set({ enabled: $event.target.checked })"><span></span></span>
        </label>
        <label class="tcard" data-setting="sandbox-network">
          <span class="tc-main"><span class="tc-title">{{ model.labels.network }}</span><span class="tc-desc">{{ model.labels.networkHint }}</span></span>
          <span class="switch"><input type="checkbox" :checked="data.noNet" :disabled="busy" @change="set({ noNet: $event.target.checked })"><span></span></span>
        </label>
        <template v-if="data.folders.length">
          <div class="set-group-title">{{ model.labels.folders }}</div>
          <div class="backup-list">
            <div v-for="row in data.folders" :key="row.id" class="backup-row">
              <span class="tw:contents" v-html="model.icons.box"></span>
              <div class="br-main"><b>{{ row.folder || row.name }}</b><small class="muted">{{ row.detail }}</small></div>
              <template v-if="row.name">
                <button type="button" class="btn sm" :disabled="busy" @click="model.openPackages(row)"><span class="tw:contents" v-html="model.icons.download"></span>{{ model.labels.managePackages }}</button>
                <button type="button" class="btn sm" :disabled="busy" @click="act(() => model.remove(row))">{{ model.labels.remove }}</button>
              </template>
              <label class="switch" :title="model.labels.folderIsolation">
                <input type="checkbox" :disabled="busy || !row.folder" :checked="!row.off" :aria-label="model.labels.folderIsolation"
                  @change="set({ folder: row.folder, off: !$event.target.checked })"><span></span>
              </label>
            </div>
          </div>
        </template>
      </template>
    </template>
  </div>
</template>
