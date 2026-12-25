// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeCarPosition, parseDataPacket, parseHandshake } from '../../src/realtime/freeroam/client-packet.js';

const hex = (text: string): Buffer => Buffer.from(text, 'hex');
const zeros = (count: number): string => '00'.repeat(count);

const CHANNEL = '0000454e5f5f3100';
const PLAYER = `00414c504841${zeros(27)}${zeros(8)}64000000`;
const CAR = '123408061a8032271000';
const A1 = `0001${zeros(14)}0008${CHANNEL}012d${PLAYER}120a${CAR}ff00000000`;
const B2 = `0002${zeros(6)}0001${zeros(6)}120a123508061a8032290400ff00000000`;

const near = (actual: number, expected: number): void => {
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} is not ${expected}`);
};

test('a handshake of 58 bytes with type 06 gives the ticket and the client tick', () => {
  const ticket = '0a0b0c0d'.repeat(8);
  const handshake = hex(`000006${ticket}${zeros(17)}271000000000`);
  assert.equal(handshake.length, 58);
  assert.deepEqual(parseHandshake(handshake), { ticket: hex(ticket), clientTick: 10000 });
  assert.equal(parseHandshake(handshake.subarray(0, 57)), null);
  assert.equal(parseHandshake(Buffer.concat([handshake, hex('00')])), null);
  assert.equal(parseHandshake(hex(`000007${zeros(49)}271000000000`)), null);
});

test('a data packet is split into echo, channel, player and car', () => {
  assert.equal(hex(A1).length, 90);
  const packet = parseDataPacket(hex(A1));
  assert.ok(packet?.channel && packet.player && packet.car);
  assert.equal(packet.echo, 0);
  assert.equal(packet.channel.name, 'EN__1');
  assert.equal(packet.channel.ownChannelFirst, false);
  assert.equal(packet.channel.raw.toString('hex'), CHANNEL);
  assert.equal(packet.player.toString('hex'), PLAYER);
  assert.equal(packet.car.raw.toString('hex'), CAR);
  near(packet.car.x, 1200.0299799995);
  near(packet.car.y, 2999.9800500005);
});

test('subpackets that are unknown, cut off or short', () => {
  const b2 = parseDataPacket(hex(B2));
  assert.equal(b2?.echo, 1);
  assert.ok(b2?.car);
  assert.equal(b2.channel, undefined);
  assert.equal(b2.player, undefined);

  assert.equal(parseDataPacket(Buffer.alloc(20)), null);

  const head = zeros(16);
  const tail = 'ff00000000';
  const skipped = parseDataPacket(hex(`${head}0008${CHANNEL}0702aaaa120a${CAR}${tail}`));
  assert.ok(skipped?.channel && skipped.car);

  const cut = parseDataPacket(hex(`${head}0008${CHANNEL}120b${CAR}${tail}`));
  assert.ok(cut?.channel);
  assert.equal(cut.car, undefined);

  const short = parseDataPacket(hex(`${head}00020001012000${zeros(31)}${tail}`));
  assert.equal(short?.channel, undefined);
  assert.equal(short?.player, undefined);

  const own = parseDataPacket(hex(`${head}00080001454e5f5f3100${tail}`));
  assert.equal(own?.channel?.ownChannelFirst, true);
});

test('car positions on the ground and in the air', () => {
  const rows: [string, number, number][] = [
    ['123408061a8032271000', 1200.0299799995, 2999.9800500005],
    ['1234080797c419138800', 1200.0299799995, 2509.7000622575],
    ['123508061a8032290400', 1260.0299789995, 2999.9800500005],
    ['123408061a80323a9800', 1800.0299699995, 2999.9800500005],
    ['1234000321919186a00c938800', -8999.92459999, 7499.924499995],
  ];
  for (const [car, x, y] of rows) {
    const position = decodeCarPosition(hex(car));
    assert.ok(position, car);
    near(position.x, x);
    near(position.y, y);
  }
  assert.equal(decodeCarPosition(hex(CAR).subarray(0, 9)), null);
});
