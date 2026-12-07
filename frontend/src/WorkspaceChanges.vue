<script setup>
defineProps({ model: Object });

function refreshPatches(element, value) {
  const active = document.activeElement?.closest('.chg-file > summary');
  const activePath = element.contains(active) ? active.title : null;
  element.replaceChildren(...(value?.build() || []));
  if (activePath) [...element.querySelectorAll('.chg-file > summary')].find((row) => row.title === activePath)?.focus({ preventScroll: true });
}

const vPatches = {
  mounted(element, { value }) { refreshPatches(element, value); },
  updated(element, { value, oldValue }) { if (value !== oldValue) refreshPatches(element, value); },
};
</script>

<template>
  <p v-if="model.note" class="res-empty" role="status">{{ model.note }}</p>
  <div v-patches="model.patches" class="tw:contents"></div>
  <p v-if="model.empty" class="res-empty">{{ model.empty }}</p>
  <details v-for="section in model.sections" :key="section.id" class="res-sec" :open="!!section.files.length">
    <summary class="res-head"><b>{{ section.title }}</b><span class="muted small">{{ section.files.length }}</span></summary>
    <div class="res-list">
      <button v-for="file in section.files" :key="file.key" type="button" class="res-item" :title="file.detail" @click="file.open">
        <span class="res-ico" aria-hidden="true" v-html="file.icon"></span>
        <span class="conv-text"><span class="conv-name">{{ file.name }}</span><span class="conv-prev">{{ file.detail }}</span></span>
        <span v-if="file.badge" class="change-badge" :class="file.badge.kind" role="img" :title="file.badge.label"
          :aria-label="file.badge.label">{{ file.badge.mark }}</span>
      </button>
      <button v-if="section.action" type="button" class="btn sm" @click="section.action.run">
        <span class="tw:contents" aria-hidden="true" v-html="section.action.icon"></span>{{ section.action.label }}
      </button>
    </div>
  </details>
</template>
