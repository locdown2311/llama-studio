// Testes dos recursos automáticos: confere que cada frase liga exatamente o esperado.
// Uso: node tests/rotas/run.mjs   (sai com erro se alguma frase ligar algo a mais ou a menos)
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const js = path.join(dir, '../../ui/js');
const src = fs.readdirSync(js).filter((f) => f.endsWith('.js')).sort().map((f) => fs.readFileSync(path.join(js, f), 'utf8')).join('\n');
const a = src.indexOf('const ROUTES = ['); const b = src.indexOf('async function autoRoute', a);
// L(): textos de tela (idioma); aqui basta o português
const { routeProfiles, routeExtras, routeCues, ROUTES } = new Function('const localizeData = (update) => update();\nconst L = (s, ...a) => s.replace(/\\{(\\d+)\\}/g, (m, i) => a[i] ?? "");\n' + src.slice(a, b) + '; return { routeProfiles, routeExtras, routeCues, ROUTES };')();
// o modo de pensar é do usuário: nenhum recurso automático troca
const thinking = ROUTES.filter((r) => 'think' in r).map((r) => r.id);
if (thinking.length) { console.error('Recursos automáticos que trocam o modo de pensar: ' + thinking.join(', ')); process.exit(1); }
if (/autoThink\s*=/.test(src)) { console.error('Algo ainda grava autoThink na conversa.'); process.exit(1); }
const diff = (got, exp) => [got.filter((x) => !exp.includes(x)), exp.filter((x) => !got.includes(x))];
let total = 0, ok = 0, extra = 0, miss = 0;
for (const f of ['treino', 'validacao1', 'validacao2', 'validacao4', 'extras', 'ingles', 'falsos', 'prompts-ruins']) {
  const mod = await import('./' + f + '.mjs');
  const { skills = [], mcps = [] } = mod;
  for (const [t, ep, em, es] of mod.default) {
    total++;
    const prof = routeProfiles(t, 'equilibrado', mcps);
    const d = [diff(prof.map((r) => r.id), ep)];
    if (em) {
      const ex = routeExtras(t, skills, mcps);
      const sk = [...new Set([...prof.flatMap((r) => (r.skills ? skills.filter((s) => r.skills.test(s.name + ' ' + s.id)).map((s) => s.id) : [])), ...ex.skills])];
      d.push(diff(ex.mcp, em), diff(sk, es));
    }
    const e = d.flatMap((x) => x[0]), m = d.flatMap((x) => x[1]);
    extra += e.length; miss += m.length;
    if (!e.length && !m.length) ok++; else console.log(`${f}: ${e.length ? '+' + e : ''} ${m.length ? '-' + m : ''} | ${t}`);
  }
}
console.log(`equilibrado: ${ok}/${total} frases certas · ligou a mais: ${extra} · faltou: ${miss}`);

// os outros níveis: cauteloso nunca pode ligar algo que o equilibrado não ligaria; liberal só mede
let cautExtra = 0, cautMiss = 0, libExtra = 0, libMiss = 0, n = 0;
for (const f of ['treino', 'validacao1', 'validacao2', 'validacao4', 'extras', 'ingles', 'falsos', 'prompts-ruins']) {
  const mod = await import('./' + f + '.mjs');
  for (const [t, ep] of mod.default) {
    n++;
    const c = routeProfiles(t, 'cauteloso', mod.mcps || []).map((r) => r.id); const l = routeProfiles(t, 'liberal', mod.mcps || []).map((r) => r.id);
    cautExtra += c.filter((x) => !ep.includes(x)).length; cautMiss += ep.filter((x) => !c.includes(x)).length;
    libExtra += l.filter((x) => !ep.includes(x)).length; libMiss += ep.filter((x) => !l.includes(x)).length;
  }
}
console.log(`cauteloso: ligou a mais ${cautExtra}, faltou ${cautMiss} · liberal: ligou a mais ${libExtra}, faltou ${libMiss} (em ${n} frases)`);
if (routeProfiles('investigue a função em 0x401000 no x64dbg', 'desligado').length) { console.log('desligado ligou algo'); process.exit(1); }
if (ok !== total || cautExtra) process.exitCode = 1;

// Correspondências por nome, descrição da ferramenta, sinais e exclusões.
const catalog = [
  { name: 'github', status: 'connected', tools: [{name:'list_issues'}] },
  { name: 'google-drive', status: 'connected' }, { name: 'roblox-studio', status: 'connected' },
  { name: 'office', status: 'connected', tools: [{name:'lookup', description:'List calendar events'}] },
];
const skills = [
  {id:'rev', name:'Revisão de código', description:'Analisa mudanças e aponta regressões'},
  {id:'game', name:'Roblox Studio', description:'Desenvolvimento de jogos em Luau'},
  {id:'doc', name:'Documentação interna', triggers:['parecer técnico']},
];
const cases = [
  ['Mostre as issues', ['github'], []],
  ['Liste os documentos do Drive', ['google-drive'], []],
  ['Liste os eventos do calendário', ['office'], []],
  ['Crie um jogo no Roblox', ['roblox-studio'], ['game']],
  ['Revise o PR', [], ['rev']],
  ['Review my pull request', [], ['rev']],
  ['帮我检查代码', [], ['rev']],
  ['Preciso de um parecer técnico', [], ['doc']],
  ['Não use o GitHub', [], []],
  ['Do not use GitHub', [], []],
  ['Não use o conector GitHub, use Google Drive', ['google-drive'], []],
  ['Sem GitHub, mas use Google Drive', ['google-drive'], []],
  ['Não use a habilidade Revisão de código', [], []],
  ['Liste os eventos', [], [], 'cauteloso'],
  ['Use GitHub', [], [], 'desligado'],
];
for (const [text,mcp,selected,mode] of cases) {
  const hit = routeExtras(text,skills,catalog,mode);
  assert.deepEqual(hit.mcp,mcp,text);
  assert.deepEqual(hit.skills,selected,text);
}
for (const status of ['disabled','error','connecting']) {
  assert.deepEqual(routeExtras('Use GitHub',[],[{...catalog[0],status}]).mcp,[]);
}
assert.deepEqual(routeExtras('Liste issues',[],[{...catalog[0],hidden:['list_issues']}]).mcp,[]);
assert.deepEqual(routeExtras('Liste issues',[],[catalog[0],{...catalog[0],name:'gitlab'}]).mcp,[]);
assert.ok(routeCues(skills[0]).includes('revisao de codigo'));
assert.ok(routeCues({name:'notas',description:'Gera relatórios semanais.'}).includes('relatorios semanais'));
console.log('Recursos por nome, intenção, exclusões, ferramentas visíveis, empates e sinais gerados: ok.');
