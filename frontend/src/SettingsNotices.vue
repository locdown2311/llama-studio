<script setup>
import { computed, ref } from 'vue';

const props = defineProps({ model: { type: Object, required: true } });
const errorsOnly = ref(true);
const visible = computed(() => props.model.state.entries.filter((entry) => !errorsOnly.value || entry.kind === 'err'));
</script>

<template>
  <div class="field" data-setting="notices">
    <label>{{ model.title }}</label>
    <div class="row">
      <label class="chk"><input v-model="errorsOnly" type="checkbox">{{ model.errorsOnly }}</label>
      <span class="spacer"></span>
      <button class="btn sm" type="button" @click="model.copy(visible)"><span class="tw:contents" v-html="model.copyIcon"></span>{{ model.copyText }}</button>
      <button class="btn sm" type="button" @click="model.clear"><span class="tw:contents" v-html="model.clearIcon"></span>{{ model.clearText }}</button>
    </div>
    <div v-if="visible.length" class="toast-log">
      <div v-for="entry in visible.slice(0, 40)" :key="entry.key" class="toast-log-item" :class="{ err: entry.kind === 'err' }">
        <span class="tl-time">{{ entry.time }}</span><span class="tl-msg">{{ entry.msg }}</span><span v-if="entry.from" class="tl-from">{{ entry.from }}</span>
      </div>
    </div>
    <small v-else class="muted">{{ model.empty }}</small>
    <small>{{ model.hint }}</small>
  </div>
</template>
