<script setup>
import { computed } from 'vue';
import BotAvatar from './BotAvatar.vue';

const props = defineProps({ model: { type: Object, required: true } });
const emit = defineEmits(['pick']);
const filtered = computed(() => props.model.items.filter((item) => !props.model.filter.value || item.blank || item.tags.includes(props.model.filter.value)));

function pick(item) {
  emit('pick');
  item.pick();
}
</script>

<template>
  <div class="tpl-gallery">
    <div class="tpl-filter" role="group" :aria-label="model.filtersLabel">
      <button v-for="[id, label] in model.filters" :key="id" type="button" class="chip" :class="{ on: model.filter.value === id }"
        :aria-pressed="model.filter.value === id" @click="model.filter.value = id">{{ label }}</button>
    </div>
    <div class="bot-tpls">
      <button v-for="item in filtered" :key="item.id" type="button" class="bot-tpl" @click="pick(item)">
        <BotAvatar :avatar="item.avatar" :size="28" /><b>{{ item.name }}</b><span class="muted">{{ item.role }}</span>
        <span v-if="item.tags.length" class="tpl-tags"><span v-for="tag in item.tags" :key="tag" class="tpl-tag">{{ model.tagNames[tag] }}</span></span>
      </button>
    </div>
  </div>
</template>
