<script setup>
import { reactive, ref } from 'vue';
import ModelArguments from './ModelArguments.vue';
import ModelRange from './ModelRange.vue';

const props = defineProps({ model: Object, close: Function });
const draft = reactive({ ...props.model.initial });
const busy = ref(false);
const id = props.model.id;

async function browse() {
  try {
    const file = await props.model.browse(draft.model);
    if (!file) return;
    draft.model = file.path;
    if (!draft.name.trim()) draft.name = file.name;
  } catch (error) { props.model.error(error); }
}

async function save() {
  if (busy.value) return;
  busy.value = true;
  try { if (await props.model.save(draft, props.close)) props.close(); }
  catch (error) { props.model.error(error); }
  finally { busy.value = false; }
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <form :id="id" class="form" @submit.prevent="save">
      <div class="field">
        <label :for="id + '-name'">{{ model.labels.name }}</label>
        <input :id="id + '-name'" v-model="draft.name" class="input" :placeholder="model.labels.nameExample">
      </div>
      <div class="field">
        <label :for="id + '-file'">{{ model.labels.file }}</label>
        <div class="tw:flex tw:gap-2">
          <input :id="id + '-file'" v-model="draft.model" class="input mono tw:min-w-0" :placeholder="model.labels.fileExample">
          <button class="btn" type="button" @click="browse">{{ model.labels.browse }}</button>
        </div>
      </div>
      <div class="row sld-row">
        <div v-for="field in model.ranges" :key="field.key" class="field">
          <label :for="`${id}-${field.key}`">{{ field.title }}</label>
          <ModelRange :id="`${id}-${field.key}`" v-model="draft[field.key]" :config="field" :labels="model.arguments.labels" />
          <small>{{ field.hint }}</small>
        </div>
      </div>
      <ModelArguments :id="id + '-args'" v-model="draft.extraArgs" :model="model.arguments" />
    </form>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button class="btn" type="button" @click="close">{{ model.labels.cancel }}</button>
    <button class="btn primary" type="submit" :form="id" :disabled="busy">{{ model.labels.save }}</button>
  </footer>
</template>
