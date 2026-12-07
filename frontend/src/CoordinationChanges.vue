<script setup>
import { onBeforeUnmount, onMounted, reactive } from 'vue';
import MarkdownBody from './MarkdownBody.js';

const props = defineProps({ model: { type: Object, required: true }, close: { type: Function, required: true } });
const patches = reactive(props.model.items.map((item) => ({ ...item, loading: true, error: '', content: null })));
const lifetime = new AbortController();

async function load(patch) {
  patch.loading = true;
  patch.error = '';
  try { patch.content = await props.model.read(patch.source, lifetime.signal); }
  catch (error) { if (!lifetime.signal.aborted) patch.error = error.message; }
  finally { patch.loading = false; }
}

onMounted(() => patches.forEach(load));
onBeforeUnmount(() => lifetime.abort());
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <div class="form">
      <p v-if="!patches.length" class="muted tw:m-0">{{ model.empty }}</p>
      <section v-for="patch in patches" :key="patch.id" class="md tw:min-w-0">
        <h4 class="tw:wrap-anywhere">[{{ patch.id }}] {{ patch.title }}</h4>
        <p v-if="patch.loading" class="muted" role="status">{{ model.loading }}</p>
        <template v-else-if="patch.error">
          <p class="eng-err" role="alert">{{ patch.error }}</p>
          <button type="button" class="btn sm" @click="load(patch)">{{ model.retry }}</button>
        </template>
        <MarkdownBody v-else-if="patch.content" :content="patch.content" />
      </section>
    </div>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button type="button" class="btn" @click="close">{{ model.closeLabel }}</button>
  </footer>
</template>
