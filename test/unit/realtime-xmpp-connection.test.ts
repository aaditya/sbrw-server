import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { connect } from 'node:net';
import type { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { TestContext } from 'node:test';
import { connect as tlsConnect } from 'node:tls';
import type { SecureContext } from 'node:tls';
import type { XmppClientConnection } from '../../src/realtime/xmpp/client-connection.js';
import { loadTlsContext } from '../../src/realtime/xmpp/tls-context.js';
import type { ClientConnection } from '../../src/realtime/xmpp/types.js';
import { element, serialize } from '../../src/realtime/xmpp/xml-element.js';
import { XmppListener } from '../../src/realtime/xmpp/xmpp-listener.js';

const OPEN = "<?xml version='1.0'?><stream:stream to='127.0.0.1' xmlns='jabber:client' "
  + "xmlns:stream='http://etherx.jabber.org/streams' version='1.0'>";
const STARTTLS = "<starttls xmlns='urn:ietf:params:xml:ns:xmpp-tls'/>";
const HEADER = new RegExp("^<\\?xml version='1\\.0' encoding='UTF-8'\\?>"
  + '<stream:stream xmlns:stream="http://etherx\\.jabber\\.org/streams" xmlns="jabber:client" '
  + 'from="127\\.0\\.0\\.1" id="([0-9a-f]{24})" xml:lang="en" version="1\\.0">');
const IQ_AUTH = '<auth xmlns="http://jabber.org/features/iq-auth"/>';
const PROCEED = '<proceed xmlns="urn:ietf:params:xml:ns:xmpp-tls"/>';
const streamError = (condition: string) =>
  `<stream:error><${condition} xmlns="urn:ietf:params:xml:ns:xmpp-streams"/></stream:error></stream:stream>`;
const bounded = () => ({ signal: AbortSignal.timeout(5000) });

const dir = await mkdtemp(join(tmpdir(), 'sbrw-xmpp-'));
const secureContext: SecureContext = await loadTlsContext(dir, '127.0.0.1', () => Date.now());
after(() => rm(dir, { recursive: true, force: true }));

async function setup(t: TestContext, options: { maxConnections?: number } = {}) {
  const clock = { time: 1_000_000 };
  const events = new EventEmitter();
  const stanzas: { connection: XmppClientConnection; text: string }[] = [];
  const closed: ClientConnection[] = [];
  const listener = new XmppListener({
    ...options,
    domain: '127.0.0.1',
    secureContext,
    now: () => clock.time,
    handler: {
      onStanza: (connection, stanza) => {
        stanzas.push({ connection: connection as XmppClientConnection, text: serialize(stanza) });
        events.emit('stanza');
      },
      onClose: (connection) => {
        closed.push(connection);
        events.emit('close');
      },
    },
  });
  const port = await listener.listen(0);
  t.after(() => listener.close());

  // A client that keeps everything it receives.
  function reader(socket: Socket) {
    let received = '';
    socket.setEncoding('utf8');
    socket.on('data', (data: string) => {
      received += data;
    });
    socket.on('error', () => {});
    const until = async (part: string) => {
      while (!received.includes(part)) {
        await once(socket, 'data', bounded());
      }
      const all = received;
      received = '';
      return all;
    };
    return { socket, until };
  }
  async function dial() {
    const socket = connect(port, '127.0.0.1');
    t.after(() => socket.destroy());
    const client = reader(socket);
    await once(socket, 'connect', bounded());
    return client;
  }
  const stanzaCount = async (count: number) => {
    while (stanzas.length < count) {
      await once(events, 'stanza', bounded());
    }
  };
  const closeCount = async (count: number) => {
    while (closed.length < count) {
      await once(events, 'close', bounded());
    }
  };
  // A client whose stream is open and whose connection the handler has seen.
  async function opened() {
    const client = await dial();
    const before = stanzas.length;
    client.socket.write(`${OPEN}<a/>`);
    await client.until('</stream:features>');
    await stanzaCount(before + 1);
    return { ...client, connection: stanzas.at(-1)!.connection };
  }
  async function secured() {
    const client = await dial();
    client.socket.write(OPEN);
    const first = await client.until('</stream:features>');
    client.socket.write(STARTTLS);
    assert.equal(await client.until('/>'), PROCEED);
    client.socket.removeAllListeners('data');
    const socket = tlsConnect({
      socket: client.socket,
      rejectUnauthorized: false,
      minVersion: 'TLSv1',
      maxVersion: 'TLSv1',
      ciphers: 'AES128-SHA:@SECLEVEL=0',
    });
    t.after(() => socket.destroy());
    const secure = reader(socket);
    await once(socket, 'secureConnect', bounded());
    socket.write(OPEN);
    return { ...secure, first, again: await secure.until('</stream:features>') };
  }
  return { listener, port, clock, stanzas, closed, dial, opened, secured, stanzaCount, closeCount };
}

test('the stream header and features', async (t) => {
  const { dial } = await setup(t);
  const client = await dial();
  client.socket.write(OPEN);
  const reply = await client.until('</stream:features>');
  assert.match(reply, HEADER);
  assert.equal(reply.replace(HEADER, ''),
    `<stream:features><starttls xmlns="urn:ietf:params:xml:ns:xmpp-tls"/>${IQ_AUTH}</stream:features>`);
});

test('STARTTLS with a TLS 1.0 client keeps the stream id and drops starttls', async (t) => {
  const { secured, stanzas, stanzaCount, closeCount } = await setup(t);
  const client = await secured();
  assert.equal(HEADER.exec(client.again)?.[1], HEADER.exec(client.first)?.[1]);
  assert.equal(client.again.replace(HEADER, ''), `<stream:features>${IQ_AUTH}</stream:features>`);
  client.socket.write("<iq type='get' id='p'/>");
  await stanzaCount(1);
  assert.equal(stanzas[0].text, '<iq type="get" id="p"/>');
  client.socket.write(STARTTLS);
  assert.equal(await client.until('</stream:stream>'), streamError('policy-violation'));
  await closeCount(1);
});

test('nothing sent in clear after starttls is read', async (t) => {
  const { dial, stanzas, closeCount } = await setup(t);
  const client = await dial();
  client.socket.write(OPEN);
  await client.until('</stream:features>');
  client.socket.write(`${STARTTLS}<iq type='get' id='evil'/>`);
  await client.until(PROCEED);
  client.socket.end();
  await closeCount(1);
  assert.deepEqual(stanzas, []);
});

test('the end of the stream is answered, and a closed or reset socket is reported once', async (t) => {
  const { opened, closed, closeCount } = await setup(t);
  const polite = await opened();
  polite.socket.write('</stream:stream>');
  const ended = once(polite.socket, 'end', bounded());
  assert.equal(await polite.until('</stream:stream>'), '</stream:stream>');
  await ended;
  const rude = await opened();
  rude.socket.resetAndDestroy();
  await closeCount(2);
  assert.deepEqual(closed, [polite.connection, rude.connection]);
});

test('bad input before the header still gets a header first', async (t) => {
  const { dial } = await setup(t);
  const client = await dial();
  client.socket.write('<!DOCTYPE x><stream>');
  const reply = await client.until('</stream:stream>');
  assert.match(reply, HEADER);
  assert.equal(reply.replace(HEADER, ''), streamError('restricted-xml'));
  const other = await dial();
  other.socket.write('<a></b>');
  assert.equal((await other.until('</stream:stream>')).replace(HEADER, ''), streamError('invalid-namespace'));
});

test('a connection that does not log in is dropped after 30 seconds', async (t) => {
  const { listener, clock, opened } = await setup(t);
  const idle = await opened();
  const known = await opened();
  known.connection.markAuthenticated('sbrw.1@127.0.0.1/EA-Chat');
  clock.time += 29_999;
  listener.sweep();
  assert.equal(known.connection.authenticated, true);
  clock.time += 1;
  listener.sweep();
  assert.equal(await idle.until('</stream:stream>'), streamError('connection-timeout'));
  known.connection.send(element('still'));
  assert.equal(await known.until('<still/>'), '<still/>');
});

test('a silent logged-in client is pinged, then dropped', async (t) => {
  const { listener, clock, opened, stanzaCount } = await setup(t);
  const client = await opened();
  client.connection.markAuthenticated('sbrw.1@127.0.0.1/EA-Chat');
  clock.time += 180_000;
  listener.sweep();
  listener.sweep();
  client.connection.send(element('mark'));
  assert.equal(await client.until('<mark/>'),
    '<iq type="get" id="ping-1" from="127.0.0.1" to="sbrw.1@127.0.0.1/EA-Chat">'
    + '<ping xmlns="urn:xmpp:ping"/></iq><mark/>');
  client.socket.write('<b/>');
  await stanzaCount(2);
  clock.time += 180_000;
  listener.sweep();
  assert.match(await client.until('</iq>'), /id="ping-2"/);
  clock.time += 180_000;
  listener.sweep();
  assert.equal(await client.until('</stream:stream>'), streamError('connection-timeout'));
});

test('at most 20 connections of one address wait for a login', async (t) => {
  const { dial, opened } = await setup(t);
  const clients = [];
  for (let n = 0; n < 20; n += 1) {
    clients.push(await opened());
  }
  const refused = await dial();
  await once(refused.socket, 'close', bounded());
  for (const client of clients) {
    client.connection.markAuthenticated('sbrw.1@127.0.0.1/EA-Chat');
  }
  await opened();
});

test('the total number of connections is limited', async (t) => {
  const { dial, opened, secured, closeCount } = await setup(t, { maxConnections: 2 });
  await opened();
  const tls = await secured();
  const refused = await dial();
  await once(refused.socket, 'close', bounded());
  // A connection that went away after STARTTLS gives its place back.
  tls.socket.destroy();
  await closeCount(1);
  await opened();
});

test('a client that never reads is cut off', async (t) => {
  const { opened, closeCount } = await setup(t);
  const client = await opened();
  client.socket.pause();
  const big = element('big', undefined, {}, ['x'.repeat(64 * 1024)]);
  for (let n = 0; n < 400; n += 1) {
    client.connection.send(big);
  }
  await closeCount(1);
});

test('a TLS client that never reads is cut off too', async (t) => {
  const { secured, stanzas, stanzaCount, closeCount } = await setup(t);
  const client = await secured();
  client.socket.write('<a/>');
  await stanzaCount(1);
  client.socket.pause();
  const big = element('big', undefined, {}, ['x'.repeat(64 * 1024)]);
  for (let n = 0; n < 400; n += 1) {
    stanzas[0].connection.send(big);
  }
  await closeCount(1);
});

test('closing the listener tells every client and frees the port', async (t) => {
  const { listener, port, opened, secured, closed } = await setup(t);
  const plain = await opened();
  const tls = await secured();
  const told = [plain.until('</stream:stream>'), tls.until('</stream:stream>')];
  await listener.close();
  for (const reply of await Promise.all(told)) {
    assert.equal(reply, streamError('system-shutdown'));
  }
  assert.equal(closed.length, 2);
  const next = new XmppListener({
    domain: '127.0.0.1',
    secureContext,
    now: () => 0,
    handler: { onStanza: () => {}, onClose: () => {} },
  });
  assert.equal(await next.listen(port), port);
  await assert.rejects(new XmppListener({
    domain: '127.0.0.1',
    secureContext,
    now: () => 0,
    handler: { onStanza: () => {}, onClose: () => {} },
  }).listen(port), new RegExp(String(port)));
  await next.close();
});
