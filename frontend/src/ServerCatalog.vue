<script setup>
import ServerActions from './ServerActions.vue';
defineProps({ models: Object, engines: Object, labels: Object, icons: Object, actions: Object });
</script>

<template>
  <h2 class="sec-title">{{ labels.engineTitle }}</h2><p class="lead small">{{ labels.engineLead }}</p>
  <div id="engines" class="engines">
    <p v-if="!engines" class="empty-card">{{ labels.loading }}</p>
    <template v-else>
      <p v-if="engines.error" class="eng-err" role="alert"><span class="tw:contents" aria-hidden="true" v-html="icons.alert"></span>{{ engines.error }}</p>
      <template v-if="engines.items.length">
        <div class="eng-fam"><b>llama.cpp</b><span>{{ labels.official }}</span></div>
        <div class="eng-grid">
          <article v-for="engine in engines.items" :key="engine.id" class="eng" :class="{ on: engine.active, rec: engine.recommended }">
            <div class="eng-top"><b>{{ engine.name }}</b>
              <span v-if="engine.label" class="tag">{{ engine.label }}</span>
              <span v-if="engine.recommended" class="tag ctx">{{ labels.recommended }}</span>
            </div>
            <div class="eng-desc">{{ engine.description }}</div>
            <div class="eng-foot">
              <div v-if="engine.progress" class="eng-prog">
                <div class="dl-bar" role="progressbar" :aria-label="engine.name" :aria-valuenow="Math.round(engine.progress.percent)">
                  <i :style="{ width: engine.progress.percent + '%' }"></i>
                </div>
                <span>{{ engine.progress.text }}</span><ServerActions :actions="engine.actions" />
              </div>
              <span v-else-if="engine.note" :class="engine.active && !engine.missing ? 'tag ok' : 'muted'">{{ engine.note }}</span>
              <ServerActions v-else :actions="engine.actions" />
            </div>
          </article>
        </div>
      </template>
      <div class="eng-cur">
        <span class="tw:contents" aria-hidden="true" v-html="engines.currentIcon"></span>
        <span>{{ engines.currentLabel }}</span><code :title="engines.current">{{ engines.current }}</code>
        <span v-if="engines.gpu" class="muted">{{ engines.gpu }}</span>
      </div>
      <p v-if="engines.unsupported" class="eng-err">{{ labels.unsupported }}</p>
      <div v-if="engines.installed.length" class="eng-inst">
        <span class="muted">{{ labels.installed }}</span>
        <span v-for="engine in engines.installed" :key="engine.id" class="chip">{{ engine.id }}<ServerActions :actions="engine.actions" /></span>
      </div>
    </template>
  </div>

  <h2 class="sec-title">{{ labels.modelTitle }}</h2><p class="lead small">{{ labels.modelLead }}</p>
  <div id="models-list" class="models">
    <article v-for="item in models.items" :key="item.id" class="mdl" :class="item.class">
      <div class="mdl-ico" aria-hidden="true" v-html="item.icon"></div>
      <div class="mdl-main">
        <div class="mdl-name">{{ item.title }}<span v-if="item.active" class="tag ok">{{ item.active }}</span>
          <span v-if="item.repo" class="muted mdl-repo">{{ item.repo }}</span>
        </div>
        <div v-if="item.path" class="mdl-path" :title="item.path">{{ item.path }}</div>
        <div v-if="item.progress != null" class="dl-bar" role="progressbar" :aria-label="item.title" :aria-valuenow="Math.round(item.progress)">
          <i :style="{ width: item.progress + '%' }"></i>
        </div>
        <div class="mdl-meta">{{ item.description }}</div>
      </div>
      <div class="mdl-acts"><ServerActions :actions="item.actions" /></div>
    </article>
    <div class="mdl-adds">
      <button type="button" class="mdl add" @click="actions.search">
        <span class="tw:contents" aria-hidden="true" v-html="icons.download"></span>{{ labels.search }}
      </button>
      <button type="button" class="mdl add" @click="actions.add()">
        <span class="tw:contents" aria-hidden="true" v-html="icons.add"></span>{{ labels.add }}
      </button>
    </div>
    <template v-if="models.found.length">
      <div class="mdl-found-t">{{ labels.found }}</div>
      <div class="mdl-found">
        <button v-for="file in models.found" :key="file.path" type="button" class="chip" :title="file.path" @click="actions.add(file.path)">
          <span class="tw:contents" aria-hidden="true" v-html="icons.add"></span>{{ file.title }}<span class="muted">{{ file.size }}</span>
        </button>
      </div>
    </template>
  </div>
</template>
