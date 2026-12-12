<script setup>
import { computed, ref, onMounted, onUnmounted, watch } from 'vue';
import CoordinationActions from './CoordinationActions.vue';

const props = defineProps({ items: Array, labels: Object, actions: Object });
const query = ref('');
const filter = ref('all');
const filters = {
  all: () => true, pending: item => item.pending, unread: item => item.unread,
  results: item => !item.pending && !item.error, errors: item => item.error,
};
const matches = computed(() => {
  const term = query.value.trim().toLocaleLowerCase();
  return term ? props.items.filter(item => [item.name, item.label, item.text].some(s => s?.toLocaleLowerCase().includes(term))) : props.items;
});
const rows = computed(() => matches.value.filter(filters[filter.value]));
const unread = computed(() => rows.value.filter(item => item.unread));
const limit = ref(40);
watch([query, filter], () => { limit.value = 40; });
let timer;
onMounted(() => {
  timer = setInterval(() => { if (!document.hidden) props.actions.refreshInbox(true); }, 3000);
});
onUnmounted(() => clearInterval(timer));
</script>

<template>
  <section class="bot-inbox" :aria-label="labels.title">
    <div class="tw:flex tw:flex-wrap tw:gap-2">
      <input type="search" class="input" v-model="query" :placeholder="labels.search" :aria-label="labels.search">
      <select v-model="filter" class="input" :aria-label="labels.title">
        <option v-for="(_, key) in filters" :key="key" :value="key">{{ labels[key] }} ({{ matches.filter(filters[key]).length }})</option>
      </select>
      <button v-if="unread.length" type="button" class="btn sm" @click="actions.readResults(unread)">{{ labels.bulk }}</button>
    </div>
    <p v-if="!rows.length" class="muted" role="status">{{ labels.empty }}</p>
    <article v-for="row in rows.slice(0, limit)" :key="row.key">
      <header class="tw:flex tw:items-center tw:flex-wrap tw:gap-2">
        <b>{{ row.name }}</b>
        <span class="small" :class="{ pending: row.pending || row.unread, failed: row.error }">{{ row.label }}</span>
        <time class="muted small tw:ml-auto">{{ row.time }}</time>
      </header>
      <p>{{ row.text }}</p>
      <template v-if="row.request">
        <small>{{ row.request.workspace }}</small>
        <pre>{{ row.request.args }}</pre>
        <p v-if="row.request.risk">{{ row.request.risk }}</p>
      </template>
      <div class="tw:flex tw:flex-wrap tw:gap-2">
        <CoordinationActions v-if="row.request" :actions="row.request.actions" />
        <template v-if="row.answer">
          <button type="button" class="btn sm primary" @click="row.answer(true)">{{ labels.yes }}</button>
          <button type="button" class="btn sm" @click="row.answer(false)">{{ labels.no }}</button>
        </template>
        <button v-if="row.open" class="btn sm" type="button" @click="row.open()">{{ labels.open }}</button>
        <button v-if="row.unread" class="btn sm" type="button" @click="actions.readResults([row])">{{ labels.read }}</button>
      </div>
    </article>
    <button v-if="rows.length > limit" type="button" class="btn sm" @click="limit += 40">{{ labels.more }}</button>
  </section>
</template>

<style scoped>
.bot-inbox { max-width:880px; margin-inline:auto; overflow-wrap:anywhere; }
.bot-inbox input { flex:1 1 220px; min-width:0; }
.bot-inbox select { width:auto; max-width:100%; }
article { padding-block:16px; border-bottom:1px solid var(--line); }
p, pre { white-space:pre-wrap; margin-block:10px; }
.pending { color:var(--accent-ink); }
.failed { color:var(--err); }
</style>
