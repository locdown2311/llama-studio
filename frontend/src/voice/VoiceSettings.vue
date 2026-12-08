<script setup>
import { ref } from 'vue';

// Como ouvir e como falar no modo conversa. Local é grátis e não sai do PC; a NVIDIA usa a chave nvapi- de
// Configurações › API externa (voz mais natural; escuta pela nuvem).
const props = defineProps({ cfg: { type: Object, required: true }, labels: { type: Object, required: true }, apis: { type: Array, required: true }, actions: { type: Object, required: true } });
const emit = defineEmits(['close', 'test']);
const voices = ref([]);
const loading = ref(false);
const error = ref('');
async function loadVoices() {
  loading.value = true; error.value = '';
  try { voices.value = await props.actions.voices(props.cfg.api); }
  catch (e) { error.value = e.message || String(e); }
  finally { loading.value = false; }
}
const nvidia = () => props.cfg.listen !== 'local' || props.cfg.speak === 'nvidia';
</script>

<template>
  <div class="tw:absolute tw:right-[8px] tw:bottom-[calc(100%+6px)] tw:z-20 tw:w-[min(340px,calc(100vw-24px))] tw:rounded-[12px] tw:border tw:border-(--line) tw:bg-(--card) tw:p-[12px] tw:shadow-lg"
    role="dialog" :aria-label="labels.settings" @keydown.esc.stop="emit('close')">
    <label class="tw:mb-[8px] tw:block tw:text-[12.5px] tw:text-(--muted)">{{ labels.listen }}
      <select v-model="cfg.listen" class="tw:mt-[3px] tw:block tw:w-full" @change="actions.save()">
        <option value="local">{{ labels.listenLocal }}</option>
        <option value="whisper">{{ labels.listenWhisper }}</option>
        <option value="parakeet">{{ labels.listenParakeet }}</option>
      </select>
    </label>
    <label class="tw:mb-[8px] tw:block tw:text-[12.5px] tw:text-(--muted)">{{ labels.speak }}
      <select v-model="cfg.speak" class="tw:mt-[3px] tw:block tw:w-full" @change="actions.save()">
        <option value="system">{{ labels.speakSystem }}</option>
        <option value="nvidia">{{ labels.speakNvidia }}</option>
      </select>
    </label>
    <template v-if="nvidia()">
      <label class="tw:mb-[8px] tw:block tw:text-[12.5px] tw:text-(--muted)">{{ labels.api }}
        <select v-model="cfg.api" class="tw:mt-[3px] tw:block tw:w-full" @change="actions.save()">
          <option value="">{{ labels.pickApi }}</option>
          <option v-for="a in apis" :key="a.id" :value="a.id">{{ a.name }}</option>
        </select>
      </label>
      <p v-if="!apis.length" class="tw:mb-[8px] tw:text-[12.5px] tw:text-(--warn)">{{ labels.noApi }}</p>
    </template>
    <div v-if="cfg.speak === 'nvidia'" class="tw:mb-[8px]">
      <label class="tw:block tw:text-[12.5px] tw:text-(--muted)">{{ labels.voice }}
        <select v-model="cfg.voice" class="tw:mt-[3px] tw:block tw:w-full" @change="actions.save()" @focus="!voices.length && cfg.api && loadVoices()">
          <option value="">{{ labels.voiceDefault }}</option>
          <option v-if="cfg.voice && !voices.includes(cfg.voice)" :value="cfg.voice">{{ cfg.voice }}</option>
          <option v-for="name in voices" :key="name" :value="name">{{ name }}</option>
        </select>
      </label>
      <small v-if="loading" class="tw:text-(--muted)">{{ labels.loadingVoices }}</small>
      <small v-if="error" class="tw:text-(--err)">{{ error }}</small>
    </div>
    <p class="tw:mb-[10px] tw:text-[12px] tw:text-(--muted)">{{ cfg.listen === 'local' ? labels.privacyLocal : labels.privacyCloud }}</p>
    <div class="tw:flex tw:gap-[8px]">
      <button type="button" class="btn sm" @click="emit('test', labels.testPhrase)">{{ labels.test }}</button>
      <span class="spacer"></span>
      <button type="button" class="btn sm primary" @click="emit('close')">{{ labels.done }}</button>
    </div>
  </div>
</template>
