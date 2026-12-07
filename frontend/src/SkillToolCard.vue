<script setup>
import { computed, nextTick, ref } from 'vue';

const props = defineProps({ tool: Object, model: Object, busy: Boolean });
const emit = defineEmits(['remove', 'test']);
const command = ref(null);
const parameters = ref(null);
const code = ref(null);
const tokens = computed(() => [...new Set(['skill_dir', 'ws', 'args_file', ...props.tool.params.map((param) => param.name).filter(Boolean)])]);

function setKind(event) { props.model.changeKind(props.tool, event.target.value); }

function setCommand(value) { props.tool.command = value; props.tool.auto = false; }

async function insert(token) {
  const start = command.value.selectionStart ?? props.tool.command.length;
  const end = command.value.selectionEnd ?? start;
  const text = `{${token}}`;
  setCommand(props.tool.command.slice(0, start) + text + props.tool.command.slice(end));
  await nextTick();
  command.value?.focus();
  command.value?.setSelectionRange(start + text.length, start + text.length);
}

async function addParameter() {
  props.tool.params.push(props.model.parameter(''));
  await nextTick();
  parameters.value?.querySelector('.sp-row:nth-last-child(2) input')?.focus();
}

function indent(event) {
  if (event.key !== 'Tab' || event.shiftKey) return;
  event.preventDefault();
  code.value.setRangeText('    ', code.value.selectionStart, code.value.selectionEnd, 'end');
  props.tool.code = code.value.value;
}
</script>

<template>
  <div class="stools-card">
    <div class="stools-top">
      <input class="input mono" :aria-label="model.labels.toolName" :placeholder="model.labels.toolPlaceholder" :value="tool.name"
        @input="tool.name = $event.target.value; model.sync(tool)">
      <select class="input" :value="tool.kind" :aria-label="model.labels.kind" @change="setKind">
        <option v-for="[value, label] in model.kinds" :key="value" :value="value">{{ label }}</option>
      </select>
      <label class="stools-ro" :title="model.labels.readOnlyHint"><input v-model="tool.ro" type="checkbox">{{ model.labels.readOnly }}</label>
      <button class="icon-btn sm" type="button" :disabled="busy" :title="model.labels.removeTool" :aria-label="model.labels.removeTool" @click="$emit('remove')" v-html="model.icons.remove"></button>
    </div>
    <input v-model="tool.desc" class="input" :placeholder="model.labels.description" :aria-label="model.labels.description">
    <div class="stools-sub">{{ model.labels.params }}</div>
    <div ref="parameters" class="stools-params">
      <div v-if="tool.params.length" class="sp-row sp-head small muted" aria-hidden="true"><span>{{ model.labels.param }}</span><span>{{ model.labels.type }}</span><span>{{ model.labels.paramDesc }}</span><span>{{ model.labels.requiredShort }}</span><span></span></div>
      <div v-for="param in tool.params" :key="param.id" class="sp-row">
        <input class="input mono" :aria-label="model.labels.param" placeholder="entrada" :value="param.name"
          @input="param.name = $event.target.value.replace(/[^\w-]/g, ''); $event.target.value = param.name">
        <select v-model="param.type" class="input" :aria-label="model.labels.type">
          <option v-for="[value, label] in model.paramTypes" :key="value" :value="value">{{ label }}</option>
        </select>
        <input v-model="param.desc" class="input" :aria-label="model.labels.paramDesc" :placeholder="model.labels.paramPlaceholder">
        <label class="sp-req"><input v-model="param.req" type="checkbox" :aria-label="model.labels.required"></label>
        <button class="icon-btn sm" type="button" :disabled="busy" :aria-label="model.labels.removeParam" :title="model.labels.removeParam"
          @click="tool.params = tool.params.filter((item) => item.id !== param.id)" v-html="model.icons.x"></button>
      </div>
      <button class="link small" type="button" @click="addParameter">+ {{ model.labels.param }}</button>
    </div>
    <div v-if="tool.kind !== 'cmd'" class="stools-script">
      <div class="stools-sub"><span>{{ model.labels.script }} <code class="small">{{ model.path(tool) }}</code></span><span class="spacer"></span>
        <button class="link small" type="button" :title="model.labels.generateHint" @click="model.generate(tool)">{{ model.labels.generate }}</button>
      </div>
      <textarea ref="code" v-model="tool.code" class="textarea mono stools-code" rows="12" spellcheck="false" :aria-label="model.labels.script" @keydown="indent"></textarea>
    </div>
    <div class="stools-sub">{{ model.labels.command }}<small v-if="tool.auto" class="muted"> · {{ model.labels.automatic }}</small></div>
    <input ref="command" class="input mono" :value="tool.command" :aria-label="model.labels.command" :placeholder="tool.kind === 'cmd' ? model.labels.commandExample : ''"
      @input="setCommand($event.target.value)" @change="model.detect(tool)">
    <div class="stools-chips">
      <small class="muted">{{ model.labels.insert }}</small>
      <button v-for="token in tokens" :key="token" class="chip" type="button" :title="model.hint(token)" @click="insert(token)">{{ '{' + token + '}' }}</button>
      <button v-if="tool.kind !== 'cmd' && !tool.auto" class="link small" type="button" @click="tool.auto = true; model.sync(tool)">{{ model.labels.reset }}</button>
    </div>
    <div class="stools-adv"><label class="small">{{ model.labels.timeout }}<input class="input" placeholder="120" inputmode="numeric" :value="tool.timeout"
      @input="tool.timeout = $event.target.value.replace(/\D/g, ''); $event.target.value = tool.timeout"></label></div>
    <details class="stools-test" :open="tool.open" @toggle="tool.open = $event.currentTarget.open">
      <summary><span class="tw:contents" v-html="model.icons.play"></span>{{ model.labels.test }}</summary>
      <div class="stools-test-in">
        <label v-for="param in tool.params.filter((item) => item.name)" :key="param.id" class="small"><span class="mono">{{ param.name }}</span>
          <input v-model="tool.test[param.name]" class="input" :placeholder="param.name"></label>
      </div>
      <div class="stools-test-act">
        <button class="btn sm" type="button" :disabled="busy" @click="$emit('test')">{{ model.labels.saveTest }}</button>
        <small class="muted">{{ model.labels.testHint }}</small>
      </div>
      <pre v-if="tool.out" class="stools-out" :class="{ err: tool.out.err }" role="status">{{ tool.out.text }}</pre>
    </details>
  </div>
</template>
