<script setup>
import { computed, ref, watch } from 'vue';
import TimelineStep from './TimelineStep.vue';
import AgentTree from './AgentTree.vue';
import { treeParts } from './agentTree.js';
import ToolGroupIndicator from '../ToolGroupIndicator.vue';

// Visual limpo: passos seguidos viram um bloco "Trabalhando · 5 passos" que abre e fecha. Abrir e fechar é estado
// local (não redesenha a conversa); a escolha fica guardada para os próximos desenhos.
const props = defineProps({ group: { type: Object, required: true }, icons: { type: Object, required: true } });
const open = ref(props.group.open);
watch(() => props.group.open, (v) => { open.value = v; });
const parts = computed(() => treeParts(props.group.steps));
function toggle() {
  open.value = !open.value;
  props.group.toggle(open.value);
}
</script>

<template>
  <div class="grp" :class="{ open, live: group.live, 'has-err': group.err }" :data-k="group.key">
    <button type="button" class="grp-head" :aria-expanded="String(open)" @click="toggle">
      <span class="grp-chev" v-html="icons.chev"></span>
      <span class="tw:contents" data-message-view="tool-group"><ToolGroupIndicator :model="group.model" /></span>
    </button>
    <div v-if="!open && group.alert" class="agc-alert tw:px-3 tw:pb-2" role="status">{{ group.alert }}</div>
    <Transition name="activity-reveal">
      <div v-show="open" class="grp-body" :inert="!open">
        <button v-if="group.more" type="button" class="grp-more" @click.stop="group.more.run()">{{ group.more.label }}</button>
        <template v-for="p in parts" :key="p.key">
          <AgentTree v-if="p.tree" :steps="p.steps" :label="group.called?.(p.steps.length)" :icons="icons" />
          <TimelineStep v-else :step="p.step" :icons="icons" />
        </template>
      </div>
    </Transition>
  </div>
</template>

