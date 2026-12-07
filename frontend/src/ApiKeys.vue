<script setup>
import { ref, useId } from 'vue';

const props = defineProps({ rotation: { type: Object, required: true } });
const draft = ref('');
const pending = ref(false);
const id = 'api-keys-' + useId();

async function add() {
  const text = draft.value;
  if (pending.value || !text.trim()) return;
  pending.value = true;
  try { if (await props.rotation.add(text.trim()) && draft.value === text) draft.value = ''; }
  finally { pending.value = false; }
}
</script>

<template>
  <div class="field rot-box">
    <label :for="id">{{ rotation.title }}<span v-if="rotation.keys.length" class="muted"> · {{ rotation.keys.length }}</span></label>
    <div v-if="rotation.keys.length" class="rot-list">
      <div v-for="key in rotation.keys" :key="key.index" class="rot-key" :class="key.state">
        <span class="mono">{{ key.index + 1 }}. ••••{{ key.tail }}</span>
        <span class="small" :class="key.state === 'off' ? 'err' : 'muted'" :title="key.why">{{ key.status }}</span>
        <span class="spacer"></span>
        <button class="icon-btn sm" type="button" :title="rotation.removeLabel" :aria-label="rotation.removeLabel" @click="key.remove" v-html="rotation.removeIcon"></button>
      </div>
    </div>
    <small v-else class="muted">{{ rotation.empty }}</small>
    <textarea :id="id" v-model="draft" class="textarea mono" rows="3" :placeholder="rotation.placeholder" autocomplete="off" spellcheck="false"></textarea>
    <div class="rot-acts">
      <button class="btn sm" type="button" :disabled="pending || !draft.trim()" @click="add"><span class="tw:contents" v-html="rotation.addIcon"></span>{{ rotation.addLabel }}</button>
    </div>
    <small>{{ rotation.hint }}</small>
  </div>
</template>
