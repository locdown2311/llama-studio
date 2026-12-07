<script setup>
import { reactive } from 'vue';

// Faixa de status acima da caixa (segundo plano, meta, especificação, ramo). Uma ação que devolve promessa
// deixa o próprio botão desativado até terminar (antes: o código desativava o botão pelo DOM).
const props = defineProps({
  bar: { type: Object, required: true },
  icons: { type: Object, required: true },
});
const busy = reactive(new Set());

async function act(a) {
  if (busy.has(a.label)) return;
  busy.add(a.label);
  try { await a.run(); } finally { busy.delete(a.label); }
}
</script>

<template>
  <div :id="bar.id" class="bgbar" :class="[bar.cls, { warn: bar.warn }]" role="status">
    <span v-if="bar.spin" class="spin" aria-hidden="true" v-html="icons.loader"></span>
    <span v-else class="tw:contents" aria-hidden="true" v-html="icons[bar.icon] || ''"></span>
    <span class="bg-text" :title="bar.title">{{ bar.text }}</span>
    <span v-if="bar.extra" class="goal-bg" :title="bar.extra.title">
      <span class="spin" aria-hidden="true" v-html="icons.loader"></span>{{ bar.extra.text }}
    </span>
    <span class="spacer"></span>
    <template v-for="a in bar.actions" :key="a.label">
      <button v-if="a.iconOnly" type="button" class="icon-btn sm" :title="a.title || a.label" :aria-label="a.label"
        :disabled="busy.has(a.label)" @click="act(a)" v-html="icons[a.icon]"></button>
      <button v-else type="button" class="btn sm" :class="{ primary: a.primary }" :title="a.title" :disabled="busy.has(a.label)" @click="act(a)">
        <span v-if="a.icon" class="tw:contents" aria-hidden="true" v-html="icons[a.icon]"></span>{{ a.label }}
      </button>
    </template>
  </div>
</template>
