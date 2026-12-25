// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Post } from '@nestjs/common';
import { ParameterService } from '../account/parameter.service.js';
import { FormText, Html } from '../common/http.js';
import { safeEqual } from '../common/safe-equal.js';
import { XmppService } from '../realtime/xmpp.service.js';

@Controller()
export class SendAnnouncementController {
  constructor(
    private readonly parameters: ParameterService,
    private readonly xmpp: XmppService,
  ) {}

  @Post('SendAnnouncement')
  @Html()
  sendAnnouncement(
    @FormText('message') message: string | null,
    @FormText('announcementAuth') token: string | null,
  ): string {
    const expected = this.parameters.getStrParam('ANNOUNCEMENT_AUTH');
    if (expected === null) {
      return 'ERROR! no announcement token set in DB';
    }
    if (token === null || !safeEqual(token, expected)) {
      return 'ERROR! invalid admin token';
    }
    this.xmpp.sendChatAnnouncement(message ?? '');
    return 'SUCCESS! sent announcement';
  }
}
