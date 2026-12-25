// Byte layouts from the Soapbox Race World MP source code by Nilzao, 2018.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  helloReply,
  keepAliveReply,
  parseRacePacket,
  playerPacket,
  racerBits,
  Received,
  startReply,
  syncReply,
} from '../../src/realtime/race/race-packets.js';

const hex = (text: string): Buffer => Buffer.from(text, 'hex');

const TICKET = '000a0b0c0d000000070200000064000102030405060708090a0b0c0d0e0f' + '00'.repeat(18);
const HELLO = `00000106${TICKET}${'aa'.repeat(16)}00138800000000`;
const BEFORE = '010000010000ffffffff0203414c50120412345678ffaabbccdd00';

test('a hello gives the ticket and the client time', () => {
  assert.equal(hex(HELLO).length, 75);
  const packet = parseRacePacket(hex(HELLO));
  assert.ok(packet?.kind === 'hello');
  assert.equal(packet.ticket.toString('hex'), TICKET);
  assert.equal(packet.clientTime, 0x1388);
});

test('sync hello, sync and keep-alive are told apart by their length', () => {
  const syncHello = (slot: string): string => `0000020700000000000001ffff00060000000007${slot}ff00000000`;
  assert.deepEqual(parseRacePacket(hex(syncHello('04'))), {
    kind: 'syncHello', counter: 2, sessionId: 7, gridIndex: 0, racers: 2,
  });
  assert.deepEqual(parseRacePacket(hex(syncHello('24'))), {
    kind: 'syncHello', counter: 2, sessionId: 7, gridIndex: 1, racers: 2,
  });
  assert.deepEqual(parseRacePacket(hex('0000030700000000000002ffff01020000ff00000000')), { kind: 'sync', counter: 3 });
  assert.deepEqual(parseRacePacket(hex('0000040700000000000003ffffff00000000')), { kind: 'keepAlive', counter: 4 });
});

test('a "before" player packet gives both parts and what is forwarded', () => {
  assert.equal(hex(BEFORE).length, 27);
  const packet = parseRacePacket(hex(BEFORE));
  assert.ok(packet?.kind === 'player');
  assert.equal(packet.before, true);
  assert.equal(packet.playerInfo?.toString('hex'), '0203414c50');
  assert.equal(packet.carState?.toString('hex'), '120412345678');
  assert.equal(packet.forwarded.toString('hex'), '0203414c50120412345678');
});

test('anything else is no packet', () => {
  const refused = [
    '',
    '000001',
    HELLO.slice(0, 140),
    `00000207${'00'.repeat(16)}`,
    `01${'ff'.repeat(15)}`,
    `99${'00'.repeat(30)}`,
  ];
  for (const bytes of refused) {
    assert.equal(parseRacePacket(hex(bytes)), null, bytes);
  }
});

test('the server packets', () => {
  const header = { packetCounter: 1, serverTime: 0x6800, clientTime: 0x1388 };
  const received = Received.afterHello(1);
  received.add(2);
  assert.equal(helloReply(header).toString('hex'), '000001016800138801010101');
  assert.equal(
    startReply({ ...header, packetCounter: 2 }, received, 7, 2).toString('hex'),
    '000002026800138800027fff0006000000000703ff01010101',
  );
  received.add(3);
  assert.equal(
    syncReply({ ...header, packetCounter: 3 }, received).toString('hex'),
    '00000302680013880003bfff01030040b7ff01010101',
  );
  received.add(4);
  const keepAlive = keepAliveReply({ ...header, packetCounter: 4 }, received);
  assert.equal(keepAlive.toString('hex'), '00000402680013880004dfffff01010101');
  const fromPlayer = Received.fromZero();
  fromPlayer.add(0);
  assert.equal(
    playerPacket(1, 2, fromPlayer, hex('0203425241120498765432')).toString('hex'),
    '010100020000ffff0203425241120498765432ff01010101',
  );
  assert.equal(helloReply({ ...header, packetCounter: 65537 }).toString('hex'), '000001016800138801010101');
});

test('received counters: a gap, a late packet, a repeat, a long jump and the wrap to 0', () => {
  const received = Received.fromZero();
  const after = (counter: number): string => {
    received.add(counter);
    return received.toBuffer().toString('hex');
  };
  assert.equal(after(0), '0000ffff');
  assert.equal(after(2), '00027fff');
  assert.equal(after(1), '0002ffff');
  assert.equal(after(1), '0002ffff');
  assert.equal(after(40), '00280000');
  assert.equal(after(0x8000), '80000000');
  assert.equal(after(0xffff), 'ffff0000');
  assert.equal(after(0), '00008000');
});

test('racer bits', () => {
  const racers: [number, number][] = [[2, 0x03], [3, 0x07], [7, 0x7f], [8, 0xff], [0, 0xff]];
  for (const [count, bits] of racers) {
    assert.equal(racerBits(count), bits, `racers ${count}`);
  }
});
