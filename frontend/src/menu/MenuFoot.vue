<script setup>
defineProps({ block: { type: Object, required: true }, icons: { type: Object, required: true } });
const emit = defineEmits(['run']);
</script>

<template>
  <div class="pop-foot" :class="{ 'muted small': !block.run }">
    <template v-if="block.run">
      <button type="button" :class="block.link ? 'linklike' : 'btn ghost sm wide'" @click="emit('run', block)">
        <span v-if="block.icon" class="tw:contents" aria-hidden="true" v-html="icons[block.icon] || ''"></span>{{ block.label }}
      </button>
    </template>
    <template v-else>{{ block.text }}</template>
  </div>
</template>
