// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Get, Post } from '@nestjs/common';
import { Xml, XmlBody } from '../common/http.js';
import { Secured, Session } from '../common/secured.js';
import { Db } from '../database/db.service.js';
import type { HardwareInfo } from '../xml/schema.generated.js';
import { HardwareInfoService } from './hardware-info.service.js';
import { TokenSessionService } from './token-session.service.js';
import type { TokenSession } from './token-session.js';

const GAME_CPUS = new Set(['GenuineIntel', 'AuthenticAMD']);

/** Java also answers any PUT here with nothing; the unmatched route does that. */
@Controller('Reporting')
@Secured()
export class ReportingController {
  constructor(
    private readonly db: Db,
    private readonly hardware: HardwareInfoService,
    private readonly sessions: TokenSessionService,
  ) {}

  @Post('SendHardwareInfo')
  @Xml()
  async sendHardwareInfo(
    @Session() session: TokenSession,
    @XmlBody('HardwareInfo') hardwareInfo: HardwareInfo,
  ): Promise<string> {
    if (hardwareInfo.cpuid0 === undefined) {
      throw new Error('Hardware info without cpuid0');
    }
    if (GAME_CPUS.has(hardwareInfo.cpuid0)) {
      const row = await this.hardware.save(hardwareInfo, session.userId);
      await this.db.users.updateOne({ _id: session.userId }, { $set: { gameHardwareHash: row.hardwareHash } });
    } else {
      this.sessions.deleteByUserId(session.userId);
    }
    return '';
  }

  @Post('SendUserSettings')
  @Xml()
  sendUserSettings(): string {
    return '';
  }

  @Get('SendMultiplayerConnect')
  @Xml()
  sendMultiplayerConnect(): string {
    return '';
  }

  @Get('SendClientPingTime')
  @Xml()
  sendClientPingTime(): string {
    return '';
  }

  @Get('LoginAnnouncementClicked')
  @Xml()
  loginAnnouncementClicked(): string {
    return '';
  }
}
