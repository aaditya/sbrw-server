// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Get } from '@nestjs/common';
import { Xml } from '../common/http.js';
import { Secured } from '../common/secured.js';
import type { XmlInput } from '../xml/xml.js';
import { ParameterService } from './parameter.service.js';
import { SessionService } from './session.service.js';

@Controller('Session')
export class SessionController {
  constructor(
    private readonly sessions: SessionService,
    private readonly parameters: ParameterService,
  ) {}

  @Get('GetChatInfo')
  @Secured()
  @Xml('ChatServer')
  async getChatInfo(): Promise<XmlInput<'ChatServer'>> {
    return {
      ip: this.parameters.getStrParam('XMPP_IP') ?? undefined,
      port: this.parameters.getIntParam('XMPP_PORT'),
      prefix: 'sbrw',
      Rooms: await this.sessions.getAllChatRoom(),
    };
  }
}
