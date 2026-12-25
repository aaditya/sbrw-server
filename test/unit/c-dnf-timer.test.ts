// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { DnfTimerService } from '../../src/race/dnf-timer.service.js';
import type { XmppService } from '../../src/realtime/xmpp.service.js';
import { FakeClock } from '../support/fake-clock.js';

describe('DNF timer', () => {
  test("times the driver out when the event's DNF time has passed", async () => {
    const clock = new FakeClock();
    const sent: unknown[] = [];
    const xmpp = {
      sendToPersona: (personaId: number, typeName: string, value: unknown): boolean => {
        sent.push({ personaId, typeName, value });
        return true;
      },
    };

    new DnfTimerService(clock, xmpp as unknown as XmppService).scheduleDNF({ sessionId: 7, dnfTimerTime: 60000 }, 5);

    await clock.advance(59999);
    assert.deepEqual(sent, []);
    await clock.advance(1);
    assert.deepEqual(sent, [
      { personaId: 5, typeName: 'XMPP_ResponseTypeEventTimedOut', value: { EventTimedOut: { EventSessionId: 7 } } },
    ]);
  });
});
