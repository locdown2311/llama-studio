<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import LugarAgente from './LugarAgente.vue';
import ResultadoCentro from './ResultadoCentro.vue';
import CartaoConsequencia from './CartaoConsequencia.vue';
import BastidorGaveta from './BastidorGaveta.vue';
import { durationFor } from '../motion.js';

// Mesa Redonda (Fase 1): vista alternativa da conversa atual, mesmo estado.
// Entrar explode o clássico para limpar a tela e as peças encaixam formando
// a roda (transform/opacity apenas, cancelável, reduced-motion = fade).
// Sem ação nova de backend: agentes, resultado, cartas e estado vivo vêm do
// modelo que ui/js/20-mesa.js monta a partir do estado existente do Studio.
const props = defineProps({
  state: { type: Object, required: true },
  labels: { type: Object, required: true },
  actions: { type: Object, required: true },
});

// até 6 lugares ao redor; a frente (embaixo, centro) é do usuário
const ANGLES = [-165, -115, -65, -15, 35, 145];
const seats = computed(() => ANGLES.map((deg, i) => {
  const rad = (deg * Math.PI) / 180;
  return {
    agent: props.state.agents[i] || null,
    x: 50 + 44 * Math.cos(rad),
    y: 50 + 41 * Math.sin(rad),
    delay: 120 + i * 90,
  };
}));
const extra = computed(() => Math.max(0, (props.state.agents?.length || 0) - ANGLES.length));

// fases: explode -> assemble -> settled. Clicar durante assenta na hora.
const phase = ref('explode');
let timers = [];
function settle() {
  for (const t of timers) clearTimeout(t);
  timers = [];
  phase.value = 'settled';
}
function play() {
  settle();
  if (!durationFor(1)) { phase.value = 'settled'; return; }
  phase.value = 'explode';
  timers.push(setTimeout(() => { phase.value = 'assemble'; }, durationFor(420)));
  timers.push(setTimeout(() => { phase.value = 'settled'; }, durationFor(420 + 900)));
}
onMounted(play);
function globalKey(e) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); drawer.value = !drawer.value; }
  if (e.key === 'Escape') drawer.value = false;
}
onMounted(() => window.addEventListener('keydown', globalKey));
onBeforeUnmount(() => window.removeEventListener('keydown', globalKey));
onBeforeUnmount(() => { for (const t of timers) clearTimeout(t); });

// fragmentos do clássico explodindo (só transform/opacity, sem foco)
const fragments = Array.from({ length: 14 }, (_, i) => {
  const rad = (i / 14) * Math.PI * 2;
  return {
    id: i,
    style: {
      left: (50 + 18 * Math.cos(rad)) + '%',
      top: (50 + 16 * Math.sin(rad)) + '%',
      '--fx': Math.round(46 * Math.cos(rad)) + 'vw',
      '--fy': Math.round(42 * Math.sin(rad)) + 'vh',
      '--fr': ((i * 47) % 160 - 80) + 'deg',
      width: (34 + (i * 13) % 70) + 'px',
      height: (10 + (i * 7) % 26) + 'px',
    },
  };
});

const draft = ref(props.state.draft || '');
const anchor = ref('');
const selectedAgents = ref([]);
const composer = ref(null);
function onDraft() { card.value = null; props.actions.draft(draft.value); }
function point(result) {
  anchor.value = result.title;
  composer.value?.focus();
}
const card = ref(null);
const drawer = ref(false);
const secrets = computed(() => props.actions.secrets(draft.value));
const provider = ref('');
const saving = ref(false);
const failed = ref(false);
const selected = computed(() => props.state.providers.find(p => p.id === provider.value));
const savable = computed(() => secrets.value.length === 1 && /^(?:nvapi-|sk-|AIza)/.test(secrets.value[0]));
watch(draft, () => { failed.value = false; provider.value = ''; });
function removeKeys() {
  draft.value = props.actions.clean(draft.value);
  onDraft();
}
async function saveKey() {
  if (!selected.value || !savable.value || saving.value) return;
  saving.value = true;
  const { id, base } = selected.value;
  const key = secrets.value[0];
  try {
    if (await props.actions.saveKey(id, base, key)) removeKeys();
    else failed.value = true;
  } finally { saving.value = false; }
}
function send() {
  const text = draft.value.trim();
  if (!text) return;
  if (secrets.value.length) return;
  const intent = props.actions.interpret?.(text);
  if (intent) { card.value = intent; return; }
  const full = anchor.value ? `[${props.labels.changing}: ${anchor.value}] ${text}` : text;
  if (!props.actions.send(full, selectedAgents.value)) return;
  selectedAgents.value = [];
  card.value = null;
  draft.value = '';
  anchor.value = '';
  props.actions.draft('');

}
// Fase 2: @ chama agente (menu a partir dos mencionáveis reais do Studio)
const mentionQuery = computed(() => {
  const m = draft.value.match(/@([\wÀ-ÿ-]*)$/);
  return m ? m[1].toLowerCase() : null;
});
const mentionList = computed(() => mentionQuery.value === null ? []
  : (props.state.mentionables || []).filter((a) => a.name.toLowerCase().includes(mentionQuery.value)).slice(0, 6));
function pickMention(agent) {
  selectedAgents.value = [agent, ...selectedAgents.value.filter(a => a.name !== agent.name)]
    .sort((a,b) => b.name.length - a.name.length);
  draft.value = draft.value.replace(/@[\wÀ-ÿ-]*$/, '@' + agent.name + ' ');
  onDraft();
  composer.value?.focus();
}
function callFromSeat() {
  if (!draft.value.endsWith('@')) draft.value += (draft.value && !draft.value.endsWith(' ') ? ' ' : '') + '@';
  onDraft();
  composer.value?.focus();
}
// agente novo sentando: anima só quem chegou depois da montagem
const knownIds = ref(new Set((props.state.agents || []).map((a) => a.id)));
const arrivingIds = ref(new Set());
watch(() => (props.state.agents || []).map((a) => a.id).join(','), () => {
  for (const a of props.state.agents || []) {
    if (!knownIds.value.has(a.id)) {
      knownIds.value.add(a.id);
      arrivingIds.value.add(a.id);
      setTimeout(() => arrivingIds.value.delete(a.id), 900);
    }
  }
});
// progresso: tempo decorrido local + custo do dia + Parar
const now = ref(Date.now());
const tick = setInterval(() => { now.value = Date.now(); }, 1000);
onBeforeUnmount(() => clearInterval(tick));
const elapsed = computed(() => props.state.progress?.since
  ? Math.max(0, Math.floor((now.value - props.state.progress.since) / 1000)) : 0);
function quickReply(text) { props.actions.send(text); }
function confirmCard() {
  const applied = props.actions.apply(card.value);
  if (!applied) return;
  card.value = applied;
  selectedAgents.value = [];
  draft.value = ''; props.actions.draft('');

}
function undoCard() { props.actions.undo(card.value); card.value = null; }
function keydown(event) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    send();
  }
}
</script>

<template>
  <div class="mesa-root tw:flex tw:flex-col" :class="'phase-' + phase" @pointerdown="phase !== 'settled' && settle()">
    <header class="mesa-head tw:flex tw:items-center tw:gap-3">
      <button type="button" class="mesa-back" @click="actions.back">{{ labels.back }}</button>
      <h1 class="mesa-title">{{ state.title }}</h1>
      <button type="button" class="mesa-back" @click="drawer = true">{{ labels.backstage }}</button>
      <div class="mesa-live tw:flex tw:items-center tw:gap-2" aria-live="polite">
        <button v-for="w in state.live.waitingItems || []" :key="w.id" type="button"
          class="mesa-chip waiting" :title="labels.resolve" @click="actions.openAgent(w)">
          {{ w.name }} · {{ labels.resolve }}
        </button>
        <span v-if="state.live.waiting && !(state.live.waitingItems || []).length" class="mesa-chip waiting">{{ state.live.waitingLabel }}</span>
        <span v-if="state.live.running" class="mesa-chip">{{ state.live.runningLabel }}</span>
        <span v-if="state.live.robots" class="mesa-chip">{{ state.live.robotsLabel }}</span>
        <span v-if="!state.live.waiting && !state.live.running && !state.live.robots" class="mesa-chip quiet">
          {{ labels.nothingWaiting }}
        </span>
      </div>
    </header>

    <div class="mesa-stage">
      <div v-if="phase === 'explode'" class="mesa-fragments" aria-hidden="true">
        <span v-for="f in fragments" :key="f.id" class="mesa-fragment" :style="f.style"></span>
      </div>

      <template v-if="phase !== 'explode'">
        <div class="mesa-table mesa-piece" aria-hidden="true"></div>
        <ResultadoCentro :result="state.result" :labels="labels" @point="point" />
        <LugarAgente v-for="(seat, i) in seats" :key="i" :agent="seat.agent" :x="seat.x" :y="seat.y"
          :delay="seat.delay" :labels="labels" :arriving="!!seat.agent && arrivingIds.has(seat.agent.id)"
          @open="actions.openAgent" @call="callFromSeat" />
        <span v-if="extra" class="mesa-extra mesa-piece" :title="labels.extraTitle">+{{ extra }}</span>

        <div v-if="state.cards.length" class="mesa-cards mesa-piece tw:flex tw:gap-2" aria-label="cartas">
          <span v-for="card in state.cards" :key="card" class="mesa-card" :title="card">{{ card }}</span>
        </div>
        <div v-if="state.postits.length" class="mesa-postits mesa-piece tw:flex tw:gap-2">
          <span v-for="note in state.postits" :key="note" class="mesa-postit">{{ note }}</span>
        </div>
        <div class="mesa-you mesa-piece" aria-hidden="true">
          <span class="mesa-you-avatar">{{ labels.youInitial }}</span>
          <span class="mesa-you-name">{{ labels.you }}</span>
        </div>
      </template>
    </div>

    <BastidorGaveta v-if="drawer" :data="state.backstage" :labels="labels"
      @close="drawer = false" @open-conv="actions.openConv" @forget-rule="actions.forgetRule"
      @set-setting="actions.setSetting" />
    <footer class="mesa-foot tw:flex tw:flex-col tw:items-center tw:gap-1">
      <p v-if="state.apiNotice" class="mesa-api-notice" role="status">{{ state.apiNotice }}</p>
      <div v-if="state.progress?.running" class="mesa-progress" role="status">
        <span class="mesa-progress-bar" aria-hidden="true"></span>
        <span>{{ labels.workingFor.replace('{0}', elapsed) }}</span>
        <span v-if="state.progress.costLabel">· {{ state.progress.costLabel }}</span>
        <button type="button" class="mesa-stop" @click="actions.stop">{{ labels.stop }}</button>
      </div>
      <div v-if="state.quickReplies?.length" class="tw:flex tw:gap-2">
        <button v-for="r in state.quickReplies" :key="r" type="button" class="mesa-quick" @click="quickReply(r)">{{ r }}</button>
      </div>
      <p v-if="card?.kind === 'invalid'" class="mesa-api-notice" role="alert">{{card.title}}</p>
      <CartaoConsequencia v-else-if="card" :card="card" :labels="labels"
        @confirm="confirmCard" @cancel="card = null" @undo="undoCard" />
      <div v-if="secrets.length" class="mesa-keychip" role="alert">
        <span>{{ failed ? labels.keyError : labels.keyDetected }}</span>
        <button type="button" class="mesa-quick" :disabled="saving" @click="removeKeys">{{labels.removeKeys}}</button>
        <button type="button" class="mesa-quick" :disabled="saving" @click="removeKeys(); actions.configure()">{{labels.settings}}</button>
        <template v-if="savable && state.providers.length">
          <select v-model="provider" :aria-label="labels.chooseProvider" :disabled="saving">
            <option value="">{{labels.chooseProvider}}</option>
            <option v-for="p in state.providers" :key="p.id" :value="p.id">{{p.name}} · {{p.base}}</option>
          </select>
          <button v-if="selected" type="button" class="mesa-quick" :disabled="saving" @click="saveKey">{{labels.saveKey}}</button>
        </template>
      </div>
      <div v-if="mentionList.length" class="mesa-mentions" role="listbox" :aria-label="labels.callAgent">
        <button v-for="a in mentionList" :key="a.id" type="button" class="mesa-mention" role="option"
          @click="pickMention(a)">@{{ a.name }}<span v-if="a.desc"> · {{ a.desc }}</span></button>
      </div>
      <span v-if="anchor" class="mesa-anchor">
        {{ labels.changing }}: {{ anchor }}
        <button type="button" class="mesa-anchor-x" :aria-label="labels.clearAnchor" @click="anchor = ''">×</button>
      </span>
      <div class="mesa-composer tw:flex tw:items-end tw:gap-2">
        <textarea ref="composer" v-model="draft" :readonly="saving" rows="1" autocomplete="off" spellcheck="false" class="mesa-input"
          :placeholder="labels.placeholder" :aria-label="labels.placeholder"
          @input="onDraft" @keydown="keydown"></textarea>
        <button type="button" class="mesa-send" :aria-label="labels.send" :title="labels.send"
          :disabled="!draft.trim() || !!secrets.length" @click="send">↑</button>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.mesa-root {
  position: relative;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--bg);
  color: var(--text);
}
.mesa-head {
  padding: 10px 16px;
  flex-wrap: wrap;
}
.mesa-back {
  border: 1px solid var(--line);
  background: var(--card);
  color: var(--text);
  border-radius: 999px;
  padding: 5px 12px;
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}
.mesa-back:hover { border-color: #007e60; }
.mesa-back:focus-visible, .mesa-send:focus-visible, .mesa-input:focus-visible {
  outline: 2px solid #007e60;
  outline-offset: 2px;
}
.mesa-title {
  font-size: 15px;
  font-weight: 700;
  margin: 0;
  max-width: 42vw;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mesa-live { margin-left: auto; flex-wrap: wrap; justify-content: flex-end; }
.mesa-chip {
  font-size: 11.5px;
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--card);
  color: var(--muted);
}
.mesa-chip.waiting { color: #b45309; border-color: #b45309; font-weight: 600; }
.mesa-chip.quiet { border-color: transparent; background: transparent; }

.mesa-stage {
  position: relative;
  flex: 1;
  min-height: 0;
  margin: 4px 18px;
}
.mesa-table {
  position: absolute;
  left: 50%;
  top: 50%;
  width: min(88%, 980px);
  height: 86%;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, #007e60 34%, var(--line));
  background:
    radial-gradient(ellipse at center, color-mix(in srgb, #51d6ac 10%, var(--card)) 0%, var(--card) 72%);
  box-shadow: inset 0 0 0 10px color-mix(in srgb, #007e60 6%, transparent), 0 18px 44px rgb(0 0 0 / .10);
}
.mesa-extra {
  position: absolute;
  right: 4%;
  bottom: 8%;
  z-index: 3;
  font-size: 12px;
  font-weight: 700;
  color: #007e60;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 3px 10px;
}
.mesa-cards {
  position: absolute;
  left: 3%;
  bottom: 6%;
  z-index: 3;
  max-width: 34%;
  flex-wrap: wrap;
}
.mesa-card {
  font-size: 11px;
  padding: 4px 9px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--card);
  color: var(--muted);
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mesa-postits {
  position: absolute;
  right: 3%;
  top: 5%;
  z-index: 3;
  max-width: 30%;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.mesa-postit {
  font-size: 11.5px;
  padding: 7px 10px;
  border-radius: 3px;
  background: #fef08a;
  color: #713f12;
  box-shadow: 0 3px 10px rgb(0 0 0 / .14);
  transform: rotate(-1.5deg);
  max-width: 190px;
}
.mesa-you {
  position: absolute;
  left: 50%;
  bottom: 0;
  transform: translateX(-50%);
  z-index: 3;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}
.mesa-you-avatar {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--text);
  color: var(--bg);
  font-weight: 700;
  border: 2px solid var(--card);
}
.mesa-you-name { font-size: 11.5px; color: var(--muted); font-weight: 600; }

.mesa-foot { padding: 8px 16px 16px; }
.mesa-anchor {
  font-size: 12px;
  color: #007e60;
  font-weight: 600;
}
.mesa-anchor-x {
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font: inherit;
  padding: 0 2px;
}
.mesa-composer { width: min(720px, 100%); }
.mesa-input {
  flex: 1;
  min-width: 0;
  resize: none;
  border: 1px solid var(--line);
  border-radius: 17px;
  background: var(--card);
  color: var(--text);
  font: inherit;
  padding: 11px 16px;
  max-height: 110px;
}
.mesa-send {
  width: 40px;
  height: 40px;
  flex: none;
  border: 0;
  border-radius: 50%;
  background: #007e60;
  color: #fff;
  font-size: 17px;
  cursor: pointer;
}
.mesa-send:disabled { opacity: .38; cursor: default; }

/* explosão do clássico: fragmentos voando para fora, tela limpa */
.mesa-fragments { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.mesa-fragment {
  position: absolute;
  border-radius: 8px;
  background: color-mix(in srgb, #007e60 26%, var(--card));
  border: 1px solid var(--line);
  animation: mesa-explode .42s cubic-bezier(.2,.7,.3,1) forwards;
}
@keyframes mesa-explode {
  from { transform: translate(-50%, -50%) rotate(0deg) scale(1); opacity: 1; }
  to { transform: translate(calc(-50% + var(--fx)), calc(-50% + var(--fy))) rotate(var(--fr)) scale(.6); opacity: 0; }
}

/* encaixe Transformers: cada peça chega de fora e assenta no lugar.
   Só transform/opacity; o translate de posição de cada peça é preservado
   via variáveis para não brigar com o layout absoluto. */
.phase-assemble .mesa-piece {
  animation: mesa-assemble .55s cubic-bezier(.2,.9,.25,1.15) both;
  animation-delay: var(--mesa-delay, 0ms);
}
.phase-assemble .mesa-table { --mesa-delay: 0ms; }
.phase-assemble .mesa-result { --mesa-delay: 260ms; }
.phase-assemble .mesa-cards, .phase-assemble .mesa-postits { --mesa-delay: 620ms; }
.phase-assemble .mesa-you, .phase-assemble .mesa-extra { --mesa-delay: 700ms; }
@keyframes mesa-assemble {
  from { opacity: 0; filter: none; }
  60% { opacity: 1; }
  to { opacity: 1; }
}
/* o deslocamento de chegada usa a propriedade translate (separada do
   transform de posicionamento), então nenhuma peça sai do lugar final */
.phase-assemble .mesa-seat { animation-name: mesa-seat-in; }
.phase-assemble .mesa-result { animation-name: mesa-result-in; }
.phase-assemble .mesa-table { animation-name: mesa-table-in; }
@keyframes mesa-seat-in {
  from { opacity: 0; translate: 0 -46px; scale: .7; rotate: -7deg; }
  70% { opacity: 1; translate: 0 3px; scale: 1.04; rotate: 1deg; }
  to { opacity: 1; translate: 0 0; scale: 1; rotate: 0deg; }
}
@keyframes mesa-result-in {
  from { opacity: 0; translate: 0 38px; scale: .86; }
  70% { opacity: 1; translate: 0 -3px; scale: 1.015; }
  to { opacity: 1; translate: 0 0; scale: 1; }
}
@keyframes mesa-table-in {
  from { opacity: 0; scale: .82; rotate: -2.5deg; }
  to { opacity: 1; scale: 1; rotate: 0deg; }
}

@media (prefers-reduced-motion: reduce) {
  .mesa-fragment, .phase-assemble .mesa-piece { animation: none; }
}
@media (max-width: 760px) {
  .mesa-stage { margin: 2px 4px; }
  .mesa-table { width: 97%; height: 88%; }
  .mesa-title { max-width: 34vw; }
  .mesa-cards, .mesa-postits { display: none; }
  .mesa-you-avatar { width: 32px; height: 32px; }
}

.mesa-progress { display:flex; align-items:center; gap:8px; font-size:12px; color:var(--muted); }
.mesa-progress-bar { width:90px; height:4px; border-radius:99px; overflow:hidden; background:var(--line); position:relative; }
.mesa-progress-bar::after { content:''; position:absolute; inset:0; width:40%; background:#007e60; border-radius:99px; animation:mesa-slide 1.1s ease-in-out infinite alternate; }
@keyframes mesa-slide { from { transform:translateX(-60%);} to { transform:translateX(210%);} }
.mesa-stop { border:1px solid #b91c1c; color:#b91c1c; background:var(--card); border-radius:999px; padding:3px 12px; font:inherit; font-size:12px; cursor:pointer; }
.mesa-quick { border:1px solid #007e60; color:#007e60; background:var(--card); border-radius:999px; padding:5px 16px; font:inherit; cursor:pointer; }
.mesa-mentions { display:flex; flex-wrap:wrap; gap:6px; justify-content:center; max-width:720px; }
.mesa-mention { border:1px solid var(--line); background:var(--card); color:var(--text); border-radius:999px; padding:5px 12px; font:inherit; font-size:12.5px; cursor:pointer; }
.mesa-mention:hover, .mesa-quick:hover { border-color:#51d6ac; }
@media (prefers-reduced-motion: reduce) { .mesa-progress-bar::after { animation:none; } }

.mesa-keychip select { max-width:100%; color:var(--text); background:var(--card); }
.mesa-foot { max-height:70%; overflow-y:auto; }
.mesa-keychip { display:flex; gap:8px; align-items:center; flex-wrap:wrap; justify-content:center; font-size:12.5px; color:var(--text); }

.mesa-api-notice { font-size:12px; color:#92400e; background:#fef3c7; border:1px solid #f59e0b; border-radius:12px; padding:7px 12px; max-width:720px; text-align:center; }
.mesa-chip { color:var(--text); }
@media (max-width:760px) {
  .mesa-head { padding:8px 10px; }
  .mesa-foot { padding:6px 10px 12px; }
  .mesa-progress { flex-wrap:wrap; justify-content:center; }
  .mesa-card-cons { width:100%; }
}
</style>
