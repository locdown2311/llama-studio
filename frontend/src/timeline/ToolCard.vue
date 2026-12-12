<script setup>
import AgentGroupCard from '../messages/AgentGroupCard.vue';
import { computed, ref, watch } from 'vue';
import ToolStatus from '../ToolStatus.vue';
import ToolBody from './tool/ToolBody.vue';
import WebCards from './tool/WebCards.vue';
import RunOnChip from './tool/RunOnChip.vue';
import PagePreviewCard from '../messages/panels/PagePreviewCard.vue';
import ArtifactCard from '../messages/panels/ArtifactCard.vue';

// Cartão de uma chamada de ferramenta. A moldura e o cabeçalho (ícone, nome, servidor, resumo dos argumentos,
// aprovação do auditor, estado com relógio) são Vue; abrir e fechar é estado do componente, guardado para os
// próximos desenhos. O corpo é o ToolBody; os links da pesquisa, a prévia e o cartão de artefato ainda vêm do
// código antigo e são atualizados no lugar.
const props = defineProps({ tool: { type: Object, required: true }, icons: { type: Object, required: true } });
const approvals = computed(() => props.tool.body.filter(b => b.approval || b.ask));
const details = computed(() => props.tool.body.filter(b => !b.approval && !b.ask));
const open = ref(props.tool.open);
watch(() => props.tool.open, (v) => { open.value = v; });
function toggle() {
  open.value = !open.value;
  props.tool.toggle(open.value);
}
</script>

<template>
  <div class="tool" :class="[tool.cls, { open }]" :data-id="tool.id">
    <div v-if="tool.group" class="tool-card agent-tool">
      <AgentGroupCard :card="tool.group" :icons="icons">
        <details v-if="details.length" class="agent-details">
          <summary>{{ tool.group.details }}</summary>
          <ToolBody :body="details" :icons="icons" />
        </details>
      </AgentGroupCard>
      <ToolBody v-if="approvals.length" :body="approvals" :icons="icons" />
    </div>
    <div v-else class="tool-card">
      <button type="button" class="tool-head" :aria-expanded="String(open)" @click="toggle">
        <span class="tool-ico" v-html="tool.head.icon"></span>
        <span class="tool-name">{{ tool.head.name }}</span>
        <span v-if="tool.head.server" class="tool-server">{{ tool.head.server }}</span>
        <span class="tool-sub" :title="tool.head.subTitle || null">{{ tool.head.sub }}</span>
        <RunOnChip v-if="tool.head.runOn" :chip="tool.head.runOn" :icons="icons" />
        <span v-if="tool.head.audit" class="audit-chip" :title="tool.head.audit" v-html="icons.shield"></span>
        <span class="tw:contents" data-message-view="tool-status"><ToolStatus :model="tool.head.status" /></span>
        <span class="tw:contents" v-html="tool.head.chev"></span>
      </button>
      <WebCards v-if="tool.web" :web="tool.web" />
      <ToolBody :body="tool.body" :icons="icons" />
    </div>
    <PagePreviewCard v-if="tool.preview" :card="tool.preview" :icons="icons" />
    <ArtifactCard v-if="tool.artifact" :art="tool.artifact" />
  </div>
</template>
