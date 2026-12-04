// Prompts ruins: typos, pedido vago, multi-intenção, negação, sinônimo.
// [frase, perfis esperados] — o esperado é o comportamento ATUAL medido do roteador;
// a inteligência (entender / /api/inteligencia) cobre o que o roteador não cobre.
export default [
  // typo no verbo: o ".rs" segura a rota mesmo com "ero" em vez de "erro"
  ['corrija o ero em src/main.rs', ['code']],
  // typo que mata o verbo: "confgurar" não casa com nada — fixa que o roteador não corrige typo
  ['confgurar o servidor', []],
  // pedido vago: nada liga; quem entende é a inteligência (pergunta antes de agir)
  ['faz aquilo la', []],
  // multi-intenção: uma rota só (a divisão em etapas é do entender, não do roteador)
  ['cria o site e depois publica', ['web']],
  // negação: "não use o navegador" não cria rota; o bloqueio é do autoRoute, não do routeProfiles
  ['nao use o navegador para isso, so arquivos locais', []],
  // sinônimo sem extensão: "pdf" como palavra não é sinal forte; falta o segundo sinal fraco
  ['quero um resumo do pdf da reuniao', []],
  // multi-intenção com erro + deploy: rota única
  ['arruma o bug do login e depois faz o deploy', ['code']],
  // negação não desliga a rota no routeProfiles ("arquivos" + "grandes" = 2 sinais fracos)
  ['nao apaga nada, so lista os arquivos grandes', ['files']],
];
