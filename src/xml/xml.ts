import { SaxesParser } from 'saxes';
import { doubleToString, floatToString } from '../common/java-number.js';
import { xmlClasses, xmlEnums } from './schema.generated.js';
import type { XmlTypeName, XmlTypes } from './schema.generated.js';
import type { XmlClass, XmlField } from './xml-class.js';

type DeepPartial<T> = T extends readonly (infer U)[]
  ? DeepPartial<U>[]
  : T extends Date
    ? T
    : T extends object
      ? { [K in keyof T]?: DeepPartial<T[K]> }
      : T;

export type XmlInput<N extends XmlTypeName> = DeepPartial<XmlTypes[N]>;

export class XmlError extends Error {
  override readonly name = 'XmlError';
}

interface XmlElement {
  readonly name: string;
  readonly attributes: Map<string, string>;
  readonly children: XmlElement[];
  text: string;
}

const MAX_DEPTH = 32;
const FORBIDDEN = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;
const NUMBER_TYPES = new Set(['int', 'short', 'long', 'float', 'double', 'bigint']);
const classes: Record<string, XmlClass> = xmlClasses;

export function marshal<N extends XmlTypeName>(typeName: N, value: XmlInput<N> | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  return writeObject(classes[typeName]!.root, typeName, value as object);
}

export function unmarshal<N extends XmlTypeName>(typeName: N, xml: string): XmlTypes[N] {
  return readObject(parse(xml), typeName) as unknown as XmlTypes[N];
}

function writeObject(tag: string, className: string, value: object): string {
  let attributes = '';
  let content = '';
  for (const field of classes[className]!.fields) {
    const given = (value as Record<string, unknown>)[field.name];
    if (field.list) {
      if (given !== null && given !== undefined) {
        content += writeList(field, given as unknown[]);
      }
      continue;
    }
    const present = given ?? (given === undefined ? field.default : undefined) ?? zero(field);
    if (present === undefined) {
      continue;
    }
    if (field.attribute) {
      attributes += ` ${field.name}="${escape(format(field.type, present)).replaceAll('"', '&quot;')}"`;
    } else {
      content += writeValue(field.name, field.type, present);
    }
  }
  return element(tag, attributes, content);
}

function element(tag: string, attributes: string, content: string): string {
  return content === '' ? `<${tag}${attributes}/>` : `<${tag}${attributes}>${content}</${tag}>`;
}

function writeList(field: XmlField, values: unknown[]): string {
  const items = values
    .filter((value) => value !== null && value !== undefined)
    .map((value) => writeValue(field.item ?? field.name, field.type, value))
    .join('');
  // Like JAXB, a wrapper is written for an empty list too.
  return field.item ? element(field.name, '', items) : items;
}

function writeValue(tag: string, type: string, value: unknown): string {
  return classes[type] ? writeObject(tag, type, value as object) : `<${tag}>${escape(format(type, value))}</${tag}>`;
}

function format(type: string, value: unknown): string {
  switch (type) {
    case 'float':
      return floatToString(value as number);
    case 'double':
      return doubleToString(value as number);
    case 'int':
    case 'short':
    case 'long':
      return String(Math.trunc(value as number));
    case 'dateTime':
      return (value as Date).toISOString();
    default:
      return String(value);
  }
}

function escape(text: string): string {
  return text
    .replace(FORBIDDEN, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('\r', '&#13;');
}

/** What Java holds in a field nobody set: 0 or false for a primitive, nothing for an object. */
function zero(field: XmlField): number | boolean | bigint | undefined {
  if (!field.primitive) {
    return undefined;
  }
  if (field.type === 'boolean') {
    return false;
  }
  return field.type === 'bigint' ? 0n : 0;
}

function parse(xml: string): XmlElement {
  const parser = new SaxesParser({ xmlns: false });
  const open: XmlElement[] = [];
  let root: XmlElement | undefined;
  const addText = (text: string): void => {
    const element = open.at(-1);
    if (element) {
      element.text += text;
    }
  };
  parser.on('doctype', () => {
    throw new XmlError('DOCTYPE is not accepted');
  });
  parser.on('opentag', (tag) => {
    if (open.length >= MAX_DEPTH) {
      throw new XmlError('The document is nested too deeply');
    }
    const element: XmlElement = {
      name: localName(tag.name),
      attributes: new Map(Object.entries(tag.attributes).map(([name, value]) => [localName(name), value])),
      children: [],
      text: '',
    };
    open.at(-1)?.children.push(element);
    root ??= element;
    open.push(element);
  });
  parser.on('closetag', () => {
    open.pop();
  });
  parser.on('text', addText);
  parser.on('cdata', addText);
  try {
    parser.write(xml).close();
  } catch (error) {
    throw error instanceof XmlError ? error : new XmlError((error as Error).message);
  }
  if (!root) {
    throw new XmlError('The document is empty');
  }
  return root;
}

function localName(name: string): string {
  return name.slice(name.indexOf(':') + 1);
}

function readObject(element: XmlElement, className: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const children = byName(element.children);
  for (const field of classes[className]!.fields) {
    const matches = children.get(field.name) ?? [];
    if (field.list) {
      const items = field.item
        ? matches.flatMap((wrapper) => wrapper.children.filter((child) => child.name === field.item))
        : matches;
      result[field.name] = items.map((item) => readValue(item, field.type)).filter((value) => value !== undefined);
      continue;
    }
    const match = matches.at(-1);
    const text = field.attribute ? element.attributes.get(field.name) : match?.text;
    let value: unknown;
    if (field.attribute ? text !== undefined : match !== undefined) {
      // An empty date or number element stays undefined, whatever the field would hold otherwise.
      if (text?.trim() === '' && (NUMBER_TYPES.has(field.type) || field.type === 'dateTime')) {
        continue;
      }
      value = field.attribute ? readScalar(text!, field.type) : readValue(match!, field.type);
    }
    value ??= field.default ?? zero(field);
    if (value !== undefined) {
      result[field.name] = value;
    }
  }
  return result;
}

/** A Map, because the names come from the client. */
function byName(elements: XmlElement[]): Map<string, XmlElement[]> {
  const named = new Map<string, XmlElement[]>();
  for (const element of elements) {
    const same = named.get(element.name);
    if (same) {
      same.push(element);
    } else {
      named.set(element.name, [element]);
    }
  }
  return named;
}

function readValue(element: XmlElement, type: string): unknown {
  return classes[type] ? readObject(element, type) : readScalar(element.text, type);
}

/** undefined for text that is no value of the type, which JAXB skips too. */
function readScalar(text: string, type: string): unknown {
  if (type === 'string') {
    return text;
  }
  const trimmed = text.trim();
  if (type === 'boolean') {
    if (trimmed === 'true' || trimmed === '1') {
      return true;
    }
    return trimmed === 'false' || trimmed === '0' ? false : undefined;
  }
  if (type === 'dateTime') {
    const date = new Date(trimmed);
    return Number.isNaN(date.getTime()) ? undefined : date;
  }
  if (type === 'float' || type === 'double') {
    if (trimmed === 'INF' || trimmed === '-INF') {
      return trimmed === 'INF' ? Infinity : -Infinity;
    }
    const number = Number(trimmed);
    return trimmed === '' || (Number.isNaN(number) && trimmed !== 'NaN') ? undefined : number;
  }
  if (NUMBER_TYPES.has(type)) {
    if (!/^[+-]?\d+$/.test(trimmed)) {
      return undefined;
    }
    const whole = BigInt(trimmed);
    if (type === 'bigint') {
      return whole;
    }
    if (type === 'long') {
      return Number(whole);
    }
    return Number(BigInt.asIntN(type === 'int' ? 32 : 16, whole));
  }
  return xmlEnums[type]?.includes(text) ? text : undefined;
}
