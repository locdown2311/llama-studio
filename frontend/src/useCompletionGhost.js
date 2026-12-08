import { watch } from 'vue';

// Sugestão ao digitar: o studio só põe o texto em state.completion (e tira); este composable desenha o fim
// da frase em cinza no fim do editor, sem mexer no cursor. O editor é texto editável (o navegador cuida do DOM),
// então o texto em cinza é um <span data-ghost contenteditable=false> que a leitura da mensagem ignora.
// Um toque (ou clique) nele aceita: no celular não existe Tab.
export function useCompletionGhost(editor, state, accept) {
  const find = () => editor.value?.querySelector('[data-ghost]');
  function draw(text) {
    const ed = editor.value;
    if (!ed) return;
    let ghost = find();
    if (!text) { ghost?.remove(); return; }
    if (!ghost) {
      ghost = document.createElement('span');
      ghost.dataset.ghost = '1';
      ghost.className = 'ghost-complete';
      ghost.contentEditable = 'false';
      ghost.addEventListener('pointerdown', (event) => { event.preventDefault(); accept?.(); });
    }
    ghost.title = state.completionTitle || '';
    ghost.textContent = text;
    if (ghost.parentNode !== ed || ghost !== ed.lastChild) {
      // pôr no fim sem tirar o cursor de onde está
      const sel = getSelection();
      const range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
      ed.append(ghost);
      if (range && ed.contains(range.startContainer)) { sel.removeAllRanges(); sel.addRange(range); }
    }
  }
  // síncrono: quem mudou o estado já lê o editor na linha seguinte
  watch(() => state.completion, draw, { flush: 'sync' });
}
