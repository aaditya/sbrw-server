// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { Db } from '../database/db.service.js';
import type { UsedPowerup } from '../database/schemas/used-powerup.js';

@Injectable()
export class PowerupTrackingService {
  constructor(private readonly db: Db) {}

  /** A session that does not exist is recorded as none. */
  async createPowerupRecord(eventSessionId: number | null, personaId: number, powerupHash: number): Promise<void> {
    const known = eventSessionId !== null && (await this.db.eventSessions.exists({ _id: eventSessionId }));
    await this.db.insert<UsedPowerup>(this.db.usedPowerups, {
      personaId,
      powerupHash,
      eventSessionId: known ? eventSessionId : null,
    });
  }
}
