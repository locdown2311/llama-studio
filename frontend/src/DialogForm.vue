<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';

const props = defineProps({ model: { type: Object, required: true }, close: { type: Function, required: true } });
const values = reactive({ ...props.model.values });
const touched = new Set();
const pending = ref(false);
const fieldPending = ref('');
const form = ref(null);
const id = props.model.id;
const visible = computed(() => props.model.fields.filter((field) => !field.when || field.when(values)));
const suggestion = props.model.suggestion;
const suggesting = ref(!!suggestion);
const suggestionRequest = suggestion ? new AbortController() : null;

onMounted(async () => {
  if (!suggestion) return;
  try {
    const value = await suggestion.load(suggestionRequest.signal);
    if (!suggestionRequest.signal.aborted && !touched.has(suggestion.key)) values[suggestion.key] = value;
  } catch (error) {
    if (!suggestionRequest.signal.aborted) props.model.error(error);
  } finally { suggesting.value = false; }
});
onBeforeUnmount(() => suggestionRequest?.abort());

function update(field, value) {
  touched.add(field.key);
  values[field.key] = value;
  field.update?.(values, touched);
}

function enter(event) {
  if (props.model.submitShortcut && !event.isComposing && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    submit();
    return;
  }
  if (!props.model.focusNext || event.isComposing || event.target.tagName !== 'INPUT') return;
  const inputs = Array.from(form.value.querySelectorAll('input:not([type=checkbox]):not([disabled])'));
  const next = inputs[inputs.indexOf(event.target) + 1];
  if (next) { event.preventDefault(); next.focus(); }
}

async function submit() {
  if (pending.value || fieldPending.value) return;
  pending.value = true;
  try { if (await props.model.save(values, props.close)) props.close(); }
  catch (error) { props.model.error(error); }
  finally { pending.value = false; }
}

async function runAction(field) {
  if (fieldPending.value) return;
  fieldPending.value = field.key;
  try { await field.action.run(values); }
  catch (error) { props.model.error(error); }
  finally { fieldPending.value = ''; }
}

async function open(action) {
  props.close();
  try { await action.run(); } catch (error) { props.model.error(error); }
}

</script>

<template>
  <div class="modal-body tw:min-h-0">
    <form :id="id" ref="form" class="form" @submit.prevent="submit" @keydown.enter="enter">
      <p v-if="model.description" class="muted small">{{ model.description }}</p>
      <template v-for="field in visible" :key="field.key">
        <div v-if="field.type === 'note'" class="muted small">{{ field.label }}</div>
        <label v-else-if="field.type === 'checkbox'" class="kb-on">
          <input type="checkbox" :checked="!!values[field.key]" :disabled="pending" @change="update(field, $event.target.checked)">
          <span>{{ field.label }}<small v-if="field.hint" class="muted">{{ field.hint }}</small></span>
        </label>
        <div v-else class="field">
          <label v-if="field.label" :id="`${id}-${field.key}-label`" :for="['segment', 'colors', 'checks'].includes(field.type) ? undefined : `${id}-${field.key}`">{{ field.label }}</label>
          <div v-if="field.type === 'segment'" class="seg tw:flex-wrap" role="group" :aria-labelledby="`${id}-${field.key}-label`">
            <button v-for="[value, title] in field.options" :key="value" type="button" :class="{ on: values[field.key] === value }" :disabled="pending"
              :aria-pressed="values[field.key] === value" @click="update(field, value)">{{ title }}</button>
          </div>
          <div v-else-if="field.type === 'colors'" class="tag-swatches" role="group" :aria-labelledby="`${id}-${field.key}-label`">
            <button v-for="color in field.options" :key="color" type="button" :class="{ on: values[field.key] === color }" :disabled="pending"
              :style="{ background: color }" :aria-label="color" :aria-pressed="values[field.key] === color" @click="update(field, color)"></button>
          </div>
          <div v-else-if="field.type === 'checks'" class="chk-grid" role="group" :aria-labelledby="`${id}-${field.key}-label`">
            <label v-for="[value, label] in field.options" :key="value" class="chk"><input v-model="values[field.key]" type="checkbox" :value="value" :disabled="pending"><span>{{ label }}</span></label>
          </div>
          <textarea v-else-if="field.type === 'textarea'" :id="`${id}-${field.key}`" class="textarea" :class="field.class" v-bind="field.attrs"
            :placeholder="suggesting && suggestion?.key === field.key ? suggestion.placeholder : field.attrs?.placeholder"
            :value="values[field.key] ?? ''" :disabled="pending" @input="update(field, $event.target.value)"></textarea>
          <select v-else-if="field.type === 'select'" :id="`${id}-${field.key}`" class="select" :class="field.class" v-bind="field.attrs"
            :value="values[field.key] ?? ''" :disabled="pending" @change="update(field, $event.target.value)">
            <option v-for="[value, title] in field.options" :key="value" :value="value">{{ title }}</option>
          </select>
          <div v-else class="tw:flex tw:gap-2">
            <input :id="`${id}-${field.key}`" class="input tw:min-w-0 tw:flex-1" :class="field.class" :type="field.type || 'text'" v-bind="field.attrs" :list="field.suggestions ? `${id}-${field.key}-choices` : undefined"
              :value="values[field.key] ?? ''" :disabled="pending" @input="update(field, $event.target.value)">
            <datalist v-if="field.suggestions" :id="`${id}-${field.key}-choices`"><option v-for="choice in field.suggestions" :key="choice" :value="choice"></option></datalist>
            <button v-if="field.action" class="btn" type="button" :disabled="pending || !!fieldPending" @click="runAction(field)">{{ field.action.label }}</button>
          </div>
          <div v-if="field.type === 'textarea' && field.action">
            <button class="btn" type="button" :disabled="pending || !!fieldPending" @click="runAction(field)">
              {{ fieldPending === field.key ? field.action.loading || field.action.label : field.action.label }}
            </button>
          </div>
          <small v-if="field.hint">{{ field.hint }}</small>
        </div>
      </template>
      <small v-if="model.hint" class="muted">{{ model.hint }}</small>
    </form>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button v-for="action in model.actions" :key="action.label" class="btn" type="button" :title="action.hint" :disabled="pending" @click="open(action)">
      <span v-if="action.icon" class="tw:contents" v-html="action.icon"></span>{{ action.label }}
    </button>
    <button class="btn" type="button" @click="close">{{ model.cancel }}</button>
    <button class="btn primary" type="submit" :form="id" :disabled="pending || !!fieldPending">
      <span v-if="model.icon" class="tw:contents" v-html="model.icon"></span>{{ typeof model.submit === 'function' ? model.submit(values) : model.submit }}
    </button>
  </footer>
</template>
