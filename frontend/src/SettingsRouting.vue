<script setup>
import { useId } from 'vue';
defineProps({ model: { type: Object, required: true } });
const id = 'routing-level-' + useId();
</script>

<template>
  <div class="set-choices" role="radiogroup" :aria-label="model.levelLabel">
    <label v-for="[value, title, description] in model.levels" :key="value" class="set-choice">
      <input type="radio" :name="id" :value="value" :checked="value === model.state.level" @change="model.set(value)">
      <span><b>{{ title }}</b><small>{{ description }}</small></span>
    </label>
  </div>
  <div class="field set-inline" data-setting="route-model">
    <label :for="id + '-model'">{{ model.providerLabel }}</label>
    <select :id="id + '-model'" class="select" :aria-describedby="id + '-hint'" :value="model.state.provider"
      :disabled="!['equilibrado','liberal'].includes(model.state.level)" @change="model.setProvider($event.target.value)">
      <option v-for="[value,label] in model.providers" :key="value" :value="value">{{ label }}</option>
    </select>
    <small :id="id + '-hint'">{{ model.providerHint }}</small>
  </div>
  <h4 class="set-sub">{{ model.title }}</h4>
  <p class="muted">{{ model.hint }}</p>
  <div>
    <div v-if="!model.state.entries.length" class="muted small">{{ model.empty }}</div>
    <div v-for="entry in model.state.entries" :key="entry.key" class="eco-fact">
      <span>{{ entry.text }}</span><small class="muted">{{ entry.tools }}</small>
      <button type="button" class="icon-btn" :title="model.copy" :aria-label="model.copy" @click="entry.copy" v-html="model.copyIcon"></button>
      <button type="button" class="icon-btn" :title="model.remove" :aria-label="model.remove" @click="entry.remove" v-html="model.removeIcon"></button>
    </div>
  </div>
</template>
