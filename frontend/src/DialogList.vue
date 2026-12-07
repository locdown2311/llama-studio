<script setup>
defineProps({ model: { type: Object, required: true }, close: { type: Function, required: true } });
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <p class="muted small">{{ model.description }}</p>
    <div :class="model.listClass">
      <p v-if="!model.state.items.length" class="muted">{{ model.empty }}</p>
      <div v-for="item in model.state.items" :key="item.id" :class="model.rowClass">
        <template v-if="item.color">
          <i class="fm-dot" :style="{ background: item.color }"></i><span>{{ item.title }}</span><small class="muted">{{ item.description }}</small>
        </template>
        <div v-else class="pr-main">
          <b>{{ item.title }}</b><code v-if="item.code">{{ item.code }}</code><small v-if="item.description" class="muted">{{ item.description }}</small>
        </div>
        <button v-for="action in item.actions" :key="action.label" type="button" :class="action.icon ? 'icon-btn sm' : 'btn sm'"
          :title="action.label" :aria-label="action.label" @click="action.run(close)">
          <span v-if="action.icon" class="tw:contents" v-html="action.icon"></span><template v-else>{{ action.label }}</template>
        </button>
      </div>
    </div>
  </div>
  <footer class="modal-foot tw:shrink-0">
    <button class="btn" type="button" @click="model.create"><span class="tw:contents" v-html="model.createIcon"></span>{{ model.createLabel }}</button>
    <span class="spacer"></span><button class="btn" type="button" @click="close">{{ model.closeLabel }}</button>
  </footer>
</template>
