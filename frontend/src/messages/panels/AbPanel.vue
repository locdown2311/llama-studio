<script setup>
// Comparação de respostas (A: a desta conversa; B: outra API): escrevendo, erro, escolha ou o resultado.
defineProps({ ab: { type: Object, required: true }, icons: { type: Object, required: true } });
</script>

<template>
  <div v-if="ab.done" class="ab-done">
    <span class="tw:contents" v-html="icons.scale"></span><small class="muted">{{ ab.done.text }}</small>
    <button v-for="a in ab.done.actions" :key="a.label" type="button" class="chip" @click="a.run()">{{ a.label }}</button>
  </div>
  <div v-else class="ab-panel">
    <div class="ab-head"><span class="tw:contents" v-html="icons.scale"></span><b>{{ ab.title }}</b><small class="muted">{{ ab.by }}</small></div>
    <div v-if="ab.writing != null" class="ab-b md" v-html="ab.writing"></div>
    <div v-else-if="ab.error" class="small err">{{ ab.error }}</div>
    <template v-else>
      <small v-if="ab.note" class="muted">{{ ab.note }}</small>
      <div class="ab-cols">
        <div class="ab-col"><div class="ab-tag">A</div><div class="md" v-html="ab.a"></div></div>
        <div class="ab-col"><div class="ab-tag b">B</div><div class="md" v-html="ab.b"></div></div>
      </div>
    </template>
    <div class="ab-acts">
      <template v-for="a in ab.actions" :key="a.label">
        <span v-if="a.spacer" class="spacer"></span>
        <button v-else type="button" :class="a.link ? 'link small' : ['btn', 'sm', { primary: a.primary }]" @click="a.run()">{{ a.label }}</button>
      </template>
    </div>
  </div>
</template>
