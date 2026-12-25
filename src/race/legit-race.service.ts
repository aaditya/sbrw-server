// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import type { Event } from '../database/schemas/event.js';
import type { EventData } from '../database/schemas/event-data.js';
import type { EventSession } from '../database/schemas/event-session.js';
import { SocialService } from '../social/social.service.js';
import type { ArbitrationPacket } from '../xml/schema.generated.js';
import type { EventMode } from './event-mode.js';

/** The fields of the pursuit and team escape packets that are looked at. */
type Packet = Pick<ArbitrationPacket, 'CarId' | 'HacksDetected' | 'FinishReason'> & {
  CopsDeployed?: number;
  CopsDisabled?: number;
  TopSpeed?: number;
  Infractions?: number;
};

/** A finish reason of a race that was not finished. */
const DID_NOT_FINISH = 8202;
const PETITION_TYPE = 3;

@Injectable()
export class LegitRaceService {
  constructor(private readonly social: SocialService) {}

  /** A result that is not legit earns nothing; a too short race and detected hacks are also reported. */
  async isLegit(
    personaId: number,
    mode: EventMode,
    packet: Packet,
    context: { session: Pick<EventSession, '_id'>; event: Pick<Event, '_id' | 'legitTime'> },
    eventData: Pick<EventData, 'serverTimeInMilliseconds'>,
  ): Promise<boolean> {
    const { session, event } = context;
    const time = eventData.serverTimeInMilliseconds;
    const where = `event ${event._id}; session ${session._id}`;
    if (time < event.legitTime) {
      const minimum = `below minimum of ${event.legitTime} on event ${event._id}`;
      await this.report(personaId, packet, `Abnormal event time: ${time} (${minimum}; session ${session._id})`);
      return false;
    }
    if (packet.HacksDetected !== 0) {
      await this.report(personaId, packet, `hacksDetected=${packet.HacksDetected} (${where})`);
      return false;
    }
    if (packet.FinishReason === DID_NOT_FINISH || (mode.name !== 'PURSUIT_MP' && mode.name !== 'PURSUIT_SP')) {
      return true;
    }
    if (packet.CopsDisabled! > packet.CopsDeployed!) {
      return false;
    }
    // A pursuit without any speed cannot have infractions.
    return mode.name === 'PURSUIT_MP' || packet.TopSpeed !== 0 || packet.Infractions === 0;
  }

  private report(personaId: number, packet: Packet, description: string): Promise<void> {
    return this.social.sendReport(0, personaId, PETITION_TYPE, description, packet.CarId, 0, packet.HacksDetected);
  }
}
