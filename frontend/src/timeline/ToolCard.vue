<script setup>
import { ref, watch } from 'vue';
import ToolStatus from '../ToolStatus.vue';
import ToolBody from './tool/ToolBody.vue';
import { useLegacyPatch } from '../messages/legacy.js';

// Cartão de uma chamada de ferramenta. A moldura e o cabeçalho (ícone, nome, servidor, resumo dos argumentos,
// aprovação do auditor, estado com relógio) são Vue; abrir e fechar é estado do componente, guardado para os
// próximos desenhos. O corpo é o ToolBody; os links da pesquisa, a prévia e o cartão de artefato ainda vêm do
// código antigo e são atualizados no lugar.
const props = defineProps({ tool: { type: Object, required: true }, icons: { type: Object, required: true } });
const open = ref(props.tool.open);
watch(() => props.tool.open, (v) => { open.value = v; });
function toggle() {
  open.value = !open.value;
  props.tool.toggle(open.value);
}
const vLegacy = useLegacyPatch();
</script>

<template>
  <div class="tool" :class="[tool.cls, { open }]" :data-id="tool.id">
    <div class="tool-card">
      <button type="button" class="tool-head" :aria-expanded="String(open)" @click="toggle">
        <span class="tool-ico" v-html="tool.head.icon"></span>
        <span class="tool-name">{{ tool.head.name }}</span>
        <span v-if="tool.head.server" class="tool-server">{{ tool.head.server }}</span>
        <span class="tool-sub" :title="tool.head.subTitle || null">{{ tool.head.sub }}</span>
        <span v-if="tool.head.runOn" v-legacy="tool.head.runOn" class="tw:contents"></span>
        <span v-if="tool.head.audit" class="audit-chip" :title="tool.head.audit" v-html="icons.shield"></span>
        <span class="tw:contents" data-message-view="tool-status"><ToolStatus :model="tool.head.status" /></span>
        <span class="tw:contents" v-html="tool.head.chev"></span>
      </button>
      <div v-if="tool.web" v-legacy="tool.web" class="tw:contents"></div>
      <ToolBody :body="tool.body" :icons="icons" />
    </div>
    <div v-if="tool.preview" v-legacy="tool.preview" class="tw:contents"></div>
    <div v-if="tool.artifact" v-legacy="tool.artifact" class="tw:contents"></div>
  </div>
</template>
