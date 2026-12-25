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

/** 400 km/h. */
const MS_PER_KM = 9_000;

/** The server time a paid result needs on an event that has no legitTime. trackLength is in km. */
export function minimumRaceTimeMs(mode: EventMode, trackLength: number): number {
  if (mode.name === 'PURSUIT_SP') {
    return 30_000;
  }
  if (trackLength > 0) {
    return Math.max(10_000, Math.round(trackLength * MS_PER_KM));
  }
  switch (mode.name) {
    case 'DRAG':
      return 10_000;
    case 'PURSUIT_MP':
      return 30_000;
    default:
      return 45_000;
  }
}

@Injectable()
export class LegitRaceService {
  constructor(private readonly social: SocialService) {}

  /**
   * A result that is not legit earns nothing; a too short race and detected hacks are also reported. paid: whether the
   * finish reason is one that earns a reward.
   */
  async isLegit(
    personaId: number,
    mode: EventMode,
    packet: Packet,
    context: { session: Pick<EventSession, '_id'>; event: Pick<Event, '_id' | 'legitTime' | 'trackLength'> },
    eventData: Pick<EventData, 'serverTimeInMilliseconds'>,
    paid: boolean,
  ): Promise<boolean> {
    const { session, event } = context;
    const time = eventData.serverTimeInMilliseconds;
    const where = `event ${event._id}; session ${session._id}`;
    // A time set on the event holds for every result, as in Java. Without one, only what would be paid is held to one.
    const computed = paid ? minimumRaceTimeMs(mode, event.trackLength) : 0;
    const required = event.legitTime > 0 ? event.legitTime : computed;
    if (time < required) {
      const minimum = `below minimum of ${required} on event ${event._id}`;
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
