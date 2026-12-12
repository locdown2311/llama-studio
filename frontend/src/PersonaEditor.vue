<script setup>
import { reactive } from 'vue';

const props = defineProps({ model: { type: Object, required: true }, close: { type: Function, required: true } });
const draft = reactive({ ...props.model.initial });
const id = props.model.id;

function submit() {
  if (props.model.save(draft)) props.close();
}
</script>

<template>
  <div class="modal-body">
    <form :id="id" class="form" @submit.prevent="submit">
      <div class="row">
        <div class="field">
          <label :for="id + '-name'">{{ model.labels.name }}</label>
          <input :id="id + '-name'" v-model="draft.name" class="input" :placeholder="model.labels.nameExample">
        </div>
        <div class="field">
          <label :id="id + '-color'">{{ model.labels.color }}</label>
          <div class="swatches" role="group" :aria-labelledby="id + '-color'">
            <button v-for="color in model.colors" :key="color" type="button" class="swatch" :class="{ on: draft.color === color }"
              :aria-label="`${model.labels.color} ${color}`" :aria-pressed="draft.color === color" :style="{ background: color }"
              @click="draft.color = color"></button>
          </div>
        </div>
      </div>
      <div class="field">
        <label :id="id + '-icon'">{{ model.labels.icon }}</label>
        <div class="persona-icons" role="group" :aria-labelledby="id + '-icon'">
          <button type="button" class="persona-icon" :class="{ on: !draft.icon }" :aria-pressed="!draft.icon" :title="model.labels.noIcon"
            :aria-label="model.labels.noIcon" :style="!draft.icon ? { '--pc': draft.color } : null" @click="draft.icon = ''">{{ (draft.name.trim()[0] || '?').toUpperCase() }}</button>
          <button v-for="ic in model.icons" :key="ic.id" type="button" class="persona-icon" :class="{ on: draft.icon === ic.id }"
            :aria-pressed="draft.icon === ic.id" :aria-label="`${model.labels.icon} ${ic.id}`" :data-icon="ic.id"
            :style="draft.icon === ic.id ? { '--pc': draft.color } : null" @click="draft.icon = ic.id" v-html="ic.svg"></button>
        </div>
        <small>{{ model.labels.iconHint }}</small>
      </div>
      <div class="field">
        <label :for="id + '-prompt'">{{ model.labels.prompt }}</label>
        <textarea :id="id + '-prompt'" v-model="draft.prompt" class="textarea tw:min-h-[260px]" rows="12" :placeholder="model.labels.promptExample"></textarea>
        <small>{{ model.labels.hint }}</small>
      </div>
      <details class="field persona-agent" :open="draft.agentOn">
        <summary>{{ model.labels.agent }} <small>· {{ model.labels.agentHint }}</small></summary>
        <div class="persona-agent-body">
        <label class="kb-on"><input v-model="draft.agentOn" type="checkbox"><span>{{ model.labels.agentOn }}</span></label>
        <template v-if="draft.agentOn">
          <label :for="id + '-agent-desc'">{{ model.labels.agentDesc }}</label>
          <input :id="id + '-agent-desc'" v-model="draft.agentDesc" class="input" :placeholder="model.labels.agentDescExample">
          <small>{{ model.labels.agentDescHint }}</small>
          <label :id="id + '-agent-groups'">{{ model.labels.agentGroups }}</label>
          <div class="persona-groups" role="group" :aria-labelledby="id + '-agent-groups'">
            <label v-for="g in model.groups" :key="g.id" class="kb-on"><input v-model="draft.agentGroups" type="checkbox" :value="g.id"><span>{{ g.label }}</span></label>
          </div>
          <small>{{ model.labels.agentGroupsHint }}</small>
          <label :for="id + '-agent-model'">{{ model.labels.agentModel }}</label>
          <select :id="id + '-agent-model'" v-model="draft.agentModel" class="input">
            <option value="">{{ model.labels.agentModelSame }}</option>
            <option v-for="m in model.models" :key="m.id" :value="m.id">{{ m.label }}</option>
          </select>
        </template>
        </div>
      </details>
    </form>
  </div>
  <footer class="modal-foot">
    <button class="btn" type="button" @click="close">{{ model.labels.cancel }}</button>
    <button class="btn primary" type="submit" :form="id">{{ model.labels.save }}</button>
  </footer>
</template>
