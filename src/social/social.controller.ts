// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Post } from '@nestjs/common';
import type { TokenSession } from '../account/token-session.js';
import { QueryInt, QueryText, Xml } from '../common/http.js';
import { Secured, Session } from '../common/secured.js';
import { AdminService } from './admin.service.js';
import { SocialService } from './social.service.js';

@Controller('Social')
export class SocialController {
  constructor(
    private readonly social: SocialService,
    private readonly admin: AdminService,
  ) {}

  /** The reporter is the session's driver; the personaId the client sends is not believed. */
  @Post('petition')
  @Secured()
  @Xml()
  async petition(
    @Session() session: TokenSession,
    @QueryInt('abuserPersonaId') abuserPersonaId: number | null,
    @QueryInt('petitionType') petitionType: number | null,
    @QueryText('description') description: string | null,
    @QueryInt('customCarID') customCarID: number | null,
    @QueryInt('chatMinutes') chatMinutes: number | null,
  ): Promise<string> {
    if (session.user.isAdmin && description?.startsWith('/')) {
      await this.admin.sendCommand(session.activePersonaId, abuserPersonaId, description);
    } else {
      await this.social.sendReport(
        session.activePersonaId,
        abuserPersonaId,
        petitionType,
        description,
        customCarID,
        chatMinutes,
        0,
      );
    }
    return '';
  }
}
