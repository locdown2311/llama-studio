<script setup>
import SettingsItem from './SettingsItem.vue';
defineProps({ page: { type: Object, required: true } });
</script>

<template>
  <section :id="page.id" class="set-sec">
    <h2 class="set-title">{{ page.title }}</h2>
    <p v-if="page.description" class="set-desc">{{ page.description }}</p>
    <div v-if="page.hits" class="set-results">
      <button v-for="(hit, index) in page.hits" :key="index" type="button" class="set-hit" @click="hit.open">
        <span class="set-hit-t">{{ hit.title }}</span><span class="set-hit-w">{{ hit.where }}</span>
        <span v-if="hit.description" class="set-hit-d">{{ hit.description }}</span>
      </button>
    </div>
    <template v-else>
      <SettingsItem v-for="(item, index) in page.body" :key="`${page.id}:${item.key ?? index}`" :item="item" />
    </template>
  </section>
</template>
