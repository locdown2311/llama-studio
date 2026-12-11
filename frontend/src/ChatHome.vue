<script setup>
import { computed, ref } from 'vue';
import ComposerMenu from './ComposerMenu.vue';
import MenuSlider from './menu/MenuSlider.vue';

const props = defineProps({
  state: { type: Object, required: true },
  icons: { type: Object, required: true },
  labels: { type: Object, required: true },
  actions: { type: Object, required: true },
  reasoning: { type: Object, required: true },
});

const strip = ref(null);
const selection = ref(null);
const selected = computed(() => props.state.data?.categories.find(({ icon }) => icon === selection.value));

// Em telas estreitas, desfocar o editor antes do click compacta a caixa e desloca o botão tocado.
function holdEditor(event) {
  if (props.actions.editing()) event.preventDefault();
}

function focusButton(event) {
  if (props.actions.editing()) event.currentTarget.focus({ preventScroll: true });
}

function openWorkspace(event) {
  focusButton(event);
  props.actions.toggleWorkspace();
}

function choose(category, event) {
  focusButton(event);
  if (!category.examples) { props.actions.openBots(); return; }
  selection.value = selection.value === category.icon ? null : category.icon;
}

function scroll(direction) {
  strip.value?.scrollBy({ left: direction * 240, behavior: props.actions.scrollMotion() });
}
</script>

<template>
  <template v-if="state.data">
    <div class="home-chips tw:flex tw:flex-wrap tw:items-center">
      <div class="pick-wrap">
        <button id="home-ws-btn" type="button" class="home-chip" :title="state.data.path"
          :aria-expanded="!!state.menu" aria-controls="pop-ws-home" @pointerdown="holdEditor" @click="openWorkspace">
          <span class="tw:contents" aria-hidden="true" v-html="icons.folder"></span><span>{{ state.data.folder }}</span>
        </button>
        <ComposerMenu id="pop-ws-home" :icons="icons" :menu="state.menu" down @close="actions.closeMenu" />
      </div>
      <span class="home-chip static" :title="state.data.locationTitle">
        <span class="tw:contents" aria-hidden="true" v-html="icons[state.data.locationIcon]"></span><span>{{ state.data.location }}</span>
      </span>
      <details class="home-reasoning">
        <summary class="home-chip" :title="reasoning.label" @pointerdown="holdEditor">
          <span class="tw:contents" aria-hidden="true" v-html="icons.brain"></span>
          <span>{{ reasoning.options[reasoning.value] }}</span>
          <span class="tw:contents" aria-hidden="true" v-html="icons.down"></span>
        </summary>
        <MenuSlider :block="reasoning" />
      </details>
    </div>
    <div class="home-cats-row tw:flex tw:items-center">
      <button type="button" class="home-arrow" :aria-label="labels.back" @click="scroll(-1)" v-html="icons.chev"></button>
      <div ref="strip" class="home-cats tw:flex tw:min-w-0 tw:flex-1 tw:overflow-x-auto" role="group" :aria-label="labels.categories">
        <button v-for="category in state.data.categories" :key="category.icon" type="button" class="home-cat"
          :class="{ on: selection === category.icon }" :aria-pressed="category.examples ? selection === category.icon : undefined"
          @pointerdown="holdEditor" @click="choose(category, $event)">
          <span class="tw:contents" aria-hidden="true" v-html="icons[category.icon] || icons.sparkles"></span><span>{{ category.name }}</span>
        </button>
      </div>
      <button type="button" class="home-arrow right" :aria-label="labels.more" @click="scroll(1)" v-html="icons.chev"></button>
    </div>
    <div v-if="selected?.examples" :key="selected.icon" class="home-examples tw:flex tw:flex-col">
      <button v-for="example in selected.examples" :key="example" type="button" class="home-example"
        @pointerdown="holdEditor" @click="actions.use(example)">
        <span class="tw:contents" aria-hidden="true" v-html="icons.chev"></span><span>{{ example }}</span>
      </button>
    </div>
  </template>
</template>
