<script setup>
import { computed, ref } from 'vue';
import PageHeader from './PageHeader.vue';
import { useBusyAction } from './messages/useBusyAction.js';

const props = defineProps({ state: Object, labels: Object, icons: Object, manage: Function });
const tab = ref('all');
const sections = computed(() => props.state.sections.filter(({ id }) => tab.value === 'all' || id === tab.value));
const { busy, act } = useBusyAction();
</script>

<template>
  <PageHeader :title="labels.title" :lead="labels.lead">
    <button type="button" class="btn" @click="manage">
      <span class="tw:contents" aria-hidden="true" v-html="icons.settings"></span>{{ labels.manage }}
    </button>
  </PageHeader>
  <div class="seg">
    <button v-for="[id, label] in labels.tabs" :key="id" type="button" :class="{ on: tab === id }"
      :aria-pressed="tab === id" @click="tab = id">{{ label }}</button>
  </div>
  <section v-for="section in sections" :key="section.id" class="addon-sec">
    <div class="addon-sec-head">
      <h2>{{ section.title }}</h2><span class="muted small">{{ section.description }}</span><span class="spacer"></span>
      <button type="button" class="btn sm ghost" @click="section.action.run">
        <span class="tw:contents" aria-hidden="true" v-html="icons.add"></span>{{ section.action.label }}
      </button>
    </div>
    <div class="addon-grid">
      <p v-if="!section.items.length" class="empty-card">{{ section.empty }}</p>
      <article v-for="item in section.items" :key="item.key" class="addon" :class="{ off: item.off }">
        <div class="addon-ico" aria-hidden="true" v-html="item.icon"></div>
        <div class="addon-main">
          <b>{{ item.title }} <span v-if="item.badge" class="addon-badge" :class="item.badgeClass">{{ item.badge }}</span></b>
          <span>{{ item.description }}</span>
        </div>
        <button v-if="item.action" type="button" class="btn sm" :disabled="busy.has(item.key)"
          @click="act(item.key, item.action.run)">{{ item.action.label }}</button>
        <span v-else class="addon-done"><span class="tw:contents" aria-hidden="true" v-html="icons.check"></span>{{ labels.installed }}</span>
      </article>
    </div>
  </section>
</template>
