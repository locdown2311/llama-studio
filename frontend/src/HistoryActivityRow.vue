<script setup>
defineProps({ row: Object, jumpTo: Function });
</script>

<template>
  <button v-if="row.kind === 'user'" type="button" class="act-user" @click="jumpTo(row.start)">
    <span class="act-time">{{ row.time }}<span v-if="row.duration" class="act-dur"> · {{ row.duration }}</span></span>
    <span class="act-u">{{ row.text }}</span>
  </button>
  <component :is="row.kind === 'live' ? 'div' : 'button'" v-else class="act-row"
    :class="row.classes" :title="row.title" :type="row.kind === 'live' ? undefined : 'button'"
    @click="row.kind === 'live' || jumpTo(row.start, row.toolId)">
    <span class="act-ico" aria-hidden="true" v-html="row.icon"></span>
    <span class="act-main">
      <span class="act-name">{{ row.name }}</span>
      <span v-if="row.text" class="act-sub" :class="{ wrap: row.wrap }">{{ row.text }}</span>
      <span v-if="row.why" class="act-why">{{ row.why }}</span>
      <span v-if="row.badges?.length" class="act-badges">
        <span v-for="badge in row.badges" :key="badge.id" class="act-badge" :class="badge.classes" :title="badge.title">
          <span v-if="badge.icon" class="tw:contents" aria-hidden="true" v-html="badge.icon"></span>{{ badge.text }}
        </span>
      </span>
      <span v-if="row.error" class="act-err">{{ row.error }}</span>
      <span v-if="row.subs" class="act-subs">
        <span v-for="(sub, index) in row.subs.items" :key="index" class="act-subs-i" :class="`s-${sub.status}`">{{ sub.name }}</span>
        <span v-if="row.subs.more" class="act-subs-i">+{{ row.subs.more }}</span>
        <span class="act-subs-i s-done">{{ row.subs.done }}/{{ row.subs.total }}</span>
      </span>
    </span>
    <span v-if="row.status !== undefined" class="act-st">{{ row.status }}</span>
  </component>
</template>
