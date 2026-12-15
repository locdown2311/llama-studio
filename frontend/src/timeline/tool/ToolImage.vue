<script setup>
import { onMounted, ref } from 'vue';

// Imagem do cartão de ferramenta: o texto da imagem (data URL) ou, quando ela já saiu da memória, o caminho com
// load(), que a busca no disco quando o cartão aparece.
const props = defineProps({ image: { type: [String, Object], required: true }, alt: { type: String, default: '' } });
defineEmits(['open']);
const src = ref(typeof props.image === 'string' ? props.image : '');
onMounted(async () => { if (!src.value && props.image?.load) src.value = await props.image.load(); });
</script>

<template>
  <img v-if="src" class="tool-img" :src="src" :alt="alt" @click="$emit('open', src)">
  <span v-else class="tool-img tool-img-wait" aria-hidden="true"></span>
</template>

<style scoped>
.tool-img-wait { display: inline-block; width: 160px; height: 100px; border-radius: 8px; background: var(--hover); }
</style>
