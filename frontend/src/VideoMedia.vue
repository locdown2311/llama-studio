<script setup>
import { ref } from 'vue';
import ServerActions from './ServerActions.vue';

const props = defineProps({ media: Object, upload: Object, labels: Object, icons: Object });
const picker = ref(null);

function choose(event) {
  const files = Array.from(event.target.files);
  event.target.value = '';
  if (files.length) props.media.add(files);
}
</script>

<template>
  <section class="vid-sec vid-media">
    <div class="vid-sec-head">
      <h3 class="sec-title" :title="labels.mediaHelp">{{ labels.media }}</h3><span class="spacer"></span>
      <button type="button" class="btn sm" :disabled="!media.ready || !!upload" @click="picker?.click()">
        <span class="tw:contents" aria-hidden="true" v-html="icons.add"></span>{{ labels.add }}
      </button>
      <input ref="picker" type="file" multiple accept="video/*,audio/*,image/*" hidden @change="choose">
    </div>
    <div v-if="upload" id="vid-up">
      <small class="muted">{{ upload.text }}</small><div class="vid-bar" role="progressbar" :aria-label="upload.text" :aria-valuenow="upload.percent">
        <i :style="{ width: upload.percent + '%' }"></i>
      </div>
    </div>
    <template v-if="media.items.length">
      <div class="vid-media-opts">
        <small class="muted">{{ labels.captions }}</small>
        <select class="select sm" :title="labels.model" :aria-label="labels.model" :value="media.model" @change="media.setModel($event.target.value)">
          <option v-for="[id, name] in media.models" :key="id" :value="id">{{ name }}</option>
        </select>
        <select class="select sm" :title="labels.language" :aria-label="labels.language" :value="media.language" @change="media.setLanguage($event.target.value)">
          <option v-for="[id, name] in labels.languages" :key="id" :value="id">{{ name }}</option>
        </select>
        <small v-if="!media.whisperInstalled" class="muted">{{ labels.installWhisper }}</small>
      </div>
      <div class="vid-media-list">
        <div v-for="item in media.items" :key="item.path" class="vid-media-item" :class="{ on: item.selected }">
          <button type="button" class="vm-thumb tw:border-0 tw:p-0" :title="labels.watch" :aria-label="item.name" @click="item.watch">
            <img v-if="item.kind === 'image'" :src="item.src" alt="" loading="lazy">
            <video v-else-if="item.kind === 'video'" :src="item.src" preload="metadata" muted></video>
            <span v-else class="vm-ico" aria-hidden="true" v-html="item.icon"></span>
          </button>
          <div class="vm-main"><b :title="item.path">{{ item.name }}</b><small class="muted">{{ item.detail }}</small></div>
          <div class="vm-acts">
            <a v-if="item.captions" class="tag ok" :href="item.captions" :title="labels.downloadCaptions">{{ labels.captionTag }}</a>
            <ServerActions :actions="item.actions" />
          </div>
        </div>
      </div>
    </template>
    <div v-else-if="media.loaded" class="muted small">{{ labels.noMedia }}</div>
  </section>
</template>
