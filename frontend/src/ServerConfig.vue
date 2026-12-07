<script setup>
import { ref, watch } from 'vue';
import { useBusyAction } from './messages/useBusyAction.js';

const props = defineProps({ fields: Object, labels: Object, check: String, actions: Object });
const draft = ref({ ...props.fields });
watch(() => props.fields, (fields) => { draft.value = { ...fields }; });
const { busy, act } = useBusyAction();

async function browse() {
  const path = await props.actions.browse(draft.value.exe);
  if (path) draft.value.exe = path;
}
</script>

<template>
  <form id="srv-form" class="form card-form" @submit.prevent="act('save', () => actions.save(draft))">
    <div class="form-sec">{{ labels.title }}<small>{{ labels.help }}</small></div>
    <div class="row">
      <div class="field"><label for="srv-bind">{{ labels.host }}</label><input id="srv-bind" v-model="draft.host" class="input mono"></div>
      <div class="field"><label for="srv-port">{{ labels.port }}</label><input id="srv-port" v-model="draft.port" class="input mono" inputmode="numeric"></div>
      <div class="field"><label for="srv-hip">{{ labels.hip }}</label><input id="srv-hip" v-model="draft.hip" class="input mono" :placeholder="labels.hipPlaceholder"><small>{{ labels.hipHelp }}</small></div>
    </div>
    <label class="opt tw:py-0.5">
      <input v-model="draft.auto" type="checkbox">
      <span class="check" aria-hidden="true" :style="{ background: draft.auto ? 'var(--accent)' : '' }" v-html="check"></span>
      <span class="opt-main"><span class="opt-title">{{ labels.auto }}</span></span>
    </label>
    <details class="adv">
      <summary>{{ labels.advanced }}</summary>
      <div class="field">
        <label for="srv-exe">{{ labels.exe }}</label>
        <div class="inline">
          <input id="srv-exe" v-model="draft.exe" class="input mono">
          <button type="button" class="btn" :disabled="busy.has('browse')" @click="act('browse', browse)">{{ labels.browse }}</button>
        </div>
        <small>{{ labels.exeHelp }}</small>
      </div>
    </details>
    <div class="form-foot"><button type="submit" class="btn primary" :disabled="busy.has('save')">{{ labels.save }}</button></div>
  </form>
</template>
