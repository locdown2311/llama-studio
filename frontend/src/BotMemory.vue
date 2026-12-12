<script setup>
import { nextTick, ref } from 'vue';

const props = defineProps({ model: Object, labels: Object, icons: Object });
const editing = ref(null);
const draft = ref('');
const text = ref('');

async function edit(item) {
  editing.value = item.id;
  text.value = item.text;
  await nextTick();
  const input = document.getElementById('edit-bot-memory');
  input?.focus();
  input?.select();
}

function finish(item, save) {
  if (editing.value !== item.id) return;
  editing.value = null;
  if (save) item.save(text.value.trim());
}

function add() {
  if (!draft.value.trim()) return;
  props.model.add(draft.value.trim());
  draft.value = '';
}
</script>

<template>
  <div v-if="model.identity?.own" class="cv-sec">
    <div class="cv-sec-label">{{ labels.forAll }}</div><div class="muted small">{{ labels.ownIdentity }}</div>
  </div>
  <details v-else-if="model.identity" class="cv-sec bot-chief">
    <summary class="cv-sec-label">{{ labels.identity }}<span class="muted"> · {{ model.identity.detail }}</span></summary>
    <ol class="bot-mem"><li v-for="(rule, index) in model.identity.rules" :key="index"><span>{{ rule }}</span></li></ol>
    <button type="button" class="btn sm" @click="model.identity.edit">{{ model.identity.editLabel }}</button>
  </details>
  <div class="cv-sec">
    <div class="cv-sec-label">{{ labels.memory }} <span class="muted small tw:font-normal">· {{ labels.memoryHint }}</span></div>
    <ol v-if="model.items.length" class="bot-mem">
      <li v-for="item in model.items" :key="item.id">
        <div class="bot-mem-main">
          <input v-if="editing === item.id" id="edit-bot-memory" v-model="text" class="input bot-mem-in" :aria-label="labels.edit"
            @keydown.enter.prevent="finish(item, true)" @keydown.esc.stop.prevent="finish(item, false)" @blur="finish(item, true)">
          <button v-else type="button" class="bot-mem-t linklike tw:text-left" :title="labels.edit" @click="edit(item)">{{ item.text }}</button>
          <span v-if="item.badge" class="bot-mem-meta">
            <span v-if="item.badge.tone" :class="item.badge.tone">{{ item.badge.label }}</span>{{ item.badge.detail }}
          </span>
        </div>
        <button type="button" class="icon-btn sm" :title="labels.forget" :aria-label="labels.forget" @click="item.remove" v-html="icons.close"></button>
      </li>
    </ol>
    <div v-else class="muted small">{{ labels.empty }}</div>
    <form class="bot-ask" @submit.prevent="add">
      <input v-model="draft" class="input" :placeholder="labels.teach" :aria-label="labels.teach">
      <button type="submit" class="btn sm" :aria-label="labels.add" v-html="icons.add"></button>
    </form>
  </div>
</template>
