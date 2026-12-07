<script setup>
import { ref } from 'vue';

const props = defineProps({ model: { type: Object, required: true }, close: { type: Function, required: true } });
const pending = ref(false);

async function action() {
  if (pending.value) return;
  pending.value = true;
  try { await props.model.action.run(props.close); }
  catch (error) { props.model.error(error); }
  finally { pending.value = false; }
}
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <div class="form">
      <p v-if="model.busyIcon" class="gen-wait tw:m-0" role="status">
        <span class="tw:contents" aria-hidden="true" v-html="model.busyIcon"></span>{{ model.summary }}
      </p>
      <p v-else class="tw:m-0">{{ model.summary }}<code v-if="model.path" class="tw:break-all">{{ model.path }}</code></p>
      <div v-if="model.moves?.length" class="arr-moves">
        <div v-for="move in model.moves" :key="move.id">
          <span>{{ move.name }}</span><span class="muted"> → </span><code>{{ move.destination }}</code>
        </div>
      </div>
      <p v-for="(note, index) in model.notes" :key="index" class="muted tw:m-0">{{ note }}</p>
    </div>
  </div>
  <footer v-if="model.action || model.closeLabel" class="modal-foot tw:shrink-0">
    <button v-if="model.closeLabel" class="btn" type="button" :disabled="pending" @click="close">{{ model.closeLabel }}</button>
    <button v-if="model.action" class="btn" :class="{ primary: model.action.primary }" type="button" :disabled="pending" @click="action">
      <span v-if="model.action.icon" class="tw:contents" v-html="model.action.icon"></span>{{ model.action.label }}
    </button>
  </footer>
</template>
