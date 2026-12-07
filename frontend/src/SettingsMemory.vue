<script setup>
import { ref } from 'vue';

const props = defineProps({ model: { type: Object, required: true } });
const draft = ref('');

function add() {
  const text = draft.value.trim();
  if (!text) return;
  props.model.add(text);
  draft.value = '';
}
</script>

<template>
  <form class="mem-add" @submit.prevent="add">
    <input v-model="draft" class="input" :placeholder="model.labels.example" :aria-label="model.labels.add">
    <button class="btn" type="submit"><span class="tw:contents" v-html="model.icons.add"></span>{{ model.labels.add }}</button>
  </form>
  <div class="mem-list">
    <div v-if="!model.groups.length" class="muted small">{{ model.labels.empty }}</div>
    <template v-for="group in model.groups" :key="group.id">
      <div class="set-group-title">{{ group.title }}</div>
      <div v-for="entry in group.entries" :key="entry.id" class="mem-item">
        <input class="input" :value="entry.text" :aria-label="model.labels.edit" @change="model.edit(entry, $event.target)">
        <span class="mem-when muted" :title="entry.time">{{ entry.day }}</span>
        <button class="icon-btn sm" type="button" :title="model.labels.remove" :aria-label="model.labels.remove"
          @click="model.remove(entry.id)" v-html="model.icons.remove"></button>
      </div>
    </template>
  </div>
</template>
