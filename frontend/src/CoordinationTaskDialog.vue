<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, shallowRef } from 'vue';
import CoordinationActions from './CoordinationActions.vue';
import CoordinationExcerpt from './CoordinationExcerpt.vue';
import MarkdownBody from './MarkdownBody.js';

const props = defineProps({ model: { type: Object, required: true } });
const { labels, renderMarkdown, preferences } = props.model;
const task = shallowRef(props.model.snapshot());
const open = reactive(preferences.open);
const drafts = reactive(preferences.drafts);
const detail = computed(() => renderMarkdown(task.value.detail));
let timer;

function refresh() { task.value = props.model.snapshot(); }

function send() {
  const action = task.value.comment;
  if (!action) return;
  const message = drafts[action.id].trim();
  if (!message) return;
  action.run(message);
  drafts[action.id] = '';
  refresh();
}

onMounted(() => { timer = setInterval(refresh, 1500); });
onBeforeUnmount(() => clearInterval(timer));
</script>

<template>
  <div class="modal-body tw:min-h-0">
    <div class="cv-modal tw:flex tw:flex-col tw:gap-3">
      <div class="cv-sum" role="status">
        <span class="cv-pill" :class="'s-' + task.status">{{ task.statusLabel }}</span>
        <span class="cv-role">{{ task.role }}</span>
        <span v-for="(label, index) in task.meta" :key="index">{{ label }}</span>
      </div>
      <div v-if="task.files.length" class="cv-end-files">
        <span v-for="(file, index) in task.files" :key="index" class="kb-file" :title="file">{{ file }}</span>
      </div>
      <div v-for="notice in task.notices" :key="notice.id" :class="notice.class">
        <span aria-hidden="true" v-html="notice.icon"></span><span class="tw:min-w-0 tw:wrap-anywhere">{{ notice.text }}</span>
      </div>
      <section v-if="task.result" class="cv-sec">
        <div class="cv-sec-label">{{ labels.result }}</div>
        <CoordinationExcerpt v-model="open.result" :text="task.result" :limit="1400" :render-markdown="renderMarkdown" :more="labels.more" :less="labels.less" />
      </section>
      <section v-if="task.review" class="cv-sec cv-verdict" :class="task.review.verdict && 'v-' + task.review.verdict">
        <div class="cv-sec-label">{{ task.review.label }}<span v-if="task.review.author" class="muted"> · {{ task.review.author }}</span></div>
        <CoordinationExcerpt v-model="open.review" :text="task.review.text" :limit="600" :render-markdown="renderMarkdown" :more="labels.more" :less="labels.less" />
      </section>
      <section v-if="task.shots.length" class="cv-sec">
        <div class="cv-sec-label">{{ labels.evidence }}</div>
        <div class="cv-shots">
          <button v-for="shot in task.shots" :key="shot.path" type="button" class="tw:border-0 tw:bg-transparent tw:p-0"
            :disabled="!shot.src" :aria-label="shot.title" :title="shot.title" @click="shot.open">
            <img v-if="shot.src" :src="shot.src" class="cv-shot" alt="">
            <span v-else class="cv-shot wait"></span>
          </button>
        </div>
      </section>
      <form v-if="task.comment" :key="task.comment.id" class="cv-sec" @submit.prevent="send">
        <label :for="model.id + '-comment'" class="cv-sec-label">{{ task.comment.label }}</label>
        <div class="cv-comment-row tw:max-sm:flex-wrap">
          <textarea :id="model.id + '-comment'" v-model="drafts[task.comment.id]" class="textarea cv-comment tw:min-w-0 tw:max-sm:basis-full"
            :placeholder="task.comment.placeholder" rows="2" @keydown.ctrl.enter.prevent="send" @keydown.meta.enter.prevent="send"></textarea>
          <button type="submit" class="btn sm tw:max-sm:ml-auto" :class="{ primary: task.comment.id === 'fix' }"
            :disabled="!drafts[task.comment.id].trim()">
            <span class="tw:contents" aria-hidden="true" v-html="task.comment.icon"></span>{{ task.comment.submit }}
          </button>
        </div>
      </form>
      <details class="cv-sec cv-fold" :open="!!open.detail" @toggle="open.detail = $event.target.open">
        <summary><span class="cv-sec-label">{{ labels.detail }}</span><span class="muted cv-fold-sum">{{ task.detailPreview }}</span></summary>
        <div class="md"><MarkdownBody :content="detail" /></div>
      </details>
      <details v-if="task.mail.length" class="cv-sec cv-fold" :open="!!open.mail" @toggle="open.mail = $event.target.open">
        <summary><span class="cv-sec-label">{{ labels.mail }}</span><span class="muted cv-fold-sum">{{ task.mail.length }}</span></summary>
        <div v-for="(message, index) in task.mail" :key="index" class="cv-mrow tw:flex-wrap">
          <span class="cv-id">{{ message.from }}</span><span class="muted">→ {{ message.to }}</span>
          <span class="tw:min-w-0 tw:wrap-anywhere">{{ message.text }}</span>
        </div>
      </details>
      <div v-if="task.attempts.length" class="cv-sec-label cv-tries-label">{{ labels.attempts }}</div>
      <details v-for="attempt in task.attempts" :key="attempt.id" class="cv-try" :class="attempt.class"
        :open="!!open[attempt.id]" @toggle="open[attempt.id] = $event.target.open">
        <summary class="tw:flex-wrap">
          <span class="cv-step-ico" aria-hidden="true" v-html="attempt.icon"></span>
          <b>{{ attempt.title }}</b><span class="muted">{{ attempt.summary }}</span>
        </summary>
        <div v-if="attempt.steps.length" class="cv-steps" tabindex="0">
          <div v-for="(step, index) in attempt.steps" :key="index" class="cv-step-row" :class="'s-' + step.status" :title="step.name">
            <span class="cv-step-ico" aria-hidden="true" v-html="step.icon"></span>
            <span class="cv-step-verb">{{ step.verb }}</span><span class="cv-step-sum">{{ step.summary }}</span>
          </div>
        </div>
        <div v-if="attempt.report" class="cv-try-rep">
          <CoordinationExcerpt v-model="open[attempt.reportKey]" :text="attempt.report" :limit="800"
            :render-markdown="renderMarkdown" :more="labels.more" :less="labels.less" />
        </div>
      </details>
    </div>
  </div>
  <footer v-if="task.actions.length" class="modal-foot tw:shrink-0">
    <div class="cv-acts"><CoordinationActions :actions="task.actions" /></div>
  </footer>
</template>
