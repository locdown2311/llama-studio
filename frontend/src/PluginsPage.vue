<script setup>
import { ref } from 'vue';
import PageHeader from './PageHeader.vue';
import { useBusyAction } from './messages/useBusyAction.js';

defineProps({ state: Object, labels: Object, icons: Object, actions: Object });
const source = ref('');
const { busy, act } = useBusyAction();
</script>

<template>
  <PageHeader :title="labels.title" :lead="labels.lead" />
  <div id="plugins-root">
    <form class="plug-add" @submit.prevent="act('install', () => actions.add(source))">
      <input v-model="source" class="input" :placeholder="labels.source" :aria-label="labels.source" :disabled="busy.has('install')">
      <button type="submit" class="btn primary" :disabled="busy.has('install')">
        <span class="tw:contents" aria-hidden="true" v-html="icons.add"></span>{{ labels.add }}
      </button>
    </form>
    <div v-if="state.suggestions.length" class="plug-sugg">
      <span class="muted small">{{ labels.suggestions }}</span>
      <button v-for="suggestion in state.suggestions" :key="suggestion.source" type="button" class="chip" :title="suggestion.title"
        :disabled="busy.has('install')" @click="act('install', () => actions.add(suggestion.source))">{{ suggestion.source }}</button>
    </div>
    <h2 class="h-small">{{ labels.installed }}</h2>
    <p v-if="!state.plugins.length" class="empty-card">{{ labels.noPlugins }}</p>
    <article v-for="plugin in state.plugins" :key="plugin.id" class="srv plug" :class="{ off: !plugin.enabled }">
      <div class="srv-head">
        <div class="srv-ico" aria-hidden="true" v-html="icons.plugin"></div>
        <div class="srv-main">
          <div class="srv-name">
            {{ plugin.name }} <span v-if="plugin.version" class="muted small">{{ plugin.version }}</span>
            <span class="tag" :title="labels.store">{{ plugin.market }}</span>
          </div>
          <div class="small muted">{{ plugin.description }}</div>
          <div class="plug-chips"><span v-for="chip in plugin.chips" :key="chip" class="tag">{{ chip }}</span></div>
        </div>
        <div class="srv-actions">
          <button v-for="action in plugin.actions" :key="action.id" type="button" class="icon-btn sm"
            :title="action.label" :aria-label="action.label" :disabled="busy.has(plugin.id)"
            @click="act(plugin.id, action.run)" v-html="action.icon"></button>
        </div>
        <label class="switch" :title="plugin.enabled ? labels.on : labels.off">
          <input type="checkbox" :checked="plugin.enabled" :disabled="busy.has(plugin.id)" :aria-label="labels.toggle(plugin.name)"
            @click.prevent="act(plugin.id, () => plugin.toggle(!plugin.enabled))"><span></span>
        </label>
      </div>
      <div v-if="plugin.error" class="srv-err">{{ plugin.error }}</div>
      <details class="plug-det">
        <summary><span class="tw:contents" aria-hidden="true" v-html="icons.chevron"></span>{{ labels.details }}</summary>
        <div v-for="detail in plugin.details" :key="detail.label" class="small"><b>{{ detail.label }}</b>{{ detail.text }}</div>
        <div v-if="plugin.runs.length" class="plug-runs">
          <div v-for="([label, command], index) in plugin.runs" :key="index" class="plug-run"><b>{{ label }}</b><code>{{ command }}</code></div>
        </div>
        <div class="small muted">{{ plugin.path }}</div>
      </details>
    </article>
    <h2 class="h-small">{{ labels.stores }}</h2>
    <p v-if="!state.markets.length" class="empty-card">{{ labels.noStores }}</p>
    <article v-for="market in state.markets" :key="market.name" class="srv">
      <div class="srv-head">
        <div class="srv-ico" aria-hidden="true" v-html="icons.store"></div>
        <div class="srv-main">
          <div class="srv-name">{{ market.name }}<span v-if="market.owner" class="tag">{{ market.owner }}</span></div>
          <div class="small muted">{{ market.description || market.source }}</div>
        </div>
        <div class="srv-actions">
          <button type="button" class="btn sm primary" @click="actions.catalog(market.name)">{{ labels.catalog }}</button>
          <button v-for="action in market.actions" :key="action.id" type="button" class="icon-btn sm" :title="action.label"
            :aria-label="action.label" :disabled="busy.has(market.source)" @click="act(market.source, action.run)" v-html="action.icon"></button>
        </div>
      </div>
    </article>
    <p class="small muted">{{ labels.compatibility }}</p>
  </div>
</template>
