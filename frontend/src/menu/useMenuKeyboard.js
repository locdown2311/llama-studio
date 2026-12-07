import { nextTick } from 'vue';

// Teclado dos menus: setas, Home e End andam entre os controles (foco itinerante), Esc fecha e devolve o foco,
// e Tab para fora (para outro controle da página) fecha sem roubar o foco. As setas dentro de um controle
// deslizante continuam mexendo nele.
const FOCUSABLE = 'button:not([disabled]), input:not([disabled])';

export function useMenuKeyboard(root, { close, keep = () => false }) {
  const items = () => [...(root.value?.querySelectorAll(FOCUSABLE) || [])].filter((e) => e.offsetParent !== null);

  async function focusFirst() {
    await nextTick();
    items()[0]?.focus();
  }

  function onKeydown(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close({ restore: true }); return; }
    if (e.target.type === 'range') return;
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const list = items();
    if (!list.length) return;
    e.preventDefault();
    const i = list.indexOf(document.activeElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1
      : e.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
    list[next].focus();
  }

  function onFocusout(e) {
    const to = e.relatedTarget;
    if (!to || root.value?.contains(to) || keep(to)) return;
    close({ restore: false });
  }

  return { focusFirst, onKeydown, onFocusout };
}
