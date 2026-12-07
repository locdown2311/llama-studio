<script setup>
defineProps({ notifications: { type: Array, required: true } });
</script>

<template>
  <TransitionGroup leave-active-class="tw:transition-opacity tw:duration-300 tw:motion-reduce:transition-none" leave-to-class="tw:opacity-0">
    <div v-for="item in notifications" :key="item.id" class="toast" :class="item.kind">
      <span :class="item.pending ? 'spin' : 'tw:contents'" aria-hidden="true" v-html="item.icon"></span>
      <span>{{ item.message }}</span>
    </div>
  </TransitionGroup>
</template>
