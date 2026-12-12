<script setup>
import WebCards from '../timeline/tool/WebCards.vue';
import { useBusyAction } from './useBusyAction.js';

// Aviso no meio da conversa (habilidade sugerida, modelo trocado, ...), com ações opcionais.
defineProps({ block: { type: Object, required: true }, icons: { type: Object, required: true } });
const { busy, act } = useBusyAction();
</script>

<template>
  <details v-if="block.research" class="research-progress tw:min-w-0" :data-start="block.start" data-kind="notice">
    <summary class="tw:flex tw:items-center tw:gap-2 tw:cursor-pointer">
      <span aria-hidden="true" class="research-icon" :class="{ active: block.research.active }" v-html="icons.search"></span>
      <span class="tw:min-w-0 tw:flex-1">
        <span role="status" class="tw:block tw:break-words">{{ block.research.status }}</span>
        <small class="tw:block muted">{{ block.research.count }}</small>
      </span>
      <span aria-hidden="true" class="research-arrow">›</span>
    </summary>
    <div class="research-body">
      <small class="muted">{{ block.research.summary }}</small>
      <WebCards v-if="block.research.web" :web="block.research.web" />
    </div>
    <small v-if="block.research.warning" class="tw:block">{{ block.research.warning }}</small>
  </details>
  <div v-else class="notice-line" :data-start="block.start" data-kind="notice">
    <span class="tw:contents" aria-hidden="true" v-html="icons[block.icon] || icons.sparkles"></span>
    <span>{{ block.text }}</span>
    <button v-for="a in block.actions" :key="a.label" type="button" class="btn sm" :class="{ primary: a.primary }"
      :disabled="busy.has(a.label)" @click="act(a.label, a.run)">{{ a.label }}</button>
    <small v-if="block.note" class="muted">{{ block.note }}</small>
  </div>
</template>

<style scoped>
.research-progress { margin: 8px auto 14px; max-width: 660px; border: 1px solid var(--line-2); border-radius: 14px; color: var(--text-2); font-size: 13px; overflow-wrap: anywhere; }
summary { padding: 11px 14px; list-style: none; }
summary::-webkit-details-marker { display: none; }
.research-icon { color: var(--accent); flex: none; }
.research-icon :deep(svg) { width: 17px; height: 17px; }
.research-body, details > small { padding: 0 14px 10px; }
.research-body :deep(.web-cards) { padding: 8px 0 0; }
.research-arrow { font-size: 20px; }
details[open] .research-arrow { transform: rotate(90deg); }
@media (prefers-reduced-motion: no-preference) {
  .research-icon.active { animation: scan 1.5s ease-in-out infinite; }
  .research-arrow { transition: transform 160ms ease; }
  details[open] .research-body { animation: reveal 180ms ease-out; }
}
@keyframes scan { 50% { transform: translate(2px, -2px); opacity: .6; } }
@keyframes reveal { from { opacity: 0; transform: translateY(-3px); } }
</style>
