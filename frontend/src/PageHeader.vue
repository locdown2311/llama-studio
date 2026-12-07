<script setup>
defineProps({ title: { type: String, required: true }, lead: { type: String, default: '' } });
</script>

<template>
  <header class="page-head">
    <div><h1>{{ title }}</h1><p v-if="lead" class="lead">{{ lead }}</p></div>
    <div v-if="$slots.default" class="page-actions"><slot /></div>
  </header>
</template>
