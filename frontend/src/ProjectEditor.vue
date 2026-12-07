<script setup>
import { reactive, ref } from 'vue';
import ProjectKnowledge from './ProjectKnowledge.vue';

const props = defineProps({ model: { type: Object, required: true }, close: { type: Function, required: true } });
const project = reactive({ ...props.model.initial, kb: { ...props.model.initial.kb, paths: [...props.model.initial.kb.paths] } });
const busy = ref(false);
const id = props.model.id;

async function pick() {
  try {
    const choice = await props.model.browse(project.dir);
    if (choice) {
      project.dir = choice.path;
      if (!project.name.trim()) project.name = choice.name;
    }
  } catch (error) { props.model.error(error); }
}

async function run(action) {
  if (busy.value) return;
  busy.value = true;
  try { if (await action()) props.close(); }
  catch (error) { props.model.error(error); }
  finally { busy.value = false; }
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <form :id="id" class="form" @submit.prevent="run(() => model.save(project, close))">
      <div class="field">
        <label :for="id + '-name'">{{ model.labels.name }}</label>
        <input :id="id + '-name'" v-model="project.name" class="input" :placeholder="model.labels.nameExample">
      </div>
      <div class="field">
        <label :for="id + '-folder'">{{ model.labels.folder }}</label>
        <div class="tw:flex tw:gap-2">
          <input :id="id + '-folder'" v-model="project.dir" class="input mono tw:min-w-0" :placeholder="model.labels.folderExample">
          <button class="btn" type="button" @click="pick">{{ model.labels.browse }}</button>
        </div>
        <small>{{ model.labels.folderHint }}</small>
      </div>
      <div class="field">
        <label :for="id + '-instructions'">{{ model.labels.instructions }}</label>
        <textarea :id="id + '-instructions'" v-model="project.instructions" class="textarea" rows="5" :placeholder="model.labels.instructionsExample"></textarea>
      </div>
      <div class="field">
        <label :for="id + '-persona'">{{ model.labels.persona }}</label>
        <select :id="id + '-persona'" v-model="project.personaId" class="select">
          <option v-for="[value, label] in model.personas" :key="value" :value="value">{{ label }}</option>
        </select>
      </div>
      <ProjectKnowledge :project="project" :model="model.knowledge" />
    </form>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button v-if="model.remove" class="btn danger tw:mr-auto" type="button" :disabled="busy" @click="run(model.remove)">{{ model.labels.remove }}</button>
    <button class="btn" type="button" @click="close">{{ model.labels.cancel }}</button>
    <button class="btn primary" type="submit" :form="id" :disabled="busy">{{ model.labels.save }}</button>
  </footer>
</template>
