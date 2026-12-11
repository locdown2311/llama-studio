<script setup>
// Anexos da mensagem em prévia, acima do texto: miniatura para imagens e cartão compacto (ícone do tipo, nome e
// tamanho) para PDFs e outros arquivos. O botão de remover fica sempre visível (no celular não há "passar o
// mouse"). Tocar no anexo abre as opções dele (escolher entre arquivos com o mesmo nome, informar o caminho...).
defineProps({
  items: { type: Array, required: true },
  icons: { type: Object, required: true },
  labels: { type: Object, required: true },
  actions: { type: Object, required: true },
});
</script>

<template>
  <TransitionGroup appear v-if="items.length" tag="ul" class="attach-tray tw:m-0 tw:flex tw:list-none tw:gap-[8px] tw:overflow-x-auto tw:px-[16px] tw:pt-[12px] tw:pb-[2px] tw:mobile:px-[10px] tw:mobile:pt-[8px]"
    :aria-label="labels.tray" move-class="tw:transition-transform tw:duration-200 tw:motion-reduce:transition-none"
    enter-from-class="tw:opacity-0 tw:scale-95" enter-active-class="tw:transition tw:duration-150 tw:motion-reduce:transition-none"
    leave-to-class="tw:opacity-0 tw:scale-95" leave-active-class="tw:transition tw:duration-100 tw:absolute tw:motion-reduce:transition-none">
    <li v-for="a in items" :key="a.id" class="tw:relative tw:shrink-0" :data-attach="a.id">
      <button type="button" class="attach-card tw:flex tw:h-[56px] tw:items-center tw:gap-[8px] tw:overflow-hidden tw:rounded-[10px] tw:border tw:border-(--line) tw:bg-(--panel-2) tw:text-left tw:text-(--fg) tw:cursor-pointer"
        :class="[a.thumb ? 'tw:w-[56px] tw:p-0 tw:justify-center' : 'tw:max-w-[220px] tw:py-[6px] tw:pl-[8px] tw:pr-[26px]', { 'tw:border-(--warn)': a.status === 'missing' || a.status === 'choose' }]"
        :title="a.title" :aria-label="a.label" @click="actions.open(a.id)">
        <img v-if="a.thumb" :src="a.thumb" alt="" class="tw:h-full tw:w-full tw:object-cover">
        <template v-else>
          <span class="tw:grid tw:h-[38px] tw:w-[32px] tw:shrink-0 tw:place-items-center tw:rounded-[6px] tw:text-[10px] tw:font-bold tw:uppercase"
            :style="{ color: a.color, background: 'color-mix(in srgb, ' + a.color + ' 14%, transparent)' }">
            <span v-if="a.status === 'loading'" class="tw:contents" v-html="icons.loader"></span>
            <span v-else-if="a.ext && a.ext.length <= 4">{{ a.ext }}</span>
            <span v-else class="tw:contents" v-html="icons[a.icon] || icons.file"></span>
          </span>
          <span class="tw:flex tw:min-w-0 tw:flex-col tw:leading-[1.25]">
            <span class="tw:truncate tw:text-[13px] tw:font-medium">{{ a.name }}</span>
            <span class="tw:truncate tw:text-[11.5px] tw:text-(--muted)" :class="{ 'tw:text-(--warn)': a.status === 'missing' || a.status === 'choose' }">{{ a.sub }}</span>
          </span>
        </template>
      </button>
      <button type="button" class="attach-remove tw:absolute tw:top-[4px] tw:right-[4px] tw:grid tw:h-[20px] tw:w-[20px] tw:place-items-center tw:rounded-full tw:border-0 tw:bg-[color-mix(in_srgb,var(--bg)_82%,transparent)] tw:text-(--fg) tw:shadow-sm tw:cursor-pointer tw:[&_svg]:h-[12px] tw:[&_svg]:w-[12px]"
        :title="labels.remove" :aria-label="labels.removeName(a.name)" @click.stop="actions.remove(a.id)" v-html="icons.x"></button>
    </li>
  </TransitionGroup>
</template>
