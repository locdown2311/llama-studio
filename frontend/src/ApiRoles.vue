<script setup>
import { useId } from 'vue';

defineProps({ state: { type: Object, required: true }, labels: Object, icons: Object });
const id = 'api-role-' + useId();
</script>

<template>
  <div class="field">
    <label>{{ labels.roles }}</label>
    <div v-for="role in state.roles" :key="role.id" class="api-role" :class="{ team: !!role.team }">
      <div class="api-role-main"><b :id="`${id}-${role.id}`">{{ role.title }}</b><small class="muted">{{ role.description }}</small></div>
      <div v-if="role.team" class="team">
        <div v-if="!role.team.entries.length" class="muted small">{{ role.team.empty || labels.emptyTeam }}</div>
        <div v-for="(entry, index) in role.team.entries" :key="entry.id" class="team-row">
          <span class="team-n">{{ index + 1 }}</span>
          <div class="team-name"><b>{{ entry.title }}</b><small class="muted">{{ entry.model }}</small></div>
          <label v-if="entry.concurrency" class="team-conc-wrap" :title="labels.concurrency">
            <input class="input mono team-conc" type="number" min="1" max="8" :value="entry.concurrency" :aria-label="labels.concurrency" @change="entry.setConcurrency($event.target)">
            <small class="muted">{{ labels.atOnce }}</small>
          </label>
          <button type="button" class="icon-btn sm" :disabled="index === 0" :title="labels.up" :aria-label="labels.up" @click="entry.move(-1)" v-html="icons.up"></button>
          <button type="button" class="icon-btn sm" :disabled="index === role.team.entries.length - 1" :title="labels.down" :aria-label="labels.down" @click="entry.move(1)" v-html="icons.down"></button>
          <button type="button" class="icon-btn sm" :title="labels.removeTeam" :aria-label="labels.removeTeam" @click="entry.remove" v-html="icons.x"></button>
        </div>
        <select v-if="role.team.options.length" class="select" value="" :aria-label="labels.addTeam" @change="role.team.add($event.target.value)">
          <option value="">{{ labels.addTeam }}</option><option v-for="option in role.team.options" :key="option.id" :value="option.id">{{ option.label }}</option>
        </select>
        <small v-if="role.team.entries.length" class="muted">{{ role.team.capacity }}</small>
      </div>
      <select v-else class="select" :aria-labelledby="`${id}-${role.id}`" :value="role.value" @change="role.save($event.target.value)">
        <option value="">{{ role.emptyLabel || labels.local }}</option><option v-for="option in state.options" :key="option.id" :value="option.id">{{ option.label }}</option>
      </select>
    </div>
    <div v-for="choice in state.choices || []" :key="choice.key" class="api-role" :data-setting="choice.searchKey">
      <div class="api-role-main"><b :id="`${id}-${choice.key}`">{{ choice.title }}</b><small class="muted">{{ choice.description }}</small></div>
      <select class="select" :aria-labelledby="`${id}-${choice.key}`" :value="choice.value" @change="choice.save($event.target.value)">
        <option v-for="option in choice.options" :key="option.id" :value="option.id">{{ option.label }}</option>
      </select>
    </div>
    <label v-for="toggle in state.toggles" :key="toggle.key" class="tcard" :data-setting="toggle.searchKey">
      <span class="tc-main"><span class="tc-title">{{ toggle.title }}</span><span class="tc-desc">{{ toggle.description }}</span></span>
      <span class="switch"><input type="checkbox" :checked="toggle.value" @change="toggle.save($event.target.checked)"><span></span></span>
    </label>
    <small>{{ labels.privacy }}</small>
  </div>
</template>

<style scoped>
@media (max-width: 500px) {
  .team-row { flex-wrap: wrap; }
  .team-name { flex-basis: calc(100% - 32px); }
}
</style>
