import { reactive, watch } from 'vue';

// Ausência de preferência = acompanhar a execução. Um toque explícito sobrevive ao redesenho.
export const agentGroupOpen = reactive(new Map());
export const visibleGroups = reactive(new Set());

// O navegador já considera o recorte da área rolável e dos grupos recolhidos.
export function trackGroup(element, card) {
  watch([element, () => card().key, () => card().live], ([node, key, live], _, cleanup) => {
    if (!node || !live) return;
    // Evita piscar a faixa a cada atualização de progresso ou antes da primeira medição.
    visibleGroups.add(key);
    let active = true;
    const observer = new IntersectionObserver(entries => {
      if (!active) return;
      const entry = entries.at(-1);
      if (entry.isIntersecting && entry.intersectionRect.height > 0) visibleGroups.add(key);
      else visibleGroups.delete(key);
    });
    observer.observe(node);
    cleanup(() => {
      active = false;
      observer.disconnect();
      visibleGroups.delete(key);
    });
  }, { flush: 'post' });
}

// Um relógio de 1 s compartilhado: liga com o primeiro cartão ao vivo, desliga com o último.
const listeners = new Set();
let timer = null;
export function useNow(fn) {
  listeners.add(fn);
  if (!timer) timer = setInterval(() => { const t = Date.now(); for (const f of listeners) f(t); }, 1000);
  return () => {
    listeners.delete(fn);
    if (!listeners.size) { clearInterval(timer); timer = null; }
  };
}
