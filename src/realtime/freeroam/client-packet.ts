// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.
//
// Derived from WorldUnited freeroam (server.go, client.go, carstate/).

const HANDSHAKE_BYTES = 58;
const HANDSHAKE_TYPE = 0x06;
const TICKET_OFFSET = 3;
const TICKET_BYTES = 32;
const DATA_HEADER_BYTES = 16;
const DATA_TRAILER_BYTES = 5;
const CHANNEL_SUBPACKET = 0x00;
const PLAYER_SUBPACKET = 0x01;
const CAR_SUBPACKET = 0x12;

export interface DataPacket {
  echo: number;
  channel?: { raw: Buffer; name: string; ownChannelFirst: boolean };
  player?: Buffer;
  car?: { raw: Buffer; x: number; y: number };
}

export function parseHandshake(data: Buffer): { ticket: Buffer; clientTick: number } | null {
  if (data.length !== HANDSHAKE_BYTES || data[2] !== HANDSHAKE_TYPE) {
    return null;
  }
  const ticket = Buffer.from(data.subarray(TICKET_OFFSET, TICKET_OFFSET + TICKET_BYTES));
  return { ticket, clientTick: data.readUInt16BE(52) };
}

export function parseDataPacket(data: Buffer): DataPacket | null {
  if (data.length < DATA_HEADER_BYTES + DATA_TRAILER_BYTES) {
    return null;
  }
  const packet: DataPacket = { echo: data.readUInt16BE(8) };
  const end = data.length - DATA_TRAILER_BYTES;
  let offset = DATA_HEADER_BYTES;
  while (offset + 2 <= end) {
    const type = data[offset];
    const next = offset + 2 + data[offset + 1]!;
    if (next > end) {
      break;
    }
    readSubpacket(packet, type!, data.subarray(offset + 2, next));
    offset = next;
  }
  return packet;
}

function readSubpacket(packet: DataPacket, type: number, body: Buffer): void {
  if (type === CHANNEL_SUBPACKET && body.length >= 3) {
    const name = body.subarray(2);
    const zero = name.indexOf(0);
    packet.channel = {
      raw: Buffer.from(body),
      name: name.toString('utf8', 0, zero === -1 ? name.length : zero),
      ownChannelFirst: body[1] === 1,
    };
  } else if (type === PLAYER_SUBPACKET && body.length >= 33) {
    packet.player = Buffer.from(body);
  } else if (type === CAR_SUBPACKET) {
    const position = decodeCarPosition(body);
    if (position) {
      packet.car = { raw: Buffer.from(body), ...position };
    }
  }
}

// Bits from the highest down. A read past the end gives null.
function bitReader(data: Buffer): (bits: number) => number | null {
  let position = 0;
  return (bits) => {
    if (position + bits > data.length * 8) {
      return null;
    }
    let value = 0;
    for (let i = 0; i < bits; i++, position++) {
      value = value * 2 + ((data[position >> 3]! >> (7 - (position & 7))) & 1);
    }
    return value;
  };
}

export function decodeCarPosition(car: Buffer): { x: number; y: number } | null {
  const read = bitReader(car);
  // A number that reaches the limit takes one more bit.
  const packed = (bits: number, limit: number): number | null => {
    const raw = read(bits);
    if (raw === null || raw < limit) {
      return raw;
    }
    const extra = read(1);
    return extra === null ? null : extra + 2 * raw - limit;
  };
  const float = (bits: number, limit: number, scale: number, offset: number): number | null => {
    const raw = packed(bits, limit);
    return raw === null ? null : (raw + 0.5) * scale + offset;
  };

  // Time (16), then 2, 1 and 1 bits that are not needed.
  if (read(16) === null || read(4) === null) {
    return null;
  }
  const onGround = read(1);
  if (onGround === null || read(7) === null) {
    return null;
  }

  let posY: number | null;
  let posX: number | null;
  if (onGround) {
    posY = float(17, 62144, 0.039999999, -5000);
    packed(11, 96);
    posX = float(17, 62144, 0.059999999, 0);
  } else {
    // Yaw, pitch and roll come first in the air.
    packed(9, 224);
    packed(8, 112);
    packed(9, 224);
    posY = float(17, 62144, 0.15000001, -15000);
    packed(11, 96);
    posX = float(17, 62144, 0.15000001, -15000);
  }
  return posX === null || posY === null ? null : { x: posX, y: -posY };
}
