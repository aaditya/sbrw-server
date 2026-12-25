import assert from 'node:assert/strict';
import { StringDecoder } from 'node:string_decoder';
import { test } from 'node:test';
import { formatJid, parseJid } from '../../src/realtime/xmpp/jid.js';
import { MAX_STANZA_CHARS, StreamParser } from '../../src/realtime/xmpp/stream-parser.js';
import { element, serialize } from '../../src/realtime/xmpp/xml-element.js';
import type { XmlElement } from '../../src/realtime/xmpp/xml-element.js';

const HEADER = "<?xml version='1.0'?><stream:stream to='127.0.0.1' xmlns='jabber:client' "
  + "xmlns:stream='http://etherx.jabber.org/streams' xmlns:x='urn:xmpp:ping' version='1.0'>";

function record(onStanzaExtra?: (parser: StreamParser) => void) {
  const events: string[] = [];
  const stanzas: XmlElement[] = [];
  const parser: StreamParser = new StreamParser({
    onHeader: () => events.push('header'),
    onStanza: (stanza) => {
      events.push('stanza');
      stanzas.push(stanza);
      onStanzaExtra?.(parser);
    },
    onEnd: () => events.push('end'),
    onError: (condition) => events.push(condition),
  });
  return { parser, events, stanzas };
}

test('serialize escapes attributes and text, and drops forbidden characters', () => {
  assert.equal(serialize(element('iq', undefined, { type: 'result', id: 'a"<&', to: undefined })),
    '<iq type="result" id="a&quot;&lt;&amp;"/>');
  assert.equal(serialize(element('body', undefined, {}, ['a<b>&"c"\u0001\n'])), '<body>a&lt;b&gt;&amp;"c"\n</body>');
});

test('serialize writes xmlns only where the namespace changes', () => {
  const query = element('query', 'jabber:iq:auth', {}, [element('username', 'jabber:iq:auth'), element('digest')]);
  assert.equal(serialize(element('iq', 'jabber:client', {}, [query])),
    '<iq><query xmlns="jabber:iq:auth"><username/><digest/></query></iq>');
});

test('the parser resolves prefixes and keeps only plain attributes and xml:lang', () => {
  const { parser, stanzas } = record();
  parser.write(`${HEADER}<message xml:lang='en' x:extra='1' id='m'><x:ping/></message>`);
  assert.equal(serialize(stanzas[0]), '<message xml:lang="en" id="m"><ping xmlns="urn:xmpp:ping"/></message>');
});

test('one chunk and byte by byte give the same events', () => {
  const input = `${HEADER}<message><body>é 😀</body></message>\n  <presence/> </stream:stream>`;
  const whole = record();
  whole.parser.write(input);
  const bytes = record();
  const decoder = new StringDecoder('utf8');
  for (const byte of Buffer.from(input)) {
    bytes.parser.write(decoder.write(Buffer.from([byte])));
  }
  assert.deepEqual(whole.events, ['header', 'stanza', 'stanza', 'end']);
  assert.deepEqual(bytes.events, whole.events);
  assert.deepEqual(bytes.stanzas.map((s) => serialize(s)), whole.stanzas.map((s) => serialize(s)));
  assert.equal(serialize(whole.stanzas[0]), '<message><body>é 😀</body></message>');
});

test('bad input is reported once with its condition', () => {
  const big = (length: number) => `<m>${'a'.repeat(length - '<m></m>'.length)}</m>`;
  const deep = (depth: number) => `${'<a>'.repeat(depth)}${'</a>'.repeat(depth)}`;
  const cases: [string, string][] = [
    [`<!DOCTYPE a>${HEADER}`, 'restricted-xml'],
    [`${HEADER}<!-- c --><m/>`, 'restricted-xml'],
    [`${HEADER}<?pi x?><m/>`, 'restricted-xml'],
    [`${HEADER}<a></b><m/>`, 'not-well-formed'],
    ["<stream to='x'><m/>", 'invalid-namespace'],
    [`${HEADER}${big(MAX_STANZA_CHARS + 1)}<m/>`, 'policy-violation'],
    [`${HEADER}<m>${'a'.repeat(MAX_STANZA_CHARS + 1)}`, 'policy-violation'],
    [`${HEADER}${deep(33)}<m/>`, 'policy-violation'],
  ];
  for (const [input, condition] of cases) {
    const { parser, events } = record();
    parser.write(input);
    parser.write('<m/>');
    assert.deepEqual(events.filter((e) => e !== 'header'), [condition], input.slice(-40));
  }
});

test('a stanza at the limits passes', () => {
  const { parser, events } = record();
  parser.write(`${HEADER}<m>${'a'.repeat(MAX_STANZA_CHARS - '<m></m>'.length)}</m>`);
  parser.write(`${'<a>'.repeat(32)}${'</a>'.repeat(32)}`);
  assert.deepEqual(events, ['header', 'stanza', 'stanza']);
});

test('stop() inside onStanza ends the reporting', () => {
  const { parser, events } = record((p) => p.stop());
  parser.write(`${HEADER}<a/><b/></stream:stream>`);
  assert.deepEqual(events, ['header', 'stanza']);
});

test('addresses are parsed, normalised and written back', () => {
  const jid = parseJid('Channel.EN__1@Conference.1.2.3.4/Sbrw.100');
  assert.deepEqual(jid, { node: 'channel.en__1', domain: 'conference.1.2.3.4', resource: 'Sbrw.100' });
  assert.equal(formatJid(jid!), 'channel.en__1@conference.1.2.3.4/Sbrw.100');
  assert.deepEqual(parseJid('127.0.0.1'), { node: null, domain: '127.0.0.1', resource: null });
  assert.equal(formatJid(parseJid('127.0.0.1')!), '127.0.0.1');
  for (const bad of ['', '@x', 'a@', 'a@b/', 'a b@x', 'a<@x']) {
    assert.equal(parseJid(bad), null, bad);
  }
});

test('whitespace before the XML declaration is ignored', () => {
  const { parser, events } = record();
  parser.write('\n');
  parser.write(` \r\n${HEADER}<presence/>`);
  assert.deepEqual(events, ['header', 'stanza']);
});
