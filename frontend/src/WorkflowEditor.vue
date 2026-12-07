<script setup>
import { ref } from 'vue';

const props = defineProps({ model: { type: Object, required: true }, close: { type: Function, required: true } });
const name = ref(props.model.name);
const text = ref(props.model.text);
const busy = ref(false);
const id = props.model.id;

async function submit() {
  if (busy.value) return;
  busy.value = true;
  try { if (await props.model.save(name.value.trim(), text.value)) props.close(); }
  finally { busy.value = false; }
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <form :id="id" class="form" @submit.prevent="submit">
      <div class="field">
        <label :for="id + '-name'">{{ model.labels.name }}</label>
        <input :id="id + '-name'" v-model="name" class="input" placeholder="meu-workflow">
      </div>
      <div class="field">
        <label :for="id + '-file'">{{ model.labels.file }}</label>
        <textarea :id="id + '-file'" v-model="text" class="textarea mono" rows="16" spellcheck="false"></textarea>
      </div>
    </form>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button class="btn" type="button" @click="close">{{ model.labels.close }}</button>
    <button class="btn primary" type="submit" :form="id" :disabled="busy">{{ model.labels.save }}</button>
  </footer>
</template>
