<script setup>
// Raciocínio do modelo: aberto enquanto pensa (a não ser que a pessoa feche); depois, como a pessoa deixou.
// O estado é gravado no clique, antes do navegador abrir ou fechar, para o próximo desenho já respeitar.
const props = defineProps({ think: { type: Object, required: true }, icons: { type: Object, required: true } });
function clicked(e) { props.think.toggle(!e.currentTarget.parentElement.open); }
</script>

<template>
  <details class="think" :class="{ live: think.live }" :open="think.open">
    <summary @click="clicked">
      <span class="tw:contents" v-html="icons.chev"></span>
      <span class="lbl">{{ think.label }}</span>
      <span v-if="think.count" class="think-n">{{ think.count }}</span>
    </summary>
    <div class="think-body" :data-key="think.key">{{ think.text }}</div>
  </details>
</template>
