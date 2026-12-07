<script setup>
import { computed, ref } from 'vue';
import { useBusyAction } from './messages/useBusyAction.js';

const props = defineProps({ state: Object, labels: Object, icons: Object, actions: Object });
const query = ref('');
const visible = computed(() => {
  const search = query.value.trim().toLocaleLowerCase();
  return props.state.items.filter((item) => item.title.toLocaleLowerCase().includes(search));
});
const { busy, act } = useBusyAction();
</script>

<template>
  <header class="page-head">
    <div><h1>{{ labels.title }}</h1><p class="lead">{{ labels.lead }}</p></div>
    <div class="page-actions">
      <input v-model="query" type="search" class="input tw:max-w-[320px]" :placeholder="labels.search" :aria-label="labels.search">
    </div>
  </header>
  <div class="art-grid" :aria-busy="state.loading">
    <p v-if="state.error" class="muted" role="alert">{{ state.error }}</p>
    <p v-else-if="state.loading && !state.items.length" class="muted" role="status">{{ labels.loading }}</p>
    <p v-else-if="!visible.length" class="muted">{{ state.items.length ? labels.noMatch : labels.empty }}</p>
    <article v-for="item in visible" :key="item.id" class="art-tile">
      <button type="button" class="art-tile-main" @click="actions.open(item)">
        <span class="art-card-ico" aria-hidden="true" v-html="item.icon"></span>
        <b>{{ item.title }}</b><span class="muted">{{ item.detail }}</span>
        <span v-if="item.conversation" class="muted small">{{ item.conversation }}</span>
      </button>
      <div class="art-tile-acts">
        <button type="button" class="icon-btn sm" :title="labels.rename" :aria-label="labels.rename" :disabled="busy.has(item.id)"
          @click="act(item.id, () => actions.rename(item))" v-html="icons.rename"></button>
        <button type="button" class="icon-btn sm" :title="labels.delete" :aria-label="labels.delete" :disabled="busy.has(item.id)"
          @click="act(item.id, () => actions.remove(item))" v-html="icons.delete"></button>
      </div>
    </article>
  </div>
</template>
