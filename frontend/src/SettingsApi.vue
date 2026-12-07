<script setup>
import { ref, useId } from 'vue';
import ApiProvider from './ApiProvider.vue';
import ApiRoles from './ApiRoles.vue';

const props = defineProps({ model: { type: Object, required: true } });
const adding = ref(false);
const id = 'api-presets-' + useId();

async function add(event) {
  const value = event.target.value;
  event.target.value = '';
  if (!value || adding.value) return;
  adding.value = true;
  try { await props.model.add(value); }
  finally { adding.value = false; }
}
</script>

<template>
  <div>
    <div class="api-stats-row">
      <button class="btn sm" type="button" @click="model.stats"><span class="tw:contents" v-html="model.icons.stats"></span>{{ model.labels.stats }}</button>
      <small class="muted">{{ model.labels.statsHint }}</small>
    </div>
    <div v-if="model.state.cards.length > 1" class="api-list-head">
      <small class="muted">{{ model.state.count }}</small><span class="spacer"></span>
      <button class="btn sm ghost" type="button" @click="model.toggleAll">{{ model.state.allOpen ? model.labels.closeAll : model.labels.openAll }}</button>
    </div>
    <ApiProvider v-for="card in model.state.cards" :key="card.id" :card="card" :labels="model.labels" :icons="model.icons" />
    <div class="field" data-setting="api-preset">
      <label :for="id">{{ model.state.cards.length ? model.labels.another : model.labels.provider }}</label>
      <select :id="id" class="select" :disabled="adding" @change="add">
        <option value="">{{ model.labels.add }}</option><option v-for="[key, name] in model.presets" :key="key" :value="key">{{ name }}</option>
      </select>
      <small v-if="model.state.cards.length">{{ model.labels.providerHint }}</small>
    </div>
    <ApiRoles :state="model.state" :labels="model.labels" :icons="model.icons" />
  </div>
</template>
