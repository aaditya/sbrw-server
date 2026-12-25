// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Put } from '@nestjs/common';
import { PersonaService } from '../account/persona.service.js';
import type { TokenSession } from '../account/token-session.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { TextBody, Xml } from '../common/http.js';
import { Secured, Session } from '../common/secured.js';
import { unmarshal } from '../xml/xml.js';

@Controller('badges')
export class BadgesController {
  constructor(private readonly personas: PersonaService) {}

  @Put('set')
  @Secured()
  @Xml()
  async set(@Session() session: TokenSession, @TextBody() body: string): Promise<string> {
    if (session.activePersonaId === 0) {
      throw new EngineError(EngineErrorCode.FailedSessionSecurityPolicy, false);
    }
    await this.personas.updateBadges(session.activePersonaId, unmarshal('BadgeBundle', body));
    return '';
  }
}
