<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps({ model: Object, labels: Object, icons: Object });
const filter = ref('');
const hidden = ref(new Set(props.model.hidden));
const matched = computed(() => {
  const query = filter.value.trim().toLowerCase();
  return props.model.items.filter((item) => `${item.name} ${item.description || ''}`.toLowerCase().includes(query));
});
const count = computed(() => props.model.items.filter((item) => !hidden.value.has(item.name)).length);
let timer;
let saving = false;
let dirty = false;

watch(() => props.model.hidden, (value) => { if (!dirty && !saving) hidden.value = new Set(value); });

async function flush() {
  if (saving || !dirty) return;
  saving = true;
  dirty = false;
  try {
    const saved = await props.model.save([...hidden.value]);
    if (!dirty && !saved) hidden.value = new Set(props.model.hidden);
  } finally {
    saving = false;
    if (dirty) flush();
  }
}

function change(items, show) {
  const updated = new Set(hidden.value);
  for (const { name } of items) {
    if (show) updated.delete(name);
    else updated.add(name);
  }
  hidden.value = updated;
  dirty = true;
  clearTimeout(timer);
  timer = setTimeout(flush, 350);
}

onBeforeUnmount(() => { clearTimeout(timer); flush(); });
</script>

<template>
  <details>
    <summary>
      <span class="tw:contents" aria-hidden="true" v-html="icons.chevron"></span>
      <span>{{ labels.toolCount(count, model.items.length) }}</span>
    </summary>
    <div class="st-hint">{{ labels.hint }}</div>
    <div class="st-bar">
      <label class="st-q">
        <span class="tw:contents" aria-hidden="true" v-html="icons.search"></span>
        <input v-model="filter" class="input sm" type="search" :placeholder="labels.filter" :aria-label="labels.filter">
      </label>
      <span v-if="filter.trim()" class="muted st-cnt">{{ labels.found(matched.length) }}</span><span class="spacer"></span>
      <button type="button" class="btn ghost sm" :title="labels.showTitle" @click="change(matched, true)">{{ labels.show }}</button>
      <button type="button" class="btn ghost sm" :title="labels.hideTitle" @click="change(matched, false)">{{ labels.hide }}</button>
    </div>
    <div class="srv-tools">
      <p v-if="!matched.length" class="muted tw:px-0.5 tw:py-2">{{ labels.noMatch }}</p>
      <label v-for="item in matched" :key="item.name" class="srv-tool tg" :class="{ off: hidden.has(item.name) }">
        <span class="st-main"><b>{{ item.name }}</b><span v-if="item.description" class="tw:block">{{ item.description }}</span></span>
        <span class="switch sm"><input type="checkbox" :checked="!hidden.has(item.name)" @change="change([item], $event.target.checked)"><span></span></span>
      </label>
    </div>
  </details>
</template>
