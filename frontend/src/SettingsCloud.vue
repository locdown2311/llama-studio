<script setup>
import { reactive, useId } from 'vue';
import { useSettingsPane } from './useSettingsPane.js';

const props = defineProps({ model: { type: Object, required: true } });
const id = useId();
const draft = reactive({ url: '', email: '', password: '', device: '', code: '' });
const { data, error, busy, act } = useSettingsPane(() => props.model, (value, previous) => {
  if (!previous || previous.linked !== value.linked) {
    Object.assign(draft, { url: value.url || '', email: value.email || '', device: value.device || '', password: '', code: '' });
  }
});
</script>

<template>
  <div class="backup-box">
    <div v-if="error" class="err" role="alert">{{ error }}</div>
    <div v-else-if="!data" class="muted" role="status">{{ model.labels.loading }}</div>
    <form v-if="data && !data.linked" class="form" @submit.prevent="act(() => model.link(draft))">
      <div class="field" data-setting="cloud-url">
        <label :for="id + '-url'">{{ model.labels.url }}</label>
        <input :id="id + '-url'" v-model="draft.url" class="input mono" placeholder="https://studio.seudominio.com">
        <small>{{ model.labels.urlHint }}</small>
      </div>
      <div class="row">
        <div class="field" data-setting="cloud-email">
          <label :for="id + '-email'">{{ model.labels.email }}</label>
          <input :id="id + '-email'" v-model="draft.email" class="input" type="email" autocomplete="email">
        </div>
        <div class="field" data-setting="cloud-password">
          <label :for="id + '-password'">{{ model.labels.password }}</label>
          <input :id="id + '-password'" v-model="draft.password" class="input" type="password" autocomplete="current-password">
          <small>{{ model.labels.passwordHint }}</small>
        </div>
      </div>
      <div class="row">
        <div class="field" data-setting="cloud-device">
          <label :for="id + '-device'">{{ model.labels.device }}</label>
          <input :id="id + '-device'" v-model="draft.device" class="input" :placeholder="model.labels.device">
        </div>
        <div class="field" data-setting="cloud-code">
          <label :for="id + '-code'">{{ model.labels.code }}</label>
          <input :id="id + '-code'" v-model="draft.code" class="input mono" inputmode="numeric" autocomplete="one-time-code" :placeholder="model.labels.codePlaceholder">
          <small>{{ model.labels.codeHint }}</small>
        </div>
      </div>
      <div class="backup-now">
        <button class="btn primary" type="submit" :disabled="busy"><span class="tw:contents" v-html="model.icons.cloud"></span>{{ busy ? model.labels.linking : model.labels.link }}</button>
      </div>
    </form>
    <template v-else-if="data">
      <div class="field">
        <label>{{ model.labels.account }}</label>
        <div><b>{{ data.email || '-' }}</b><span class="muted"> · {{ data.url }}</span></div>
        <small>{{ data.deviceText }}</small>
      </div>
      <label class="tcard" data-setting="cloud-enabled">
        <span class="tc-main"><span class="tc-title">{{ model.labels.enabled }}</span><span class="tc-desc">{{ model.labels.enabledHint }}</span></span>
        <span class="switch"><input type="checkbox" :checked="data.enabled" :disabled="busy" @change="act(() => model.enable($event.target.checked))"><span></span></span>
      </label>
      <div class="backup-now">
        <span :style="{ color: data.connected ? 'var(--ok)' : data.error ? 'var(--err)' : 'var(--muted)' }">{{ data.status }}</span>
        <small v-if="data.requestsText" class="muted">{{ data.requestsText }}</small>
      </div>
      <div class="backup-now">
        <button type="button" class="btn" :disabled="busy" @click="act(model.sync)"><span class="tw:contents" v-html="model.icons.sync"></span>{{ model.labels.sync }}</button>
        <button type="button" class="btn" :disabled="busy" @click="act(model.pushApis)"><span class="tw:contents" v-html="model.icons.cloud"></span>{{ model.labels.pushApis }}</button>
        <button type="button" class="btn" :disabled="busy" @click="act(model.unlink)">{{ model.labels.unlink }}</button>
        <small v-if="data.syncText" class="muted">{{ data.syncText }}</small>
      </div>
      <p v-if="data.pendingText" class="small" role="status" style="color:var(--err)">{{ data.pendingText }}</p>
      <section class="tw:flex tw:flex-col tw:gap-3 tw:min-w-0" data-setting="cloud-folders">
        <h3>{{ model.labels.folders }}</h3>
        <p v-if="!data.hasFolder" class="muted small">{{ model.labels.folderHint }}</p>
        <div v-if="data.currentFolder" class="backup-now">
          <span class="tw:min-w-0 tw:wrap-anywhere">{{ data.currentFolder.path }}</span>
          <button type="button" class="btn primary" :disabled="busy" @click="act(() => model.folder(data.currentFolder, true))">{{ model.labels.addFolder }}</button>
        </div>
        <div v-for="item in data.folders" :key="item.id" class="backup-now">
          <div class="tw:flex tw:flex-col tw:min-w-0 tw:wrap-anywhere">
            <b>{{ item.path }}</b>
            <small role="status" :style="{ color: item.warning ? 'var(--err)' : 'var(--muted)' }">{{ item.summary }}</small>
          </div>
          <button type="button" class="btn" :disabled="busy" @click="act(() => model.folder(item, false))">{{ model.labels.stopFolder }}</button>
        </div>
      </section>
    </template>
  </div>
</template>
