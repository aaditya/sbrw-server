// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
// Every method does its awaits first, then checks and changes the store in one stretch, then sends.
import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { AccountHooks } from '../account/account-hooks.js';
import { PersonaService } from '../account/persona.service.js';
import { Clock } from '../common/clock.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { Db } from '../database/db.service.js';
import type { Event } from '../database/schemas/event.js';
import { XmppService } from '../realtime/xmpp.service.js';
import type { XmlInput } from '../xml/xml.js';
import { OPEN_CLASS_HASH } from './event-mode.js';
import { LobbyCountdownService } from './lobby-countdown.service.js';
import { LobbyMessagingService } from './lobby-messaging.service.js';
import { LobbyStore, lobbyCountdownMs } from './lobby.store.js';
import type { Lobby } from './lobby.store.js';
import { MatchmakingService } from './matchmaking.service.js';

const INVITE_LIFETIME_MS = 10000;
const STUCK_MS = 10000;
/** With this little time left, nobody gets in. */
const CLOSED_MS = 6000;

/** LobbyBO, with the lobbies in memory. */
@Injectable()
export class LobbyService implements OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly store: LobbyStore,
    private readonly matchmaking: MatchmakingService,
    private readonly messaging: LobbyMessagingService,
    private readonly countdown: LobbyCountdownService,
    private readonly personas: PersonaService,
    private readonly xmpp: XmppService,
    private readonly hooks: AccountHooks,
  ) {}

  onModuleInit(): void {
    this.hooks.onPersonaDeleted(async (personaId) => {
      for (const lobby of this.store.findByEntrant(personaId)) {
        this.takeOut(lobby, personaId);
      }
    });
  }

  /** "Race now": an open lobby chosen by chance, or else the queue. */
  async joinFastLobby(personaId: number, carClassHash: number): Promise<void> {
    const persona = await this.db.personas.findById(personaId, { level: 1 }).lean();
    if (!persona) {
      throw new Error(`no persona ${personaId}`);
    }
    const open = this.store
      .findAllOpen(carClassHash, persona.level)
      .filter((lobby) => !lobby.isPrivate && !this.matchmaking.isEventIgnored(personaId, lobby.event._id));
    const lobby = open[Math.floor(Math.random() * open.length)];
    if (lobby) {
      this.invite(lobby, personaId);
    } else {
      this.matchmaking.addPlayerToQueue(personaId, carClassHash);
    }
  }

  async joinQueueEvent(personaId: number, eventId: number): Promise<void> {
    const event = await this.findEvent(eventId);
    const car = await this.personas.getDefaultCarEntity(personaId);
    if (!car) {
      throw new Error(`persona ${personaId} has no car`);
    }
    if (event.carClassHash !== OPEN_CLASS_HASH && car.carClassHash !== event.carClassHash) {
      throw new EngineError(EngineErrorCode.CarDataInvalid, true);
    }
    let [lobby] = this.store.findByEventStarted(event);
    if (!lobby) {
      const id = await this.db.nextId('lobbies');
      // Someone else may have opened one in the meantime; the number is then not used.
      [lobby] = this.store.findByEventStarted(event);
      if (!lobby) {
        this.open(id, event, personaId, event.carClassHash, false);
        return;
      }
    }
    this.invite(lobby, personaId);
  }

  async createPrivateLobby(creatorPersonaId: number, eventId: number): Promise<void> {
    const event = await this.findEvent(eventId);
    const id = await this.db.nextId('lobbies');
    const group = this.xmpp.getAllPersonaByGroup(creatorPersonaId);
    if (group.length === 0) {
      return;
    }
    const lobby = this.open(id, event, creatorPersonaId, event.carClassHash, true);
    for (const personaId of group) {
      if (personaId !== creatorPersonaId) {
        this.messaging.sendLobbyInvitation(lobby, personaId, event.lobbyCountdownTime);
      }
    }
  }

  async createLobby(personaId: number, eventId: number, carClassHash: number, isPrivate: boolean): Promise<Lobby> {
    const event = await this.findEvent(eventId);
    const id = await this.db.nextId('lobbies');
    return this.open(id, event, personaId, carClassHash, isPrivate);
  }

  declineinvite(personaId: number, lobbyInviteId: number | null): void {
    const lobby = this.store.find(lobbyInviteId);
    if (lobby) {
      this.matchmaking.ignoreEvent(personaId, lobby.event._id);
    }
  }

  async acceptinvite(personaId: number, lobbyInviteId: number | null): Promise<XmlInput<'LobbyInfo'>> {
    const persona = await this.db.personas.findById(personaId, { userId: 1, level: 1 }).lean();
    const lobby = this.store.find(lobbyInviteId);
    if (!lobby) {
      throw new EngineError(EngineErrorCode.GameDoesNotExist, false);
    }
    if (!persona) {
      throw new EngineError(EngineErrorCode.PersonaNotFound, false);
    }
    const countdown = lobbyCountdownMs(lobby, this.clock.now());
    if (lobby.entrants.length >= lobby.event.maxPlayers || countdown <= CLOSED_MS) {
      throw new EngineError(EngineErrorCode.GameLocked, false);
    }
    this.matchmaking.removePlayerFromQueue(personaId);
    for (const entrant of lobby.entrants) {
      if (entrant.personaId !== personaId) {
        this.messaging.sendJoinMessage(lobby, { personaId, level: persona.level }, entrant.personaId);
      }
    }
    if (!lobby.entrants.some((entrant) => entrant.personaId === personaId)) {
      const gridIndex = lobby.entrants.length;
      lobby.entrants.push({ personaId, userId: persona.userId, level: persona.level, gridIndex });
    }
    return {
      Countdown: {
        LobbyId: lobby.id,
        EventId: lobby.event._id,
        LobbyCountdownInMilliseconds: countdown,
        LobbyStuckDurationInMilliseconds: STUCK_MS,
      },
      Entrants: {
        LobbyEntrantInfo: lobby.entrants.map((entrant) => ({
          PersonaId: entrant.personaId,
          Level: entrant.level,
          GridIndex: entrant.gridIndex,
        })),
      },
      EventId: lobby.event._id,
      LobbyInviteId: lobby.id,
      LobbyId: lobby.id,
    };
  }

  async removeEntrantFromLobby(personaId: number, lobbyId: number | null): Promise<void> {
    const persona = await this.db.personas.exists({ _id: personaId });
    const lobby = this.store.find(lobbyId);
    if (!lobby) {
      throw new EngineError(EngineErrorCode.GameDoesNotExist, false);
    }
    if (!persona) {
      throw new EngineError(EngineErrorCode.PersonaNotFound, false);
    }
    this.takeOut(lobby, personaId);
  }

  findLobby(id: number | null): Lobby | null {
    return this.store.find(id);
  }

  /** Race Again: the first to ask opens the next lobby, everyone else gets the same one. */
  getNextLobby(lobby: Lobby): Promise<Lobby> {
    lobby.nextLobby ??= this.createLobby(
      lobby.personaId,
      lobby.event._id,
      lobby.event.carClassHash,
      lobby.isPrivate,
    ).catch((error: unknown) => {
      lobby.nextLobby = undefined;
      throw error;
    });
    return lobby.nextLobby;
  }

  private async findEvent(eventId: number): Promise<Event> {
    const event = await this.db.events.findById(eventId).lean();
    if (!event) {
      throw new Error(`no event ${eventId}`);
    }
    return event;
  }

  /** Stored and counting down before anybody hears of it. */
  private open(id: number, event: Event, personaId: number, carClassHash: number, isPrivate: boolean): Lobby {
    const lobby: Lobby = { id, event, isPrivate, personaId, startedTime: this.clock.now(), entrants: [] };
    this.store.add(lobby);
    this.countdown.scheduleLobbyStart(lobby);
    this.invite(lobby, personaId);
    if (!isPrivate) {
      this.inviteQueued(lobby, carClassHash);
    }
    return lobby;
  }

  /** An invitation takes no slot: only acceptinvite adds an entrant. */
  private invite(lobby: Lobby, personaId: number): void {
    this.messaging.sendLobbyInvitation(lobby, personaId, INVITE_LIFETIME_MS);
  }

  /** The longest waiting players, one for each slot besides the creator's. */
  private inviteQueued(lobby: Lobby, carClassHash: number): void {
    const { _id: eventId, maxPlayers, lobbyCountdownTime } = lobby.event;
    const waiting = this.matchmaking
      .getPlayersFromQueue(carClassHash)
      .filter((id) => id !== lobby.personaId && !this.matchmaking.isEventIgnored(id, eventId));
    for (const personaId of waiting.slice(0, Math.max(maxPlayers - 1, 0))) {
      this.messaging.sendLobbyInvitation(lobby, personaId, lobbyCountdownTime);
    }
  }

  private takeOut(lobby: Lobby, personaId: number): void {
    const index = lobby.entrants.findIndex((entrant) => entrant.personaId === personaId);
    if (index >= 0) {
      lobby.entrants.splice(index, 1);
    }
    for (const entrant of lobby.entrants) {
      this.messaging.sendLeaveMessage(lobby, personaId, entrant.personaId);
    }
  }
}
