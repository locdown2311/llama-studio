<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';

// A prova de um agente: Gravação (capturas do navegador com os passos), Teste (comando e saída) e Mudanças
// (arquivos). Setas trocam a captura, Esc fecha, o foco fica no diálogo e volta para onde estava.
const props = defineProps({ proof: { type: Object, required: true }, icons: { type: Object, required: true } });
const emit = defineEmits(['close']);
const L = props.proof.labels;
const tab = ref(props.proof.tab);
const index = ref(0);
const srcs = reactive({});
const shot = computed(() => props.proof.shots[index.value]);
const back = ref(null);
const closeBtn = ref(null);
let before = null;

async function load(i) {
  const s = props.proof.shots[i];
  if (!s || srcs[s.path] !== undefined) return;
  srcs[s.path] = '';
  srcs[s.path] = await s.load();
}
watch(index, (i) => { load(i); load(i + 1); }, { immediate: true });
const show = (k) => { const n = props.proof.shots.length; if (n) index.value = (k + n) % n; };
// o passo da captura atual fica marcado na lista; tocar num passo leva à primeira captura dele
const stepOn = (st) => shot.value && shot.value.step === st.text;
function goStep(st) { const i = props.proof.shots.findIndex((s) => s.step === st.text); if (i >= 0) index.value = i; }

function key(e) {
  if (e.key === 'Escape') { e.preventDefault(); emit('close'); }
  else if (tab.value === 'shots' && e.key === 'ArrowRight' && !e.target.closest?.('[role=tablist]')) show(index.value + 1);
  else if (tab.value === 'shots' && e.key === 'ArrowLeft' && !e.target.closest?.('[role=tablist]')) show(index.value - 1);
  else if (e.key === 'Tab') {
    const list = [...back.value.querySelectorAll('button:not([disabled]), a[href]')];
    const i = list.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); list.at(-1).focus(); }
    else if (!e.shiftKey && i === list.length - 1) { e.preventDefault(); list[0].focus(); }
  }
}
onMounted(async () => { before = document.activeElement; document.addEventListener('keydown', key); await nextTick(); closeBtn.value?.focus(); });
onBeforeUnmount(() => { document.removeEventListener('keydown', key); before?.focus?.(); });
</script>

<template>
  <div ref="back" class="modal-back pv-back" @click.self="emit('close')">
    <div class="pv" role="dialog" aria-modal="true" :aria-label="proof.title">
      <header class="pv-head">
        <strong class="pv-title tw:truncate">{{ proof.title }}</strong>
        <span v-if="proof.badge" class="pv-badge" :class="{ fail: !proof.badge.ok }"><span class="tw:contents" aria-hidden="true" v-html="proof.badge.ok ? icons.check : icons.alert"></span><span class="tw:truncate">{{ proof.badge.text }}</span></span>
        <div v-if="proof.tabs.length > 1" class="pv-tabs" role="tablist">
          <button v-for="t in proof.tabs" :key="t.id" type="button" role="tab" :aria-selected="tab === t.id" :class="{ on: tab === t.id }" @click="tab = t.id">{{ t.label }}</button>
        </div>
        <button ref="closeBtn" type="button" class="pv-x" :aria-label="L.close" :title="L.close" @click="emit('close')" v-html="icons.x"></button>
      </header>

      <Transition name="pv-tab" mode="out-in">
        <div v-if="tab === 'shots'" key="shots" class="pv-body pv-shots">
          <section class="pv-stage">
            <div class="pv-frame">
              <Transition name="pv-img" mode="out-in">
                <img v-if="srcs[shot.path]" :key="shot.path" :src="srcs[shot.path]" :alt="shot.step">
                <span v-else :key="'l' + shot.path" class="pv-loading" aria-hidden="true"></span>
              </Transition>
            </div>
            <div class="pv-ctrl">
              <button type="button" class="btn ghost sm" :disabled="proof.shots.length < 2" :aria-label="L.prev" @click="show(index - 1)"><span class="tw:inline-grid tw:rotate-180" v-html="icons.chev"></span></button>
              <span class="pv-cap tw:truncate">{{ L.shot(index + 1, proof.shots.length) }} · {{ shot.step }}</span>
              <span v-if="shot.time" class="pv-time">{{ shot.time }}</span>
              <button type="button" class="btn ghost sm" :disabled="proof.shots.length < 2" :aria-label="L.next" @click="show(index + 1)"><span class="tw:inline-grid" v-html="icons.chev"></span></button>
            </div>
          </section>
          <aside class="pv-side">
            <h3 class="pv-h">{{ L.steps }}</h3>
            <ol v-if="proof.steps.length" class="pv-steps">
              <li v-for="(st, i) in proof.steps" :key="i">
                <button type="button" :class="{ on: stepOn(st) }" @click="goStep(st)"><span class="pv-st-t">{{ st.time }}</span><span>{{ st.text }}</span></button>
              </li>
            </ol>
            <p v-else class="pv-empty">{{ L.noSteps }}</p>
          </aside>
        </div>
        <div v-else-if="tab === 'test'" key="test" class="pv-body pv-test">
          <h3 class="pv-h">{{ L.command }}</h3>
          <code class="pv-cmd">{{ proof.test.cmd }}</code>
          <h3 class="pv-h">{{ L.output }} <span class="pv-code" :class="{ fail: !proof.test.ok }">{{ proof.test.label }} · {{ proof.test.codeLabel }}</span></h3>
          <pre class="pv-out">{{ proof.test.out }}</pre>
        </div>
        <div v-else key="files" class="pv-body pv-files">
          <h3 class="pv-h">{{ L.files }}</h3>
          <ul><li v-for="f in proof.files" :key="f.path" :title="f.path"><span class="tw:contents" aria-hidden="true" v-html="icons.file"></span><span class="tw:truncate">{{ f.path }}</span></li></ul>
        </div>
      </Transition>

      <footer class="pv-foot">
        <button type="button" class="btn ghost sm" @click="proof.openConv()">{{ L.openConv }}</button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.pv-back { display: flex; align-items: center; justify-content: center; padding: 24px; }
.pv { width: min(1020px, 100%); height: min(640px, 100%); background: var(--bg); color: var(--text); border-radius: 16px; box-shadow: 0 16px 48px rgb(0 0 0 / 22%); display: flex; flex-direction: column; overflow: hidden; animation: pv-in .2s ease; }
@keyframes pv-in { from { opacity: 0; transform: translateY(8px) scale(.98); } }
.pv-head { flex: none; display: flex; align-items: center; gap: 10px; min-height: 56px; padding: 0 12px 0 20px; border-bottom: 1px solid var(--line); }
.pv-title { font-size: 15px; font-weight: 600; min-width: 0; }
.pv-badge { flex: 0 1 auto; min-width: 0; display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; border-radius: 999px; background: var(--accent-soft); color: var(--accent-ink, var(--accent)); font-size: 12px; font-weight: 600; }
.pv-badge.fail { background: var(--err-soft); color: var(--err); }
.pv-badge :deep(svg) { width: 12px; height: 12px; stroke-width: 2.8; flex: none; }
.pv-tabs { margin-left: auto; display: flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--field, var(--hover)); }
.pv-tabs button { height: 28px; padding: 0 10px; border: 0; border-radius: 6px; background: transparent; color: var(--text-2); font: inherit; font-size: 13px; cursor: pointer; }
.pv-tabs button.on { background: var(--bg); color: var(--text); font-weight: 500; }
.pv-x { margin-left: auto; flex: none; width: 36px; height: 36px; display: grid; place-items: center; border: 0; border-radius: 8px; background: transparent; color: var(--text-2); cursor: pointer; }
.pv-tabs + .pv-x { margin-left: 0; }
.pv-x:hover { background: var(--hover); }
.pv-body { flex: 1; min-height: 0; }
.pv-shots { display: grid; grid-template-columns: minmax(0, 1fr) 280px; }
.pv-stage { display: flex; flex-direction: column; gap: 10px; padding: 16px 20px; min-width: 0; min-height: 0; }
.pv-frame { flex: 1; min-height: 0; border-radius: 10px; background: var(--side); display: grid; place-items: center; overflow: hidden; }
.pv-frame img { max-width: 100%; max-height: 100%; object-fit: contain; display: block; }
.pv-loading { width: 28px; height: 28px; border-radius: 50%; border: 3px solid var(--line-2, #00000025); border-top-color: var(--accent); animation: pv-spin .8s linear infinite; }
@keyframes pv-spin { to { transform: rotate(360deg); } }
.pv-ctrl { flex: none; display: flex; align-items: center; gap: 8px; min-width: 0; }
.pv-cap { flex: 1; min-width: 0; font-size: 13px; color: var(--text-2); }
.pv-time { flex: none; font-size: 12.5px; color: var(--muted); font-variant-numeric: tabular-nums; }
.pv-side { border-left: 1px solid var(--line); overflow: auto; padding: 14px 8px; }
.pv-h { margin: 0 0 8px; padding: 0 8px; font-size: 12px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
.pv-steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.pv-steps button { width: 100%; display: flex; gap: 8px; padding: 7px 8px; border: 0; border-radius: 8px; background: transparent; color: var(--text-2); font: inherit; font-size: 13px; text-align: left; cursor: pointer; transition: background-color .15s ease; }
.pv-steps button:hover { background: var(--hover); }
.pv-steps button.on { background: var(--accent-soft); color: var(--text); }
.pv-st-t { flex: none; width: 34px; color: var(--muted); font-variant-numeric: tabular-nums; }
.pv-empty { margin: 0; padding: 0 8px; font-size: 13px; color: var(--muted); }
.pv-test, .pv-files { overflow: auto; padding: 16px 20px; display: flex; flex-direction: column; gap: 6px; }
.pv-test .pv-h, .pv-files .pv-h { padding: 0; margin-top: 6px; display: flex; align-items: center; gap: 8px; }
.pv-cmd { display: block; padding: 10px 12px; border-radius: 8px; background: var(--field, var(--hover)); font-family: var(--mono, monospace); font-size: 12.5px; white-space: pre-wrap; word-break: break-word; }
.pv-code { text-transform: none; letter-spacing: 0; font-weight: 600; color: var(--accent-ink, var(--accent)); }
.pv-code.fail { color: var(--err); }
.pv-out { margin: 0; flex: 1; min-height: 120px; padding: 10px 12px; border-radius: 8px; background: var(--side); font-family: var(--mono, monospace); font-size: 12.5px; line-height: 1.5; white-space: pre-wrap; word-break: break-word; overflow: auto; }
.pv-files ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.pv-files li { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 7px 8px; border-radius: 8px; font-family: var(--mono, monospace); font-size: 12.5px; }
.pv-files li :deep(svg) { width: 14px; height: 14px; flex: none; color: var(--muted); }
.pv-foot { flex: none; display: flex; justify-content: flex-end; padding: 8px 12px; border-top: 1px solid var(--line); }
.pv-tab-enter-active, .pv-tab-leave-active, .pv-img-enter-active, .pv-img-leave-active { transition: opacity .15s ease; }
.pv-tab-enter-from, .pv-tab-leave-to, .pv-img-enter-from, .pv-img-leave-to { opacity: 0; }
@media (max-width: 700px) {
  .pv-back { padding: 0; }
  .pv { width: 100%; height: 100%; border-radius: 0; }
  .pv-head { flex-wrap: wrap; padding: 8px 8px 8px 14px; row-gap: 6px; }
  .pv-tabs { order: 3; margin-left: 0; width: 100%; }
  .pv-tabs button { flex: 1; min-height: 36px; }
  .pv-shots { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); overflow: auto; }
  .pv-stage { padding: 12px 14px; }
  .pv-frame { min-height: 180px; }
  .pv-side { border-left: 0; border-top: 1px solid var(--line); }
  .pv-ctrl .btn { min-width: 44px; min-height: 44px; }
  .pv-test, .pv-files { padding: 12px 14px; }
}
@media (prefers-reduced-motion: reduce) {
  .pv { animation: none; }
  .pv-loading { animation-duration: 2s; }
  .pv-tab-enter-active, .pv-tab-leave-active, .pv-img-enter-active, .pv-img-leave-active, .pv-steps button { transition: none; }
}
</style>
