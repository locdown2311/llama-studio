<script setup>
import ProofThumb from '../../overlays/ProofThumb.vue';

// O resultado de um agente com a prova (o esboço "Resultado com prova"): a gravação (ou o teste), os passos, os
// arquivos e as pendências, com Ver a prova e Comentar. Sem prova: uma faixa âmbar com Pedir prova.
defineProps({ proof: { type: Object, required: true }, name: { type: String, default: '' } });
</script>

<template>
  <section v-if="proof.kind !== 'missing'" class="pc" :class="{ solo: !proof.shot }" :aria-label="proof.card.title + ': ' + name">
    <ProofThumb v-if="proof.shot" class="pc-thumb" :shot="proof.shot" :more="proof.more" :label="proof.openLabel" @open="proof.open('shots')" />
    <div class="pc-body">
      <div class="pc-head">
        <strong>{{ proof.card.title }}</strong>
        <span class="pc-chip" :class="proof.kind"><span class="tw:contents" aria-hidden="true" v-html="proof.icon"></span><span class="tw:truncate">{{ proof.label }}</span></span>
        <span v-if="proof.card.source" class="pc-src">{{ proof.card.source }}</span>
      </div>
      <ol v-if="proof.card.steps.length" class="pc-steps">
        <li v-for="(s, i) in proof.card.steps" :key="i">{{ s }}</li>
      </ol>
      <dl class="pc-rows">
        <template v-for="r in proof.card.rows" :key="r.k"><dt>{{ r.k }}</dt><dd>{{ r.v }}</dd></template>
      </dl>
      <div class="pc-act">
        <button v-if="proof.open" type="button" class="btn sm pc-see" @click.stop="proof.open()">{{ proof.openLabel }}</button>
        <button v-if="proof.comment" type="button" class="btn ghost sm pc-comment" @click.stop="proof.comment()">{{ proof.commentLabel }}</button>
      </div>
    </div>
  </section>
  <section v-else class="pc-miss" :aria-label="proof.label + ': ' + name">
    <span class="pc-dot" aria-hidden="true"></span>
    <span class="pc-miss-t">{{ proof.card.missing }}</span>
    <button v-if="proof.comment" type="button" class="btn ghost sm" @click.stop="proof.comment()">{{ proof.commentLabel }}</button>
    <button v-if="proof.ask" type="button" class="btn sm pc-ask" @click.stop="proof.ask()">{{ proof.askLabel }}</button>
  </section>
</template>

<style scoped>
.pc { margin: 6px 0 8px 34px; padding: 12px; border-radius: 14px; background: var(--side); display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 14px; animation: pc-in .2s ease; }
.pc.solo { grid-template-columns: minmax(0, 1fr); }
.pc-thumb.proof-thumb { width: 220px; height: 138px; border-radius: 10px; }
.pc-body { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.pc-head { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; min-width: 0; font-size: 13.5px; }
.pc-head strong { font-weight: 600; }
.pc-chip { display: inline-flex; align-items: center; gap: 5px; min-width: 0; max-width: 100%; height: 22px; padding: 0 8px; border-radius: 999px; font-size: 12px; font-weight: 600; background: var(--accent-soft); color: var(--accent-ink, var(--accent)); }
.pc-chip.fail { background: var(--err-soft); color: var(--err); }
.pc-chip :deep(svg) { width: 12px; height: 12px; stroke-width: 2.8; flex: none; }
.pc-src { font-size: 12px; color: var(--muted); }
.pc-steps { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 3px; font-size: 13px; line-height: 1.45; color: var(--text-2); }
.pc-rows { margin: 0; display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 3px 12px; font-size: 13px; }
.pc-rows dt { color: var(--muted); }
.pc-rows dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
.pc-act { display: flex; flex-wrap: wrap; gap: 4px; margin-top: auto; }
.pc-comment { color: var(--accent-ink, var(--accent)); }
.pc-miss { margin: 6px 0 8px 34px; padding: 9px 12px; border-radius: 12px; background: var(--warn-soft); display: flex; align-items: center; flex-wrap: wrap; gap: 6px 10px; font-size: 13px; animation: pc-in .2s ease; }
.pc-dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--warn); }
.pc-miss-t { flex: 1; min-width: 160px; }
.pc-ask { background: var(--bg); }
@keyframes pc-in { from { opacity: 0; transform: translateY(4px); } }
@media (max-width: 600px) {
  .pc, .pc-miss { margin-left: 0; }
  .pc { grid-template-columns: minmax(0, 1fr); }
  .pc-thumb.proof-thumb { width: 100%; height: 150px; }
  .pc-act .btn, .pc-miss .btn { min-height: 40px; }
}
@media (prefers-reduced-motion: reduce) { .pc, .pc-miss { animation: none; } }
</style>
