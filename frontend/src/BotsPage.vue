<script setup>
import { computed, ref } from 'vue';
import BotInbox from './BotInbox.vue';
import CalendarPage from './CalendarPage.vue';
import BotAvatar from './BotAvatar.vue';
import BotDetails from './BotDetails.vue';
import BotDesigner from './BotDesigner.vue';
import { vBotDrop } from './bot-drop.js';

const props = defineProps({ state: Object, labels: Object, icons: Object, actions: Object });
const unread = computed(() => props.state.tab === 'inbox'
  ? props.state.inbox.filter(row => row.unread).length
  : props.state.bots.reduce((n, bot) => n + bot.unread, 0));
const prefs = ref(false);
const dragged = ref(null);
const hover = ref(null);

function start(event, id) {
  dragged.value = id;
  event.dataTransfer.setData('application/x-studio-bot', id);
  event.dataTransfer.effectAllowed = 'move';
}

function over(event, id) {
  if (!Array.from(event.dataTransfer.types).includes('application/x-studio-bot')) return;
  event.preventDefault();
  hover.value = id;
}

function drop(event, bot) {
  const id = event.dataTransfer.getData('application/x-studio-bot');
  if (!id) return;
  event.preventDefault();
  hover.value = null;
  bot.moveFrom(id);
}
</script>

<template>
  <header class="page-head">
    <div><h1>{{ labels.title }}</h1></div>
    <div v-if="state.tab === 'mine'" class="page-actions bots-actions">
      <button class="btn sm" :aria-expanded="prefs" @click="prefs = !prefs">{{ labels.designer.more }}</button>
      <button v-for="action in state.actions.filter(a => a.id === 'new' ? state.selected && !state.designer : prefs || (state.selected && a.id === 'pause'))" :key="action.id" type="button" class="btn" :class="action.class" :title="action.title"
        @click="action.run($event.currentTarget)">
        <span class="tw:contents" aria-hidden="true" v-html="action.icon"></span>{{ action.label }}
      </button>
    </div>
  </header>
  <div v-if="prefs && state.tab === 'mine'" class="inline bot-quiet tw:mb-3.5 tw:items-center">
    <label for="bot-quiet-from">{{ labels.quietFrom }}</label>
    <input id="bot-quiet-from" type="time" class="input tw:max-w-[110px]" :value="state.quietFrom" @change="actions.quiet('quietFrom', $event.target.value)">
    <label for="bot-quiet-to">{{ labels.quietTo }}</label>
    <input id="bot-quiet-to" type="time" class="input tw:max-w-[110px]" :value="state.quietTo" @change="actions.quiet('quietTo', $event.target.value)">
    <span class="muted small">{{ labels.quietHelp }}</span>
  </div>
  <nav class="robot-tabs" :aria-label="labels.title">
    <button v-for="(label, key) in labels.tabs" :key="key" type="button" :aria-pressed="state.tab === key"
      @click="actions.switchTab(key)">{{ label }}
      <span v-if="key === 'inbox' && unread" class="bot-unread">{{ unread > 99 ? '99+' : unread }}</span>
    </button>
  </nav>
  <BotInbox v-if="state.tab === 'inbox'" :items="state.inbox" :labels="labels.inbox" :actions="actions" />
  <CalendarPage v-else-if="state.tab !== 'mine'" :state="state" :labels="labels.agenda" :actions="actions" />
  <div v-show="state.tab === 'mine'">
  <div v-for="notice in state.notices" :key="notice.id" class="bot-asks">
    <b>{{ notice.title }}</b>
    <div v-for="ask in notice.items" :key="ask.id" class="bot-ask-row">
      <div class="ls-text"><span v-if="ask.from" class="muted">{{ ask.from }}: </span>{{ ask.text }}</div>
      <div class="ls-acts">
        <button type="button" class="btn sm primary" @click="ask.answer(true)">{{ labels.yes }}</button>
        <button type="button" class="btn sm" @click="ask.answer(false)">{{ labels.no }}</button>
      </div>
    </div>
  </div>
  <BotDesigner v-if="state.designer || state.starter" :key="(state.designer || state.starter).id"
    :model="state.designer || state.starter" :labels="labels.designer" :icons="icons" :cancellable="!!state.designer" />
  <div v-else-if="state.bots.length && state.selected" class="bots-body">
    <div class="bot-list">
      <button v-for="bot in state.bots" :key="bot.id" v-bot-drop="bot.bindDrop" type="button" class="bot-item" draggable="true"
        :class="{ on: state.selected.id === bot.id, dragging: dragged === bot.id, 'bot-drop-on': hover === bot.id }"
        :aria-pressed="state.selected.id === bot.id" @click="bot.select"
        @dragstart="start($event, bot.id)" @dragend="dragged = null; hover = null"
        @dragover="over($event, bot.id)" @dragleave="hover = null" @drop="drop($event, bot)">
        <BotAvatar :avatar="bot.avatar" />
        <span class="bot-item-main">
          <span class="bot-item-top"><b>{{ bot.name }}</b></span>
          <span class="bot-item-sub" :title="bot.description">
            <span v-if="bot.status !== 'idle'" class="bot-state" :class="bot.status">{{ bot.statusLabel }}</span>
            <template v-else>{{ bot.trigger || bot.statusLabel }}</template>
          </span>
        </span>
        <span v-if="bot.unread" class="bot-unread">{{ bot.unread }}</span>
        <span class="bot-card-drop" aria-hidden="true"><span class="tw:contents" v-html="icons.download"></span>{{ bot.dropLabel }}</span>
      </button>
    </div>
    <BotDetails :key="state.selected.id" :model="state.selected" :labels="labels.details" :icons="icons" />
  </div>
  </div>
</template>
