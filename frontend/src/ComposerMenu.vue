<script setup>
import { nextTick, ref, watch } from 'vue';
import { useMenuKeyboard } from './menu/useMenuKeyboard.js';
import MenuText from './menu/MenuText.vue';
import MenuItem from './menu/MenuItem.vue';
import MenuCheck from './menu/MenuCheck.vue';
import MenuSlider from './menu/MenuSlider.vue';
import MenuFoot from './menu/MenuFoot.vue';
import MenuLimits from './menu/MenuLimits.vue';
import MenuContext from './menu/MenuContext.vue';

// Menu da caixa de mensagem a partir de uma lista de blocos montada pelo JS do studio; cada tipo de bloco é um
// componente. Só existe no DOM enquanto aberto; o teclado vem de useMenuKeyboard.
const props = defineProps({
  id: { type: String, required: true },
  menu: { type: Object, default: null },
  icons: { type: Object, required: true },
  down: { type: Boolean, default: false },
});
const emit = defineEmits(['close']);
const root = ref(null);

const BLOCKS = {
  head: MenuText, title: MenuText, path: MenuText, note: MenuText, empty: MenuText, sep: MenuText,
  item: MenuItem, check: MenuCheck, slider: MenuSlider, foot: MenuFoot, limits: MenuLimits, context: MenuContext,
};

// um menu que já está saindo (transição) não fecha o próximo: só fala enquanto é o menu aberto
const close = (how) => { if (props.menu) emit('close', how); };
const { focusFirst, onKeydown, onFocusout } = useMenuKeyboard(root, {
  close,
  // de um submenu para o botão "Opções" ou para o próprio botão que abriu: o clique decide
  keep: (to) => to.id === props.menu?.trigger || !!to.closest?.('.bar-more, #more-btn'),
});

// cabe no espaço acima da caixa (ou abaixo, nos menus que abrem para baixo), também em telas de 320 px
const maxHeight = ref('');
function fit() {
  const el = root.value;
  const anchor = el?.closest('.bar') || el?.parentElement;
  if (!anchor) return;
  const r = anchor.getBoundingClientRect();
  const vv = window.visualViewport;
  const space = props.down ? (vv?.height ?? innerHeight) - r.bottom - 16 : r.top - (vv?.offsetTop || 0) - 16;
  maxHeight.value = `${Math.min(430, Math.max(120, Math.floor(space)))}px`;
}

watch(() => props.menu, async (menu, old) => {
  if (!menu || old) return;
  await nextTick();
  fit();
  if (menu.focus) focusFirst();
});

// um item escolhido fecha o menu (menos os que abrem outro menu ou só mudam algo aqui dentro)
function run(block) {
  block.run?.();
  if (!block.keep) close({ restore: true });
}
</script>

<template>
  <Transition leave-active-class="tw:transition-opacity tw:duration-100 tw:motion-reduce:transition-none" leave-to-class="tw:opacity-0">
    <div v-if="menu" :id="id" ref="root" class="popover open tw:overflow-y-auto tw:overscroll-contain" :class="[menu.cls, { down }]"
      :style="{ maxHeight }" role="group" :aria-label="menu.label" @keydown="onKeydown" @focusout="onFocusout">
      <component :is="BLOCKS[b.type]" v-for="(b, i) in menu.blocks" :key="b.key || `${b.type}-${i}`" :block="b" :icons="icons" @run="run" />
    </div>
  </Transition>
</template>
