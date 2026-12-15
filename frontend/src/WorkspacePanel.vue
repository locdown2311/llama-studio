<script setup>
import { slidePane } from './motion.js';
import { computed, watch } from 'vue';
import WorkspaceFileTree from './WorkspaceFileTree.vue';
import WorkspaceGit from './WorkspaceGit.vue';
import WorkspaceChanges from './WorkspaceChanges.vue';
import WorkspaceNotebook from './WorkspaceNotebook.vue';
import WorkspacePreview from './WorkspacePreview.vue';
import WorkspaceArtifact from './WorkspaceArtifact.vue';
import WorkspaceAgents from './WorkspaceAgents.vue';
import WorkspaceTasks from './WorkspaceTasks.vue';

const props = defineProps({ state: Object, labels: Object, icons: Object, actions: Object, tabs: Array, modes: Array });
// número da aba Agentes: quem espera você (laranja) vale mais que quem trabalha (verde)
const agentsBadge = computed(() => {
  const a = props.state.agents;
  if (!a || a.child) return null;
  if (a.waiting) return { n: a.waiting, tone: 'warn', label: a.waitingLabel };
  return a.live ? { n: a.live, tone: 'live', label: a.slots.label } : null;
});
const visibleTabs = computed(() => props.tabs.filter(({ id }) => {
  if (id === 'artifact') return props.state.hasArtifact || props.state.tab === id;
  if (id === 'browser') return props.state.browserOpen || props.state.tab === id;
  // Tarefas só existe quando a conversa tem quadro (a Equipe dividiu o pedido); entra e sai com animação
  if (id === 'tasks') return !!props.state.agents?.team || props.state.tab === id;
  return true;
}));
// Os painéis continuam montados, inclusive a posição da rolagem de cada aba.
watch([() => props.state.tab, () => props.state.explorer], ([tab, mode], [oldTab, oldMode]) => {
  if (tab === 'browser') return;
  const order = tab === oldTab ? props.modes : props.tabs;
  const index = id => order.findIndex(item => item.id === id);
  const forward = tab === oldTab ? index(mode) > index(oldMode) : index(tab) > index(oldTab);
  const pane = document.getElementById('ws-' + (tab === 'files' ? mode : tab));
  slidePane(pane, forward, 'workspace-switch');
}, { flush: 'post' });
</script>

<template>
  <div class="ws-head tw:flex">
    <TransitionGroup tag="div" name="wt-tab" class="ws-tabs tw:flex tw:flex-1" role="tablist" :aria-label="labels.workspace">
      <button v-for="tab in visibleTabs" :key="tab.id" type="button" role="tab" :data-tab="tab.id"
        :class="{ on: state.tab === tab.id }" :aria-selected="state.tab === tab.id" :aria-label="tab.label"
        :title="tab.id === 'browser' ? state.browserTitle || tab.label : tab.label" @click="actions.selectTab(tab.id)">
        <span class="wt-i" aria-hidden="true" v-html="tab.icon"></span>
        <span class="wt-l">{{ tab.id === 'browser' ? state.browserLabel || tab.label : tab.label }}</span>
        <Transition name="wt-badge">
          <span v-if="tab.id === 'agents' && agentsBadge" class="wt-badge" :class="agentsBadge.tone" :aria-label="agentsBadge.label">{{ agentsBadge.n }}</span>
          <span v-else-if="tab.id === 'tasks' && state.agents?.tasksOpen" class="wt-badge quiet" :aria-label="state.agents.board?.label">{{ state.agents.tasksOpen }}</span>
        </Transition>
        <span v-if="tab.id === 'browser'" class="wt-x" role="button" tabindex="0" :title="labels.closeBrowser"
          :aria-label="labels.closeBrowser" @click.stop="actions.closeBrowser" @keydown.enter.stop.prevent="actions.closeBrowser"
          @keydown.space.stop.prevent="actions.closeBrowser" v-html="icons.close"></span>
      </button>
    </TransitionGroup>
    <button id="ws-close" class="icon-btn sm" type="button" :title="labels.close" :aria-label="labels.closePanel"
      @click="actions.close" v-html="icons.close"></button>
  </div>
  <div id="ws-resize" :title="labels.resize"></div>
  <div class="ws-folder">
    <button id="ws-path" class="ws-path" type="button" :title="labels.changePath" @click="actions.choose">
      <span class="tw:contents" aria-hidden="true" v-html="icons.folder"></span>
      <span class="ws-path-main"><span class="ws-path-name tw:block">{{ state.pathName }}</span><span class="ws-path-full tw:block">{{ state.path }}</span></span>
      <span class="swap" aria-hidden="true" v-html="icons.chevron"></span>
    </button>
    <div class="ws-actions">
      <button id="ws-refresh" class="icon-btn sm" type="button" :title="labels.refresh" :aria-label="labels.refresh" @click="actions.refresh" v-html="icons.refresh"></button>
      <button id="ws-open" class="icon-btn sm" type="button" :title="labels.open" :aria-label="labels.open" @click="actions.open" v-html="icons.external"></button>
    </div>
  </div>
  <div id="ws-made" class="ws-made">
    <div class="seg" role="group" :aria-label="labels.explorer">
      <button v-for="mode in modes" :key="mode.id" type="button" :data-explorer="mode.id" :aria-pressed="state.explorer === mode.id"
        @click="actions.selectMode(mode.id)">{{ mode.label }}</button>
    </div>
  </div>
  <div id="ws-busy" class="ws-busy" :hidden="!state.busyRows.length">
    <div class="ws-busy-head"><span class="tw:contents" aria-hidden="true" v-html="icons.lock"></span>{{ labels.busy }}</div>
    <button v-for="row in state.busyRows" :key="row.id" type="button" class="busy-row" :class="row.mode"
      :title="row.path" @click="actions.reveal(row.path)">
      <span class="tw:contents" aria-hidden="true" v-html="row.icon"></span>
      <span class="busy-main"><b>{{ row.name }}</b><small>{{ row.text }}</small></span>
    </button>
  </div>
  <div id="ws-tree" class="ws-tree" :hidden="state.explorer !== 'tree'">
    <WorkspaceFileTree :state="state" :actions="actions" :labels="labels" />
  </div>
  <div id="ws-changes" class="ws-activity ws-changes" :hidden="state.explorer !== 'changes'">
    <WorkspaceChanges :model="state.changes" />
  </div>
  <div id="ws-git" class="ws-activity ws-git" :hidden="state.explorer !== 'git'">
    <WorkspaceGit :model="state.git" :writing="state.gitWriting" />
  </div>
  <div id="ws-preview" class="ws-preview" :class="{ open: state.preview }">
    <WorkspacePreview v-if="state.preview" :key="state.preview.id" :model="state.preview" />
  </div>
  <div id="ws-notebook" class="ws-activity" :hidden="state.tab !== 'notebook'">
    <WorkspaceNotebook :model="state.notebook" />
  </div>
  <div id="ws-artifact" class="ws-activity ws-artifact" :hidden="state.tab !== 'artifact'">
    <WorkspaceArtifact :model="state.artifact" />
  </div>
  <div id="ws-tasks" class="ws-activity ws-tasks" :hidden="state.tab !== 'tasks'">
    <template v-if="state.tab === 'tasks'">
      <WorkspaceTasks v-if="state.agents?.team" :key="'t-' + state.agents.key" :model="state.agents.team" :labels="state.agents.labels" :icons="icons" />
      <p v-else class="ws-tasks-empty">{{ state.agents?.labels?.tasksEmpty }}</p>
    </template>
  </div>
  <div id="ws-agents" class="ws-activity ws-agents" :hidden="state.tab !== 'agents'">
    <WorkspaceAgents v-if="state.agents && state.tab === 'agents'" :model="state.agents" :icons="icons" />
  </div>
  <div id="ws-browser" class="ws-browser" :hidden="state.tab !== 'browser'"><div class="browser-dock"></div></div>
</template>
