<script setup>
defineProps({ model: { type: Object, required: true } });
</script>

<template>
  <div>
    <h4 class="set-sub">{{ model.state.location }}</h4>
    <div class="field" data-setting="economy-tools">
      <label>{{ model.labels.tools }}</label><div>{{ model.state.tools }}</div>
      <div v-if="model.state.restore"><button type="button" class="btn sm" @click="model.state.restore">{{ model.labels.restore }}</button></div>
    </div>
    <div class="field" data-setting="economy-facts">
      <label>{{ model.labels.facts }}</label>
      <div v-if="model.state.facts.length" class="eco-facts">
        <div v-for="fact in model.state.facts" :key="fact.id" class="eco-fact">
          <span>{{ fact.text }}</span><small class="muted">{{ fact.state }}</small>
          <button class="icon-btn" type="button" :title="model.labels.forget" :aria-label="model.labels.forget"
            @click="fact.forget" v-html="model.forgetIcon"></button>
        </div>
      </div>
      <div v-else class="muted">{{ model.state.empty }}</div>
      <small v-if="model.state.pending">{{ model.state.pending }}</small>
    </div>
  </div>
</template>
