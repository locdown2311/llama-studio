<script setup>
import PageHeader from './PageHeader.vue';
import { useBusyAction } from './messages/useBusyAction.js';

defineProps({ state: Object, labels: Object, icons: Object, actions: Object });
const { busy, act } = useBusyAction();
</script>

<template>
  <PageHeader :title="labels.title" :lead="labels.lead">
    <button id="persona-new" type="button" class="btn primary" @click="actions.edit(null)">
      <span class="tw:contents" aria-hidden="true" v-html="icons.add"></span>{{ labels.create }}
    </button>
  </PageHeader>
  <div id="persona-grid" class="grid">
    <div v-if="!state.items.length" class="empty-card">{{ labels.empty }}</div>
    <article v-for="item in state.items" :key="item.id" class="skill persona">
      <div class="skill-top">
        <div class="p-avatar" :style="{ background: item.color }">
          <span v-if="item.badge.icon" class="tw:contents" aria-hidden="true" v-html="item.badge.icon"></span>
          <template v-else>{{ item.badge.initial }}</template>
        </div>
        <div class="skill-name">{{ item.name }}</div>
        <span v-if="state.defaultId === item.id" class="tag">{{ labels.standard }}</span>
      </div>
      <div class="skill-desc">{{ item.prompt || labels.noInstructions }}</div>
      <div class="skill-foot">
        <span>{{ labels.characters(item.prompt.length) }}</span><span class="spacer"></span>
        <button type="button" class="btn ghost sm" :aria-pressed="state.defaultId === item.id" @click="actions.toggleDefault(item)">
          {{ state.defaultId === item.id ? labels.clearDefault : labels.useDefault }}
        </button>
        <button type="button" class="icon-btn sm" :title="labels.edit" :aria-label="labels.edit" @click="actions.edit(item)" v-html="icons.edit"></button>
        <button type="button" class="icon-btn sm" :title="labels.delete" :aria-label="labels.delete" :disabled="busy.has(item.id)"
          @click="act(item.id, () => actions.remove(item))" v-html="icons.delete"></button>
      </div>
    </article>
  </div>
</template>
