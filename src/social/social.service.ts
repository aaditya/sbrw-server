// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { Db } from '../database/db.service.js';

const MAX_DESCRIPTION_LENGTH = 255;

@Injectable()
export class SocialService {
  constructor(private readonly db: Db) {}

  async sendReport(
    personaId: number | null,
    abuserPersonaId: number | null,
    petitionType: number | null,
    description: string | null,
    customCarID: number | null,
    chatMinutes: number | null,
    hacksDetected: number | null,
  ): Promise<void> {
    await this.db.insert(this.db.reports, {
      personaId,
      abuserPersonaId,
      petitionType,
      // Cut by characters, not by code units, so that no pair is split.
      description: description === null ? null : Array.from(description).slice(0, MAX_DESCRIPTION_LENGTH).join(''),
      customCarID,
      chatMinutes,
      hacksdetected: hacksDetected,
    });
  }
}
