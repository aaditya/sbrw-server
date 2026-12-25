// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import type { EventData } from '../database/schemas/event-data.js';
import type { DragArbitrationPacket } from '../xml/schema.generated.js';
import type { XmlInput } from '../xml/xml.js';
import { EventResultService } from './event-result.service.js';
import type { ClaimedResult } from './event-result.service.js';
import { RewardDragService } from './reward-drag.service.js';

@Injectable()
export class EventResultDragService extends EventResultService<DragArbitrationPacket, 'DragEventResult'> {
  constructor(protected readonly rewards: RewardDragService) {
    super();
  }

  protected fillEventData(row: EventData, packet: DragArbitrationPacket): void {
    row.fractionCompleted = packet.FractionCompleted;
    row.longestJumpDurationInMilliseconds = packet.LongestJumpDurationInMilliseconds;
    row.numberOfCollisions = packet.NumberOfCollisions;
    row.perfectStart = packet.PerfectStart;
    row.sumOfJumpsDurationInMilliseconds = packet.SumOfJumpsDurationInMilliseconds;
    row.topSpeed = packet.TopSpeed;
  }

  protected async finish(claimed: ClaimedResult<DragArbitrationPacket>): Promise<XmlInput<'DragEventResult'>> {
    const { context, personaId, packet, row, racers, base } = claimed;
    const EventSessionId = context.session._id;
    const Entrants = {
      DragEntrantResult: racers.map((racer) => ({
        EventDurationInMilliseconds: racer.eventDurationInMilliseconds,
        EventSessionId,
        FinishReason: racer.finishReason,
        PersonaId: racer.personaId!,
        Ranking: racer.rank,
        TopSpeed: racer.topSpeed,
      })),
    };
    this.sendToOthers(
      claimed,
      'XMPP_ResponseTypeDragEntrantResult',
      {
        DragEntrantResult: {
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
    return { ...base, ...(await this.raceAgain(context)), Entrants };
  }
}
