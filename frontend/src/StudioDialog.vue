<script setup>
import LegacyContent from './LegacyContent.vue';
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
import ModelStatsDialog from './ModelStatsDialog.vue';

defineProps({ model: { type: Object, required: true }, state: { type: Object, required: true } });
const editors = {
  persona: PersonaEditor, captions: CaptionEditor, post: PostEditor, schedule: ScheduleEditor,
  packages: SandboxPackages, form: DialogForm, list: DialogList, project: ProjectEditor, manual: ProjectManual,
  model: ModelProfileEditor, skill: SkillEditor, robot: RobotEditor, email: RobotEmailAccounts, telegram: RobotTelegram,
  path: PathPicker, gitCommit: GitCommitEditor, share: SharePackage, utilityReport: UtilityReport,
  modelCatalog: ModelCatalog, modelBenchmark: ModelBenchmark, serverUpdate: ServerUpdate,
  pluginCatalog: PluginCatalog, pluginPermissions: PluginPermissions,
  coordinationTask: CoordinationTaskDialog, coordinationChanges: CoordinationChanges,
  folderMap: FolderMapDialog, signatureEditor: SignatureEditor, signatureList: SignatureList, modelStats: ModelStatsDialog,
};
</script>

<template>
  <div class="modal-back" :class="{ closing: state.closing }" @mousedown.self="model.close">
    <div class="modal" :class="{ wide: model.wide }" role="dialog" tabindex="-1" aria-modal="true" :aria-label="model.title">
      <slot v-if="model.custom"></slot>
      <template v-else>
        <header class="modal-head">
          <h3>{{ model.title }}</h3>
          <button type="button" class="icon-btn" :aria-label="model.closeLabel" @click="model.close" v-html="model.closeIcon"></button>
        </header>
        <component v-if="model.editor" :is="editors[model.editor.type]" :model="model.editor" :close="model.close" />
        <div v-else class="modal-body tw:min-h-0">
          <form v-if="model.prompt" :id="model.prompt.id + '-form'" class="field" @submit.prevent="model.prompt.submit(state.draft.trim())">
            <label :for="model.prompt.id">{{ model.prompt.label }}</label>
            <input :id="model.prompt.id" v-model="state.draft" class="input mono">
          </form>
          <p v-else-if="model.confirmation">{{ model.confirmation.text }}</p>
          <slot v-else></slot>
        </div>
        <footer v-if="!model.editor && (model.foot || model.confirmation || model.prompt)" class="modal-foot tw:shrink-0">
          <template v-if="model.confirmation || model.prompt">
            <button type="button" class="btn" @click="model.close">{{ model.cancelLabel }}</button>
            <button v-if="model.prompt" type="submit" class="btn primary" :form="model.prompt.id + '-form'">{{ model.prompt.labelOK }}</button>
            <button v-else type="button" class="btn" :class="model.confirmation.danger ? 'danger' : 'primary'"
              @click="model.confirmation.accept">{{ model.confirmation.labelOK }}</button>
          </template>
          <LegacyContent v-else :nodes="model.foot" />
        </footer>
      </template>
    </div>
  </div>
</template>
