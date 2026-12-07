<script setup>
defineProps({ runs: { type: Array, required: true } });
</script>

<template>
  <div v-if="runs.length" class="plug-runs tw:min-w-0">
    <div v-for="([label, command], index) in runs" :key="index" class="plug-run">
      <b>{{ label }}</b><code>{{ command }}</code>
    </div>
  </div>
</template>
