import assert from 'node:assert/strict';
import { createSocket } from 'node:dgram';
import type { Socket } from 'node:dgram';
import { once } from 'node:events';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { addressKey, MAX_DATAGRAM_BYTES, UdpEndpoint } from '../../src/realtime/udp/udp-endpoint.js';

async function client(t: TestContext): Promise<Socket> {
  const socket = createSocket('udp4');
  t.after(() => socket.close());
  socket.bind(0, '127.0.0.1');
  await once(socket, 'listening');
  return socket;
}

async function reply(socket: Socket): Promise<string> {
  const [data] = await once(socket, 'message', { signal: AbortSignal.timeout(5000) });
  return (data as Buffer).toString();
}

test('a datagram is answered to its sender, also after a handler threw', async (t) => {
  const endpoint: UdpEndpoint = new UdpEndpoint('test', (data, from) => {
    if (data.toString() === 'bad') {
      throw new Error('handler failed');
    }
    endpoint.send(Buffer.from(`${data.length}`), from);
  });
  t.after(() => endpoint.close());
  const port = await endpoint.listen(0);
  assert.ok(port > 0);
  const socket = await client(t);
  socket.send('bad', port, '127.0.0.1');
  socket.send(Buffer.alloc(MAX_DATAGRAM_BYTES + 1), port, '127.0.0.1');
  socket.send(Buffer.alloc(MAX_DATAGRAM_BYTES), port, '127.0.0.1');
  assert.equal(await reply(socket), '1024');
});

test('a used port is refused by name, and close and send after it are harmless', async (t) => {
  const first = new UdpEndpoint('first', () => {});
  t.after(() => first.close());
  const port = await first.listen(0);
  const second = new UdpEndpoint('second', () => {});
  await assert.rejects(second.listen(port), new RegExp(`${port}`));
  await second.close();
  await first.close();
  await first.close();
  first.send(Buffer.from('late'), { address: '127.0.0.1', port });
});

test('an address key is address and port', () => {
  assert.equal(addressKey({ address: '10.0.0.1', port: 7 }), '10.0.0.1:7');
});
