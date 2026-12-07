<script setup>
import { computed, ref } from 'vue';

const props = defineProps({ model: Object });
const query = ref('');
const filtered = computed(() => {
  const search = query.value.trim().toLowerCase();
  return (props.model.cards || []).filter((card) => !search || card.search.includes(search));
});
</script>

<template>
  <div v-if="model.note" class="act-empty" role="status">
    <span class="tw:contents" aria-hidden="true" v-html="model.icon"></span>{{ model.note }}
  </div>
  <template v-else-if="model.title">
    <div class="ws-scope"><span class="tw:contents" aria-hidden="true" v-html="model.icon"></span>{{ model.title }}</div>
    <div class="nb-top">
      <input v-model="query" class="input nb-search" :aria-label="model.filter" :placeholder="model.filter">
      <button v-for="action in model.actions" :key="action.id" class="icon-btn sm" type="button"
        :title="action.label" :aria-label="action.label" @click="action.run" v-html="action.icon"></button>
    </div>
    <div v-if="!model.cards.length" class="act-empty">
      <span class="tw:contents" aria-hidden="true" v-html="model.icon"></span>{{ model.empty }}
    </div>
    <div v-else class="nb-counts">
      <span v-for="item in model.counts" :key="item.kind" class="nb-st" :class="item.kind">{{ item.label }}</span>
    </div>
    <div v-for="card in filtered" :key="card.id" class="nb-card" :class="card.className" tabindex="0"
      @click="card.edit" @keydown.enter.self="card.edit">
      <div class="nb-h">
        <button class="nb-st" type="button" :title="model.cycle" @click.stop="card.cycle">{{ card.status }}</button>
        <span v-if="card.kind" class="nb-kind">{{ card.kind }}</span>
        <code v-if="card.addr" class="nb-addr">{{ card.addr }}</code>
        <span class="nb-id">#{{ card.id }}</span>
      </div>
      <div class="nb-title">{{ card.title }}</div>
      <div v-if="card.text" class="nb-text">{{ card.text }}</div>
    </div>
  </template>
</template>
