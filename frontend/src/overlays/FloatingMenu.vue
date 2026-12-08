<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { useMenuKeyboard } from '../menu/useMenuKeyboard.js';

// Menu flutuante num ponto da tela (etiquetas da conversa, pausar robôs, opções do caderno): itens com ícone, bolinha
// de cor ou marca, e separadores. Setas andam, Esc fecha e devolve o foco, tocar fora fecha. A posição se ajusta
// para caber na tela.
const props = defineProps({ menu: { type: Object, required: true }, icons: { type: Object, required: true } });
const emit = defineEmits(['close']);
const root = ref(null);
const pos = ref({ left: props.menu.x + 'px', top: props.menu.y + 'px', visibility: 'hidden' });
const close = ({ restore } = {}) => { emit('close'); if (restore) props.menu.restore?.focus?.(); };
const { focusFirst, onKeydown } = useMenuKeyboard(root, { close });
const outside = (e) => { if (!root.value?.contains(e.target)) close(); };
onMounted(() => {
  const r = root.value.getBoundingClientRect();
  const x = props.menu.align === 'right' ? props.menu.x - r.width : props.menu.x;
  pos.value = {
    left: Math.max(6, Math.min(x, innerWidth - r.width - 6)) + 'px',
    top: Math.max(6, Math.min(props.menu.y, innerHeight - r.height - 6)) + 'px',
  };
  setTimeout(() => document.addEventListener('pointerdown', outside, true));
  focusFirst();
});
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside, true));
function pick(it, e) {
  if (!it.keep) close({ restore: true });
  it.run?.(e);
}
</script>

<template>
  <div ref="root" class="fmenu" role="menu" :style="pos" @keydown="onKeydown">
    <template v-for="(it, i) in menu.items" :key="i">
      <div v-if="it === 'sep'" class="fm-sep" role="separator"></div>
      <button v-else type="button" class="fm-item" :role="it.check != null ? 'menuitemcheckbox' : 'menuitem'"
        :aria-checked="it.check != null ? String(!!it.check) : null" @click.stop="pick(it, $event)">
        <i v-if="it.color" class="fm-dot" :style="{ background: it.color }"></i>
        <span v-else-if="it.icon" class="tw:contents" v-html="icons[it.icon]"></span>
        <i v-else class="fm-dot none"></i>
        <span>{{ it.label }}</span>
        <span v-if="it.check" class="tw:contents" v-html="icons.check"></span>
      </button>
    </template>
  </div>
</template>
