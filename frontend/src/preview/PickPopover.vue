<script setup>
import { nextTick, onMounted, ref } from 'vue';

// Caixa para comentar o elemento escolhido na prévia: mostra a etiqueta e o começo do texto dele, e o pedido vai para
// a mensagem (Adicionar) ou já é enviado (Enviar; Ctrl+Enter). Enter adiciona, Esc sai do modo comentar.
const props = defineProps({ pick: { type: Object, required: true }, labels: { type: Object, required: true }, frameHeight: { type: Number, required: true }, boxWidth: { type: Number, required: true } });
const emit = defineEmits(['add', 'send', 'exit']);
const note = ref('');
const area = ref(null);
const root = ref(null);
const pos = ref({ top: '4px', left: '4px' });
function go(now) {
  if (!note.value.trim()) { area.value?.focus(); return; }
  emit(now ? 'send' : 'add', note.value);
}
function key(e) {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(e.ctrlKey || e.metaKey); }
  else if (e.key === 'Escape') { e.preventDefault(); emit('exit'); }
}
onMounted(async () => {
  await nextTick();
  const r = props.pick.r;
  const ph = root.value?.offsetHeight || 130, pw = root.value?.offsetWidth || 280;
  let top = r.y + r.h + 6;
  if (top + ph > props.frameHeight) top = Math.max(4, r.y - ph - 6);
  pos.value = {
    top: Math.max(4, Math.min(top, props.frameHeight - ph - 4)) + 'px',
    left: Math.max(4, Math.min(r.x, props.boxWidth - pw - 4)) + 'px',
  };
  area.value?.focus();
});
</script>

<template>
  <div ref="root" class="prev-pop" :style="pos" role="dialog" :aria-label="labels.comment">
    <div class="prev-pop-el" :title="pick.sel"><code>&lt;{{ pick.tag }}&gt;</code><span v-if="pick.text">{{ pick.text.slice(0, 60) }}</span></div>
    <textarea ref="area" v-model="note" class="textarea" rows="2" :placeholder="labels.placeholder" :aria-label="labels.placeholder" @keydown="key"></textarea>
    <div class="prev-pop-foot">
      <button type="button" class="btn sm" @click="emit('exit')">{{ labels.exit }}</button>
      <button type="button" class="btn sm" @click="go(false)">{{ labels.add }}</button>
      <button type="button" class="btn sm primary" @click="go(true)">{{ labels.send }}</button>
    </div>
  </div>
</template>
