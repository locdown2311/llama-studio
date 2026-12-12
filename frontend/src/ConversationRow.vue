<script setup>
import { playMotion } from './motion.js';
import { nextTick, ref, watch } from 'vue';

const props = defineProps({ item: { type: Object, required: true } });
const editing = ref(false);
const draft = ref('');
const field = ref(null);
const title = ref(null);
watch(() => props.item.name, () => {
  playMotion(title.value, [{ opacity: .45, transform: 'translateY(3px)' }, { opacity: 1, transform: 'none' }],
    { duration: 190, id: 'conversation-title' });
}, { flush: 'post' });

async function edit() {
  if (editing.value) return;
  draft.value = props.item.name;
  editing.value = true;
  await nextTick();
  field.value?.focus();
  field.value?.select();
}

function finish(save) {
  if (!editing.value) return;
  editing.value = false;
  if (save) props.item.rename(draft.value.trim());
}
</script>

<template>
  <div class="conv" :class="[{ active: item.active, nested: item.nested }, item.classes]" :title="item.title"
    tabindex="0" :aria-current="item.active ? 'page' : undefined" @click="item.open" @keydown.enter.self="item.open"
    @dblclick="edit" @contextmenu.prevent="item.context">
    <i v-if="item.active" class="conv-marker" aria-hidden="true"></i>
    <span v-if="item.colors.length" class="conv-tags"><i v-for="(color, index) in item.colors" :key="index" :style="{ background: color }"></i></span>
    <span v-if="item.icon" class="conv-ico" aria-hidden="true" v-html="item.icon"></span>
    <span class="conv-text">
      <input v-if="editing" ref="field" v-model="draft" :aria-label="item.renameLabel" @click.stop @dblclick.stop
        @keydown.enter.stop.prevent="finish(true)" @keydown.esc.stop.prevent="finish(false)" @blur="finish(true)">
      <span v-else ref="title" class="conv-name">{{ item.name }}</span>
      <span v-if="item.preview" class="conv-prev">{{ item.preview }}</span>
    </span>
    <span v-if="item.status" class="conv-st" :class="item.status.kind" :title="item.status.title">{{ item.status.text }}</span>
    <button v-if="item.fold" type="button" class="conv-fold" :class="{ open: item.fold.open, live: item.fold.live, err: item.fold.failed }"
      :aria-expanded="String(item.fold.open)" :title="item.fold.label" :aria-label="item.fold.label" @click.stop="item.fold.run">
      <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <span>{{ item.fold.count }}</span>
    </button>
    <button v-for="button in item.buttons" :key="button.id" type="button" class="icon-btn"
      :title="button.label" :aria-label="button.label" @click.stop="button.run" v-html="button.icon"></button>
  </div>
</template>
