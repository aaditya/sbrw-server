// Based on the Soapbox Race World MP source code by Nilzao, 2018

import { addressKey } from '../udp/udp-endpoint.js';
import type { SendDatagram, UdpAddress } from '../udp/udp-endpoint.js';
import {
  helloReply,
  keepAliveReply,
  parseRacePacket,
  playerPacket,
  Received,
  startReply,
  syncReply,
} from './race-packets.js';
import type { RacePacket, ServerHeader } from './race-packets.js';
import type { RaceSessionRegistry, RaceTicket } from './race-session-registry.js';

export const TALKER_TIMEOUT_MS = 60_000;
export const MAX_FORWARDED_PER_SECOND = 60;
// One packet in can mean one out to every racer, so the answers are limited too.
export const MAX_HELLOS_PER_SECOND = 5;
export const MAX_SYNC_HELLOS_PER_SECOND = 5;

type Hello = Extract<RacePacket, { kind: 'hello' }>;
type SyncHello = Extract<RacePacket, { kind: 'syncHello' }>;
type PlayerData = Extract<RacePacket, { kind: 'player' }>;

interface Talker {
  readonly from: UdpAddress;
  readonly sessionId: number;
  readonly personaId: number;
  readonly clientTime: number;
  // The ticket's, until the sync hello names the place the game itself uses.
  gridIndex: number;
  readonly racers: number;
  lastSeen: number;
  packetCounter: number;
  syncHello: SyncHello | null;
  playerInfo: Buffer | null;
  carState: Buffer | null;
  playerCounter: number;
  // Its game has accepted a player packet.
  confirmed: boolean;
  readonly controlReceived: Received;
  readonly playerReceived: Received;
  readonly limits: Limits;
}

// When this entrant's packets of the last second were forwarded or answered.
interface Limits {
  readonly forwardedAt: number[];
  readonly helloAt: number[];
  readonly syncHelloAt: number[];
}

// One talker per entrant, keyed by persona id.
type Session = Map<number, Talker>;

function allHaveParts(session: Session): boolean {
  return [...session.values()].every((talker) => talker.playerInfo && talker.carState);
}

/**
 * The game numbers the racers itself, not always as the launch message does, and drops packets that carry its own
 * number. So its claim counts, but only for a place of this race that no other racer has claimed.
 */
function freePlace(session: Session, talker: Talker, claimed: number): number {
  const taken = new Set([...session.values()].filter((o) => o !== talker && o.syncHello).map((o) => o.gridIndex));
  const places = Array.from({ length: talker.racers }, (_, place) => place);
  return [claimed, ...places].find((place) => place < talker.racers && !taken.has(place)) ?? talker.gridIndex;
}

export class RaceRelay {
  private readonly sessions = new Map<number, Session>();
  private readonly talkers = new Map<string, Talker>();
  // Races whose racers have all been sent the start.
  private readonly started = new WeakSet<Session>();
  private readonly now: () => number;
  private readonly send: SendDatagram;
  private readonly registry: RaceSessionRegistry;

  constructor(options: { now: () => number; send: SendDatagram; registry: RaceSessionRegistry }) {
    this.now = options.now;
    this.send = options.send;
    this.registry = options.registry;
  }

  handle(data: Buffer, from: UdpAddress): void {
    const packet = parseRacePacket(data);
    if (!packet) {
      return;
    }
    if (packet.kind === 'hello') {
      const ticket = this.registry.authenticate(packet.ticket);
      if (ticket) {
        this.join(ticket, packet, from);
      }
      return;
    }
    const talker = this.talkers.get(addressKey(from));
    const session = talker && this.sessions.get(talker.sessionId);
    if (!talker || !session) {
      return;
    }
    talker.lastSeen = this.now();
    this.registry.keepAlive(talker.sessionId);
    if (packet.kind === 'player') {
      this.player(session, talker, packet);
      return;
    }
    talker.controlReceived.add(packet.counter);
    if (packet.kind === 'syncHello') {
      this.syncHello(session, talker, packet);
    } else {
      const reply = packet.kind === 'sync' ? syncReply : keepAliveReply;
      this.send(reply(this.header(talker), talker.controlReceived), talker.from);
    }
  }

  sweep(): void {
    const now = this.now();
    for (const talker of this.talkers.values()) {
      if (now - talker.lastSeen > TALKER_TIMEOUT_MS) {
        this.remove(talker);
      }
    }
  }

  sessionCount(): number {
    return this.sessions.size;
  }

  private remove(talker: Talker): void {
    this.talkers.delete(addressKey(talker.from));
    const session = this.sessions.get(talker.sessionId);
    session?.delete(talker.personaId);
    if (session?.size === 0) {
      this.sessions.delete(talker.sessionId);
    }
  }

  private join(ticket: RaceTicket, { counter, clientTime }: Hello, from: UdpAddress): void {
    // A new hello replaces whoever held this address, and the persona's talker at another one. It does not
    // renew the persona's limits.
    const limits = this.sessions.get(ticket.sessionId)?.get(ticket.personaId)?.limits
      ?? { forwardedAt: [], helloAt: [], syncHelloAt: [] };
    const atAddress = this.talkers.get(addressKey(from));
    if (atAddress) {
      this.remove(atAddress);
    }
    const before = this.sessions.get(ticket.sessionId)?.get(ticket.personaId);
    if (before) {
      this.remove(before);
    }

    const talker: Talker = {
      from,
      sessionId: ticket.sessionId,
      personaId: ticket.personaId,
      clientTime,
      gridIndex: ticket.gridIndex,
      racers: ticket.racers,
      lastSeen: this.now(),
      packetCounter: 0,
      syncHello: null,
      playerInfo: null,
      carState: null,
      playerCounter: 0,
      confirmed: false,
      controlReceived: Received.afterHello(counter),
      playerReceived: Received.fromZero(),
      limits,
    };
    const session = this.sessions.get(ticket.sessionId) ?? new Map<number, Talker>();
    session.set(talker.personaId, talker);
    this.sessions.set(talker.sessionId, session);
    this.talkers.set(addressKey(from), talker);

    if (session.size === ticket.racers && this.allow(limits.helloAt, MAX_HELLOS_PER_SECOND)) {
      for (const each of this.started.has(session) ? [talker] : session.values()) {
        this.send(helloReply(this.header(each)), each.from);
      }
    }
  }

  private header(talker: Talker): ServerHeader {
    talker.packetCounter += 1;
    return { packetCounter: talker.packetCounter, serverTime: this.now() % 0x10000, clientTime: talker.clientTime };
  }

  private sendStart(talker: Talker): void {
    const { sessionId, racers } = talker.syncHello!;
    this.send(startReply(this.header(talker), talker.controlReceived, sessionId, racers), talker.from);
  }

  private syncHello(session: Session, talker: Talker, packet: SyncHello): void {
    if (!talker.syncHello) {
      talker.gridIndex = freePlace(session, talker, packet.gridIndex);
    }
    talker.syncHello = packet;
    if (!this.allow(talker.limits.syncHelloAt, MAX_SYNC_HELLOS_PER_SECOND)) {
      return;
    }
    this.sendStart(talker);
    if (!this.started.has(session) && [...session.values()].every((each) => each.syncHello)) {
      for (const each of session.values()) {
        this.sendStart(each);
      }
      if (session.size === talker.racers) {
        this.started.add(session);
      }
    }
  }

  private player(session: Session, sender: Talker, packet: PlayerData): void {
    sender.playerReceived.add(packet.counter);
    sender.confirmed = !packet.before;
    sender.playerInfo = packet.playerInfo ?? sender.playerInfo;
    sender.carState = packet.carState ?? sender.carState;
    if (!allHaveParts(session) || !this.allow(sender.limits.forwardedAt, MAX_FORWARDED_PER_SECOND)) {
      return;
    }
    sender.playerCounter += 1;
    const whole = Buffer.concat([sender.playerInfo!, sender.carState!]);
    for (const other of session.values()) {
      if (other !== sender) {
        // Until a game has accepted a player packet it needs to be told who is driving, whatever the sender sends.
        const payload = other.confirmed ? packet.forwarded : whole;
        this.send(playerPacket(sender.gridIndex, sender.playerCounter, other.playerReceived, payload), other.from);
      }
    }
  }

  // Counts one more in the last second, unless that would pass the limit.
  private allow(times: number[], limit: number): boolean {
    const now = this.now();
    while (times.length > 0 && now - times[0]! >= 1000) {
      times.shift();
    }
    if (times.length >= limit) {
      return false;
    }
    times.push(now);
    return true;
  }
}
