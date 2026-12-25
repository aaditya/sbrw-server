// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable, Logger } from '@nestjs/common';

export interface PersonaPresenceUpdated {
  personaId: number;
  presence: number;
}

type Listener = (event: PersonaPresenceUpdated) => void | Promise<void>;

/** Who is online, in memory. 0 = offline. */
@Injectable()
export class PresenceService {
  private readonly logger = new Logger('Presence');
  private readonly presences = new Map<number, number>();
  private readonly listeners: Listener[] = [];

  updatePresence(personaId: number, presence: number): void {
    if (personaId === 0 || this.getPresence(personaId) === presence) {
      return;
    }
    this.presences.set(personaId, presence);
    for (const listener of this.listeners) {
      void Promise.resolve()
        .then(() => listener({ personaId, presence }))
        .catch((error: unknown) => this.logger.error('A presence listener failed', (error as Error).stack));
    }
  }

  removePresence(personaId: number): void {
    this.updatePresence(personaId, 0);
    this.presences.delete(personaId);
  }

  getPresence(personaId: number): number {
    return this.presences.get(personaId) ?? 0;
  }

  onUpdated(listener: Listener): void {
    this.listeners.push(listener);
  }
}
