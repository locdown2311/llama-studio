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

// Retomada local sob demanda. Só as correções explícitas são salvas na conversa.
// Nenhum trecho é incluído no prompt de sistema ou enviado em segundo plano.
function resumeSections(c) {
  const sections = {
    request: { label: L('Último pedido') },
    decisions: { label: L('Decisões') },
    changes: { label: L('Arquivos alterados') },
    reply: { label: L('Última resposta') },
    next: { label: L('Próximos passos') },
  };
  const files = new Set();
  const calls = new Map();
  const decisions = [];
  const sources = {};
  function source(key, index) {
    const refs = sources[key] ||= [];
    if (!refs.includes(index)) refs.push(index);
  }
  for (const [i, m] of c.messages.entries()) {
    if (m.hidden || m.note) continue;
    if (m.role === 'assistant') for (const t of m.tool_calls || []) {
      if (t?.id && t.function) calls.set(t.id, t.function);
    }
    if (m.role === 'tool') {
      const call = calls.get(m.tool_call_id);
      if (!call || m.undone || m.isError || (m.status && m.status !== 'ok')) continue;
      if (call.name === 'update_todos') sources.next = [i];
      if (!m.cps?.length && !FILE_MUT.has(call.name)) continue;
      const args = parseArgs(call.arguments);
      if (typeof args?.path === 'string' && args.path) {
        files.add(args.path);
        source('changes', i);
      }
      continue;
    }
    if (m.role !== 'user' && m.role !== 'assistant') continue;
    const raw = m.parts?.length ? m.parts.filter(p => p.t === 'text').map(p => p.v).join(' ') : m.content;
    if (typeof raw !== 'string') continue;
    const text = (m.role === 'assistant' ? splitThink(raw).text : raw).trim();
    if (!text) continue;
    if (m.role === 'user' || (!m.tool_calls?.length && !m.looped && (m.t1 || !running(c)))) {
      const key = m.role === 'user' ? 'request' : 'reply';
      sections[key].text = clipText(text, 800);
      sources[key] = [i];
    }
    // Só identificar decisões explicitamente rotuladas fora de blocos de código.
    for (const line of text.replace(/`{3}[\s\S]*?(?:`{3}|$)/g, '').split('\n')) {
      const match = line.replace(/^[\s#>*-]+/, '').match(/^(?:decisões|decisão|decisions?|决定|决策)\**\s*[:：]\**\s*(.+)/i);
      if (match) decisions.push({ index:i, text:clipText(match[1], 300) });
    }
  }
  const recent = decisions.slice(-5);
  sections.decisions.text = recent.map(d => d.text).join('\n');
  for (const d of recent) source('decisions', d.index);
  sections.changes.text = [...files].join('\n');
  sections.next.text = (c.todos || []).filter(t => t.status !== 'done').map(t => t.text).join('\n');
  if (!sections.next.text) delete sources.next;
  return Object.entries(sections).map(([key, field]) => ({
    key, label: field.label, text: field.text || '', refs: sources[key] || [],
  }));
}

function showResume(c) {
  if (!memOn() || !c || cur()?.id !== c.id) return;
  const project = c.projectId || null;
  const active = () => memOn() && cur()?.id === c.id && (c.projectId || null) === project && S.view === 'chat';
  const saved = c.resume?.id === c.id && c.resume.project === project ? c.resume.edits || {} : {};
  const fields = resumeSections(c);
  for (const f of fields) f.changed = !!saved[f.key] && saved[f.key].origin !== codeKey(f.text);
  const refs = new Map(fields.flatMap(f => f.refs.map(i => [i, c.messages[i]])));
  const labels = {
    title: L('Retomar conversa'), hint: L('Prévia local. As correções salvas ficam nesta conversa e substituem os trechos automáticos. Revise antes de enviar.'),
    changed: L('A origem mudou desde a sua correção.'), reset: L('Restaurar trecho automático'),
    saveFirst: L('Salve as correções antes de abrir a origem.'), source: L('Ver origem'), save: L('Salvar'), discard: L('Descartar correções'), insert: L('Adicionar ao rascunho'),
    close: L('Fechar'), invalid: L('A conversa mudou ou a memória foi desativada. Reabra a retomada.'),
  };
  modal({ title: labels.title, editor: {
    type: 'resume', labels, fields, saved,
    jump(index, close) {
      if (!active() || refs.get(index) !== c.messages[index]) return false;
      const block = blocksOf(c).find(b => b.msgs.includes(c.messages[index]));
      if (!block) return false;
      close();
      jumpTo(block.start, c.messages[index].tool_call_id);
      return true;
    },
    apply(values, mode, close) {
      if (!active()) return false;
      if (mode !== 'discard' && resumeSections(c).some((f, i) => f.text !== fields[i].text)) return false;
      if (mode === 'insert') {
        const text = fields.filter(f => values[f.key].trim()).map(f => f.label + '\n' + values[f.key].trim()).join('\n\n');
        if (!text) return false;
        close();
        const ed = editor();
        ed.append(document.createTextNode((readEditor().length ? '\n\n' : '') + text));
        ed.dispatchEvent(new Event('input', { bubbles:true }));
        focusEditor(true);
        return true;
      }
      const edits = {};
      if (mode === 'save') for (const f of fields) {
        if (values[f.key] !== f.text) edits[f.key] = saved[f.key]?.value === values[f.key] ? saved[f.key] : { value:values[f.key], origin:codeKey(f.text) };
      }
      if (Object.keys(edits).length) c.resume = { id:c.id, project, edits };
      else delete c.resume;
      saveConvs();
      close();
      return true;
    },
  } });
}

/* Transferência explícita de um turno interrompido. Os resultados permanecem
   no histórico sincronizado, referenciados por posição e ID da chamada. */
function transferLabel(c) {
  if (!c.transfer) return S.info.cloud ? L('Transferir para o PC') : L('Transferir para o Cloud');
  return c.transfer.cloud === !!S.info.cloud ? L('Cancelar transferência') : L('Retomar neste dispositivo');
}

function transferEvidence(c) {
  const calls = new Map(), results = [];
  const uncertain = () => { throw new Error(L('Há ações sem confirmação. Confira o resultado antes de transferir.')); };
  const last = c.messages.findLastIndex(m => m.role === 'user' && !m.hidden);
  for (let i = Math.max(0, last); i < c.messages.length; i++) {
    const m = c.messages[i];
    if (m.streaming) uncertain();
    if (m.role === 'assistant') for (const call of m.tool_calls || []) {
      if (!call.id || !call.function?.name || calls.has(call.id)) uncertain();
      calls.set(call.id, call.function.name);
    }
    if (m.role !== 'tool') continue;
    const name = calls.get(m.tool_call_id);
    if (!name || m.status !== 'ok' || m.isError || m.undone) uncertain();
    results.push({ index:i, id:m.tool_call_id, name });
    calls.delete(m.tool_call_id);
  }
  if (calls.size) uncertain();
  return results;
}

function transferRemaining(c) {
  const last = c.messages.findLastIndex(m => m.role === 'user' && !m.hidden);
  const used = c.messages.slice(Math.max(last, 0)).filter(m => m.role === 'assistant').length;
  const budget = c.stepBudget || { limit:Number(S.settings.maxSteps) || 40, used };
  const remaining = budget.limit - budget.used;
  if (!Number.isSafeInteger(remaining) || remaining < 1) throw new Error(L('O limite de passos desta tarefa foi atingido.'));
  return remaining;
}

async function transferResources(c, saved) {
  if (chatReadiness(c) || !saved.model || !modelById(saved.model) || convModel(c)?.id !== saved.model)
    throw new Error(L('Selecione e conecte o modelo de origem antes de retomar.'));
  const selected = activeSel(c);
  const mcp = selected.mcp.filter(n => S.mcp.some(s => s.name === n && s.status === 'connected'));
  const catalog = await api('/api/tools', { groups: enabledGroups(), skills:selected.skills, mcp, lazy:false, full:mcp });
  const available = new Set((catalog.tools || []).map(t => t.function?.name));
  const missing = [...new Set(saved.results.map(r => r.name).filter(n => !available.has(n)))];
  if (missing.length) throw new Error(L('Ferramentas indisponíveis neste dispositivo: {0}', missing.join(', ')));
}

async function transferConversation(c) {
  if (c._transferring) return;
  c._transferring = true;
  const current = () => cur() === c && !running(c) && !c.bg && !c.queue?.length && !c.botId && !c.agentOf &&
    !c.orch && !c.coord && !c.goal && S.view === 'chat';
  const saved = c.transfer;
  const cloud = !!S.info.cloud;
  const cancel = saved && saved.cloud === cloud;
  const label = transferLabel(c);
  const changed = L('A conversa, o plano ou os arquivos mudaram. Sincronize e confira a origem.');
  const request = op => api('/api/cloud/transfer', { op, id:c.id, workspace:workspaceSyncId(c), path:wsOf(c), nonce:saved?.nonce });
  try {
    if (!current() && !cancel) throw new Error(L('Use uma conversa individual parada e sem mensagens na fila.'));
    if (cancel) {
      if (!await confirmBox(label, label) || cur() !== c || running(c)) return;
      await request('cancel');
      delete c.transfer;
      await uiFlush();
      renderChatTitle();
      return;
    }
    await uiFlush();
    if (UI.timers.has('c-' + c.id)) throw new Error(changed);
    const results = transferEvidence(c);
    const plan = (c.todos || []).map(t => ({ text:t.text, status:t.status }));
    const remaining = saved ? saved.remaining : transferRemaining(c);
    if (!Number.isSafeInteger(remaining) || remaining < 1) throw new Error(changed);
    if (c.forkWs?.dir || (!workspaceSyncId(c) && results.some(r => FILE_MUT.has(r.name))))
      throw new Error(L('Sincronize a pasta desta conversa antes de transferir.'));
    const model = convModel(c)?.id;
    if (!model) throw new Error(L('Selecione e conecte o modelo de origem antes de retomar.'));
    if (saved) {
      if (saved.id !== c.id || saved.version !== 1 || saved.remaining > transferRemaining(c) ||
          JSON.stringify(saved.results.map(({ index, id, name }) => ({ index, id, name }))) !== JSON.stringify(results) ||
          JSON.stringify(saved.plan.map(({ text, status }) => ({ text, status }))) !== JSON.stringify(plan)) throw new Error(changed);
      await transferResources(c, saved);
    }
    const revision = await request(saved ? 'review' : 'prepare');
    const summary = L('Modelo {0} · {1} passos restantes · {2} resultados confirmados · {3} arquivos', model, remaining, results.length, revision.files?.count || 0);
    const pending = plan.filter(t => t.status !== 'done').map(t => t.text).join('\n');
    const hint = saved ? L('A continuação pedirá aprovação para usar ferramentas.') : L('Aguarde a sincronização e abra esta conversa no destino.');
    if (!await confirmBox([summary, clipText(pending, 600), hint].filter(Boolean).join('\n\n'), label)) return;
    if (!current() || convModel(c)?.id !== model) throw new Error(changed);
    await uiFlush();
    if (!saved) {
      const fresh = await request('prepare');
      if (JSON.stringify(fresh) !== JSON.stringify(revision)) throw new Error(changed);
      c.transfer = { id:c.id, version:1, nonce:uid() + uid(), cloud, model, remaining, plan, results, revision };
      await uiFlush();
      renderChatTitle();
      if (UI.timers.has('c-' + c.id)) throw new Error(changed);
      toast(hint);
      return;
    }
    await transferResources(c, saved);
    const accepted = await request('claim');
    if (!accepted.ok || !current()) throw new Error(changed);
    delete c.transfer;
    c.autoApprove = false;
    c.approval = 'all';
    c._transferLimit = remaining;
    const content = L('Continue do último ponto confirmado. Confira os resultados anteriores e execute apenas o que falta.');
    try { await submit(c, { content, parts:[{ t:'text', v:content }], refs:[], noBg:true, transfer:true }); }
    finally { delete c._transferLimit; await uiFlush(); }
  } catch (error) {
    const hints = {
      transfer_changed:changed, transfer_invalid:changed,
      transfer_link:L('Vincule o PC ao Cloud e ative a conexão.'),
      transfer_busy:L('O Hub ou a tarefa está indisponível. Tente novamente.'),
      transfer_uncertain:L('Entrega sem confirmação. Confira o histórico antes de tentar novamente.'),
      transfer_used:L('Esta transferência já foi processada. Sincronize a conversa.'),
      workspace_invalid:L('Sincronize a pasta desta conversa antes de transferir.'),
    };
    toast(hints[error.message] || error.message, 'err');
  } finally { delete c._transferring; }
}
