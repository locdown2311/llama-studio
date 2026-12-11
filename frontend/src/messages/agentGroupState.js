import { reactive } from 'vue';

// Cartões de grupo de agentes abertos (pela chave do cartão): sobrevivem ao redesenho da conversa.
export const agentGroupOpen = reactive(new Set());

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
