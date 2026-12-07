import { computed, h } from 'vue';
import ChatCodeBlock from './ChatCodeBlock.vue';

// The studio sanitizes Markdown before supplying it here. Parse it in an inert template so Vue
// can update individual nodes while the stream grows and retain mounted code previews.
function parse(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  let code = 0;

  function read(node) {
    if (node.nodeType === Node.TEXT_NODE) return { text: node.nodeValue };
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    if (node.matches('div.code[data-code], div.code.live')) return { code: code++, node };
    const attributes = Object.fromEntries(Array.from(node.attributes, ({ name, value }) => [name, value])
      .filter(([name]) => !/^on/i.test(name) && name !== 'ref' && name !== 'key'));
    return { tag: node.localName, attributes, children: Array.from(node.childNodes, read).filter(Boolean) };
  }

  return Array.from(template.content.childNodes, read).filter(Boolean);
}

export default {
  props: { content: { type: Object, required: true } },
  setup(props) {
    const nodes = computed(() => parse(props.content.html));

    function renderNode(node, index) {
      if (node.text !== undefined) return node.text;
      if (node.node) {
        const model = props.content.describeCode(node.node);
        if (model) return h(ChatCodeBlock, { key: 'code:' + node.code, model, 'data-message-view': 'code' });
        return node.node.textContent;
      }
      return h(node.tag, { ...node.attributes, key: 'md:' + index }, node.children.map(renderNode));
    }

    return () => nodes.value.map(renderNode);
  },
};
