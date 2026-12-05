// Testes do heal de chamadas de ferramenta escritas como texto (#heal-chamadas):
// o formato nu nome(chave="valor", ...), a normalização de <|"> e o reprompt de
// afirmação de conclusão sem ferramenta. Uso: node tests/heal/run.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(dir, '../../ui/js/04-envio.js'), 'utf8');

const start = src.indexOf('const HEAL_MAX_CALLS');
const endFn = src.indexOf('function healClaimedWithoutAction');
const end = src.indexOf('\n', endFn) + 1;
if (start < 0 || endFn < 0 || end <= start) { console.error('não achei o bloco heal no 04-envio.js'); process.exit(1); }
const block = src.slice(start, end);
const repairJson = () => null;
const { healToolCalls, healClaimedWithoutAction, healIntentWithoutAction } = new Function(
  'repairJson', block + '\nreturn { healToolCalls, healClaimedWithoutAction, healIntentWithoutAction };',
)(repairJson);

const EN = ['bot_memory', 'bot_send', 'x'];
let fails = 0;
const eq = (got, exp, label) => {
  const g = JSON.stringify(got), e = JSON.stringify(exp);
  if (g !== e) { fails++; console.error(`FALHOU: ${label}\n  esperado: ${e}\n  recebido: ${g}`); }
};
const callsOf = (res) => (res ? res.calls : null);

// 1. o caso real do Kimi (12:21, chefe com Kimi 3 Pro): 4 chamadas nuas com <|"> no lugar das aspas,
//    incluindo aspas internas literais no primeiro texto
const kimi = 'bot_memory(action:<|">add<|">,text:<|">"a loja" refere-se à Martelo3D<|">) '
  + 'bot_memory(action:<|">add<|">,text:<|">gosto de resumos em tópicos curtos e sem enrolação<|">) '
  + 'bot_send(bot:<|">Leitor de email GMAIL<|">,message:<|">O usuário não quer ser acordado por emails de promoção.<|">) '
  + 'bot_send(bot:<|">Leitor de email Outlook<|">,message:<|">O usuário não quer ser acordado por emails de promoção.<|">)';
const r1 = healToolCalls(kimi, EN);
eq(callsOf(r1), [
  { name: 'bot_memory', args: { action: 'add', text: '"a loja" refere-se à Martelo3D' } },
  { name: 'bot_memory', args: { action: 'add', text: 'gosto de resumos em tópicos curtos e sem enrolação' } },
  { name: 'bot_send', args: { bot: 'Leitor de email GMAIL', message: 'O usuário não quer ser acordado por emails de promoção.' } },
  { name: 'bot_send', args: { bot: 'Leitor de email Outlook', message: 'O usuário não quer ser acordado por emails de promoção.' } },
], 'caso real do Kimi (4 chamadas)');
eq(r1 ? r1.text : null, '', 'caso real do Kimi: texto some (chamadas cortadas)');

// 2. chamada nua com aspas normais, números e booleanos
const r2 = healToolCalls('x(n=3, ok=True, nome="a (b) c")', EN);
eq(callsOf(r2), [{ name: 'x', args: { n: 3, ok: true, nome: 'a (b) c' } }], 'chamada nua com número, booleano e parêntese no texto');

// 3. ferramenta que não está ativa não vale
eq(callsOf(healToolCalls('foo(a="1")', EN)), null, 'ferramenta inativa ignorada');

// 4. dentro de bloco de código ou de raciocínio não vale (um bloco que embrulha SÓ a chamada é a
//    chamada — o modelo formatou — então o teste usa o bloco no meio de outro texto)
eq(callsOf(healToolCalls('veja:\n```\nbot_memory(action="add", text="x")\n```\nfim', EN)), null, 'chamada em bloco de código ignorada');
eq(callsOf(healToolCalls('<think>bot_memory(action="add", text="x")</think> resto', EN)), null, 'chamada no raciocínio ignorada');

// 5. chamada cortada no fim (sem fechar) é completada
const r5 = healToolCalls('bot_memory(action="add", text="quase', EN);
eq(callsOf(r5), [{ name: 'bot_memory', args: { action: 'add', text: 'quase' } }], 'chamada cortada no fim');

// 6. regressão: formato Hermes continua funcionando
const r6 = healToolCalls('<tool_call>{"name":"bot_memory","arguments":{"action":"add","text":"x"}}</tool_call>', EN);
eq(callsOf(r6), [{ name: 'bot_memory', args: { action: 'add', text: 'x' } }], 'Hermes continua funcionando');

// 7. regressão: delimitador do Gemma <|"|> não é afetado pela normalização de <|">
const r7 = healToolCalls('call:bot_memory{action:<|"|>add<|"|>,text:<|"|>x<|"|>}', EN);
eq(callsOf(r7), [{ name: 'bot_memory', args: { action: 'add', text: 'x' } }], 'Gemma continua funcionando');

// 8. afirmação de conclusão sem ferramenta
eq(healClaimedWithoutAction('Guardei no caderno: 1. a loja é a Martelo3D.'), true, 'claim "guardei" detectado');
eq(healClaimedWithoutAction('Repassei para o robô de email.'), true, 'claim "repassei" detectado');
eq(healClaimedWithoutAction('Nada novo.'), false, '"Nada novo." não é claim');
eq(healClaimedWithoutAction('vou pesquisar os preços'), false, 'intenção futura não é claim');
eq(healIntentWithoutAction('vou pesquisar os preços'), true, 'intenção futura continua detectada');

if (fails) { console.error(`${fails} teste(s) falharam`); process.exit(1); }
console.log('heal: todos os testes passaram');
