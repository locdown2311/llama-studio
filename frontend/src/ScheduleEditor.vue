<script setup>
import { reactive } from 'vue';

const props = defineProps({ model: { type: Object, required: true }, close: { type: Function, required: true } });
const draft = reactive({ ...props.model.initial, days: new Set(props.model.initial.days) });
const id = props.model.id;

function toggleDay(day) {
  if (draft.days.has(day)) draft.days.delete(day);
  else draft.days.add(day);
}

function submit(runNow = false) {
  if (props.model.save(draft, runNow)) props.close();
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <form :id="id" class="form" @submit.prevent="submit()">
      <div class="field">
        <label :for="id + '-name'">{{ model.labels.name }}</label>
        <input :id="id + '-name'" v-model="draft.name" class="input" :placeholder="model.labels.nameExample">
      </div>
      <div class="field">
        <label :for="id + '-prompt'">{{ model.labels.prompt }}</label>
        <textarea :id="id + '-prompt'" v-model="draft.prompt" rows="5" class="textarea" :placeholder="model.labels.promptExample"></textarea>
        <small>{{ model.labels.promptHint }}</small>
      </div>
      <div class="field">
        <label :id="id + '-kind'">{{ model.labels.when }}</label>
        <div class="seg tw:flex-wrap" role="group" :aria-labelledby="id + '-kind'">
          <button v-for="[value, label] in model.kinds" :key="value" type="button" :class="{ on: draft.kind === value }"
            :aria-pressed="draft.kind === value" @click="draft.kind = value">{{ label }}</button>
        </div>
        <div class="sched-when">
          <div v-if="draft.kind === 'weekly'" class="sched-days" role="group" :aria-label="model.labels.weekdays">
            <button v-for="(label, day) in model.weekdays" :key="day" type="button" class="chip" :class="{ on: draft.days.has(day) }"
              :aria-pressed="draft.days.has(day)" @click="toggleDay(day)">{{ label }}</button>
          </div>
          <label v-if="draft.kind === 'daily' || draft.kind === 'weekly'" class="inline">
            <span>{{ model.labels.time }}</span><input v-model="draft.time" type="time" class="input tw:max-w-[140px]">
          </label>
          <label v-else-if="draft.kind === 'hours'" class="inline">
            <span>{{ model.labels.every }}</span><input v-model="draft.every" type="number" min="1" max="720" class="input tw:max-w-[100px]">
            <span>{{ model.labels.hours }}</span>
          </label>
          <input v-else-if="draft.kind === 'once'" v-model="draft.at" type="datetime-local" class="input tw:max-w-[230px]" :aria-label="model.labels.at">
        </div>
      </div>
      <div class="row">
        <div class="field">
          <label :for="id + '-project'">{{ model.labels.project }}</label>
          <select :id="id + '-project'" v-model="draft.projectId" class="select">
            <option v-for="[value, label] in model.projects" :key="value" :value="value">{{ label }}</option>
          </select>
        </div>
        <div class="field">
          <label :for="id + '-model'">{{ model.labels.model }}</label>
          <select :id="id + '-model'" v-model="draft.modelId" class="select">
            <option v-for="[value, label] in model.models" :key="value" :value="value">{{ label }}</option>
          </select>
        </div>
      </div>
      <label class="kb-on"><input v-model="draft.reuse" type="checkbox"><span>{{ model.labels.reuse }}</span></label>
    </form>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button type="button" class="btn" @click="close">{{ model.labels.cancel }}</button>
    <button type="button" class="btn" @click="submit(true)">{{ model.labels.run }}</button>
    <button type="submit" class="btn primary" :form="id">{{ model.labels.save }}</button>
  </footer>
</template>
