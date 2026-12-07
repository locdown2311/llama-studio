<script setup>
import { ref, useId, watch } from 'vue';

const props = defineProps({ field: { type: Object, required: true } });
const id = 'provider-' + useId();
const draft = ref(props.field.value ?? '');
watch(() => props.field.value, (value) => { draft.value = value ?? ''; });

async function save(event) {
  const value = event.target.value;
  const result = await props.field.save(value);
  if (result && props.field.secret && draft.value === value) draft.value = '';
}
</script>

<template>
  <div class="field" :data-setting="field.searchKey">
    <label :for="id">{{ field.label }}</label>
    <div :class="{ 'api-model-row': $slots.default }">
      <select v-if="field.type === 'select'" :id="id" v-model="draft" class="select" @change="save">
        <option v-for="[value, label] in field.options" :key="value" :value="value">{{ label }}</option>
      </select>
      <textarea v-else-if="field.type === 'textarea'" :id="id" v-model="draft" class="input mono" v-bind="field.attrs" @change="save"></textarea>
      <input v-else :id="id" v-model="draft" class="input" :class="{ mono: field.mono }" :type="field.type || 'text'" v-bind="field.attrs" @change="save">
      <slot :input-id="id"></slot>
    </div>
    <small v-if="field.hint">{{ field.hint }}</small>
    <a v-if="field.link" class="bin-link" :href="field.link.url" target="_blank" rel="noopener"><span class="tw:contents" v-html="field.link.icon"></span>{{ field.link.text }}</a>
  </div>
</template>

<style scoped>
@media (max-width: 500px) {
  .api-model-row { flex-wrap: wrap; }
  .api-model-row > .input { flex: 1 0 100%; }
}
</style>
