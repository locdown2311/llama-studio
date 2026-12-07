<script setup>
// Onde a conversa foi compactada: o resumo que o modelo vê fica a um clique (o <details> guarda se está aberto).
defineProps({ mark: { type: Object, required: true }, icons: { type: Object, required: true } });
</script>

<template>
  <details class="compact-mark">
    <summary>
      <span class="tw:contents" aria-hidden="true" v-html="icons.archive"></span>
      <span>{{ mark.text }}</span>
      <span class="cm-see">{{ mark.see }}</span>
    </summary>
    <div class="md" v-html="mark.html"></div>
  </details>
</template>
