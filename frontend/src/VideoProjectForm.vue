<script setup>
import { onMounted, ref } from 'vue';
import { useBusyAction } from './messages/useBusyAction.js';

const props = defineProps({ labels: Object, icon: String, enabled: Boolean, autoFocus: Boolean, create: Function, cancel: Function });
const name = ref('');
const input = ref(null);
const { busy, act } = useBusyAction();
onMounted(() => { if (props.autoFocus) input.value?.focus(); });

function submit() {
  if (name.value.trim()) return act('create', () => props.create(name.value.trim()));
  input.value?.focus();
}
</script>

<template>
  <form class="vid-new" @submit.prevent="submit" @keydown.esc.stop="cancel">
    <input ref="input" v-model="name" class="input" :placeholder="labels.name" :aria-label="labels.name" maxlength="60">
    <button type="submit" class="btn primary" :disabled="!enabled || busy.has('create')">
      <span class="tw:contents" aria-hidden="true" v-html="icon"></span>{{ labels.create }}
    </button>
  </form>
</template>
