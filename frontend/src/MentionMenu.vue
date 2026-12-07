<script setup>
import { nextTick, ref, watch } from 'vue';

// Sugestões do @ (habilidades, conectores, arquivos, conversas) e do / (prompts salvos). O foco fica no texto:
// O editor trata as teclas de navegação. O pointerdown preserva o foco e o click ativa os botões.
const props = defineProps({
  mention: { type: Object, default: null },
  icons: { type: Object, required: true },
});
const emit = defineEmits(['choose', 'manage']);
const list = ref(null);

watch(() => props.mention?.index, async () => {
  await nextTick();
  list.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
});
</script>

<template>
  <Transition leave-active-class="tw:transition-opacity tw:duration-100 tw:motion-reduce:transition-none" leave-to-class="tw:opacity-0">
    <div v-if="mention" id="pop-mention" class="popover mention open">
      <div v-if="mention.head" class="pop-head">
        <span>{{ mention.head }}</span>
        <button v-if="mention.manage" type="button" class="btn sm" @pointerdown.prevent @click="emit('manage')">{{ mention.manage }}</button>
      </div>
      <div v-if="!mention.items.length" class="pop-empty">{{ mention.empty }}</div>
      <div v-else ref="list" role="listbox" :aria-label="mention.head">
        <button v-for="(it, i) in mention.items" :key="`${it.kind}:${it.name}:${i}`" type="button" role="option"
          class="menu-item" :class="{ hl: i === mention.index }" :aria-selected="i === mention.index" tabindex="-1"
          @pointerdown.prevent @click="emit('choose', i)">
          <span class="tw:contents" aria-hidden="true" v-html="icons[it.icon] || ''"></span>
          <span class="mi-main"><b>{{ it.name }}</b><span v-if="it.desc" class="mi-sub">{{ it.desc }}</span></span>
          <span class="kind" :class="it.kind">{{ it.kindLabel }}</span>
        </button>
      </div>
    </div>
  </Transition>
</template>
