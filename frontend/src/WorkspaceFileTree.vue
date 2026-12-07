<script setup>
import { computed } from 'vue';

const props = defineProps({ state: Object, actions: Object, labels: Object });
const rows = computed(() => props.state.tree.map((row) => ({
  ...row,
  busy: props.actions.busyMark(row.item.path, props.state.busyPaths),
  made: props.state.marks.get(row.item.rel),
  madeIn: props.state.markedFolders.has(row.item.rel),
})));
</script>

<template>
  <div v-if="state.treeError || !rows.length" class="tree-empty">{{ state.treeError || labels.emptyTree }}</div>
  <div v-for="row in rows" :key="row.item.path" class="node tw:flex tw:items-center"
    :class="[{ dir: row.item.dir, open: row.open, sel: state.selected === row.item.rel, made: row.made, 'made-in': !row.made && row.madeIn }, row.busy?.kind]"
    :style="{ paddingLeft: `${6 + row.depth * 14}px`, '--d': row.depth, '--c': row.color }"
    :title="row.item.path" :data-rel="row.item.rel" :data-abs="row.item.path" role="button" tabindex="0"
    :aria-expanded="row.item.dir ? row.open : undefined"
    @pointerdown="actions.drag($event, row.item)" @click="actions.openFile(row.item)" @keydown.enter.self="actions.openFile(row.item)"
    @keydown.space.self.prevent="actions.openFile(row.item)" @dblclick="actions.attach(row.item)">
    <span class="tw:contents" aria-hidden="true" v-html="row.chevron"></span>
    <span class="tw:contents" aria-hidden="true" v-html="row.icon"></span>
    <span class="nm">{{ row.item.name }}</span>
    <span v-if="row.made" class="change-badge mk" :class="row.made.kind" role="img" :title="row.made.title" :aria-label="row.made.title">{{ row.made.mark }}</span>
    <span v-if="row.busy?.icon" class="lk" :title="row.busy.title" v-html="row.busy.icon"></span>
    <span v-if="!row.item.dir" class="sz">{{ row.size }}</span>
  </div>
</template>
