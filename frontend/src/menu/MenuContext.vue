<script setup>
// Detalhes do medidor de Contexto: barra com a marca da compactação automática, contas e botão de compactar.
defineProps({ block: { type: Object, required: true }, icons: { type: Object, required: true } });
const emit = defineEmits(['run']);
const width = (n) => `${Math.max(0, Math.min(100, n || 0)).toFixed(0)}%`;
</script>

<template>
  <div class="ctx-bar" :class="block.level">
    <i :style="{ width: width(block.pct) }"></i><em :style="{ left: `${block.at}%` }" :title="block.atLabel"></em>
  </div>
  <div v-for="r in block.rows" :key="r[0]" class="ctx-row"><span>{{ r[0] }}</span><b>{{ r[1] }}</b></div>
  <div v-if="block.parts.length" class="ctx-parts">
    <div v-for="r in block.parts" :key="r[0]" class="ctx-row sub"><span>{{ r[0] }}</span><b>{{ r[1] }}</b></div>
  </div>
  <div v-for="r in block.after" :key="r[0]" class="ctx-row"><span>{{ r[0] }}</span><b>{{ r[1] }}</b></div>
  <div v-if="block.why" class="ctx-why">{{ block.why }}</div>
  <div class="ctx-note">{{ block.note }}</div>
  <button type="button" class="btn sm" :disabled="block.compact.disabled" @click="emit('run', block.compact)">
    <span class="tw:contents" aria-hidden="true" v-html="icons.archive"></span>{{ block.compact.label }}
  </button>
</template>
