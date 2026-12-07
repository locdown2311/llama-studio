import { onBeforeUnmount, ref, watch } from 'vue';

export function useSettingsPane(model, accept) {
  const data = ref(null);
  const error = ref('');
  const busy = ref(false);
  let revision = 0;
  let timer;
  let disposed = false;

  async function refresh() {
    clearTimeout(timer);
    const id = ++revision;
    const source = model();
    try {
      const value = await source.load();
      if (id !== revision) return;
      accept?.(value, data.value);
      data.value = value;
      error.value = '';
    } catch (e) {
      if (id === revision) error.value = e.message;
    }
    if (id === revision && data.value?.poll) {
      timer = setTimeout(() => { if (source.active()) refresh(); }, data.value.poll);
    }
  }

  async function act(action) {
    if (busy.value) return false;
    clearTimeout(timer);
    ++revision;
    const source = model();
    busy.value = true;
    let ok = false;
    try { await action(); ok = true; }
    catch (e) { source.error(e); }
    finally {
      if (!disposed && source === model() && source.active()) await refresh();
      busy.value = false;
    }
    return ok;
  }

  watch(model, () => { data.value = null; error.value = ''; refresh(); }, { immediate: true });
  onBeforeUnmount(() => { disposed = true; clearTimeout(timer); ++revision; });
  return { data, error, busy, act };
}
