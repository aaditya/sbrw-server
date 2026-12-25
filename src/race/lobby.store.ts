// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
// Lobbies live in memory. Every method is synchronous, so what one finds cannot change before the caller acts on it.
import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { wrapInt } from '../common/java-number.js';
import type { Event } from '../database/schemas/event.js';
import { OPEN_CLASS_HASH } from './event-mode.js';

export interface LobbyEntrant {
  readonly personaId: number;
  readonly userId: number;
  readonly level: number;
  gridIndex: number;
}

export interface Lobby {
  readonly id: number;
  readonly event: Event;
  readonly isPrivate: boolean;
  /** Who opened it. */
  readonly personaId: number;
  readonly startedTime: Date;
  readonly entrants: LobbyEntrant[];
  /** Race Again: one next lobby, shared by everyone who finishes. */
  nextLobby?: Promise<Lobby>;
}

/** A finished race still needs its lobby and its drivers, and no race lasts longer than this. */
const KEPT_MS = 6 * 60 * 60 * 1000;
/** LobbyDAO.findAllOpen looks back this far, whatever the event's countdown is. */
const OPEN_MS = 35000;

/** LobbyEntity.getLobbyCountdownInMilliseconds: counted from the second the lobby started in. */
export function lobbyCountdownMs(lobby: Lobby, now: Date): number {
  const startSecond = Math.floor(lobby.startedTime.getTime() / 1000);
  return wrapInt(lobby.event.lobbyCountdownTime - (now.getTime() - startSecond * 1000));
}

function hasRoom(lobby: Lobby): boolean {
  return lobby.entrants.length < lobby.event.maxPlayers;
}

@Injectable()
export class LobbyStore {
  private readonly lobbies = new Map<number, Lobby>();
  /** eventSessionId -> the drivers who may report on it (ruling S2). */
  private readonly eventSessions = new Map<number, { since: number; personaIds: Set<number> }>();

  constructor(private readonly clock: Clock) {}

  add(lobby: Lobby): void {
    for (const [id, stored] of this.lobbies) {
      if (this.isExpired(stored.startedTime.getTime())) {
        this.lobbies.delete(id);
      }
    }
    this.lobbies.set(lobby.id, lobby);
  }

  find(id: number | null): Lobby | null {
    return id === null ? null : (this.lobbies.get(id) ?? null);
  }

  /** Includes private lobbies, as Java's query does. */
  findAllOpen(carClassHash: number, level: number): Lobby[] {
    return this.startedWithin(OPEN_MS).filter(
      (lobby) =>
        level >= lobby.event.minLevel &&
        level <= lobby.event.maxLevel &&
        (lobby.event.carClassHash === OPEN_CLASS_HASH || lobby.event.carClassHash === carClassHash) &&
        hasRoom(lobby),
    );
  }

  findByEventStarted(event: Event): Lobby[] {
    return this.startedWithin(event.lobbyCountdownTime).filter(
      (lobby) => lobby.event._id === event._id && !lobby.isPrivate && hasRoom(lobby),
    );
  }

  findByEntrant(personaId: number): Lobby[] {
    return [...this.lobbies.values()].filter((lobby) =>
      lobby.entrants.some((entrant) => entrant.personaId === personaId),
    );
  }

  admitToEventSession(eventSessionId: number, personaIds: readonly number[]): void {
    for (const [id, session] of this.eventSessions) {
      if (this.isExpired(session.since)) {
        this.eventSessions.delete(id);
      }
    }
    const session = this.eventSessions.get(eventSessionId) ?? {
      since: this.clock.now().getTime(),
      personaIds: new Set<number>(),
    };
    for (const personaId of personaIds) {
      session.personaIds.add(personaId);
    }
    this.eventSessions.set(eventSessionId, session);
  }

  isInEventSession(eventSessionId: number | null, personaId: number): boolean {
    const session = eventSessionId === null ? undefined : this.eventSessions.get(eventSessionId);
    return session !== undefined && !this.isExpired(session.since) && session.personaIds.has(personaId);
  }

  private isExpired(since: number): boolean {
    return this.clock.now().getTime() - since > KEPT_MS;
  }

  private startedWithin(ms: number): Lobby[] {
    const now = this.clock.now().getTime();
    return [...this.lobbies.values()].filter((lobby) => {
      const age = now - lobby.startedTime.getTime();
      return age >= 0 && age <= ms;
    });
  }
}
