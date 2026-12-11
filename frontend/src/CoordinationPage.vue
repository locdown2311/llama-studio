<script setup>
import PageHeader from './PageHeader.vue';
import CoordinationActions from './CoordinationActions.vue';
import CoordinationBoard from './CoordinationBoard.vue';
import GoalBoard from './GoalBoard.vue';
import OrchBoard from './OrchBoard.vue';

defineProps({ state: Object, labels: Object, icons: Object, actions: Object });
</script>

<template>
  <PageHeader :title="labels.title" :lead="labels.lead">
    <button type="button" class="btn primary" @click="actions.create">
      <span class="tw:contents" aria-hidden="true" v-html="icons.add"></span>{{ labels.create }}
    </button>
  </PageHeader>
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
    <template v-else>
      <div class="coord-list">
        <button v-for="item in state.items" :key="item.id" type="button" class="coord-item" :class="{ on: item.id === state.selected, 'is-goal': item.goal }"
          :aria-pressed="item.id === state.selected" @click="actions.select(item.id)">
          <div class="ci-top">
            <span class="ci-kind" :title="item.kind" aria-hidden="true" v-html="item.icon"></span>
            <b :title="item.title">{{ item.title }}</b><span class="cv-state" :class="item.status">{{ item.statusLabel }}</span>
          </div>
          <div class="cv-bar"><i :style="{ width: item.progress }"></i></div>
          <div class="ci-sub">{{ item.description }}</div>
        </button>
        <CoordinationActions :actions="state.archive" />
      </div>
      <div class="coord-main">
        <div class="coord-acts"><CoordinationActions :actions="state.selectedActions" /></div>
        <OrchBoard v-if="state.orch" :key="state.selected" :model="state.orch" />
        <GoalBoard v-else-if="state.goal" :key="state.selected" :model="state.goal" />
        <div v-else-if="state.board" class="coord-view coord-pane">
          <CoordinationBoard :key="state.selected" :model="state.board" />
        </div>
      </div>
    </template>
  </div>
</template>
