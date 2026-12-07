<script setup>
import { ref } from 'vue';
import ServerActions from './ServerActions.vue';

defineProps({ stage: Object, labels: Object, icons: Object });
const reload = ref(0);
</script>

<template>
  <div class="vid-stage" :class="{ watch: stage.mode === 'watch', idle: ['idle', 'error', 'loading'].includes(stage.mode) }">
    <template v-if="stage.mode === 'watch'">
      <div class="vid-stage-bar">
        <b>{{ stage.file }}</b><span class="spacer"></span>
        <a class="btn sm" :href="stage.download" :download="stage.name">
          <span class="tw:contents" aria-hidden="true" v-html="icons.download"></span>{{ labels.download }}
        </a>
        <ServerActions :actions="stage.actions" />
      </div>
      <div class="vid-stage-media">
        <img v-if="stage.media === 'image'" :src="stage.url" :alt="stage.file">
        <audio v-else-if="stage.media === 'audio'" :src="stage.url" controls></audio>
        <video v-else :src="stage.url" controls autoplay></video>
      </div>
    </template>
    <template v-else-if="stage.mode === 'live'">
      <iframe id="vid-frame" :key="reload" :src="stage.url" :title="labels.preview" allow="autoplay; fullscreen; clipboard-write"></iframe>
      <div class="vid-preview-foot">
        <small class="muted">{{ stage.detail }}</small>
        <button type="button" class="link small" @click="reload++">
          <span class="tw:contents" aria-hidden="true" v-html="icons.refresh"></span>{{ labels.reload }}
        </button>
        <a class="small" :href="stage.url" target="_blank" rel="noopener">
          <span class="tw:contents" aria-hidden="true" v-html="icons.external"></span>{{ labels.openExternal }}
        </a>
      </div>
    </template>
    <div v-else class="vid-stage-empty" :class="{ 'vid-start': stage.mode !== 'idle' }">
      <span :class="stage.mode === 'loading' ? 'vid-spin' : 'tw:contents'" aria-hidden="true" v-html="stage.icon"></span>
      <p v-if="stage.mode !== 'idle'"><b>{{ stage.title }}</b> <span class="muted">{{ stage.detail }}</span></p>
      <p v-else>{{ stage.detail }}</p>
      <template v-if="stage.mode === 'loading'">
        <small class="muted">{{ labels.loadingHelp }}</small>
        <details class="vid-start-more">
          <summary>{{ labels.log }}</summary><pre class="vid-start-log">{{ stage.log }}</pre>
        </details>
      </template>
      <pre v-else-if="stage.log" class="vid-start-log">{{ stage.log }}</pre>
      <div v-if="stage.actions?.length" class="row"><ServerActions :actions="stage.actions" /></div>
    </div>
  </div>
</template>
