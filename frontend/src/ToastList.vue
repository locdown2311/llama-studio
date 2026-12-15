<script setup>
import { listMotion } from './listMotion.js';
const motion = listMotion('toast');
defineProps({ notifications: { type: Array, required: true } });
</script>

<template>
  <TransitionGroup v-bind="motion">
    <div v-for="item in notifications" :key="item.id" class="toast" :class="item.kind">
      <span :class="item.pending ? 'spin' : 'tw:contents'" aria-hidden="true" v-html="item.icon"></span>
      <span>{{ item.message }}</span>
      <button v-if="item.action" type="button" class="toast-action" @click="item.action.run">{{ item.action.label }}</button>
    </div>
  </TransitionGroup>
</template>

<style scoped>
.toast-action { margin-left: 4px; border: 0; background: transparent; color: #5fd6b4; font: inherit; font-weight: 600; min-height: 32px; padding: 0 8px; border-radius: 7px; cursor: pointer; }
.toast-action:hover { background: rgb(255 255 255 / 10%); }
@media (max-width: 860px) { .toast-action { min-height: 44px; } }
</style>
