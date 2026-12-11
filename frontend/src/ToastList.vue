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
    </div>
  </TransitionGroup>
</template>
