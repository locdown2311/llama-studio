<script setup>
defineProps({ block: { type: Object, required: true }, icons: { type: Object, required: true } });
const emit = defineEmits(['run']);
</script>

<template>
  <button type="button" class="menu-item" :class="[block.cls, { sel: block.selected, danger: block.danger }]"
    :disabled="block.disabled" :aria-current="block.selected ? 'true' : null" @click="emit('run', block)">
    <span v-if="block.dot != null" class="dot" :class="block.dot" aria-hidden="true"></span>
    <span v-else-if="block.color" class="p-dot" :style="{ background: block.color }" aria-hidden="true"></span>
    <span v-else-if="block.icon" class="tw:contents" aria-hidden="true" v-html="icons[block.icon] || ''"></span>
    <span class="mi-main">{{ block.label }}<span v-if="block.sub" class="mi-sub">{{ block.sub }}</span></span>
    <span v-if="block.tag" class="tag">{{ block.tag }}</span>
    <span v-if="block.selected" class="tw:contents tw:text-(--accent-ink)" aria-hidden="true" v-html="icons.check"></span>
    <span v-if="block.chev" class="tw:contents" aria-hidden="true" v-html="icons.chev"></span>
  </button>
</template>
