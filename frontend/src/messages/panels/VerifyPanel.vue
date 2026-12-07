<script setup>
import { ref, watch } from 'vue';

// Verificação das afirmações da resposta contra as páginas lidas: conferindo, erro ou a lista (com fonte, em
// parte, sem fonte, contradiz) e "Pedir correção". No visual limpo fica uma linha discreta, fechada até clicar.
const props = defineProps({ v: { type: Object, required: true }, icons: { type: Object, required: true } });
const open = ref(!!props.v.result?.open);
watch(() => props.v.result?.open, (o) => { open.value = !!o; });
function toggled(e) {
  open.value = e.target.open;
  props.v.result?.setOpen?.(open.value);
}
</script>

<template>
  <div v-if="v.running" class="verify small muted">
    <span class="tw:contents" v-html="icons.loader"></span>{{ v.running.text }}
    <button type="button" class="link small" @click="v.running.cancel()">{{ v.running.cancelLabel }}</button>
  </div>
  <div v-else-if="v.error" class="verify small muted">
    <span class="tw:contents" v-html="icons.alert"></span>{{ v.error.text }}
    <button v-for="a in v.error.actions" :key="a.label" type="button" class="link small" @click="a.run()">{{ a.label }}</button>
  </div>
  <details v-else class="verify" :class="[v.result.bad ? 'warn' : 'good', { 'v-clean': v.result.clean }]" :open="open" @toggle="toggled">
    <summary v-if="v.result.clean">
      <span class="tw:contents" v-html="icons[v.result.problems ? 'alert' : 'check']"></span>
      <span>{{ v.result.title }}</span><span class="v-sum">{{ v.result.summary }}</span><span class="v-chev" v-html="icons.chev"></span>
    </summary>
    <summary v-else>
      <span class="tw:contents" v-html="icons[v.result.bad ? 'alert' : 'check']"></span><b>{{ v.result.title }}</b><span class="muted"> {{ v.result.summary }}</span>
    </summary>
    <ul class="verify-list">
      <li v-for="(c, i) in v.result.claims" :key="i" :class="'v-' + c.status" :title="c.label">
        <span v-if="v.result.clean" class="v-dot"></span><span v-else class="v-tag">{{ c.label }}</span>
        <span>{{ c.claim }}</span>
        <small v-if="c.note" class="muted"> — {{ c.note }}</small>
        <a v-if="c.source" class="small" :href="c.source" target="_blank" rel="noopener"> ↗</a>
      </li>
    </ul>
    <div class="verify-acts">
      <button v-if="v.result.fix" type="button" :class="v.result.clean ? 'link small' : 'btn sm'" :disabled="v.result.fix.disabled" @click="v.result.fix.run()">{{ v.result.fix.label }}</button>
      <small class="muted">{{ v.result.by }}</small>
      <span class="spacer"></span>
      <button type="button" class="link small" @click="v.result.again.run()">{{ v.result.again.label }}</button>
    </div>
  </details>
</template>
