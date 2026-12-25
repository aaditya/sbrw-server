// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { PersonaService } from '../account/persona.service.js';
import { TokenSessionService } from '../account/token-session.service.js';
import type { TokenSession } from '../account/token-session.js';
import { Clock } from '../common/clock.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { Db, isDuplicateKey } from '../database/db.service.js';
import type { Car } from '../database/schemas/car.js';
import type { Event } from '../database/schemas/event.js';
import type { EventData } from '../database/schemas/event-data.js';
import type { EventSession } from '../database/schemas/event-session.js';
import { OPEN_CLASS_HASH } from './event-mode.js';
import { LobbyStore } from './lobby.store.js';
import type { EventContext } from './reward-event.service.js';

@Injectable()
export class EventService {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly store: LobbyStore,
    private readonly personas: PersonaService,
    private readonly tokens: TokenSessionService,
  ) {}

  /** The enabled events of the driver's level. */
  async availableAtLevel(personaId: number): Promise<Event[]> {
    const { level } = await this.db.personas.findById(personaId, { level: 1 }).lean().orFail();
    return this.db.events
      .find({ isEnabled: true, minLevel: { $lte: level }, maxLevel: { $gte: level } })
      .sort({ _id: 1 })
      .lean<Event[]>();
  }

  /** A session for one driver, who is admitted to it. null: no such event, or no driver chosen. */
  async createEventSession(login: TokenSession, eventId: number): Promise<EventSession | null> {
    const event = await this.db.events.findById(eventId).lean<Event>();
    const personaId = login.activePersonaId;
    if (!event || personaId === 0) {
      return null;
    }
    const car = await this.requireCar(personaId);
    if (event.carClassHash !== OPEN_CLASS_HASH && car.carClassHash !== event.carClassHash) {
      throw new EngineError(EngineErrorCode.CarDataInvalid, true);
    }
    const session = await this.db.insert<EventSession>(this.db.eventSessions, {
      eventId,
      started: this.clock.now().getTime(),
    });
    this.store.admitToEventSession(session._id, [personaId]);
    return session;
  }

  /**
   * The driver has launched: the row their result is written to, and the session they are now in. Refused to a driver
   * who was not admitted. Repeating it is accepted only while the driver is still in that session.
   */
  async createEventDataSession(login: TokenSession, eventSessionId: number | null): Promise<void> {
    const personaId = login.activePersonaId;
    if (eventSessionId === null || !this.store.isInEventSession(eventSessionId, personaId)) {
      throw new EngineError(EngineErrorCode.SecurityKickedArbitration, true);
    }
    const session = await this.db.eventSessions.findById(eventSessionId).lean<EventSession>().orFail();
    const car = await this.requireCar(personaId);
    try {
      await this.db.insert<EventData>(this.db.eventData, {
        personaId,
        eventSessionId,
        eventId: session.eventId,
        serverTimeStarted: this.clock.now().getTime(),
        carClassHash: car.carClassHash,
        carRating: car.rating,
      });
    } catch (error) {
      if (!isDuplicateKey(error)) {
        throw error;
      }
      if (login.eventSessionId !== eventSessionId) {
        throw new EngineError(EngineErrorCode.SecurityKickedArbitration, true);
      }
      return;
    }
    this.tokens.setEventSessionId(login, eventSessionId);
  }

  /** null: there is no such session. */
  async findEventSessionById(id: number | null): Promise<EventContext | null> {
    const session = id === null ? null : await this.db.eventSessions.findById(id).lean<EventSession>();
    if (!session) {
      return null;
    }
    const event = await this.db.events.findById(session.eventId).lean<Event>().orFail();
    return { session, event, lobby: this.store.find(session.lobbyId) };
  }

  private async requireCar(personaId: number): Promise<Car> {
    const car = await this.personas.getDefaultCarEntity(personaId);
    if (!car) {
      throw new Error(`Driver ${personaId} has no car`);
    }
    return car;
  }
}
