<script setup>
import { ref } from 'vue';

defineProps({
  id: { type: String, required: true },
  triggerId: { type: String, required: true },
  label: { type: String, required: true },
  icon: { type: String, required: true },
  menu: { type: Object, default: null },
});
const emit = defineEmits(['toggle', 'close']);
const trigger = ref(null);

function select(item) {
  trigger.value.focus();
  emit('close');
  return item.action();
}
</script>

<template>
  <div class="pick-wrap">
    <button :id="triggerId" ref="trigger"
      class="square-btn" type="button" :title="label" :aria-label="label"
      :aria-controls="id" :aria-expanded="!!menu" @click="emit('toggle')" v-html="icon"></button>
    <div :id="id" class="popover down right" :class="{ open: menu }" :inert="!menu">
      <template v-if="menu">
        <div v-if="menu.heading" :class="menu.items.length ? 'pop-head' : 'pop-empty'">{{ menu.heading }}</div>
        <template v-for="item in menu.items" :key="item.id">
          <div v-if="item.danger" class="menu-sep"></div>
          <button type="button" class="menu-item" :class="{ danger: item.danger }" @click="select(item)">
            <span class="tw:contents" aria-hidden="true" v-html="item.icon"></span>
            <span class="mi-main">{{ item.label }}<span v-if="item.detail" class="mi-sub">{{ item.detail }}</span></span>
          </button>
        </template>
      </template>
    </div>
  </div>
</template>
