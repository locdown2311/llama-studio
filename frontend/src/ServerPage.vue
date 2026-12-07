<script setup>
import { nextTick, ref, watch } from 'vue';
import PageHeader from './PageHeader.vue';
import ServerActions from './ServerActions.vue';
import ServerCatalog from './ServerCatalog.vue';
import ServerConfig from './ServerConfig.vue';

const props = defineProps({ state: Object, labels: Object, icons: Object, actions: Object });
const log = ref(null);
watch(() => props.state.log, async () => {
  const pane = log.value;
  const stick = pane && pane.scrollHeight - pane.scrollTop - pane.clientHeight < 40;
  await nextTick();
  if (pane && stick) pane.scrollTop = pane.scrollHeight;
});
</script>

<template>
  <PageHeader :title="labels.title" :lead="labels.lead" />
  <div id="srv-status" class="srv-card" :aria-busy="!state.status">
    <template v-if="state.status">
      <span class="dot big" :class="state.status.dot"></span>
      <div class="srv-st-main">
        <div class="srv-st-title">{{ state.status.title }}</div><div class="srv-st-sub">{{ state.status.detail }}</div>
      </div>
      <div class="page-actions"><ServerActions :actions="state.status.actions" /></div>
      <div class="srv-nim" :title="labels.nim">
        <span class="srv-nim-status">{{ state.nim?.text || labels.loading }}</span>
        <div class="srv-nim-progress" :style="{ '--nim-pct': (state.nim?.percent ?? 0) + '%' }"></div>
      </div>
    </template>
  </div>
  <ServerCatalog :models="state.models" :engines="state.engines" :labels="labels.catalog" :icons="icons" :actions="actions" />
  <h2 class="sec-title">{{ labels.settings }}</h2>
  <div class="srv-grid">
    <ServerConfig v-if="state.fields" :fields="state.fields" :labels="labels.form" :check="icons.check" :actions="actions" />
    <div class="log-card">
      <div class="log-head">
        <span>Log</span><span id="srv-log-count" class="muted">{{ state.logCount }}</span><span class="spacer"></span>
        <button type="button" class="btn sm ghost" @click="actions.copyLog(state.log)">{{ labels.copy }}</button>
      </div>
      <pre id="srv-log" ref="log" class="log">{{ state.log }}</pre>
    </div>
  </div>
</template>
