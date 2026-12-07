<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps({ state: { type: Object, required: true }, actions: { type: Object, required: true }, labels: { type: Object, required: true }, icons: { type: Object, required: true } });
const address = ref(null);
const trigger = ref(null);
const menu = ref(null);
const position = ref(null);
const draft = ref(props.state.address);
let editing = false;

watch(() => props.state.address, (value) => { if (!editing) draft.value = value; });
const live = computed(() => props.state.mode === 'live');
const menuItems = computed(() => [
  { id: 'page', label: props.labels.page, detail: props.labels.pageDetail, icon: props.icons.page, active: !live.value, run: () => props.actions.mode('page') },
  { id: 'live', label: props.labels.live, detail: props.labels.liveDetail, icon: props.icons.live, active: live.value, run: () => props.actions.mode('live') },
  { id: 'takeover', divider: true, label: props.state.takeover ? props.labels.release : props.labels.takeover, detail: props.labels.takeoverDetail,
    icon: props.icons.live, run: () => props.actions.takeover(!props.state.takeover) },
  ...(props.state.url ? [{ id: 'system', label: props.labels.system, icon: props.icons.external, run: props.actions.system }] : []),
  { id: 'close', divider: true, label: props.labels.close, icon: props.icons.close, run: props.actions.close },
]);

function closeMenu(restoreFocus = false) {
  position.value = null;
  if (restoreFocus) trigger.value?.focus({ preventScroll: true });
}

function placeMenu() {
  const rect = trigger.value.getBoundingClientRect();
  const viewport = window.visualViewport;
  const height = viewport?.height || window.innerHeight;
  const top = viewport?.offsetTop || 0;
  const freeBelow = height + top - rect.bottom - 12;
  const freeAbove = rect.top - top - 12;
  const above = freeBelow < 200 && freeAbove > freeBelow;
  const maxRight = Math.max(8, window.innerWidth - Math.min(300, window.innerWidth - 16) - 8);
  position.value = {
    right: `${Math.min(maxRight, Math.max(8, window.innerWidth - rect.right))}px`,
    ...(above ? { bottom: `${window.innerHeight - rect.top + 4}px` } : { top: `${rect.bottom + 4}px` }),
    maxHeight: `${Math.max(48, above ? freeAbove : freeBelow)}px`,
  };
}

function toggleMenu() {
  if (position.value) closeMenu();
  else placeMenu();
}

function onResize() {
  if (position.value) closeMenu();
}

function onOutside(e) {
  if (position.value && !trigger.value?.contains(e.target) && !menu.value?.contains(e.target)) closeMenu();
}

function onEscape(e) {
  if (!position.value || e.key !== 'Escape') return;
  e.preventDefault();
  e.stopPropagation();
  closeMenu(true);
}

function submitAddress() {
  const value = draft.value;
  address.value?.blur();
  props.actions.go(value);
}

onMounted(() => {
  document.addEventListener('pointerdown', onOutside);
  document.addEventListener('keydown', onEscape, true);
  window.addEventListener('resize', onResize);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onOutside);
  document.removeEventListener('keydown', onEscape, true);
  window.removeEventListener('resize', onResize);
});
</script>

<template>
  <div class="nav-bar tw:flex tw:flex-none tw:items-center tw:gap-0.5 tw:p-2">
    <button type="button" class="nav-ib" :disabled="!state.hasPage" :title="labels.back" :aria-label="labels.back" @click="actions.history('back')" v-html="icons.back"></button>
    <button type="button" class="nav-ib" :disabled="!state.hasPage" :title="labels.forward" :aria-label="labels.forward" @click="actions.history('forward')" v-html="icons.forward"></button>
    <button type="button" class="nav-ib" :title="labels.reload" :aria-label="labels.reload" @click="actions.history('reload')" v-html="icons.reload"></button>
    <div class="nav-url-wrap tw:flex tw:min-w-0 tw:flex-1 tw:items-center">
      <span class="nav-live" :hidden="!live || !state.hasPage" :title="labels.liveTitle">{{ labels.live }}</span>
      <input ref="address" v-model="draft" class="nav-url tw:min-w-0 tw:flex-1" type="text" inputmode="url" spellcheck="false" :placeholder="labels.placeholder" :aria-label="labels.address"
        @focus="editing = true; $event.currentTarget.select()" @blur="editing = false; draft = state.address"
        @keydown.enter.prevent="submitAddress" @keydown.esc.stop.prevent="address.blur()">
    </div>
    <button ref="trigger" type="button" class="nav-ib" :title="labels.more" :aria-label="labels.more"
      :aria-expanded="!!position" aria-controls="internal-browser-menu" @click="toggleMenu" v-html="icons.more"></button>
    <div v-if="position" id="internal-browser-menu" ref="menu" class="ctx-menu nav-menu tw:overflow-y-auto" :style="position">
      <template v-for="item in menuItems" :key="item.id">
        <div v-if="item.divider" class="menu-sep"></div>
        <button type="button" class="menu-item" :class="{ on: item.active }" :aria-pressed="item.active" @click="closeMenu(true); item.run()">
          <span class="tw:contents" aria-hidden="true" v-html="item.icon"></span>
          <span class="mi-main">{{ item.label }}<span v-if="item.detail" class="mi-sub">{{ item.detail }}</span></span>
        </button>
      </template>
    </div>
  </div>
  <div class="browser-view tw:relative tw:flex tw:min-h-0 tw:flex-1">
    <iframe class="browser-frame" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
      :title="labels.browser" referrerpolicy="no-referrer" :hidden="!state.hasPage || live"></iframe>
    <img class="browser-shot" :class="{ takeover: state.takeover }" :alt="labels.pageImage" draggable="false" tabindex="0"
      :hidden="!state.hasPage || !live" @error="actions.shotError">
    <div class="browser-empty" :class="{ err: state.failed }" :hidden="state.hasPage">
      <span class="browser-empty-ico" aria-hidden="true" v-html="icons.page"></span>
      <b>{{ labels.browser }}</b><span class="muted browser-empty-msg">{{ state.failed ? labels.failed : labels.empty }}</span>
    </div>
  </div>
  <div class="nav-takebar" :hidden="!state.takeover">
    <span>{{ labels.takeoverMessage }}</span><button class="btn sm" type="button" @click="actions.takeover(false)">{{ labels.release }}</button>
  </div>
</template>
