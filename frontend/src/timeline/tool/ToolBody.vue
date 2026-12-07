<script setup>
import ToolSection from './ToolSection.vue';
import { useBusyAction } from '../../messages/useBusyAction.js';
import { useLegacyPatch } from '../../messages/legacy.js';

// Corpo do cartão de ferramenta: as seções (argumentos, resultado, subagentes...), o ponto de restauração,
// o parecer do auditor e os pedidos de permissão (do modelo e dos subagentes). A pergunta ao usuário (ask_user)
// ainda vem do código antigo.
defineProps({ body: { type: Array, required: true }, icons: { type: Object, required: true } });
const { busy, act } = useBusyAction();
const vLegacy = useLegacyPatch();
</script>

<template>
  <div class="tool-body">
    <template v-for="(b, i) in body" :key="b.key || i">
      <div v-if="b.node" v-legacy="b.node" class="tw:contents"></div>
      <ToolSection v-else-if="b.sec" :sec="b.sec" :icons="icons" />
      <div v-else-if="b.note" class="cp-row">
        <span class="tw:contents" v-html="icons[b.note.icon]"></span><span>{{ b.note.text }}</span>
        <button v-for="a in b.note.actions" :key="a.label" type="button" class="btn sm" :disabled="busy.has(b.key + a.label)"
          @click="act(b.key + a.label, a.run)">{{ a.label }}</button>
      </div>
      <div v-else-if="b.audit" class="audit" :class="['r-' + b.audit.risk, { ok: b.audit.ok }]">
        <span class="audit-ico" v-html="icons.shield"></span>
        <span class="audit-main"><b>{{ b.audit.title }}</b><span>{{ b.audit.reason }}</span></span>
      </div>
      <div v-else-if="b.approval" class="approval" role="group" :aria-label="b.approval.text">
        <span>{{ b.approval.text }}</span>
        <button v-for="a in b.approval.actions" :key="a.label" type="button" class="btn sm" :class="a.cls" :title="a.title || null"
          @click="a.run()">{{ a.label }}</button>
      </div>
    </template>
  </div>
</template>
