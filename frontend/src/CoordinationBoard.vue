<script setup>
import TeamObjective from './TeamObjective.vue';
import { reactive } from 'vue';
import CoordinationTask from './CoordinationTask.vue';
import CoordinationActions from './CoordinationActions.vue';
const props = defineProps({ model: { type: Object, required: true } });
const open = reactive(new Set());

function toggle(id) {
  const key = props.model.id + ':' + id;
  if (open.has(key)) open.delete(key);
  else open.add(key);
}
</script>

<template>
  <div class="cv-head">
    <div class="cv-title"><span class="cv-ico" aria-hidden="true" v-html="model.icon"></span><b :title="model.title">{{ model.title }}</b></div>
    <div class="cv-bar"><i :style="{ width: model.progress }"></i></div>
    <div class="cv-stats">
      <span v-for="stat in model.stats" :key="stat.id" :class="stat.class" :title="stat.title">{{ stat.text }}</span>
      <span class="spacer"></span><span class="muted">{{ model.duration }}</span>
    </div>
    <TeamObjective :model="model" />
    <div class="cv-boss" :class="'p-' + model.boss.phase">
      <span class="cv-ico" aria-hidden="true" v-html="model.boss.icon"></span>
      <div class="cv-boss-main">
        <div><b>{{ model.boss.title }}</b> · <span>{{ model.boss.text }}</span>
          <span v-if="model.boss.round" class="muted"> · {{ model.boss.round }}</span></div>
        <div v-if="model.boss.word" class="cv-boss-word" :title="model.boss.word">{{ model.boss.word }}</div>
      </div>
      <span class="spacer"></span><CoordinationActions :actions="model.boss.actions" />
    </div>
  </div>
  <div v-if="model.result" class="cv-end" :class="model.result.class">
    <div class="cv-end-head"><span class="cv-ico" aria-hidden="true" v-html="model.result.icon"></span>
      <b>{{ model.result.title }}</b><span class="muted">{{ model.result.summary }}</span></div>
    <div v-if="model.result.why" class="cv-end-why">{{ model.result.why }}</div>
    <details v-if="model.result.word" class="cv-end-sum">
      <summary>{{ model.result.word }}</summary><div v-if="model.result.html" class="md" v-html="model.result.html"></div>
    </details>
    <div v-if="model.result.issues.length" class="cv-end-list">
      <button v-for="issue in model.result.issues" :key="issue.id" type="button"
        class="cv-end-bad tw:border-0 tw:bg-transparent tw:text-left" @click="issue.open">
        <span class="cv-id">{{ issue.id }}</span><span>{{ issue.title }}</span><span class="muted">{{ issue.detail }}</span>
      </button>
    </div>
    <div v-if="model.result.files.length" class="cv-end-files">
      <span class="muted">{{ model.result.filesLabel }}</span>
      <span v-for="file in model.result.files.slice(0, 12)" :key="file.path" class="kb-file" :title="file.path">{{ file.name }}</span>
      <span v-if="model.result.files.length > 12" class="kb-file">+{{ model.result.files.length - 12 }}</span>
    </div>
    <div v-if="model.result.pending" class="cv-end-pend">
      <div><b>{{ model.result.pending.title }}</b><span class="muted"> · {{ model.result.pending.text }}</span></div>
      <div class="cv-end-files">
        <span v-for="file in model.result.pending.files.slice(0, 12)" :key="file.path" class="kb-file" :title="file.path">{{ file.name }}</span>
        <span v-if="model.result.pending.files.length > 12" class="kb-file">+{{ model.result.pending.files.length - 12 }}</span>
      </div>
      <div class="row"><CoordinationActions :actions="model.result.pending.actions" /></div>
    </div>
    <div v-if="model.result.applied" class="cv-end-why">{{ model.result.applied }}</div>
  </div>
  <div v-if="model.columns.length" class="cv-cols" :style="{ gridTemplateColumns: model.layout }">
    <div v-for="column in model.columns" :key="column.id" class="cv-col" :class="'c-' + column.id">
      <h3>{{ column.title }}<span class="proc-n">{{ column.tasks.length }}</span></h3>
      <CoordinationTask v-for="task in column.tasks" :key="task.id" :task="task" />
    </div>
  </div>
  <div v-if="model.mail" class="cv-mail">
    <h3>{{ model.mail.title }}<span class="proc-n">{{ model.mail.items.length }}</span></h3>
    <p v-if="!model.mail.items.length" class="muted small tw:m-0">{{ model.mail.empty }}</p>
    <div v-for="message in model.mail.items" :key="message.id" class="cv-msg"
      :class="{ me: message.me, long: message.long, open: open.has(model.id + ':' + message.id) }">
      <span class="cv-av" :class="message.role" :title="message.from">{{ message.initial }}</span>
      <div class="cv-bub">
        <div class="cv-msg-head">
          <b class="cv-who" :title="message.from">{{ message.from }}</b>
          <span class="cv-to"><span>→</span>{{ message.to }}</span><span class="spacer"></span>
          <span class="cv-when">{{ message.when }}</span>
        </div>
        <div class="cv-msg-text">{{ message.text }}</div>
        <button v-if="message.long" type="button" class="cv-more linklike"
          :aria-expanded="open.has(model.id + ':' + message.id)" @click="toggle(message.id)">
          {{ open.has(model.id + ':' + message.id) ? model.mail.less : model.mail.more }}
        </button>
      </div>
    </div>
  </div>
</template>
