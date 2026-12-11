<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useVoiceLoop } from './useVoiceLoop.js';
import { speakable, splitSentences } from './speech.js';

// Modo conversa por voz, acima da caixa de mensagem: o anel mostra o volume do microfone e o estado (ouvindo,
// transcrevendo, pensando, falando). Escuta e voz vêm do studio (Whisper local ou NVIDIA; voz do sistema ou
// NVIDIA). A resposta que está chegando (`state.reply`) é falada frase por frase.
const props = defineProps({ state: { type: Object, required: true }, labels: { type: Object, required: true }, icons: { type: Object, required: true }, services: { type: Object, required: true } });
const loop = useVoiceLoop(props.services);
const v = loop.state;
const settingsOpen = ref(false);
let spoken = 0;  // quantos caracteres da resposta atual já foram para a fila da voz
let replyKey = '';

watch(() => props.state.on, async (on) => {
  if (on) {
    if (!(await loop.start())) props.state.on = false;
  } else loop.stop();
});
onBeforeUnmount(() => loop.stop());

// a resposta chegando: { key, text, done }. Fala só o que é novo; no fim, o resto.
watch(() => props.state.reply, (r) => {
  if (!r || !props.state.on) return;
  if (r.key !== replyKey) { replyKey = r.key; spoken = 0; }
  const text = speakable(r.text);
  if (text.length < spoken) spoken = 0;
  const { done, rest } = splitSentences(text.slice(spoken), r.done);
  for (const s of done) loop.speak(s);
  spoken = text.length - rest.length;
  if (r.done && !done.length) loop.idle();
});

const label = computed(() => ({
  listening: props.labels.listening, hearing: props.labels.hearing, transcribing: props.labels.transcribing,
  waiting: props.labels.waiting, speaking: props.labels.speaking, off: props.labels.off,
})[v.status] || '');
const ring = computed(() => `${Math.round(3 + v.level * 12)}px`);
defineExpose({ loop });
</script>

<template>
  <Transition enter-from-class="tw:opacity-0 tw:translate-y-1" enter-active-class="tw:transition tw:duration-150 tw:motion-reduce:transition-none"
    leave-to-class="tw:opacity-0" leave-active-class="tw:transition-opacity tw:duration-100 tw:motion-reduce:transition-none">
    <section v-if="state.on" id="voice-mode" class="tw:relative tw:mb-[8px] tw:flex tw:items-center tw:gap-[10px] tw:rounded-[12px] tw:border tw:border-(--line) tw:bg-(--card) tw:px-[12px] tw:py-[8px] tw:text-(--text)"
      role="region" :aria-label="labels.title" :data-status="v.status">
      <span class="tw:relative tw:grid tw:h-[32px] tw:w-[32px] tw:shrink-0 tw:place-items-center" aria-hidden="true">
        <span class="tw:absolute tw:inset-0 tw:rounded-full tw:bg-(--accent-soft) tw:transition-[box-shadow] tw:duration-100 tw:motion-reduce:transition-none"
          :class="{ 'tw:animate-pulse': v.status === 'waiting' || v.status === 'transcribing' }"
          :style="{ boxShadow: `0 0 0 ${v.status === 'hearing' || v.status === 'listening' ? ring : '0px'} color-mix(in srgb, var(--accent) 22%, transparent)` }"></span>
        <span v-if="v.status === 'hearing'" class="voice-bars">
          <i v-for="(weight, index) in [.45, .8, 1, .7, .4]" :key="index" :style="{ transform: 'scaleY(' + (.16 + weight * Math.min(.84, v.level * 2)) + ')' }"></i>
        </span>
        <span v-else class="tw:relative tw:text-(--accent) tw:[&_svg]:h-[16px] tw:[&_svg]:w-[16px]" v-html="v.status === 'speaking' ? icons.volume : icons.mic"></span>
      </span>
      <div class="tw:min-w-0 tw:flex-1">
        <div class="tw:text-[13px] tw:font-semibold" role="status" aria-live="polite">{{ label }}</div>
        <div class="tw:truncate tw:text-[12.5px] tw:text-(--muted)" :title="v.speaking || v.heard">
          {{ v.error ? labels.error(v.error) : v.speaking || (v.heard ? labels.heard(v.heard) : labels.hint) }}
        </div>
      </div>
      <button v-if="v.status === 'speaking'" type="button" class="btn sm" @click="loop.stopSpeaking()">{{ labels.quiet }}</button>
      <button type="button" class="icon-btn sm" :title="labels.settings" :aria-label="labels.settings" :aria-expanded="String(settingsOpen)"
        @click="settingsOpen = !settingsOpen" v-html="icons.sliders"></button>
      <button type="button" class="btn sm" @click="state.on = false">{{ labels.end }}</button>
      <slot v-if="settingsOpen" name="settings" :close="() => (settingsOpen = false)" :speak-test="(t) => loop.speak(t)"></slot>
    </section>
  </Transition>
</template>
