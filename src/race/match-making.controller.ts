// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Get, Put } from '@nestjs/common';
import { PersonaService } from '../account/persona.service.js';
import { TokenSessionService } from '../account/token-session.service.js';
import type { TokenSession } from '../account/token-session.js';
import { PathInt, QueryInt, Xml } from '../common/http.js';
import { Secured, Session } from '../common/secured.js';
import type { XmlInput } from '../xml/xml.js';
import { EventService } from './event.service.js';
import { LobbyService } from './lobby.service.js';
import { MatchmakingService } from './matchmaking.service.js';

@Controller('matchmaking')
export class MatchMakingController {
  constructor(
    private readonly events: EventService,
    private readonly lobbies: LobbyService,
    private readonly sessions: TokenSessionService,
    private readonly personas: PersonaService,
    private readonly matchmaking: MatchmakingService,
  ) {}

  @Put('joinqueueracenow')
  @Secured()
  @Xml()
  async joinQueueRaceNow(@Session() session: TokenSession): Promise<string> {
    const car = await this.personas.getDefaultCarEntity(session.activePersonaId);
    if (!car) {
      throw new Error(`Driver ${session.activePersonaId} has no car`);
    }
    await this.lobbies.joinFastLobby(session.activePersonaId, car.carClassHash);
    return '';
  }

  @Put('joinqueueevent/:eventId')
  @Secured()
  @Xml()
  async joinQueueEvent(@Session() session: TokenSession, @PathInt('eventId') eventId: number): Promise<string> {
    await this.lobbies.joinQueueEvent(session.activePersonaId, eventId);
    return '';
  }

  @Put('leavequeue')
  @Secured()
  @Xml()
  leaveQueue(@Session() session: TokenSession): string {
    this.matchmaking.removePlayerFromQueue(session.activePersonaId);
    return '';
  }

  @Put('leavelobby')
  @Secured()
  @Xml()
  async leaveLobby(@Session() session: TokenSession): Promise<string> {
    if (session.activeLobbyId !== null && session.activeLobbyId !== 0) {
      await this.lobbies.removeEntrantFromLobby(session.activePersonaId, session.activeLobbyId);
    }
    return '';
  }

  @Get('launchevent/:eventId')
  @Secured()
  @Xml('SessionInfo')
  async launchEvent(
    @Session() session: TokenSession,
    @PathInt('eventId') eventId: number,
  ): Promise<XmlInput<'SessionInfo'>> {
    const eventSession = await this.events.createEventSession(session, eventId);
    if (!eventSession) {
      throw new Error(`No session for event ${eventId}`);
    }
    this.sessions.setActiveLobbyId(session, 0);
    return {
      Challenge: {
        ChallengeId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        LeftSize: 14,
        Pattern: 'FFFFFFFFFFFFFFFF',
        RightSize: 50,
      },
      EventId: eventId,
      SessionId: eventSession._id,
    };
  }

  @Put('makeprivatelobby/:eventId')
  @Secured()
  @Xml()
  async makePrivateLobby(@Session() session: TokenSession, @PathInt('eventId') eventId: number): Promise<string> {
    await this.lobbies.createPrivateLobby(session.activePersonaId, eventId);
    return '';
  }

  @Put('acceptinvite')
  @Secured()
  @Xml('LobbyInfo')
  acceptInvite(
    @Session() session: TokenSession,
    @QueryInt('lobbyInviteId') lobbyInviteId: number | null,
  ): Promise<XmlInput<'LobbyInfo'>> {
    this.sessions.setActiveLobbyId(session, lobbyInviteId);
    return this.lobbies.acceptinvite(session.activePersonaId, lobbyInviteId);
  }

  @Put('declineinvite')
  @Secured()
  @Xml()
  declineInvite(@Session() session: TokenSession, @QueryInt('lobbyInviteId') lobbyInviteId: number | null): string {
    this.lobbies.declineinvite(session.activePersonaId, lobbyInviteId);
    return '';
  }
}
