<script setup>
defineProps({ model: { type: Object, required: true } });
</script>

<template>
  <div class="page-actions">
    <button class="btn primary" type="button" @click="model.create">
      <span class="tw:contents" v-html="model.icons.add"></span>{{ model.labels.add }}
    </button>
  </div>
  <div class="sched-list">
    <div v-if="!model.entries.length" class="muted small">{{ model.labels.empty }}</div>
    <div v-for="entry in model.entries" :key="entry.id" class="sched-item" :class="{ off: !entry.enabled }">
      <label class="switch">
        <input type="checkbox" :aria-label="entry.name" :checked="entry.enabled" @change="entry.toggle($event.target.checked)">
        <span></span>
      </label>
      <div class="sched-main">
        <div class="sched-name">{{ entry.name }}</div>
        <div class="sched-sub muted">{{ entry.summary }}</div>
        <div v-if="entry.error" class="sched-err">{{ entry.error }}</div>
      </div>
      <div class="sched-acts">
        <button v-if="entry.result" class="btn sm" type="button" @click="entry.result">{{ model.labels.result }}</button>
        <button class="btn sm" type="button" @click="entry.run">{{ model.labels.run }}</button>
        <button class="icon-btn sm" type="button" :title="model.labels.edit" :aria-label="model.labels.edit" @click="entry.edit" v-html="model.icons.edit"></button>
        <button class="icon-btn sm" type="button" :title="model.labels.remove" :aria-label="model.labels.remove" @click="entry.remove" v-html="model.icons.remove"></button>
      </div>
    </div>
  </div>
  <small class="muted">{{ model.labels.hint }}</small>
</template>
