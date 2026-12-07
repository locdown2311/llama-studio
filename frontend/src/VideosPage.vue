<script setup>
import ServerActions from './ServerActions.vue';
import VideoProjectForm from './VideoProjectForm.vue';
import VideoStage from './VideoStage.vue';
import VideoMedia from './VideoMedia.vue';

defineProps({ state: Object, labels: Object, icons: Object, actions: Object });
</script>

<template>
  <header class="vid-top">
    <h1 class="vid-title">{{ labels.title }}</h1>
    <template v-if="state.projects.length || state.creating.length">
      <select class="select vid-proj" :aria-label="labels.project" :title="state.project?.path" :value="state.project?.id || ''"
        @change="actions.select($event.target.value)">
        <option v-for="project in state.projects" :key="project.id" :value="project.id">{{ project.label }}</option>
        <option v-for="job in state.creating" :key="job.id" value="" disabled>{{ job.label }}</option>
      </select>
      <button type="button" class="icon-btn" :title="labels.new" :aria-label="labels.new" :aria-expanded="state.newOpen"
        @click="state.newOpen = !state.newOpen" v-html="icons.add"></button>
      <VideoProjectForm v-if="state.newOpen" :labels="labels.form" :icon="icons.add" :enabled="state.hasNode"
        :create="actions.create" :cancel="() => { state.newOpen = false; }" auto-focus />
    </template>
    <template v-if="state.project">
      <ServerActions :actions="state.project.actions" />
      <span class="spacer"></span>
      <span class="vid-render">
        <select class="select vid-comp" :title="labels.composition" :aria-label="labels.composition" :disabled="!state.project.compositions.length"
          :value="state.project.composition" @change="state.project.setComposition($event.target.value)">
          <option v-for="composition in state.project.compositions" :key="composition" :value="composition">{{ composition }}</option>
        </select>
        <ServerActions :actions="state.project.renders" />
      </span>
      <ServerActions :actions="state.project.destructive" />
    </template>
  </header>
  <div v-for="warning in state.warnings" :key="warning.id" class="vid-warn">
    <span class="tw:contents" aria-hidden="true" v-html="warning.icon"></span>
    <div v-if="warning.log"><b>{{ warning.text }}</b><pre class="vid-log">{{ warning.log }}</pre></div>
    <span v-else>{{ warning.text }}</span>
    <ServerActions v-if="warning.actions" :actions="warning.actions" />
  </div>
  <div v-if="state.project && state.stage" class="vid-work">
    <VideoStage :key="state.stage.key" :stage="state.stage" :labels="labels.stage" :icons="icons" />
    <aside class="vid-side">
      <div class="vid-jobs">
        <article v-for="job in state.jobs" :key="job.id" class="vid-job" :class="job.class">
          <div class="vid-job-head"><b>{{ job.label }}</b></div>
          <div v-if="job.progress != null" class="vid-bar" role="progressbar" :aria-label="job.label" :aria-valuenow="job.progress">
            <i :style="{ width: job.progress + '%' }"></i>
          </div>
          <div v-if="job.error" class="small">{{ job.error }}</div>
          <pre v-if="job.log" class="vid-log">{{ job.log }}</pre>
        </article>
      </div>
      <section class="vid-sec">
        <div class="vid-sec-head"><h3 class="sec-title">{{ labels.title }}</h3><small v-if="state.renders.length" class="muted">{{ state.renders.length }}</small></div>
        <p v-if="!state.renders.length" class="muted small">{{ labels.noRenders }}</p>
        <div v-else class="vid-rows">
          <div v-for="item in state.renders" :key="item.path" class="vid-row" :class="{ on: item.selected }">
            <button type="button" class="vm-thumb tw:border-0 tw:p-0" :title="labels.media.watch" :aria-label="item.path" @click="item.watch">
              <img v-if="item.image" :src="item.thumb" alt="" loading="lazy">
              <video v-else :src="item.thumb" preload="metadata" muted></video>
            </button>
            <button type="button" class="vm-main linklike tw:text-left" @click="item.watch"><b>{{ item.path }}</b><small class="muted">{{ item.detail }}</small></button>
            <a class="icon-btn sm" :href="item.url" :download="item.path" :title="labels.stage.download"
              :aria-label="labels.stage.download" v-html="icons.download"></a>
          </div>
        </div>
      </section>
      <VideoMedia v-if="state.media" :media="state.media" :upload="state.upload" :labels="labels.media" :icons="icons" />
    </aside>
  </div>
  <div v-else class="vid-empty">
    <span class="tw:contents" aria-hidden="true" v-html="icons.film"></span>
    <p>{{ labels.empty }}</p>
    <div v-if="state.loading || state.creating.length" class="muted" role="status">{{ state.creating[0]?.label || labels.loading }}</div>
    <VideoProjectForm v-else :labels="labels.form" :icon="icons.add" :enabled="state.hasNode" :create="actions.create" :cancel="() => {}" />
  </div>
</template>
