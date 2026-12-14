<script setup>
import { computed, ref, watch } from 'vue';
import PageHeader from './PageHeader.vue';
import CoordinationActions from './CoordinationActions.vue';
import CoordinationBoard from './CoordinationBoard.vue';
import GoalBoard from './GoalBoard.vue';
import OrchBoard from './OrchBoard.vue';
import TeamBoard from './notices/TeamBoard.vue';

const props = defineProps({ state: Object, labels: Object, icons: Object, actions: Object });
const query = ref('');
const filter = ref('all');
const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const visible = computed(() => {
  const q = normalize(query.value.trim());
  return props.state.items.filter(item => (filter.value === 'all' || item.filter === filter.value) &&
    (!q || normalize([item.shortTitle, item.title, item.description, item.project].join(' ')).includes(q)));
});
watch(() => props.state.archived, () => { query.value = ''; filter.value = 'all'; });
watch(visible, rows => {
  if (rows.length && !rows.some(row => row.id === props.state.selected)) props.actions.select(rows[0].id, false);
});
</script>

<template>
  <PageHeader :title="labels.title" :lead="labels.lead">
    <button type="button" class="btn" @click="actions.goal">{{ labels.newGoal }}</button>
    <button type="button" class="btn primary" @click="actions.create">
      <span class="tw:contents" aria-hidden="true" v-html="icons.add"></span>{{ labels.create }}
    </button>
  </PageHeader>
  <div v-if="state.items.length" class="team-tools tw:flex tw:flex-wrap tw:items-center tw:gap-[8px]">
    <input v-model="query" type="search" class="input" :aria-label="labels.search" :placeholder="labels.search">
    <div class="team-filters tw:flex tw:flex-wrap tw:gap-[4px]">
      <button v-for="[key, label] in labels.filters" :key="key" type="button" class="btn ghost sm"
        :aria-pressed="filter === key" @click="filter = key">{{ label }} <small>{{ key === 'all' ? state.items.length : state.items.filter(r => r.filter === key).length }}</small></button>
    </div>
    <CoordinationActions :actions="state.archive" />
  </div>
  <div id="coord-body" class="coord-body">
    <div v-if="!state.items.length" class="coord-empty">
      <span v-if="!state.archived" class="cv-ico" aria-hidden="true" v-html="icons.team"></span>
      <p>{{ state.archived ? labels.noArchive : labels.empty }}</p>
      <template v-if="!state.archived">
        <p class="muted small">{{ labels.hint }}</p>
        <button type="button" class="btn primary" @click="actions.create">
          <span class="tw:contents" aria-hidden="true" v-html="icons.add"></span>{{ labels.create }}
        </button>
      </template>
      <CoordinationActions :actions="state.archive" />
    </div>
    <p v-else-if="!visible.length" class="muted" role="status">{{ labels.noMatch }}</p>
    <template v-else>
      <div class="coord-list">
        <button v-for="item in visible" :key="item.id" type="button" class="coord-item" :class="{ on: item.id === state.selected, 'is-goal': item.goal }"
          :aria-pressed="item.id === state.selected" @click="actions.select(item.id)">
          <div class="ci-top">
            <span class="ci-kind" :title="item.kind" aria-hidden="true" v-html="item.icon"></span>
            <span class="ci-label">{{ item.kind }}</span><span class="cv-state" :class="item.waiting ? 'stop' : item.status">{{ item.waiting ? labels.waiting : item.statusLabel }}</span>
          </div>
          <b class="ci-title" :title="item.shortTitle">{{ item.shortTitle }}</b>
          <div class="cv-bar"><i :style="{ width: item.progress }"></i></div>
          <div class="ci-sub" :title="item.description">{{ item.description }}</div>
        </button>
      </div>
      <div class="coord-main">
        <div class="coord-acts"><CoordinationActions :actions="state.selectedActions" /></div>
        <OrchBoard v-if="state.orch" :key="state.selected" :model="state.orch" />
        <GoalBoard v-else-if="state.goal" :key="state.selected" :model="state.goal" />
        <div v-else-if="state.board" class="coord-view coord-pane">
          <CoordinationBoard :key="state.selected" :model="state.board" />
        </div>
        <div v-else-if="state.team?.model" class="coord-view coord-pane team-pane">
          <TeamBoard :key="state.selected" :model="state.team.model" :icons="state.team.icons" />
        </div>
      </div>
    </template>
  </div>
</template>
