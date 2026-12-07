<script setup>
defineProps({ nodes: { type: [Array, Node, String, Number], required: true } });

const vNodes = {
  mounted(element, { value }) { putNodes(element, value); },
  updated(element, { value, oldValue }) { if (value !== oldValue) putNodes(element, value); },
};

function putNodes(element, value) {
  element.replaceChildren(...[value].flat(Infinity).filter((item) => item != null && item !== false));
}
</script>

<template>
  <div class="tw:contents" v-nodes="nodes"></div>
</template>
