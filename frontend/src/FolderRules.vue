<script setup>
import { useBusyAction } from './messages/useBusyAction.js';

defineProps({ state: Object, labels: Object, icons: Object, create: Function });
const { busy, act } = useBusyAction();
</script>

<template>
  <div id="arr-box">
    <p v-if="state.error" class="muted" role="alert">{{ state.error }}</p>
    <div v-else class="arr-list" :aria-busy="state.loading">
      <p v-if="!state.items.length && !state.loading" class="side-empty">{{ labels.empty }}</p>
      <div v-for="rule in state.items" :key="rule.id" class="arr-rule" :class="{ off: !rule.enabled }">
        <div class="arr-main">
          <b>{{ rule.name }}</b><div class="arr-path"><code>{{ rule.from }}</code> → <code>{{ rule.to }}</code></div>
          <small class="muted">{{ rule.description }}</small>
        </div>
        <div class="arr-acts">
          <label v-for="option in rule.options" :key="option.key" class="arr-sw">
            <span class="switch">
              <input type="checkbox" :checked="option.value" :disabled="busy.has('rules')" @click.prevent="act('rules', option.toggle)"><span></span>
            </span>{{ option.label }}
          </label>
          <button type="button" class="btn sm" @click="rule.preview">{{ labels.preview }}</button>
          <button type="button" class="icon-btn sm" :title="labels.edit" :aria-label="labels.edit" :disabled="busy.has('rules')"
            @click="rule.edit" v-html="icons.edit"></button>
          <button type="button" class="icon-btn sm" :title="labels.delete" :aria-label="labels.delete" :disabled="busy.has('rules')"
            @click="act('rules', rule.remove)" v-html="icons.remove"></button>
        </div>
      </div>
    </div>
    <div class="tw:mt-2.5 tw:mb-[18px]">
      <button type="button" class="btn" :disabled="state.loading || busy.has('rules')" @click="create">
        <span class="tw:contents" aria-hidden="true" v-html="icons.add"></span>{{ labels.create }}
      </button>
    </div>
    <template v-if="state.runs.length">
      <div class="tsec">{{ labels.recent }}</div>
      <div class="arr-runs">
        <div v-for="run in state.runs" :key="run.id" class="arr-run">
          <span>{{ run.title }}</span><small class="muted">{{ run.description }}</small>
          <button v-if="run.undo" type="button" class="btn sm" :disabled="busy.has(run.id)"
            @click="act(run.id, run.undo)">{{ labels.undo }}</button>
        </div>
      </div>
    </template>
  </div>
</template>
