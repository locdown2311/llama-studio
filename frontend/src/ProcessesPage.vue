<script setup>
import PageHeader from './PageHeader.vue';
import ProcessEntry from './ProcessEntry.vue';

defineProps({ state: Object, labels: Object, select: Function });
</script>

<template>
  <PageHeader :title="labels.title" :lead="labels.lead">
    <div id="procs-seg" class="seg" :aria-label="labels.title">
      <button v-for="[id, label] in labels.views" :key="id" type="button" :data-v="id" :class="{ on: state.view === id }"
        :aria-pressed="state.view === id" @click="select(id)">{{ label }}</button>
    </div>
  </PageHeader>
  <div id="procs-body">
    <p v-if="state.error" class="muted" role="alert">{{ state.error }}</p>
    <div v-else-if="state.view === 'board'" class="kb-board">
      <section v-for="column in state.entries" :key="column.id" class="kb-col" :class="'c-' + column.id">
        <h3>{{ column.title }}<span v-if="column.rows.length" class="proc-n">{{ column.rows.length }}</span></h3>
        <div v-if="column.rows.length" class="kb-list">
          <ProcessEntry v-for="row in column.rows" :key="row.id" :row="row" board />
        </div>
        <p v-else class="kb-empty">{{ column.empty }}</p>
      </section>
    </div>
    <template v-else>
      <component :is="section.collapsible ? 'details' : 'section'" v-for="section in state.entries" :key="section.id"
        :class="section.collapsible ? 'proc-done' : 'proc-sec'">
        <summary v-if="section.collapsible">{{ section.title }}</summary>
        <h3 v-else>{{ section.title }}<span v-if="section.rows.length" class="proc-n">{{ section.rows.length }}</span></h3>
        <div v-if="section.rows.length" class="proc-list">
          <ProcessEntry v-for="row in section.rows" :key="row.id" :row="row" />
        </div>
        <p v-else class="muted small">{{ section.empty }}</p>
      </component>
    </template>
  </div>
</template>
