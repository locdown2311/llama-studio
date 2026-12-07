const fs = require('node:fs');
const path = require('node:path');
const acorn = require('acorn');
const walk = require('acorn-walk');

const ui = path.resolve(__dirname, '../../ui');
const parse = (file) => acorn.parse(fs.readFileSync(file, 'utf8'), { ecmaVersion: 'latest', locations: true });
const catalogs = [['en', 'I18N_EN'], ['zh-CN', 'I18N_ZH_CN']].map(([language, identifier]) => {
  const dictionary = new Map();
  walk.simple(parse(path.join(ui, `i18n/${language}.js`)), {
    VariableDeclarator(node) {
      if (node.id.name !== identifier) return;
      for (const { key, value } of node.init.properties) dictionary.set(key.value, value.value);
    },
  });
  return { language, dictionary };
});

const placeholders = (text) => [...new Set(text.match(/\{\d+\}/g) || [])].sort().join(',');
const keys = new Set();
const problems = [];
const dir = path.join(ui, 'js');
for (const file of fs.readdirSync(dir).filter((entry) => entry.endsWith('.js'))) {
  walk.simple(parse(path.join(dir, file)), {
    CallExpression(node) {
      const [key] = node.arguments;
      if (node.callee.name !== 'L' || key?.type !== 'Literal' || typeof key.value !== 'string') return;
      keys.add(key.value);
      const location = `${file}:${node.loc.start.line}`;
      for (const { language, dictionary } of catalogs) {
        const translated = dictionary.get(key.value);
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
