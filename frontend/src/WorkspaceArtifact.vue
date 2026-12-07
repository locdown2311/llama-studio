<script setup>
defineProps({ model: Object });

const vArtifact = {
  mounted(element, { value }) { element.replaceChildren(value.build()); },
  updated(element, { value, oldValue }) {
    if (value.key !== oldValue.key) element.replaceChildren(value.build());
  },
};
</script>

<template>
  <template v-if="model.empty">
    <div class="art-empty muted">{{ model.empty }}</div>
    <button class="btn sm" type="button" @click="model.list.run">
      <span class="tw:contents" aria-hidden="true" v-html="model.list.icon"></span>{{ model.list.label }}
    </button>
  </template>
  <template v-else-if="model.content">
    <div class="art-head">
      <span class="tw:contents" aria-hidden="true" v-html="model.icon"></span>
      <div class="art-title"><b :title="model.title">{{ model.title }}</b><span class="muted">{{ model.kind }}</span></div>
      <select class="select sm" :title="model.versionLabel" :aria-label="model.versionLabel" :value="model.version"
        @change="model.selectVersion(Number($event.target.value))">
        <option v-for="version in model.versions" :key="version.id" :value="version.id">{{ version.text }}</option>
      </select>
      <button v-for="action in model.actions" :key="action.id" class="icon-btn sm" type="button" :title="action.label"
        :aria-label="action.label" @click="action.run" v-html="action.icon"></button>
    </div>
    <template v-if="model.oldVersion">
      <div class="art-old">{{ model.oldVersion }}</div>
      <button class="btn sm" type="button" @click="model.latest">{{ model.latestLabel }}</button>
    </template>
    <div v-artifact="model.content" class="art-body"></div>
  </template>
</template>
