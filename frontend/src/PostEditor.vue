<script setup>
import { reactive, ref } from 'vue';

const props = defineProps({ model: { type: Object, required: true }, close: { type: Function, required: true } });
const draft = reactive({ ...props.model.initial });
const image = ref('');
const busy = ref(false);
const id = props.model.id;
let imageRequest = 0;

async function previewImage() {
  const request = ++imageRequest;
  image.value = '';
  const preview = await props.model.preview(draft.image.trim());
  if (request === imageRequest) image.value = preview;
}

async function browse() {
  const path = await props.model.browse(draft.image);
  if (!path) return;
  draft.image = path;
  previewImage();
}

function useAnswer() {
  draft.caption = props.model.lastAnswer;
  if (draft.status === 'ideia') draft.status = 'rascunho';
}

async function persist(openChat = false) {
  if (busy.value) return;
  busy.value = true;
  try {
    if (!await props.model.save(draft)) return;
    props.close();
    if (openChat) props.model.openChat();
  } finally { busy.value = false; }
}

async function remove() {
  if (busy.value) return;
  busy.value = true;
  try { if (await props.model.remove()) props.close(); }
  finally { busy.value = false; }
}

previewImage();
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <form :id="id" class="form" @submit.prevent="persist()">
      <div class="row">
        <div class="field">
          <label :for="id + '-title'">{{ model.labels.title }}</label>
          <input :id="id + '-title'" v-model="draft.title" class="input" :placeholder="model.labels.titleExample">
        </div>
        <div class="field">
          <label :for="id + '-day'">{{ model.labels.day }}</label>
          <input :id="id + '-day'" v-model="draft.date" class="input" type="date">
        </div>
        <div class="field">
          <label :for="id + '-status'">{{ model.labels.status }}</label>
          <select :id="id + '-status'" v-model="draft.status" class="select">
            <option v-for="[value, label] in model.statuses" :key="value" :value="value">{{ label }}</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label :for="id + '-caption'">{{ model.labels.caption }}</label>
        <textarea :id="id + '-caption'" v-model="draft.caption" rows="6" class="textarea" :placeholder="model.labels.caption"></textarea>
        <div v-if="model.lastAnswer" class="tw:mt-1.5">
          <button type="button" class="btn sm" @click="useAnswer"><span class="tw:contents" v-html="model.icons.download"></span>{{ model.labels.useAnswer }}</button>
        </div>
      </div>
      <div class="field">
        <label :for="id + '-tags'">{{ model.labels.tags }}</label>
        <input :id="id + '-tags'" v-model="draft.hashtags" class="input" placeholder="#hashtags">
      </div>
      <div class="field">
        <label :for="id + '-image'">{{ model.labels.image }}</label>
        <div class="tw:flex tw:gap-2">
          <input :id="id + '-image'" v-model="draft.image" class="input mono tw:min-w-0" :placeholder="model.labels.imageExample" @change="previewImage">
          <button class="btn" type="button" @click="browse">{{ model.labels.browse }}</button>
        </div>
        <div class="cal-thumb"><img v-if="image" :src="image" :alt="model.labels.image"></div>
      </div>
      <label class="tcard">
        <span class="tc-main"><span class="tc-title">{{ model.labels.good }}</span><span class="tc-desc">{{ model.labels.goodHint }}</span></span>
        <span class="switch"><input v-model="draft.good" type="checkbox"><span></span></span>
      </label>
    </form>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button v-if="model.remove" class="btn danger tw:mr-auto" type="button" :disabled="busy" @click="remove">{{ model.labels.remove }}</button>
    <button class="btn" type="button" :disabled="busy" @click="persist(true)"><span class="tw:contents" v-html="model.icons.chat"></span>{{ model.labels.chat }}</button>
    <button class="btn" type="button" @click="close">{{ model.labels.cancel }}</button>
    <button class="btn primary" type="submit" :form="id" :disabled="busy">{{ model.labels.save }}</button>
  </footer>
</template>
