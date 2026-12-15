<script setup>
import SubagentList from './SubagentList.vue';
import StepPerf from './StepPerf.vue';
import ToolImage from './ToolImage.vue';

// Uma seção do corpo do cartão: título (com o tamanho à direita, se grande) e o conteúdo, conforme o tipo:
// código, markdown, diff, pares chave/valor, texto puro, passos, subagentes ou imagens.
defineProps({ sec: { type: Object, required: true }, icons: { type: Object, required: true } });
</script>

<template>
  <div class="tool-sec" :class="sec.cls">
    <div class="tool-sec-label">
      <span v-if="sec.spin" class="tw:contents" v-html="icons.loader"></span>{{ sec.label }}
      <span v-if="sec.size" class="tw:ml-auto tw:font-normal">{{ sec.size }}</span>
    </div>
    <div v-if="sec.code" v-html="sec.code"></div>
    <div v-else-if="sec.md" class="md" :class="{ report: sec.report }" v-html="sec.md"></div>
    <div v-else-if="sec.diff" class="diff">
      <div v-for="(l, i) in sec.diff" :key="i" :class="l.t">{{ l.text }}</div>
    </div>
    <dl v-else-if="sec.kv" class="kv">
      <template v-for="[k, v] in sec.kv" :key="k"><dt>{{ k }}</dt><dd>{{ v }}</dd></template>
    </dl>
    <pre v-else-if="sec.pre != null" :class="sec.term ? 'term' : 'result-text'">{{ sec.pre }}</pre>
    <div v-else-if="sec.steps" class="substeps">
      <div v-for="(st, i) in sec.steps" :key="i" class="substep" :class="'s-' + st.status">
        <span v-html="st.icon"></span><span class="ss-name">{{ st.name }}</span><span class="ss-sub">{{ st.summary }}</span>
      </div>
    </div>
    <SubagentList v-else-if="sec.agents" :agents="sec.agents" :icons="icons" />
    <StepPerf v-else-if="sec.perf" :perf="sec.perf" />
    <template v-else-if="sec.images">
      <ToolImage v-for="(im, i) in sec.images" :key="typeof im === 'string' ? i + ':' + im.length : im.path" :image="im" :alt="sec.imageAlt" @open="sec.openImage" />
    </template>
  </div>
</template>
