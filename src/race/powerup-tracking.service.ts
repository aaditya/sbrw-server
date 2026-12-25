// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { Db } from '../database/db.service.js';

/** PowerupTrackingBO: who used which powerup, and in which race. */
@Injectable()
export class PowerupTrackingService {
  constructor(private readonly db: Db) {}

  /** eventSessionId null: used outside a race. */
  async createPowerupRecord(eventSessionId: number | null, personaId: number, powerupHash: number): Promise<void> {
    await this.db.insert(this.db.usedPowerups, { eventSessionId, personaId, powerupHash });
  }
}
