// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import type { EventData } from '../database/schemas/event-data.js';
import type { PursuitArbitrationPacket } from '../xml/schema.generated.js';
import type { XmlInput } from '../xml/xml.js';
import { EventResultService } from './event-result.service.js';
import type { ClaimedResult } from './event-result.service.js';
import { RewardPursuitService } from './reward-pursuit.service.js';

const BUSTED = 266;

@Injectable()
export class EventResultPursuitService extends EventResultService<PursuitArbitrationPacket, 'PursuitEventResult'> {
  constructor(protected readonly rewards: RewardPursuitService) {
    super();
  }

  protected fillEventData(row: EventData, packet: PursuitArbitrationPacket): void {
    row.copsDeployed = packet.CopsDeployed;
    row.copsDisabled = packet.CopsDisabled;
    row.copsRammed = packet.CopsRammed;
    row.costToState = packet.CostToState;
    row.heat = packet.Heat;
    row.infractions = packet.Infractions;
    row.longestJumpDurationInMilliseconds = packet.LongestJumpDurationInMilliseconds;
    row.roadBlocksDodged = packet.RoadBlocksDodged;
    row.spikeStripsDodged = packet.SpikeStripsDodged;
    row.sumOfJumpsDurationInMilliseconds = packet.SumOfJumpsDurationInMilliseconds;
    row.topSpeed = packet.TopSpeed;
    // There is only one player, and the game sends rank 0. The row above keeps what the game sent.
    packet.Rank = 1;
  }

  protected async finish({ packet, base }: ClaimedResult<PursuitArbitrationPacket>): Promise<
    XmlInput<'PursuitEventResult'>
  > {
    return {
      ...base,
      ExitPath: 'ExitToFreeroam',
      Heat: heatAfter(packet),
      InviteLifetimeInMilliseconds: 0,
      LobbyInviteId: 0,
    };
  }

  protected override countsForAchievements(packet: PursuitArbitrationPacket): boolean {
    return packet.FinishReason !== BUSTED;
  }

  /** The heat stays on the car the driver drives. */
  protected override async afterAchievements({ personaId, packet }: ClaimedResult<PursuitArbitrationPacket>) {
    const car = await this.personas.getDefaultCarEntity(personaId);
    if (car) {
      await this.db.cars.updateOne({ _id: car._id }, { $set: { heat: heatAfter(packet) } });
    }
  }
}

function heatAfter(packet: PursuitArbitrationPacket): number {
  return packet.FinishReason === BUSTED ? 1 : packet.Heat;
}
