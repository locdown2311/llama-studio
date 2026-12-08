import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

const IMAGE = /\.(png|jpe?g|webp|gif|bmp)$/i;

/**
 * Os anexos da mensagem, na ordem em que aparecem no texto.
 *
 * Cada anexo é uma etiqueta (`.pill[data-ref]`) dentro do texto editável, que o navegador mantém (para não
 * atrapalhar a digitação). Este composable observa o texto: qualquer etiqueta que entra ou sai (colar, apagar,
 * enviar) recalcula a lista. Os dados de cada anexo (caminho, tamanho, estado) vêm de `source.refs()`; quando o
 * studio muda um anexo fora do texto (achou o arquivo, por exemplo), ele aumenta `source.revision()`.
 *
 * Imagens viram miniatura: um arquivo arrastado usa o próprio arquivo (URL temporária, liberada quando o anexo sai);
 * uma imagem já localizada pede os dados a `source.image(path)`, que devolve uma promessa.
 */
export function useAttachments(editor, source) {
  const pills = ref([]);
  const images = ref(new Map());
  const loading = new Set();
  const objectUrls = new Map();
  let observer = null;
  let frame = 0;

  const readPills = () => {
    frame = 0;
    pills.value = [...(editor.value?.querySelectorAll('.pill[data-ref]') || [])].map((el) => el.dataset.ref);
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(readPills); };

  onMounted(() => {
    readPills();
    observer = new MutationObserver(schedule);
    observer.observe(editor.value, { childList: true, subtree: true });
  });
  onBeforeUnmount(() => {
    observer?.disconnect();
    if (frame) cancelAnimationFrame(frame);
    for (const url of objectUrls.values()) URL.revokeObjectURL(url);
  });

  function fileThumb(r) {
    if (!objectUrls.has(r.id)) objectUrls.set(r.id, URL.createObjectURL(r.file));
    return objectUrls.get(r.id);
  }

  function pathThumb(path) {
    const known = images.value.get(path);
    if (known !== undefined || loading.has(path)) return known || '';
    loading.add(path);
    source.image(path)
      .catch(() => null)
      .then((data) => {
        loading.delete(path);
        images.value = new Map(images.value).set(path, data || null);
      });
    return '';
  }

  const items = computed(() => {
    source.revision();
    const labels = source.labels;
    const refs = source.refs();
    const seen = new Set();
    const list = [];
    for (const id of pills.value) {
      const r = refs.find((x) => x.id === id);
      if (!r || seen.has(id)) continue;
      seen.add(id);
      const name = r.name || source.basename(r.path || '') || labels.file;
      const ext = r.dir ? '' : source.ext(name);
      const type = source.type(name, r.dir);
      let thumb = '';
      if (!r.dir && IMAGE.test(name)) {
        if (r.file && /^image\//.test(r.file.type || '')) thumb = fileThumb(r);
        else if (r.path && r.status === 'ok') thumb = pathThumb(r.path);
      }
      const sub = r.status === 'loading' ? labels.locating
        : r.status === 'missing' ? labels.missing
        : r.status === 'choose' ? labels.choose
        : r.dir ? labels.folder
        : [ext.toUpperCase(), r.size != null ? source.size(r.size) : ''].filter(Boolean).join(' · ') || labels.file;
      list.push({
        id, name, ext, icon: type.icon, color: type.color, thumb, status: r.status, sub,
        title: r.status === 'ok' ? r.path || name : sub,
        label: name + (r.status === 'ok' ? '' : ' · ' + sub),
      });
    }
    // anexo que saiu da mensagem: libera a URL temporária da miniatura
    for (const [id, url] of objectUrls) if (!seen.has(id)) { URL.revokeObjectURL(url); objectUrls.delete(id); }
    return list;
  });

  return { items };
}
