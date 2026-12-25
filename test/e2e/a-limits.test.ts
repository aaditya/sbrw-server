import assert from 'node:assert/strict';
import { once } from 'node:events';
import { connect } from 'node:net';
import type { AddressInfo, Socket } from 'node:net';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { Controller, Module, Post } from '@nestjs/common';
import { Html, TextBody } from '../../src/common/http.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

@Controller('test')
class TestController {
  @Post('text')
  @Html()
  text(@TextBody() body: string): string {
    return `${body.length}`;
  }
}

@Module({ controllers: [TestController] })
class TestModule {}

const MB = 1024 * 1024;
const POST = 'POST /Engine.svc/test/text HTTP/1.1\r\nHost: x\r\n';

async function start(t: TestContext, env: Record<string, string>) {
  const server = await startTestApp({ seed: false, extra: [TestModule], env });
  const sockets: Socket[] = [];
  t.after(async () => {
    sockets.forEach((socket) => socket.destroy());
    await server.close();
  });
  const { port } = server.app.getHttpServer().address() as AddressInfo;
  /** A raw connection, which has sent head; what it receives is collected. */
  const dial = async (head = '') => {
    const socket = connect(port, '127.0.0.1');
    sockets.push(socket);
    const received: string[] = [];
    socket.setEncoding('latin1').on('data', (data: string) => received.push(data)).on('error', () => {});
    await once(socket, 'connect');
    socket.write(head);
    // A refused connection may end with a reset, which once() would throw.
    const closed = () => new Promise<void>((resolve) => socket.once('close', () => resolve()));
    return { socket, answer: () => received.join(''), closed };
  };
  return { server, dial };
}

/** Waits, for at most five seconds, until the condition holds. */
async function until(condition: () => boolean | Promise<boolean>): Promise<void> {
  const signal = AbortSignal.timeout(5000);
  while (!(await condition())) {
    signal.throwIfAborted();
    await new Promise(setImmediate);
  }
}

const connections = (server: TestApp) =>
  new Promise<number>((resolve) => server.app.getHttpServer().getConnections((_, count) => resolve(count)));

test('one address cannot use up all connections', async (t) => {
  const { server, dial } = await start(t, { MAX_CONNECTIONS_PER_IP: '2' });
  const get = 'GET /Engine.svc/x HTTP/1.1\r\nHost: x\r\n\r\n';
  const held = await dial();
  // The second place is used and given back by every way a connection ends.
  const ends: ((open: Awaited<ReturnType<typeof dial>>) => void)[] = [
    (open) => open.socket.end(),
    (open) => open.socket.destroy(),
    (open) => open.socket.resetAndDestroy(),
    // Closed by the server: after an answer, and after what is no request.
    (open) => open.socket.write(get),
    (open) => open.socket.write('nonsense\r\n\r\n'),
  ];
  for (const end of ends) {
    const second = await dial();
    const third = await dial(get);
    await third.closed();
    assert.equal(third.answer(), '', 'refused before anything is read');
    end(second);
    await until(async () => (await connections(server)) === 1);
  }
  const last = await dial(get);
  await last.closed();
  assert.match(last.answer(), /^HTTP\/1\.1 200/);
  held.socket.destroy();
});

test('0 turns the limit per address off', async (t) => {
  const { server, dial } = await start(t, { MAX_CONNECTIONS_PER_IP: '0' });
  await Promise.all(Array.from({ length: 60 }, () => dial()));
  await until(async () => (await connections(server)) === 60);
});

test('unfinished bodies of requests without a session hold under 64 MB', async (t) => {
  const { server, dial } = await start(t, { MAX_CONNECTIONS_PER_IP: '0' });
  const { headers } = await server.signUp();
  const post = async (extra: Record<string, string> = {}) =>
    (await server.request('POST', '/test/text', { headers: extra, body: 'a' })).status;
  // The server closes these itself only once the reservation is gone.
  const announce = (header: string) => dial(`${POST}${header}\r\n\r\n`);
  const open = await Promise.all(Array.from({ length: 63 }, () => announce(`Content-Length: ${MB}`)));
  const last = await announce('Transfer-Encoding: chunked');
  await until(async () => (await post()) === 503);
  assert.equal(await post(headers), 200, 'a player with a session is not held up');
  assert.equal(await post({ ...headers, securityToken: 'wrong' }), 503);

  // Aborted.
  last.socket.destroy();
  await until(async () => (await post()) === 200);
  // Finished, many times over in the one place left.
  for (let i = 0; i < 3; i += 1) {
    const full = await announce(`Content-Length: ${MB}`);
    full.socket.write('a'.repeat(MB));
    await full.closed();
    assert.match(full.answer(), /^HTTP\/1\.1 200/);
  }
  // Failed.
  const broken = await announce('Content-Encoding: gzip\r\nContent-Length: 3');
  broken.socket.write('abc');
  await broken.closed();
  assert.match(broken.answer(), /^HTTP\/1\.1 400/);
  assert.equal(await post(), 200);
  open.forEach(({ socket }) => socket.destroy());
});

test('a request sent behind another on one connection gives its bytes back too', async (t) => {
  const { server, dial } = await start(t, { MAX_CONNECTIONS_PER_IP: '0' });
  const post = async () => (await server.request('POST', '/test/text', { body: 'a' })).status;
  // Its answer is never sent: the connection closes after the first. The first has no body, so that bytes which are
  // never given back fill all 64 MB and refuse even the smallest one.
  const behind = `${POST}Content-Length: ${MB}\r\n\r\n`;
  for (let i = 0; i < 70; i += 1) {
    const pair = await dial(`${POST}Content-Length: 0\r\n\r\n${behind}`);
    await pair.closed();
  }
  await until(async () => (await connections(server)) === 0);
  assert.equal(await post(), 200);
});
