<script setup>
import { useBusyAction } from './useBusyAction.js';

// Erro da resposta. No último bloco, sem nada rodando: "Tentar de novo" ou "Continuar".
defineProps({ block: { type: Object, required: true }, icons: { type: Object, required: true } });
const { busy, act } = useBusyAction();
</script>

<template>
  <div class="err-box" :class="{ 'loop-choice': block.switchModel }" :data-start="block.start" data-kind="error" role="alert">
    <span class="tw:contents" aria-hidden="true" v-html="icons.alert"></span>
    <div>{{ block.text }}</div>
    <button v-if="block.switchModel" type="button" class="btn sm" @click="block.switchModel.run">{{ block.switchModel.label }}</button>
    <button v-if="block.action" type="button" class="btn sm" :disabled="busy.has('a')" @click="act('a', block.action.run)">
      <span class="tw:contents" aria-hidden="true" v-html="icons[block.action.icon]"></span>{{ block.action.label }}
    </button>
  </div>
</template>
