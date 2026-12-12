<script setup>
import { ref } from 'vue';

const props = defineProps({ model: Object, close: Function });
const labels = props.model.labels;
const guidance = ref('');
const busy = ref(false);
const error = ref('');
async function apply() {
  if (busy.value) return;
  busy.value = true;
  try { error.value = await props.model.apply(guidance.value, props.close); }
  catch (e) { error.value = e.message; }
  finally { busy.value = false; }
}
</script>

<template>
  <div class="modal-body replan">
    <p>{{ labels.hint }}</p>
    <p v-if="model.budget" class="muted small">{{ model.budget }}</p>
    <section v-if="model.retry.length">
      <b>{{ labels.retry }} · {{ model.retry.length }}</b>
      <ol>
        <li v-for="item in model.retry" :key="item.key">
          {{ item.title }}
          <small>{{ labels.attempt }} {{ item.attempt }}/2
            <template v-if="item.deps.length"> · {{ labels.deps }} {{ item.deps.join(', ') }}</template>
          </small>
          <small v-if="item.reason">{{ item.reason }}</small>
        </li>
      </ol>
    </section>
    <details v-if="model.kept.length">
      <summary>{{ labels.kept }} · {{ model.kept.length }}</summary>
      <div v-for="(name,i) in model.kept" :key="i">{{ name }}</div>
    </details>
    <section v-if="model.skipped.length">
      <b>{{ labels.skipped }}</b>
      <small>{{ labels.manual }}</small>
      <div v-for="(name,i) in model.skipped" :key="i">{{ name }}</div>
    </section>
    <label v-if="model.retry.length && !model.limit">{{ labels.guidance }}
      <textarea class="input" v-model="guidance" rows="3" maxlength="800"></textarea>
    </label>
    <p v-if="error || model.limit" role="alert" class="err">{{ error || model.limit }}</p>
  </div>
  <footer class="modal-foot tw:flex-wrap">
    <button type="button" class="btn" :disabled="busy" @click="close">{{ labels.cancel }}</button>
    <button type="button" class="btn primary" :disabled="busy || !!model.limit || !model.retry.length" @click="apply">{{ labels.apply }}</button>
  </footer>
</template>

<style scoped>
.replan { overflow-wrap:anywhere; }
p { margin-top:0; }
section, details { margin:14px 0; }
li { margin:8px 0; }
small { display:block; color:var(--muted); }
summary { cursor:pointer; color:var(--accent-ink); }
textarea.input { display:block; width:100%; height:auto; margin-top:6px; }
</style>
