<script setup>
import { computed, reactive, ref, shallowRef, watch } from 'vue';

const props = defineProps({ model: { type: Object, required: true }, close: { type: Function, required: true } });
const rows = reactive(props.model.rows.map((row, index) => ({ ...row, original: row.text, index })));
const filter = ref('');
const saving = ref(false);
const query = computed(() => props.model.normalize(filter.value.trim()));
const shown = shallowRef(rows.slice(0, 400));
const edits = computed(() => rows.filter((row) => row.text.trim() && row.text.trim() !== row.original.trim())
  .map((row) => ({ from: row.from, to: row.to, text: row.text.trim() })));

// Keep the row being edited on screen until the search itself changes.
watch(query, (q) => {
  shown.value = rows.filter((row) => !q || props.model.normalize(row.text).includes(q) || props.model.normalize(row.original).includes(q)).slice(0, 400);
});

async function save() {
  if (saving.value || !edits.value.length) return;
  saving.value = true;
  try { if (await props.model.save(edits.value)) props.close(); }
  finally { saving.value = false; }
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <div class="cap-edit">
      <p class="muted small">{{ model.labels.hint }}</p>
      <input v-model="filter" type="search" class="input" :aria-label="model.labels.filter" :placeholder="model.labels.filter">
      <div class="cap-list">
        <div v-for="row in shown" :key="row.index" class="cap-row">
          <code class="cap-time">{{ row.time }}</code>
          <textarea v-model="row.text" rows="1" class="input cap-text" :class="{ changed: row.text.trim() !== row.original.trim() }"
            :aria-label="model.labels.phrase(row.time)" :disabled="saving"></textarea>
          <button type="button" class="icon-btn sm" :title="model.labels.listenHint" :aria-label="model.labels.listen"
            @click="model.play(row.from)" v-html="model.playIcon"></button>
        </div>
        <small v-if="!query && rows.length > 400" class="muted">{{ model.labels.limit(rows.length) }}</small>
      </div>
    </div>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <small class="muted" aria-live="polite">{{ edits.length ? model.labels.changed(edits.length) : '' }}</small>
    <span class="spacer"></span>
    <button class="btn" type="button" @click="close">{{ model.labels.cancel }}</button>
    <button class="btn primary" type="button" :disabled="saving || !edits.length" @click="save">{{ model.labels.save }}</button>
  </footer>
</template>
