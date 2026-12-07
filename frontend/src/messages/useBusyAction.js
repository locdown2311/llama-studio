import { reactive } from 'vue';

/** Ações de botão: enquanto a promessa da ação não termina, o botão fica desativado (sem mexer no DOM). */
export function useBusyAction() {
  const busy = reactive(new Set());
  async function act(key, run) {
    if (busy.has(key)) return;
    busy.add(key);
    try { await run(); } finally { busy.delete(key); }
  }
  return { busy, act };
}
