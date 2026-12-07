<script setup>
defineProps({ state: Object, labels: Object, icon: String });
</script>

<template>
  <div id="bins-grid" class="grid bins">
    <p v-if="!state.ready" class="empty-card">{{ labels.loading }}</p>
    <article v-for="item in state.items" :key="item.id" class="skill bin" :class="{ on: item.installed }">
      <div class="skill-top">
        <div class="skill-ico bin-ico" aria-hidden="true" v-html="item.icon"></div>
        <div class="skill-name">{{ item.name }}<span class="bin-cmd">{{ item.command }}</span></div>
        <span v-if="item.savesContext" class="tag ctx">{{ labels.savesContext }}</span>
      </div>
      <div class="bin-tags">
        <span v-for="tag in item.tags" :key="tag.label" class="tag" :class="tag.class" :title="tag.title">{{ tag.label }}</span>
        <span v-if="!item.tags.length" class="tag off">{{ labels.notInstalled }}</span>
      </div>
      <div class="skill-desc">{{ item.description }}</div>
      <div v-if="item.pack" class="pt-level">
        <span class="pt-label">{{ labels.level }}</span>
        <div class="seg sm">
          <button v-for="[id, label] in item.pack.levels" :key="id" type="button" :class="{ on: item.pack.value === id }"
            :aria-pressed="item.pack.value === id" @click="item.pack.set(id)">{{ label }}</button>
        </div>
        <div class="pt-desc">{{ item.pack.help }}</div>
      </div>
      <div class="skill-foot">
        <a v-for="link in item.links" :key="link.url" class="bin-link" :href="link.url" target="_blank" rel="noopener" :title="link.title">
          <span class="tw:contents" aria-hidden="true" v-html="link.icon"></span>{{ link.label }}
        </a>
        <span class="spacer"></span>
        <button v-if="item.busy" type="button" class="btn sm" disabled>{{ item.busy }}</button>
        <div v-else class="bin-acts">
          <button v-for="action in item.actions" :key="action.id" type="button"
            :class="action.iconOnly ? 'icon-btn sm' : ['btn sm', { primary: action.primary }]"
            :title="action.title || action.label" :aria-label="action.iconOnly ? action.label : undefined" @click="action.run">
            <span class="tw:contents" aria-hidden="true" v-html="action.icon"></span>{{ action.iconOnly ? '' : action.label }}
          </button>
        </div>
      </div>
    </article>
    <div v-if="state.directory" class="bin-dir">
      <span class="tw:contents" aria-hidden="true" v-html="icon"></span>{{ labels.directory }}<code>{{ state.directory }}</code>
    </div>
  </div>
</template>
