<script setup>
import SubagentList from '../timeline/tool/SubagentList.vue';

// Cartão de um grupo de agentes (/coordenar, pesquisa em paralelo, agent_spawn): nome, tipo, quantos agentes,
// tempo e um ponto por agente (cor = estado; o que está rodando pulsa). Tocar abre a lista com os passos e o
// Abrir de cada agente. Os dados vêm prontos a cada redesenho: o cartão só mostra.
defineProps({ card: { type: Object, required: true }, icons: { type: Object, required: true } });
</script>

<template>
  <div class="agc" :class="{ live: card.live, open: card.open }">
    <button type="button" class="agc-head" :aria-expanded="String(card.open)" :aria-label="card.title + ' · ' + card.kind + ' · ' + card.count + ' · ' + card.progress" @click="card.toggle()">
      <span class="agc-text">
        <span class="agc-title" :title="card.title">{{ card.title }}</span>
        <span class="agc-meta">
          <span>{{ card.kind }}</span><span>{{ card.count }}</span><span v-if="card.time" class="agc-time">{{ card.time }}</span>
        </span>
        <span class="agc-dots" aria-hidden="true">
          <i v-for="d in card.dots" :key="d.key" :class="'d-' + d.status" :title="d.title"></i>
        </span>
      </span>
      <span class="agc-chev" aria-hidden="true" v-html="icons.chev"></span>
    </button>
    <div v-if="card.open" class="agc-body">
      <div class="agc-progress">{{ card.progress }}</div>
      <SubagentList :agents="card.rows" :icons="icons" />
    </div>
  </div>
</template>
