import assert from 'node:assert/strict';
import { X509Certificate } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readdir, readFile, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { connect, createServer } from 'node:net';
import type { AddressInfo, Server, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { connect as tlsConnect, TLSSocket } from 'node:tls';
import type { ConnectionOptions, SecureContext } from 'node:tls';
import { loadTlsContext } from '../../src/realtime/xmpp/tls-context.js';

const NOW = () => Date.now();
const OLD_CLIENT: ConnectionOptions = {
  minVersion: 'TLSv1',
  maxVersion: 'TLSv1',
  ciphers: 'AES128-SHA:@SECLEVEL=0',
};

async function temporaryDirectory(t: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'sbrw-tls-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function listen(t: TestContext, server: Server): Promise<number> {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return (server.address() as AddressInfo).port;
}

// A client and a server end of TLS, with everything the server puts on the wire kept in `wire`.
async function tlsPair(t: TestContext, secureContext: SecureContext, client: ConnectionOptions) {
  const wire: Buffer[] = [];
  let accept: (socket: TLSSocket) => void;
  const accepted = new Promise<TLSSocket>((resolve) => {
    accept = resolve;
  });
  const port = await listen(t, createServer((raw: Socket) => {
    const secured = new TLSSocket(raw, { isServer: true, secureContext });
    secured.once('secure', () => accept(secured));
    t.after(() => secured.destroy());
  }));
  const proxyPort = await listen(t, createServer((down) => {
    const up = connect(port, '127.0.0.1');
    down.pipe(up);
    up.on('data', (data: Buffer) => {
      wire.push(data);
      down.write(data);
    });
    t.after(() => {
      up.destroy();
      down.destroy();
    });
  }));
  const socket = tlsConnect({ port: proxyPort, host: '127.0.0.1', rejectUnauthorized: false, ...client });
  t.after(() => socket.destroy());
  await once(socket, 'secureConnect');
  return { socket, server: await accepted, wire };
}

function recordTypes(data: Buffer): number[] {
  const types: number[] = [];
  for (let at = 0; at + 5 <= data.length; at += 5 + data.readUInt16BE(at + 3)) {
    types.push(data[at]);
  }
  return types;
}

test('the first call writes a key and a certificate, later calls reuse them', async (t) => {
  const dir = join(await temporaryDirectory(t), 'data');
  await loadTlsContext(dir, '127.0.0.1', NOW);
  assert.deepEqual((await readdir(dir)).sort(), ['xmpp-cert.pem', 'xmpp-key.pem']);
  if (process.platform !== 'win32') {
    assert.equal((await stat(join(dir, 'xmpp-key.pem'))).mode & 0o777, 0o600);
  }
  const first = await readFile(join(dir, 'xmpp-cert.pem'));
  await loadTlsContext(dir, '127.0.0.1', NOW);
  assert.deepEqual(await readFile(join(dir, 'xmpp-cert.pem')), first);
});

test('a missing or broken file makes both again', async (t) => {
  const dir = await temporaryDirectory(t);
  const key = join(dir, 'xmpp-key.pem');
  const cert = join(dir, 'xmpp-cert.pem');
  await loadTlsContext(dir, '127.0.0.1', NOW);
  for (const damage of [() => unlink(key), () => unlink(cert), () => writeFile(cert, 'garbage')]) {
    const before = [await readFile(key, 'utf8'), await readFile(cert, 'utf8')];
    await damage();
    await loadTlsContext(dir, '127.0.0.1', NOW);
    assert.notEqual(await readFile(key, 'utf8'), before[0]);
    assert.notEqual(await readFile(cert, 'utf8'), before[1]);
  }
});

test('the certificate names the public host and lasts ten years', async (t) => {
  for (const [host, san] of [['127.0.0.1', 'IP Address:127.0.0.1'], ['play.example.org', 'DNS:play.example.org']]) {
    const dir = await temporaryDirectory(t);
    await loadTlsContext(dir, host, NOW);
    const certificate = new X509Certificate(await readFile(join(dir, 'xmpp-cert.pem')));
    assert.equal(certificate.subject, `CN=${host}`);
    assert.equal(certificate.subjectAltName, san);
    assert.ok(Date.parse(certificate.validTo) - NOW() > 9 * 365 * 86_400_000);
  }
});

test('a TLS 1.0 AES128-SHA client connects, and one write is one record', async (t) => {
  const context = await loadTlsContext(await temporaryDirectory(t), '127.0.0.1', NOW);
  const { socket, server, wire } = await tlsPair(t, context, OLD_CLIENT);
  assert.equal(socket.getProtocol(), 'TLSv1');
  server.once('data', (data) => server.write(data));
  socket.write('hello');
  const [echo] = await once(socket, 'data');
  assert.equal(String(echo), 'hello');
  wire.length = 0;
  server.write('0123456789');
  await once(socket, 'data');
  assert.deepEqual(recordTypes(Buffer.concat(wire)), [0x17]);
});

test('a TLS 1.2 client connects too', async (t) => {
  const context = await loadTlsContext(await temporaryDirectory(t), '127.0.0.1', NOW);
  const { socket } = await tlsPair(t, context, { minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2' });
  assert.equal(socket.getProtocol(), 'TLSv1.2');
});
