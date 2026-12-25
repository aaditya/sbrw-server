// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import type { EventData } from '../database/schemas/event-data.js';
import type { EventReward } from '../database/schemas/event-reward.js';
import type { Persona } from '../database/schemas/persona.js';
import type { PursuitArbitrationPacket } from '../xml/schema.generated.js';
import { RewardEventService } from './reward-event.service.js';
import type { EventContext } from './reward-event.service.js';
import { setMultiplierReward, setTopSpeedReward } from './reward-math.js';
import type { RewardVO } from './reward-vo.js';

@Injectable()
export class RewardPursuitService extends RewardEventService<PursuitArbitrationPacket> {
  protected override readonly paidFinishReason = 518;
  protected override readonly randomRanks = 3;

  /** A pursuit is always rewarded as single player. */
  protected override configuration(context: EventContext): Promise<EventReward> {
    return super.configuration({ ...context, session: { ...context.session, lobbyId: null } });
  }

  protected override rewardLimit(eventData: EventData): number | null {
    return this.rewards.pursuitRewardLimit(eventData.serverTimeInMilliseconds);
  }

  protected async addParts(
    persona: Persona,
    config: EventReward,
    packet: PursuitArbitrationPacket,
    vo: RewardVO,
  ): Promise<void> {
    this.rewards.setPursuitReward(packet.CopsDeployed, 'COP_CARS_DEPLOYED', vo);
    this.rewards.setPursuitReward(packet.CopsDisabled, 'COP_CARS_DISABLED', vo);
    this.rewards.setPursuitReward(packet.CopsRammed, 'COP_CARS_RAMMED', vo);
    this.rewards.setPursuitReward(packet.CostToState, 'COST_TO_STATE', vo);
    this.rewards.setPursuitReward(packet.EventDurationInMilliseconds, 'PURSUIT_LENGTH', vo);
    this.rewards.setPursuitReward(packet.Heat, 'HEAT_LEVEL', vo);
    this.rewards.setPursuitReward(packet.Infractions, 'INFRACTIONS', vo);
    this.rewards.setPursuitReward(packet.RoadBlocksDodged, 'ROADBLOCKS_DODGED', vo);
    this.rewards.setPursuitReward(packet.SpikeStripsDodged, 'SPIKE_STRIPS_DODGED', vo);
    setTopSpeedReward(config, packet.TopSpeed, vo);
    await this.rewards.setSkillMultiplierReward(persona, vo, 'BOUNTY HUNTER');
    setMultiplierReward(config, vo);
    await this.rewards.setAmplifierReward(persona, vo);
  }
}
