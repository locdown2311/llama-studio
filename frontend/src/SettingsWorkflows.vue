<script setup>
import { ref, watch } from 'vue';

const props = defineProps({ model: { type: Object, required: true } });
const entries = ref([]);
const loading = ref(true);
let request = 0;

async function load() {
  const id = ++request;
  try {
    const value = await props.model.load();
    if (id === request) entries.value = value;
  } catch (error) {
    if (id === request) props.model.error(error);
  } finally {
    if (id === request) loading.value = false;
  }
}

watch(() => props.model, load, { immediate: true });
</script>

<template>
  <div class="page-actions">
    <button class="btn primary" type="button" @click="model.edit(null, load)"><span class="tw:contents" v-html="model.icons.add"></span>{{ model.labels.add }}</button>
  </div>
  <div class="sched-list" :aria-busy="loading">
    <div v-if="loading" class="muted small">{{ model.labels.loading }}</div>
    <div v-else-if="!entries.length" class="muted small">{{ model.labels.empty }}</div>
    <div v-for="entry in entries" :key="entry.name" class="sched-item">
      <div class="sched-main"><div class="sched-name">{{ entry.name }}</div><div class="sched-sub muted">{{ entry.details }}</div></div>
      <div class="sched-acts">
        <button class="icon-btn sm" type="button" :title="model.labels.edit" :aria-label="model.labels.edit" @click="model.edit(entry, load)" v-html="model.icons.edit"></button>
        <button class="icon-btn sm" type="button" :title="model.labels.remove" :aria-label="model.labels.remove" @click="model.remove(entry, load)" v-html="model.icons.remove"></button>
      </div>
    </div>
  </div>
  <small class="muted">{{ model.labels.hint }}</small>
</template>
