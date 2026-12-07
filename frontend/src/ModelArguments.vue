<script setup>
import { reactive, ref } from 'vue';
import ModelRange from './ModelRange.vue';

const props = defineProps({ model: Object, id: String, modelValue: String });
const emit = defineEmits(['update:modelValue']);
const mode = ref('form');
const parsed = props.model.parse(props.modelValue);
const values = reactive(parsed.values);
const other = ref(parsed.other);
const open = reactive(Object.fromEntries(props.model.groups.map((group) => [group.id, group.id === 'gpu' || count(group) > 0])));

function count(group) {
  return group.fields.filter(({ key }) => values[key] != null && values[key] !== '' && values[key] !== false).length;
}

function publish() { emit('update:modelValue', props.model.build(values, other.value)); }

function set(key, value) { values[key] = value; publish(); }

function select(next) {
  if (mode.value === next) return;
  if (next === 'form') {
    const parsed = props.model.parse(props.modelValue);
    for (const key of Object.keys(values)) delete values[key];
    Object.assign(values, parsed.values);
    other.value = parsed.other;
    for (const group of props.model.groups) if (count(group)) open[group.id] = true;
  }
  mode.value = next;
}

async function browse(field) {
  try {
    const path = await props.model.browse(values[field.key]);
    if (path) set(field.key, path);
  } catch (error) { props.model.error(error); }
}

function choices(field) {
  const current = values[field.key];
  return current && !field.options.includes(current) ? [current, ...field.options] : field.options;
}
</script>

<template>
  <div class="args-ed">
    <div class="args-top tw:gap-2 tw:flex-wrap">
      <span class="arg-l">{{ model.labels.title }}</span><span class="spacer"></span>
      <div class="seg sm" role="group" :aria-label="model.labels.title">
        <button v-for="[key, label] in model.modes" :key="key" type="button" :class="{ on: mode === key }" :aria-pressed="mode === key" @click="select(key)">{{ label }}</button>
      </div>
    </div>
    <textarea v-if="mode === 'text'" class="textarea mono" rows="4" :aria-label="model.labels.title" :value="modelValue" @input="$emit('update:modelValue', $event.target.value)"></textarea>
    <div v-else class="args-form">
      <details v-for="group in model.groups" :key="group.id" class="args-sec" :open="open[group.id]" @toggle="open[group.id] = $event.currentTarget.open">
        <summary><span class="arg-chevron tw:contents" v-html="model.icons.chevron"></span><span class="tw:contents" v-html="group.icon"></span><span>{{ group.title }}</span>
          <span v-if="count(group)" class="tag">{{ model.labels.count(count(group)) }}</span>
        </summary>
        <div class="args-grid">
          <template v-for="field in group.fields" :key="field.key">
            <label v-if="field.type === 'bool'" class="arg arg-bool" :title="field.hint">
              <span class="switch sm"><input type="checkbox" :checked="!!values[field.key]" @change="set(field.key, $event.target.checked)"><span></span></span>
              <span class="arg-main"><span class="arg-l">{{ field.title }}</span><span class="arg-d">{{ field.hint }}</span></span>
            </label>
            <div v-else class="arg" :class="{ wide: field.type === 'file' || field.type === 'text' }">
              <label class="arg-l" :for="`${id}-${field.key}`" :title="field.hint">{{ field.title }}
                <span class="arg-help" :title="field.hint" v-html="model.icons.info"></span>
              </label>
              <ModelRange v-if="field.range" :id="`${id}-${field.key}`" :config="field.range" :labels="model.labels" :model-value="values[field.key]" @update:model-value="set(field.key, $event)" />
              <select v-else-if="field.type === 'sel'" :id="`${id}-${field.key}`" class="select" :value="values[field.key] ?? ''" @change="set(field.key, $event.target.value)">
                <option value="">{{ model.labels.default }}</option><option v-for="option in choices(field)" :key="option" :value="option">{{ option }}</option>
              </select>
              <div v-else class="tw:flex tw:gap-2">
                <input :id="`${id}-${field.key}`" class="input tw:min-w-0" :class="{ mono: field.type === 'file' }" :value="values[field.key] ?? ''" :placeholder="model.labels.default"
                  @input="set(field.key, $event.target.value)">
                <button v-if="field.type === 'file'" class="btn sm" type="button" @click="browse(field)">{{ model.labels.browse }}</button>
              </div>
              <span class="arg-d">{{ field.hint }}</span>
            </div>
          </template>
        </div>
      </details>
      <div class="args-sec rest">
        <label :for="id + '-other'" class="arg-l">{{ model.labels.other }}</label>
        <textarea :id="id + '-other'" :value="other" class="textarea mono" rows="2" :placeholder="model.labels.otherPlaceholder" @input="other = $event.target.value; publish()"></textarea>
        <span class="arg-d">{{ model.labels.otherHint }}</span>
      </div>
    </div>
  </div>
</template>
