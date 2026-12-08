<script setup>
import { computed } from 'vue';

// Progresso do plano (todo_write): anel com o andamento, a lista (abre e fecha) e, quando o modelo espera
// aprovação, "Seguir com este plano?".
const props = defineProps({
  plan: { type: Object, required: true },
  labels: { type: Object, required: true },
  icons: { type: Object, required: true },
  actions: { type: Object, required: true },
});
const C = 2 * Math.PI * 6;
const dash = computed(() => `${(props.plan.done / props.plan.total * C).toFixed(2)} ${C.toFixed(2)}`);
</script>

<template>
  <div id="todos" class="todos">
    <button type="button" class="td-head" :class="{ ask: plan.ask }" :aria-expanded="plan.open" aria-controls="todos-list"
      @click="actions.planToggle(plan.conversationId, !plan.open)">
      <span class="td-ring" aria-hidden="true">
        <svg viewBox="0 0 16 16" width="16" height="16">
          <circle cx="8" cy="8" r="6" fill="none" stroke="var(--line-2)" stroke-width="2.2" />
          <circle cx="8" cy="8" r="6" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round"
            :stroke-dasharray="dash" transform="rotate(-90 8 8)" class="tw:transition-[stroke-dasharray] tw:duration-300 tw:motion-reduce:transition-none" />
        </svg>
      </span>
      <span class="td-title">{{ labels.progress }}<span v-if="plan.ask" class="tw:font-normal tw:text-(--accent)"> · {{ labels.waiting }}</span></span>
      <span class="td-now">{{ plan.now }}</span>
      <span class="td-count">{{ plan.done }}/{{ plan.total }}</span>
      <span class="tw:grid tw:transition-transform tw:duration-150 tw:motion-reduce:transition-none" :class="{ 'tw:rotate-90': plan.open }"
        aria-hidden="true" v-html="icons.chev"></span>
    </button>
    <Transition enter-from-class="tw:opacity-0 tw:-translate-y-1" leave-to-class="tw:opacity-0"
      enter-active-class="tw:transition tw:duration-150 tw:motion-reduce:transition-none" leave-active-class="tw:transition tw:duration-100 tw:motion-reduce:transition-none">
      <div v-if="plan.open">
        <ol id="todos-list" class="td-list">
          <li v-for="(t, i) in plan.items" :key="t.key" class="td" :class="t.status">
            <span v-if="t.status === 'done'" class="td-box" v-html="icons.check"></span>
            <span v-else class="td-box">{{ i + 1 }}</span>
            <span class="td-text">{{ t.text }}</span>
          </li>
        </ol>
        <div v-if="plan.ask" class="td-ask">
          <span>{{ labels.proceed }}</span>
          <button type="button" class="btn ghost sm" @click="actions.planAdjust(plan.conversationId)">{{ labels.adjust }}</button>
          <button type="button" class="btn primary sm" @click="actions.planContinue(plan.conversationId)"><span class="tw:contents" aria-hidden="true" v-html="icons.check"></span>{{ labels.continue }}</button>
        </div>
        <div v-else-if="plan.canClear" class="td-foot">
          <button type="button" class="btn ghost sm" @click="actions.planClear(plan.conversationId)">{{ labels.clearPlan }}</button>
        </div>
      </div>
    </Transition>
  </div>
</template>
