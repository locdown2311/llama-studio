<script setup>
import { onMounted, ref } from 'vue';

// Miniatura de uma captura da prova: a imagem vem da pasta do agente só quando a miniatura aparece.
const props = defineProps({ shot: { type: Object, required: true }, more: { type: Number, default: 0 }, label: { type: String, default: '' } });
defineEmits(['open']);
const src = ref('');
onMounted(async () => { src.value = await props.shot.load(); });
</script>

<template>
  <button type="button" class="proof-thumb" :aria-label="label" :title="shot.step" @click.stop="$emit('open')">
    <Transition name="proof-fade"><img v-if="src" :src="src" alt=""></Transition>
    <span v-if="more" class="proof-more">+{{ more - 1 }}</span>
  </button>
</template>

<style scoped>
.proof-thumb { position: relative; flex: none; width: 48px; height: 30px; padding: 0; border: 0; border-radius: 6px; overflow: hidden; background: var(--field, #f0f1f3); cursor: zoom-in; }
.proof-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.proof-thumb:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.proof-more { position: absolute; right: 2px; bottom: 2px; padding: 0 4px; border-radius: 4px; background: rgb(0 0 0 / 60%); color: #fff; font-size: 10px; font-weight: 600; line-height: 14px; }
.proof-fade-enter-active { transition: opacity .2s ease; }
.proof-fade-enter-from { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .proof-fade-enter-active { transition: none; } }
</style>
