import { inject } from 'vue';

/** O que ainda vem pronto do código antigo (cartões de ferramenta, prévias, painéis): `place` adota o nó ou faz
 *  morph no que já está no lugar; `release` desmonta o que sai. A lista fornece os dois (provide). */
export const LEGACY = Symbol('legacy');

export function useLegacyPatch() {
  const { place, release } = inject(LEGACY);
  return {
    mounted(el, { value }) { place(el, value); },
    updated(el, { value }) { place(el, value); },
    beforeUnmount(el) { if (el.firstElementChild) release(el.firstElementChild); },
  };
}
