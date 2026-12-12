<script setup>
import { useBusyAction } from './useBusyAction.js';

// Erro da resposta. No último bloco, sem nada rodando: "Tentar de novo" ou "Continuar".
defineProps({ block: { type: Object, required: true }, icons: { type: Object, required: true } });
const { busy, act } = useBusyAction();
</script>

<template>
  <div class="err-box" :class="{ 'loop-choice': block.switchModel }" :data-start="block.start" data-kind="error" role="alert">
    <span class="tw:contents" aria-hidden="true" v-html="icons.alert"></span>
    <div class="failure-details">
      <div>{{ block.text }}</div>
      <template v-if="block.diagnosis">
        <small>{{ block.diagnosis.where }}</small>
        <p>{{ block.diagnosis.hint }}</p>
        <p v-if="block.diagnosis.warning">{{ block.diagnosis.warning }}</p>
      </template>
    </div>
    <button v-if="block.switchModel" type="button" class="btn sm" @click="block.switchModel.run">{{ block.switchModel.label }}</button>
    <button v-if="block.action" type="button" class="btn sm" :disabled="busy.has('a')" @click="act('a', block.action.run)">
      <span class="tw:contents" aria-hidden="true" v-html="icons[block.action.icon]"></span>{{ block.action.label }}
    </button>
  </div>
</template>

<style scoped>
.err-box { flex-wrap:wrap; }
.failure-details { flex:1 1 240px; min-width:0; overflow-wrap:anywhere; }
.failure-details small { display:block; margin-top:6px; color:var(--muted); }
.failure-details p { margin:4px 0 0; color:var(--text); }
</style>
