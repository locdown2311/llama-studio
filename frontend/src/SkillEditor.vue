<script setup>
import { nextTick, reactive, ref } from 'vue';
import SkillToolCard from './SkillToolCard.vue';

const props = defineProps({ model: Object, close: Function });
const id = props.model.id;
const draft = reactive({ ...props.model.initial });
const tools = ref(props.model.initialTools);
const json = ref(props.model.raw);
const jsonMode = ref(props.model.startInJson);
const busy = ref(false);
const list = ref(null);
let skillId = props.model.skillId;
let original = new Set(Object.keys(props.model.scripts));

async function add(kind) {
  tools.value.push(props.model.add(kind, tools.value));
  await nextTick();
  list.value?.lastElementChild?.querySelector('input')?.select();
}

function toggleJson() {
  if (!jsonMode.value) {
    json.value = props.model.toJson(tools.value);
    jsonMode.value = true;
    return;
  }
  try {
    const scripts = { ...props.model.scripts, ...props.model.codes(tools.value) };
    tools.value = props.model.parse(json.value, scripts);
    jsonMode.value = false;
  } catch (error) { props.model.jsonError(error); }
}

async function save(close, tool) {
  if (busy.value) return;
  busy.value = true;
  if (tool) tool.out = { text: props.model.labels.testing };
  try {
    const payload = jsonMode.value ? props.model.collectJson(json.value, tools.value) : props.model.collect(tools.value, original);
    skillId = await props.model.save(skillId, draft, payload, close);
    for (const [path, value] of Object.entries(payload.scripts)) {
      if (value === null) original.delete(path);
      else original.add(path);
    }
    if (tool) tool.out = await props.model.test(skillId, tool);
    if (close) props.close();
  } catch (error) {
    if (tool) tool.out = { text: error.message, err: true };
    else props.model.error(error);
  } finally { busy.value = false; }
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <form :id="id" class="form" @submit.prevent="save(true)">
      <div class="field">
        <label :for="id + '-name'">{{ model.labels.name }}</label>
        <input :id="id + '-name'" v-model="draft.name" class="input" :placeholder="model.labels.nameExample">
      </div>
      <div class="field">
        <label :for="id + '-description'">{{ model.labels.description }}</label>
        <textarea :id="id + '-description'" v-model="draft.description" class="textarea tw:min-h-[60px]" rows="2" :placeholder="model.labels.descriptionExample"></textarea>
        <small>{{ model.labels.descriptionHint }}</small>
      </div>
      <div class="field">
        <label :for="id + '-triggers'">{{ model.labels.triggers }}</label>
        <input :id="id + '-triggers'" v-model="draft.triggers" class="input" :placeholder="model.labels.triggersExample">
        <small>{{ model.labels.triggersHint }}</small>
      </div>
      <div class="field">
        <label :for="id + '-body'">{{ model.labels.body }}</label>
        <textarea :id="id + '-body'" v-model="draft.body" class="textarea mono tw:min-h-[280px]" rows="14" :placeholder="model.labels.bodyExample"></textarea>
      </div>
      <div class="field stools">
        <div class="stools-head"><label>{{ model.labels.tools }}</label><span class="spacer"></span>
          <button class="link small" type="button" :disabled="busy" @click="toggleJson">{{ jsonMode ? model.labels.visual : model.labels.json }}</button>
        </div>
        <small>{{ model.labels.toolsHint }}</small>
        <div v-if="jsonMode" class="stools-list">
          <small>{{ model.labels.jsonHint }}</small>
          <textarea v-model="json" class="textarea mono" rows="14" spellcheck="false" :aria-label="model.labels.jsonLabel"></textarea>
        </div>
        <template v-else>
          <div ref="list" class="stools-list">
            <div v-if="!tools.length" class="stools-empty small muted">{{ model.labels.empty }}</div>
            <SkillToolCard v-for="tool in tools" :key="tool.id" :tool="tool" :model="model.tool" :busy="busy"
              @remove="tools = tools.filter((item) => item.id !== tool.id)" @test="save(false, tool)" />
          </div>
          <div class="stools-add"><small class="muted">{{ model.labels.add }}</small>
            <button v-for="[value, label] in model.tool.kinds" :key="value" type="button" class="chip" :disabled="busy" @click="add(value)">
              <span class="tw:contents" v-html="model.addIcon"></span>{{ label }}
            </button>
          </div>
        </template>
      </div>
    </form>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button class="btn" type="button" @click="close">{{ model.labels.cancel }}</button>
    <button class="btn primary" type="submit" :form="id" :disabled="busy">{{ model.labels.save }}</button>
  </footer>
</template>
