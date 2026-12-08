/** Texto da resposta → frases para falar: sem blocos de código, links, marcação de Markdown nem emojis soltos. */
export function speakable(text) {
  return String(text || '')
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/[#*_>|~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Corta as frases completas de um texto que ainda está chegando. Devolve { done: [frases], rest }.
 * Uma frase termina em . ! ? … ou : seguidos de espaço (ou quebra de parágrafo); frases muito curtas se juntam
 * à seguinte para a voz não picotar.
 */
export function splitSentences(text, final = false) {
  const done = [];
  let rest = text;
  const re = /([\s\S]*?[.!?…:;])(\s+|$)/y;
  let buf = '';
  let last = 0;
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(text)) && m[0].length) {
    if (!m[2] && !final) break; // pontuação no fim sem espaço: a frase pode continuar ("3.5")
    buf += m[1];
    last = re.lastIndex;
    if (buf.trim().length >= 24) { done.push(buf.trim()); buf = ''; }
    else buf += ' ';
  }
  rest = (buf + text.slice(last)).trim();
  if (final && rest) { done.push(rest); rest = ''; }
  return { done: done.filter(Boolean), rest };
}
