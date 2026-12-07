<script setup>
// Onde o subagente rodou: modelo local (num slot separado) ou uma API, com os tokens gastos.
defineProps({ chip: { type: Object, required: true }, icons: { type: Object, required: true } });
</script>

<template>
  <span class="tag run-on" :class="{ api: chip.api }" :title="chip.title"><span class="tw:contents" v-html="icons[chip.api ? 'globe' : 'cpu']"></span>{{ chip.text }}</span>
</template>
