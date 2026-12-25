// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { toInt } from '../common/java-number.js';
import type { EventData } from '../database/schemas/event-data.js';
import type { EventReward } from '../database/schemas/event-reward.js';
import type { Persona } from '../database/schemas/persona.js';
import type { TeamEscapeArbitrationPacket } from '../xml/schema.generated.js';
import { RewardEventService } from './reward-event.service.js';
import { setMultiplierReward, setPerfectStartReward, setRankReward, setTopSpeedReward } from './reward-math.js';
import type { RewardVO } from './reward-vo.js';

@Injectable()
export class RewardTeamEscapeService extends RewardEventService<TeamEscapeArbitrationPacket> {
  protected override readonly randomRanks = 4;

  protected override rewardLimit(eventData: EventData): number | null {
    return this.rewards.pursuitRewardLimit(eventData.serverTimeInMilliseconds);
  }

  protected async addParts(
    persona: Persona,
    config: EventReward,
    packet: TeamEscapeArbitrationPacket,
    vo: RewardVO,
  ): Promise<void> {
    setRankReward(config, packet.Rank, vo);
    const divisor = Math.fround(packet.BustedCount + 1);
    vo.baseRep = toInt(Math.fround(vo.baseRep / divisor));
    vo.baseCash = toInt(Math.fround(vo.baseCash / divisor));
    setPerfectStartReward(config, packet.PerfectStart, vo);
    this.rewards.setPursuitReward(packet.CopsDeployed, 'COP_CARS_DEPLOYED', vo);
    this.rewards.setPursuitReward(packet.CopsDisabled, 'COP_CARS_DISABLED', vo);
    this.rewards.setPursuitReward(packet.CopsRammed, 'COP_CARS_RAMMED', vo);
    this.rewards.setPursuitReward(packet.CostToState, 'COST_TO_STATE', vo);
    this.rewards.setPursuitReward(packet.EventDurationInMilliseconds, 'PURSUIT_LENGTH', vo);
    this.rewards.setPursuitReward(packet.Infractions, 'INFRACTIONS', vo);
    this.rewards.setPursuitReward(packet.RoadBlocksDodged, 'ROADBLOCKS_DODGED', vo);
    this.rewards.setPursuitReward(packet.SpikeStripsDodged, 'SPIKE_STRIPS_DODGED', vo);
    setTopSpeedReward(config, packet.TopSpeed, vo);
    await this.rewards.setSkillMultiplierReward(persona, vo, 'BOUNTY HUNTER');
    setMultiplierReward(config, vo);
    await this.rewards.setAmplifierReward(persona, vo);
  }
}
