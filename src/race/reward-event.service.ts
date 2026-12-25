// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
// RewardEventBO, split so that everything that can fail because of data happens before the result is claimed:
// prepare reads and does the arithmetic, pay writes.
import { Injectable } from '@nestjs/common';
import type { AchievementTransaction } from '../achievements/achievement-transaction.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { Db } from '../database/db.service.js';
import type { Event } from '../database/schemas/event.js';
import type { EventData } from '../database/schemas/event-data.js';
import type { EventReward } from '../database/schemas/event-reward.js';
import type { EventSession } from '../database/schemas/event-session.js';
import type { Persona } from '../database/schemas/persona.js';
import type { User } from '../database/schemas/user.js';
import type { ArbitrationPacket } from '../xml/schema.generated.js';
import type { XmlInput } from '../xml/xml.js';
import { eventModeFromId } from './event-mode.js';
import { LegitRaceService } from './legit-race.service.js';
import type { Lobby } from './lobby.store.js';
import type { RewardVO } from './reward-vo.js';
import { RewardService } from './reward.service.js';

export interface EventContext {
  session: EventSession;
  event: Event;
  /** null also for a lobby that is no longer known; session.lobbyId tells the two apart. */
  lobby: Lobby | null;
}

export interface RewardPlan {
  persona: Persona;
  config: EventReward;
  vo: RewardVO;
}

@Injectable()
export abstract class RewardEventService<P extends ArbitrationPacket> {
  protected readonly paidFinishReason: number = 22;
  /** 0: the lucky draw is by the rank of the packet. Otherwise by one drawn from 1 to this. */
  protected readonly randomRanks: number = 0;
  random: () => number = Math.random;

  constructor(
    protected readonly db: Db,
    protected readonly rewards: RewardService,
    private readonly legitRace: LegitRaceService,
  ) {}

  /** null: the result earns nothing. Sets eventData.isLegit. */
  async prepare(context: EventContext, personaId: number, packet: P, eventData: EventData): Promise<RewardPlan | null> {
    const mode = eventModeFromId(context.event.eventModeId);
    const paid = packet.FinishReason === this.paidFinishReason;
    eventData.isLegit = await this.legitRace.isLegit(personaId, mode, packet, context, eventData, paid);
    if (!eventData.isLegit || !paid) {
      return null;
    }
    const persona = await this.db.personas.findById(personaId).lean<Persona>().orFail();
    const user = await this.db.users.findById(persona.userId).lean<User>().orFail();
    const config = await this.configuration(context);
    const vo = this.rewards.getRewardVO(persona, user);
    vo.limit = this.rewardLimit(eventData);
    this.rewards.setBaseReward(persona, context.event, config, packet.EventDurationInMilliseconds, vo);
    await this.addParts(persona, config, packet, vo);
    await this.rewards.assertPayable(persona, vo.rep, this.randomRanks ? null : packet.Rank);
    return { persona, config, vo };
  }

  /** Cash, rep, level and the lucky draw. A drawn rank is written into the packet, as in Java. */
  async pay(plan: RewardPlan, packet: P, transaction: AchievementTransaction): Promise<XmlInput<'Accolades'>> {
    if (this.randomRanks) {
      packet.Rank = 1 + Math.floor(this.random() * this.randomRanks);
    }
    const persona = await this.rewards.applyRaceReward(plan.vo.rep, plan.vo.cash, plan.persona, true, transaction);
    return this.rewards.getAccolades(persona, plan.config, packet.Rank, plan.vo);
  }

  /** The most the result pays in cash, and in rep. null: no limit. */
  protected rewardLimit(_eventData: EventData): number | null {
    return null;
  }

  /** What the mode adds to the base reward, in the order of the Java class. */
  protected abstract addParts(persona: Persona, config: EventReward, packet: P, vo: RewardVO): Promise<void>;

  protected async configuration({ session, event, lobby }: EventContext): Promise<EventReward> {
    let id = event.singleplayerRewardConfigId;
    if (session.lobbyId !== null) {
      id = lobby?.isPrivate ? event.privateRewardConfigId : event.multiplayerRewardConfigId;
    }
    const config = await this.db.eventRewards.findById(id).lean<EventReward>();
    if (!config) {
      throw new EngineError(EngineErrorCode.LuckyDrawNoTableDefinedForRace, true);
    }
    return config;
  }
}
