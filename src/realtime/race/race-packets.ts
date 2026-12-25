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
  | { kind: 'hello'; counter: number; ticket: Buffer; clientTime: number }
  | { kind: 'syncHello'; counter: number; sessionId: number; gridIndex: number; racers: number }
  | { kind: 'sync' | 'keepAlive'; counter: number }
  | { kind: 'player'; counter: number; before: boolean; playerInfo: Buffer | null; carState: Buffer | null; forwarded: Buffer };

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
  if (data.length < KEEP_ALIVE_BYTES) {
    return null;
  }
  const counter = data.readUInt16BE(1);
  if (data[3] === HELLO_TYPE && data.length >= HELLO_MIN_BYTES) {
    return { kind: 'hello', counter, ticket: Buffer.from(data.subarray(4, 52)), clientTime: data.readUInt16BE(69) };
  }
  if (data[3] !== SYNC_TYPE) {
    return null;
  }
  if (data.length === SYNC_HELLO_BYTES) {
    const slot = data[20]!;
    return {
      kind: 'syncHello',
      counter,
      sessionId: data.readUInt32BE(16),
      gridIndex: slot >>> 5,
      racers: (slot & 0x0e) >> 1,
    };
  }
  if (data.length === SYNC_BYTES) {
    return { kind: 'sync', counter };
  }
  if (data.length === KEEP_ALIVE_BYTES) {
    return { kind: 'keepAlive', counter };
  }
  return null;
}

function parsePlayer(data: Buffer): RacePacket | null {
  if (data.length < PLAYER_MIN_BYTES) {
    return null;
  }
  const end = data.length - PLAYER_TRAILER_BYTES;
  // The client has not accepted a player packet yet.
  const before = data.readUInt32BE(6) === 0xffffffff;
  let playerInfo: Buffer | null = null;
  let carState: Buffer | null = null;
  let offset = PLAYER_SUBPACKETS_OFFSET;
  while (offset + 2 <= end) {
    const type = data[offset];
    const next = offset + 2 + data[offset + 1]!;
    if (next > end) {
      break;
    }
    // A part is kept and forwarded with its type and length.
    const part = Buffer.from(data.subarray(offset, next));
    if (type === PLAYER_INFO_SUBPACKET) {
      playerInfo = part;
    } else if (type === CAR_STATE_SUBPACKET) {
      carState = part;
    }
    offset = next;
  }
  const forwarded = Buffer.from(data.subarray(PLAYER_SUBPACKETS_OFFSET, end));
  return { kind: 'player', counter: data.readUInt16BE(4), before, playerInfo, carState, forwarded };
}

/**
 * Which counters of a client have arrived, as both sides tell each other: the highest one, and a bit for each of the
 * 16 before it, the nearest first. The game drops a packet that confirms a counter it has not sent yet.
 */
export class Received {
  // 17 bits: the highest counter itself, then the 16 before it. Those before the first packet count as arrived.
  private constructor(
    private last: number,
    private bits: number,
  ) {}

  /** Of the control packets. The hello itself is never confirmed. */
  static afterHello(counter: number): Received {
    return new Received(counter, 0x0ffff);
  }

  /** Of the player packets, which start at 0. */
  static fromZero(): Received {
    return new Received(0xffff, 0x1ffff);
  }

  add(counter: number): void {
    const ahead = (counter - this.last) & 0xffff;
    if (ahead < 0x8000) {
      this.bits = (ahead > 16 ? 0 : this.bits >> ahead) | 0x10000;
      this.last = counter;
    } else if (0x10000 - ahead <= 16) {
      this.bits |= 0x10000 >> (0x10000 - ahead);
    }
  }

  /** The counter and its bits, 4 bytes. */
  toBuffer(): Buffer {
    const bytes = Buffer.alloc(4);
    bytes.writeUInt16BE(this.last, 0);
    bytes.writeUInt16BE(this.bits & 0xffff, 2);
    return bytes;
  }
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

function syncPacket(header: ServerHeader, received: Received, body: Buffer): Buffer {
  return serverPacket(header, 0x02, received.toBuffer(), body);
}

export function helloReply(h: ServerHeader): Buffer {
  return serverPacket(h, 0x01);
}

export function startReply(h: ServerHeader, received: Received, sessionId: number, racers: number): Buffer {
  const body = Buffer.from([0x00, 0x06, 0x00, 0, 0, 0, 0, racerBits(racers), 0xff]);
  body.writeUInt32BE(sessionId >>> 0, 3);
  return syncPacket(h, received, body);
}

export function syncReply(h: ServerHeader, received: Received): Buffer {
  return syncPacket(h, received, SYNC_BODY);
}

export function keepAliveReply(h: ServerHeader, received: Received): Buffer {
  return syncPacket(h, received, KEEP_ALIVE_BODY);
}

/** received: what has arrived from the racer this packet goes to. */
export function playerPacket(gridIndex: number, counter: number, received: Received, payload: Buffer): Buffer {
  const head = Buffer.from([PLAYER, gridIndex, 0, 0]);
  head.writeUInt16BE(counter & 0xffff, 2);
  return Buffer.concat([head, received.toBuffer(), payload, Buffer.from([0xff]), SERVER_TRAILER]);
}
