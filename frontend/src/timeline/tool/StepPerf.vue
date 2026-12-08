<script setup>
import { ref } from 'vue';

// Desempenho de um subagente: uma linha com o total (passos, tempo, tokens e cache) e, ao abrir, cada passo com
// o raciocínio usado, o tempo até o primeiro sinal, o tempo total e os tokens. No celular cada passo quebra em
// duas linhas em vez de virar uma tabela larga.
const props = defineProps({ perf: { type: Object, required: true } });
const open = ref(!!props.perf.open);
function toggle() { open.value = !open.value; props.perf.toggle?.(open.value); }
</script>

<template>
  <div class="step-perf tw:flex tw:flex-col tw:gap-[6px] tw:text-[12.5px]">
    <div class="tw:flex tw:flex-wrap tw:items-center tw:gap-x-[10px] tw:gap-y-[4px]">
      <span class="tw:text-(--text-2)">{{ perf.summary }}</span>
      <button v-if="perf.rows.length" type="button" class="tw:cursor-pointer tw:border-0 tw:bg-transparent tw:p-0 tw:text-[12.5px] tw:text-(--accent) tw:hover:underline" :aria-expanded="open" @click="toggle">
        {{ open ? perf.labels.hide : perf.labels.show }}
      </button>
    </div>
    <ol v-if="open" class="tw:m-0 tw:flex tw:list-none tw:flex-col tw:gap-[4px] tw:p-0">
      <li v-for="r in perf.rows" :key="r.n"
        class="perf-row tw:flex tw:flex-wrap tw:items-center tw:gap-x-[10px] tw:gap-y-[2px] tw:rounded-[8px] tw:border tw:border-(--line) tw:px-[10px] tw:py-[6px]">
        <b class="tw:min-w-[2.2em] tw:tabular-nums">#{{ r.n }}</b>
        <span class="perf-think tw:rounded-[99px] tw:px-[7px] tw:text-[11.5px]" :data-think="r.think">{{ r.thinkLabel }}</span>
        <span class="tw:tabular-nums" :title="perf.labels.first">{{ r.ttft }}</span>
        <span class="tw:tabular-nums tw:font-medium" :title="perf.labels.total">{{ r.ms }}</span>
        <span class="tw:tabular-nums tw:text-(--muted) tw:mobile:basis-full" :title="perf.labels.tokens">{{ r.tokens }}</span>
      </li>
    </ol>
  </div>
</template>
