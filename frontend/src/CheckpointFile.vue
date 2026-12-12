<script setup>
import { computed, ref, watch } from 'vue';
import CheckpointDiff from './CheckpointDiff.vue';

const props = defineProps({ file: { type: Object, required: true }, model: { type: Object, required: true } });
const accepted = computed(() => props.model.state.accepted.has(props.file.diffKey));
const saving = ref(false);
async function review() {
  saving.value = true;
  try { await props.file.review(); }
  finally { saving.value = false; }
}
const opened = computed(() => props.model.state.open.has(props.file.path));
const diff = computed(() => props.model.state.diffs.get(props.file.diffKey));
const status = computed(() => (diff.value?.exists === false ? 'removed' : props.file.status));
const badge = computed(() => props.model.badges[status.value]);
const counts = computed(() => {
  if (!diff.value?.ops) return null;
  let added = 0;
  let removed = 0;
  for (const [kind] of diff.value.ops) {
    if (kind === '+') added++;
    if (kind === '-') removed++;
  }
  return { added, removed };
});
const actions = computed(() => [
  diff.value && diff.value.exists !== false && !diff.value.dir && props.file.preview,
  !accepted.value && props.file.undo,
  diff.value?.exists !== false && props.file.reveal,
  props.file.jump,
].filter(Boolean));

watch([opened, () => props.file.diffKey, () => props.model.state.diffs], ([open]) => {
  if (open) props.file.load();
}, { immediate: true });

function toggle(event) {
  const { open } = event.currentTarget;
  if (open === opened.value) return;
  const paths = props.model.state.open;
  if (open) paths.add(props.file.path);
  else paths.delete(props.file.path);
}
</script>

<template>
  <details class="chg-file" :open="opened" @toggle="toggle">
    <summary class="tw:flex tw:items-center" :title="file.path">
      <span class="chg-ico" :class="status" aria-hidden="true" v-html="badge.icon"></span>
      <span class="chg-name">{{ file.name }}<small>{{ file.parent }}</small></span>
      <span v-if="accepted" class="small" style="color:var(--accent-ink)">{{ model.accepted }}</span>
      <span v-if="counts" class="chg-cnt tw:flex"><b class="a">+{{ counts.added }}</b><b class="d">−{{ counts.removed }}</b></span>
      <span class="change-badge" :class="status" role="img" :title="badge.label" :aria-label="badge.label">{{ badge.mark }}</span>
    </summary>
    <div v-if="opened" class="chg-body">
      <div v-if="!diff" class="chg-note" role="status">{{ model.loading }}</div>
      <div v-else-if="diff.note" class="chg-note">{{ diff.note }}</div>
      <CheckpointDiff v-else :ops="diff.ops" />
      <p v-if="file.warning" class="chg-note">{{ file.warning }}</p>
      <div v-if="file.review" class="muted small tw:mt-2">{{ model.hint }}</div>
      <div class="chg-acts tw:mt-2 tw:flex tw:flex-wrap tw:gap-1.5">
        <button v-if="file.review" type="button" class="btn sm" :class="{primary: !accepted}" :disabled="saving || !diff || diff.error" @click="review">
          {{ accepted ? model.reopen : model.accept }}
        </button>
        <button v-for="action in actions" :key="action.id" type="button" class="btn sm" @click="action.run">
          <span class="tw:contents" aria-hidden="true" v-html="action.icon"></span>{{ action.label }}
        </button>
      </div>
    </div>
  </details>
</template>
