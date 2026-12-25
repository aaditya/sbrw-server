// Based on the Soapbox Race World MP source code by Nilzao, 2018

import { addressKey } from '../udp/udp-endpoint.js';
import type { SendDatagram, UdpAddress } from '../udp/udp-endpoint.js';
import { helloReply, keepAliveReply, parseRacePacket, playerPacket, startReply, syncReply } from './race-packets.js';
import type { RacePacket, ServerHeader } from './race-packets.js';
import type { RaceSessionRegistry, RaceTicket } from './race-session-registry.js';

export const TALKER_TIMEOUT_MS = 60_000;
export const MAX_FORWARDED_PER_SECOND = 60;

type SyncHello = Extract<RacePacket, { kind: 'syncHello' }>;
type PlayerData = Extract<RacePacket, { kind: 'player' }>;

interface Talker {
  readonly from: UdpAddress;
  readonly sessionId: number;
  readonly personaId: number;
  readonly clientTime: number;
  gridIndex: number;
  lastSeen: number;
  packetCounter: number;
  syncHello: SyncHello | null;
  playerInfo: Buffer | null;
  carState: Buffer | null;
  playerCounter: number;
  secondCounter: number;
  counterRunning: boolean;
  // Player info is sent until the talker's first packet of its own has been passed on, then the car state.
  allInfo: boolean;
  // When this entrant's packets of the last second were forwarded.
  readonly forwardedAt: number[];
}

// One talker per entrant, keyed by persona id.
type Session = Map<number, Talker>;

function allHaveParts(session: Session): boolean {
  return [...session.values()].every((talker) => talker.playerInfo && talker.carState);
}

export class RaceRelay {
  private readonly sessions = new Map<number, Session>();
  private readonly talkers = new Map<string, Talker>();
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
        this.join(ticket, packet.clientTime, from);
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
    } else if (packet.kind === 'syncHello') {
      this.syncHello(session, talker, packet);
    } else {
      const reply = packet.kind === 'sync' ? syncReply : keepAliveReply;
      this.send(reply(this.header(talker), packet.counter), talker.from);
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

  private join(ticket: RaceTicket, clientTime: number, from: UdpAddress): void {
    // A new hello replaces whoever held this address, and the persona's talker at another one. It does not
    // renew the persona's forwarding limit.
    const forwardedAt = this.sessions.get(ticket.sessionId)?.get(ticket.personaId)?.forwardedAt ?? [];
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
      lastSeen: this.now(),
      packetCounter: 0,
      syncHello: null,
      playerInfo: null,
      carState: null,
      playerCounter: 0,
      secondCounter: 0xffff,
      counterRunning: false,
      allInfo: true,
      forwardedAt,
    };
    const session = this.sessions.get(ticket.sessionId) ?? new Map<number, Talker>();
    session.set(talker.personaId, talker);
    this.sessions.set(talker.sessionId, session);
    this.talkers.set(addressKey(from), talker);

    if (session.size === ticket.racers) {
      for (const each of session.values()) {
        this.send(helloReply(this.header(each)), each.from);
      }
    }
  }

  private header(talker: Talker): ServerHeader {
    talker.packetCounter += 1;
    return { packetCounter: talker.packetCounter, serverTime: this.now() % 0x10000, clientTime: talker.clientTime };
  }

  private sendStart(talker: Talker): void {
    const { counter, sessionId, racers } = talker.syncHello!;
    this.send(startReply(this.header(talker), counter, sessionId, racers), talker.from);
  }

  private syncHello(session: Session, talker: Talker, packet: SyncHello): void {
    talker.syncHello = packet;
    talker.gridIndex = packet.gridIndex;
    this.sendStart(talker);
    if ([...session.values()].every((each) => each.syncHello)) {
      for (const each of session.values()) {
        this.sendStart(each);
      }
    }
  }

  private player(session: Session, sender: Talker, packet: PlayerData): void {
    if (packet.before) {
      sender.playerInfo = packet.playerInfo ?? sender.playerInfo;
      sender.carState = packet.carState ?? sender.carState;
    }
    if (!allHaveParts(session) || !this.mayForward(sender)) {
      return;
    }
    if (packet.before) {
      for (const talker of session.values()) {
        if (talker.counterRunning) {
          talker.secondCounter += 1;
        }
        this.pass(session, talker, talker.allInfo ? talker.playerInfo! : talker.carState!);
      }
    }
    sender.allInfo = false;
    sender.counterRunning = true;
    sender.secondCounter = 2;
    this.pass(session, sender, packet.forwarded);
  }

  private mayForward(sender: Talker): boolean {
    const now = this.now();
    const times = sender.forwardedAt;
    while (times.length > 0 && now - times[0]! >= 1000) {
      times.shift();
    }
    if (times.length >= MAX_FORWARDED_PER_SECOND) {
      return false;
    }
    times.push(now);
    return true;
  }

  // Sends one talker's data to all the others of the race.
  private pass(session: Session, talker: Talker, payload: Buffer): void {
    talker.playerCounter += 1;
    const bytes = playerPacket(talker.gridIndex, talker.playerCounter, talker.secondCounter, payload);
    for (const other of session.values()) {
      if (other !== talker) {
        this.send(bytes, other.from);
      }
    }
  }
}
