<script setup>
import { onMounted, ref } from 'vue';

const props = defineProps({ draft: Object, model: Object });
const accounts = ref([]);

async function refresh() {
  accounts.value = await props.model.accounts();
  if (accounts.value.length && !accounts.value.some((entry) => entry.id === props.draft.account)) props.draft.account = accounts.value[0].id;
}

function toggleDay(day) {
  const days = props.draft.days;
  props.draft.days = days.includes(day) ? days.filter((value) => value !== day) : [...days, day];
}

function changeCheck(check, type) {
  check.type = type;
  const limit = props.model.checkTypes.find((entry) => entry.id === type)?.limit;
  if (limit == null) delete check.limit;
  else check.limit = limit;
}

onMounted(refresh);
</script>

<template>
  <div class="field">
    <div class="when-cards" role="group" :aria-label="model.labels.when">
      <button v-for="entry in model.kinds" :key="entry.id" type="button" class="when-card" :class="{ on: draft.kind === entry.id }" :aria-pressed="draft.kind === entry.id" @click="draft.kind = entry.id">
        <span class="wc-ico" v-html="entry.icon"></span><b>{{ entry.label }}</b><span class="wc-sub">{{ entry.hint }}</span>
      </button>
    </div>
    <div class="sched-when">
      <div v-if="draft.kind === 'weekly'" class="sched-days">
        <button v-for="(day, index) in model.days" :key="index" class="chip" type="button" :class="{ on: draft.days.includes(index) }" :aria-pressed="draft.days.includes(index)" @click="toggleDay(index)">{{ day }}</button>
      </div>
      <label v-if="['daily', 'weekly'].includes(draft.kind)" class="inline">{{ model.labels.at }} <input v-model="draft.time" class="input tw:max-w-[120px]" type="time"></label>
      <label v-else-if="['hours', 'minutes'].includes(draft.kind)" class="inline">{{ model.labels.every }} <input v-model="draft.every" class="input tw:max-w-[90px]" type="number" min="1" :max="draft.kind === 'minutes' ? 1440 : 720"> {{ draft.kind === 'minutes' ? model.labels.minutes : model.labels.hours }}</label>
      <template v-else-if="draft.kind === 'email'">
        <div v-if="!accounts.length" class="inline"><span class="muted">{{ model.labels.noAccount }}</span><button type="button" class="btn sm" @click="model.editAccounts(refresh)">{{ model.labels.addAccount }}</button></div>
        <template v-else>
          <label class="inline">{{ model.labels.account }} <select v-model="draft.account" class="input"><option v-for="account in accounts" :key="account.id" :value="account.id">{{ account.address }}</option></select></label>
          <input v-model="draft.filter" class="input" :placeholder="model.labels.filter" :aria-label="model.labels.filter">
          <label class="inline">{{ model.labels.checkEvery }} <input v-model="draft.minutes" class="input tw:max-w-[80px]" type="number" min="1" max="60"> {{ model.labels.minutes }}</label>
          <small class="muted">{{ model.labels.emailHint }}</small>
        </template>
      </template>
      <template v-else-if="draft.kind === 'watch'">
        <div class="watch-list">
          <div v-for="check in draft.checks" :key="check.id" class="watch-row">
            <select class="input" :value="check.type" :aria-label="model.labels.condition" @change="changeCheck(check, $event.target.value)"><option v-for="entry in model.checkTypes" :key="entry.id" :value="entry.id">{{ entry.label }}</option></select>
            <template v-for="entry in model.checkTypes.filter((value) => value.id === check.type)" :key="entry.id">
              <input v-if="entry.target" v-model="check.target" class="input" :aria-label="entry.target" :placeholder="entry.target">
              <input v-if="check.type === 'folder'" v-model="check.pattern" class="input" :placeholder="model.labels.pattern" :aria-label="model.labels.pattern">
              <input v-if="entry.limit != null" class="input tw:max-w-[80px]" type="number" min="0" :value="check.limit ?? entry.limit" :aria-label="entry.unit" @input="check.limit = Number($event.target.value)">
              <small v-if="entry.limit != null" class="muted">{{ entry.unit }}</small>
            </template>
            <button type="button" class="icon-btn sm" :aria-label="model.labels.remove" :title="model.labels.remove" @click="draft.checks = draft.checks.filter((entry) => entry.id !== check.id)" v-html="model.icons.remove"></button>
          </div>
          <button type="button" class="btn sm" @click="draft.checks.push(model.newCheck())">{{ model.labels.condition }}</button>
          <small class="muted">{{ model.labels.watchHint }}</small>
        </div>
      </template>
      <template v-else-if="draft.kind === 'taskdone'">
        <label class="inline">{{ model.labels.project }} <select v-model="draft.project" class="input"><option v-for="[id, label] in model.projects" :key="id" :value="id">{{ label }}</option></select></label>
        <small class="muted">{{ model.labels.taskHint }}</small>
      </template>
      <template v-else-if="draft.kind === 'boot'">
        <label class="kb-on"><input v-model="draft.bootDaily" type="checkbox"><span>{{ model.labels.bootDaily }}</span></label>
        <small class="muted">{{ model.labels.bootHint }}</small>
      </template>
    </div>
    <small>{{ model.labels.hint }}</small>
  </div>
</template>
