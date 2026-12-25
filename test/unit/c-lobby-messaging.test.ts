// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import type { XmppService } from '../../src/realtime/xmpp.service.js';
import type { Event } from '../../src/database/schemas/event.js';
import { LobbyMessagingService } from '../../src/race/lobby-messaging.service.js';

interface Sent {
  personaId: number;
  typeName: string;
  value: unknown;
}

let sent: Sent[];
let messaging: LobbyMessagingService;

const lobby = { id: 9, event: { _id: 3 } as Event, isPrivate: true, personaId: 1 };

beforeEach(() => {
  sent = [];
  const xmpp = {
    sendToPersona: (personaId: number, typeName: string, value: unknown): boolean => {
      sent.push({ personaId, typeName, value });
      return true;
    },
  };
  messaging = new LobbyMessagingService(xmpp as unknown as XmppService);
});

describe('lobby messages', () => {
  test("the creator's own invitation names only the event and the lobby", () => {
    messaging.sendLobbyInvitation(lobby, 1, 10000);

    assert.deepEqual(sent, [
      {
        personaId: 1,
        typeName: 'XMPP_ResponseTypeLobbyInvite',
        value: { LobbyInvite: { EventId: 3, LobbyInviteId: 9 } },
      },
    ]);
  });

  test('anyone else also learns who invites them, for how long, and whether it is private', () => {
    messaging.sendLobbyInvitation(lobby, 2, 60000);

    assert.deepEqual(sent[0]?.value, {
      LobbyInvite: {
        EventId: 3,
        LobbyInviteId: 9,
        InvitedByPersonaId: 1,
        InviteLifetimeInMilliseconds: 60000,
        IsPrivate: true,
      },
    });
  });

  test('tells a driver that another one joined or left', () => {
    messaging.sendJoinMessage(lobby, { personaId: 2, level: 12 }, 1);
    messaging.sendLeaveMessage(lobby, 2, 1);

    assert.deepEqual(sent, [
      {
        personaId: 1,
        typeName: 'XMPP_ResponseTypeEntrantAdded',
        value: { LobbyEntrantAdded: { Heat: 1, Level: 12, PersonaId: 2, LobbyId: 9 } },
      },
      {
        personaId: 1,
        typeName: 'XMPP_ResponseTypeEntrantRemoved',
        value: { LobbyEntrantRemoved: { LobbyId: 9, PersonaId: 2 } },
      },
    ]);
  });

  test('refuses to tell a driver that they joined themselves', () => {
    assert.throws(() => messaging.sendJoinMessage(lobby, { personaId: 2, level: 12 }, 2), Error);
    assert.deepEqual(sent, []);
  });

  test('each racer gets the launch with the tickets of the others, in a message of their own', () => {
    const entrants = [1, 2, 3].map((PersonaId) => ({ PersonaId }));
    const tickets = [1, 2, 3].map((PersonaId) => ({ PersonaId, SessionKey: 'key' }));

    messaging.sendRelay({ LobbyId: 9, Entrants: { LobbyEntrantInfo: entrants } }, tickets);

    assert.deepEqual(
      sent.map((message) => message.personaId),
      [1, 2, 3],
    );
    assert.deepEqual(sent[1], {
      personaId: 2,
      typeName: 'XMPP_ResponseTypeLobbyLaunched',
      value: {
        LobbyLaunched: {
          LobbyId: 9,
          Entrants: { LobbyEntrantInfo: entrants },
          CryptoTickets: { P2PCryptoTicket: [tickets[0], tickets[2]] },
        },
      },
    });
    assert.equal(new Set(sent.map((message) => message.value)).size, 3);
  });
});
