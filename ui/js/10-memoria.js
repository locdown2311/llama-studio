/* llama studio - memória entre conversas: fatos sobre você (valem em todas) e sobre cada projeto (só nas dele).
   O modelo guarda com a ferramenta memory (sozinho, se você deixar, ou quando você pede) e você revisa em
   Configurações → Memória. A lista entra no prompt de sistema da conversa no começo e fica congelada nela
   (assim o cache do servidor não se perde quando outra conversa guarda algo). */
'use strict';

S.memory = store.get('memory', []);
function saveMemory() { store.set('memory', S.memory); refreshMemorySettings(); }
function memOn() { return S.settings.memory !== false; }
function memAuto() { return S.settings.memoryAuto !== false; }
function memFor(conv) {
  const pid = projectOf(conv)?.id;
  return S.memory.filter((m) => m.scope === 'global' || (pid && m.scope === pid));
}

/** O bloco de memória do prompt de sistema (congelado na conversa). */
function memNote(conv) {
  if (!memOn()) return '';
  if (typeof conv.memNote === 'string') return conv.memNote;
  const list = memFor(conv);
  const rule = memAuto()
    ? L('Guarde com memory (action "save") o que valer para conversas futuras: preferências e fatos duradouros que o usuário contar sobre ele, como ele gosta das respostas, decisões do projeto. Uma frase curta e completa por item. Não guarde o que só vale para esta tarefa, nem senhas, chaves ou dados sensíveis. Quando ele pedir para esquecer, use action "forget" com o id.')
    : L('Só guarde com memory (action "save") quando o usuário pedir para lembrar de algo; para esquecer, action "forget" com o id.');
  const items = list.map((m) => `- [${m.id}] ${m.text}${m.scope !== 'global' ? L(' (projeto)') : ''}`).join('\n');
  conv.memNote = L('# Memória\nO que você sabe do usuário e deste projeto, de conversas anteriores. Use sem dizer que está usando.\n{0}\n\n{1}', items || L('(vazia)'), rule);
  return conv.memNote;
}

function runMemory(tctx, args) {
  const a = String(args?.action || '').toLowerCase();
  const conv = tctx.conv;
  if (a === 'list') {
    const list = memFor(conv);
    return { content: list.length ? list.map((m) => `- [${m.id}] ${m.text}${m.scope !== 'global' ? L(' (projeto)') : ''}`).join('\n') : L('A memória está vazia.') };
  }
  if (a === 'forget') {
    const ids = [].concat(args?.id || args?.ids || []).map(String);
    const before = S.memory.length;
    S.memory = S.memory.filter((m) => !ids.includes(m.id));
    if (S.memory.length === before) return { content: L('Nenhum item com esse id: {0}.', ids.join(', ')), isError: true };
    saveMemory();
    return { content: L('Esquecido ({0}).', before - S.memory.length) };
  }
  if (a === 'save') {
    const text = String(args?.text || '').trim().replace(/\s+/g, ' ');
    if (!text) return { content: L('Passe text com o que guardar.'), isError: true };
    if (text.length > 400) return { content: L('Longo demais: até 400 caracteres por item.'), isError: true };
    const proj = projectOf(conv);
    const scope = args?.scope === 'project' && proj ? proj.id : 'global';
    const dup = S.memory.find((m) => m.scope === scope && m.text.toLowerCase() === text.toLowerCase());
    if (dup) return { content: L('Já estava guardado [{0}].', dup.id) };
    // corrige em vez de duplicar: replaces troca um item antigo
    const old = args?.replaces ? S.memory.find((m) => m.id === String(args.replaces)) : null;
    if (old) { old.text = text; old.ts = Date.now(); saveMemory(); return { content: L('Atualizado [{0}].', old.id) }; }
    const id = 'm' + uid().slice(0, 6);
    S.memory.push({ id, text, scope, ts: Date.now(), conv: conv?.id || null });
    if (S.memory.length > 300) S.memory = S.memory.slice(-300);
    saveMemory();
    toast(L('Guardado na memória: {0}', text.slice(0, 80)));
    return { content: L('Guardado [{0}]{1}.', id, scope === 'global' ? '' : L(' (só neste projeto)')) };
  }
  return { content: L('action deve ser save, forget ou list.'), isError: true };
}

/** Página Memória das configurações. */
let memorySettings;
function memoryPage() {
  memorySettings ||= window.StudioChat.settingsItem({
    groups: [],
    labels: {
      example: L('Ex.: Prefiro respostas curtas e em tópicos.'), add: L('Adicionar'),
      edit: L('Editar'), remove: L('Esquecer'),
      empty: L('Nada guardado ainda. Diga numa conversa "lembre que..." ou deixe o modelo guardar sozinho.'),
    },
    icons: { add: svg('plus'), remove: svg('trash') },
    add(text) {
      S.memory.push({ id: 'm' + uid().slice(0, 6), text, scope: 'global', ts: Date.now(), conv: null });
      saveMemory();
    },
    edit(entry, input) {
      const m = S.memory.find(({ id }) => id === entry.id);
      if (!m) return;
      const text = input.value.trim();
      input.value = text || m.text;
      if (!text || text === m.text) return;
      m.text = text;
      m.ts = Date.now();
      saveMemory();
      toast(L('Salvo'));
    },
    remove(id) {
      S.memory = S.memory.filter((m) => m.id !== id);
      saveMemory();
    },
  });
  refreshMemorySettings();
  return memorySettings;
}

function refreshMemorySettings() {
  if (!memorySettings) return;
  const groups = new Map();
  for (const m of [...S.memory].sort((a, b) => b.ts - a.ts)) {
    if (!groups.has(m.scope)) {
      const title = m.scope === 'global' ? L('Sobre você (todas as conversas)') : L('Projeto: {0}', S.projects.find((p) => p.id === m.scope)?.name || L('apagado'));
      groups.set(m.scope, { id: m.scope, title, entries: [] });
    }
    groups.get(m.scope).entries.push({ id: m.id, text: m.text, time: new Date(m.ts).toLocaleString(), day: fmtStamp(m.ts).slice(0, 10) });
  }
  memorySettings.groups = [...groups.values()];
}
