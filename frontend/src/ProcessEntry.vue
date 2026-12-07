<script setup>
import { useBusyAction } from './messages/useBusyAction.js';

defineProps({ row: Object, board: Boolean });
const { busy, act } = useBusyAction();
</script>

<template>
  <article :class="[board ? 'kb-card' : 'proc-row', row.status && (board ? 't-' : 'st-') + row.status]">
    <template v-if="board">
      <div class="kb-top"><span class="kb-ico" aria-hidden="true" v-html="row.icon"></span><b :title="row.title">{{ row.title }}</b></div>
      <div v-if="row.description" class="kb-sub">{{ row.description }}</div>
      <div v-if="row.files?.length" class="kb-files">
        <span v-for="file in row.files.slice(0, 4)" :key="file" class="kb-file">{{ file }}</span>
        <span v-if="row.files.length > 4" class="kb-file">+{{ row.files.length - 4 }}</span>
      </div>
    </template>
    <template v-else>
      <span class="proc-ico" aria-hidden="true" v-html="row.icon"></span>
      <div class="proc-main"><b :title="row.title">{{ row.title }}</b><span v-if="row.description" class="proc-sub">{{ row.description }}</span></div>
    </template>
    <div :class="board ? 'kb-acts' : 'proc-acts'">
      <button v-for="(action, index) in row.actions" :key="action.label" type="button" class="btn sm" :class="action.class"
        :disabled="busy.has(index)" @click="act(index, action.run)">{{ action.label }}</button>
    </div>
  </article>
</template>
