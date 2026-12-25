// Worked examples from the Soapbox Race World MP source code by Nilzao, 2018.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RaceRelay, TALKER_TIMEOUT_MS } from '../../src/realtime/race/race-relay.js';
import { RaceSessionRegistry } from '../../src/realtime/race/race-session-registry.js';
import type { UdpAddress } from '../../src/realtime/udp/udp-endpoint.js';

const hex = (text: string): Buffer => Buffer.from(text, 'hex');
const fixedRandom = (size: number): Buffer => Buffer.from(Array.from({ length: size }, (_, i) => i));

const A: UdpAddress = { address: '10.0.0.1', port: 1000 };
const B: UdpAddress = { address: '10.0.0.1', port: 2000 };
const B_MOVED: UdpAddress = { address: '10.0.0.1', port: 2001 };

const syncHello = (slot: string): Buffer => hex(`0000020700000000000001ffff00060000000007${slot}ff00000000`);
const SYNC = hex('0000030700000000000002ffff01020000ff00000000');
const KEEP_ALIVE = hex('0000040700000000000003ffffff00000000');
const BEFORE_100 = hex('010000010000ffffffff0203414c50120412345678ffaabbccdd00');
const BEFORE_200 = hex('010100010000ffffffff0203425241120498765432ffaabbccdd00');
const AFTER_100 = hex('01000002000000000000120411111111ffaabbccdd00');

function setup(personas: readonly number[] = [100, 200]) {
  const clock = { now: 1_700_000_000_000 };
  const registry = new RaceSessionRegistry(() => clock.now, fixedRandom);
  const tickets = registry.createSession(7, personas);
  let sent: [number, string][] = [];
  const relay = new RaceRelay({
    now: () => clock.now,
    send: (data, to) => sent.push([to.port, data.toString('hex')]),
    registry,
  });
  // Everything sent in answer to one packet, as [port, bytes].
  const exchange = (data: Buffer, from: UdpAddress): [number, string][] => {
    sent = [];
    relay.handle(data, from);
    return sent;
  };
  const hello = (personaId: number): Buffer => {
    const ticket = Buffer.from(tickets.get(personaId)!, 'base64').toString('hex');
    return hex(`00000106${ticket}${'aa'.repeat(16)}00138800000000`);
  };
  const start = (): void => {
    exchange(hello(100), A);
    exchange(hello(200), B);
    exchange(syncHello('04'), A);
    exchange(syncHello('24'), B);
  };
  return { clock, registry, relay, exchange, hello, start };
}

const ports = (sent: [number, string][]): number[] => sent.map(([port]) => port).sort();

test('the worked example, byte for byte', () => {
  const { exchange, hello } = setup();
  assert.deepEqual(exchange(hello(100), A), []);
  assert.deepEqual(exchange(hello(200), B), [
    [1000, '000001016800138801010101'],
    [2000, '000001016800138801010101'],
  ]);

  const first = '000002026800138800027fff0006000000000703ff01010101';
  const second = '000003026800138800027fff0006000000000703ff01010101';
  assert.deepEqual(exchange(syncHello('04'), A), [[1000, first]]);
  assert.deepEqual(exchange(syncHello('24'), B), [[2000, first], [1000, second], [2000, second]]);

  assert.deepEqual(exchange(SYNC, A), [[1000, '00000402680013880003bfff01030040b7ff01010101']]);
  assert.deepEqual(exchange(KEEP_ALIVE, A), [[1000, '00000502680013880004dfffff01010101']]);

  // 200 has not said who is driving yet.
  assert.deepEqual(exchange(BEFORE_100, A), []);
  assert.deepEqual(exchange(BEFORE_200, B), [
    [1000, '010100010000ffff0203425241120498765432ff01010101'],
  ]);
});

test('a game is told who is driving until it accepts a player packet, however far the other one is', () => {
  const { exchange, start } = setup();
  start();
  exchange(BEFORE_100, A);
  exchange(BEFORE_200, B);
  // 100 has accepted one and sends positions only; 200 still gets the name, with the newest position.
  assert.deepEqual(exchange(AFTER_100, A), [[2000, '010000010000ffff0203414c50120411111111ff01010101']]);
  exchange(hex('01010001000100017fff120498765432ffaabbccdd00'), B);
  assert.deepEqual(exchange(AFTER_100, A), [[2000, '010000020001ffff120411111111ff01010101']]);
});

test('only what has arrived is confirmed, with a gap for what is missing', () => {
  const { exchange, start } = setup();
  start();
  const confirmed = (packet: Buffer): string => exchange(packet, A)[0]![1].slice(16, 24);
  const keepAlive = (counter: string): Buffer => hex(`00${counter}07000000000000ffffffff00000000`);
  // A repeated acknowledgement in the client's packet changes nothing: its own counter is what counts.
  assert.equal(confirmed(keepAlive('0003')), '0003bfff');
  assert.equal(confirmed(keepAlive('0005')), '00056fff');
  assert.equal(confirmed(keepAlive('0004')), '0005efff');
});

test('a hello that does not match a ticket gets nothing', () => {
  const { exchange, hello } = setup();
  const forged = hello(100);
  forged[4 + 20]! ^= 1;
  assert.deepEqual(exchange(forged, A), []);
  const unknown = hello(100);
  unknown[4 + 8]! ^= 1;
  assert.deepEqual(exchange(unknown, A), []);
  assert.deepEqual(exchange(syncHello('04'), A), []);
});

test('a hello from a new port takes the place of the old one', () => {
  const { exchange, hello, start } = setup();
  start();
  assert.deepEqual(ports(exchange(hello(200), B_MOVED)), [2001]);
  assert.deepEqual(exchange(SYNC, B), []);
  assert.deepEqual(ports(exchange(SYNC, B_MOVED)), [2001]);
  exchange(syncHello('24'), B_MOVED);
  exchange(BEFORE_200, B_MOVED);
  assert.deepEqual(ports(exchange(BEFORE_100, A)), [2001]);
});

test('a race waits for all its racers', () => {
  const { exchange, hello } = setup([100, 200, 300]);
  assert.deepEqual(exchange(hello(100), A), []);
  assert.deepEqual(exchange(hello(200), B), []);
  assert.equal(exchange(hello(300), B_MOVED).length, 3);
});

test('silent talkers are removed and active ones keep their session', () => {
  const { clock, registry, relay, exchange, hello, start } = setup();
  start();
  for (let i = 0; i < 12; i++) {
    clock.now += TALKER_TIMEOUT_MS / 2;
    exchange(KEEP_ALIVE, A);
    relay.sweep();
    registry.sweep();
  }
  assert.equal(relay.sessionCount(), 1);
  assert.deepEqual(ports(exchange(BEFORE_100, A)), []);
  assert.deepEqual(exchange(KEEP_ALIVE, B), []);
  // Six minutes after the tickets were made they still work.
  assert.equal(exchange(hello(200), B).length, 1);

  clock.now += TALKER_TIMEOUT_MS + 1;
  relay.sweep();
  assert.equal(relay.sessionCount(), 0);
  assert.deepEqual(exchange(KEEP_ALIVE, A), []);
});

test('random bytes from a known address never throw', () => {
  const { relay, start } = setup();
  start();
  let seed = 1;
  const random = (limit: number): number => {
    seed = (seed * 48271) % 0x7fffffff;
    return seed % limit;
  };
  for (let round = 0; round < 200; round++) {
    const data = Buffer.from(Array.from({ length: random(1025) }, () => random(256)));
    // Half of them start like a player or a control packet.
    if (round % 2 && data.length > 10) {
      data[0] = random(2);
      data[3] = 6 + random(2);
      data.fill(0xff, 6, 10);
    }
    assert.doesNotThrow(() => relay.handle(data, A));
  }
});

test('a talker has at most 60 packets a second forwarded, also across a new hello', () => {
  const { clock, exchange, hello, start } = setup();
  start();
  exchange(BEFORE_100, A);
  // Nothing of 100 was forwarded yet: its first packet came before 200 had sent its parts.
  exchange(BEFORE_200, B);
  const forwarded = (count: number): number =>
    Array.from({ length: count }, () => exchange(AFTER_100, A).length).reduce((sum, n) => sum + n, 0);
  assert.equal(forwarded(70), 60);
  clock.now += 999;
  assert.equal(forwarded(1), 0);
  exchange(hello(100), A);
  assert.deepEqual(exchange(BEFORE_100, A), []);
  clock.now += 1;
  assert.ok(forwarded(1) > 0);
});

// The place each of the two is known by to the other one, after these sync hellos.
function places(...claims: ['A' | 'B', string][]): string[] {
  const { exchange, hello } = setup();
  exchange(hello(100), A);
  exchange(hello(200), B);
  for (const [who, slot] of claims) {
    exchange(syncHello(slot), who === 'A' ? A : B);
  }
  exchange(BEFORE_100, A);
  exchange(BEFORE_200, B);
  return [exchange(AFTER_100, A), exchange(BEFORE_200, B)].map(([sent]) => sent![1].slice(2, 4));
}

test('a racer has the place its game names, also when the tickets say otherwise', () => {
  // Byte 20 is 04 for place 0 and 24 for place 1.
  assert.deepEqual(places(['A', '24'], ['B', '04']), ['01', '00']);
});

test('a racer cannot take a place that is claimed, is not in the race, or change its own', () => {
  assert.deepEqual(places(['A', '04'], ['B', '04']), ['00', '01']);
  assert.deepEqual(places(['A', 'e4'], ['B', '24']), ['00', '01']);
  assert.deepEqual(places(['A', '04'], ['B', '24'], ['A', '24']), ['00', '01']);
});

test('at most 5 hellos of a talker are answered a second, also from a new port', () => {
  const { clock, exchange, hello } = setup();
  // Unanswered hellos of a race that is not full do not count.
  for (let i = 0; i < 8; i++) {
    exchange(hello(100), A);
  }
  const answered = (count: number, from: UdpAddress): number =>
    Array.from({ length: count }, () => exchange(hello(200), from).length).reduce((sum, n) => sum + n, 0);
  // Not started yet: each answered hello goes to both racers.
  assert.equal(answered(9, B), 10);
  clock.now += 999;
  assert.equal(answered(1, B_MOVED), 0);
  clock.now += 1;
  assert.equal(answered(1, B_MOVED), 2);
});

test('at most 5 sync hellos of a talker are answered a second, also across a new hello', () => {
  const { clock, exchange, hello } = setup();
  exchange(hello(100), A);
  exchange(hello(200), B);
  const answered = (count: number): number =>
    Array.from({ length: count }, () => exchange(syncHello('04'), A).length).reduce((sum, n) => sum + n, 0);
  assert.equal(answered(9), 5);
  exchange(hello(100), A);
  assert.equal(answered(1), 0);
  clock.now += 1000;
  assert.equal(answered(1), 1);
});

test('after the start a repeated hello or sync hello answers only its sender', () => {
  const { exchange, hello, start } = setup();
  start();
  assert.deepEqual(ports(exchange(syncHello('04'), A)), [1000]);
  assert.deepEqual(ports(exchange(hello(100), A)), [1000]);
  assert.deepEqual(ports(exchange(syncHello('04'), A)), [1000]);
});

test('a sync hello of a race that is not full does not count as the start', () => {
  const { exchange, hello } = setup();
  exchange(hello(100), A);
  exchange(syncHello('04'), A);
  assert.deepEqual(ports(exchange(hello(200), B)), [1000, 2000]);
  assert.deepEqual(ports(exchange(syncHello('24'), B)), [1000, 2000, 2000]);
});
