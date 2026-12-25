// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import type { EventData } from '../database/schemas/event-data.js';
import type { TeamEscapeArbitrationPacket } from '../xml/schema.generated.js';
import type { XmlInput } from '../xml/xml.js';
import { EventResultService } from './event-result.service.js';
import type { ClaimedResult } from './event-result.service.js';
import { RewardTeamEscapeService } from './reward-team-escape.service.js';

/** The finish reasons of a driver who got away, first of whom starts the others' countdown. */
const ESCAPED = [22, 518];

@Injectable()
export class EventResultTeamEscapeService extends EventResultService<
  TeamEscapeArbitrationPacket,
  'TeamEscapeEventResult'
> {
  constructor(protected readonly rewards: RewardTeamEscapeService) {
    super();
  }

  protected fillEventData(row: EventData, packet: TeamEscapeArbitrationPacket): void {
    row.bustedCount = packet.BustedCount;
    row.copsDeployed = packet.CopsDeployed;
    row.copsDisabled = packet.CopsDisabled;
    row.copsRammed = packet.CopsRammed;
    row.costToState = packet.CostToState;
    row.distanceToFinish = packet.DistanceToFinish;
    row.fractionCompleted = packet.FractionCompleted;
    row.infractions = packet.Infractions;
    row.longestJumpDurationInMilliseconds = packet.LongestJumpDurationInMilliseconds;
    row.numberOfCollisions = packet.NumberOfCollisions;
    row.perfectStart = packet.PerfectStart;
    row.roadBlocksDodged = packet.RoadBlocksDodged;
    row.spikeStripsDodged = packet.SpikeStripsDodged;
    row.sumOfJumpsDurationInMilliseconds = packet.SumOfJumpsDurationInMilliseconds;
    row.topSpeed = packet.TopSpeed;
  }

  protected async finish(claimed: ClaimedResult<TeamEscapeArbitrationPacket>): Promise<
    XmlInput<'TeamEscapeEventResult'>
  > {
    const { context, personaId, packet, row, racers, base } = claimed;
    const EventSessionId = context.session._id;
    const Entrants = {
      TeamEscapeEntrantResult: racers.map((racer) => ({
        DistanceToFinish: racer.distanceToFinish,
        EventDurationInMilliseconds: racer.eventDurationInMilliseconds,
        EventSessionId,
        FinishReason: racer.finishReason,
        FractionCompleted: racer.fractionCompleted,
        PersonaId: racer.personaId!,
        Ranking: racer.rank,
      })),
    };
    // Java leaves the rank and the distances out of the message.
    this.sendToOthers(
      claimed,
      'XMPP_ResponseTypeTeamEscapeEntrantResult',
      {
        TeamEscapeEntrantResult: {
          EventDurationInMilliseconds: packet.EventDurationInMilliseconds,
          EventSessionId,
          FinishReason: packet.FinishReason,
          PersonaId: personaId,
        },
      },
      ESCAPED.includes(packet.FinishReason) && row.rank === 1 && context.event.isDnfEnabled,
    );
    return { ...base, ...(await this.raceAgain(context)), Entrants };
  }

  protected override countsForAchievements(packet: TeamEscapeArbitrationPacket): boolean {
    return packet.BustedCount === 0;
  }
}
