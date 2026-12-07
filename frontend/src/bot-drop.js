// A janela nativa usa a mesma zona de destino que o arraste do navegador.
export const vBotDrop = {
  mounted(element, { value }) { element.releaseBotDrop = value(element); },
  beforeUnmount(element) { element.releaseBotDrop?.(); },
};
