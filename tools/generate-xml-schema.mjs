// Writes src/xml/schema.generated.ts from the JAXB classes of the Java server:
//   node tools/generate-xml-schema.mjs <soapbox-race-core>/src/main/java/com/soapboxrace
// A small tokenizer and a reader of class headers, annotations and fields. It stops on anything it does not know.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const INPUT_FOLDERS = ['jaxb/http', 'jaxb/xmpp'];
const INPUT_FILES = [
  'jaxb/login/LoginStatusVO.java',
  'core/engine/EngineExceptionTrans.java',
  'core/engine/EngineInnerExceptionTrans.java',
];
const MODIFIERS = new Set(['private', 'protected', 'public', 'static', 'final', 'abstract', 'transient']);
const SCALARS = {
  String: ['string', false],
  boolean: ['boolean', true],
  Boolean: ['boolean', false],
  int: ['int', true],
  Integer: ['int', false],
  short: ['short', true],
  Short: ['short', false],
  long: ['long', true],
  Long: ['long', false],
  float: ['float', true],
  Float: ['float', false],
  double: ['double', true],
  Double: ['double', false],
  XMLGregorianCalendar: ['dateTime', false],
};
const TS_TYPES = {
  string: 'string',
  boolean: 'boolean',
  int: 'number',
  short: 'number',
  long: 'number',
  float: 'number',
  double: 'number',
  bigint: 'bigint',
  dateTime: 'Date',
};
// Ticks do not fit in a double.
const BIGINT_FIELDS = new Set(['NewsArticleTrans.Timestamp']);

function tokenize(source, file) {
  const tokens = [];
  const isWordStart = (c) => /[A-Za-z_$]/.test(c);
  const isDigit = (c) => c >= '0' && c <= '9';
  const isWord = (c) => isWordStart(c) || isDigit(c);
  let at = 0;
  while (at < source.length) {
    const c = source[at];
    const next = source[at + 1];
    if (c === '/' && next === '/') {
      const end = source.indexOf('\n', at);
      at = end < 0 ? source.length : end;
    } else if (c === '/' && next === '*') {
      const end = source.indexOf('*/', at + 2);
      if (end < 0) throw new Error(`${file}: unterminated comment`);
      at = end + 2;
    } else if (c === '"' || c === "'") {
      let value = '';
      at += 1;
      while (source[at] !== c) {
        if (at >= source.length) throw new Error(`${file}: unterminated string`);
        if (source[at] === '\\') at += 1;
        value += source[at];
        at += 1;
      }
      at += 1;
      tokens.push({ kind: 'string', value });
    } else if (isWordStart(c) || isDigit(c)) {
      let value = c;
      at += 1;
      while (at < source.length && (isWord(source[at]) || (isDigit(c) && source[at] === '.'))) {
        value += source[at];
        at += 1;
      }
      tokens.push({ kind: isDigit(c) ? 'number' : 'word', value });
    } else {
      if (c.trim() !== '') tokens.push({ kind: 'punct', value: c });
      at += 1;
    }
  }
  return tokens;
}

class Reader {
  constructor(tokens, file) {
    this.tokens = tokens;
    this.file = file;
    this.at = 0;
  }

  fail(message) {
    throw new Error(`${this.file}: ${message}`);
  }

  peek(offset = 0) {
    return this.tokens[this.at + offset]?.value;
  }

  next() {
    const token = this.tokens[this.at];
    if (!token) this.fail('unexpected end of file');
    this.at += 1;
    return token;
  }

  accept(value) {
    if (this.peek() !== value || this.tokens[this.at].kind === 'string') return false;
    this.at += 1;
    return true;
  }

  expect(value) {
    if (!this.accept(value)) this.fail(`expected "${value}", found "${this.peek()}"`);
  }

  /** Skips from the opening bracket to the one that closes it. */
  skipBlock(open, close) {
    this.expect(open);
    for (let depth = 1; depth > 0; ) {
      const token = this.next();
      if (token.kind === 'punct' && token.value === open) depth += 1;
      if (token.kind === 'punct' && token.value === close) depth -= 1;
    }
  }

  qualifiedName() {
    let name = this.next().value;
    while (this.accept('.')) name += `.${this.next().value}`;
    return name;
  }

  annotations() {
    const found = {};
    while (this.accept('@')) {
      const name = this.qualifiedName();
      const args = {};
      if (this.accept('(')) {
        while (!this.accept(')')) {
          let key = 'value';
          if (this.peek(1) === '=') {
            key = this.next().value;
            this.expect('=');
          }
          args[key] = this.annotationValue();
          this.accept(',');
        }
      }
      found[name] = args;
    }
    return found;
  }

  annotationValue() {
    if (this.accept('{')) {
      const items = [];
      while (!this.accept('}')) {
        items.push(this.annotationValue());
        this.accept(',');
      }
      return items;
    }
    if (this.tokens[this.at].kind === 'string') return this.next().value;
    return this.qualifiedName();
  }

  modifiers() {
    const found = new Set();
    while (MODIFIERS.has(this.peek())) found.add(this.next().value);
    return found;
  }

  type() {
    let name = this.qualifiedName();
    if (this.accept('<')) {
      name += `<${this.type()}>`;
      this.expect('>');
    }
    return name;
  }
}

function checkAnnotations(reader, annotations, allowed) {
  for (const [name, args] of Object.entries(annotations)) {
    if (!allowed[name]) reader.fail(`unknown annotation @${name}`);
    for (const key of Object.keys(args)) {
      if (!allowed[name].includes(key)) reader.fail(`unknown argument ${key} of @${name}`);
    }
  }
}

const CLASS_ANNOTATIONS = {
  XmlAccessorType: ['value'],
  XmlType: ['name', 'propOrder'],
  XmlRootElement: ['name'],
  XmlSeeAlso: ['value'],
  XmlEnum: [],
};
const FIELD_ANNOTATIONS = {
  XmlElement: ['name', 'nillable', 'required', 'type'],
  XmlAttribute: ['name'],
  XmlElementWrapper: ['name'],
  XmlSchemaType: ['name'],
  XmlTransient: [],
};

/** Reads one class or enum, after its annotations and modifiers, and any nested in it. */
function readDeclaration(reader, annotations, outerName, classes, enums) {
  checkAnnotations(reader, annotations, CLASS_ANNOTATIONS);
  const kind = reader.next().value;
  const simpleName = reader.next().value;
  const name = outerName + simpleName;
  const base = reader.accept('extends') ? reader.qualifiedName() : null;
  reader.expect('{');
  if (kind === 'enum') {
    readEnum(reader, annotations, name, enums);
    return;
  }
  if (kind !== 'class') reader.fail(`unknown declaration ${kind}`);
  if (annotations.XmlAccessorType?.value !== 'XmlAccessType.FIELD') reader.fail(`${name}: not field access`);

  const fields = [];
  while (!reader.accept('}')) {
    const fieldAnnotations = reader.annotations();
    const modifiers = reader.modifiers();
    if (reader.peek() === 'class' || reader.peek() === 'enum') {
      readDeclaration(reader, fieldAnnotations, name, classes, enums);
      continue;
    }
    const javaType = reader.type();
    if (reader.peek() === '(') {
      reader.skipBlock('(', ')');
      reader.skipBlock('{', '}');
      continue;
    }
    const javaName = reader.next().value;
    if (reader.peek() === '(') {
      reader.skipBlock('(', ')');
      reader.skipBlock('{', '}');
      continue;
    }
    const initialiser = [];
    if (reader.accept('=')) {
      while (reader.peek() !== ';') initialiser.push(reader.next());
    }
    reader.expect(';');
    if (modifiers.has('static')) continue;
    checkAnnotations(reader, fieldAnnotations, FIELD_ANNOTATIONS);
    if (fieldAnnotations.XmlTransient) continue;
    fields.push({ javaName, javaType, annotations: fieldAnnotations, initialiser });
  }

  const root = annotations.XmlRootElement
    ? (annotations.XmlRootElement.name ?? decapitalise(simpleName))
    : (annotations.XmlType?.name ?? decapitalise(simpleName));
  classes.set(name, { name, base, root, propOrder: annotations.XmlType?.propOrder ?? [], fields, file: reader.file });
}

function readEnum(reader, annotations, name, enums) {
  const values = [];
  while (reader.peek() !== ';' && reader.peek() !== '}') {
    const constantAnnotations = reader.annotations();
    checkAnnotations(reader, constantAnnotations, { XmlEnumValue: ['value'] });
    const constant = reader.next().value;
    if (reader.peek() === '(') reader.skipBlock('(', ')');
    values.push(constantAnnotations.XmlEnumValue?.value ?? constant);
    reader.accept(',');
  }
  for (let depth = 1; depth > 0; ) {
    const token = reader.next();
    if (token.kind === 'punct' && token.value === '{') depth += 1;
    if (token.kind === 'punct' && token.value === '}') depth -= 1;
  }
  // FriendResultStatus carries no XML annotation: it is not part of any document.
  if (annotations.XmlEnum) enums.set(name, values);
}

function readFile(file, classes, enums) {
  const reader = new Reader(tokenize(readFileSync(file, 'utf8'), file), file);
  while (reader.at < reader.tokens.length) {
    if (reader.accept('package') || reader.accept('import')) {
      while (!reader.accept(';')) reader.next();
      continue;
    }
    const annotations = reader.annotations();
    reader.modifiers();
    readDeclaration(reader, annotations, '', classes, enums);
  }
}

function decapitalise(name) {
  return name[0].toLowerCase() + name.slice(1);
}

function defaultValue(field, type, fail) {
  const tokens = field.initialiser;
  if (tokens.length === 0 || tokens[0].value === 'new') return undefined;
  if (tokens.length === 1 && tokens[0].kind === 'string') return tokens[0].value;
  if (tokens.length === 1 && type === 'boolean') return tokens[0].value === 'true';
  if (tokens.length === 1 && tokens[0].kind === 'number') {
    const number = Number(tokens[0].value.replace(/[fFlLdD]$/, ''));
    if (!Number.isNaN(number)) return number;
  }
  return fail(`unknown initialiser of ${field.javaName}`);
}

function toXmlField(owner, field, classes, enums) {
  const fail = (message) => {
    throw new Error(`${owner.file}: ${message}`);
  };
  const { XmlElement: element, XmlAttribute: attribute, XmlElementWrapper: wrapper } = field.annotations;
  const schemaType = field.annotations.XmlSchemaType?.name;
  if (schemaType && !['dateTime', 'string', 'unsignedInt'].includes(schemaType)) fail(`unknown schema type ${schemaType}`);

  const list = field.javaType.startsWith('List<');
  const javaType = list ? field.javaType.slice('List<'.length, -1) : field.javaType;
  if (element?.type && element.type !== `${javaType}.class`) fail(`unknown element type ${element.type}`);
  if (wrapper && !list) fail(`wrapper on ${field.javaName}, which is no list`);

  let type;
  let primitive = false;
  if (SCALARS[javaType]) {
    [type, primitive] = SCALARS[javaType];
  } else if (classes.has(owner.name + javaType)) {
    type = owner.name + javaType;
  } else if (classes.has(javaType) || enums.has(javaType)) {
    type = javaType;
  } else {
    fail(`unknown type ${javaType}`);
  }

  const elementName = attribute?.name ?? element?.name ?? field.javaName;
  const name = wrapper ? wrapper.name : elementName;
  if (BIGINT_FIELDS.has(`${owner.name}.${name}`)) type = 'bigint';
  return {
    name,
    type,
    primitive: (primitive && !list) || undefined,
    list: list || undefined,
    item: wrapper ? elementName : undefined,
    attribute: attribute ? true : undefined,
    default: defaultValue(field, type, fail),
  };
}

/** The fields of a class as JAXB writes them: those of the base class, then its own in propOrder. */
function orderedFields(name, classes, enums) {
  const owner = classes.get(name);
  const inherited = owner.base ? orderedFields(owner.base, classes, enums) : [];
  let own = owner.fields;
  if (owner.propOrder.length > 0) {
    const elements = own.filter((field) => !field.annotations.XmlAttribute);
    const byName = new Map(elements.map((field) => [field.javaName, field]));
    if (byName.size !== owner.propOrder.length || !owner.propOrder.every((javaName) => byName.has(javaName))) {
      throw new Error(`${owner.file}: propOrder does not match the fields`);
    }
    own = [
      ...own.filter((field) => field.annotations.XmlAttribute),
      ...owner.propOrder.map((javaName) => byName.get(javaName)),
    ];
  }
  return [...inherited, ...own.map((field) => toXmlField(owner, field, classes, enums))];
}

function literal(value) {
  if (typeof value === 'string') return `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
  if (Array.isArray(value)) return `[${value.map(literal).join(', ')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value).filter(([, entry]) => entry !== undefined);
    return `{ ${entries.map(([key, entry]) => `${key}: ${literal(entry)}`).join(', ')} }`;
  }
  return String(value);
}

function property(field) {
  const type = TS_TYPES[field.type] ?? field.type;
  if (field.list) return `  ${field.name}: ${type}[];`;
  return `  ${field.name}${field.primitive ? '' : '?'}: ${type};`;
}

function generate(javaDir) {
  const classes = new Map();
  const enums = new Map();
  const folderFiles = INPUT_FOLDERS.flatMap((folder) =>
    readdirSync(join(javaDir, folder))
      .filter((file) => file.endsWith('.java') && file !== 'ObjectFactory.java')
      .map((file) => `${folder}/${file}`),
  );
  for (const file of [...folderFiles, ...INPUT_FILES]) readFile(join(javaDir, file), classes, enums);

  const classNames = [...classes.keys()].sort();
  const enumNames = [...enums.keys()].sort();
  const metadata = new Map(classNames.map((name) => [name, orderedFields(name, classes, enums)]));
  return [
    '// Generated, do not edit: node tools/generate-xml-schema.mjs <java dir>',
    "import type { XmlClass } from './xml-class.js';",
    '',
    ...enumNames.map((name) => `export type ${name} = ${enums.get(name).map(literal).join(' | ')};\n`),
    ...classNames.map((name) => {
      const fields = metadata.get(name);
      const body = fields.length ? `\n${fields.map(property).join('\n')}\n` : '';
      return `export interface ${name} {${body}}\n`;
    }),
    'export interface XmlTypes {',
    ...classNames.map((name) => `  ${name}: ${name};`),
    '}',
    '',
    'export type XmlTypeName = keyof XmlTypes;',
    '',
    'export const xmlEnums: Record<string, readonly string[]> = {',
    ...enumNames.map((name) => `  ${name}: ${literal(enums.get(name))},`),
    '};',
    '',
    'export const xmlClasses: Record<XmlTypeName, XmlClass> = {',
    ...classNames.flatMap((name) => [
      `  ${name}: {`,
      `    root: ${literal(classes.get(name).root)},`,
      '    fields: [',
      ...metadata.get(name).map((field) => `      ${literal(field)},`),
      '    ],',
      '  },',
    ]),
    '};',
    '',
  ].join('\n');
}

const javaDir = process.argv[2];
if (!javaDir) {
  console.error('usage: node tools/generate-xml-schema.mjs <soapbox-race-core>/src/main/java/com/soapboxrace');
  process.exit(1);
}
writeFileSync(fileURLToPath(new URL('../src/xml/schema.generated.ts', import.meta.url)), generate(javaDir));
