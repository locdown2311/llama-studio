<script setup>
import { ref } from 'vue';

const props = defineProps({ model: { type: Object, required: true }, close: { type: Function, required: true } });
const section = ref(props.model.sections[0][0]);
const text = ref('');

function add() {
  const value = text.value.trim();
  if (!value) return;
  props.model.add(section.value, value);
  text.value = '';
}

function study() {
  props.close();
  props.model.study();
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <div class="pb">
      <p class="muted small">{{ model.labels.description }}</p>
      <div v-for="group in model.state.groups" :key="group.id" class="pb-sec">
        <div class="tool-sec-label">{{ group.title }}<span class="proc-n">{{ group.items.length }}</span></div>
        <div v-if="!group.items.length" class="muted small">—</div>
        <div v-for="entry in group.items" :key="entry.id" class="pb-item">
          <textarea class="pb-text tw:resize-y" rows="2" spellcheck="false" :value="entry.text" :aria-label="model.labels.edit(group.title)"
            @change="model.edit(entry.id, $event.target)"></textarea>
          <button type="button" class="icon-btn sm" :class="{ on: entry.pinned }" :aria-pressed="entry.pinned"
            :title="entry.pinned ? model.labels.pinned : model.labels.pin" :aria-label="model.labels.pin"
            @click="model.toggle(entry.id)" v-html="model.icons.pin"></button>
          <button type="button" class="icon-btn sm" :title="model.labels.remove" :aria-label="model.labels.remove"
            @click="model.remove(entry.id)" v-html="model.icons.remove"></button>
        </div>
      </div>
      <form class="pb-add" @submit.prevent="add">
        <select v-model="section" class="input tw:max-w-[190px]" :aria-label="model.labels.section">
          <option v-for="[id, title] in model.sections" :key="id" :value="id">{{ title }}</option>
        </select>
        <input v-model="text" class="input" :aria-label="model.labels.newItem" :placeholder="model.labels.example">
        <button class="btn" type="submit">{{ model.labels.add }}</button>
      </form>
      <p class="muted small">{{ model.state.lastStudy }}</p>
    </div>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button class="btn" type="button" @click="study"><span class="tw:contents" v-html="model.icons.study"></span>{{ model.labels.study }}</button>
    <button class="btn primary" type="button" @click="close">{{ model.labels.close }}</button>
  </footer>
</template>

<style scoped>
.pb-text { color: inherit; font: inherit; width: 100%; min-width: 0; field-sizing: content; }
</style>
