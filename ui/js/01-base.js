/* llama studio - ícones, utilitários, tipos de arquivo, markdown, estado e navegação */
'use strict';

// null/undefined/false em append e replaceChildren viravam o texto "null" na tela (um "cond ? h(...) : null" esquecido);
// aqui eles só são ignorados
for (const P of [Element.prototype, DocumentFragment.prototype]) {
  for (const k of ['append', 'prepend', 'replaceChildren']) {
    const f = P[k];
    P[k] = function (...a) { return f.apply(this, a.filter((x) => x != null && x !== false)); };
  }
}

/* ============================================================ ícones */
const ICONS = {
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  // subagente (explore): um robozinho; vários (multi_explore, coordenação): três. Cada um num <g class="rb">, que
  // pula enquanto o cartão está rodando (style.css)
  robot: '<g class="rb" stroke-width="1.8"><rect x="5" y="9" width="14" height="11" rx="3"/><path d="M12 9V6"/><circle cx="12" cy="4.5" r="1.2"/><circle cx="9.5" cy="14.5" r=".9" fill="currentColor"/><circle cx="14.5" cy="14.5" r=".9" fill="currentColor"/><path d="M3 13.5v2.5M21 13.5v2.5"/></g>',
  robots: '<g class="rb" stroke-width="1.6"><rect x="1" y="4.5" width="8.5" height="7.5" rx="2"/><circle cx="3.7" cy="8.2" r=".55" fill="currentColor"/><circle cx="6.8" cy="8.2" r=".55" fill="currentColor"/></g><g class="rb" stroke-width="1.6"><rect x="14.5" y="4.5" width="8.5" height="7.5" rx="2"/><circle cx="17.2" cy="8.2" r=".55" fill="currentColor"/><circle cx="20.3" cy="8.2" r=".55" fill="currentColor"/></g><g class="rb" stroke-width="1.8"><rect x="6.5" y="10.5" width="11" height="10" rx="2.6" fill="var(--card, #fff)"/><path d="M12 10.5V8"/><circle cx="10" cy="15.3" r=".9" fill="currentColor"/><circle cx="14" cy="15.3" r=".9" fill="currentColor"/></g>',
  bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 8V4"/><circle cx="12" cy="3" r="1"/><circle cx="9" cy="14" r="1.2"/><circle cx="15" cy="14" r="1.2"/><path d="M2 13v3M22 13v3"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  flask: '<path d="M9 3h6M10 3v6.5L4.6 18.4A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.4-2.6L14 9.5V3"/><path d="M7.5 15h9"/>',
  arrowUp: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  unlock: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
  hammer: '<path d="m15 12-8.5 8.5a2.12 2.12 0 0 1-3-3L12 9"/><path d="M17.64 15 22 10.64"/><path d="m20.91 11.7-1.25-1.25a1.5 1.5 0 0 1-.44-1.06V7.5l-2.6-2.6A5.5 5.5 0 0 0 12.69 3.3H10l.92.83A6.18 6.18 0 0 1 13 8.73V10l2 2h1.17a1.5 1.5 0 0 1 1.06.44l1.25 1.25"/>',
  palette: '<path d="M12 22a10 10 0 1 1 10-10c0 2.2-1.8 3.5-4 3.5h-2a2 2 0 0 0-1.5 3.3c.5.6.4 1.6-.3 2.2-.6.4-1.4 1-2.2 1z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="12" cy="7" r="1"/><circle cx="16.5" cy="10.5" r="1"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  puzzle: '<path d="M19.44 7.85c-.05.32.06.65.29.88l1.57 1.57a2.41 2.41 0 0 1 0 3.41l-1.61 1.61a.98.98 0 0 1-.84.28c-.47-.07-.8-.48-.97-.93a2.5 2.5 0 1 0-3.21 3.21c.45.17.86.5.93.97a.98.98 0 0 1-.28.84l-1.61 1.61a2.41 2.41 0 0 1-3.41 0l-1.57-1.57a1.03 1.03 0 0 0-.88-.29c-.49.07-.84.5-1.02.97a2.5 2.5 0 1 1-3.24-3.24c.46-.18.89-.53.97-1.02a1.03 1.03 0 0 0-.29-.88l-1.57-1.57a2.41 2.41 0 0 1 0-3.41L4.23 8.77c.24-.24.58-.35.92-.3.51.08.88.53 1.07 1.01a2.5 2.5 0 1 0 3.26-3.26c-.48-.2-.93-.56-1.01-1.07-.05-.34.06-.68.3-.92l1.53-1.53a2.41 2.41 0 0 1 3.41 0l1.57 1.57c.23.23.56.34.88.29.49-.07.84-.5 1.02-.97a2.5 2.5 0 1 1 3.24 3.24c-.46.18-.89.53-.97 1.02z"/>',
  sparkles: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 3v4M17 5h4M5 17v4M3 19h4"/>',
  plug: '<path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  folder: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2z"/>',
  folderOpen: '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
  folderPlus: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2z"/><path d="M12 10v6M9 13h6"/>',
  file: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5z"/><path d="M14 2v6h6"/>',
  fileCode: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5z"/><path d="M14 2v6h6"/><path d="m10 13-2 2 2 2M14 17l2-2-2-2"/>',
  fileText: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  filePen: '<path d="M12 22H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8.5L20 7.5V11"/><path d="M14 2v6h6"/><path d="M18.4 14.6a1.9 1.9 0 0 1 2.7 2.7L16 22.4l-3.5.8.8-3.5z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  archive: '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/>',
  eraser: '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8"/>',
  captions: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 15h5M13 15h5M6 11h12"/>',
  film: '<rect x="2" y="2" width="20" height="20" rx="2"/><path d="M7 2v20M17 2v20M2 12h20M2 7h5M2 17h5M17 17h5M17 7h5"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  table: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  arrowLeft: '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  send: '<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none"/>',
  chev: '<path d="m9 18 6-6-6-6"/>',
  up: '<path d="m18 15-6-6-6 6"/>',
  expand: '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  cpu: '<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  newtask: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  edit: '<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  dollar: '<path d="M12 2v20"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  paperclip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  plane: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  volume: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>',
  thumbsup: '<path d="M7 10v12"/><path d="M15 5.9 14 10h5.8a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18.4 22H7V10l4-8a3 3 0 0 1 4 3.9z"/>',
  thumbsdown: '<path d="M17 14V2"/><path d="M9 18.1 10 14H4.2a2 2 0 0 1-2-2.3l1.4-8A2 2 0 0 1 5.6 2H17v12l-4 8a3 3 0 0 1-4-3.9z"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  panel: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18"/>',
  brain: '<path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/>',
  loader: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  terminal: '<path d="m4 17 6-6-6-6M12 19h8"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  braces: '<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1M16 21h1a2 2 0 0 0 2-2v-5a2 2 0 0 1 2-2 2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"/>',
  home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  signpost: '<path d="M12 3v18"/><path d="M5 5h11l3 3-3 3H5z"/><path d="M19 13H8l-3 3 3 3h11z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  tag: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  book: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  git: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
  memory: '<path d="M6 19v-3M10 19v-3M14 19v-3M18 19v-3M8 11V9M16 11V9M12 11V9"/><rect x="2" y="5" width="20" height="11" rx="2"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  server: '<rect x="2" y="3" width="20" height="8" rx="2"/><rect x="2" y="13" width="20" height="8" rx="2"/><path d="M6 7h.01M6 17h.01"/>',
  play: '<path d="M6 4l14 8-14 8z"/>',
  branch: '<circle cx="6" cy="5" r="2.2"/><circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="8" r="2.2"/><path d="M6 7.2v9.6M18 10.2c0 4-6 3.5-11.2 6.6"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  scale: '<path d="M12 3v18M7 21h10M5 7h14M5 7l-3 7a3.5 3.5 0 0 0 6 0zM19 7l-3 7a3.5 3.5 0 0 0 6 0z"/>',
  cloud: '<path d="M7 18a4.5 4.5 0 0 1-.5-8.97A6 6 0 0 1 18 9.5a4 4 0 0 1-.5 8.5z"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  compass: '<circle cx="12" cy="12" r="10"/><path d="m16.24 7.76-2.12 6.36-6.36 2.12 2.12-6.36z"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  pin: '<path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
};
function svg(name, cls = '') {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

/* ============================================================ utilitários */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'hidden', 'draggable', 'open', 'type', 'rows', 'placeholder', 'title', 'spellcheck']);

function h(tag, attrs, ...kids) {
  // "tag.classe#id" (o #id pode vir em qualquer ponto)
  let id = '';
  tag = tag.replace(/#([\w-]+)/, (_, x) => { id = x; return ''; });
  const [t, ...cls] = tag.split('.');
  const el = document.createElement(t || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (id) el.id = id;
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'class') el.className = (el.className + ' ' + v).trim();
      else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (PROPS.has(k)) el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
function ic(name, cls) { const t = document.createElement('template'); t.innerHTML = svg(name, cls); return t.content.firstChild; }

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
/** Camada de sobreposições em Vue (avisos dos robôs, galeria de imagens, menu flutuante, sombra de arrastar). */
let overlayState = null;
function overlays() {
  if (overlayState) return overlayState;
  const host = document.createElement('div');
  host.id = 'overlays';
  host.className = 'tw:contents';
  document.body.append(host);
  overlayState = window.StudioChat.mountOverlays(host, {
    icons: menuIcons(),
    labels: liveLabels(() => ({
      close: L('Fechar'), more: L('Ver mais'), less: L('Ver menos'),
      gallery: { title: L('Imagens da resposta'), close: L('Fechar'), openPage: L('Abrir a página'), showFolder: L('Mostrar na pasta'), image: (i, n) => L('Imagem {0} de {1}', i, n) },
    })),
  });
  return overlayState;
}

function uid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }
function basename(p) { return String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p; }
function extOf(p) { const b = basename(p); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i + 1).toLowerCase() : ''; }
function fmtSize(n) {
  if (n == null) return '';
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
  if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
  return (n / 1073741824).toFixed(2) + ' GB';
}
function fmtMs(ms) { return ms < 1000 ? `${Math.round(ms)} ms` : ms < 60000 ? `${(ms / 1000).toFixed(1)} s` : L('{0} min {1} s', Math.floor(ms / 60000), Math.round((ms % 60000) / 1000)); }
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

/* O que a interface guarda vai para o localStorage E para o servidor (dados\ui\<chave>.json). O localStorage do
   WebView2 grava no disco com atraso (fechar o app logo depois perde a mudança), tem limite de uns 10 MB (as
   conversas passam disso e a gravação falha) e é separado por porta e por navegador. Ao abrir, vale a cópia mais
   nova; se o navegador não conseguiu gravar uma chave, vale a do servidor. */
const UI = { srv: {}, t: {}, timers: new Map(), loaded: false, now: 0 };
/* Aberto pela central (celular, outro navegador): o mesmo endereço serve ora o PC, ora a nuvem, então o
   localStorage deste navegador mistura os dois lados. Aí só vale o servidor. */
const HUB = typeof window.__hubTarget === 'string';
try { UI.t = HUB ? {} : JSON.parse(localStorage.getItem('studio.__t') || '{}') || {}; } catch { UI.t = {}; }
try {
  // síncrono de propósito: o estado (S) é montado logo abaixo a partir do que está guardado
  const x = new XMLHttpRequest();
  x.open('GET', '/api/ui', false);
  x.setRequestHeader('X-Studio', '1');
  x.send();
  if (x.status === 200) { const j = JSON.parse(x.responseText); UI.srv = j.items || {}; UI.now = j.now || 0; UI.loaded = true; }
} catch { /* servidor fora: só o navegador */ }
function uiSaveT() { try { localStorage.setItem('studio.__t', JSON.stringify(UI.t)); } catch { /* cheio */ } }
function uiSend(k, keepalive) {
  const it = UI.srv[k]; if (!it) return Promise.resolve();
  const body = JSON.stringify(it.del ? { key: k, t: it.t, del: true } : { key: k, t: it.t, v: it.v });
  return fetch('/api/ui', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio': '1' }, body, keepalive: keepalive && body.length < 60000 })
    .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); })
    .catch(() => { if (!UI.timers.has(k)) UI.timers.set(k, setTimeout(() => { UI.timers.delete(k); uiSend(k); }, 5000)); });
}
function uiPush(k) {
  clearTimeout(UI.timers.get(k));
  // conversas mudam a cada pedaço de resposta: espera um pouco mais para juntar
  UI.timers.set(k, setTimeout(() => { UI.timers.delete(k); uiSend(k); }, k === 'convs' || k.startsWith('c-') ? 1200 : 150));
}
/** Manda já o que está pendente (o app chama antes de fechar a janela). */
function uiFlush() {
  try { saveConvsNow(true); } catch { /* ainda carregando */ }
  const keys = [...UI.timers.keys()];
  for (const k of keys) { clearTimeout(UI.timers.get(k)); UI.timers.delete(k); }
  return Promise.all(keys.map((k) => uiSend(k, true)));
}
window.uiFlush = uiFlush;
/** Primeira vez com a cópia no servidor: manda o que só existe no navegador. */
function uiMigrate() {
  if (!UI.loaded || HUB) return;
  for (let i = 0; i < localStorage.length; i++) {
    const full = localStorage.key(i);
    if (!full || !full.startsWith('studio.') || full === 'studio.__t') continue;
    const k = full.slice(7);
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(k) || UI.srv[k]) continue;
    try { UI.srv[k] = { t: UI.t[k] || Date.now(), v: JSON.parse(localStorage.getItem(full)) }; uiSend(k); } catch { /* valor estranho: fica só no navegador */ }
  }
}
addEventListener('pagehide', () => { uiFlush(); });

/* Duas telas na mesma conta (o PC e o celular, ou duas janelas): a cada poucos segundos traz o que mudou no
   servidor. Conversa que está rodando aqui não é trocada; a que está aberta é redesenhada. */
let uiPolling = false;
async function uiPoll(force) {
  // forçado: espera a busca em andamento terminar e busca de novo (mesmo com a tela escondida)
  if (force) for (let i = 0; uiPolling && i < 50; i++) await new Promise((ok) => setTimeout(ok, 100));
  if (uiPolling || !UI.loaded || (document.hidden && !force)) return;
  uiPolling = true;
  try {
    const r = await fetch('/api/ui?since=' + Math.max(0, UI.now - 2000), { headers: { 'X-Studio': '1' }, cache: 'no-store' });
    if (!r.ok) return;
    const j = await r.json();
    UI.now = j.now || UI.now;
    let list = false, open = false;
    const busy = (id) => S.runs.has(id);
    for (const [k, it] of Object.entries(j.items || {})) {
      if (!it || UI.timers.has(k)) continue; // mudança daqui ainda não enviada: a daqui vale
      if ((UI.srv[k]?.t || 0) >= (it.t || 0)) continue;
      if (k.startsWith('c-')) {
        const id = k.slice(2);
        if (busy(id) || !it.v || !Array.isArray(it.v.messages)) continue;
        UI.srv[k] = it;
        CONV_SAVED.set(id, convSig(JSON.stringify(it.v)));
        const i = S.convs.findIndex((c) => c.id === id);
        if (i >= 0) S.convs[i] = observeConversation(Object.assign(it.v, Object.fromEntries(Object.entries(S.convs[i]).filter(([f]) => f.startsWith('_')))));
        else S.convs.push(observeConversation(it.v));
        list = true;
        if (id === S.curId) open = true;
      } else if (k !== 'convOrder' && k !== 'cur') {
        UI.srv[k] = it;
        if (k === 'pauseAutomations') S.pauseAutomations = !!it.v;
        if (k === 'todosShut') planPreferences.collapsed = store.get(k, {});
      }
    }
    for (const [k, t] of Object.entries(j.tombs || {})) {
      if (k.startsWith('port-') && (UI.srv[k]?.t || 0) <= t && !UI.timers.has(k)) UI.srv[k] = { t, del: true };
      if (!k.startsWith('c-') || UI.srv[k]?.del || (UI.srv[k]?.t || 0) > t || UI.timers.has(k)) continue;
      const id = k.slice(2);
      const i = S.convs.findIndex((c) => c.id === id);
      if (i < 0 || busy(id)) continue;
      S.convs.splice(i, 1);
      CONV_SAVED.delete(id);
      UI.srv[k] = { t, del: true };
      if (id === S.curId) { S.curId = S.convs[0]?.id || null; open = true; }
      list = true;
    }
    if (list && typeof renderConvList === 'function') renderConvList();
    if ((list || open) && typeof drawBgBar === 'function') drawBgBar();
    // não redesenha no meio de uma edição de mensagem
    if (open && typeof renderChat === 'function' && !document.querySelector('.msg.editing, .msg-edit')) renderChat();
  } catch { /* sem rede: tenta na próxima */ } finally { uiPolling = false; }
}
setInterval(uiPoll, HUB ? 4000 : 8000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) uiPoll(); });

const store = {
  get(k, d) {
    let lv = null;
    try { if (!HUB) lv = localStorage.getItem('studio.' + k); } catch { /* sem acesso */ }
    const sv = UI.srv[k];
    if (sv?.del) return d;
    if (sv && (lv == null || (sv.t || 0) > (UI.t[k] || 0))) return sv.v ?? d;
    if (lv == null) return d;
    try { return JSON.parse(lv); } catch { return sv ? sv.v ?? d : d; }
  },
  set(k, v) {
    const t = Math.max(Date.now(), (UI.srv[k]?.t || 0) + 1);
    let ok = !HUB;
    if (!HUB) try { localStorage.setItem('studio.' + k, JSON.stringify(v)); } catch (e) { ok = false; console.warn('localStorage', k, e); }
    // gravou no navegador: vale a mesma hora do servidor; não gravou (cheio): na próxima abertura vale o servidor
    UI.t[k] = ok ? t : 0; uiSaveT();
    UI.srv[k] = { t, v };
    uiPush(k);
  },
  del(k) {
    const t = Math.max(Date.now(), (UI.srv[k]?.t || 0) + 1);
    try { localStorage.removeItem('studio.' + k); } catch { /* sem acesso */ }
    delete UI.t[k]; uiSaveT();
    UI.srv[k] = { t, del: true };
    uiPush(k);
  },
};

/** Pedidos que podem demorar (ferramentas: run_command, navegador) vão pelo canal único quando ele está aberto:
 *  pelo HTTP, cada um segurava uma das 6 conexões do navegador com o studio e, com vários agentes, a interface
 *  ficava sem nenhuma (salvar, Parar, as outras conversas esperavam). */
const API_CANAL = new Set(['/api/tools/call']);
async function api(path, body, { raw, signal } = {}) {
  const isBin = body instanceof Blob || body instanceof ArrayBuffer;
  const slow = API_CANAL.has(path) && body !== undefined && !isBin;
  const viaCanal = slow && typeof canalOpen === 'function' && await canalOpen();
  // sem canal (celular pelo túnel): as ferramentas dividem as 4 vagas das respostas e sobram 2 para a interface
  const release = slow && !viaCanal && !raw && typeof streamSlot === 'function' ? await streamSlot(false, signal) : null;
  try {
    const r = viaCanal ? await canalFetch(path, body, signal) : await fetch(path, {
      signal,
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'X-Studio': '1', ...(body !== undefined && !isBin ? { 'Content-Type': 'application/json' } : {}) },
      body: body === undefined ? undefined : isBin ? body : JSON.stringify(body),
    });
    if (raw) return r;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error?.message || j.error || `${r.status} ${r.statusText}`);
    return j;
  } finally { release?.(); }
}

// histórico dos avisos (Configurações › Avançado): o que apareceu e de onde veio, para ver depois
const TOAST_LOG_KEY = 'studio.toasts';
function toastLog() { try { return JSON.parse(localStorage.getItem(TOAST_LOG_KEY) || '[]'); } catch { return []; } }
function toast(msg, kind = '') {
  try {
    // quem chamou: a primeira linha da pilha fora deste arquivo (arquivo:linha função)
    const from = (new Error().stack || '').split('\n').slice(2).map((l) => /at (?:(\S+) \()?.*\/js\/([\w-]+\.js):(\d+)/.exec(l)).find(Boolean);
    const log = toastLog();
    log.push({ t: Date.now(), msg: String(msg).slice(0, 500), kind, from: from ? `${from[2]}:${from[3]}${from[1] ? ' ' + from[1] : ''}` : '' });
    localStorage.setItem(TOAST_LOG_KEY, JSON.stringify(log.slice(-60)));
    if (typeof refreshNoticeSettings === 'function') refreshNoticeSettings();
  } catch { /* sem armazenamento: só não guarda */ }
  window.StudioChat.showToast($('#toasts'), { message: String(msg), kind, icon: svg(kind === 'err' ? 'alert' : 'check') }, kind === 'err' ? 5000 : 2600);
}

/** Aviso com uma ação (ex.: Desfazer). A ação some sozinha depois de ms. */
let TOAST_UNDO = null;
function toastUndo(msg, run, label = L('Desfazer'), ms = 8000) {
  // um Desfazer por vez: o novo substitui o anterior (desfazer vale para a última ação)
  TOAST_UNDO?.();
  TOAST_UNDO = window.StudioChat.showToast($('#toasts'), { message: String(msg), kind: 'undo', icon: svg('check'), action: { label, run } }, ms);
}

function prefersReducedMotion() { return document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches; }
function scrollMotion() { return prefersReducedMotion() ? 'auto' : 'smooth'; }

function focusableIn(root) {
  return $$('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]', root)
    .filter((el) => !el.disabled && el.tabIndex >= 0 && !el.closest('[inert]') && el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
}

function keepTabInside(event, ...roots) {
  const items = roots.flatMap(focusableIn);
  const i = items.indexOf(document.activeElement);
  if (i >= 0 && (event.shiftKey ? i > 0 : i < items.length - 1)) return;
  event.preventDefault();
  (event.shiftKey ? items.at(-1) : items[0])?.focus();
}

const activeDialogs = [];
function closeAllModals() {
  for (const dialog of [...activeDialogs].reverse()) dialog.close();
}

function modal({ title, className, wide, onClose, confirmation, prompt, editor }) {
  const root = $('#modal-root');
  const previousFocus = document.activeElement;
  const host = h('div', { class: 'tw:contents' });
  const topModal = () => activeDialogs.at(-1);
  const syncFocus = () => {
    const top = topModal();
    $('#app').inert = !!top;
    for (const child of root.children) child.inert = child !== top?.host;
  };
  const close = () => {
    const index = activeDialogs.indexOf(dialog);
    if (index === -1) return;
    const wasTop = topModal() === dialog;
    activeDialogs.splice(index, 1);
    const remove = () => { view.unmount(); host.remove(); };
    if (prefersReducedMotion()) remove();
    else {
      view.state.closing = true;
      setTimeout(remove, 180);
    }
    document.removeEventListener('keydown', onKey);
    syncFocus();
    if (wasTop) {
      if (previousFocus?.isConnected && !previousFocus.closest('[inert]') && previousFocus.getClientRects().length) previousFocus.focus();
      else (topModal()?.el || (S.view === 'chat' ? $('#input') : focusableIn($('.view.active'))[0]))?.focus();
    }
    onClose?.();
  };
  const onKey = (e) => {
    if (topModal() !== dialog || e.defaultPrevented) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Tab') keepTabInside(e, dialog.el);
  };
  const view = window.StudioChat.mountStudioDialog(host, {
    title, className, wide, close, confirmation, prompt,
    editor: editor ? { ...editor, id: 'studio-editor-' + uid() } : null,
    closeLabel: L('Fechar'), closeIcon: svg('x'), cancelLabel: L('Cancelar'),
  });
  const dialog = { close, host, el: host.querySelector('.modal') };
  root.append(host);
  activeDialogs.push(dialog);
  document.addEventListener('keydown', onKey);
  syncFocus();
  (focusableIn(dialog.el).find((el) => el.matches('input:not([type=checkbox]):not([type=radio]), textarea, select')) || dialog.el).focus();
  return dialog;
}

function formDialog({ title, wide, onClose, ...form }) {
  return modal({ title, wide, onClose, editor: {
    type: 'form', cancel: L('Cancelar'), submit: L('Salvar'), error: (error) => toast(error.message, 'err'), ...form,
  } });
}

function confirmBox(text, okLabel = L('Confirmar'), danger = false) {
  return new Promise((resolve) => {
    let accepted = false;
    const dialog = modal({
      title: L('Confirmar'),
      confirmation: { text, labelOK: okLabel, danger, accept: () => { accepted = true; dialog.close(); } },
      onClose: () => resolve(accepted),
    });
  });
}

/** Confirmação com uma segunda saída (ex.: Arquivar em vez de Apagar). Resolve 'ok', 'alt' ou null. */
function confirmChoice(text, okLabel, danger, alt) {
  return new Promise((resolve) => {
    let answer = null;
    const dialog = modal({
      title: L('Confirmar'),
      confirmation: { text, labelOK: okLabel, danger, accept: () => { answer = 'ok'; dialog.close(); },
        ...(alt ? { alt: { label: alt.label, run: () => { answer = 'alt'; dialog.close(); } } } : {}) },
      onClose: () => resolve(answer),
    });
  });
}

function promptBox(title, label, value = '', okLabel = 'OK') {
  return new Promise((resolve) => {
    let answer = null;
    const dialog = modal({
      title,
      prompt: { id: 'studio-prompt-' + uid(), label, value, labelOK: okLabel, submit: (text) => { answer = text; dialog.close(); } },
      onClose: () => resolve(answer),
    });
  });
}


/* ============================================================ tipos de arquivo */
const FT = [
  [/^(js|mjs|cjs|jsx)$/, '#e5c07b', 'fileCode', 'javascript'], [/^(ts|tsx)$/, '#6aa5e8', 'fileCode', 'typescript'],
  [/^py$/, '#5fa8d3', 'fileCode', 'python'], [/^(c|h)$/, '#8fa3c0', 'fileCode', 'c'], [/^(cpp|cc|hpp|cxx)$/, '#6c8fd8', 'fileCode', 'cpp'],
  [/^cs$/, '#9b7fe0', 'fileCode', 'csharp'], [/^java$/, '#e0875f', 'fileCode', 'java'], [/^go$/, '#5fc4d6', 'fileCode', 'go'],
  [/^rs$/, '#d98b5f', 'fileCode', 'rust'], [/^(rb)$/, '#d65f5f', 'fileCode', 'ruby'], [/^php$/, '#8f8fd6', 'fileCode', 'php'],
  [/^(sh|bash|zsh)$/, '#8cc497', 'terminal', 'bash'], [/^(ps1|psm1)$/, '#5f9fd6', 'terminal', 'powershell'], [/^(bat|cmd)$/, '#8cc497', 'terminal', 'dos'],
  [/^(html|htm)$/, '#e57d5f', 'fileCode', 'xml'], [/^(css|scss|less)$/, '#6a9fe8', 'fileCode', 'css'], [/^(vue|svelte)$/, '#6cc490', 'fileCode', 'xml'],
  [/^(json|jsonc)$/, '#d4a84b', 'braces', 'json'], [/^(yml|yaml|toml|ini|cfg|conf|env)$/, '#b39ddb', 'fileText', 'yaml'],
  [/^(xml|svg)$/, '#e57d5f', 'fileCode', 'xml'], [/^(md|markdown|mdx)$/, '#9fb3c8', 'fileText', 'markdown'], [/^(txt|log|rtf)$/, '#9aa3b5', 'fileText', 'plaintext'],
  [/^sql$/, '#e5c07b', 'table', 'sql'], [/^(csv|tsv|xls|xlsx|ods)$/, '#6cc490', 'table', ''],
  [/^(doc|docx|odt)$/, '#5f8fe0', 'fileText', ''], [/^pdf$/, '#e06666', 'fileText', ''], [/^(ppt|pptx|odp)$/, '#e0875f', 'fileText', ''],
  [/^(png|jpe?g|gif|webp|bmp|ico|tiff?|heic|avif)$/, '#c48fe0', 'image', ''], [/^(mp4|mkv|mov|avi|webm|wmv)$/, '#e08fb3', 'film', ''],
  [/^(mp3|wav|flac|ogg|m4a|aac)$/, '#e08fb3', 'music', ''], [/^(zip|rar|7z|tar|gz|bz2|xz)$/, '#c9a77a', 'archive', ''],
  [/^(gguf|bin|safetensors|pt|onnx)$/, '#d4a84b', 'memory', ''], [/^(exe|dll|msi|so)$/, '#9aa3b5', 'gear', ''],
];
function ftype(name, isDir) {
  if (isDir) return { color: 'var(--brass)', icon: 'folder', lang: '' };
  const e = extOf(name);
  for (const [re, color, icon, lang] of FT) if (re.test(e)) return { color, icon, lang };
  return { color: 'var(--muted)', icon: 'file', lang: '' };
}
const LANG_ALIAS = { js: 'javascript', ts: 'typescript', py: 'python', sh: 'bash', shell: 'bash', ps1: 'powershell', ps: 'powershell', yml: 'yaml', html: 'xml', vue: 'xml', md: 'markdown', 'c++': 'cpp', 'c#': 'csharp', cs: 'csharp', rs: 'rust', bat: 'dos', cmd: 'dos', text: 'plaintext', txt: 'plaintext', jsonc: 'json' };
let LANG_NAME;
localizeData(() => {
  LANG_NAME = { javascript: L('JavaScript'), typescript: L('TypeScript'), python: L('Python'), bash: L('Bash'), powershell: L('PowerShell'), json: 'JSON', yaml: 'YAML', xml: 'HTML', css: 'CSS', markdown: L('Markdown'), cpp: 'C++', c: 'C', csharp: 'C#', java: L('Java'), go: L('Go'), rust: L('Rust'), sql: 'SQL', dos: L('Batch'), plaintext: L('Texto'), php: 'PHP', ruby: L('Ruby'), mermaid: L('Diagrama') };
});
const LANG_COLOR = { javascript: '#e5c07b', typescript: '#6aa5e8', python: '#5fa8d3', bash: '#8cc497', powershell: '#5f9fd6', json: '#d4a84b', yaml: '#b39ddb', xml: '#e57d5f', css: '#6a9fe8', markdown: '#9fb3c8', cpp: '#6c8fd8', c: '#8fa3c0', csharp: '#9b7fe0', java: '#e0875f', go: '#5fc4d6', rust: '#d98b5f', sql: '#e5c07b', dos: '#8cc497' };

/* ============================================================ código e markdown */
function highlight(text, lang) {
  lang = LANG_ALIAS[lang] || lang;
  try {
    if (lang && window.hljs?.getLanguage(lang)) return { html: hljs.highlight(text, { language: lang, ignoreIllegals: true }).value, lang };
    if (!lang && window.hljs && text.length < 15000) {
      const r = hljs.highlightAuto(text, ['javascript', 'typescript', 'python', 'bash', 'powershell', 'json', 'xml', 'css', 'cpp', 'csharp', 'java', 'go', 'rust', 'sql', 'yaml', 'markdown']);
      if (r.relevance > 6) return { html: r.value, lang: r.language };
    }
  } catch { /* cai para texto puro */ }
  return { html: esc(text), lang: lang || '' };
}

// Blocos que a pessoa abriu com "Mostrar tudo": continuam abertos quando a conversa é redesenhada.
const CODE_OPEN = new Set();
function codeKey(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return text.length + '-' + (h >>> 0).toString(36);
}

function codeHTML(text, lang, { title, collapse } = {}) {
  const r = highlight(text.replace(/\n$/, ''), (lang || '').toLowerCase());
  const label = title || LANG_NAME[r.lang] || r.lang || L('Texto');
  const lines = text.split('\n').length;
  const key = codeKey(text);
  const big = collapse && lines > 18;
  const col = big && !CODE_OPEN.has(key);
  // HTML e SVG: abas Visualizar / Código e a prévia isolada (09-previa.js)
  const pv = !title && typeof prevCodeParts === 'function' ? prevCodeParts(key, text, (lang || '').toLowerCase() || r.lang) : null;
  return `<div class="code${col ? ' collapsed' : ''}${big && !col ? ' expanded' : ''}${pv ? pv.cls : ''}" data-code="${key}"><div class="code-head"><span class="code-lang" style="--lang:${LANG_COLOR[r.lang] || 'var(--muted)'}"><i></i>${esc(label)}</span>${pv ? pv.tabs : ''}<span class="spacer"></span><span class="code-lines">${lines} ${lines === 1 ? L('linha') : L('linhas')}</span>${pv ? pv.tools : ''}<button class="copy-btn" data-copy="1">${svg('copy')}<span>${L('Copiar')}</span></button></div>${pv ? pv.box : ''}<pre><code class="hljs">${r.html}</code></pre>${col ? `<button class="code-more" data-expand="1">${L('Mostrar tudo')}</button>` : ''}</div>`;
}

if (window.marked) {
  marked.use({
    gfm: true,
    breaks: false,
    renderer: { code(tok) { return codeHTML(tok.text || '', String(tok.lang || '').split(/\s/)[0]); } },
  });
}
const mdCache = new Map();
function md(text) {
  if (!text) return '';
  const hit = mdCache.get(text);
  if (hit) return hit;
  let html;
  try { html = mdParse(text); } catch (e) {
    // uma falha (de um bloco de código, de uma extensão) não pode virar a resposta inteira em texto cru: registra,
    // tenta de novo sem o desenho próprio dos blocos de código e, em último caso, guarda parágrafos, negrito e
    // itálico. O resultado da falha não entra no cache: na próxima vez tenta de novo.
    console.error('md', e);
    MD_FAIL.last = { at: Date.now(), error: String(e?.stack || e), size: text.length };
    try { return mdParse(text, true); } catch { return mdPlain(text); }
  }
  if (mdCache.size > 400) mdCache.clear();
  mdCache.set(text, html);
  return html;
}
const MD_FAIL = { last: null };
const MD_ATTR = ['data-copy', 'data-expand', 'data-code', 'data-prevact', 'data-keep', 'data-lang'];
function mdParse(text, plainCode = false) {
  const out = plainCode
    ? marked.parse(text, { renderer: Object.assign(new marked.Renderer(), { code: (tok) => `<pre><code>${esc(tok.text || '')}</code></pre>` }) })
    : marked.parse(text);
  if (typeof out !== 'string') throw new Error('marked.parse não devolveu texto');
  return DOMPurify.sanitize(out, { ADD_ATTR: MD_ATTR });
}
/** Último recurso, sem o marked: parágrafos, quebras, negrito, itálico e código em linha. */
function mdPlain(text) {
  const inline = (s) => esc(s)
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return String(text).split(/\n{2,}/).filter((p) => p.trim()).map((p) => `<p>${inline(p).replace(/\n/g, '<br>')}</p>`).join('\n');
}

/**
 * Markdown de um texto que ainda está chegando: os parágrafos já completos são
 * convertidos uma vez só (cache); a cada atualização só o trecho final é refeito.
 * Bloco de código ainda aberto vai como texto simples (sem colorir) até fechar.
 */
const MDL = { prefix: '', html: '' };
function mdLive(text) {
  if (!text) return '';
  let inFence = false; let cut = 0; let i = 0;
  const re = /^(```|~~~)|\n\n/gm;
  let m;
  while ((m = re.exec(text))) {
    if (m[1]) inFence = !inFence;
    else if (!inFence) cut = m.index + 2;
    i = re.lastIndex;
  }
  // o começo já convertido não é refeito a cada parágrafo novo: só o pedaço entre o último corte e este
  let head = '';
  if (cut > 0) {
    if (MDL.prefix && cut >= MDL.prefix.length && text.startsWith(MDL.prefix)) {
      if (cut > MDL.prefix.length) { MDL.html += md(text.slice(MDL.prefix.length, cut)); MDL.prefix = text.slice(0, cut); }
    } else { MDL.prefix = text.slice(0, cut); MDL.html = md(MDL.prefix); }
    head = MDL.html;
  }
  const tail = text.slice(cut);
  if (!tail) return head;
  const fenceOpen = /^(```|~~~)/m.test(tail) && (tail.match(/^(```|~~~)/gm) || []).length % 2 === 1;
  if (fenceOpen) {
    const at = tail.search(/^(```|~~~)/m);
    const before = tail.slice(0, at);
    const code = tail.slice(at).replace(/^(```|~~~)[^\n]*\n?/, '');
    return head + (before.trim() ? md(before) : '') + `<div class="code live"><pre><code>${esc(code)}</code></pre></div>`;
  }
  return head + md(tail);
}

document.addEventListener('click', (e) => {
  const cb = e.target.closest('.copy-btn');
  if (cb) {
    const code = cb.closest('.code')?.querySelector('pre')?.innerText ?? cb.dataset.text ?? '';
    navigator.clipboard.writeText(code).then(() => {
      cb.classList.add('done'); const s = cb.querySelector('span'); if (s) s.textContent = L('Copiado');
      setTimeout(() => { cb.classList.remove('done'); if (s) s.textContent = L('Copiar'); }, 1400);
    });
    return;
  }
  const ex = e.target.closest('[data-expand]');
  if (ex) {
    const box = ex.closest('.code');
    if (box.dataset.code) CODE_OPEN.add(box.dataset.code);
    box.classList.remove('collapsed'); box.classList.add('expanded'); ex.remove();
  }
});

/* ============================================================ estado */
const TOOL_GROUPS = ['read', 'write', 'edit', 'shell', 'code', 'web', 'browser', 'computer', 'history', 'toolsearch', 'explore', 'ask', 'todo', 'notebook', 'interface', 'video', 'kb', 'peers', 'memory', 'schedule', 'artifact', 'coord', 'email', 'monitor', 'image', 'image_ai'];
/* id -> impressão digital do JSON da última versão gravada. Antes guardava o JSON inteiro de cada conversa, o que
   dobrava a memória de todas elas; a impressão (FNV-1a de 53 bits + o tamanho) basta para saber se mudou. */
const CONV_SAVED = new Map();
function convSig(js) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < js.length; i++) {
    const c = js.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822519);
  }
  return js.length + ':' + (h1 >>> 0).toString(36) + ((h2 >>> 0) & 0x1fffff).toString(36);
}
const DEFAULT_SETTINGS = { systemPrompt: '', temperature: '', topP: '', maxTokens: '', maxSteps: 40, approval: 'writes', auditor: false, auditMax: 'baixo', auditMcp: false, auditPolicy: '', theme: 'light', showThinking: true, vision: 'auto', explorerSteps: 20, maxConcurrentExplorers: 0, performanceProfile: 'balanced', autoCompact: true, compactAt: 75, compactMode: 'meio', lazyLoad: true, autoRoute: true, autoLevel: 'equilibrado', autoSkill: 'ask', projMap: false, projSummary: false, tools: Object.fromEntries(TOOL_GROUPS.map((g) => [g, g !== 'interface' && g !== 'email' && g !== 'monitor' && g !== 'image' && g !== 'image_ai'])) };
const observeState = window.StudioChat.observeState;
const planPreferences = observeState({ collapsed: store.get('todosShut', {}) });
// Mensagens antigas recebem identidade determinística na primeira sincronização.
const restoredMessages = new WeakSet();
function observeConversation(conversation) {
  for (const m of conversation.messages || []) if (m && !m.syncId) restoredMessages.add(m);
  conversation.messages = observeState(conversation.messages);
  if (conversation.bg) conversation.bg = observeState(conversation.bg);
  if (conversation.goal) conversation.goal = observeState(conversation.goal);
  if (conversation.orch) conversation.orch = observeState(conversation.orch);
  if (Array.isArray(conversation.queue) && conversation.queue.some((item) => !item.id)) {
    conversation.queue = conversation.queue.map((item) => item.id ? item : { ...item, id: uid() });
  }
  return observeState(conversation);
}

const S = observeState({
  pauseAutomations: store.get('pauseAutomations', false),
  view: 'chat',
  convs: observeState(loadConvs().map(observeConversation)),
  curId: store.get('cur', null),
  sel: { skills: [], mcp: [], builtin: true, ...store.get('sel', {}) },
  settings: (() => { const s = { ...DEFAULT_SETTINGS, ...store.get('settings', {}) }; s.tools = { ...DEFAULT_SETTINGS.tools, ...(s.tools || {}) }; return observeState(s); })(),
  vision: false,
  routeMisses: store.get('rotas', []),
  nCtx: 0,
  refs: [],
  projects: store.get('projects', []),
  personas: store.get('personas', null),
  tags: store.get('tags', []),
  tagFilter: store.get('tagFilter', null),
  draftPersona: undefined,
  draftModel: undefined,
  models: observeState({ models: [], active: null, found: [] }),
  runs: observeState(new Map()), // id da conversa -> AbortController
  stoppingRuns: observeState(new WeakSet()),
  waiting: observeState(new Set()), // conversas esperando permissão
  approvals: new Map(),
  openTools: new Set(),
  skills: [],
  mcp: [],
  info: observeState({}),
  health: { status: 'unknown' },
  model: '',
  ws: { path: '', expanded: new Set(store.get('wsExpanded', [])), fresh: new Set(), cache: new Map(), selected: null },
});

function running(c) { return !!c && S.runs.has(c.id); }
function cur() { return S.convs.find((c) => c.id === S.curId) || null; }
/* Cada conversa é uma chave (c-<id> → dados\ui\c-<id>.json) e a ordem fica em convOrder. Salvar grava só as
   conversas que mudaram, em vez de todas juntas a cada pedaço de resposta. Enquanto uma resposta chega, só as
   conversas em andamento e a aberta são comparadas; as outras entram na próxima passada completa. */
function convKeyOk(id) { return /^[A-Za-z0-9_-]{1,60}$/.test(String(id || '')); }
function loadConvs() {
  const order = store.get('convOrder', null);
  let list;
  if (Array.isArray(order)) {
    // a ordem é uma chave só: se o PC e a nuvem criaram conversas ao mesmo tempo, a ordem de um lado não tem as
    // do outro. Toda conversa guardada entra, mesmo fora da ordem (a lista ordena pela última mudança).
    const ids = [...order];
    const seen = new Set(ids);
    for (const k of Object.keys(UI.srv)) if (k.startsWith('c-') && !UI.srv[k].del && !seen.has(k.slice(2))) { ids.push(k.slice(2)); seen.add(k.slice(2)); }
    list = ids.map((id) => store.get('c-' + id, null)).filter((c) => c && Array.isArray(c.messages));
    for (const c of list) CONV_SAVED.set(c.id, convSig(JSON.stringify(c)));
  } else {
    // formato antigo (todas numa chave só): passa para uma por conversa no primeiro salvamento
    list = store.get('convs', []);
    if (list.length) setTimeout(() => { saveConvsNow(true); try { localStorage.removeItem('studio.convs'); } catch { /* sem acesso */ } }, 1500);
  }
  for (const c of list) if (!convKeyOk(c.id)) c.id = uid();
  // agente gravado como rodando na sessão anterior sem o executor (que sobrevive a recarregar): a execução era desta
  // página e acabou. Fica parado, em vez de um cronômetro que não para e um ponto "trabalhando" sem trabalho
  for (const c of list) {
    const st = c.agentOf?.state;
    if ((st === 'running' || st === 'queued') && !(c.bg?.state === 'running' || c.bg?.state === 'queued'))
      c.agentOf = { ...c.agentOf, state: 'stopped', lost: true };
  }
  return list;
}
function saveConvsNow(full) {
  // campos que começam com _ (imagens, progresso, estado da sessão) não vão para o disco,
  // nem nas mensagens nem na conversa (um Map salvo vira {} e quebra ao recarregar)
  const strip = (m) => Object.fromEntries(Object.entries(m).filter(([k]) => !k.startsWith('_')));
  const quick = !full && S.runs.size > 0;
  const ids = [];
  for (const c of S.convs) {
    ids.push(c.id);
    if (quick && !S.runs.has(c.id) && c.id !== S.curId && CONV_SAVED.has(c.id)) continue;
    // O ID sobrevive ao streaming e a edições sem depender da posição.
    for (const m of c.messages) if (!m.syncId && !restoredMessages.has(m)) m.syncId = uid();
    const obj = { ...strip(c), messages: c.messages.map(strip) };
    const sig = convSig(JSON.stringify(obj));
    if (CONV_SAVED.get(c.id) !== sig) { CONV_SAVED.set(c.id, sig); store.set('c-' + c.id, obj); }
  }
  const keep = new Set(ids);
  for (const id of [...CONV_SAVED.keys()]) if (!keep.has(id)) { CONV_SAVED.delete(id); store.del('c-' + id); }
  if (JSON.stringify(ids) !== JSON.stringify(store.get('convOrder', null))) store.set('convOrder', ids);
  if (store.get('cur', null) !== S.curId) store.set('cur', S.curId);
}
const saveConvs = debounce(() => saveConvsNow(false), 400);
function saveSel() { store.set('sel', S.sel); saveKit(); }

/* ------------------------------------------------------------ seleção salva por modelo */
// Cada modelo guarda as habilidades, conectores e ferramentas internas que estavam marcados.
// Trocar o modelo de uma conversa (ou abrir uma conversa de outro modelo) traz a seleção dele.
function kitModelId() { return convModel(cur())?.id || null; }
function saveKit(id = kitModelId()) {
  if (!id) return;
  const kits = store.get('modelKits', {});
  kits[id] = { skills: [...S.sel.skills], mcp: [...S.sel.mcp], builtin: S.sel.builtin, tools: { ...S.settings.tools } };
  store.set('modelKits', kits);
}
function applyKit(id, announce) {
  const k = id && store.get('modelKits', {})[id];
  if (!k) return false;
  const same = JSON.stringify([k.skills, k.mcp, k.tools]) === JSON.stringify([S.sel.skills, S.sel.mcp, S.settings.tools]);
  S.sel.skills = [...(k.skills || [])]; S.sel.mcp = [...(k.mcp || [])];
  if (k.builtin !== undefined) S.sel.builtin = k.builtin;
  if (k.tools) S.settings.tools = { ...S.settings.tools, ...k.tools };
  store.set('sel', S.sel); store.set('settings', S.settings);
  updatePickers();
  if (announce && !same) {
    const n = S.sel.skills.length; const m = S.sel.mcp.length;
    toast(L('Seleção de {0}: {1} habilidade{2}, {3} conector{4}', modelById(id)?.name || L('modelo'), n, n === 1 ? '' : 's', m, m === 1 ? '' : 'es'));
  }
  return true;
}

let themeTimer;
function applyTheme() {
  const root = document.documentElement;
  root.dataset.motion = S.settings.motion || 'fluid';
  window.StudioChat?.finishIfReduced();
  document.documentElement.dataset.density = S.settings.density || 'comfortable';
  let t = S.settings.theme;
  if (t === 'auto') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  if (root.dataset.theme && root.dataset.theme !== t && !prefersReducedMotion()) {
    root.classList.add('theme-switch');
    clearTimeout(themeTimer);
    themeTimer = setTimeout(() => root.classList.remove('theme-switch'), 350);
  }
  root.dataset.theme = t;
  // paleta (cores, fontes e estilos): a de sempre (verde-petróleo) ou Cobalto, adaptada do OpenWorker
  if (S.settings.palette === 'cobalt') root.dataset.palette = 'cobalt'; else delete root.dataset.palette;
  document.documentElement.classList.toggle('clean', S.settings.cleanUI !== false);
}

/* ============================================================ navegação */
/** No celular a lista e o painel ficam um embaixo do outro: ao escolher na lista, rola até o painel. */
function narrowScrollTo(sel) {
  if (!matchMedia('(max-width: 760px)').matches) return;
  requestAnimationFrame(() => $(sel)?.scrollIntoView({ behavior: scrollMotion(), block: 'start' }));
}

const paneScroll = new Map();
const paneKey = view => view === 'settings' ? 'set:' + store.get('setPage') : view;
function setView(v) {
  const legacyCalendar = v === 'calendar';
  if (legacyCalendar) v = 'bots';
  const previous = S.view;
  if (previous === 'mesa' && v !== 'mesa') unmountMesa();
  const active = $('.view.active');
  if (previous !== v && active?.id === 'view-settings') paneScroll.set(paneKey(previous), $('#view-settings').scrollTop);
  if (S.view === 'bots' && v !== 'bots') setBotFileTarget(null);
  S.view = v;
  if (navigation) navigation.active = v;
  placeSideButton();
  if (S.sideDrawer) toggleSide(false);
  if (v !== 'chat' && S.wsDrawer) closeDrawers();
  const inSet = v === 'settings' || SET_EMBED.some(([id]) => id === v);
  $$('.view').forEach((s) => s.classList.toggle('active', s.id === (inSet ? 'view-settings' : 'view-' + v)));
  if (inSet) {
    $('#settings-form').hidden = v !== 'settings';
    $$('.set-embed').forEach((e) => { e.hidden = e.dataset.v !== v; });
    if (v !== 'settings') { if (!SET_PAGES.length) renderSettings(); drawSetNav('v:' + v); }
  }
  if (previous !== v && active) {
    const next = $('.view.active');
    const forward = next === active || (next && active.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING);
    window.StudioChat.slidePane(inSet ? $('#set-pane') : next?.querySelector(':scope > .page'), forward, 'view-switch');
  }
  if (v === 'skills') renderSkillsPage();
  if (v === 'mcp') renderMcpPage();
  if (v === 'plugins') renderPluginsPage();
  if (v === 'settings') renderSettings();
  if (v === 'personas') renderPersonasPage();
  if (v === 'tools') renderToolsPage();
  if (v === 'server') renderServerPage();
  if (v === 'artifacts') renderArtifactsPage();
  if (v === 'procs') renderProcsPage();
  if (v === 'coord') renderCoordPage();
  if (v === 'bots') { renderBotsPage(); showBotTab(legacyCalendar ? 'agenda' : 'mine'); }
  if (v === 'mesa') renderMesa();
  if (v === 'publicar') renderPublicarPage();
  if (v === 'addons') renderAddonsPage();
  if (v === 'videos') renderVideos();
  if (inSet && previous !== v) $('#view-settings').scrollTop = paneScroll.get(paneKey(v)) || 0;
  if (v === 'chat') {
    renderConvList();
    if (chatLocaleDirty) renderMessages();
    setTimeout(() => focusEditor(), 20);
  }
}
