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

// Mudanças: cada arquivo abre a diferença (o primeiro já aberto); a linha ganha um "+" para comentar
const openFiles = reactive(new Set(props.proof.files.slice(0, 1).map((f) => f.path)));
const diffs = reactive({});
async function loadDiff(path) { if (diffs[path]) return; diffs[path] = { loading: true }; diffs[path] = await props.proof.diff(path); }
function toggleFile(path) { if (openFiles.has(path)) openFiles.delete(path); else { openFiles.add(path); loadDiff(path); } }
watch(tab, (t) => { if (t === 'files') for (const p of openFiles) loadDiff(p); }, { immediate: true });
// rascunho de um comentário: onde (arquivo e linha, ou item do plano) e o texto
const draft = reactive({ at: '', text: '' });
const draftInput = ref(null);
async function startDraft(at) { draft.at = at; draft.text = ''; await nextTick(); draftInput.value?.[0]?.focus?.() ?? draftInput.value?.focus?.(); }
function saveDraft(x) { if (!draft.text.trim()) return; props.proof.add({ ...x, text: draft.text }); draft.at = ''; draft.text = ''; }
const lineAt = (path, row) => 'f:' + path + ':' + row.key;
const queued = (pred) => props.proof.queue.filter(pred);
const sending = ref(false);
async function send() { if (sending.value) return; sending.value = true; try { if (await props.proof.send()) emit('close'); } finally { sending.value = false; } }

// Marcadores (ideia 4, parte 2): tocar na captura marca um ponto; o comentário guarda o lugar em porcentagem
const pin = ref(null);
const pinText = ref('');
const pinInput = ref(null);
const allPins = computed(() => props.proof.queue.map((x, i) => ({ ...x, n: i + 1 })).filter((x) => x.kind === 'shot'));
const shotPins = computed(() => allPins.value.filter((x) => x.path === shot.value?.path));
async function pinAt(e) {
  const r = e.target.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const round = (v) => Math.round(Math.min(100, Math.max(0, v)) * 10) / 10;
  pin.value = { x: round((e.clientX - r.left) / r.width * 100), y: round((e.clientY - r.top) / r.height * 100) };
  pinText.value = '';
  await nextTick();
  pinInput.value?.focus();
}
function savePin() {
  if (!pin.value || !pinText.value.trim()) return;
  const s = shot.value;
  props.proof.add({ kind: 'shot', path: s.path, shot: index.value + 1, step: s.step, time: s.time, x: pin.value.x, y: pin.value.y, text: pinText.value });
  pin.value = null; pinText.value = '';
}
function focusPin(p) { const i = props.proof.shots.findIndex((s) => s.path === p.path); if (i >= 0) index.value = i; }
watch(index, () => { pin.value = null; });

function key(e) {
  if (e.key === 'Escape') { e.preventDefault(); if (draft.at) { draft.at = ''; return; } if (pin.value) { pin.value = null; return; } emit('close'); }
  else if (tab.value === 'shots' && e.key === 'ArrowRight' && !e.target.closest?.('[role=tablist], textarea, input')) show(index.value + 1);
  else if (tab.value === 'shots' && e.key === 'ArrowLeft' && !e.target.closest?.('[role=tablist], textarea, input')) show(index.value - 1);
  else if (e.key === 'Tab') {
    const list = [...back.value.querySelectorAll('button:not([disabled]), a[href], textarea')];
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
                <div v-if="srcs[shot.path]" :key="shot.path" class="pv-pic">
                  <img :src="srcs[shot.path]" :alt="shot.step" @click="pinAt($event)">
                  <TransitionGroup name="pv-pin">
                    <button v-for="p in shotPins" :key="p.id" type="button" class="pv-pin" :style="{ left: p.x + '%', top: p.y + '%' }" :title="p.text" :aria-label="L.pin(p.n) + ': ' + p.text" @click.stop="focusPin(p)">{{ p.n }}</button>
                    <span v-if="pin" key="draft" class="pv-pin draft" :style="{ left: pin.x + '%', top: pin.y + '%' }" aria-hidden="true">{{ proof.queue.length + 1 }}</span>
                  </TransitionGroup>
                </div>
                <span v-else :key="'l' + shot.path" class="pv-loading" aria-hidden="true"></span>
              </Transition>
              <span v-if="srcs[shot.path] && !pin && !shotPins.length" class="pv-pin-hint">{{ L.pinHint }}</span>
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
            <template v-if="allPins.length">
              <h3 class="pv-h pv-h2">{{ L.yours }}</h3>
              <TransitionGroup tag="ul" name="pv-cm" class="pv-pins">
                <li v-for="p in allPins" :key="p.id" :class="{ on: p.path === shot.path }">
                  <button type="button" class="pv-pin-row" @click="focusPin(p)"><span class="pv-num">{{ p.n }}</span><span class="pv-pin-t">{{ p.text }}<small v-if="p.time"> · {{ p.time }}</small></span></button>
                  <button type="button" class="link" @click="proof.remove(p.id)">{{ L.remove }}</button>
                </li>
              </TransitionGroup>
            </template>
            <Transition name="pv-sheet">
              <form v-if="pin" class="pv-pin-draft" @submit.prevent="savePin">
                <div class="pv-pin-head"><span class="pv-num">{{ proof.queue.length + 1 }}</span><b>{{ L.pinHere }}</b><small v-if="shot.time">{{ shot.time }}</small></div>
                <textarea ref="pinInput" v-model="pinText" rows="3" class="input" :placeholder="L.placeholder" :aria-label="L.pinHere" @keydown.enter.exact.prevent="savePin"></textarea>
                <div class="pv-draft-act"><button type="button" class="btn ghost sm" @click="pin = null">{{ L.cancel }}</button><button type="submit" class="btn primary sm" :disabled="!pinText.trim()">{{ L.save }}</button></div>
              </form>
            </Transition>
          </aside>
        </div>
        <div v-else-if="tab === 'test'" key="test" class="pv-body pv-test">
          <h3 class="pv-h">{{ L.command }}</h3>
          <code class="pv-cmd">{{ proof.test.cmd }}</code>
          <h3 class="pv-h">{{ L.output }} <span class="pv-code" :class="{ fail: !proof.test.ok }">{{ proof.test.label }} · {{ proof.test.codeLabel }}</span></h3>
          <pre class="pv-out">{{ proof.test.out }}</pre>
        </div>
        <div v-else-if="tab === 'files'" key="files" class="pv-body pv-files">
          <p class="pv-hint">{{ L.lineHint }}</p>
          <section v-for="f in proof.files" :key="f.path" class="pv-file">
            <button type="button" class="pv-file-head" :aria-expanded="openFiles.has(f.path)" @click="toggleFile(f.path)">
              <span class="tw:inline-grid tw:transition-transform tw:motion-reduce:transition-none" :class="{ 'tw:rotate-90': openFiles.has(f.path) }" v-html="icons.chev"></span>
              <span class="tw:truncate">{{ f.path }}</span>
              <span v-if="diffs[f.path]?.rows" class="pv-pm"><b class="plus">+{{ diffs[f.path].plus }}</b> <b class="minus">−{{ diffs[f.path].minus }}</b></span>
            </button>
            <div v-if="openFiles.has(f.path)" class="pv-diff">
              <p v-if="!diffs[f.path] || diffs[f.path].loading" class="pv-empty">{{ L.loading }}</p>
              <p v-else-if="diffs[f.path].note" class="pv-empty">{{ diffs[f.path].note }}</p>
              <template v-else v-for="row in diffs[f.path].rows" :key="row.key">
                <div v-if="row.sep" class="pv-sep">⋯</div>
                <template v-else>
                  <button type="button" class="pv-line" :class="'t' + (row.t === '+' ? 'add' : row.t === '-' ? 'del' : 'ctx')" :aria-label="L.commentLine(row.n)" @click="startDraft(lineAt(f.path, row))">
                    <span class="pv-n">{{ row.n }}</span><span class="pv-sign">{{ row.t === ' ' ? '' : row.t === '-' ? '−' : '+' }}</span><span class="pv-code-l">{{ row.text }}</span><span class="pv-plus" aria-hidden="true">+</span>
                  </button>
                  <TransitionGroup name="pv-cm">
                    <div v-for="x in queued((q) => q.kind === 'file' && q.path === f.path && q.line === row.n && q.quote === row.text)" :key="x.id" class="pv-cm">
                      <span>{{ x.text }}</span><button type="button" class="link" @click="proof.remove(x.id)">{{ L.remove }}</button>
                    </div>
                    <form v-if="draft.at === lineAt(f.path, row)" key="draft" class="pv-draft" @submit.prevent="saveDraft({ kind: 'file', path: f.path, line: row.n, quote: row.text })">
                      <textarea ref="draftInput" v-model="draft.text" rows="2" class="input" :placeholder="L.placeholder" :aria-label="L.commentLine(row.n)" @keydown.enter.exact.prevent="saveDraft({ kind: 'file', path: f.path, line: row.n, quote: row.text })"></textarea>
                      <div class="pv-draft-act"><button type="button" class="btn ghost sm" @click="draft.at = ''">{{ L.cancel }}</button><button type="submit" class="btn primary sm" :disabled="!draft.text.trim()">{{ L.save }}</button></div>
                    </form>
                  </TransitionGroup>
                </template>
              </template>
            </div>
          </section>
        </div>
        <div v-else key="plan" class="pv-body pv-plan">
          <h3 class="pv-h">{{ L.plan }}</h3>
          <ol class="pv-todos">
            <li v-for="t in proof.todos" :key="t.id" :class="{ done: t.done }">
              <div class="pv-todo">
                <span class="pv-tick" aria-hidden="true"><span v-if="t.done" class="tw:contents" v-html="icons.check"></span></span>
                <span class="pv-todo-t">{{ t.text }}</span>
                <button type="button" class="btn ghost sm" @click="startDraft('p:' + t.id)">{{ L.comment }}</button>
              </div>
              <TransitionGroup name="pv-cm">
                <div v-for="x in queued((q) => q.kind === 'plan' && q.item === t.text)" :key="x.id" class="pv-cm">
                  <span>{{ x.text }}</span><button type="button" class="link" @click="proof.remove(x.id)">{{ L.remove }}</button>
                </div>
                <form v-if="draft.at === 'p:' + t.id" key="draft" class="pv-draft" @submit.prevent="saveDraft({ kind: 'plan', item: t.text })">
                  <textarea ref="draftInput" v-model="draft.text" rows="2" class="input" :placeholder="L.placeholder" :aria-label="L.comment + ': ' + t.text" @keydown.enter.exact.prevent="saveDraft({ kind: 'plan', item: t.text })"></textarea>
                  <div class="pv-draft-act"><button type="button" class="btn ghost sm" @click="draft.at = ''">{{ L.cancel }}</button><button type="submit" class="btn primary sm" :disabled="!draft.text.trim()">{{ L.save }}</button></div>
                </form>
              </TransitionGroup>
            </li>
          </ol>
        </div>
      </Transition>

      <footer class="pv-foot" :class="{ queued: proof.queue.length }">
        <Transition name="pv-tab">
          <div v-if="proof.queue.length" class="pv-queue">
            <span class="pv-count">{{ proof.queue.length }}</span>
            <span class="pv-queue-t"><b>{{ L.ready(proof.queue.length) }}</b><small>{{ L.hint }}</small></span>
          </div>
        </Transition>
        <button type="button" class="btn ghost sm" @click="proof.openConv()">{{ L.openConv }}</button>
        <button v-if="proof.queue.length" type="button" class="btn primary pv-send" :disabled="sending" @click="send">{{ sending ? L.sending : L.sendTo }}</button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.pv-back { display: flex; align-items: center; justify-content: center; padding: 24px; }
.pv { position: relative; width: min(1020px, 100%); height: min(640px, 100%); background: var(--bg); color: var(--text); border-radius: 16px; box-shadow: 0 16px 48px rgb(0 0 0 / 22%); display: flex; flex-direction: column; overflow: hidden; animation: pv-in .2s ease; }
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
.pv-frame { position: relative; flex: 1; min-height: 0; border-radius: 10px; background: var(--side); display: grid; place-items: center; overflow: hidden; container-type: size; }
.pv-pic { position: relative; line-height: 0; }
.pv-pic img { max-width: 100cqw; max-height: 100cqh; display: block; cursor: crosshair; }
.pv-pin { position: absolute; z-index: 1; width: 26px; height: 26px; margin: 0; padding: 0; border: 0; border-radius: 50% 50% 50% 4px; background: var(--accent); color: #fff; font: 700 12px/26px var(--font, sans-serif); text-align: center; outline: 3px solid var(--bg); transform: translate(0, -100%); cursor: pointer; }
.pv-pin.draft { background: var(--text); pointer-events: none; }
.pv-pin-hint { position: absolute; left: 12px; top: 12px; padding: 4px 10px; border-radius: 999px; background: rgb(0 0 0 / 55%); color: #fff; font-size: 12px; line-height: 1.4; pointer-events: none; }
.pv-pin-enter-active, .pv-pin-leave-active { transition: opacity .18s ease, transform .18s ease; }
.pv-pin-enter-from, .pv-pin-leave-to { opacity: 0; transform: translate(0, -100%) scale(.6); }
.pv-h.pv-h2 { margin-top: 20px; }
.pv-pins { list-style: none; margin: 0; padding: 0 4px; display: flex; flex-direction: column; gap: 4px; }
.pv-pins li { display: flex; align-items: flex-start; gap: 6px; padding: 6px 8px; border-radius: 10px; background: var(--side); font-size: 13px; }
.pv-pins li.on { box-shadow: inset 0 0 0 1px var(--accent-line, var(--accent)); }
.pv-pins .link { flex: none; font-size: 12.5px; }
.pv-pin-row { flex: 1; min-width: 0; display: flex; align-items: flex-start; gap: 8px; padding: 0; border: 0; background: transparent; color: var(--text); font: inherit; text-align: left; cursor: pointer; line-height: 1.4; }
.pv-pin-t { min-width: 0; overflow-wrap: anywhere; }
.pv-pin-t small { color: var(--muted); }
.pv-num { flex: none; width: 20px; height: 20px; border-radius: 50%; background: var(--accent); color: #fff; font-size: 11px; font-weight: 700; display: inline-grid; place-items: center; line-height: 1; }
.pv-pin-draft { margin: 12px 4px 0; padding: 10px; border: 1px solid var(--accent); border-radius: 10px; background: var(--bg); display: flex; flex-direction: column; gap: 8px; }
.pv-pin-head { display: flex; align-items: center; gap: 8px; font-size: 13px; }
.pv-pin-head small { margin-left: auto; color: var(--muted); }
.pv-pin-draft textarea { width: 100%; box-sizing: border-box; resize: vertical; font: inherit; }
.pv-sheet-enter-active, .pv-sheet-leave-active { transition: opacity .2s ease, transform .2s ease; }
.pv-sheet-enter-from, .pv-sheet-leave-to { opacity: 0; transform: translateY(8px); }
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
.pv-foot { flex: none; box-sizing: border-box; min-height: 58px; display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 8px 12px; border-top: 1px solid var(--line); }
.pv-queue { margin-right: auto; display: flex; align-items: center; gap: 10px; min-width: 0; }
.pv-count { flex: none; min-width: 22px; height: 22px; padding: 0 6px; box-sizing: border-box; border-radius: 999px; background: var(--accent); color: #fff; font-size: 12px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }
.pv-queue-t { display: flex; flex-direction: column; min-width: 0; font-size: 13px; }
.pv-queue-t small { color: var(--muted); font-size: 12px; }
.pv-send { min-height: 36px; }
.pv-hint { margin: 0 0 4px; font-size: 12.5px; color: var(--muted); }
.pv-file { border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
.pv-file-head { width: 100%; display: flex; align-items: center; gap: 8px; min-height: 38px; padding: 0 10px; border: 0; background: var(--side); color: var(--text); font: inherit; font-family: var(--mono, monospace); font-size: 12.5px; text-align: left; cursor: pointer; }
.pv-pm { margin-left: auto; flex: none; font-size: 12px; }
.pv-pm .plus { color: var(--accent-ink, var(--accent)); font-weight: 600; }
.pv-pm .minus { color: var(--err); font-weight: 600; }
.pv-diff { padding: 4px 0; }
.pv-diff .pv-empty { padding: 8px 12px; }
.pv-sep { padding: 2px 0 2px 46px; color: var(--muted); font-size: 12px; }
.pv-line { position: relative; width: 100%; display: grid; grid-template-columns: 40px 16px minmax(0, 1fr) 22px; align-items: center; padding: 0; border: 0; background: transparent; color: var(--text); font-family: var(--mono, monospace); font-size: 12.5px; line-height: 22px; text-align: left; cursor: pointer; }
.pv-line.tadd { background: color-mix(in srgb, var(--accent) 8%, transparent); }
.pv-line.tdel { background: color-mix(in srgb, var(--err) 7%, transparent); }
.pv-line:hover, .pv-line:focus-visible { box-shadow: inset 3px 0 0 var(--accent); outline: none; }
.pv-n { color: var(--muted); text-align: right; padding-right: 8px; font-variant-numeric: tabular-nums; }
.pv-sign { color: var(--muted); }
.pv-line.tadd .pv-sign { color: var(--accent-ink, var(--accent)); }
.pv-line.tdel .pv-sign { color: var(--err); }
.pv-code-l { white-space: pre; overflow: hidden; text-overflow: ellipsis; }
.pv-plus { width: 18px; height: 18px; border-radius: 5px; background: var(--accent); color: #fff; font-family: var(--font, sans-serif); font-size: 14px; line-height: 18px; text-align: center; opacity: 0; transform: scale(.8); transition: opacity .15s ease, transform .15s ease; }
.pv-line:hover .pv-plus, .pv-line:focus-visible .pv-plus { opacity: 1; transform: none; }
.pv-cm, .pv-draft { margin: 4px 12px 6px 56px; padding: 8px 10px; border-radius: 10px; background: var(--side); font-size: 13px; line-height: 1.45; }
.pv-cm { display: flex; align-items: flex-start; gap: 10px; }
.pv-cm span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.pv-cm .link { flex: none; font-size: 12.5px; }
.pv-draft { display: flex; flex-direction: column; gap: 6px; border: 1px solid var(--accent); background: var(--bg); }
.pv-draft textarea { width: 100%; box-sizing: border-box; resize: vertical; min-height: 52px; font: inherit; }
.pv-draft-act { display: flex; justify-content: flex-end; gap: 4px; }
.pv-plan { overflow: auto; padding: 16px 20px; }
.pv-todos { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.pv-todo { display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 2px 6px 2px 8px; border-radius: 8px; font-size: 13.5px; }
.pv-todo:hover { background: var(--hover); }
.pv-todo-t { flex: 1; min-width: 0; }
.pv-todos li.done .pv-todo-t { color: var(--text-2); }
.pv-tick { flex: none; width: 15px; height: 15px; border-radius: 50%; border: 2px solid var(--line-2, #00000025); box-sizing: border-box; display: inline-grid; place-items: center; color: var(--accent); }
.pv-todos li.done .pv-tick { border: 0; }
.pv-tick :deep(svg) { width: 14px; height: 14px; stroke-width: 2.8; }
.pv-todos .pv-cm, .pv-todos .pv-draft { margin-left: 31px; }
.pv-cm-enter-active, .pv-cm-leave-active { transition: opacity .18s ease, transform .18s ease; }
.pv-cm-enter-from, .pv-cm-leave-to { opacity: 0; transform: translateY(-4px); }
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
  .pv-frame { min-height: 0; height: 200px; flex: none; }
  .pv-pin-draft { position: absolute; z-index: 3; left: 0; right: 0; bottom: 0; margin: 0; padding: 8px 14px 16px; border: 0; border-radius: 16px 16px 0 0; box-shadow: 0 -8px 28px rgb(0 0 0 / 16%); }
  .pv-pin-draft::before { content: ''; align-self: center; width: 36px; height: 4px; border-radius: 2px; background: var(--line-2, #00000025); }
  .pv-pin-draft .btn { min-height: 42px; flex: 1; justify-content: center; }
  .pv-pin-draft .btn.primary { flex: 1.4; }
  .pv-side { border-left: 0; border-top: 1px solid var(--line); }
  .pv-ctrl .btn { min-width: 44px; min-height: 44px; }
  .pv-test, .pv-files, .pv-plan { padding: 12px 14px; }
  .pv-plus { opacity: .55; transform: none; background: transparent; color: var(--muted); }
  .pv-cm, .pv-draft { margin-left: 12px; }
  .pv-todos .pv-cm, .pv-todos .pv-draft { margin-left: 12px; }
  .pv-foot { flex-wrap: wrap; min-height: 0; }
  .pv-queue { width: 100%; }
  .pv-send { flex: 1; min-height: 44px; }
}
@media (prefers-reduced-motion: reduce) {
  .pv { animation: none; }
  .pv-loading { animation-duration: 2s; }
  .pv-tab-enter-active, .pv-tab-leave-active, .pv-img-enter-active, .pv-img-leave-active, .pv-steps button, .pv-plus, .pv-cm-enter-active, .pv-cm-leave-active, .pv-pin-enter-active, .pv-pin-leave-active, .pv-sheet-enter-active, .pv-sheet-leave-active { transition: none; }
}
</style>
