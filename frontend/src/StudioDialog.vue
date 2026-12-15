<script setup>
import { computed } from 'vue';
import OnboardingDialog from './OnboardingDialog.vue';
import ChatHistoryDialog from './ChatHistoryDialog.vue';
import BotTemplates from './BotTemplates.vue';
import PersonaEditor from './PersonaEditor.vue';
import CaptionEditor from './CaptionEditor.vue';
import PostEditor from './PostEditor.vue';
import ScheduleEditor from './ScheduleEditor.vue';
import SandboxPackages from './SandboxPackages.vue';
import DialogForm from './DialogForm.vue';
import DialogList from './DialogList.vue';
import ProjectEditor from './ProjectEditor.vue';
import ProjectManual from './ProjectManual.vue';
import ModelProfileEditor from './ModelProfileEditor.vue';
import SkillEditor from './SkillEditor.vue';
import RobotEditor from './RobotEditor.vue';
import RobotEmailAccounts from './RobotEmailAccounts.vue';
import RobotTelegram from './RobotTelegram.vue';
import PathPicker from './PathPicker.vue';
import GitCommitEditor from './GitCommitEditor.vue';
import SharePackage from './SharePackage.vue';
import UtilityReport from './UtilityReport.vue';
import ModelCatalog from './ModelCatalog.vue';
import ModelBenchmark from './ModelBenchmark.vue';
import ServerUpdate from './ServerUpdate.vue';
import PluginCatalog from './PluginCatalog.vue';
import PluginPermissions from './PluginPermissions.vue';
import CoordinationTaskDialog from './CoordinationTaskDialog.vue';
import CoordinationChanges from './CoordinationChanges.vue';
import FolderMapDialog from './FolderMapDialog.vue';
import SignatureEditor from './SignatureEditor.vue';
import SignatureList from './SignatureList.vue';
import ResumeDialog from './ResumeDialog.vue';
import TeamReplan from './TeamReplan.vue';
import ModelStatsDialog from './ModelStatsDialog.vue';
import AttachmentDialog from './AttachmentDialog.vue';
import ForkReviewDialog from './ForkReviewDialog.vue';
import PreviewDialog from './PreviewDialog.vue';
import ProcessOutputDialog from './ProcessOutputDialog.vue';

const props = defineProps({ model: { type: Object, required: true }, state: { type: Object, required: true } });
const onboardingLabels = computed(() => props.model.editor?.type === 'onboarding' ? props.model.editor.props.labels : null);
const title = computed(() => onboardingLabels.value?.title ?? props.model.title);
const editors = {
  persona: PersonaEditor, captions: CaptionEditor, post: PostEditor, schedule: ScheduleEditor,
  packages: SandboxPackages, form: DialogForm, list: DialogList, project: ProjectEditor, manual: ProjectManual,
  model: ModelProfileEditor, skill: SkillEditor, robot: RobotEditor, email: RobotEmailAccounts, telegram: RobotTelegram,
  path: PathPicker, gitCommit: GitCommitEditor, share: SharePackage, utilityReport: UtilityReport,
  modelCatalog: ModelCatalog, modelBenchmark: ModelBenchmark, serverUpdate: ServerUpdate,
  pluginCatalog: PluginCatalog, pluginPermissions: PluginPermissions,
  coordinationTask: CoordinationTaskDialog, coordinationChanges: CoordinationChanges,
  folderMap: FolderMapDialog, signatureEditor: SignatureEditor, signatureList: SignatureList, modelStats: ModelStatsDialog, resume: ResumeDialog,
  teamReplan: TeamReplan,
  attachments: AttachmentDialog, forkReview: ForkReviewDialog, processOutput: ProcessOutputDialog,
};
</script>

<template>
  <div class="modal-back" :class="{ closing: state.closing }" @mousedown.self="model.close">
    <div class="modal" :class="[model.className, { wide: model.wide }]" role="dialog" tabindex="-1" aria-modal="true" :aria-label="title">
      <header class="modal-head">
        <h3>{{ title }}</h3>
        <button type="button" class="icon-btn" :aria-label="onboardingLabels?.close ?? model.closeLabel"
          @click="model.close" v-html="model.closeIcon"></button>
      </header>
      <OnboardingDialog v-if="model.editor?.type === 'onboarding'" v-bind="model.editor.props" :close="model.close" />
      <div v-else-if="model.editor?.type === 'history'" class="modal-body">
        <ChatHistoryDialog v-bind="model.editor.props" />
      </div>
      <div v-else-if="model.editor?.type === 'botTemplates'" class="modal-body">
        <BotTemplates :model="model.editor.gallery" @pick="model.close" />
      </div>
      <PreviewDialog v-else-if="model.editor?.type === 'preview'" :model="model.editor" :close="model.close" :closing="state.closing" />
      <component v-else-if="model.editor" :is="editors[model.editor.type]" :model="model.editor" :close="model.close" />
      <template v-else>
        <div class="modal-body">
          <form v-if="model.prompt" :id="model.prompt.id + '-form'" class="field" @submit.prevent="model.prompt.submit(state.draft.trim())">
            <label :for="model.prompt.id">{{ model.prompt.label }}</label>
            <input :id="model.prompt.id" v-model="state.draft" class="input mono">
          </form>
          <p v-else-if="model.confirmation">{{ model.confirmation.text }}</p>
        </div>
        <footer v-if="model.confirmation || model.prompt" class="modal-foot">
          <button type="button" class="btn" @click="model.close">{{ model.cancelLabel }}</button>
          <button v-if="model.confirmation?.alt" type="button" class="btn" @click="model.confirmation.alt.run">{{ model.confirmation.alt.label }}</button>
          <button v-if="model.prompt" type="submit" class="btn primary" :form="model.prompt.id + '-form'">{{ model.prompt.labelOK }}</button>
          <button v-else type="button" class="btn" :class="model.confirmation.danger ? 'danger' : 'primary'"
            @click="model.confirmation.accept">{{ model.confirmation.labelOK }}</button>
        </footer>
      </template>
    </div>
  </div>
</template>
