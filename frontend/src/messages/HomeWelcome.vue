<script setup>
import LlamaMark from '../LlamaMark.vue';
defineProps({ welcome: { type: Object, required: true }, icons: { type: Object, required: true } });
</script>

<template>
  <div class="msg-block" data-kind="empty">
    <div class="empty" :class="welcome.starters ? 'simple-empty' : 'home-hero'">
      <LlamaMark class="empty-mark" />
      <h2>{{ welcome.title }}</h2>
      <p v-if="welcome.description">{{ welcome.description }}</p>
      <div v-if="welcome.starters" class="starters">
        <button v-for="starter in welcome.starters" :key="starter.icon" type="button" class="starter" @click="welcome.use(starter.text)">
          <span class="tw:contents" aria-hidden="true" v-html="icons[starter.icon] || icons.chat"></span><span>{{ starter.text }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
