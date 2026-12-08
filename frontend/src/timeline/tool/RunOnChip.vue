<script setup>
// Onde o subagente rodou: modelo local (num slot separado) ou uma API, com os tokens gastos.
defineProps({ chip: { type: Object, required: true }, icons: { type: Object, required: true } });
</script>

<template>
  <span class="tag run-on tw:whitespace-nowrap" :class="{ api: chip.api }" :title="chip.title" :aria-label="chip.title"><span class="tw:contents" v-html="icons[chip.api ? 'globe' : 'cpu']"></span>{{ chip.text }}<span v-if="chip.moved" class="tw:opacity-75" aria-hidden="true"> ↪</span></span>
</template>
