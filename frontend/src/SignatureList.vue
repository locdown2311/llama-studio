<script setup>
import { ref } from 'vue';

const props = defineProps({ model: Object, close: Function });
const entries = ref(props.model.entries);
const created = ref(new Set());
const pending = ref(false);
const error = ref('');

async function act(task) {
  if (pending.value) return;
  pending.value = true;
  error.value = '';
  try { await task(); } catch (failure) { error.value = failure.message; }
  finally { pending.value = false; }
}

async function remove(entry) {
  const next = entries.value.filter((item) => item.id !== entry.id);
  await props.model.remove(next);
  entries.value = next;
}

async function create(items, all = false) {
  const count = await props.model.create(items);
  for (const item of items) created.value.add(item.id);
  if (all) {
    props.model.created(count);
    props.close();
  }
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <div class="form">
      <p v-if="model.summary" class="muted tw:m-0">{{ model.summary }}</p>
      <p v-if="error" class="eng-err tw:m-0" role="alert">{{ error }}</p>
      <div class="sig-list">
        <p v-if="!entries.length" class="muted tw:m-0">{{ model.empty }}</p>
        <div v-for="entry in entries" :key="entry.id" class="sig-row tw:flex-wrap">
          <div class="tw:wrap-anywhere tw:max-sm:basis-full">
            <b>{{ entry.title }}</b><small class="muted">{{ entry.subtitle }}</small>
            <code v-if="model.remove" class="sig-pat sm">{{ entry.code }}</code>
          </div>
          <template v-if="model.create">
            <code>{{ entry.code }}</code>
            <button type="button" class="btn sm tw:ml-auto" :disabled="pending || !entry.unique || created.has(entry.id)"
              @click="act(() => create([entry]))">{{ created.has(entry.id) ? model.createdLabel : model.createLabel }}</button>
          </template>
          <button v-else class="icon-btn sm tw:ml-auto" type="button" :title="model.removeLabel" :aria-label="model.removeLabel"
            :disabled="pending" @click="act(() => remove(entry))" v-html="model.removeIcon"></button>
        </div>
      </div>
    </div>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button v-if="model.create && entries.some((item) => item.unique && !created.has(item.id))" type="button" class="btn"
      :disabled="pending" @click="act(() => create(entries.filter((item) => item.unique && !created.has(item.id)), true))">{{ model.createAll }}</button>
    <button type="button" class="btn primary" @click="close">{{ model.closeLabel }}</button>
  </footer>
</template>
