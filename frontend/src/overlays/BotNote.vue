<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';

// Um aviso que some sozinho (o que um robô aprendeu, uma pergunta dele). Com o ponteiro em cima, o tempo para;
// ao sair, sobram 3 s. A barra embaixo mostra o tempo que falta (animação CSS, pausada no .hold).
const props = defineProps({ note: { type: Object, required: true }, icons: { type: Object, required: true }, labels: { type: Object, required: true } });
const emit = defineEmits(['close']);
const hold = ref(false);
let timer = 0;
const arm = (ms) => { clearTimeout(timer); timer = setTimeout(() => emit('close'), ms); };
onMounted(() => arm(props.note.ms));
onBeforeUnmount(() => clearTimeout(timer));
function enter() { clearTimeout(timer); hold.value = true; }
function leave() { hold.value = false; arm(3000); }
function act(a) { a.run(); emit('close'); }
</script>

<template>
  <div class="bot-note" :class="{ hold }" role="status" @mouseenter="enter" @mouseleave="leave" @focusin="enter" @focusout="leave">
    <span class="bn-ico" v-html="icons[note.icon] || icons.check"></span>
    <div class="bn-main">
      <b>{{ note.title }}</b>
      <div class="bn-text">{{ note.text }}</div>
      <div v-if="note.acts?.length" class="bn-acts">
        <button v-for="a in note.acts" :key="a.label" type="button" class="btn sm" :class="{ primary: a.primary }" @click="act(a)">{{ a.label }}</button>
      </div>
    </div>
    <button type="button" class="icon-btn sm bn-x" :aria-label="labels.close" @click="emit('close')" v-html="icons.x"></button>
    <span class="bn-bar" :style="{ animationDuration: note.ms + 'ms' }"></span>
  </div>
</template>
