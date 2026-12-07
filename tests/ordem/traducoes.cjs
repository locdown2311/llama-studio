const fs = require('node:fs');
const path = require('node:path');
const acorn = require('acorn');
const walk = require('acorn-walk');

const ui = path.resolve(__dirname, '../../ui');
const parse = (file) => acorn.parse(fs.readFileSync(file, 'utf8'), { ecmaVersion: 'latest', locations: true });
const languages = ['en', 'zh-CN'];
const placeholders = (text) => [...new Set(text.match(/\{\d+\}/g) || [])].sort().join(',');
const keys = new Set();
const problems = [];
const catalog = new Map();
walk.simple(parse(path.join(ui, 'i18n/messages.js')), {
  VariableDeclarator(node) {
    if (node.id.name !== 'STUDIO_MESSAGES') return;
    for (const { key, value } of node.init.properties) {
      if (catalog.has(key.value)) problems.push(`Catálogo: chave duplicada ${JSON.stringify(key.value)}`);
      catalog.set(key.value, new Map(value.properties.map((entry) => [entry.key.value, entry.value.value])));
    }
  },
});

const dir = path.join(ui, 'js');
for (const file of fs.readdirSync(dir).filter((entry) => entry.endsWith('.js'))) {
  walk.simple(parse(path.join(dir, file)), {
    CallExpression(node) {
      const [key] = node.arguments;
      if (node.callee.name !== 'L' || key?.type !== 'Literal' || typeof key.value !== 'string') return;
      keys.add(key.value);
      const location = `${file}:${node.loc.start.line}`;
      for (const language of languages) {
        const translated = catalog.get(key.value)?.get(language);
        if (!translated) problems.push(`${location}: falta tradução em ${language} para ${JSON.stringify(key.value)}`);
        else if (placeholders(key.value) !== placeholders(translated)) problems.push(`${location}: parâmetros divergentes em ${language} para ${JSON.stringify(key.value)}`);
      }
    },
  });
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`${keys.size} chaves literais da interface com tradução e parâmetros conferidos.`);
}
