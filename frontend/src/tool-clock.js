import { onScopeDispose, shallowRef, watch } from 'vue';

const now = shallowRef(Date.now());
let subscribers = 0;
let timer;

function release() {
  subscribers--;
  if (subscribers !== 0) return;
  clearInterval(timer);
  timer = undefined;
}

export function useToolClock(isRunning) {
  let subscribed = false;
  watch(isRunning, (running) => {
    if (subscribed === running) return;
    subscribed = running;
    if (!running) { release(); return; }
    now.value = Date.now();
    if (subscribers++ === 0) {
      timer = setInterval(() => { if (!document.hidden) now.value = Date.now(); }, 1000);
    }
  }, { immediate: true });
  onScopeDispose(() => { if (subscribed) release(); });
  return now;
}
