<script setup>
import ModelPerformance from './ModelPerformance.vue';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useBusyAction } from './messages/useBusyAction.js';

const props = defineProps({ model: Object, close: Function });
const rows = ref(props.model.rows);
const checked = ref(props.model.toggle?.initial);
const lifetime = new AbortController();
const { busy, act } = useBusyAction();
const ordered = computed(() => props.model.order ? [...rows.value].sort(props.model.order) : rows.value);

function update(row) {
  if (lifetime.signal.aborted) return;
  const index = rows.value.findIndex((item) => item.id === row.id);
  if (index >= 0) rows.value[index] = row;
}

function finish() {
  lifetime.abort();
  props.close();
}

onMounted(() => props.model.load?.(update, lifetime.signal));
onBeforeUnmount(() => lifetime.abort());
</script>

<template>
  <ModelPerformance v-if="model.dashboard" :dashboard="model.dashboard" />
  <div v-else class="modal-body">
    <p v-if="model.description" class="muted small tw:mt-0">{{ model.description }}</p>
    <div v-if="ordered.length" class="mstats-wrap" tabindex="0">
      <table class="ab-table" :class="{ mstats: model.wide }">
        <thead>
          <tr><th v-for="[label, hint] in model.headers" :key="label" :title="hint" scope="col">{{ label }}</th></tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in ordered" :key="row.id" :class="{ best: row.best || (index === 0 && row.leader) }">
            <td v-for="(cell, column) in row.cells" :key="column" :colspan="cell.span" :class="cell.class" :title="cell.title">
              {{ cell.text }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="muted tw:m-0">{{ model.empty }}</p>
    <small v-for="note in model.notes" :key="note" class="muted tw:mt-2 tw:block">{{ note }}</small>
    <label v-if="model.toggle" class="ab-auto">
      <input v-model="checked" type="checkbox" @change="model.toggle.set(checked)"><span>{{ model.toggle.label }}</span>
    </label>
  </div>
  <footer class="modal-foot tw:flex-wrap">
    <button v-for="action in model.actions" :key="action.label" type="button" class="btn"
      :disabled="busy.has(action.label)" @click="act(action.label, () => action.run(close))">
      <span v-if="action.icon" class="tw:contents" aria-hidden="true" v-html="action.icon"></span>{{ action.label }}
    </button>
    <span class="spacer"></span><button type="button" class="btn" @click="finish">{{ model.closeLabel }}</button>
  </footer>
</template>
