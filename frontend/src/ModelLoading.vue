<script setup>
import LlamaMark from './LlamaMark.vue';
defineProps({ state: Object, labels: Object, actions: Object });
</script>

<template>
  <Transition name="splash">
    <div v-if="state.visible" id="splash" :class="{ indet: state.progress === null && !state.error }">
      <div class="sp-card">
        <LlamaMark class="sp-mark" />
        <div class="sp-title">Llama Studio</div>
        <div id="sp-model" class="sp-model" :title="state.model">{{ state.model }}</div>
        <div v-if="!state.error" class="sp-bar" role="progressbar" :aria-label="state.stage"
          :aria-valuenow="state.progress === null ? undefined : Math.round(state.progress)">
          <i id="sp-fill" :style="{ width: (state.progress ?? 35) + '%' }"></i>
        </div>
        <div class="sp-row">
          <span id="sp-stage" role="status">{{ state.error || state.stage }}</span>
          <span id="sp-time">{{ state.time }}</span>
        </div>
        <ol v-if="state.steps.length" id="sp-steps" class="sp-steps">
          <li v-for="(step, index) in state.steps" :key="index" :class="{ ok: index < state.step, now: index === state.step }">{{ step }}</li>
        </ol>
        <div id="sp-log" class="sp-log" :title="state.log">{{ state.log }}</div>
        <div class="sp-actions">
          <button v-if="state.error && state.canRetry" :disabled="state.retrying" class="btn" type="button" @click="actions.retry">{{ labels.retry }}</button>
          <button id="sp-skip" class="btn ghost" type="button" @click="actions.skip">{{ labels.skip }}</button>
          <button id="sp-logbtn" class="btn ghost" type="button" @click="actions.log">{{ labels.log }}</button>
        </div>
      </div>
    </div>
  </Transition>
</template>
