<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps({ state: Object, labels: Object, search: Function, openFirstResult: Function });
const activeButton = ref(null);
let timer;

function input(event) {
  props.state.query = event.target.value;
  clearTimeout(timer);
  timer = setTimeout(() => props.search(props.state.query), 120);
}

function clear() {
  clearTimeout(timer);
  props.state.query = '';
}

function select(key) {
  clear();
  props.state.groups.flatMap(({ items }) => items).find((item) => item.key === key)?.open();
}

function onKeydown(event) {
  if (event.key === 'Escape' && props.state.query) {
    event.stopPropagation();
    clear();
    props.search('');
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    if (timer) {
      clearTimeout(timer);
      timer = null;
      props.search(props.state.query);
    }
    props.openFirstResult();
  }
}

watch(() => props.state.active, async () => {
  await nextTick();
  activeButton.value?.scrollIntoView({ block: 'nearest' });
});
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <div class="set-search-wrap">
    <input type="search" class="input set-search" :value="state.query" :aria-label="labels.search" :placeholder="labels.search"
      autocomplete="off" spellcheck="false" @input="input" @keydown="onKeydown">
  </div>
  <template v-for="group in state.groups" :key="group.label">
    <div class="set-nav-group">{{ group.label }}</div>
    <button v-for="item in group.items" :key="item.key" type="button" :data-id="item.key"
      :ref="(element) => { if (element && state.active === item.key) activeButton = element; }"
      :class="{ on: state.active === item.key }" :aria-current="state.active === item.key ? 'page' : undefined" @click="select(item.key)">
      <span class="tw:contents" aria-hidden="true" v-html="item.icon"></span><span>{{ item.label }}</span>
    </button>
  </template>
  <select class="select set-nav-select" :aria-label="labels.category" :value="state.active" @change="select($event.target.value)">
    <option value="" disabled>{{ labels.results }}</option>
    <optgroup v-for="group in state.groups" :key="group.label" :label="group.label">
      <option v-for="item in group.items" :key="item.key" :value="item.key">{{ item.label }}</option>
    </optgroup>
  </select>
</template>
