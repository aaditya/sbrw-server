// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Post, Put } from '@nestjs/common';
import { TokenSessionService } from '../account/token-session.service.js';
import type { TokenSession } from '../account/token-session.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { QueryInt, TextBody, Xml } from '../common/http.js';
import { Secured, Session } from '../common/secured.js';
import type { PursuitArbitrationPacket, TeamEscapeArbitrationPacket } from '../xml/schema.generated.js';
import { marshal, unmarshal } from '../xml/xml.js';
import { EventResultDragService } from './event-result-drag.service.js';
import { EventResultPursuitService } from './event-result-pursuit.service.js';
import { EventResultRouteService } from './event-result-route.service.js';
import { EventResultTeamEscapeService } from './event-result-team-escape.service.js';
import { eventModeFromId } from './event-mode.js';
import { EventService } from './event.service.js';
import { MatchmakingService } from './matchmaking.service.js';
import type { EventContext } from './reward-event.service.js';

@Controller('event')
export class EventController {
  constructor(
    private readonly events: EventService,
    private readonly sessions: TokenSessionService,
    private readonly matchmaking: MatchmakingService,
    private readonly route: EventResultRouteService,
    private readonly drag: EventResultDragService,
    private readonly pursuit: EventResultPursuitService,
    private readonly teamEscape: EventResultTeamEscapeService,
  ) {}

  @Post('abort')
  @Secured()
  @Xml()
  abort(@Session() session: TokenSession): string {
    this.sessions.setEventSessionId(session, null);
    return '';
  }

  @Put('launched')
  @Secured()
  @Xml()
  async launched(
    @Session() session: TokenSession,
    @QueryInt('eventSessionId') eventSessionId: number | null,
  ): Promise<string> {
    this.matchmaking.removePlayerFromQueue(session.activePersonaId);
    await this.events.createEventDataSession(session, eventSessionId);
    return '';
  }

  @Post('arbitration')
  @Secured()
  @Xml()
  async arbitration(
    @Session() session: TokenSession,
    @QueryInt('eventSessionId') eventSessionId: number | null,
    @TextBody() body: string,
  ): Promise<string> {
    const context = await this.context(eventSessionId);
    const result = await this.handle(context, session, body);
    // Only after a result that was handled, so that one that failed can be sent again.
    this.sessions.setEventSessionId(session, null);
    return result;
  }

  @Post('bust')
  @Secured()
  @Xml()
  async bust(
    @Session() session: TokenSession,
    @QueryInt('eventSessionId') eventSessionId: number | null,
    @TextBody() body: string,
  ): Promise<string> {
    const context = await this.context(eventSessionId);
    // Only a single player pursuit ends with a bust. A team escape reports its busts in its arbitration.
    if (eventModeFromId(context.event.eventModeId).name !== 'PURSUIT_SP') {
      throw new EngineError(EngineErrorCode.SecurityKickedArbitration, true);
    }
    const result = await this.handlePursuit(context, session, body);
    this.sessions.setEventSessionId(session, null);
    return result;
  }

  private async context(eventSessionId: number | null): Promise<EventContext> {
    const context = await this.events.findEventSessionById(eventSessionId);
    if (!context) {
      throw new Error(`No event session ${eventSessionId}`);
    }
    return context;
  }

  /** '' for a meeting place, which has no result. */
  private async handle(context: EventContext, session: TokenSession, body: string): Promise<string> {
    switch (eventModeFromId(context.event.eventModeId).name) {
      case 'CIRCUIT':
      case 'SPRINT': {
        const packet = unmarshal('RouteArbitrationPacket', body);
        return marshal('RouteEventResult', await this.route.handle(context, session, packet));
      }
      case 'DRAG': {
        const packet = unmarshal('DragArbitrationPacket', body);
        return marshal('DragEventResult', await this.drag.handle(context, session, packet));
      }
      case 'PURSUIT_MP': {
        const packet = withoutForgedValues(unmarshal('TeamEscapeArbitrationPacket', body));
        return marshal('TeamEscapeEventResult', await this.teamEscape.handle(context, session, packet));
      }
      case 'PURSUIT_SP':
        return this.handlePursuit(context, session, body);
      case 'MEETINGPLACE':
        return '';
    }
  }

  private async handlePursuit(context: EventContext, session: TokenSession, body: string): Promise<string> {
    const packet = withoutForgedValues(unmarshal('PursuitArbitrationPacket', body));
    return marshal('PursuitEventResult', await this.pursuit.handle(context, session, packet));
  }
}

/** The fields that are not counts or amounts: a negative flag word must still count as hacks detected. */
const NOT_AMOUNTS = new Set(['CarId', 'FinishReason', 'HacksDetected']);

/**
 * Negative and non-finite counts and values are read as 0, so that none of them reaches a reward as a divisor of zero or
 * a negative factor. There is no upper bound here, as in Java: what a result pays is limited by its server time.
 */
function withoutForgedValues<P extends PursuitArbitrationPacket | TeamEscapeArbitrationPacket>(packet: P): P {
  for (const [name, value] of Object.entries(packet)) {
    if (typeof value === 'number' && !NOT_AMOUNTS.has(name) && !(value >= 0 && value < Infinity)) {
      Object.assign(packet, { [name]: 0 });
    }
  }
  return packet;
}
