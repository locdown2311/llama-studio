<script setup>
import { useBusyAction } from './messages/useBusyAction.js';
defineProps({ actions: { type: Array, required: true } });
const { busy, act } = useBusyAction();
</script>

<template>
  <button v-for="action in actions" :key="action.id" type="button" :class="action.class || 'btn sm'"
    :title="action.title || action.label" :aria-label="action.iconOnly ? action.label : undefined"
    :disabled="action.disabled || busy.has(action.id)" @click.stop="act(action.id, () => action.run($event.currentTarget))">
    <span v-if="action.icon" class="tw:contents" aria-hidden="true" v-html="action.icon"></span>{{ action.iconOnly ? '' : action.label }}
  </button>
</template>
