import { onBeforeUnmount, onMounted, ref } from 'vue';

/**
 * No celular a caixa de mensagem encolhe quando o texto perde o foco. Se a pessoa toca em outro lugar da página
 * (uma ação da resposta, um link da conversa), o foco sai ao apertar e a página se mexe antes de soltar: o toque
 * caía em outro ponto e se perdia.
 *
 * Enquanto um toque que começou fora do texto estiver em andamento, `hold` fica verdadeiro e a caixa mantém o
 * tamanho de edição; ela só encolhe depois que o clique chegou ao destino (ou o toque foi cancelado).
 */
export function useHoldWhilePressing(editor) {
  const hold = ref(false);
  let timer = 0;
  const release = () => {
    clearTimeout(timer);
    // depois do clique: o navegador entrega o click logo após o pointerup
    timer = setTimeout(() => { hold.value = false; }, 0);
  };
  function down(e) {
    const ed = editor.value;
    if (!ed || document.activeElement !== ed || ed.contains(e.target)) return;
    clearTimeout(timer);
    hold.value = true;
    // segurança: um toque que nunca termina (arrastar para fora da janela) não deixa a caixa aberta para sempre
    timer = setTimeout(() => { hold.value = false; }, 1500);
  }
  onMounted(() => {
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('click', release, true);
    document.addEventListener('pointercancel', release, true);
  });
  onBeforeUnmount(() => {
    clearTimeout(timer);
    document.removeEventListener('pointerdown', down, true);
    document.removeEventListener('click', release, true);
    document.removeEventListener('pointercancel', release, true);
  });
  return hold;
}
