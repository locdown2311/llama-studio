<script setup>
import { computed } from 'vue';
import HistoryActivityRow from './HistoryActivityRow.vue';

const props = defineProps({ state: Object, labels: Object, jumpTo: Function, setExpanded: Function });
const visibleRows = computed(() => {
  const { activity, filter } = props.state;
  if (!activity) return [];
  const rows = [];
  for (const row of activity.rows) {
    if (row.items) {
      if (filter === 'all' || filter === 'tools') rows.push(row);
      else if (filter === 'err') rows.push(...row.items.filter((item) => item.errorState));
    } else if (row.kind === 'user' || filter === 'all' ||
      (filter === 'tools' && ['tool', 'error'].includes(row.kind)) ||
      (filter === 'err' && row.errorState) || (filter === 'reread' && row.reread)) rows.push(row);
  }
  return rows;
});

const vChanges = {
  mounted(element, { value }) { if (value) element.replaceChildren(...value.nodes()); },
  updated(element, { value, oldValue }) {
    if (value?.key !== oldValue?.key) element.replaceChildren(...(value?.nodes() || []));
  },
};
</script>

<template>
  <div class="chat-history-body">
    <div class="chat-history-turns">
      <button v-for="turn in state.turns" :key="turn.start" type="button" class="chat-history-turn" @click="jumpTo(turn.start)">
        <span>{{ turn.text }}</span><small v-if="turn.time">{{ turn.time }}</small>
      </button>
    </div>
    <details class="chat-history-details" @toggle="setExpanded($event.currentTarget.open)">
      <summary>{{ labels.details }}</summary>
      <div id="chat-history-activity">
        <template v-if="state.activity">
          <div class="act-stats">
            <div v-for="(stat, index) in state.activity.stats" :key="index" :class="stat.classes" :title="stat.title">
              <b>{{ stat.value }}</b><span>{{ stat.label }}</span>
            </div>
          </div>
          <div class="act-filter" :aria-label="labels.filter">
            <button v-for="filter in labels.filters" :key="filter.id" type="button"
              :aria-pressed="state.filter === filter.id" :class="{ on: state.filter === filter.id }" @click="state.filter = filter.id">
              {{ filter.label }}<span v-if="state.activity.counts[filter.id]" class="act-fn">{{ state.activity.counts[filter.id] }}</span>
            </button>
          </div>
          <div v-show="state.filter === 'all'" v-changes="state.activity.changes" class="tw:contents"></div>
          <div v-if="visibleRows.length" class="act">
            <template v-for="row in visibleRows" :key="row.id">
              <div v-if="row.items" class="act-par">
                <span class="act-par-lbl">{{ row.label }}</span>
                <HistoryActivityRow v-for="item in row.items" :key="item.id" :row="item" :jump-to="jumpTo" />
              </div>
              <HistoryActivityRow v-else :row="row" :jump-to="jumpTo" />
            </template>
          </div>
          <div v-else class="act-empty small">{{ labels.empty[state.filter] || labels.empty.all }}</div>
        </template>
        <div v-else class="act-empty">{{ labels.description }}</div>
      </div>
    </details>
  </div>
</template>
