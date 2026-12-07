<script setup>
import { reactive } from 'vue';

const props = defineProps({ model: { type: Object, required: true }, close: { type: Function, required: true } });
const draft = reactive({ ...props.model.initial });
const id = props.model.id;

function submit() {
  if (props.model.save(draft)) props.close();
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <form :id="id" class="form" @submit.prevent="submit">
      <div class="row">
        <div class="field">
          <label :for="id + '-name'">{{ model.labels.name }}</label>
          <input :id="id + '-name'" v-model="draft.name" class="input" :placeholder="model.labels.nameExample">
        </div>
        <div class="field">
          <label :id="id + '-color'">{{ model.labels.color }}</label>
          <div class="swatches" role="group" :aria-labelledby="id + '-color'">
            <button v-for="color in model.colors" :key="color" type="button" class="swatch" :class="{ on: draft.color === color }"
              :aria-label="`${model.labels.color} ${color}`" :aria-pressed="draft.color === color" :style="{ background: color }"
              @click="draft.color = color"></button>
          </div>
        </div>
      </div>
      <div class="field">
        <label :for="id + '-prompt'">{{ model.labels.prompt }}</label>
        <textarea :id="id + '-prompt'" v-model="draft.prompt" class="textarea tw:min-h-[260px]" rows="12" :placeholder="model.labels.promptExample"></textarea>
        <small>{{ model.labels.hint }}</small>
      </div>
    </form>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button class="btn" type="button" @click="close">{{ model.labels.cancel }}</button>
    <button class="btn primary" type="submit" :form="id">{{ model.labels.save }}</button>
  </footer>
</template>
