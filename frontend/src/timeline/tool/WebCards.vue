<script setup>
// Resultados da pesquisa (ou a página lida) como links; abrem no navegador do sistema só se você clicar.
defineProps({ web: { type: Object, required: true } });
const hideIcon = (e) => e.target.remove();
</script>

<template>
  <div class="web-cards" :class="{ one: web.one }">
    <a v-for="(r, i) in web.links" :key="r.url + i" class="web-card" :href="r.url" target="_blank" rel="noopener" :title="r.title">
      <span v-if="!web.one" class="web-n">{{ i + 1 }}</span>
      <img class="web-fav" :src="r.fav" alt="" loading="lazy" @error="hideIcon">
      <span class="web-t">{{ r.text }}</span><span class="web-h">{{ r.host }}</span>
    </a>
  </div>
</template>
