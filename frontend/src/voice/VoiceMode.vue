<script setup>
import VoicePanel from './VoicePanel.vue';
import VoiceSettings from './VoiceSettings.vue';

// Modo conversa por voz: o painel (escuta e fala) e as configurações dele.
defineProps({ state: { type: Object, required: true }, labels: { type: Object, required: true }, icons: { type: Object, required: true },
  services: { type: Object, required: true }, settings: { type: Object, required: true } });
</script>

<template>
  <VoicePanel :state="state" :labels="labels" :icons="icons" :services="services">
    <template #settings="{ close, speakTest }">
      <VoiceSettings :cfg="settings.cfg" :apis="settings.apis()" :labels="labels" :actions="settings" @close="close" @test="speakTest" />
    </template>
  </VoicePanel>
</template>
