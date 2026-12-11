<script setup>
import { playMotion } from '../motion.js';
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';

// As imagens de uma resposta: a grande em cima e as outras embaixo. Setas trocam, Esc ou clique fora fecha, o foco
// fica no diálogo e volta para onde estava ao fechar.
const props = defineProps({ gallery: { type: Object, required: true }, icons: { type: Object, required: true }, labels: { type: Object, required: true } });
const emit = defineEmits(['close']);
const index = ref(props.gallery.index || 0);
const items = computed(() => props.gallery.items);
const item = computed(() => items.value[index.value]);
const closeBtn = ref(null);
const back = ref(null);
let before = null;
let origin = props.gallery.origin;
function zoom(event) {
  const from = origin;
  origin = null;
  const image = event.target;
  if (!from?.width || index.value !== props.gallery.index || !image.isConnected) return;
  const to = image.getBoundingClientRect();
  if (!to.width || !to.height) return;
  const x = from.left + from.width / 2 - to.left - to.width / 2;
  const y = from.top + from.height / 2 - to.top - to.height / 2;
  playMotion(image, [{ opacity: .5, transform: 'translate(' + x + 'px,' + y + 'px) scale(' + Math.min(1, from.width / to.width) + ')' },
    { opacity: 1, transform: 'none' }], { duration: 245, id: 'gallery-zoom' });
}
const show = (k) => { index.value = (k + items.value.length) % items.value.length; };
function key(e) {
  if (e.key === 'Escape') { e.preventDefault(); emit('close'); }
  else if (e.key === 'ArrowRight') show(index.value + 1);
  else if (e.key === 'ArrowLeft') show(index.value - 1);
  else if (e.key === 'Tab') {
    const list = [...back.value.querySelectorAll('button, a[href]')];
    const i = list.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); list.at(-1).focus(); }
    else if (!e.shiftKey && i === list.length - 1) { e.preventDefault(); list[0].focus(); }
  }
}
onMounted(async () => { before = document.activeElement; document.addEventListener('keydown', key); await nextTick(); closeBtn.value?.focus(); });
onBeforeUnmount(() => { document.removeEventListener('keydown', key); before?.focus?.(); });
</script>

<template>
  <div ref="back" class="modal-back gal-back" @click.self="emit('close')">
    <div class="gal" role="dialog" aria-modal="true" :aria-label="labels.title">
      <button ref="closeBtn" type="button" class="gal-x" :aria-label="labels.close" :title="labels.close" @click="emit('close')" v-html="icons.x"></button>
      <Transition mode="out-in" enter-from-class="tw:opacity-0" enter-active-class="tw:transition-opacity tw:duration-150 tw:motion-reduce:transition-none"
        leave-to-class="tw:opacity-0" leave-active-class="tw:transition-opacity tw:duration-100 tw:motion-reduce:transition-none">
        <img :key="item.src" class="gal-big" @load="zoom" :src="item.src" :alt="item.title || ''" referrerpolicy="no-referrer">
      </Transition>
      <div class="gal-cap">
        <span>{{ item.title }}</span>
        <a v-if="item.href" :href="item.href" target="_blank" rel="noopener"><span class="tw:contents" v-html="icons.external || icons.link"></span>{{ labels.openPage }}</a>
        <button v-if="item.path" type="button" class="link" @click="gallery.reveal(item.path)"><span class="tw:contents" v-html="icons.folder"></span>{{ labels.showFolder }}</button>
      </div>
      <div v-if="items.length > 1" class="gal-strip" role="tablist" :aria-label="labels.title">
        <button v-for="(it, j) in items" :key="j" type="button" role="tab" class="tw:border-0 tw:bg-transparent tw:p-0" :aria-selected="j === index"
          :aria-label="labels.image(j + 1, items.length)" @click="show(j)">
          <img :src="it.src" alt="" referrerpolicy="no-referrer" :class="{ on: j === index }">
        </button>
      </div>
    </div>
  </div>
</template>
