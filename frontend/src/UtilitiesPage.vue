<script setup>
import PageHeader from './PageHeader.vue';
import UtilityPrograms from './UtilityPrograms.vue';
import FolderRules from './FolderRules.vue';
import { useBusyAction } from './messages/useBusyAction.js';

defineProps({ state: Object, labels: Object, icons: Object, actions: Object });
const { busy, act } = useBusyAction();
</script>

<template>
  <PageHeader :title="labels.title" :lead="labels.lead">
    <button id="bins-check" type="button" class="btn" :disabled="busy.has('update')" @click="act('update', actions.check)">
      <span class="tw:contents" aria-hidden="true" v-html="icons.refresh"></span>{{ labels.check }}
    </button>
  </PageHeader>
  <template v-for="group in state.options" :key="group.id">
    <h2 class="sec-title">{{ group.title }}</h2>
    <div :id="group.id" class="tgrid">
      <label v-for="option in group.items" :key="option.id" class="tcard wrap" :title="option.description">
        <span class="tc-main">
          <span class="tc-title"><span v-if="option.icon" class="tw:contents" aria-hidden="true" v-html="option.icon"></span>{{ option.title }}</span>
          <span class="tc-desc">{{ option.description }}</span>
        </span>
        <span class="switch">
          <input type="checkbox" :checked="option.checked" :aria-label="option.title"
            :disabled="busy.has(option.id)" @click.prevent="act(option.id, () => option.set(!option.checked))"><span></span>
        </span>
      </label>
    </div>
  </template>
  <h2 class="sec-title">{{ labels.programsTitle }}</h2>
  <UtilityPrograms :state="state.programs" :labels="labels.programs" :icon="icons.folder" />
  <h2 class="sec-title">{{ labels.rulesTitle }}</h2>
  <p class="lead small">{{ labels.rulesLead }}</p>
  <FolderRules :state="state.rules" :labels="labels.rules" :icons="icons" :create="actions.createRule" />
</template>
