<script setup>
import { computed, ref, watch } from 'vue';
import PageHeader from './PageHeader.vue';
import { useBusyAction } from './messages/useBusyAction.js';

const props = defineProps({ state: Object, labels: Object, icons: Object, providers: Object, actions: Object });
const token = ref('');
const changing = ref(false);
const dragging = ref(false);
const provider = computed(() => props.providers[props.state.provider]);
const hasToken = computed(() => props.state.tokens[props.state.provider] === true);
const { busy, act } = useBusyAction();

watch(() => props.state.provider, () => { token.value = ''; changing.value = false; });

async function saveToken() {
  const id = props.state.provider;
  if (await props.actions.saveToken(id, token.value) && id === props.state.provider) {
    token.value = '';
    changing.value = false;
  }
}

function leave(event) {
  if (!event.currentTarget.contains(event.relatedTarget)) dragging.value = false;
}
</script>

<template>
  <PageHeader :title="labels.title" :lead="labels.lead" />
  <div class="pub-provedor">
    <label for="pub-provedor">{{ labels.provider }}</label>
    <select id="pub-provedor" v-model="state.provider" class="input" :disabled="state.busy || busy.has('token')">
      <option v-for="(provider, id) in providers" :key="id" :value="id">{{ provider.name }}</option>
    </select>
    <span class="muted small">{{ labels.gitlabLimit }}</span>
  </div>
  <section class="pub-token">
    <b>{{ provider.tokenTitle }}</b><span class="muted">{{ hasToken ? provider.saved : provider.missing }}</span>
    <form v-if="!hasToken || changing" class="pub-token-form" @submit.prevent="act('token', saveToken)">
      <input v-model="token" class="input" type="password" autocomplete="off" :placeholder="labels.token"
        :aria-label="labels.token" :disabled="busy.has('token')">
      <button type="submit" class="btn sm" :disabled="busy.has('token')">{{ labels.saveToken }}</button>
    </form>
    <button v-else type="button" class="btn sm" @click="changing = true">{{ labels.changeToken }}</button>
    <p class="muted small">{{ provider.help }}<a :href="provider.link" target="_blank" rel="noreferrer">{{ provider.linkLabel }}</a>{{ labels.storage }}</p>
  </section>
  <div id="pub-drop" class="pub-drop" :class="{ over: dragging }" @dragover.prevent="dragging = !state.busy"
    @dragleave="leave" @drop.prevent="dragging = false; actions.drop($event.dataTransfer)">
    <span class="pub-drop-ico" aria-hidden="true" v-html="icons.git"></span>
    <b>{{ labels.drop }}</b><span class="muted">{{ labels.paste }}</span>
  </div>
  <form class="pub-path" @submit.prevent="actions.analyze">
    <input id="pub-path" v-model="state.path" type="text" class="input" :aria-label="labels.path"
      placeholder="C:\caminho\da\pasta" autocomplete="off" :disabled="state.busy">
    <button type="button" class="btn" :disabled="state.busy || busy.has('folder')" @click="act('folder', actions.chooseFolder)">{{ labels.choose }}</button>
    <button id="pub-analisar" type="submit" class="btn" :disabled="state.busy">{{ labels.analyze }}</button>
  </form>
  <div v-if="state.choices.length" id="pub-escolhas">
    <div class="pub-escolhas-titulo">{{ labels.choices }}</div>
    <button v-for="path in state.choices" :key="path" type="button" class="pub-escolha" :disabled="state.busy"
      @click="state.path = path; actions.analyze()">{{ path }}</button>
  </div>
  <div v-if="state.analysis" class="pub-resumo" aria-live="polite">
    <div><b>{{ state.analysis.name }}</b> · {{ state.analysis.size }}</div>
    <div v-if="state.analysis.ignored" class="muted small">{{ state.analysis.ignored }}</div>
    <div v-if="state.analysis.large.length" :class="state.analysis.lfs ? 'pub-ok' : 'pub-warn'">
      <div><b>{{ state.analysis.lfs ? labels.largeWithLfs : provider.largeWithoutLfs }}</b>
        <ul><li v-for="file in state.analysis.large" :key="file">{{ file }}</li></ul>
        <div v-if="state.analysis.more" class="muted small">{{ state.analysis.more }}</div>
      </div>
    </div>
    <div v-if="state.analysis.remote" class="muted small">{{ state.analysis.remote }}</div>
    <div v-if="!state.analysis.hasFiles" class="pub-warn">{{ labels.noFiles }}</div>
  </div>
  <form v-if="state.analysis?.hasFiles" id="pub-form" @submit.prevent="actions.publish">
    <div class="pub-field">
      <label for="pub-nome">{{ labels.repo }}</label>
      <input id="pub-nome" v-model="state.repoName" type="text" class="input" autocomplete="off" required :disabled="state.busy">
    </div>
    <div class="pub-field">
      <label for="pub-desc">{{ labels.description }}</label>
      <input id="pub-desc" v-model="state.description" type="text" class="input" autocomplete="off" :disabled="state.busy">
    </div>
    <label class="pub-check"><input id="pub-privado" v-model="state.private" type="checkbox" :disabled="state.busy"><span>{{ labels.private }}</span></label>
    <label v-if="state.analysis.lfs" class="pub-check" id="pub-lfs-row">
      <input id="pub-lfs" v-model="state.lfs" type="checkbox" :disabled="state.busy"><span>{{ labels.lfs }}</span>
    </label>
    <button id="pub-publicar" type="submit" class="btn primary"
      :disabled="state.busy || state.analyzedPath !== state.path.trim()">{{ provider.publish }}</button>
  </form>
  <div v-if="state.steps" id="pub-passos" class="pub-steps" aria-live="polite">
    <div v-for="[id, label] in [...labels.steps, ['enviar', provider.send]]" :key="id" class="pub-step" :class="state.steps[id]">
      <span class="pub-step-ico" aria-hidden="true" v-html="icons[state.steps[id]] || icons.wait"></span><span>{{ label }}</span>
      <span v-if="state.steps[id]" class="tw:sr-only">{{ labels.status[state.steps[id]] }}</span>
    </div>
  </div>
  <div v-if="state.result" id="pub-resultado" class="pub-ok" role="status">
    <span aria-hidden="true" v-html="icons.ok"></span>
    <div><b>{{ state.result.label }}</b><div><a :href="state.result.url" target="_blank" rel="noreferrer">{{ state.result.url }}</a></div></div>
  </div>
</template>
