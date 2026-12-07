<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue';

// Perguntas do modelo (ask_user): uma por página, com abas marcadas quando respondidas, opções para marcar uma ou
// mais e a "outra resposta" escrita. O rascunho fica guardado fora do componente (S.askDraft), então redesenhar a
// conversa não perde o que você marcou. Já respondida: pergunta → resposta.
const props = defineProps({ ask: { type: Object, required: true }, icons: { type: Object, required: true } });
const d = reactive(props.ask.draft || { sel: [], other: [], page: 0 });
const qs = computed(() => props.ask.questions || []);
const answered = (i) => d.sel[i]?.size > 0 || !!d.other[i]?.trim();
const last = computed(() => d.page === qs.value.length - 1);
const canNext = computed(() => (last.value ? qs.value.every((_, k) => answered(k)) : answered(d.page)));
const otherInput = ref(null);
watch(() => d.page, () => nextTick(() => { if (d.focus === d.page) otherInput.value?.focus(); }));

function toggle(j) {
  const s = d.sel[d.page];
  if (s.has(j)) s.delete(j); else s.add(j);
}
function go(p) { d.page = Math.max(0, Math.min(qs.value.length - 1, p)); }
function next() {
  if (!canNext.value) return;
  if (last.value) props.ask.answer(props.ask.collect(d));
  else go(d.page + 1);
}
</script>

<template>
  <div v-if="ask.done" class="askq-done">
    <template v-if="ask.done.text">{{ ask.done.text }}</template>
    <div v-for="(x, i) in ask.done.qa" v-else :key="i" class="askq-qa">
      <div class="askq-q">{{ x.q }}</div>
      <div class="askq-a"><span class="tw:contents" v-html="icons.check"></span>{{ x.a }}</div>
    </div>
  </div>
  <div v-else class="askq" :data-ask="ask.id">
    <div v-if="qs.length > 1" class="askq-tabs" role="tablist">
      <button v-for="(x, k) in qs" :key="k" type="button" role="tab" class="askq-tab" :class="{ cur: k === d.page, done: answered(k) }"
        :aria-selected="k === d.page" :title="x.question" @click="go(k)">
        <span v-if="answered(k)" class="tw:contents" v-html="icons.check"></span><span v-else class="askq-num">{{ k + 1 }}</span>
        <span>{{ x.header || ask.labels.question(k + 1) }}</span>
      </button>
    </div>
    <div class="askq-item">
      <div class="askq-head">
        <span v-if="qs[d.page].header && qs.length === 1" class="askq-tag">{{ qs[d.page].header }}</span>
        <span v-if="qs.length > 1" class="askq-hint">{{ ask.labels.of(d.page + 1, qs.length) }}</span>
        <span class="askq-hint">{{ ask.labels.many }}</span>
      </div>
      <div class="askq-q">{{ qs[d.page].question }}</div>
      <div class="askq-opts" role="group" :aria-label="qs[d.page].question">
        <button v-for="(o, j) in qs[d.page].options" :key="j" type="button" class="askq-opt" :class="{ sel: d.sel[d.page].has(j) }"
          :aria-pressed="d.sel[d.page].has(j)" @click="toggle(j)">
          <span class="askq-mark" v-html="icons.check"></span>
          <span class="askq-txt"><b>{{ o.text }}<span v-if="o.rec" class="askq-rec">{{ ask.labels.recommended }}</span></b><span v-if="o.description">{{ o.description }}</span></span>
        </button>
        <label class="askq-opt askq-own" :class="{ sel: !!d.other[d.page]?.trim() }">
          <span class="askq-mark" v-html="icons.edit"></span>
          <input ref="otherInput" v-model="d.other[d.page]" class="askq-other" :placeholder="ask.labels.other"
            @focus="d.focus = d.page" @blur="d.focus = -1" @keydown.enter="!$event.isComposing && ($event.preventDefault(), next())">
        </label>
      </div>
    </div>
    <div class="askq-foot">
      <button type="button" class="btn sm ghost" :title="ask.labels.skipTitle" @click="ask.answer('skip')">{{ ask.labels.skip }}</button>
      <span class="spacer"></span>
      <button v-if="d.page > 0" type="button" class="btn sm" @click="go(d.page - 1)">{{ ask.labels.back }}</button>
      <button type="button" class="btn sm primary askq-next" :disabled="!canNext" @click="next">{{ last ? ask.labels.send : ask.labels.next }}</button>
    </div>
  </div>
</template>
