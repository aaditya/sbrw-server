// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FreeroamWorld } from '../../src/realtime/freeroam/freeroam-world.js';
import type { UdpAddress } from '../../src/realtime/udp/udp-endpoint.js';

const hex = (text: string): Buffer => Buffer.from(text, 'hex');
const zeros = (count: number): string => '00'.repeat(count);
const word = (value: number): string => value.toString(16).padStart(4, '0');

const T = 1_700_000_000_000;
const CHANNEL = '0000454e5f5f3100';
const PLAYER_A = `00414c504841${zeros(27)}${zeros(8)}64000000`;
const PLAYER_B = `00425241564f${zeros(27)}${zeros(8)}c8000000`;
const CAR_A = '123408061a8032271000';
const CAR_B = '123508061a8032290400';
const CAR_FAR = '123408061a80323a9800';
const HANDSHAKE = hex(`000006${zeros(49)}271000000000`);
const HANDSHAKE_REPLY = '0000016800bf1049260301';

// The only tickets the world of these tests knows start with this.
const KNOWN = '0a0b0c0dff';
const withTicket = (id: number): Buffer =>
  hex(`000006${KNOWN}${word(id)}${zeros(25)}${zeros(17)}271000000000`);

const packet = (echo: number, subpackets: string): Buffer =>
  hex(`0001${zeros(6)}${word(echo)}${zeros(6)}${subpackets}ff00000000`);
const subpacket = (type: string, body: string): string =>
  `${type}${(body.length / 2).toString(16).padStart(2, '0')}${body}`;
const complete = (player: string, car: string, echo = 0, channel = CHANNEL): Buffer =>
  packet(echo, subpacket('00', channel) + subpacket('01', player) + subpacket('12', car));
const carOnly = (car: string, echo = 0): Buffer => packet(echo, subpacket('12', car));

// A ground car at y = 2999.98 and x = (rawX + 0.5) * 0.06.
function carAt(rawX: number): string {
  const bits = (value: number, length: number): string => value.toString(2).padStart(length, '0');
  const all = `${bits(0x1234, 16)}0000` + `1${bits(0, 7)}${bits(50000, 17)}${bits(50, 11)}${bits(rawX, 17)}`;
  const padded = all.padEnd(Math.ceil(all.length / 8) * 8, '0');
  return Buffer.from(padded.match(/.{8}/g)!.map((byte) => parseInt(byte, 2))).toString('hex');
}

const playerNamed = (id: number): string => `00${zeros(40)}${id.toString(16).padStart(2, '0')}000000`;

const address = (port: number, host = '10.0.0.1'): UdpAddress => ({ address: host, port });
const A = address(1000);
const B = address(2000);

interface Slot {
  kind: 'empty' | 'same' | 'position' | 'full';
  personaId?: number;
}

function slots(reply: Buffer): Slot[] {
  let offset = 12;
  const result: Slot[] = [];
  while (result.length < 14) {
    if (reply.readUInt16BE(offset) === 0xffff || reply.readUInt16BE(offset) === 0x00ff) {
      result.push({ kind: reply[offset] === 0xff ? 'empty' : 'same' });
      offset += 2;
      continue;
    }
    const slot: Slot = { kind: 'position' };
    offset += 1;
    while (reply[offset] !== 0xff) {
      const length = reply[offset + 1]!;
      if (reply[offset] === 0x01) {
        slot.kind = 'full';
        slot.personaId = reply.readUInt32LE(offset + 2 + 41);
      }
      offset += 2 + length;
    }
    offset += 1;
    result.push(slot);
  }
  assert.equal(reply.subarray(offset).toString('hex'), '01010101');
  return result;
}

const filled = (reply: Buffer): Slot[] => slots(reply).filter((slot) => slot.kind !== 'empty');

function setup(options: { maxClients?: number; maxUnproven?: number } = {}) {
  const clock = { now: T };
  const sent: { data: Buffer; to: UdpAddress }[] = [];
  const world = new FreeroamWorld({
    now: () => clock.now,
    send: (data, to) => sent.push({ data, to }),
    isTicket: (ticket) => Buffer.from(ticket, 'base64').toString('hex').startsWith(KNOWN),
    maxClients: options.maxClients,
    maxUnproven: options.maxUnproven,
  });
  const exchange = (data: Buffer, from: UdpAddress): Buffer | undefined => {
    const before = sent.length;
    world.handle(data, from);
    assert.ok(sent.length <= before + 1);
    const answer = sent[before];
    assert.ok(!answer || (answer.to.address === from.address && answer.to.port === from.port));
    return answer?.data;
  };
  const join = (from: UdpAddress, player: string, car: string, channel = CHANNEL): void => {
    exchange(HANDSHAKE, from);
    exchange(complete(player, car, 0, channel), from);
  };
  // A viewer with a ticket of its own. Returns its last reply sequence.
  const prove = (from: UdpAddress, channel = CHANNEL): number => {
    exchange(withTicket(from.port), from);
    let sequence = 0;
    for (let i = 0; i < 10; i++) {
      clock.now += 50;
      sequence = exchange(complete(PLAYER_A, CAR_A, sequence, channel), from)!.readUInt16BE(0);
    }
    clock.now += 50;
    return sequence;
  };
  // Short packets use up the bytes of an unproven client, which is then not answered.
  const isProven = (from: UdpAddress): boolean => {
    exchange(complete(PLAYER_A, CAR_A), from);
    let answered = 0;
    for (let i = 0; i < 10; i++) {
      clock.now += 50;
      answered += exchange(packet(0, ''), from) ? 1 : 0;
    }
    return answered === 10;
  };
  return { clock, world, sent, exchange, join, prove, isProven };
}

test('the worked example, byte for byte', () => {
  const { clock, exchange } = setup();
  assert.equal(exchange(HANDSHAKE, A)?.toString('hex'), HANDSHAKE_REPLY);
  assert.equal(exchange(HANDSHAKE, B)?.toString('hex'), HANDSHAKE_REPLY);

  clock.now = T + 100;
  const alone = `0001026864bf100001ffff00${'ff'.repeat(28)}01010101`;
  const a1 = complete(PLAYER_A, CAR_A);
  const b1 = complete(PLAYER_B, CAR_B);
  assert.equal(exchange(a1, A)?.toString('hex'), alone);
  assert.equal(exchange(b1, B)?.toString('hex'), alone);

  clock.now = T + 200;
  const full = `00${subpacket('00', CHANNEL)}${subpacket('01', PLAYER_A)}${subpacket('12', CAR_A)}ff`;
  const withA = exchange(carOnly(CAR_B), B)!;
  assert.equal(withA.length, 113);
  assert.equal(withA.toString('hex'), `00020268c8bf100002ffff00${full}${'ff'.repeat(26)}01010101`);

  clock.now = T + 400;
  assert.equal(
    exchange(carOnly(CAR_B, 2), B)?.toString('hex'),
    `0003026990bf100003ffff0000ff${'ff'.repeat(26)}01010101`,
  );

  // A new car of A is sent as a position only.
  exchange(carOnly(CAR_A), A);
  // B needs a long packet here: its budget is down to 2 bytes. It gets one reply per 50 ms.
  clock.now = T + 450;
  const moved = exchange(complete(PLAYER_B, CAR_B, 2), B)!;
  assert.equal(moved.subarray(12, 26).toString('hex'), `00${subpacket('12', CAR_A)}ff`);
});

test('no answer to a stranger, or to a client without a car', () => {
  const { exchange } = setup();
  assert.equal(exchange(complete(PLAYER_A, CAR_A), A), undefined);
  exchange(HANDSHAKE, A);
  assert.equal(exchange(packet(0, subpacket('00', CHANNEL) + subpacket('01', PLAYER_A)), A), undefined);
});

test('a client without a ticket is shown within 300 units only', () => {
  const { clock, exchange, join, prove } = setup();
  prove(A);
  join(B, playerNamed(2), CAR_FAR);
  join(address(3000), playerNamed(3), CAR_B);
  exchange(carOnly(CAR_A), A);
  clock.now += 1000;
  assert.deepEqual(filled(exchange(carOnly(CAR_A), A)!), [{ kind: 'full', personaId: 3 }]);
  exchange(carOnly(CAR_FAR), address(3000));
  clock.now += 50;
  assert.deepEqual(filled(exchange(carOnly(CAR_A), A)!), []);
});

test('two logged-in players see each other at any distance', () => {
  const { clock, exchange, prove } = setup();
  prove(A);
  prove(B);
  exchange(carOnly(CAR_FAR), B);
  exchange(carOnly(CAR_A), A);
  clock.now += 200;
  assert.deepEqual(filled(exchange(carOnly(CAR_A), A)!).map((slot) => slot.kind), ['full']);
  // Still there, and followed, as it moves on.
  clock.now += 200;
  exchange(carOnly(carAt(60000)), B);
  assert.deepEqual(filled(exchange(carOnly(CAR_A), A)!).map((slot) => slot.kind), ['position']);
});

test('the 14 nearest enter one per spawn tick', () => {
  const { clock, exchange, join, prove } = setup();
  prove(A);
  // Player 16 is the nearest.
  for (let id = 1; id <= 16; id++) {
    join(address(3000 + id), playerNamed(id), carAt(20000 + (17 - id) * 100));
  }
  exchange(carOnly(CAR_A), A);
  const entered: number[] = [];
  for (let tick = 1; tick <= 16; tick++) {
    clock.now += 200;
    const now = filled(exchange(carOnly(CAR_A), A)!);
    assert.equal(now.length, Math.min(tick, 14));
    entered.push(...now.filter((slot) => slot.kind === 'full').map((slot) => slot.personaId!));
  }
  assert.deepEqual(entered, [16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
});

test('at most 3 full slots in one reply', () => {
  const { clock, exchange, join, prove } = setup();
  prove(A);
  for (let id = 1; id <= 5; id++) {
    join(address(3000 + id), playerNamed(id), carAt(20000 + id * 100));
  }
  exchange(carOnly(CAR_A), A);
  clock.now += 1000;
  const kinds = (reply: Buffer): string[] => filled(reply).map((slot) => slot.kind);
  assert.deepEqual(kinds(exchange(carOnly(CAR_A), A)!), ['full', 'full', 'full', 'position', 'position']);
  clock.now += 50;
  assert.deepEqual(kinds(exchange(carOnly(CAR_A), A)!), ['same', 'same', 'same', 'full', 'full']);
});

test('the own channel comes first when asked for', () => {
  const { clock, exchange, join, prove } = setup();
  const own = '0001454e5f5f3100';
  prove(A, own);
  join(B, playerNamed(2), carAt(20100), '000044455f5f3100');
  join(address(3000), playerNamed(3), CAR_B);
  exchange(carOnly(CAR_A), A);
  clock.now += 200;
  assert.deepEqual(filled(exchange(carOnly(CAR_A), A)!), [{ kind: 'full', personaId: 3 }]);
});

test('a full slot that is not acknowledged is sent again after 5 packets', () => {
  const { clock, exchange, join, prove } = setup();
  const old = prove(A);
  join(B, PLAYER_B, CAR_B);
  exchange(carOnly(CAR_A, old), A);
  const next = (): string => {
    clock.now += 200;
    exchange(carOnly(CAR_B), B);
    return filled(exchange(carOnly(CAR_A, old), A)!)[0]!.kind;
  };
  assert.deepEqual(
    [next(), next(), next(), next(), next(), next()],
    ['full', 'position', 'position', 'position', 'position', 'full'],
  );
});

test('a client silent for 5 seconds is removed', () => {
  const { clock, world, exchange } = setup();
  exchange(HANDSHAKE, A);
  clock.now += 4999;
  world.sweep();
  assert.equal(world.clientCount(), 1);
  clock.now += 1;
  world.sweep();
  assert.equal(world.clientCount(), 0);
});

test('an unproven sender never gets more bytes than it sent', () => {
  const { clock, world, sent, join } = setup();
  join(B, PLAYER_B, CAR_B);
  let received = 0;
  const fromA = (data: Buffer): void => {
    received += data.length;
    world.handle(data, A);
    const answered = sent.filter((s) => s.to.port === A.port).reduce((sum, s) => sum + s.data.length, 0);
    assert.ok(answered <= received, `${answered} bytes for ${received}`);
  };
  fromA(HANDSHAKE);
  fromA(complete(PLAYER_A, CAR_A));
  for (let i = 0; i < 50; i++) {
    clock.now += 200;
    world.handle(carOnly(i % 2 ? CAR_B : carAt(21000)), B);
    assert.equal(packet(0, '').length, 21);
    fromA(packet(0, ''));
  }
});

test('a ticket proves a client, and nothing it sends later does', () => {
  const { clock, exchange, isProven } = setup();
  exchange(withTicket(1), A);
  assert.equal(isProven(A), true);

  exchange(HANDSHAKE, B);
  let sequence = 0;
  for (let i = 0; i < 20; i++) {
    clock.now += 50;
    sequence = exchange(complete(PLAYER_B, CAR_B, sequence), B)!.readUInt16BE(0);
    assert.equal(sequence, i + 1);
  }
  for (let i = 0; i < 60; i++) {
    clock.now += 50;
    exchange(packet(sequence, ''), B);
  }
  assert.equal(isProven(B), false);
});

test('a ticket holds one client: a new address takes the place of the old one', () => {
  const { world, exchange, isProven } = setup();
  exchange(withTicket(1), A);
  exchange(withTicket(1), B);
  assert.equal(world.clientCount(), 1);
  assert.equal(exchange(complete(PLAYER_A, CAR_A), A), undefined);
  assert.equal(isProven(B), true);
});

test('clients with a ticket do not count for the 64 of their address', () => {
  const { exchange } = setup();
  for (let port = 1; port <= 64; port++) {
    assert.ok(exchange(HANDSHAKE, address(port)));
  }
  assert.ok(exchange(withTicket(1), address(65)));
});

test('one address holds at most 64 unproven clients', () => {
  const perAddress = setup();
  for (let port = 1; port <= 64; port++) {
    assert.ok(perAddress.exchange(HANDSHAKE, address(port)));
  }
  assert.equal(perAddress.exchange(HANDSHAKE, address(65)), undefined);
  assert.ok(perAddress.exchange(HANDSHAKE, address(64)));
  assert.ok(perAddress.exchange(HANDSHAKE, address(65, '10.0.0.2')));

});

test('a full pool of unproven clients loses its oldest, never a proven one', () => {
  const { clock, world, exchange, prove } = setup({ maxUnproven: 2 });
  let sequence = prove(A);
  const stranger = (port: number): Buffer | undefined => exchange(HANDSHAKE, address(port));
  const answers = (port: number): boolean => {
    clock.now += 50;
    return exchange(complete(PLAYER_B, CAR_B), address(port)) !== undefined;
  };
  assert.ok(stranger(3001) && stranger(3002) && stranger(3003));
  assert.equal(world.clientCount(), 3);
  assert.deepEqual([answers(3001), answers(3002), answers(3003)], [false, true, true]);
  clock.now += 50;
  sequence = exchange(carOnly(CAR_A, sequence), A)!.readUInt16BE(0);
  assert.ok(sequence > 0);
});

test('no more clients are proven than the limit', () => {
  const { exchange, isProven } = setup({ maxClients: 1 });
  exchange(withTicket(1), A);
  exchange(withTicket(2), B);
  assert.equal(isProven(B), false);
  // The one that is proven can shake hands again.
  exchange(withTicket(1), A);
  assert.equal(isProven(A), true);
});

test('a client gets at most one reply in 50 ms', () => {
  const { clock, exchange, prove } = setup();
  prove(A);
  assert.ok(exchange(carOnly(CAR_A), A));
  clock.now += 49;
  assert.equal(exchange(carOnly(CAR_A), A), undefined);
  clock.now += 1;
  assert.ok(exchange(carOnly(CAR_A), A));
  assert.equal(exchange(carOnly(CAR_A), A), undefined);
});

test('a new handshake from the same address starts again at sequence 0', () => {
  const { exchange, prove } = setup();
  prove(A);
  // Sequence 0, type 1; the ticks that follow depend on the time.
  assert.equal(exchange(HANDSHAKE, A)?.subarray(0, 3).toString('hex'), '000001');
  assert.equal(exchange(complete(PLAYER_A, CAR_A), A)?.readUInt16BE(0), 1);
});
