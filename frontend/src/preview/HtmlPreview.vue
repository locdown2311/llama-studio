<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import PickPopover from './PickPopover.vue';

// Prévia de HTML, SVG ou diagrama na conversa: um iframe com sandbox, sem allow-same-origin (origem opaca: a página
// roda o próprio JavaScript, mas não enxerga o studio). O documento vem de `preview.doc()` (texto ou promessa, para
// páginas da pasta de trabalho). A altura acompanha o que a página avisa, com limite.
// Modo comentar (togglePick): passar o mouse destaca, um clique escolhe o elemento e abre a caixa do pedido.
const props = defineProps({ preview: { type: Object, required: true } });
const box = ref(null);
const frame = ref(null);
const doc = ref(null);
const error = ref('');
const height = ref(null);
const picking = ref(false);
const pick = ref(null);
let loadId = 0;

async function load() {
  const id = ++loadId;
  doc.value = null; error.value = ''; height.value = null; pick.value = null; picking.value = false;
  if (props.preview.wait) return;
  try {
    const d = await props.preview.doc();
    if (id === loadId) doc.value = d;
  } catch (e) { if (id === loadId) error.value = e.message || String(e); }
}
// só recarrega quando muda a página (chave), a espera ou o pedido de atualizar; um objeto novo a cada desenho não
// recria o iframe
watch(() => `${props.preview.key}|${props.preview.wait || ''}|${props.preview.revision || 0}`, load);
onMounted(() => { load(); addEventListener('message', onMessage); });
onBeforeUnmount(() => removeEventListener('message', onMessage));

const post = (msg) => { try { frame.value?.contentWindow?.postMessage(msg, '*'); } catch { /* a prévia foi trocada */ } };

function onMessage(e) {
  if (!frame.value || e.source !== frame.value.contentWindow || !e.data) return;
  if (e.data.studioPrev === 1) {
    const h0 = Math.ceil(Number(e.data.h) || 0);
    height.value = Math.max(60, Math.min(h0 || 320, Math.round(innerHeight * 0.7), 720)) + 'px';
  } else if (e.data.studioPick === 1 && picking.value) {
    if (e.data.off) { togglePick(false); return; }
    const s = (v, n) => String(v ?? '').slice(0, n);
    const r = e.data.r || {};
    pick.value = { sel: s(e.data.sel, 300), tag: s(e.data.tag, 20).replace(/[^a-z0-9-]/gi, ''), text: s(e.data.text, 120), html: s(e.data.html, 260),
      r: { x: +r.x || 0, y: +r.y || 0, w: +r.w || 0, h: +r.h || 0 }, at: Date.now() };
  }
}

/** Liga ou desliga o modo comentar (sem argumento: alterna). */
function togglePick(on) {
  if (!frame.value) { props.preview.notify(props.preview.labels.mounting); return; }
  on = on ?? !picking.value;
  picking.value = on;
  pick.value = null;
  post({ studioPick: 1, on });
  if (on) props.preview.notify(props.preview.labels.pickHint);
}
function add(note) {
  props.preview.comment(pick.value, note, false);
  pick.value = null;
  post({ studioPick: 1, on: true });
  props.preview.notify(props.preview.labels.added);
}
function sendNow(note) {
  props.preview.comment(pick.value, note, true);
  togglePick(false);
}
defineExpose({ togglePick, picking });
</script>

<template>
  <div ref="box" class="html-prev" :class="{ picking }" :data-keep="preview.key" :data-lang="preview.lang" :data-path="preview.path">
    <div v-if="preview.wait" class="prev-wait muted small">{{ preview.wait }}</div>
    <div v-else-if="error" class="prev-wait small">{{ error }}</div>
    <div v-else-if="doc == null" class="prev-wait muted small">{{ preview.labels.mounting }}</div>
    <iframe v-else ref="frame" class="prev-frame" data-inline="1" :srcdoc="doc" :sandbox="preview.sandbox" referrerpolicy="no-referrer"
      allow="fullscreen; clipboard-write; autoplay" :title="preview.labels.title" :style="height ? { height } : null"></iframe>
    <PickPopover v-if="pick" :key="pick.at" :pick="pick" :labels="preview.labels" :frame-height="frame?.getBoundingClientRect().height || 320"
      :box-width="box?.clientWidth || 320" @add="add" @send="sendNow" @exit="togglePick(false)" />
  </div>
</template>
