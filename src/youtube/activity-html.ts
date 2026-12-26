import { parse, type DefaultTreeAdapterTypes } from 'parse5';

// The few things Takeout's activity pages need from an HTML tree. Walks keep
// their own stack: an uploaded file may nest deeper than the call stack.
export type HtmlNode = DefaultTreeAdapterTypes.Node;
export type HtmlElement = DefaultTreeAdapterTypes.Element;

// A template's content is inert: it counts as text, never as elements to find.
const childrenOf = (node: HtmlNode, templates = false): HtmlNode[] =>
  'content' in node ? templates ? [node.content] : [] : 'childNodes' in node ? node.childNodes : [];
const isElement = (node: HtmlNode): node is HtmlElement => 'tagName' in node;

export function parseHtmlDocument(source: string): HtmlNode {
  return parse(source);
}

// Everything below a node, in document order.
function* descendants(root: HtmlNode, templates = false): Generator<HtmlNode> {
  const stack = [...childrenOf(root, templates)].reverse();
  while (stack.length) {
    const node = stack.pop()!;
    yield node;
    const children = childrenOf(node, templates);
    for (let index = children.length - 1; index >= 0; index--) stack.push(children[index]!);
  }
}

export function attribute(element: HtmlElement, name: string): string | undefined {
  return element.attrs.find((item) => item.name === name)?.value;
}

export function elementsByClass(root: HtmlNode, className: string): HtmlElement[] {
  return [...descendants(root)].filter(isElement)
    .filter((element) => (attribute(element, 'class') ?? '').split(/\s+/).includes(className));
}

// Each element once, although one root may contain another.
export function elementsByTag(roots: HtmlNode[], tagName: string): HtmlElement[] {
  const found = new Set<HtmlElement>();
  for (const root of roots) for (const node of descendants(root)) if (isElement(node) && node.tagName === tagName) found.add(node);
  return [...found];
}

export function textOf(root: HtmlNode): string {
  const parts: string[] = [];
  for (const node of descendants(root, true)) if (node.nodeName === '#text') parts.push((node as DefaultTreeAdapterTypes.TextNode).value);
  return parts.join('');
}

// Text written directly in a node, not inside one of its elements.
export function ownText(root: HtmlNode): string[] {
  return childrenOf(root).filter((node): node is DefaultTreeAdapterTypes.TextNode => node.nodeName === '#text').map((node) => node.value);
}
