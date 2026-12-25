// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
// EventResultBO. Without transactions, the order is what makes a result pay once: everything that can fail because of
// data, then one conditional write that claims the result, then the payments. A failure after the claim is logged and
// loses what was not yet paid, rather than letting a second try pay again.
import { Inject, Injectable, Logger } from '@nestjs/common';
import { PersonaService } from '../account/persona.service.js';
import type { TokenSession } from '../account/token-session.js';
import type { AchievementEventContext } from '../achievements/achievement-contexts.js';
import type { AchievementTransaction } from '../achievements/achievement-transaction.js';
import { AchievementService } from '../achievements/achievement.service.js';
import { Clock } from '../common/clock.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { Db } from '../database/db.service.js';
import type { EventData } from '../database/schemas/event-data.js';
import type { Persona } from '../database/schemas/persona.js';
import { CarDamageService } from '../garage/car-damage.service.js';
import { XmppService } from '../realtime/xmpp.service.js';
import type { ArbitrationPacket, XmlTypeName, XmlTypes } from '../xml/schema.generated.js';
import type { XmlInput } from '../xml/xml.js';
import { DnfTimerService } from './dnf-timer.service.js';
import { eventModeFromId } from './event-mode.js';
import { LobbyService } from './lobby.service.js';
import { LobbyStore, lobbyCountdownMs } from './lobby.store.js';
import { MatchmakingService } from './matchmaking.service.js';
import type { EventContext, RewardEventService } from './reward-event.service.js';
import { sessionView } from './script-views.js';

/** The HacksDetected flag for modified files, which is not held against anyone. */
const MODIFIED_FILES = 32n;
/** A next lobby with less time than this left is not offered. */
const CLOSED_MS = 6000;

export type ResultTypeName = XmlTypeName &
  ('RouteEventResult' | 'DragEventResult' | 'TeamEscapeEventResult' | 'PursuitEventResult');

/** What a mode needs to finish a claimed and paid result. */
export interface ClaimedResult<P> {
  context: EventContext;
  personaId: number;
  packet: P;
  /** The driver's row as recorded; the packet's rank may have been replaced since. */
  row: EventData;
  /** Everyone who launched, the driver included. */
  racers: EventData[];
  /** The fields every result has. */
  base: XmlInput<'EventResult'>;
}

@Injectable()
export abstract class EventResultService<P extends ArbitrationPacket, N extends ResultTypeName> {
  private readonly logger = new Logger('EventResult');

  @Inject(Db) protected readonly db!: Db;
  @Inject(Clock) protected readonly clock!: Clock;
  @Inject(XmppService) protected readonly xmpp!: XmppService;
  @Inject(DnfTimerService) private readonly dnfTimer!: DnfTimerService;
  @Inject(LobbyService) private readonly lobbies!: LobbyService;
  @Inject(LobbyStore) private readonly store!: LobbyStore;
  @Inject(MatchmakingService) private readonly matchmaking!: MatchmakingService;
  @Inject(PersonaService) protected readonly personas!: PersonaService;
  @Inject(CarDamageService) private readonly carDamage!: CarDamageService;
  @Inject(AchievementService) private readonly achievements!: AchievementService;

  protected abstract readonly rewards: RewardEventService<P>;

  /**
   * The arbitration of the driver of the login. Must run under the lock of that driver's user, as a @Secured() handler
   * does: the achievements are committed here, and UserLock is not re-entrant, so it is not taken again.
   */
  async handle(context: EventContext, login: TokenSession, packet: P): Promise<XmlInput<N>> {
    const personaId = login.activePersonaId;
    const eventSessionId = context.session._id;
    if (login.eventSessionId !== eventSessionId || !this.store.isInEventSession(eventSessionId, personaId)) {
      throw new EngineError(EngineErrorCode.SecurityKickedArbitration, true);
    }
    packet.HacksDetected = Number(BigInt(packet.HacksDetected) & ~MODIFIED_FILES);
    const row = await this.db.eventData.findOne({ eventSessionId, personaId }).lean<EventData>().orFail();
    if (row.finishReason !== 0) {
      throw new EngineError(EngineErrorCode.SecurityKickedArbitration, true);
    }
    this.fillBasics(row, context, packet);
    this.fillEventData(row, packet);
    const plan = await this.rewards.prepare(context, personaId, packet, row);

    const { _id, ...values } = row;
    const claim = await this.db.eventData.updateOne({ _id, finishReason: 0 }, { $set: values });
    if (claim.matchedCount === 0) {
      throw new EngineError(EngineErrorCode.SecurityKickedArbitration, true);
    }
    try {
      const transaction = this.achievements.createTransaction(personaId);
      const accolades = plan ? await this.rewards.pay(plan, packet, transaction) : {};
      const Durability = await this.carDamage.induceCarDamage(personaId, packet, context.event);
      // Read after the claim, so the driver's own result is among them.
      const racers = await this.db.eventData.find({ eventSessionId }).sort({ _id: 1 }).lean<EventData[]>();
      const base = {
        Accolades: accolades,
        Durability,
        EventId: context.event._id,
        EventSessionId: eventSessionId,
        PersonaId: personaId,
      };
      const claimed: ClaimedResult<P> = { context, personaId, packet, row, racers, base };
      const result = await this.finish(claimed);

      if (this.countsForAchievements(packet)) {
        await this.addEventAchievement(claimed, transaction);
      }
      // Read again: the rewards have changed the row.
      const persona = await this.db.personas.findById(personaId).lean<Persona>().orFail();
      await this.achievements.commitTransactionSafely(persona, transaction);
      await this.afterAchievements(claimed);

      await this.db.eventSessions.updateOne({ _id: eventSessionId }, { $set: { ended: row.serverTimeEnded } });
      if (context.session.lobbyId !== null && !context.lobby?.isPrivate) {
        this.matchmaking.resetIgnoredEvents(personaId);
      }
      return result;
    } catch (error) {
      const where = `driver ${personaId}, event session ${eventSessionId}`;
      this.logger.error(`A claimed result failed: ${where}`, (error as Error).stack);
      throw error;
    }
  }

  /** The fields of the mode's packet. */
  protected abstract fillEventData(row: EventData, packet: P): void;

  /** The mode's part of the result, and what the other racers are told. */
  protected abstract finish(claimed: ClaimedResult<P>): Promise<XmlInput<N>>;

  protected countsForAchievements(_packet: P): boolean {
    return true;
  }

  protected async afterAchievements(_claimed: ClaimedResult<P>): Promise<void> {}

  /** Race Again: the lobby to go on to, if the race had one and the event allows it. */
  protected async raceAgain({ lobby, event }: EventContext): Promise<Partial<XmlTypes['EventResult']>> {
    if (lobby && event.isRaceAgainEnabled) {
      const next = await this.lobbies.getNextLobby(lobby);
      const lifetime = lobbyCountdownMs(next, this.clock.now());
      if (lifetime > CLOSED_MS) {
        return { ExitPath: 'ExitToLobby', LobbyInviteId: next.id, InviteLifetimeInMilliseconds: lifetime };
      }
    }
    return { ExitPath: 'ExitToFreeroam', LobbyInviteId: 0, InviteLifetimeInMilliseconds: 0 };
  }

  /** Tells the other racers this result; timeOutOthers starts their countdown to DNF. */
  protected sendToOthers<T extends XmlTypeName>(
    { context, personaId, racers }: ClaimedResult<P>,
    typeName: T,
    value: XmlInput<T>,
    timeOutOthers: boolean,
  ): void {
    const { _id: sessionId } = context.session;
    const { dnfTimerTime } = context.event;
    for (const racer of racers) {
      const other = racer.personaId!;
      if (other === personaId) {
        continue;
      }
      this.xmpp.sendToPersona(other, typeName, value);
      if (timeOutOthers) {
        this.xmpp.sendToPersona(other, 'XMPP_ResponseTypeEventTimingOut', {
          EventTimingOut: { EventSessionId: sessionId, TimeInMilliseconds: dnfTimerTime },
        });
        this.dnfTimer.scheduleDNF({ sessionId, dnfTimerTime }, other);
      }
    }
  }

  private fillBasics(row: EventData, { event }: EventContext, packet: P): void {
    const now = this.clock.now().getTime();
    Object.assign(row, {
      alternateEventDurationInMilliseconds: packet.AlternateEventDurationInMilliseconds,
      carId: packet.CarId,
      eventDurationInMilliseconds: packet.EventDurationInMilliseconds,
      finishReason: packet.FinishReason,
      hacksDetected: packet.HacksDetected,
      rank: packet.Rank,
      eventModeId: event.eventModeId,
      serverTimeEnded: now,
      serverTimeInMilliseconds: now - row.serverTimeStarted,
    });
  }

  private async addEventAchievement(
    { context, personaId, packet, row }: ClaimedResult<P>,
    transaction: AchievementTransaction,
  ): Promise<void> {
    const { event, session, lobby } = context;
    const eventSession = sessionView(session, lobby);
    const mode = eventModeFromId(event.eventModeId);
    const eventContext: AchievementEventContext = {
      eventMode: mode.name,
      eventModeInt: mode.id,
      arbitrationPacket: packet,
      eventSessionEntity: eventSession,
    };
    transaction.add('EVENT', {
      persona: await this.db.personas.findById(personaId).lean<Persona>().orFail(),
      event,
      eventData: row,
      eventSession,
      eventContext,
      car: await this.personas.getDefaultCarEntity(personaId),
    });
  }
}
