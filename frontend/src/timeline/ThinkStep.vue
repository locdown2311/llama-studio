<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';

// Raciocínio do modelo: fechado por padrão, também enquanto pensa. Pensando, o título troca de frase a cada 4 s
// ("Pensando...", "Organizando as ideias...", "Quase lá...") e mostra quantas palavras já foram, para dar a
// sensação de progresso sem o texto correndo na tela; um clique abre o raciocínio. O estado é gravado no clique,
// antes do navegador abrir ou fechar, para o próximo desenho já respeitar.
const props = defineProps({ think: { type: Object, required: true }, icons: { type: Object, required: true } });
function clicked(e) { props.think.toggle(!e.currentTarget.parentElement.open); }

const STEP_MS = 4000;
const now = ref(Date.now());
let timer = 0;
const start = Date.now();
watch(() => props.think.live, (live) => {
  clearInterval(timer);
  if (live) timer = setInterval(() => { now.value = Date.now(); }, 1000);
}, { immediate: true });
onBeforeUnmount(() => clearInterval(timer));

const label = computed(() => {
  const list = props.think.phrases;
  if (!props.think.live || !list?.length) return props.think.label;
  const n = Math.floor((now.value - (props.think.since || start)) / STEP_MS);
  if (n < list.length) return list[Math.max(0, n)];
  // passou da lista: alterna as duas últimas ("Quase lá...", "Só mais um pouco...")
  return list[list.length - 2 + ((n - list.length) % 2 === 0 ? 0 : 1)] ?? list.at(-1);
});
</script>

<template>
  <details class="think" :class="{ live: think.live }" :open="think.open">
    <summary @click="clicked">
      <span class="tw:contents" v-html="icons.chev"></span>
      <Transition name="think-lbl" mode="out-in">
        <span :key="label" class="lbl" aria-live="polite">{{ label }}</span>
      </Transition>
      <span v-if="think.count" class="think-n">{{ think.count }}</span>
    </summary>
    <div class="think-body" :data-key="think.key">{{ think.text }}</div>
  </details>
</template>
