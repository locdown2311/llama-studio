<script setup>
import { reactive, ref } from 'vue';

const props = defineProps({ model: { type: Object, required: true }, close: { type: Function, required: true } });
const id = props.model.id;
const values = reactive({
  name: props.model.name,
  description: '',
  parts: props.model.parts.filter((part) => part.selected).map((part) => part.id),
  skills: (props.model.skills || []).map((skill) => skill.id),
  policy: 'keep',
  secrets: {},
});
const saving = ref(false);

async function submit() {
  if (saving.value || !values.parts.length) return;
  saving.value = true;
  try { await props.model.save(values, props.close); }
  catch (error) { props.model.error(error); }
  finally { saving.value = false; }
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <form :id="id" class="form" @submit.prevent="submit">
      <template v-if="model.nameLabel">
        <div class="field">
          <label :for="id + '-name'">{{ model.nameLabel }}</label>
          <input :id="id + '-name'" v-model="values.name" class="input" :disabled="saving">
        </div>
        <div class="field">
          <label :for="id + '-description'">{{ model.descriptionLabel }}</label>
          <textarea :id="id + '-description'" v-model="values.description" class="textarea" rows="2"
            :placeholder="model.placeholder" :disabled="saving"></textarea>
        </div>
      </template>
      <p v-else class="muted tw:m-0">{{ model.summary }}</p>
      <fieldset class="field tw:m-0 tw:min-w-0 tw:border-0 tw:p-0">
        <legend>{{ model.partsLabel }}</legend>
        <div class="share-parts">
          <div v-for="part in model.parts" :key="part.id">
            <label class="share-part" :class="{ off: part.disabled }">
              <input v-model="values.parts" type="checkbox" :value="part.id" :disabled="saving || part.disabled">
              <span><b>{{ part.label }}</b><small>{{ part.description }}</small></span>
            </label>
            <div v-if="part.id === 'skills' && model.skills?.length" v-show="values.parts.includes(part.id)" class="share-sub">
              <label v-for="skill in model.skills" :key="skill.id">
                <input v-model="values.skills" type="checkbox" :value="skill.id" :disabled="saving">{{ skill.name }}
              </label>
            </div>
          </div>
        </div>
      </fieldset>
      <div v-if="model.conflicts" class="field">
        <label :for="id + '-policy'">{{ model.conflicts }}</label>
        <select :id="id + '-policy'" v-model="values.policy" class="select" :disabled="saving">
          <option v-for="[value, label] in model.policies" :key="value" :value="value">{{ label }}</option>
        </select>
      </div>
      <fieldset v-if="model.secrets?.length" v-show="values.parts.includes('mcp')" class="field tw:m-0 tw:min-w-0 tw:border-0 tw:p-0">
        <legend>{{ model.secretsLabel }}</legend>
        <small>{{ model.secretsHint }}</small>
        <div class="share-secrets">
          <label v-for="secret in model.secrets" :key="secret.id">
            <span><b>{{ secret.server }}</b> · {{ secret.label }}</span>
            <input v-model="values.secrets[secret.id]" class="input mono" type="password" :placeholder="secret.placeholder"
              autocomplete="off" :disabled="saving">
          </label>
        </div>
      </fieldset>
    </form>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button class="btn" type="button" :disabled="saving" @click="close">{{ model.cancel }}</button>
    <button class="btn primary" type="submit" :form="id" :disabled="saving || !values.parts.length">{{ model.submit }}</button>
  </footer>
</template>
