<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps({ model: Object, close: Function });
const map = ref(null);
const pending = ref('load');
const error = ref('');
const lifetime = new AbortController();

async function run(action) {
  pending.value = action;
  error.value = '';
  try {
    const updated = await props.model.load(action, lifetime.signal);
    if (!lifetime.signal.aborted) {
      map.value = updated;
      if (action === 'refresh') props.model.refreshed();
    }
  } catch (failure) {
    if (!lifetime.signal.aborted) error.value = failure.message;
  } finally { pending.value = ''; }
}

onMounted(() => run('load'));
onBeforeUnmount(() => lifetime.abort());
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <div class="form">
      <p class="muted tw:m-0">{{ model.labels.description }}</p>
      <p v-if="error" role="alert" class="eng-err tw:m-0">{{ error }}</p>
      <section class="field">
        <h4 class="tw:m-0">{{ model.labels.summary }}</h4>
        <div class="map-sum" aria-live="polite">{{ pending === 'summary' ? model.labels.summarizing : map?.summary || model.labels.noSummary }}</div>
      </section>
      <section class="field">
        <h4 class="tw:m-0">{{ model.labels.structure }}</h4>
        <pre class="map-text tw:wrap-anywhere" tabindex="0" :aria-busy="pending === 'load'">{{ pending === 'load' ? model.labels.loading : map?.text || model.labels.empty }}</pre>
      </section>
      <small v-if="map" class="muted">{{ model.labels.meta(map) }}</small>
    </div>
  </div>
  <footer class="modal-foot tw:shrink-0 tw:flex-wrap">
    <button type="button" class="btn" :disabled="!!pending" @click="run('refresh')">
      <span class="tw:contents" aria-hidden="true" v-html="model.icons.refresh"></span>{{ model.labels.refresh }}
    </button>
    <button type="button" class="btn" :disabled="!!pending" @click="run('summary')">
      <span class="tw:contents" aria-hidden="true" v-html="model.icons.summary"></span>{{ model.labels.summarize }}
    </button>
    <button type="button" class="btn primary" @click="close">{{ model.labels.close }}</button>
  </footer>
</template>
