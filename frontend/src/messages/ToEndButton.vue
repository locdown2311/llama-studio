<script setup>
// "↓ Ir para o fim" quando você lê mais acima; o ponto mostra que a resposta ainda está chegando.
defineProps({ state: { type: Object, required: true }, label: { type: String, required: true }, icon: { type: String, required: true }, go: { type: Function, required: true } });
</script>

<template>
  <button id="to-end" type="button" class="to-end tw:motion-reduce:transition-none" :class="{ on: state.show, live: state.show && state.live }"
    :title="label" :aria-label="label" :tabindex="state.show ? 0 : -1" :aria-hidden="!state.show" @click="go()" v-html="icon"></button>
</template>
