// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { ParameterService } from '../account/parameter.service.js';
import { TokenSessionService } from '../account/token-session.service.js';
import { Clock } from '../common/clock.js';
import { Db } from '../database/db.service.js';
import type { EventSession } from '../database/schemas/event-session.js';
import { RaceSessionRegistry } from '../realtime/race/race-session-registry.js';
import { LobbyMessagingService } from './lobby-messaging.service.js';
import { LobbyStore } from './lobby.store.js';
import type { Lobby, LobbyEntrant } from './lobby.store.js';

const MIN_ENTRANTS = 2;

/** LobbyCountdownBO: when a lobby's time is up, its race starts. */
@Injectable()
export class LobbyCountdownService {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly store: LobbyStore,
    private readonly messaging: LobbyMessagingService,
    private readonly tokens: TokenSessionService,
    private readonly parameters: ParameterService,
    private readonly registry: RaceSessionRegistry,
  ) {}

  scheduleLobbyStart(lobby: Lobby): void {
    this.clock.setTimeout(() => this.onTimeout(lobby), lobby.event.lobbyCountdownTime);
  }

  private async onTimeout(lobby: Lobby): Promise<void> {
    if (this.present(lobby).length < MIN_ENTRANTS) {
      return;
    }
    const session = await this.db.insert<EventSession>(this.db.eventSessions, {
      eventId: lobby.event._id,
      lobbyId: lobby.id,
      started: this.clock.now().getTime(),
    });
    // Read again: drivers may have left while the session was stored. No await from here on.
    this.launch(lobby, session._id, this.present(lobby));
  }

  /** The entrants who are still logged in with the driver that entered. */
  private present(lobby: Lobby): LobbyEntrant[] {
    return lobby.entrants.filter(
      (entrant) => this.tokens.findByUserId(entrant.userId)?.activePersonaId === entrant.personaId,
    );
  }

  private launch(lobby: Lobby, sessionId: number, racers: LobbyEntrant[]): void {
    if (racers.length < MIN_ENTRANTS) {
      return;
    }
    racers.sort((a, b) => b.personaId - a.personaId);
    const personaIds = racers.map((racer) => racer.personaId);
    const tickets = this.registry.createSession(sessionId, personaIds);
    this.store.admitToEventSession(sessionId, personaIds);
    for (const racer of racers) {
      const login = this.tokens.findByUserId(racer.userId)!;
      this.tokens.setRelayCryptoTicket(login, tickets.get(racer.personaId)!);
    }
    this.messaging.sendRelay(
      {
        IsNewRelayServer: true,
        LobbyId: lobby.id,
        UdpRelayHost: this.parameters.getStrParam('UDP_RACE_IP') ?? undefined,
        UdpRelayPort: this.parameters.getIntParam('UDP_RACE_PORT'),
        Entrants: {
          LobbyEntrantInfo: racers.map((racer, gridIndex) => ({
            PersonaId: racer.personaId,
            Level: racer.level,
            Heat: 1,
            GridIndex: gridIndex,
            State: 'Unknown' as const,
          })),
        },
        EventSession: {
          EventId: lobby.event._id,
          SessionId: sessionId,
          Challenge: {
            ChallengeId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            Pattern: 'FFFFFFFFFFFFFFFF',
            LeftSize: 14,
            RightSize: 50,
          },
        },
      },
      personaIds.map((personaId) => ({ PersonaId: personaId, SessionKey: 'AAAAAAAAAAAAAAAAAAAAAA==' })),
    );
  }
}
