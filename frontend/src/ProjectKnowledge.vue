<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue';

const props = defineProps({ model: { type: Object, required: true }, project: { type: Object, required: true } });
const id = 'knowledge-' + useId();
const link = ref('');
const linkInput = ref(null);
const editingLink = ref(false);
const status = ref(null);
let request = 0;
let timer;

async function index(quiet = false, force = false) {
  if (!props.model.index) return;
  clearTimeout(timer);
  const id = ++request;
  status.value = { text: quiet ? props.model.labels.checking : props.model.labels.indexing };
  try {
    const result = await props.model.index(props.project, force);
    if (id !== request) return;
    status.value = result;
    if (result.poll && props.project.kb.on) timer = setTimeout(() => index(true), 15000);
  } catch (error) { if (id === request) status.value = { text: error.message }; }
}

function toggle(event) {
  props.project.kb.on = event.target.checked;
  if (props.project.kb.on) index(true);
  else { clearTimeout(timer); request++; status.value = null; }
}

async function pick() {
  try {
    const path = await props.model.pick(props.project);
    if (path && !props.project.kb.paths.includes(path)) props.project.kb.paths.push(path);
  } catch (error) { props.model.error(error); }
}

async function showLink() {
  editingLink.value = true;
  await nextTick();
  linkInput.value?.focus();
}

function addLink() {
  const value = link.value.trim();
  if (!/^https?:\/\/\S+\.\S+/i.test(value)) { props.model.invalid(); return; }
  if (!props.project.kb.paths.includes(value)) props.project.kb.paths.push(value);
  link.value = '';
  editingLink.value = false;
  index();
}

onMounted(() => { if (props.project.kb.on) index(true); });
onBeforeUnmount(() => { clearTimeout(timer); request++; });
</script>

<template>
  <fieldset class="field tw:min-w-0">
    <legend>{{ model.labels.title }}</legend>
    <div class="kb-ed">
      <label class="kb-on"><input type="checkbox" :checked="project.kb.on" @change="toggle"><span>{{ model.labels.enable }}</span></label>
      <small class="muted">{{ model.labels.hint }}</small>
      <template v-if="project.kb.on">
        <label class="kb-src"><input v-model="project.kb.dir" type="checkbox"><span>{{ model.labels.projectFolder }}</span></label>
        <div v-for="path in project.kb.paths" :key="path" class="kb-src">
          <span class="tw:contents" v-html="/^https?:\/\//i.test(path) ? model.icons.web : model.icons.file"></span><span class="mono" :title="path">{{ path }}</span>
          <button class="icon-btn sm" type="button" :title="model.labels.remove" :aria-label="model.labels.remove"
            @click="project.kb.paths = project.kb.paths.filter((entry) => entry !== path)" v-html="model.icons.remove"></button>
        </div>
        <div class="kb-actions">
          <button class="btn sm" type="button" @click="pick"><span class="tw:contents" v-html="model.icons.add"></span>{{ model.labels.pick }}</button>
          <button class="btn sm" type="button" @click="showLink"><span class="tw:contents" v-html="model.icons.web"></span>{{ model.labels.link }}</button>
          <button v-if="model.index" class="btn sm" type="button" @click="index(false, true)"><span class="tw:contents" v-html="model.icons.refresh"></span>{{ model.labels.index }}</button>
        </div>
        <div v-if="editingLink" class="kb-link">
          <input :id="id" ref="linkInput" v-model="link" class="input" :aria-label="model.labels.link" :placeholder="model.labels.linkExample" @keydown.enter.prevent="addLink">
          <button class="btn sm primary" type="button" @click="addLink">{{ model.labels.add }}</button>
        </div>
        <div v-if="status" class="kb-info muted small" role="status">
          {{ status.text }}
          <div v-for="item in status.links" :key="item.url" class="kb-web" :class="{ err: item.error }">
            <span class="tw:contents" v-html="item.icon"></span><span>{{ item.text }}</span>
          </div>
        </div>
      </template>
    </div>
  </fieldset>
</template>
