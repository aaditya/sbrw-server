// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { XmppService } from '../realtime/xmpp.service.js';

@Injectable()
export class DnfTimerService {
  constructor(
    private readonly clock: Clock,
    private readonly xmpp: XmppService,
  ) {}

  scheduleDNF(session: { sessionId: number; dnfTimerTime: number }, personaId: number): void {
    const { sessionId, dnfTimerTime } = session;
    this.clock.setTimeout(() => {
      this.xmpp.sendToPersona(personaId, 'XMPP_ResponseTypeEventTimedOut', {
        EventTimedOut: { EventSessionId: sessionId },
      });
    }, dnfTimerTime);
  }
}
