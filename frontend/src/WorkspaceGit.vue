<script setup>
import GitFileRow from './GitFileRow.vue';

defineProps({ model: Object, writing: Boolean });
</script>

<template>
  <p v-if="model.note" :aria-busy="!!model.loading" class="res-empty" role="status">{{ model.note }}</p>
  <template v-if="model.ready">
    <div class="git-branch">
      <span class="tw:contents" aria-hidden="true" v-html="model.icon"></span><strong>{{ model.branch }}</strong>
      <button v-if="model.commit" class="btn sm" type="button" :disabled="writing" @click="model.commit">{{ model.commitLabel }}</button>
    </div>
    <p v-if="model.rootNote" class="res-empty" role="status">{{ model.rootNote }}</p>
    <section v-for="section in model.sections" :key="section.id" class="git-section">
      <h3>{{ section.title }}<span class="muted">{{ section.files.length }}</span></h3>
      <GitFileRow v-for="file in section.files" :key="file.path" :file="file" :writing="writing" />
    </section>
    <p v-if="model.footer" class="res-empty" role="status">{{ model.footer }}</p>
  </template>
</template>
