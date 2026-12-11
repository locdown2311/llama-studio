<script setup>
import { ref } from 'vue';

defineProps({ model: Object });
const mode = ref('preview');
</script>

<template>
  <div class="wp-head">
    <span class="tw:grid tw:w-[15px]" :style="{ color: model.color }" aria-hidden="true" v-html="model.icon"></span>
    <span class="wp-name" :title="model.path">{{ model.name }}</span>
    <button v-for="button in model.actions" :key="button.id" class="icon-btn sm" type="button"
      :title="button.label" :aria-label="button.label" @click="button.run" v-html="button.icon"></button>
  </div>
  <div class="wp-body">
    <div v-if="model.note" class="wp-note" :aria-busy="!!model.loading" role="status">{{ model.note }}</div>
    <template v-else>
      <template v-if="model.preview">
        <div class="prev-tabs wp-tabs">
          <button type="button" :class="{ on: mode === 'preview' }" :aria-pressed="mode === 'preview'" @click="mode = 'preview'">{{ model.preview.visual }}</button>
          <button type="button" :class="{ on: mode === 'code' }" :aria-pressed="mode === 'code'" @click="mode = 'code'">{{ model.preview.code }}</button>
          <span class="spacer"></span>
          <button v-for="button in model.preview.actions" :key="button.id" class="prev-tool" type="button"
            :title="button.label" :aria-label="button.label" @click="button.run" v-html="button.icon"></button>
        </div>
        <div v-show="mode === 'preview'" class="wp-prev">
          <iframe v-if="model.preview.doc != null" class="prev-frame" :sandbox="model.preview.sandbox"
            referrerpolicy="no-referrer" allow="fullscreen; clipboard-write; autoplay" :title="model.preview.title" :srcdoc="model.preview.doc"></iframe>
          <div v-else class="wp-note" role="status">{{ model.preview.note }}</div>
        </div>
      </template>
      <pre v-show="!model.preview || mode === 'code'"><code class="hljs" v-html="model.highlighted"></code></pre>
    </template>
  </div>
</template>
