<script setup>
import LegacyContent from './LegacyContent.vue';

defineProps({ model: { type: Object, required: true }, state: { type: Object, required: true } });
</script>

<template>
  <div class="modal-back" :class="{ closing: state.closing }" @mousedown.self="model.close">
    <div class="modal" :class="{ wide: model.wide }" role="dialog" tabindex="-1" aria-modal="true" :aria-label="model.title">
      <slot v-if="model.custom"></slot>
      <template v-else>
        <header class="modal-head">
          <h3>{{ model.title }}</h3>
          <button type="button" class="icon-btn" :aria-label="model.closeLabel" @click="model.close" v-html="model.closeIcon"></button>
        </header>
        <div class="modal-body tw:min-h-0">
          <form v-if="model.prompt" :id="model.prompt.id + '-form'" class="field" @submit.prevent="model.prompt.submit(state.draft.trim())">
            <label :for="model.prompt.id">{{ model.prompt.label }}</label>
            <input :id="model.prompt.id" v-model="state.draft" class="input mono">
          </form>
          <p v-else-if="model.confirmation">{{ model.confirmation.text }}</p>
          <slot v-else></slot>
        </div>
        <footer v-if="model.foot || model.confirmation || model.prompt" class="modal-foot tw:shrink-0">
          <template v-if="model.confirmation || model.prompt">
            <button type="button" class="btn" @click="model.close">{{ model.cancelLabel }}</button>
            <button v-if="model.prompt" type="submit" class="btn primary" :form="model.prompt.id + '-form'">{{ model.prompt.labelOK }}</button>
            <button v-else type="button" class="btn" :class="model.confirmation.danger ? 'danger' : 'primary'"
              @click="model.confirmation.accept">{{ model.confirmation.labelOK }}</button>
          </template>
          <LegacyContent v-else :nodes="model.foot" />
        </footer>
      </template>
    </div>
  </div>
</template>
