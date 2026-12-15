<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue';
import ProofThumb from './overlays/ProofThumb.vue';

// Aba Agentes do painel da direita (motor único, etapa 4). Tudo vem de agentsPanelModel() (13-orquestrador.js),
// derivado das conversas reativas: aqui só há estado de tela (recado aberto, formulário da meta).
const props = defineProps({ model: Object, icons: Object });
const L = computed(() => props.model.labels);

// recado aberto por agente (um de cada vez) e o texto que está sendo escrito
const draft = reactive({ id: '', text: '' });
let inputEl = null;
const setInput = (el) => { if (el) inputEl = el; };
function openDraft(row) {
  draft.id = draft.id === row.id ? '' : row.id;
  draft.text = '';
  if (draft.id) nextTick(() => inputEl?.focus());
}
async function sendDraft(row) {
  const text = draft.text.trim();
  if (!text) return;
  draft.id = ''; draft.text = '';
  await row.send(text);
}
watch(() => props.model.key, () => { draft.id = ''; draft.text = ''; });

// formulário da meta
const form = reactive({ text: '', leader: 'llama', rounds: '', check: '' });
watch(() => props.model.key, () => Object.assign(form, { text: '', leader: 'llama', rounds: '', check: '' }));
const starting = ref(false);
async function start() {
  if (starting.value) return;
  starting.value = true;
  try {
    const ok = await props.model.meta.start({ ...form, rounds: form.rounds === '' ? props.model.meta.rounds : form.rounds });
    if (ok) form.text = '';
  } finally { starting.value = false; }
}
// grupos por atenção: quem espera você em cima, depois quem trabalha, depois quem parou. Cada grupo recolhe
// (por conversa, fora do componente) e a busca filtra pelo nome ou pelo que o agente faz.
const query = ref('');
watch(() => props.model.key, () => { query.value = ''; });
const closedGroups = reactive(new Map());
const groupClosed = (id) => !!closedGroups.get(props.model.key + ':' + id);
function toggleGroup(id) { const k = props.model.key + ':' + id; closedGroups.set(k, !closedGroups.get(k)); }
const groups = computed(() => {
  const q = query.value.trim().toLowerCase();
  const rows = q ? props.model.rows.filter((r) => [r.name, r.text, r.task, r.profile].some((t) => String(t || '').toLowerCase().includes(q))) : props.model.rows;
  return [
    { id: 'waiting', label: L.value.groupWaiting, rows: rows.filter((r) => r.waiting) },
    { id: 'working', label: L.value.groupWorking, rows: rows.filter((r) => r.live && !r.waiting) },
    { id: 'stopped', label: L.value.groupStopped, rows: rows.filter((r) => !r.live && !r.waiting) },
  ].filter((g) => g.rows.length);
});
// uma linha por agente; os detalhes (recado, parar, nível, prova) abrem embaixo ao clicar na linha
const openRows = reactive(new Set());
watch(() => props.model.key, () => openRows.clear());
const isOpen = (row) => openRows.has(row.id) || draft.id === row.id;
function toggleRow(row) { if (openRows.has(row.id)) { openRows.delete(row.id); if (draft.id === row.id) draft.id = ''; } else openRows.add(row.id); }
function lineClick(row, ev) { if (!ev.target.closest('button, select, a, input, label')) toggleRow(row); }
const modeIndex = computed(() => Math.max(0, props.model.modes.findIndex((m) => m.id === props.model.mode)));
const roundCells = computed(() => {
  const m = props.model.meta;
  if (!m?.running || !m.max) return [];
  const n = Math.min(m.max, 12);
  return Array.from({ length: n }, (_, i) => i < m.done ? 'done' : i === m.done ? 'now' : 'next');
});
</script>

<template>
  <div class="ag-pane" :data-mode="model.mode">
    <div v-if="model.child" class="ag-child">
      <p>{{ model.text }}</p>
      <button v-if="model.back" type="button" class="btn" @click="model.back">{{ L.back }}</button>
    </div>
    <template v-else>
      <div class="ag-top">
        <div class="seg ag-modes" role="group" :aria-label="L.modes" :style="{ '--ag-mode': modeIndex }">
          <span class="ag-modes-pill" aria-hidden="true"></span>
          <button v-for="m in model.modes" :key="m.id" type="button" :data-mode="m.id" :class="{ on: model.mode === m.id }"
            :aria-pressed="model.mode === m.id" :title="{ help: L.helpHint, team: L.teamHint, meta: L.metaHint }[m.id]" @click="model.setMode(m.id)">{{ m.label }}</button>
        </div>
      </div>

      <Transition name="ag-swap" mode="out-in">
        <div :key="model.mode" class="ag-body">
          <!-- Meta: em andamento, ou o formulário para começar -->
          <template v-if="model.mode === 'meta'">
            <p v-if="!model.meta.running" class="ag-hint">{{ L.metaHint }}</p>
            <section v-if="model.meta.running" class="ag-meta" :aria-label="L.meta">
              <div class="ag-meta-head">
                <span class="ag-phase" :class="model.meta.phase"><i></i>{{ model.meta.phaseLabel }}</span>
                <small>{{ model.meta.leader }}</small>
              </div>
              <b class="ag-meta-goal">{{ model.meta.text }}</b>
              <p v-if="model.meta.why && model.meta.phase !== 'active'" class="ag-why" :class="model.meta.phase">{{ model.meta.why }}</p>
              <p v-if="model.meta.summary && model.meta.phase === 'done'" class="ag-why done">{{ model.meta.summary }}</p>
              <div v-if="roundCells.length" class="ag-rounds" role="img" :aria-label="model.meta.round">
                <span v-for="(cell, i) in roundCells" :key="i" :class="cell"></span>
              </div>
              <small class="ag-muted">{{ model.meta.round }}</small>
              <div v-if="model.meta.judge.length" class="ag-judge">
                <small class="ag-label">{{ L.judge }}</small>
                <TransitionGroup name="ag-row" tag="ul">
                  <li v-for="j in model.meta.judge" :key="j.id"><i></i>{{ j.text }}</li>
                </TransitionGroup>
              </div>
              <div class="ag-actions wide">
                <button v-if="model.meta.pause" type="button" class="btn" @click="model.meta.pause">{{ L.pause }}</button>
                <button v-if="model.meta.resume" type="button" class="btn" @click="model.meta.resume">{{ L.resume }}</button>
                <button v-if="model.meta.adjust" type="button" class="btn" @click="model.meta.adjust">{{ L.adjust }}</button>
                <button v-if="model.meta.end" type="button" class="btn danger" @click="model.meta.end">{{ L.end }}</button>
                <button v-if="model.meta.fresh" type="button" class="btn" @click="model.meta.fresh">{{ L.fresh }}</button>
              </div>
            </section>
            <form v-else class="ag-form" @submit.prevent="start">
              <label>{{ L.goal }}
                <textarea v-model="form.text" class="input" rows="3" :placeholder="L.goalPlaceholder"></textarea>
              </label>
              <fieldset>
                <legend>{{ L.leader }}</legend>
                <label v-for="l in model.meta.leaders" :key="l.id" class="ag-leader" :class="{ on: form.leader === l.id, off: l.disabled }">
                  <input v-model="form.leader" type="radio" name="ag-leader" :value="l.id" :disabled="l.disabled">
                  <span><b>{{ l.label }}</b><small>{{ l.hint }}</small></span>
                </label>
              </fieldset>
              <div class="ag-form-row">
                <label>{{ L.rounds }}<input v-model="form.rounds" class="input" inputmode="numeric" :placeholder="String(model.meta.rounds)"></label>
                <label>{{ L.check }}<input v-model="form.check" class="input mono" :placeholder="L.checkPlaceholder" spellcheck="false"></label>
              </div>
              <button type="submit" class="btn primary ag-start" :disabled="starting || !form.text.trim()">{{ L.start }}</button>
            </form>
          </template>

          <!-- Ajuda e Equipe: a lista de agentes (na Equipe, o quadro em cima) -->
          <template v-else>
            <template v-if="model.mode === 'team'">
              <button v-if="model.board" type="button" class="ag-board" @click="model.board.open">
                <span class="tw:contents" aria-hidden="true" v-html="icons.list"></span>
                <span class="tw:flex-1 tw:truncate">{{ model.board.label }}</span>
                <span class="ag-board-go">{{ L.seeBoard }}</span>
              </button>
              <p v-else class="ag-empty">{{ L.teamEmpty }}</p>
            </template>
            <p v-if="!model.rows.length && model.mode === 'help'" class="ag-empty">{{ L.empty }}</p>
            <label v-if="model.rows.length > 4" class="ag-search">
              <span class="tw:contents" aria-hidden="true" v-html="icons.search"></span>
              <input v-model="query" type="search" :placeholder="L.search" :aria-label="L.search" @keydown.esc.stop="query = ''">
            </label>
            <p v-if="query && !groups.length" class="ag-empty">{{ L.noMatch }}</p>
            <TransitionGroup tag="div" name="ag-row" class="ag-groups">
              <section v-for="g in groups" :key="g.id" class="ag-group" :data-group="g.id">
                <button type="button" class="ag-group-head" :aria-expanded="!groupClosed(g.id)" @click="toggleGroup(g.id)">
                  <span class="ag-chev" :class="{ closed: groupClosed(g.id) }" aria-hidden="true" v-html="icons.down"></span>
                  <i v-if="g.id === 'waiting'" class="ag-gdot" aria-hidden="true"></i>
                  <span>{{ g.label }}</span><small>{{ g.rows.length }}</small>
                  <small v-if="g.id === 'working'" class="ag-slots">{{ model.slots.label }}</small>
                </button>
                <TransitionGroup v-if="!groupClosed(g.id)" tag="ul" name="ag-row" class="ag-list">
                  <li v-for="row in g.rows" :key="row.id" class="ag-row" :class="[row.state, { waiting: row.waiting, open: isOpen(row) }]" :data-agent="row.id">
                    <div class="ag-line" @click="lineClick(row, $event)">
                      <span class="ag-dot" :class="row.waiting ? 'waiting' : row.state" aria-hidden="true">
                        <span v-if="row.state === 'done'" class="tw:contents" v-html="icons.check"></span>
                      </span>
                      <button v-if="row.open" type="button" class="ag-name tw:truncate" :title="L.open" @click="row.open">{{ row.name }}</button>
                      <b v-else class="ag-name tw:truncate">{{ row.name }}</b>
                      <Transition name="ag-text" mode="out-in">
                        <p :key="row.text + row.stepsLabel" class="ag-text tw:truncate" :title="row.task">{{ row.live ? row.text || row.task : [row.stateLabel, row.text || row.task].filter(Boolean).join(' · ') }}</p>
                      </Transition>
                      <span v-if="row.proof" class="ag-chip" :class="'p-' + row.proof.kind" :title="row.proof.label" aria-hidden="true"><span v-if="row.proof.icon" class="tw:contents" v-html="row.proof.icon"></span><i v-else></i></span>
                      <button v-if="row.waiting && row.open" type="button" class="ag-reply" @click="row.open">{{ L.reply }}</button>
                      <button type="button" class="ag-more" :aria-expanded="isOpen(row)" :aria-label="L.more + ': ' + row.name" :title="L.more" @click="toggleRow(row)">
                        <span class="tw:contents" aria-hidden="true" v-html="icons.down"></span>
                      </button>
                    </div>
                    <Transition name="ag-text">
                      <div v-if="isOpen(row)" class="ag-detail">
                        <small v-if="row.profile || row.stepsLabel || row.task" class="ag-meta-line tw:truncate" :title="row.task">{{ [row.profile, row.stepsLabel, row.task].filter(Boolean).join(' · ') }}</small>
                        <label v-if="row.setLevel" class="ag-level" :title="row.levelUp || L.level">
                          <span>{{ L.level }}</span>
                          <select :value="row.level" :aria-label="L.level + ': ' + row.name" @change="row.setLevel($event.target.value)">
                            <option v-for="lv in model.levels" :key="lv.id" :value="lv.id">{{ lv.label }}</option>
                          </select>
                        </label>
                        <!-- a prova do agente (como no esboço): gravação, selo, passos e Ver a prova; sem prova, a faixa âmbar -->
                        <div v-if="row.proof" class="ag-proof-box">
                          <div v-if="row.proof && row.proof.kind !== 'missing'" class="ag-result">
                            <ProofThumb v-if="row.proof.shot" class="ag-thumb" :shot="row.proof.shot" :more="row.proof.more" :label="row.proof.openLabel" @open="row.proof.open('shots')" />
                            <div class="ag-result-body">
                              <span class="ag-proof" :class="'p-' + row.proof.kind" :title="row.proof.title"><span v-if="row.proof.icon" class="tw:contents" aria-hidden="true" v-html="row.proof.icon"></span><span class="tw:truncate">{{ row.proof.label }}</span></span>
                              <small v-if="row.proof.card?.source" class="ag-src">{{ row.proof.card.source }}</small>
                            </div>
                            <ol v-if="row.proof.card?.steps?.length" class="ag-steps"><li v-for="(s, i) in row.proof.card.steps.slice(0, 2)" :key="i" class="tw:truncate">{{ s }}</li></ol>
                            <div class="ag-result-act">
                              <button v-if="row.proof.open" type="button" class="ag-link" @click="row.proof.open()">{{ row.proof.openLabel }}</button>
                              <button v-if="row.proof.comment" type="button" class="ag-link" @click="row.proof.comment">{{ row.proof.commentLabel }}</button>
                            </div>
                          </div>
                          <div v-else-if="row.proof" class="ag-result miss">
                            <span class="ag-miss-dot" aria-hidden="true"></span>
                            <span class="ag-miss-t" :title="row.proof.title">{{ row.proof.label }}</span>
                            <button v-if="row.proof.ask" type="button" class="ag-link" @click="row.proof.ask">{{ row.proof.askLabel }}</button>
                            <button v-if="row.proof.comment" type="button" class="ag-link" @click="row.proof.comment">{{ row.proof.commentLabel }}</button>
                          </div>
                        </div>
                        <div class="ag-actions">
                          <button v-if="row.cont" type="button" class="ag-link" @click="row.cont">{{ L.cont }}</button>
                          <button v-if="row.send" type="button" class="ag-link" :aria-expanded="draft.id === row.id" @click="openDraft(row)">{{ L.send }}</button>
                          <button v-if="row.stop" type="button" class="ag-link danger" @click="row.stop">{{ L.stop }}</button>
                          <button v-if="row.open" type="button" class="ag-link quiet ag-open" @click="row.open">{{ L.open }}</button>
                        </div>
                        <Transition name="ag-text">
                          <form v-if="draft.id === row.id" class="ag-draft" @submit.prevent="sendDraft(row)">
                            <input :ref="setInput" v-model="draft.text" class="input" :aria-label="L.send + ': ' + row.name" @keydown.esc.stop.prevent="draft.id = ''">
                            <button type="submit" class="btn primary" :disabled="!draft.text.trim()">{{ L.sendNow }}</button>
                          </form>
                        </Transition>
                      </div>
                    </Transition>
                    <ul v-if="row.kids.length" class="ag-kids">
                      <li v-for="k in row.kids" :key="k.id" class="ag-kid" :class="k.state">
                        <span class="ag-dot" :class="k.state" aria-hidden="true"></span><b>{{ k.name }}</b><small>{{ k.stateLabel }}</small>
                      </li>
                    </ul>
                  </li>
                </TransitionGroup>
              </section>
            </TransitionGroup>
          </template>
        </div>
      </Transition>

      <div v-if="model.mode !== 'meta'" class="ag-foot">
        <button type="button" class="btn ag-call" @click="model.call"><span class="tw:contents" aria-hidden="true" v-html="icons.plus"></span>{{ L.call }}</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.ag-pane { display: flex; flex-direction: column; min-height: 100%; }
.ag-top { display: flex; flex-direction: column; gap: 10px; padding: 12px 12px 8px; }
.ag-modes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-self: stretch; position: relative; padding: 3px; gap: 2px; }
.ag-modes button { min-height: 30px; position: relative; z-index: 1; transition: color .2s ease; }
/* o fundo do modo escolhido desliza entre Ajuda, Equipe e Meta em vez de pular */
.ag-modes button.on { background: transparent; box-shadow: none; }
.ag-modes-pill { position: absolute; top: 3px; bottom: 3px; left: 3px; width: calc((100% - 10px) / 3); border-radius: 7px;
  background: var(--card); box-shadow: 0 1px 2px rgba(0,0,0,.08); transform: translateX(calc(var(--ag-mode, 0) * (100% + 2px)));
  transition: transform .22s cubic-bezier(.3,.7,.2,1); }
.ag-search { display: flex; align-items: center; gap: 8px; margin: 0 4px; height: 32px; padding: 0 10px; border: 1px solid var(--line); border-radius: 8px; color: var(--muted); }
.ag-search :deep(svg) { width: 14px; height: 14px; flex: none; }
.ag-search input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; font: inherit; font-size: 13px; color: var(--text); }
.ag-groups { display: flex; flex-direction: column; gap: 6px; position: relative; }
.ag-group { display: flex; flex-direction: column; gap: 2px; }
.ag-group-head { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 30px; padding: 0 8px; border: 0; border-radius: 8px;
  background: var(--hover); color: var(--text-2); font: inherit; font-size: 12.5px; font-weight: 500; cursor: pointer; text-align: left; }
.ag-group-head small { color: var(--muted); font-weight: 400; }
.ag-chev { display: inline-flex; transition: transform .18s ease; }
.ag-chev :deep(svg) { width: 11px; height: 11px; stroke-width: 2.6; }
.ag-chev.closed { transform: rotate(-90deg); }
.ag-gdot { width: 7px; height: 7px; border-radius: 50%; background: var(--warn); flex: none; }
.ag-board { display: flex; align-items: center; gap: 8px; margin: 0 4px; min-height: 36px; padding: 0 10px; border: 1px solid var(--line); border-radius: 9px;
  background: transparent; color: var(--text); font: inherit; font-size: 13px; cursor: pointer; text-align: left; }
.ag-board:hover { background: var(--hover); }
.ag-board :deep(svg) { width: 15px; height: 15px; flex: none; color: var(--muted); }
.ag-board-go { color: var(--accent-ink); font-size: 12.5px; flex: none; }
.ag-group-head .ag-slots { margin-left: auto; }
.ag-slotbar, .ag-progress { display: block; height: 4px; border-radius: 999px; background: var(--hover); overflow: hidden; }
.ag-slotbar { width: 80px; }
.ag-slotbar i, .ag-progress i { display: block; height: 100%; background: var(--accent); transform-origin: left; transition: transform .25s ease; }
.ag-body { flex: 1; display: flex; flex-direction: column; gap: 8px; padding: 0 8px 8px; }
.ag-result { margin: 4px 0 2px 16px; padding: 8px; border-radius: 10px; background: var(--bg); box-shadow: inset 0 0 0 1px var(--line); display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: flex-start; min-width: 0; }
.ag-thumb.proof-thumb { width: 72px; height: 46px; }
.ag-result-body { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 3px; }
.ag-src { font-size: 11.5px; color: var(--muted); }
.ag-steps { margin: 0; padding-left: 18px; width: 100%; box-sizing: border-box; font-size: 12px; line-height: 1.5; color: var(--text-2); list-style: decimal; }
.ag-steps li { max-width: 100%; }
.ag-result-act { display: flex; flex-direction: row; flex-wrap: wrap; align-items: center; gap: 2px; width: 100%; margin-left: -6px; }
.ag-result-act .ag-link, .ag-result.miss .ag-link { display: inline-flex; align-items: center; width: auto; flex: none; }
.ag-result.miss { align-items: center; flex-wrap: wrap; gap: 2px 6px; padding: 4px 6px 4px 10px; background: var(--warn-soft); box-shadow: none; font-size: 12.5px; }
.ag-miss-dot { flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--warn); }
.ag-miss-t { flex: 1; min-width: 60px; color: var(--text); font-weight: 600; }
.ag-proof.open, .ag-proof.open:hover { border: 0; cursor: pointer; font-family: inherit; }
.ag-proof.open:hover { filter: brightness(.97); }
.ag-proof { margin-right: 6px; display: inline-flex; align-items: center; gap: 4px; min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; font-weight: 600; padding: 1px 8px; border-radius: 999px; }
.ag-proof :deep(svg) { width: 11px; height: 11px; stroke-width: 2.8; flex: none; }
.ag-proof.p-ok { background: var(--accent-soft); color: var(--accent-ink, var(--accent)); }
.ag-proof.p-fail { background: var(--err-soft); color: var(--err); }
.ag-proof.p-missing { background: var(--warn-soft); color: var(--text-2); font-weight: 500; }
.ag-hint { margin: 0 4px; font-size: 12.5px; line-height: 1.45; color: var(--muted); }
.ag-empty { margin: 8px 4px; font-size: 13px; color: var(--text-2); }
.ag-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.ag-row { display: flex; flex-direction: column; border-radius: 8px; }
.ag-row.open { background: var(--hover); }
/* uma linha: estado, nome, o que faz (cinza), selo da prova, Responder e o botão de detalhes */
.ag-line { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 36px; padding: 0 4px 0 8px; border-radius: 8px; font-size: 13.5px; cursor: pointer; }
.ag-line:hover { background: var(--hover); }
.ag-line .ag-text { flex: 1 1 0; min-width: 0; margin: 0; font-size: 12.5px; color: var(--muted); }
.ag-chip { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%; }
.ag-chip :deep(svg) { width: 11px; height: 11px; stroke-width: 2.8; }
.ag-chip.p-ok { background: var(--accent-soft); color: var(--accent-ink, var(--accent)); }
.ag-chip.p-fail { background: var(--err-soft); color: var(--err); }
.ag-chip.p-missing i { width: 7px; height: 7px; border-radius: 50%; background: var(--warn); }
.ag-reply { flex: none; height: 26px; padding: 0 9px; border: 1px solid var(--line); border-radius: 7px; background: var(--card); color: var(--text); font: inherit; font-size: 12.5px; cursor: pointer; }
.ag-reply:hover { background: var(--hover); }
.ag-more { flex: none; width: 26px; height: 26px; border: 0; border-radius: 7px; background: transparent; color: var(--muted); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.ag-more:hover { background: var(--card); color: var(--text); }
.ag-more :deep(svg) { width: 13px; height: 13px; transition: transform .18s ease; }
.ag-more[aria-expanded=true] :deep(svg) { transform: rotate(180deg); }
.ag-line .ag-name { flex: 0 1 auto; max-width: 62%; }
.ag-meta-line { font-size: 12px; color: var(--muted); }
.ag-detail { display: flex; flex-direction: column; gap: 6px; padding: 2px 10px 10px 24px; }
.ag-detail .ag-level { margin: 0; align-self: flex-start; gap: 8px; font-size: 12.5px; color: var(--text-2); }
.ag-detail .ag-actions { margin-left: -6px; }
.ag-dot.waiting { background: var(--warn); border-color: var(--warn); }
.ag-line b, .ag-name { font-weight: 600; min-width: 0; flex: 0 1 auto; }
.ag-name { border: 0; background: transparent; padding: 0; font: inherit; font-weight: 600; color: inherit; cursor: pointer; text-align: left; }
.ag-name:hover { text-decoration: underline; }
.ag-profile { flex: none; font-size: 11.5px; color: var(--muted); }
.ag-meta-r { margin-left: auto; font-size: 12px; color: var(--text-2); white-space: nowrap; }
.ag-dot { flex: none; width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid var(--muted); box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; }
.ag-dot.running, .ag-dot.queued { width: 12px; height: 12px; border-color: var(--accent); border-right-color: transparent; animation: ag-spin 1s linear infinite; }
.ag-dot.queued { animation: none; border-style: dashed; }
.ag-dot.done { border: 0; width: 13px; height: 13px; color: var(--accent); }
.ag-dot.done :deep(svg) { width: 13px; height: 13px; stroke-width: 2.8; }
.ag-dot.error { border-color: var(--err); background: var(--err); }
.ag-text { margin: 0; }
.ag-progress { margin-left: 16px; }
.ag-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; margin-left: 10px; }
.ag-actions.wide { margin: 4px 0 0; gap: 6px; }
.ag-link { border: 0; background: transparent; min-height: 28px; padding: 0 6px; border-radius: 7px; font: inherit; font-size: 12.5px; color: var(--accent-ink); cursor: pointer; }
.ag-link:hover { background: var(--hover); }
.ag-level { display: inline-flex; align-items: center; margin-left: auto; flex: none; }
.ag-level select { border: 0; background: transparent; color: var(--text-2); font: inherit; font-size: 12px; min-height: 26px; padding: 0 2px; border-radius: 7px; cursor: pointer; }
.ag-level select:hover { background: var(--hover); }
.ag-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.ag-link.danger, .btn.danger { color: var(--err); }
.ag-link.quiet { color: var(--text-2); }
.ag-draft { display: flex; gap: 6px; margin-left: 10px; }
.ag-draft .input { flex: 1; min-width: 0; }
.ag-kids { list-style: none; margin: 2px 0 0 11px; padding: 0 0 0 12px; border-left: 1px solid var(--line-2); display: flex; flex-direction: column; gap: 2px; }
.ag-kid { display: flex; align-items: center; gap: 8px; font-size: 13px; min-height: 24px; }
.ag-kid small { color: var(--muted); }
.ag-foot { margin-top: auto; padding: 10px 12px 12px; border-top: 1px solid var(--line); }
.ag-call { width: 100%; justify-content: center; gap: 6px; }
.ag-call :deep(svg) { width: 14px; height: 14px; }
.ag-child { padding: 16px 14px; display: flex; flex-direction: column; gap: 10px; font-size: 13.5px; color: var(--text-2); }
.ag-child p { margin: 0; }
/* Meta */
.ag-meta { display: flex; flex-direction: column; gap: 10px; padding: 4px 6px; }
.ag-meta-head { display: flex; align-items: center; gap: 8px; }
.ag-meta-head small, .ag-muted { font-size: 12.5px; color: var(--muted); }
.ag-phase { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 9px; border-radius: 999px; background: var(--accent-soft); color: var(--accent-ink); font-size: 12.5px; font-weight: 600; }
.ag-phase i { width: 6px; height: 6px; border-radius: 50%; background: var(--accent); }
.ag-phase.active i { animation: ag-pulse 1.6s ease-in-out infinite; }
.ag-phase.paused { background: var(--field); color: var(--text-2); }
.ag-phase.paused i { background: var(--muted); }
.ag-phase.blocked { background: var(--warn-soft); color: var(--text); }
.ag-phase.blocked i { background: var(--warn); }
.ag-why { margin: 0; font-size: 13px; line-height: 1.45; color: var(--text-2); }
.ag-why.blocked { color: var(--text); }
.ag-meta-goal { font-size: 14.5px; line-height: 1.4; }
.ag-rounds { display: flex; gap: 3px; }
.ag-rounds span { flex: 1; height: 6px; border-radius: 3px; background: var(--hover); transition: background-color .25s ease; }
.ag-rounds .done { background: var(--accent); }
.ag-rounds .now { background: var(--accent); opacity: .5; }
.ag-label { font-size: 12px; font-weight: 600; color: var(--muted); }
.ag-judge ul { list-style: none; margin: 4px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.ag-judge li { display: flex; gap: 8px; font-size: 13px; line-height: 1.45; }
.ag-judge li i { flex: none; width: 8px; height: 8px; margin-top: 5px; border-radius: 50%; background: var(--warn); }
.ag-form { display: flex; flex-direction: column; gap: 14px; padding: 4px 6px; }
.ag-form label, .ag-form legend { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 500; }
.ag-form fieldset { border: 0; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.ag-form textarea { resize: vertical; min-height: 64px; }
.ag-leader { flex-direction: row !important; align-items: center; gap: 10px !important; padding: 8px 10px; border-radius: 9px; cursor: pointer; font-weight: 400 !important; }
.ag-leader.on { background: var(--accent-soft); }
.ag-leader.off { opacity: .55; cursor: default; }
.ag-leader input { accent-color: var(--accent); margin: 0; }
.ag-leader span { display: flex; flex-direction: column; }
.ag-leader b { font-size: 13px; font-weight: 600; }
.ag-leader small { font-size: 12px; color: var(--text-2); }
.ag-form-row { display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 8px; }
.ag-start { width: 100%; justify-content: center; min-height: 38px; }
/* movimento: só transform e opacity, 150 a 250 ms */
@keyframes ag-spin { to { transform: rotate(360deg); } }
@keyframes ag-pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .4; transform: scale(.75); } }
.ag-row-enter-active, .ag-row-leave-active, .ag-row-move { transition: transform .22s ease, opacity .22s ease; }
.ag-row-enter-from, .ag-row-leave-to { opacity: 0; transform: translateY(6px); }
.ag-row-leave-active { position: absolute; }
.ag-swap-enter-active, .ag-swap-leave-active { transition: opacity .15s ease, transform .15s ease; }
.ag-swap-enter-from { opacity: 0; transform: translateX(8px); }
.ag-swap-leave-to { opacity: 0; transform: translateX(-8px); }
.ag-text-enter-active, .ag-text-leave-active { transition: opacity .18s ease, transform .18s ease; }
.ag-text-enter-from, .ag-text-leave-to { opacity: 0; transform: translateY(-3px); }
@media (prefers-reduced-motion: reduce) {
  .ag-dot.running, .ag-phase.active i { animation: none; }
  .ag-more :deep(svg) { transition: none; }
  .ag-row-enter-active, .ag-row-leave-active, .ag-row-move, .ag-swap-enter-active, .ag-swap-leave-active,
  .ag-text-enter-active, .ag-text-leave-active, .ag-slotbar i, .ag-progress i, .ag-rounds span,
  .ag-modes-pill, .ag-modes button, .ag-chev { transition: none; }
}
@media (max-width: 860px) {
  .ag-link, .ag-modes button, .ag-group-head, .ag-board { min-height: 44px; }
  .ag-search { height: 44px; }
  .ag-level select { min-height: 36px; }
  .ag-open { display: none; }
  .ag-actions { gap: 0; margin-left: 4px; }
  .ag-link { padding: 0 6px; }
  .ag-level select { padding: 0 2px; }
  .ag-call, .ag-start { min-height: 44px; }
}
</style>
