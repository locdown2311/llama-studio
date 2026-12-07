<script setup>
import { reactive } from 'vue';
import ImageAiFields from './ImageAiFields.vue';
import RobotOptions from './RobotOptions.vue';
import RobotSchedule from './RobotSchedule.vue';

const props = defineProps({ model: Object, close: Function });
const draft = reactive(props.model.initial);
const id = props.model.id;

function toggle(id) {
  draft.groups = draft.groups.includes(id) ? draft.groups.filter((value) => value !== id) : [...draft.groups, id];
}

function submit() {
  try { props.model.save(draft, props.close); } catch (error) { props.model.error(error); }
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <form :id="id" class="form bot-form" @submit.prevent="submit">
      <h4 class="bot-step">{{ model.labels.work }}</h4>
      <label class="field"><span>{{ model.labels.name }}</span><input v-model="draft.name" class="input" :placeholder="model.labels.nameExample" required></label>
      <label class="field"><span>{{ model.labels.role }}</span><textarea v-model="draft.role" class="textarea" rows="2" :placeholder="model.labels.roleExample"></textarea><small>{{ model.labels.roleHint }}</small></label>
      <label class="field"><span>{{ model.labels.task }}</span><textarea v-model="draft.task" class="textarea" rows="4" :placeholder="model.labels.taskExample"></textarea></label>
      <h4 class="bot-step">{{ model.schedule.labels.when }}</h4>
      <RobotSchedule :draft="draft.schedule" :model="model.schedule" />
      <h4 class="bot-step">{{ model.labels.tools }}</h4>
      <div class="field">
        <div class="tool-tags" role="group" :aria-label="model.labels.tools">
          <button v-for="entry in model.groups" :key="entry.id" type="button" class="tool-tag" :class="{ on: draft.groups.includes(entry.id) }"
            :aria-pressed="draft.groups.includes(entry.id)" @click="toggle(entry.id)">
            <span class="tt-ico" v-html="entry.icon"></span>{{ entry.label }}<span class="tt-on" v-html="model.checkIcon"></span>
          </button>
        </div>
        <small>{{ model.labels.toolsHint }}</small>
      </div>
      <div v-if="draft.groups.includes('image')" class="field"><ImageAiFields :model="model.image" /><small>{{ model.labels.imageHint }}</small></div>
      <RobotOptions :draft="draft" :model="model.options" />
    </form>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button class="btn" type="button" @click="close">{{ model.labels.cancel }}</button>
    <button class="btn primary" type="submit" :form="id">{{ model.labels.save }}</button>
  </footer>
</template>
