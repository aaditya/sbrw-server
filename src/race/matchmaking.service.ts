// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { AccountHooks } from '../account/account-hooks.js';
import { PresenceService } from '../account/presence.service.js';
import { OPEN_CLASS_HASH } from './event-mode.js';

/** MatchmakingBO without Redis: who is waiting for a race, and which events each player turned down. */
@Injectable()
export class MatchmakingService implements OnModuleInit {
  /** personaId -> car class hash, in the order the players came. */
  private readonly queue = new Map<number, number>();
  private readonly ignoredEvents = new Map<number, Set<number>>();

  constructor(
    private readonly presence: PresenceService,
    private readonly hooks: AccountHooks,
  ) {}

  onModuleInit(): void {
    this.presence.onUpdated(({ personaId }) => this.removePlayerFromQueue(personaId));
    this.hooks.onPersonaLogin(async (persona) => this.removePlayerFromQueue(persona._id));
    this.hooks.onPersonaLogout(async (personaId) => this.removePlayerFromQueue(personaId));
    this.hooks.onPersonaDeleted(async (personaId) => {
      this.removePlayerFromQueue(personaId);
      this.resetIgnoredEvents(personaId);
    });
  }

  addPlayerToQueue(personaId: number, carClass: number): void {
    this.queue.set(personaId, carClass);
  }

  removePlayerFromQueue(personaId: number): void {
    this.queue.delete(personaId);
  }

  /** The longest waiting player with a car of the class, or -1. */
  getPlayerFromQueue(carClass: number): number {
    return this.getPlayersFromQueue(carClass)[0] ?? -1;
  }

  getPlayersFromQueue(carClass: number): number[] {
    return [...this.queue]
      .filter(([, queued]) => carClass === OPEN_CLASS_HASH || queued === carClass)
      .map(([personaId]) => personaId);
  }

  ignoreEvent(personaId: number, eventId: number): void {
    const events = this.ignoredEvents.get(personaId) ?? new Set<number>();
    events.add(eventId);
    this.ignoredEvents.set(personaId, events);
  }

  resetIgnoredEvents(personaId: number): void {
    this.ignoredEvents.delete(personaId);
  }

  isEventIgnored(personaId: number, eventId: number): boolean {
    return this.ignoredEvents.get(personaId)?.has(eventId) ?? false;
  }
}
