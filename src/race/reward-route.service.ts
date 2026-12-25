// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import type { EventReward } from '../database/schemas/event-reward.js';
import type { Persona } from '../database/schemas/persona.js';
import type { RouteArbitrationPacket } from '../xml/schema.generated.js';
import { RewardEventService } from './reward-event.service.js';
import { setMultiplierReward, setPerfectStartReward, setRankReward, setTopSpeedReward } from './reward-math.js';
import type { RewardVO } from './reward-vo.js';

@Injectable()
export class RewardRouteService extends RewardEventService<RouteArbitrationPacket> {
  protected async addParts(
    persona: Persona,
    config: EventReward,
    packet: RouteArbitrationPacket,
    vo: RewardVO,
  ): Promise<void> {
    setRankReward(config, packet.Rank, vo);
    setPerfectStartReward(config, packet.PerfectStart, vo);
    setTopSpeedReward(config, packet.TopSpeed, vo);
    await this.rewards.setSkillMultiplierReward(persona, vo, 'SOCIALITE');
    setMultiplierReward(config, vo);
    await this.rewards.setAmplifierReward(persona, vo);
  }
}
