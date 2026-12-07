<script setup>
// Caixa de marcar de verdade (invisível, mas alcançável pelo teclado, com contorno de foco no quadradinho).
defineProps({ block: { type: Object, required: true }, icons: { type: Object, required: true } });
</script>

<template>
  <label class="opt tw:relative">
    <input type="checkbox" class="tw:peer" :checked="block.checked"
      :disabled="block.disabled" @change="block.run($event.target.checked)">
    <span class="check tw:peer-focus-visible:outline-2 tw:peer-focus-visible:outline-offset-2 tw:peer-focus-visible:outline-(--accent)"
      :class="{ on: block.checked }" aria-hidden="true" v-html="icons.check"></span>
    <span class="opt-main">
      <span class="opt-title tw:flex tw:items-center tw:gap-2">{{ block.title }}
        <span v-if="block.status" class="tw:ml-auto tw:flex tw:items-center tw:gap-1.5 tw:text-xs tw:font-normal tw:text-(--muted)">
          <span class="dot" :class="block.status.dot"></span>{{ block.status.text }}
        </span>
      </span>
      <span v-if="block.desc" class="opt-desc">{{ block.desc }}</span>
    </span>
  </label>
</template>

<style scoped>
/* a regra antiga .opt input { display: none } tiraria a caixa do teclado e dos leitores de tela */
input { display: block; position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
</style>
