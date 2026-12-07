/* llama studio - idiomas da interface */
'use strict';

/* O texto em português é a própria chave: L('Salvar') devolve 'Save' em inglês.
   Variáveis entram como {0}, {1}...: L('Lendo {0} de {1}', a, b).
   (L e não t: muito código usa t como variável local, ex.: tags.map((t) => ...).)
   O catálogo compartilhado usa o inglês como fallback. */
const STUDIO_LANGUAGES = [['pt', 'Português (Brasil)'], ['en', 'English'], ['zh-CN', '简体中文']];
const normalizeStudioLanguage = (value, fallback = 'en') => {
  const tag = String(value || '').toLowerCase();
  if (/^zh(?:-|$)/.test(tag)) return 'zh-CN';
  if (/^pt(?:-|$)/.test(tag)) return 'pt';
  if (/^en(?:-|$)/.test(tag)) return 'en';
  return fallback;
};
let LANG = (() => {
  try {
    const s = JSON.parse(localStorage.getItem('studio.settings') || '{}');
    if (s.lang) return normalizeStudioLanguage(s.lang, 'pt');
  } catch { /* sem armazenamento */ }
  return normalizeStudioLanguage(navigator.language);
})();
const STUDIO_LOCALES = { pt: 'pt-BR', en: 'en-US', 'zh-CN': 'zh-CN' };
let LOCALE = STUDIO_LOCALES[LANG];
const MESSAGES = typeof STUDIO_MESSAGES === 'object' ? STUDIO_MESSAGES : {};
document.documentElement.lang = LANG === 'pt' ? 'pt-BR' : LANG;
const localizedData = [];
let languageSave = Promise.resolve();
let staticTranslations;

function localizeData(update) {
  localizedData.push(update);
  update();
}

function liveLabels(build) { return window.StudioChat.liveLabels(build); }

function studioTranslation(key) {
  if (LANG === 'pt' || !Object.hasOwn(MESSAGES, key)) return key;
  const translations = MESSAGES[key];
  return translations[LANG] || translations.en || key;
}

function L(s, ...args) {
  let out = studioTranslation(s);
  if (args.length) out = out.replace(/\{(\d+)\}/g, (m, i) => (args[i] ?? ''));
  return out;
}

/** Guarda as chaves do HTML antes de os componentes montarem. */
function collectStaticTranslations(root = document.body) {
  const text = [];
  const attrs = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const raw = n.nodeValue;
    const key = raw.trim();
    if (Object.hasOwn(MESSAGES, key)) text.push({ node: n, raw, key });
  }
  for (const el of root.querySelectorAll('[title],[placeholder],[aria-label],[data-placeholder]')) {
    for (const name of ['title', 'placeholder', 'aria-label', 'data-placeholder']) {
      const key = el.getAttribute(name)?.trim();
      if (Object.hasOwn(MESSAGES, key)) attrs.push({ el, name, key });
    }
  }
  staticTranslations = { text, attrs, title: document.title };
  translateStatic();
}

function translateStatic() {
  if (!staticTranslations) return;
  for (const { node, raw, key } of staticTranslations.text) {
    if (node.isConnected) node.nodeValue = raw.replace(key, () => L(key));
  }
  for (const { el, name, key } of staticTranslations.attrs) {
    if (el.isConnected) el.setAttribute(name, L(key));
  }
  document.title = L(staticTranslations.title);
}

function setLang(lang) {
  lang = normalizeStudioLanguage(lang, LANG);
  if (lang === LANG) return languageSave;
  LANG = lang;
  LOCALE = STUDIO_LOCALES[lang];
  document.documentElement.lang = lang === 'pt' ? 'pt-BR' : lang;
  S.settings.lang = lang;
  store.set('settings', S.settings);
  languageSave = languageSave.then(async () => {
    try { await api('/api/config', { lang }); } catch { /* o idioma da interface já foi aplicado */ }
  });
  localizedData.forEach((update) => update());
  translateStatic();
  window.StudioChat.refreshLocale();
  refreshStudioLocale();
  return languageSave;
}
