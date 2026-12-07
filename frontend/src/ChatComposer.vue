<script setup>
import ComposerMeter from './ComposerMeter.vue';

defineProps({
  state: { type: Object, required: true },
  editorEvents: { type: Object, required: true },
  actions: { type: Object, required: true },
  labels: { type: Object, required: true },
  icons: { type: Object, required: true },
});
</script>

<template>
  <!-- O navegador mantém o DOM editável. As funções de edição usam Range e etiquetas inline. -->
  <div id="input" class="editor tw:min-h-[76px] tw:max-h-[300px] tw:overflow-y-auto tw:px-[20px] tw:pt-[16px] tw:pb-[8px] tw:leading-[1.9] tw:mobile:min-h-[38px] tw:mobile:max-h-[38px] tw:mobile:px-[12px] tw:mobile:py-[8px] tw:mobile:leading-[22px] tw:mobile:not-focus:overflow-y-hidden tw:mobile:focus:min-h-[76px] tw:mobile:focus:max-h-[max(76px,min(200px,30dvh))]"
    contenteditable="true" tabindex="0" role="textbox" :aria-label="labels.editor" aria-multiline="true" spellcheck="true"
    :data-placeholder="labels.placeholder" v-on="editorEvents"></div>
  <div class="bar tw:relative tw:flex tw:min-w-0 tw:flex-wrap tw:items-center">
    <div class="bar-inputs pick-wrap tw:flex tw:items-center tw:gap-[inherit]">
      <button id="plus-btn" class="bar-btn round" type="button" :title="labels.insert" :aria-label="labels.insert"
        @click="actions.insert" v-html="icons.insert"></button>
      <div id="pop-plus" class="popover"></div>
      <button id="pick-model" class="bar-btn" type="button" :title="state.model.title"
        @click="actions.model">
        <span class="dot" :class="state.model.dot"></span><b>{{ state.model.label }}</b>
        <span class="tw:contents" aria-hidden="true" v-html="icons.caret"></span>
      </button>
      <div id="pop-model" class="popover"></div>
      <div id="pop-think" class="popover"></div>
      <button id="approval-shortcut" class="bar-btn icon-only" type="button" :hidden="!state.approvalShortcut"
        :class="{ on: state.approvalShortcut?.on }" :style="{ '--on': state.approvalShortcut?.color }"
        :title="state.approvalShortcut?.title" :aria-label="state.approvalShortcut?.title"
        @click="actions.approve" v-html="state.approvalShortcut?.icon"></button>
      <div id="pop-approve" class="popover"></div>
      <button id="more-btn" class="bar-btn more-btn" type="button" :title="labels.options" :aria-label="labels.options"
        :aria-expanded="state.optionsOpen" aria-controls="bar-more" @click="actions.options">
        <span class="tw:contents" aria-hidden="true" v-html="icons.options"></span>
        <span v-if="state.activeOptions" class="more-n" aria-hidden="true">{{ state.activeOptions }}</span>
      </button>
      <div id="bar-more" class="popover bar-more" :class="{ open: state.optionsOpen }" :inert="!state.optionsOpen">
        <button v-for="option in state.options" :id="`pick-${option.id}`" :key="option.id" type="button"
          class="bar-btn icon-only" :class="{ on: option.on }" :style="{ '--on': option.color }"
          :hidden="option.hidden" :title="option.title" :aria-label="option.title" @click="actions[option.id]">
          <span v-if="option.avatar" class="p-ava" :style="{ background: option.color }" aria-hidden="true">{{ option.avatar }}</span>
          <span v-else class="tw:contents" aria-hidden="true" v-html="option.icon"></span>
          <span v-if="option.badge" class="badge">{{ option.badge }}</span>
          <span class="bar-label">{{ option.label }}</span>
        </button>
      </div>
      <div id="pop-persona" class="popover"></div>
      <div id="pop-auto" class="popover"></div>
      <div id="pop-skills" class="popover"></div>
      <div id="pop-mcp" class="popover"></div>
      <div id="pop-ws" class="popover"></div>
    </div>
    <div class="bar-actions tw:flex tw:items-center tw:gap-[inherit]">
      <div class="composer-meters pick-wrap">
        <ComposerMeter id="nim-meter" class="lim-chip" :meter="state.requests" :radius="6" :center="8"
          :tracks="['lr-bg', 'lr-fg']" @click="actions.requests" />
        <ComposerMeter id="ctx-meter" class="ctx-meter" :meter="state.context" :radius="7" :center="9"
          :tracks="['trk', 'val']" @click="actions.context" />
        <div id="pop-limits" class="popover lim-pop"></div>
        <div id="pop-ctx" class="popover"></div>
      </div>
      <button id="mic" class="mic-btn" type="button" :disabled="state.mic.busy"
        :class="{ rec: state.mic.recording, busy: state.mic.busy }"
        :title="state.mic.title" :aria-label="state.mic.title" @click="actions.mic" v-html="icons.mic"></button>
      <button id="send" class="send" type="button" :style="{ '--p': state.progress }"
        :class="{ stop: state.send.stop, queue: state.send.queue, stopping: state.send.stopping,
          ring: state.ring.waiting, 'ring-indet': state.ring.indeterminate }"
        :title="state.send.title" :aria-label="state.send.title" @click="actions.send" v-html="state.send.icon"></button>
    </div>
  </div>
  <div id="pop-mention" class="popover mention"></div>
  <div class="drop-overlay" aria-hidden="true">
    <div class="drop-card">
      <div class="drop-icon" v-html="icons.drop"></div>
      <div class="drop-title">{{ labels.dropTitle }}</div>
      <div class="drop-sub">{{ labels.dropHelp }}</div>
    </div>
  </div>
</template>
