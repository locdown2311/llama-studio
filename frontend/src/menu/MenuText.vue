<script setup>
// Blocos só de texto: cabeçalho (com uma ação opcional), título, caminho, nota, vazio e separador.
defineProps({ block: { type: Object, required: true }, icons: { type: Object, default: null } });
const emit = defineEmits(['run']);
</script>

<template>
  <div v-if="block.type === 'head'" class="pop-head">
    <span>{{ block.text }}</span>
    <button v-if="block.action" type="button" @click="emit('run', block.action)">{{ block.action.label }}</button>
  </div>
  <div v-else-if="block.type === 'title'" class="pop-title">{{ block.text }}</div>
  <div v-else-if="block.type === 'path'" class="pop-path tw:break-all">{{ block.text }}</div>
  <div v-else-if="block.type === 'note'" class="mi-note">{{ block.text }}</div>
  <div v-else-if="block.type === 'empty'" class="pop-empty">{{ block.text }}</div>
  <div v-else class="menu-sep" role="separator"></div>
</template>
