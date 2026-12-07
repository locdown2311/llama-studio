<script setup>
import { useBusyAction } from './useBusyAction.js';

// Aviso no meio da conversa (habilidade sugerida, modelo trocado, ...), com ações opcionais.
defineProps({ block: { type: Object, required: true }, icons: { type: Object, required: true } });
const { busy, act } = useBusyAction();
</script>

<template>
  <div class="notice-line" :data-start="block.start" data-kind="notice">
    <span class="tw:contents" aria-hidden="true" v-html="icons[block.icon] || icons.sparkles"></span>
    <span>{{ block.text }}</span>
    <button v-for="a in block.actions" :key="a.label" type="button" class="btn sm" :class="{ primary: a.primary }"
      :disabled="busy.has(a.label)" @click="act(a.label, a.run)">{{ a.label }}</button>
    <small v-if="block.note" class="muted">{{ block.note }}</small>
  </div>
</template>
