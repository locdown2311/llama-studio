<script setup>
defineProps({ state: Object, jumpTo: Function });
</script>

<template>
  <button v-for="turn in state.turns" :key="turn.start" type="button" class="chat-history-mark"
    :title="turn.label" :aria-label="turn.label" :data-turn="turn.start"
    :aria-current="state.active === turn.start ? 'location' : undefined" @click="jumpTo(turn.start)">
    <span class="chat-history-preview" aria-hidden="true">{{ turn.text }}</span>
  </button>
</template>
