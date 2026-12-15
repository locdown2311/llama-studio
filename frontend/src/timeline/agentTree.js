// Agentes chamados em seguida (agent_spawn de um agente só) viram uma árvore na linha do tempo: "Chamou N
// agentes" e uma linha ligando cada um. Um agente sozinho continua como passo comum.
export const isAgentStep = (s) => !!s?.tool?.group?.single;

export function treeParts(steps) {
  const out = [];
  for (const s of steps) {
    const last = out[out.length - 1];
    if (isAgentStep(s) && last?.tree) last.steps.push(s);
    else if (isAgentStep(s)) out.push({ tree: true, key: 'tree:' + s.key, steps: [s] });
    else out.push({ key: s.key, step: s });
  }
  return out.map((p) => (p.tree && p.steps.length < 2 ? { key: p.steps[0].key, step: p.steps[0] } : p));
}
