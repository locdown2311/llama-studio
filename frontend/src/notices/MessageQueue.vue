<script setup>
// Fila de mensagens: as que esperam a resposta atual terminar (ou o próximo passo, com ⚡). Subir, editar e
// tirar animam a lista (TransitionGroup).
defineProps({
  queue: { type: Object, required: true },
  labels: { type: Object, required: true },
  icons: { type: Object, required: true },
  actions: { type: Object, required: true },
});
</script>

<template>
  <div id="queue" class="queue" role="region" :aria-label="labels.queue">
    <div class="q-head">
      <span class="tw:contents" aria-hidden="true" v-html="icons.list"></span>
      <span>{{ queue.title }}</span>
      <span v-if="queue.note" class="muted">{{ queue.note }}</span>
      <span class="spacer"></span>
      <button v-if="queue.paused" type="button" class="btn sm primary" @click="actions.queueResume(queue.conversationId)">
        <span class="tw:contents" aria-hidden="true" v-html="icons.send"></span>{{ labels.resume }}
      </button>
      <button v-if="queue.stopSend" type="button" class="btn sm" :title="labels.stopSendTitle" @click="actions.queueStopSend(queue.conversationId)">
        <span class="tw:contents" aria-hidden="true" v-html="icons.send"></span>{{ labels.stopSend }}
      </button>
      <button v-if="queue.items.length > 1" type="button" class="btn ghost sm" @click="actions.queueClear(queue.conversationId)">{{ labels.clear }}</button>
    </div>
    <TransitionGroup tag="div" class="tw:relative" move-class="tw:transition-transform tw:duration-200 tw:motion-reduce:transition-none"
      enter-from-class="tw:opacity-0 tw:translate-y-1" enter-active-class="tw:transition tw:duration-150 tw:motion-reduce:transition-none"
      leave-to-class="tw:opacity-0" leave-active-class="tw:transition-opacity tw:duration-100 tw:absolute tw:inset-x-0 tw:motion-reduce:transition-none">
      <div v-for="(it, i) in queue.items" :key="it.id" class="q-item">
        <span class="q-n">{{ i + 1 }}</span>
        <span v-if="it.now" class="q-now" :title="it.priority || labels.nowTitle"><span class="tw:contents" aria-hidden="true" v-html="icons.zap"></span>{{ it.nextTurn || labels.nextStep }}</span>
        <span class="q-text" :title="it.full">{{ it.text }}</span>
        <button type="button" class="icon-btn sm" :class="{ on: it.now }" :title="it.now ? labels.waitAgain : (it.priority || labels.runNext)"
          :aria-label="it.priority || labels.runNextShort" :aria-pressed="it.now" @click="actions.queueNow(queue.conversationId, it.id)" v-html="icons.zap"></button>
        <button v-if="i > 0" type="button" class="icon-btn sm" :title="labels.up" :aria-label="labels.up"
          @click="actions.queueUp(queue.conversationId, it.id)" v-html="icons.up"></button>
        <button type="button" class="icon-btn sm" :title="labels.editTitle" :aria-label="labels.edit"
          @click="actions.queueEdit(queue.conversationId, it.id)" v-html="icons.edit"></button>
        <button type="button" class="icon-btn sm" :title="labels.remove" :aria-label="labels.remove"
          @click="actions.queueRemove(queue.conversationId, it.id)" v-html="icons.x"></button>
      </div>
    </TransitionGroup>
  </div>
</template>
