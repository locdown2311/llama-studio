<script setup>
import { ref } from 'vue';
import PageHeader from './PageHeader.vue';
import { useBusyAction } from './messages/useBusyAction.js';

const props = defineProps({ state: Object, labels: Object, icons: Object, actions: Object });
const dragging = ref(false);
const { busy, act } = useBusyAction();

function upload(event) {
  props.actions.upload(Array.from(event.target.files));
  event.target.value = '';
}

function leave(event) {
  if (!event.currentTarget.contains(event.relatedTarget)) dragging.value = false;
}
</script>

<template>
  <PageHeader :title="labels.title" :lead="labels.lead">
    <button id="skill-open-dir" type="button" class="btn" @click="actions.open">
      <span class="tw:contents" aria-hidden="true" v-html="icons.external"></span>{{ labels.open }}</button>
    <button id="skill-new" type="button" class="btn primary" @click="actions.edit(null)">
      <span class="tw:contents" aria-hidden="true" v-html="icons.add"></span>{{ labels.create }}</button>
  </PageHeader>
  <div id="skill-drop" class="import-zone" :class="{ over: dragging }" @dragover.prevent="dragging = true"
    @dragleave="leave" @drop.prevent="dragging = false; actions.drop($event.dataTransfer)">
    <div class="iz-icon" aria-hidden="true" v-html="icons.download"></div>
    <div class="iz-text"><strong>{{ labels.import }}</strong><span>{{ labels.drop }}</span></div>
    <div class="iz-actions">
      <button id="skill-import-path" type="button" class="btn" @click="actions.chooseImport">{{ labels.choose }}</button>
      <label class="btn file-btn">{{ labels.upload }}<input id="skill-zip" type="file" accept=".zip,.skill,.md" hidden @change="upload"></label>
    </div>
  </div>
  <div id="skill-grid" class="grid" :aria-busy="state.loading">
    <p v-if="!state.items.length" class="empty-card">{{ state.loading ? labels.loading : labels.empty }}</p>
    <article v-for="item in state.items" :key="item.id" class="skill" :class="{ on: item.active }">
      <div class="skill-top">
        <div class="skill-ico" aria-hidden="true" v-html="icons.skill"></div>
        <div class="skill-name" :title="item.name">{{ item.name }}</div>
        <span v-if="!item.editable" class="tag" :title="item.source">{{ labels.external }}</span>
        <label class="switch" :title="item.active ? labels.active : labels.activate">
          <input type="checkbox" :checked="item.active" :aria-label="labels.activateItem(item.name)" @change="actions.toggle(item.id, $event.target.checked)"><span></span>
        </label>
      </div>
      <div class="skill-desc">{{ item.description || labels.noDescription }}</div>
      <div v-for="note in item.notes" :key="note.id" class="skill-trig small" :class="note.class" :title="note.title">
        <span class="tw:contents" aria-hidden="true" v-html="note.icon"></span>{{ note.text }}
      </div>
      <div class="skill-foot">
        <span>{{ item.files }}</span><span class="spacer"></span>
        <button type="button" class="icon-btn sm" :title="labels.open" :aria-label="labels.open" @click="actions.open(item.id)" v-html="icons.external"></button>
        <button v-if="item.editable" type="button" class="icon-btn sm" :title="labels.edit" :aria-label="labels.edit"
          @click="actions.edit(item.id)" v-html="icons.edit"></button>
        <button v-if="item.editable" type="button" class="icon-btn sm" :title="labels.remove" :aria-label="labels.remove"
          :disabled="busy.has(item.id)" @click="act(item.id, () => actions.remove(item))" v-html="icons.remove"></button>
      </div>
    </article>
  </div>
  <section class="subsection">
    <h2>{{ labels.dirs }}</h2><p class="muted">{{ labels.dirsHelp }}</p>
    <div id="extra-dirs">
      <div v-for="path in state.dirs" :key="path" class="dirrow">
        <span class="tw:contents" aria-hidden="true" v-html="icons.folder"></span><span :title="path">{{ path }}</span>
        <button type="button" class="icon-btn sm" :title="labels.remove" :aria-label="labels.remove"
          :disabled="busy.has(path)" @click="act(path, () => actions.removeDir(path))" v-html="icons.close"></button>
      </div>
    </div>
    <button id="extra-add" type="button" class="btn" :disabled="busy.has('add-dir')" @click="act('add-dir', actions.addDir)">{{ labels.addDir }}</button>
  </section>
</template>
