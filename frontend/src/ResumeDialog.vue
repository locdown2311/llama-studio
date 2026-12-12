<script setup>
import { computed, reactive, ref } from 'vue';

const props = defineProps({ model: Object, close: Function });
const { fields, labels, saved } = props.model;
const values = reactive(Object.fromEntries(fields.map(f => [f.key, saved[f.key]?.value ?? f.text])));
const invalid = ref(false);
const hasText = computed(() => Object.values(values).some(value => value.trim()));
const dirty = computed(() => fields.some(f => values[f.key] !== (saved[f.key]?.value ?? f.text)));

function apply(mode) {
  invalid.value = !props.model.apply(values, mode, props.close);
}
</script>

<template>
  <div class="modal-body resume-body">
    <p class="muted small">{{ labels.hint }}</p>
    <section v-for="field in fields" :key="field.key">
      <div class="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
        <label :for="'resume-' + field.key">{{ field.label }}</label>
        <button v-if="values[field.key] !== field.text" type="button" class="link small"
          @click="values[field.key] = field.text">{{ labels.reset }}</button>
      </div>
      <small v-if="field.changed && values[field.key] !== field.text">{{ labels.changed }}</small>
      <textarea :id="'resume-' + field.key" class="input" rows="3" v-model="values[field.key]"></textarea>
      <div v-if="field.refs.length" class="tw:flex tw:gap-2 tw:flex-wrap">
        <button v-for="index in field.refs" :key="index" type="button" class="link small"
          :disabled="dirty" :title="dirty ? labels.saveFirst : labels.source"
          @click="invalid = !model.jump(index, close)">{{ labels.source }} · {{ index + 1 }}</button>
      </div>
    </section>
  </div>
  <div class="modal-foot tw:flex-wrap">
    <small v-if="invalid" role="alert">{{ labels.invalid }}</small>
    <button v-if="Object.keys(saved).length" type="button" class="btn sm" @click="apply('discard')">{{ labels.discard }}</button>
    <button type="button" class="btn sm" @click="close">{{ labels.close }}</button>
    <button type="button" class="btn sm" :disabled="!dirty" @click="apply('save')">{{ labels.save }}</button>
    <button type="button" class="btn sm primary" :disabled="!hasText" @click="apply('insert')">{{ labels.insert }}</button>
  </div>
</template>

<style scoped>
.resume-body p { margin-top:0; }
section + section { margin-top:16px; }
label { font-weight:600; }
textarea.input { width:100%; height:auto; min-height:64px; resize:vertical; margin:6px 0; }
small { color:var(--muted); }
</style>
