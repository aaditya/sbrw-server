// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import type { EventData } from '../database/schemas/event-data.js';
import type { RouteArbitrationPacket } from '../xml/schema.generated.js';
import type { XmlInput } from '../xml/xml.js';
import { EventResultService } from './event-result.service.js';
import type { ClaimedResult } from './event-result.service.js';
import { RewardRouteService } from './reward-route.service.js';

@Injectable()
export class EventResultRouteService extends EventResultService<RouteArbitrationPacket, 'RouteEventResult'> {
  constructor(protected readonly rewards: RewardRouteService) {
    super();
  }

  protected fillEventData(row: EventData, packet: RouteArbitrationPacket): void {
    row.bestLapDurationInMilliseconds = packet.BestLapDurationInMilliseconds;
    row.fractionCompleted = packet.FractionCompleted;
    row.longestJumpDurationInMilliseconds = packet.LongestJumpDurationInMilliseconds;
    row.numberOfCollisions = packet.NumberOfCollisions;
    row.perfectStart = packet.PerfectStart;
    row.sumOfJumpsDurationInMilliseconds = packet.SumOfJumpsDurationInMilliseconds;
    row.topSpeed = packet.TopSpeed;
  }

  protected async finish(claimed: ClaimedResult<RouteArbitrationPacket>): Promise<XmlInput<'RouteEventResult'>> {
    const { context, personaId, packet, row, racers, base } = claimed;
    const EventSessionId = context.session._id;
    const Entrants = {
      RouteEntrantResult: racers.map((racer) => ({
        BestLapDurationInMilliseconds: racer.bestLapDurationInMilliseconds,
        EventDurationInMilliseconds: racer.eventDurationInMilliseconds,
        EventSessionId,
        FinishReason: racer.finishReason,
        PersonaId: racer.personaId!,
        Ranking: racer.rank,
        TopSpeed: racer.topSpeed,
      })),
    };
    const next = await this.raceAgain(context);
    this.sendToOthers(
      claimed,
      'XMPP_ResponseTypeRouteEntrantResult',
      {
        RouteEntrantResult: {
          BestLapDurationInMilliseconds: packet.BestLapDurationInMilliseconds,
          EventDurationInMilliseconds: packet.EventDurationInMilliseconds,
          EventSessionId,
          FinishReason: packet.FinishReason,
          PersonaId: personaId,
          Ranking: packet.Rank,
          TopSpeed: packet.TopSpeed,
        },
      },
      packet.FinishReason === 22 && row.rank === 1 && context.event.isDnfEnabled,
    );
    return { ...base, ...next, Entrants };
  }
}
