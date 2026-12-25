// Based on the Soapbox Race World MP source code by Nilzao, 2018

const CONTROL = 0x00;
const PLAYER = 0x01;
const HELLO_TYPE = 0x06;
const SYNC_TYPE = 0x07;

const HELLO_MIN_BYTES = 71;
const SYNC_HELLO_BYTES = 26;
const SYNC_BYTES = 22;
const KEEP_ALIVE_BYTES = 18;
const PLAYER_MIN_BYTES = 17;
const PLAYER_SUBPACKETS_OFFSET = 10;
// ff, 4 checksum bytes and 1 more.
const PLAYER_TRAILER_BYTES = 6;
const PLAYER_INFO_SUBPACKET = 0x02;
const CAR_STATE_SUBPACKET = 0x12;

const SERVER_TRAILER = Buffer.from([0x01, 0x01, 0x01, 0x01]);
const SYNC_BODY = Buffer.from([0x01, 0x03, 0x00, 0x40, 0xb7, 0xff]);
const KEEP_ALIVE_BODY = Buffer.from([0xff]);

export type RacePacket =
  | { kind: 'hello'; ticket: Buffer; clientTime: number }
  | { kind: 'syncHello'; counter: number; sessionId: number; gridIndex: number; racers: number }
  | { kind: 'sync' | 'keepAlive'; counter: number }
  | { kind: 'player'; before: boolean; playerInfo: Buffer | null; carState: Buffer | null; forwarded: Buffer };

export interface ServerHeader {
  packetCounter: number;
  serverTime: number;
  clientTime: number;
}

export function parseRacePacket(data: Buffer): RacePacket | null {
  if (data[0] === PLAYER) {
    return parsePlayer(data);
  }
  if (data[0] !== CONTROL) {
    return null;
  }
  if (data[3] === HELLO_TYPE && data.length >= HELLO_MIN_BYTES) {
    return { kind: 'hello', ticket: Buffer.from(data.subarray(4, 52)), clientTime: data.readUInt16BE(69) };
  }
  if (data[3] !== SYNC_TYPE) {
    return null;
  }
  if (data.length === SYNC_HELLO_BYTES) {
    const slot = data[20]!;
    return {
      kind: 'syncHello',
      counter: data.readUInt16BE(9),
      sessionId: data.readUInt32BE(16),
      gridIndex: slot >>> 5,
      racers: (slot & 0x0e) >> 1,
    };
  }
  if (data.length === SYNC_BYTES) {
    return { kind: 'sync', counter: data.readUInt16BE(9) };
  }
  if (data.length === KEEP_ALIVE_BYTES) {
    return { kind: 'keepAlive', counter: data.readUInt16BE(9) };
  }
  return null;
}

function parsePlayer(data: Buffer): RacePacket | null {
  if (data.length < PLAYER_MIN_BYTES) {
    return null;
  }
  const end = data.length - PLAYER_TRAILER_BYTES;
  const before = data.readUInt32BE(6) === 0xffffffff;
  let playerInfo: Buffer | null = null;
  let carState: Buffer | null = null;
  let offset = PLAYER_SUBPACKETS_OFFSET;
  while (before && offset + 2 <= end) {
    const type = data[offset];
    const next = offset + 2 + data[offset + 1]!;
    if ((type !== PLAYER_INFO_SUBPACKET && type !== CAR_STATE_SUBPACKET) || next > end) {
      break;
    }
    // A part is kept and forwarded with its type and length.
    const part = Buffer.from(data.subarray(offset, next));
    if (type === PLAYER_INFO_SUBPACKET) {
      playerInfo = part;
    } else {
      carState = part;
    }
    offset = next;
  }
  const forwarded = Buffer.from(data.subarray(PLAYER_SUBPACKETS_OFFSET, end));
  return { kind: 'player', before, playerInfo, carState, forwarded };
}

export function ackBits(clientCounter: number): number {
  return clientCounter >= 1 && clientCounter <= 16 ? 0xffff ^ (0x8000 >> (clientCounter - 1)) : 0xffff;
}

export function racerBits(racers: number): number {
  return racers >= 2 && racers <= 7 ? (1 << racers) - 1 : 0xff;
}

function serverPacket(header: ServerHeader, type: number, ...body: Buffer[]): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt16BE(header.packetCounter & 0xffff, 1);
  head[3] = type;
  head.writeUInt16BE(header.serverTime & 0xffff, 4);
  head.writeUInt16BE(header.clientTime & 0xffff, 6);
  return Buffer.concat([head, ...body, SERVER_TRAILER]);
}

function syncPacket(header: ServerHeader, clientCounter: number, body: Buffer): Buffer {
  const counters = Buffer.alloc(4);
  counters.writeUInt16BE((clientCounter + 1) & 0xffff, 0);
  counters.writeUInt16BE(ackBits(clientCounter), 2);
  return serverPacket(header, 0x02, counters, body);
}

export function helloReply(h: ServerHeader): Buffer {
  return serverPacket(h, 0x01);
}

export function startReply(h: ServerHeader, clientCounter: number, sessionId: number, racers: number): Buffer {
  const body = Buffer.from([0x00, 0x06, 0x00, 0, 0, 0, 0, racerBits(racers), 0xff]);
  body.writeUInt32BE(sessionId >>> 0, 3);
  return syncPacket(h, clientCounter, body);
}

export function syncReply(h: ServerHeader, clientCounter: number): Buffer {
  return syncPacket(h, clientCounter, SYNC_BODY);
}

export function keepAliveReply(h: ServerHeader, clientCounter: number): Buffer {
  return syncPacket(h, clientCounter, KEEP_ALIVE_BODY);
}

export function playerPacket(gridIndex: number, counter: number, secondCounter: number, payload: Buffer): Buffer {
  const head = Buffer.from([PLAYER, gridIndex, 0, 0, 0, 0, 0xff, 0xff]);
  head.writeUInt16BE(counter & 0xffff, 2);
  head.writeUInt16BE(secondCounter & 0xffff, 4);
  return Buffer.concat([head, payload, Buffer.from([0xff]), SERVER_TRAILER]);
}
