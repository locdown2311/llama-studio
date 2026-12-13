<script setup>
import ComposerUsage from './ComposerUsage.vue';
import ComposerMenu from './ComposerMenu.vue';
import MentionMenu from './MentionMenu.vue';
import { playMotion } from './motion.js';
import { onMounted, onBeforeUnmount, ref } from 'vue';
import AttachmentTray from './AttachmentTray.vue';
import { useAttachments } from './useAttachments.js';
import { useHoldWhilePressing } from './useHoldWhilePressing.js';
import { useCompletionGhost } from './useCompletionGhost.js';

const props = defineProps({
  state: { type: Object, required: true },
  reasoning: { type: Object, required: true },
  attachments: { type: Object, required: true },
  editorEvents: { type: Object, required: true },
  actions: { type: Object, required: true },
  labels: { type: Object, required: true },
  icons: { type: Object, required: true },
});
const editor = ref(null);
let observer, growth;
onMounted(() => {
  let height;
  observer = new ResizeObserver(([entry]) => {
    const next = entry.contentRect.height;
    const delta = next - height;
    height = next;
    if (!(delta > 1) || document.activeElement !== editor.value) return;
    growth?.cancel();
    growth = playMotion(editor.value, [{ clipPath: 'inset(' + Math.min(delta, 25) + 'px 0 0)' },
      { clipPath: 'inset(0)' }], { duration: 135, id: 'editor-grow' });
  });
  observer.observe(editor.value);
});
onBeforeUnmount(() => observer?.disconnect());
const { items: attachmentItems } = useAttachments(editor, props.attachments);
// toque fora do texto em andamento: a caixa só encolhe depois que o clique chegou ao destino
const holdOpen = useHoldWhilePressing(editor);
// sugestão ao digitar: texto em cinza no fim do editor, desenhado a partir de state.completion
useCompletionGhost(editor, props.state, () => props.actions.acceptCompletion?.());
// um menu aberto por vez: state.menu = { id, blocks, ... } (montado pelo JS do studio)
const menuFor = (state, id) => (state.menu?.id === id ? state.menu : null);
// Um botão da barra ou dos anexos não tira o foco do texto: no celular a caixa encolhe ao perder o foco, e o
// botão sairia de baixo do dedo entre apertar e soltar (o clique se perdia).
function keepEditorFocus(e) {
  if (e.target.closest('button') && document.activeElement?.id === 'input') e.preventDefault();
}
</script>

<template>
  <AttachmentTray @pointerdown="keepEditorFocus" :items="attachmentItems" :icons="icons" :labels="labels.attachments" :actions="attachments" />
  <!-- O navegador mantém o DOM editável. As funções de edição usam Range e etiquetas inline. -->
  <div id="input" ref="editor" class="editor tw:min-h-[54px] tw:max-h-[300px] tw:overflow-y-auto tw:px-[20px] tw:pt-[16px] tw:pb-[8px] tw:leading-[1.9]
    tw:mobile:min-h-[38px] tw:mobile:max-h-[38px] tw:mobile:px-[12px] tw:mobile:py-[8px] tw:mobile:leading-[22px]
    tw:mobile:not-focus:overflow-y-hidden tw:mobile:focus:min-h-[76px] tw:mobile:focus:max-h-[max(76px,min(200px,30dvh))]
    tw:mobile:motion-safe:not-focus:transition-[min-height,max-height] tw:mobile:motion-safe:not-focus:duration-180
    tw:mobile:motion-safe:not-focus:ease-(--motion-ease) tw:mobile:motion-reduce:transition-none
    tw:mobile:[&.hold-open]:min-h-[76px] tw:mobile:[&.hold-open]:max-h-[max(76px,min(200px,30dvh))]"
    :class="{ 'hold-open': holdOpen }"
    contenteditable="true" tabindex="0" role="textbox" :aria-label="labels.editor" aria-multiline="true" spellcheck="true"
    :data-placeholder="labels.placeholder" v-on="editorEvents"></div>
  <!-- ditado: as frases prontas já entram no texto; aqui fica a frase que você ainda está falando -->
  <div v-if="state.dictation" class="dict-live" :class="{ hearing: state.dictation.hearing }" role="status" aria-live="polite">
    <span class="dict-dot" aria-hidden="true"></span>
    <span v-if="state.dictation.partial" class="dict-partial">{{ state.dictation.partial }}</span>
    <span v-else class="dict-hint">{{ state.dictation.hint }}</span>
  </div>
  <!-- sugestão ao digitar: o texto em cinza fica no editor; aqui só o lembrete de como aceitar -->
  <!-- fica acima da caixa (dentro dela cobriria o texto) -->
  <div v-if="state.completion" class="complete-hint tw:pointer-events-none tw:absolute tw:right-[12px] tw:top-[-30px] tw:z-1 tw:flex tw:items-center tw:gap-[5px]
    tw:rounded-[99px] tw:border tw:border-(--line) tw:bg-(--card) tw:px-[9px] tw:py-[3px] tw:text-[11.5px] tw:text-(--muted) tw:shadow-(--sh-1)" role="status">
    <kbd class="tw:mobile:hidden tw:rounded-[5px] tw:border tw:border-(--line-2) tw:bg-(--card) tw:px-[5px] tw:font-mono tw:text-[10.5px] tw:leading-[16px]">Tab</kbd>
    <span class="tw:mobile:hidden">{{ labels.completeTab }}</span>
    <span class="tw:hidden tw:mobile:inline">{{ labels.completeTap }}</span>
  </div>
  <div class="bar tw:relative tw:flex tw:min-w-0 tw:flex-wrap tw:items-center" @pointerdown="keepEditorFocus">
    <div class="bar-inputs pick-wrap tw:flex tw:items-center tw:gap-[inherit]">
      <button id="plus-btn" class="bar-btn round" type="button" :title="labels.insert" :aria-label="labels.insert"
        aria-controls="pop-plus" :aria-expanded="state.menu?.id === 'pop-plus'" @click="actions.insert" v-html="icons.insert"></button>
      <ComposerMenu id="pop-plus" :menu="menuFor(state, 'pop-plus')" :icons="icons" @close="actions.closeMenu" />
      <button id="pick-model" class="bar-btn" type="button" :title="state.model.title"
        aria-controls="pop-model" :aria-expanded="['pop-model', 'pop-think'].includes(state.menu?.id)" @click="actions.model">
        <span class="dot" :class="state.model.dot"></span><b :key="state.model.label">{{ state.model.label }}</b>
        <span class="model-effort" :title="reasoning.label">{{ reasoning.options[reasoning.value] }}</span>
        <span class="tw:contents" aria-hidden="true" v-html="icons.caret"></span>
      </button>
      <ComposerMenu id="pop-model" :menu="menuFor(state, 'pop-model')" :icons="icons" @close="actions.closeMenu" />
      <ComposerMenu id="pop-think" :menu="menuFor(state, 'pop-think')" :icons="icons" @close="actions.closeMenu" />
      <button id="approval-shortcut" class="bar-btn icon-only" type="button" :hidden="!state.approvalShortcut"
        :class="{ on: state.approvalShortcut?.on }" :style="{ '--on': state.approvalShortcut?.color }"
        :title="state.approvalShortcut?.title" :aria-label="state.approvalShortcut?.title"
        aria-controls="pop-approve" :aria-expanded="state.menu?.id === 'pop-approve'" @click="actions.approve" v-html="state.approvalShortcut?.icon"></button>
      <ComposerMenu id="pop-approve" :menu="menuFor(state, 'pop-approve')" :icons="icons" @close="actions.closeMenu" />
      <button id="more-btn" class="bar-btn more-btn" type="button" :title="labels.options" :aria-label="labels.options"
        :aria-expanded="state.optionsOpen" aria-controls="bar-more" @click="actions.options">
        <span class="tw:contents" aria-hidden="true" v-html="icons.options"></span>
        <span v-if="state.activeOptions" class="more-n" aria-hidden="true">{{ state.activeOptions }}</span>
      </button>
      <div id="bar-more" class="popover bar-more" :class="{ open: state.optionsOpen }" :inert="!state.optionsOpen">
        <button v-for="option in state.options" :id="`pick-${option.id}`" :key="option.id" type="button"
          class="bar-btn icon-only" :class="{ on: option.on }" :style="{ '--on': option.color }"
          :hidden="option.hidden" :title="option.title" :aria-label="option.title"
          :aria-expanded="option.id === 'plan' ? null : state.menu?.id === `pop-${option.id}`" @click="actions[option.id]">
          <span v-if="option.avatar" class="p-ava" :style="{ background: option.color }" aria-hidden="true">{{ option.avatar }}</span>
          <span v-else class="tw:contents" aria-hidden="true" v-html="option.icon"></span>
          <span v-if="option.badge" class="badge">{{ option.badge }}</span>
          <span class="bar-label">{{ option.label }}</span>
        </button>
      </div>
      <ComposerMenu v-for="id in ['pop-persona', 'pop-auto', 'pop-skills', 'pop-mcp', 'pop-ws']" :id="id" :key="id"
        :menu="menuFor(state, id)" :icons="icons" @close="actions.closeMenu" />
    </div>
    <div class="bar-actions tw:flex tw:items-center tw:gap-[inherit]">
      <div class="composer-meters pick-wrap">
        <!-- pedidos por minuto e contexto num ícone só: os números aparecem perto do limite; o clique mostra os dois -->
        <ComposerUsage :requests="state.requests" :context="state.context" :labels="labels" :open="state.menu?.id === 'pop-usage'" @click="actions.usage" />
        <ComposerMenu id="pop-usage" :menu="menuFor(state, 'pop-usage')" :icons="icons" @close="actions.closeMenu" />
      </div>
      <button id="voice-mode-btn" class="mic-btn" type="button" :class="{ rec: state.voiceOn }" :aria-pressed="String(!!state.voiceOn)"
        :title="labels.voiceMode" :aria-label="labels.voiceMode" @click="actions.voiceMode" v-html="icons.volume"></button>
      <!-- no celular a barra não cabe tudo: fica só a conversa por voz (o ditado continua no PC) -->
      <button id="mic" class="mic-btn" type="button" :disabled="state.mic.busy"
        :class="{ rec: state.mic.recording, busy: state.mic.busy }"
        :title="state.mic.title" :aria-label="state.mic.title" @click="actions.mic" v-html="icons.mic"></button>
      <button id="send" class="send" type="button" :style="{ '--p': state.progress }"
        :class="{ stop: state.send.stop, queue: state.send.queue, stopping: state.send.stopping,
          ring: state.ring.waiting, 'ring-indet': state.ring.indeterminate }"
        :title="state.send.title" :aria-label="state.send.title"
        @pointerdown="actions.holdSend" @click="actions.send">
        <span :key="state.send.icon" class="send-icon" aria-hidden="true" v-html="state.send.icon"></span>
      </button>
    </div>
  </div>
  <MentionMenu :mention="state.mention" :icons="icons" @choose="actions.chooseMention" @manage="actions.manageMention" />
  <div class="drop-overlay" aria-hidden="true">
    <div class="drop-card">
      <div class="drop-icon" v-html="icons.drop"></div>
      <div class="drop-title">{{ labels.dropTitle }}</div>
      <div class="drop-sub">{{ labels.dropHelp }}</div>
    </div>
  </div>
</template>
