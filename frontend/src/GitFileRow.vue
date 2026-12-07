<script setup>
import { ref, shallowRef, watch } from 'vue';

const props = defineProps({ file: Object, writing: Boolean });
const open = ref(false);
const patch = shallowRef(null);
let cachedKey;

watch([open, () => props.file.patchKey], async ([isOpen, key], _, onCleanup) => {
  if (!isOpen || !props.file.load || key === cachedKey) return;
  let cancelled = false;
  onCleanup(() => { cancelled = true; });
  patch.value = null;
  let result;
  try { result = await props.file.load(); }
  catch (error) { if (!cancelled) patch.value = { note: error.message }; return; }
  if (cancelled) return;
  cachedKey = key;
  patch.value = result;
});
</script>

<template>
  <div class="git-file">
    <button v-if="file.preview" class="res-item" type="button" :title="file.path" @click="file.preview">
      <span class="tw:contents" aria-hidden="true" v-html="file.icon"></span>
      <span class="conv-text"><span class="conv-name">{{ file.name }}</span><span v-if="file.name !== file.path" class="conv-prev">{{ file.path }}</span></span>
      <span class="change-badge" :class="file.badge.kind" role="img" :title="file.badge.label" :aria-label="file.badge.label">{{ file.badge.mark }}</span>
    </button>
    <details v-else class="chg-file" @toggle="open = $event.currentTarget.open">
      <summary :title="file.path">
        <span class="tw:contents" aria-hidden="true" v-html="file.icon"></span>
        <span class="conv-text"><span class="conv-name">{{ file.name }}</span><span v-if="file.name !== file.path" class="conv-prev">{{ file.path }}</span></span>
        <span class="change-badge" :class="file.badge.kind" role="img" :title="file.badge.label" :aria-label="file.badge.label">{{ file.badge.mark }}</span>
      </summary>
      <div class="chg-body">
        <p v-if="!patch || patch.note" class="chg-note" role="status">{{ patch?.note || file.loading }}</p>
        <template v-else>
          <pre class="git-patch"><span v-for="(line, i) in patch.lines" :key="i" :class="line.kind">{{ line.text }}</span></pre>
          <p v-if="patch.truncated" class="chg-note">{{ file.truncated }}</p>
        </template>
      </div>
    </details>
    <button class="icon-btn git-index-action" type="button" :title="file.actionLabel" :aria-label="file.actionLabel"
      :disabled="writing" @click="file.toggleIndex" v-html="file.actionIcon"></button>
  </div>
</template>
