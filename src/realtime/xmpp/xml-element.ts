export interface XmlElement {
  readonly name: string;
  readonly ns: string | undefined;
  readonly attrs: Readonly<Record<string, string>>;
  readonly children: readonly (XmlElement | string)[];
}

export function element(
  name: string,
  ns?: string,
  attrs: Record<string, string | undefined> = {},
  children: readonly (XmlElement | string)[] = [],
): XmlElement {
  const present: Record<string, string> = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined) {
      present[key] = value;
    }
  }
  return { name, ns, attrs: present, children };
}

// Everything XML 1.0 does not allow, lone surrogates included.
const FORBIDDEN = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

export function escapeText(text: string): string {
  return text.replace(FORBIDDEN, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function serialize(root: XmlElement, parentNs = 'jabber:client'): string {
  const ns = root.ns ?? parentNs;
  let out = `<${root.name}`;
  if (ns !== parentNs) {
    out += ` xmlns="${escapeAttribute(ns)}"`;
  }
  for (const [key, value] of Object.entries(root.attrs)) {
    out += ` ${key}="${escapeAttribute(value)}"`;
  }
  if (root.children.length === 0) {
    return `${out}/>`;
  }
  const content = root.children.map((c) => (typeof c === 'string' ? escapeText(c) : serialize(c, ns))).join('');
  return `${out}>${content}</${root.name}>`;
}

export function child(parent: XmlElement, name: string, ns?: string): XmlElement | undefined {
  return parent.children.find(
    (c): c is XmlElement => typeof c !== 'string' && c.name === name && (ns === undefined || c.ns === ns),
  );
}

export function textOf(node: XmlElement | undefined): string {
  return node ? node.children.filter((c) => typeof c === 'string').join('') : '';
}

function escapeAttribute(value: string): string {
  return escapeText(value).replaceAll('"', '&quot;');
}
