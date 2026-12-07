/* llama studio - idiomas da interface */
'use strict';

/* O texto em português é a própria chave: L('Salvar') devolve 'Save' em inglês.
   Variáveis entram como {0}, {1}...: L('Lendo {0} de {1}', a, b).
   (L e não t: muito código usa t como variável local, ex.: tags.map((t) => ...).)
   Os catálogos opcionais usam o inglês como fallback. */
const STUDIO_LANGUAGES = [['pt', 'Português (Brasil)'], ['en', 'English'], ['zh-CN', '简体中文']];
const normalizeStudioLanguage = (value, fallback = 'en') => {
  const tag = String(value || '').toLowerCase();
  if (/^zh(?:-|$)/.test(tag)) return 'zh-CN';
  if (/^pt(?:-|$)/.test(tag)) return 'pt';
  if (/^en(?:-|$)/.test(tag)) return 'en';
  return fallback;
};
const LANG = (() => {
  try {
    const s = JSON.parse(localStorage.getItem('studio.settings') || '{}');
    if (s.lang) return normalizeStudioLanguage(s.lang, 'pt');
  } catch { /* sem armazenamento */ }
  return normalizeStudioLanguage(navigator.language);
})();
const LOCALE = { pt: 'pt-BR', en: 'en-US', 'zh-CN': 'zh-CN' }[LANG];
const ENGLISH = typeof I18N_EN === 'object' ? I18N_EN : null;
const DICT = LANG === 'zh-CN' && typeof I18N_ZH_CN === 'object' ? I18N_ZH_CN : ENGLISH;
document.documentElement.lang = LANG === 'pt' ? 'pt-BR' : LANG;

function studioTranslation(key) {
  if (LANG === 'pt') return key;
  if (DICT && Object.hasOwn(DICT, key) && DICT[key]) return DICT[key];
  return ENGLISH && Object.hasOwn(ENGLISH, key) ? ENGLISH[key] || key : key;
}

function L(s, ...args) {
  let out = studioTranslation(s);
  if (args.length) out = out.replace(/\{(\d+)\}/g, (m, i) => (args[i] ?? ''));
  return out;
}

/** Textos fixos do index.html (rodapés, rótulos, dicas). */
function translateStatic(root = document.body) {
  if (LANG === 'pt') return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const raw = n.nodeValue; const k = raw.trim();
    const translated = studioTranslation(k);
    if (k && translated !== k) n.nodeValue = raw.replace(k, () => translated);
  }
  for (const el of root.querySelectorAll('[title],[placeholder],[aria-label],[data-placeholder]')) {
    for (const a of ['title', 'placeholder', 'aria-label', 'data-placeholder']) {
      const v = el.getAttribute(a)?.trim();
      const translated = studioTranslation(v);
      if (v && translated !== v) el.setAttribute(a, translated);
    }
  }
  document.title = L(document.title);
}

/** Troca o idioma: guarda, avisa o programa (o modelo também muda) e recarrega a interface. */
async function setLang(lang) {
  lang = normalizeStudioLanguage(lang, LANG);
  try {
    const s = JSON.parse(localStorage.getItem('studio.settings') || '{}');
    s.lang = lang; localStorage.setItem('studio.settings', JSON.stringify(s));
  } catch { /* sem armazenamento */ }
  try { await fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio': '1' }, body: JSON.stringify({ lang }) }); } catch { /* reabre igual */ }
  location.reload();
}
