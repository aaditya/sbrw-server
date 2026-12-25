// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.
//
// Derived from WorldUnited freeroam (server.go, client.go, diff.go).

import { Logger } from '@nestjs/common';
import { addressKey } from '../udp/udp-endpoint.js';
import type { SendDatagram, UdpAddress } from '../udp/udp-endpoint.js';
import { parseDataPacket, parseHandshake } from './client-packet.js';
import type { DataPacket } from './client-packet.js';

// Between two logged-in players there is no limit: the map and the teleport to a friend need the real position.
export const VISIBILITY_RADIUS = 300;
export const MAX_SLOTS = 14;
export const SPAWN_DELAY_MS = 200;
export const MAX_FULL_SLOTS_PER_REPLY = 3;
export const MISSED_ACKS_BEFORE_RESEND = 5;
export const CLIENT_TIMEOUT_MS = 5000;
// Proven and unproven clients are counted apart.
export const MAX_CLIENTS = 4000;
export const MAX_UNPROVEN_CLIENTS = 4000;
export const REPLY_INTERVAL_MS = 50;
export const MAX_UNPROVEN_PER_ADDRESS = 64;
export const UNPROVEN_WARNING_PACKETS = 100;

// Header, 14 slots of 2 bytes, trailer.
const SMALLEST_REPLY_BYTES = 44;
const EMPTY_SLOT = Buffer.from([0xff, 0xff]);
const UNCHANGED_SLOT = Buffer.from([0x00, 0xff]);
const SLOT_START = Buffer.from([0x00]);
const SLOT_END = Buffer.from([0xff]);

interface Slot {
  readonly client: Client;
  sentFull: boolean;
  acknowledged: boolean;
  missed: number;
  fullSequence: number;
  carVersion: number;
}

interface SlotWrite {
  body: Buffer;
  full?: boolean;
  commit?: () => void;
}

interface Client {
  readonly from: UdpAddress;
  readonly handshakeAt: number;
  readonly tickDifference: number;
  lastSeen: number;
  repliedAt: number;
  sequence: number;
  channel?: NonNullable<DataPacket['channel']>;
  player?: Buffer;
  car?: NonNullable<DataPacket['car']>;
  carVersion: number;
  readonly slots: (Slot | null)[];
  waiting: Client[];
  spawnTicksUsed: number;
  // A client with the ticket of a login is proven. Any other gets at most as many bytes as it sent.
  readonly ticket: string | null;
  readonly proven: boolean;
  budget: number;
  packets: number;
}

function isComplete(client: Client): boolean {
  return client.channel !== undefined && client.player !== undefined && client.car !== undefined;
}

function acknowledge(client: Client, echo: number): void {
  for (const slot of client.slots) {
    if (!slot?.sentFull || slot.acknowledged) {
      continue;
    }
    if (echo === slot.fullSequence) {
      slot.acknowledged = true;
    } else {
      slot.missed += 1;
    }
  }
}

function store(client: Client, packet: DataPacket): void {
  client.channel = packet.channel ?? client.channel;
  client.player = packet.player ?? client.player;
  if (packet.car) {
    client.car = packet.car;
    client.carVersion += 1;
  }
}

function subpacket(type: number, body: Buffer): Buffer {
  return Buffer.concat([Buffer.from([type, body.length]), body]);
}

function writeSlot(slot: Slot, fullsSoFar: number, sequence: number): SlotWrite {
  const other = slot.client;
  if (slot.sentFull && slot.carVersion === other.carVersion) {
    return { body: UNCHANGED_SLOT };
  }
  const lost = !slot.acknowledged && slot.missed >= MISSED_ACKS_BEFORE_RESEND;
  const full = fullsSoFar < MAX_FULL_SLOTS_PER_REPLY && (!slot.sentFull || lost);
  const car = subpacket(0x12, other.car!.raw);
  const parts = full ? [subpacket(0x00, other.channel!.raw), subpacket(0x01, other.player!), car] : [car];
  return {
    body: Buffer.concat([SLOT_START, ...parts, SLOT_END]),
    full,
    commit: () => {
      slot.carVersion = other.carVersion;
      if (full) {
        slot.sentFull = true;
        slot.fullSequence = sequence;
        slot.missed = 0;
      }
    },
  };
}

// One waiting player enters an empty slot every 200 ms; ticks that found nobody are lost.
function spawn(client: Client, now: number): void {
  const due = Math.floor((now - client.handshakeAt) / SPAWN_DELAY_MS);
  const ticks = Math.min(due - client.spawnTicksUsed, MAX_SLOTS);
  client.spawnTicksUsed = due;
  for (let i = 0; i < ticks; i++) {
    const free = client.slots.indexOf(null);
    const next = free === -1 ? undefined : client.waiting.shift();
    if (!next) {
      return;
    }
    client.slots[free] = {
      client: next,
      sentFull: false,
      acknowledged: false,
      missed: 0,
      fullSequence: 0,
      carVersion: 0,
    };
  }
}

export class FreeroamWorld {
  private readonly logger = new Logger('freeroam');
  private readonly clients = new Map<string, Client>();
  // Ticket -> the key of the one client that holds it.
  private readonly byTicket = new Map<string, string>();
  // The keys of the clients that are not proven, oldest first.
  private readonly unproven = new Set<string>();
  private readonly unprovenByAddress = new Map<string, number>();
  private readonly now: () => number;
  private readonly send: SendDatagram;
  private readonly isTicket: (ticket: string) => boolean;
  private readonly maxClients: number;
  private readonly maxUnproven: number;

  constructor(options: {
    now: () => number;
    send: SendDatagram;
    isTicket: (ticket: string) => boolean;
    maxClients?: number;
    maxUnproven?: number;
  }) {
    this.now = options.now;
    this.send = options.send;
    this.isTicket = options.isTicket;
    this.maxClients = options.maxClients ?? MAX_CLIENTS;
    this.maxUnproven = options.maxUnproven ?? MAX_UNPROVEN_CLIENTS;
  }

  handle(data: Buffer, from: UdpAddress): void {
    const handshake = parseHandshake(data);
    if (handshake) {
      this.accept(from, handshake.ticket.toString('base64'), handshake.clientTick, data.length);
      return;
    }
    const client = this.clients.get(addressKey(from));
    const packet = client && parseDataPacket(data);
    if (client && packet) {
      this.receive(client, packet, data.length);
    }
  }

  sweep(): void {
    const now = this.now();
    for (const [key, client] of this.clients) {
      if (now - client.lastSeen >= CLIENT_TIMEOUT_MS) {
        this.remove(key);
      }
    }
  }

  clientCount(): number {
    return this.clients.size;
  }

  private remove(key: string): void {
    const client = this.clients.get(key);
    this.clients.delete(key);
    if (client?.ticket) {
      this.byTicket.delete(client.ticket);
    }
    if (client && this.unproven.delete(key)) {
      this.countUnproven(client.from, -1);
    }
  }

  private countUnproven(from: UdpAddress, change: number): void {
    const count = (this.unprovenByAddress.get(from.address) ?? 0) + change;
    if (count > 0) {
      this.unprovenByAddress.set(from.address, count);
    } else {
      this.unprovenByAddress.delete(from.address);
    }
  }

  private accept(from: UdpAddress, ticket: string, clientTick: number, length: number): void {
    const key = addressKey(from);
    const known = this.isTicket(ticket);
    const holder = known ? this.byTicket.get(ticket) : undefined;
    // The game takes a new port each time it enters freeroam: its last client would stay beside it as a second car.
    if (holder !== undefined && holder !== key) {
      this.remove(holder);
    }
    const previous = this.clients.get(key);
    const others = this.clients.size - this.unproven.size - (previous?.proven ? 1 : 0);
    const proven = known && others < this.maxClients;
    const addsUnproven = !proven && (!previous || previous.proven);
    if (addsUnproven && (this.unprovenByAddress.get(from.address) ?? 0) >= MAX_UNPROVEN_PER_ADDRESS) {
      return;
    }
    this.remove(key);
    if (proven) {
      this.byTicket.set(ticket, key);
    } else {
      // A flood of handshakes pushes out other unproven clients only.
      if (this.unproven.size >= this.maxUnproven) {
        this.remove(this.unproven.values().next().value!);
      }
      this.unproven.add(key);
      this.countUnproven(from, 1);
    }

    const now = this.now();
    const serverTick = now % 0x10000;
    const tickDifference = (clientTick - serverTick) & 0xffff;
    const reply = Buffer.from([0, 0, 0x01, 0, 0, 0, 0, 0x49, 0x26, 0x03, 0x01]);
    reply.writeUInt16BE(serverTick, 3);
    reply.writeUInt16BE(tickDifference, 5);
    this.clients.set(key, {
      from,
      handshakeAt: now,
      tickDifference,
      lastSeen: now,
      repliedAt: -Infinity,
      sequence: 0,
      carVersion: 0,
      slots: new Array<Slot | null>(MAX_SLOTS).fill(null),
      waiting: [],
      spawnTicksUsed: 0,
      ticket: proven ? ticket : null,
      proven,
      budget: length - reply.length,
      packets: 0,
    });
    this.send(reply, from);
  }

  private receive(client: Client, packet: DataPacket, length: number): void {
    const now = this.now();
    client.lastSeen = now;
    client.budget += length;
    client.packets += 1;
    acknowledge(client, packet.echo);
    this.warnUnproven(client);
    store(client, packet);
    if (!isComplete(client) || now - client.repliedAt < REPLY_INTERVAL_MS) {
      return;
    }
    this.updateSlots(client, now);
    this.reply(client, now);
  }

  private warnUnproven(client: Client): void {
    if (!client.proven && client.packets === UNPROVEN_WARNING_PACKETS) {
      this.logger.warn(`a client without the ticket of a login has sent ${UNPROVEN_WARNING_PACKETS} packets`);
    }
  }

  private visibleTo(viewer: Client): Client[] {
    const near: { client: Client; distance: number; own: number }[] = [];
    for (const client of this.clients.values()) {
      if (client === viewer || !isComplete(client)) {
        continue;
      }
      const distance = Math.hypot(client.car!.x - viewer.car!.x, client.car!.y - viewer.car!.y);
      if ((viewer.proven && client.proven) || distance <= VISIBILITY_RADIUS) {
        const own = viewer.channel!.ownChannelFirst && client.channel!.name === viewer.channel!.name;
        near.push({ client, distance: Math.trunc(distance), own: Number(own) });
      }
    }
    near.sort((a, b) => b.own - a.own || a.distance - b.distance);
    return near.slice(0, MAX_SLOTS).map((entry) => entry.client);
  }

  private updateSlots(viewer: Client, now: number): void {
    spawn(viewer, now);
    const visible = this.visibleTo(viewer);
    const seen = new Set(visible);
    const slotted = new Set<Client>();
    viewer.slots.forEach((slot, index) => {
      if (slot && !seen.has(slot.client)) {
        viewer.slots[index] = null;
      } else if (slot) {
        slotted.add(slot.client);
      }
    });
    viewer.waiting = viewer.waiting.filter((client) => seen.has(client));
    const waiting = new Set(viewer.waiting);
    viewer.waiting.push(...visible.filter((client) => !slotted.has(client) && !waiting.has(client)));
  }

  private reply(client: Client, now: number): void {
    if (!client.proven && client.budget < SMALLEST_REPLY_BYTES) {
      return;
    }
    // The game ignores every reply unless the sequence starts at 0 and rises by 1.
    client.sequence = (client.sequence + 1) & 0xffff;
    const header = Buffer.from([0, 0, 0x02, 0, 0, 0, 0, 0, 0, 0xff, 0xff, 0x00]);
    header.writeUInt16BE(client.sequence, 0);
    header.writeUInt16BE(now % 0x10000, 3);
    header.writeUInt16BE(client.tickDifference, 5);
    header.writeUInt16BE(client.sequence, 7);

    const parts: Buffer[] = [header];
    let spare = client.proven ? Infinity : client.budget - SMALLEST_REPLY_BYTES;
    let fulls = 0;
    for (const slot of client.slots) {
      const write: SlotWrite = slot ? writeSlot(slot, fulls, client.sequence) : { body: EMPTY_SLOT };
      const extra = write.body.length - EMPTY_SLOT.length;
      if (extra > spare) {
        parts.push(slot?.sentFull ? UNCHANGED_SLOT : EMPTY_SLOT);
        continue;
      }
      spare -= extra;
      write.commit?.();
      fulls += write.full ? 1 : 0;
      parts.push(write.body);
    }
    parts.push(Buffer.from([0x01, 0x01, 0x01, 0x01]));

    const reply = Buffer.concat(parts);
    client.budget -= reply.length;
    client.repliedAt = now;
    this.send(reply, client.from);
  }
}
