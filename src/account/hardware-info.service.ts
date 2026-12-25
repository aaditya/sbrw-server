// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Db, isDuplicateKey } from '../database/db.service.js';
import type { HardwareInfo as HardwareRow } from '../database/schemas/hardware-info.js';
import type { HardwareInfo } from '../xml/schema.generated.js';
import { marshal } from '../xml/xml.js';

@Injectable()
export class HardwareInfoService {
  constructor(private readonly db: Db) {}

  calcHardwareInfoHash(hardwareInfoXml: string): string {
    return hardwareInfoXml ? createHash('sha1').update(hardwareInfoXml).digest('hex') : 'empty';
  }

  /** userId is the session's: the UserID in the body is whatever the client likes. */
  async save(hardwareInfo: HardwareInfo, userId: number): Promise<HardwareRow> {
    // What changes from run to run does not tell machines apart.
    const xml = marshal('HardwareInfo', {
      ...hardwareInfo,
      availableMem: 0,
      cpuid1_0: 0,
      cpuid1_1: 0,
      cpuid1_2: 0,
      cpuid1_3: 0,
      userID: 0,
    });
    const hardwareHash = this.calcHardwareInfoHash(xml);
    const update = () =>
      this.db.hardwareInfo
        .findOneAndUpdate({ hardwareHash }, { $set: { userId } }, { returnDocument: 'after' })
        .lean<HardwareRow>()
        .exec();
    const known = await update();
    if (known) {
      return known;
    }
    try {
      return await this.db.insert(this.db.hardwareInfo, { hardwareInfo: xml, hardwareHash, userId });
    } catch (error) {
      // Another request stored the same machine in between.
      if (!isDuplicateKey(error)) {
        throw error;
      }
      return (await update())!;
    }
  }

  async isHardwareHashBanned(hardwareHash: string): Promise<boolean> {
    return (await this.db.hardwareInfo.exists({ hardwareHash, banned: true })) !== null;
  }
}
