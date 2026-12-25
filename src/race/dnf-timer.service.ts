// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import type { XmlInput } from '../xml/xml.js';

/** The part of area D's XmppService the timer needs; RaceModule binds it to that service. */
export abstract class DnfMessages {
  abstract sendToPersona(
    personaId: number,
    typeName: 'XMPP_ResponseTypeEventTimedOut',
    value: XmlInput<'XMPP_ResponseTypeEventTimedOut'>,
  ): boolean;
}

@Injectable()
export class DnfTimerService {
  constructor(
    private readonly clock: Clock,
    private readonly xmpp: DnfMessages,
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
