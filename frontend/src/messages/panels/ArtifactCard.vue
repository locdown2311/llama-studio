<script setup>
// Artefato criado ou atualizado pela ferramenta: um cartão que abre no painel.
defineProps({ art: { type: Object, required: true } });
</script>

<template>
  <button type="button" class="art-card" @click.stop="art.open()">
    <span class="art-card-ico" v-html="art.icon"></span>
    <span class="art-card-main"><b>{{ art.title }}</b><span class="muted">{{ art.sub }}</span></span>
    <span class="art-card-open">{{ art.openLabel }}</span>
  </button>
</template>
