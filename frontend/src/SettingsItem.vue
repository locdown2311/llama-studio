<script setup>
import { computed, useId } from 'vue';
import SettingsMemory from './SettingsMemory.vue';
import SettingsSchedules from './SettingsSchedules.vue';
import SettingsPortable from './SettingsPortable.vue';
import SettingsBackup from './SettingsBackup.vue';
import SettingsUpdates from './SettingsUpdates.vue';
import SettingsWorkflows from './SettingsWorkflows.vue';
import SettingsCloud from './SettingsCloud.vue';
import SettingsSandbox from './SettingsSandbox.vue';
import SettingsApi from './SettingsApi.vue';
import SettingsRouting from './SettingsRouting.vue';
import SettingsEconomy from './SettingsEconomy.vue';
import SettingsNotices from './SettingsNotices.vue';
import ImageAiFields from './ImageAiFields.vue';

const props = defineProps({ item: { type: Object, required: true }, controlId: String });
const id = useId();
const isField = computed(() => ['input', 'textarea', 'select', 'range'].includes(props.item.control?.kind));
const progress = computed(() => {
  const { value, attrs } = props.item;
  return attrs ? 100 * (value - attrs.min) / (attrs.max - attrs.min) + '%' : '';
});

function input(event) {
  props.item.value = event.target.value;
}

function change(event) {
  if (typeof props.item.current !== 'function') props.item.value = event.target.value;
  props.item.save(event.target);
}

function choose(value) {
  if (typeof props.item.current !== 'function') props.item.value = value;
  props.item.save(value);
}
</script>

<template>
  <div v-if="item.kind === 'group'" class="set-group" :data-setting="item.key">
    <div class="set-group-title">{{ item.title }}</div>
    <SettingsItem v-for="(child, index) in item.children" :key="child.key ?? index" :item="child" />
  </div>
  <div v-else-if="item.kind === 'layout'" v-show="!item.hidden" :class="item.class">
    <SettingsItem v-for="(child, index) in item.children" :key="child.key ?? index" :item="child" />
  </div>
  <div v-else-if="item.kind === 'field'" v-show="!item.hidden" class="field"
    :class="{ 'set-inline': ['select', 'segment'].includes(item.control?.kind) }" :data-setting="item.key">
    <label :for="isField ? id : undefined">{{ item.title }}</label>
    <SettingsItem :item="item.control" :control-id="id" />
    <small v-if="item.description">{{ item.description }}</small>
  </div>
  <label v-else-if="item.kind === 'toggle'" class="tcard tw:min-w-0" :data-setting="item.key">
    <span class="tc-main">
      <span class="tc-title">{{ item.title }}</span>
      <span v-if="item.description" class="tc-desc" :title="item.description">{{ item.description }}</span>
    </span>
    <span class="switch">
      <input type="checkbox" :checked="item.value" @change="item.value = $event.target.checked; item.save(item.value)">
      <span></span>
    </span>
  </label>
  <div v-else-if="item.kind === 'segment'" class="seg tw:max-w-full tw:flex-wrap" role="group" :aria-label="item.label">
    <button v-for="[value, label] in item.options" :key="value" type="button"
      :class="{ on: (item.current?.() ?? item.value) === value }"
      :aria-pressed="(item.current?.() ?? item.value) === value"
      :data-think-length-option="item.thinking ? value : undefined" @click="choose(value)">{{ label }}</button>
  </div>
  <select v-else-if="item.kind === 'select'" :id="controlId" class="select" :value="item.value" @change="change">
    <option v-for="[value, label] in item.options" :key="value" :value="value">{{ label }}</option>
  </select>
  <textarea v-else-if="item.kind === 'textarea'" :id="controlId" :class="item.class" v-bind="item.attrs" :value="item.value" @input="input" @change="change"></textarea>
  <div v-else-if="item.kind === 'range'" class="sld">
    <input :id="controlId" type="range" v-bind="item.attrs" :value="item.value" :style="{ '--p': progress }" @input="input" @change="change">
    <output class="sld-v" :for="controlId">{{ item.format(item.value) }}</output>
  </div>
  <input v-else-if="item.kind === 'input'" :id="controlId" :class="item.class" v-bind="item.attrs" :value="item.value" @input="input" @change="change">
  <small v-else-if="item.kind === 'note'" class="muted">{{ item.text }}</small>
  <button v-else-if="item.kind === 'button'" type="button" :class="item.class" @click="item.run">
    <span v-if="item.icon" class="tw:contents" v-html="item.icon"></span>{{ item.text }}
  </button>
  <SettingsMemory v-else-if="item.kind === 'memory'" :model="item.model" />
  <SettingsSchedules v-else-if="item.kind === 'schedules'" :model="item.model" />
  <SettingsPortable v-else-if="item.kind === 'portable'" :model="item.model" />
  <SettingsBackup v-else-if="item.kind === 'backup'" :model="item.model" />
  <SettingsUpdates v-else-if="item.kind === 'updates'" :model="item.model" />
  <SettingsWorkflows v-else-if="item.kind === 'workflows'" :model="item.model" />
  <SettingsCloud v-else-if="item.kind === 'cloud'" :model="item.model" />
  <SettingsSandbox v-else-if="item.kind === 'sandbox'" :model="item.model" />
  <SettingsApi v-else-if="item.kind === 'apis'" :model="item.model" />
  <SettingsRouting v-else-if="item.kind === 'routing'" :model="item.model" />
  <SettingsEconomy v-else-if="item.kind === 'economy'" :model="item.model" />
  <SettingsNotices v-else-if="item.kind === 'notices'" :model="item.model" />
  <ImageAiFields v-else-if="item.kind === 'image-ai'" :model="item.model" />
</template>

<style scoped>
.set-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.set-action { align-self: flex-start; }
</style>
