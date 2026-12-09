<script setup>
import { computed, onMounted, ref } from 'vue';

const props = defineProps({ draft: Object, model: Object });
const catalog = ref(null);
const chosen = computed(() => [...props.draft.groups, 'bot']);
const rules = computed(() => props.model.ruleGroups.filter(([id]) => props.draft.groups.includes(id) || (id === 'email' && props.draft.schedule.kind === 'email')));
onMounted(async () => { catalog.value = await props.model.tools(); });

function addNext() {
  const candidate = props.model.others.find(({ id }) => !props.draft.nexts.some((entry) => entry.bot === id));
  if (candidate) props.draft.nexts.push(props.model.newNext(candidate));
}
</script>

<template>
  <details class="bot-adv">
    <summary>{{ model.labels.more }} <span class="muted">· {{ model.labels.moreHint }}</span></summary>
    <div class="field">
      <label>{{ model.labels.tools }}</label>
      <div class="bot-tools-hint">
        <small v-if="!catalog" class="muted">{{ model.labels.loading }}</small>
        <div v-for="key in catalog ? chosen : []" :key="key" class="bot-tools-group">
          <div class="bot-tools-name">{{ model.groupLabels[key] || key }}</div>
          <div v-for="entry in catalog[key]" :key="entry.name" class="bot-tools-item"><code>{{ entry.name }}</code> — {{ entry.desc }}</div>
          <small v-if="!catalog[key]?.length" class="muted">{{ key === 'email' ? model.labels.toolEmail : model.labels.noTools }}</small>
        </div>
      </div>
    </div>
    <div class="field">
      <label>{{ model.labels.observe }}</label>
      <label class="kb-on"><input v-model="draft.observe" type="checkbox"><span>{{ model.labels.observeToggle }}</span></label>
      <div v-if="draft.observe" class="bot-checks col">
        <label class="kb-on"><input v-model="draft.learnAfterTask" type="checkbox">{{ model.labels.learn }}</label>
        <div class="inline"><label class="kb-on"><input v-model="draft.brief" type="checkbox">{{ model.labels.brief }}</label><input v-model="draft.briefTime" class="input tw:max-w-[120px]" type="time" :aria-label="model.labels.brief"></div>
        <label class="kb-on"><input v-model="draft.tidy" type="checkbox">{{ model.labels.tidy }}</label>
      </div>
      <small>{{ model.labels.observeHint }}</small>
    </div>
    <div class="field">
      <label>{{ model.labels.connectors }}</label>
      <div v-if="model.connectors.length" class="bot-checks"><label v-for="entry in model.connectors" :key="entry.id" class="kb-on"><input v-model="draft.mcp" type="checkbox" :value="entry.id"><span>{{ entry.label }}</span></label></div>
      <small v-else>{{ model.labels.noConnectors }}</small>
    </div>
    <div class="field"><label>{{ model.labels.approval }}</label><div class="bot-checks" role="radiogroup" :aria-label="model.labels.approval">
      <label v-for="[id, label, hint] in model.approvals" :key="id" class="kb-on" :title="hint"><input v-model="draft.approve" type="radio" :value="id"><span>{{ label }}</span></label>
    </div></div>
    <div class="field"><label>{{ model.labels.rules }}</label>
      <div v-for="[key, label] in rules" :key="key" class="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
        <span>{{ label }}</span><div class="seg sm" role="group" :aria-label="label">
          <button v-for="[value, title] in model.ruleModes" :key="value" type="button" :class="{ on: (draft.rules[key] || '') === value }"
            :aria-pressed="(draft.rules[key] || '') === value" @click="draft.rules[key] = value">{{ title }}</button>
        </div>
      </div>
      <small v-if="!rules.length">{{ model.labels.noRules }}</small><small>{{ model.labels.rulesHint }}</small>
    </div>
    <div class="field"><label>{{ model.labels.notifications }}</label><div class="bot-checks">
      <label class="kb-on"><input v-model="draft.notify" type="checkbox">{{ model.labels.windows }}</label>
      <label class="kb-on"><input v-model="draft.telegram" type="checkbox">{{ model.labels.telegram }}</label>
    </div></div>
    <div class="field" data-setting="bot-cloud">
      <label>{{ model.labels.cloud }}</label>
      <label class="kb-on"><input v-model="draft.cloud" type="checkbox"><span>{{ model.labels.cloudToggle }}</span></label>
      <small>{{ model.labels.cloudHint }}</small>
    </div>
    <label class="field"><span>{{ model.labels.tag }}</span><input v-model="draft.tgTag" class="input tw:max-w-[220px]" :placeholder="model.labels.tagExample"><small>{{ model.labels.tagHint }}</small></label>
    <div class="field"><label>{{ model.labels.limits }}</label><div class="tw:flex tw:flex-wrap tw:gap-2">
      <label class="inline"><input v-model="draft.perDay" class="input tw:max-w-[100px]" type="number" min="0" max="1000">{{ model.labels.runs }}</label>
      <label class="inline"><input v-model="draft.tokDay" class="input tw:max-w-[130px]" type="number" min="0">{{ model.labels.tokens }}</label>
    </div><small>{{ model.labels.limitsHint }}</small></div>
    <div class="field" data-setting="bot-autonomy">
      <label>{{ model.labels.autonomy }}</label>
      <label class="kb-on"><input v-model="draft.retry" type="checkbox"><span>{{ model.labels.retry }}</span></label>
      <small>{{ model.labels.retryHint }}</small>
      <label class="kb-on"><input v-model="draft.lessons" type="checkbox"><span>{{ model.labels.lessons }}</span></label>
      <small>{{ model.labels.lessonsHint }}</small>
    </div>
    <div class="field"><label>{{ model.labels.next }}</label><div class="bot-nexts">
      <div v-for="entry in draft.nexts" :key="entry.id" class="bot-next-row tw:flex tw:flex-wrap tw:items-center tw:gap-2">
        <select v-model="entry.bot" class="input tw:max-w-[240px]" :aria-label="model.labels.next"><option v-for="bot in model.others" :key="bot.id" :value="bot.id">{{ bot.name }}</option></select>
        <select v-model="entry.when" class="input tw:max-w-[260px]" :aria-label="model.labels.nextWhen"><option v-for="[id, label] in model.nextModes" :key="id" :value="id">{{ label }}</option></select>
        <button class="icon-btn sm" type="button" :aria-label="model.labels.remove" @click="draft.nexts = draft.nexts.filter((item) => item.id !== entry.id)" v-html="model.icons.remove"></button>
      </div>
      <button v-if="model.others.length > draft.nexts.length" type="button" class="btn sm" @click="addNext">{{ draft.nexts.length ? model.labels.addOther : model.labels.addNext }}</button>
      <small v-if="model.hasObserver" class="muted">{{ model.labels.observerNext }}</small>
    </div><small>{{ model.labels.nextHint }}</small></div>
    <label class="kb-on"><input v-model="draft.onlyNews" type="checkbox"><span>{{ model.labels.onlyNews }}</span></label>
    <label class="field"><span>{{ model.labels.model }}</span><select v-model="draft.modelId" class="input"><option v-for="[id, label] in model.models" :key="id" :value="id">{{ label }}</option></select></label>
  </details>
</template>
