// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { XmppService } from '../realtime/xmpp.service.js';
import type { XmlInput } from '../xml/xml.js';

/** What a message says about a lobby. */
export interface LobbyHeader {
  readonly id: number;
  readonly event: { readonly _id: number };
  readonly isPrivate: boolean;
  /** Who opened it. */
  readonly personaId: number;
}

/** LobbyMessagingBO: what the drivers of a lobby are told over chat. */
@Injectable()
export class LobbyMessagingService {
  constructor(private readonly xmpp: XmppService) {}

  sendJoinMessage(lobby: LobbyHeader, source: { personaId: number; level: number }, recipientPersonaId: number): void {
    if (source.personaId === recipientPersonaId) {
      throw new Error('Source and recipient personas cannot be the same!');
    }
    this.xmpp.sendToPersona(recipientPersonaId, 'XMPP_ResponseTypeEntrantAdded', {
      LobbyEntrantAdded: { Heat: 1, Level: source.level, PersonaId: source.personaId, LobbyId: lobby.id },
    });
  }

  sendLeaveMessage(lobby: LobbyHeader, sourcePersonaId: number, recipientPersonaId: number): void {
    this.xmpp.sendToPersona(recipientPersonaId, 'XMPP_ResponseTypeEntrantRemoved', {
      LobbyEntrantRemoved: { LobbyId: lobby.id, PersonaId: sourcePersonaId },
    });
  }

  /** The creator's own invitation names only the event and the lobby. */
  sendLobbyInvitation(lobby: LobbyHeader, recipientPersonaId: number, inviteLifetime: number): void {
    const invitation = { EventId: lobby.event._id, LobbyInviteId: lobby.id };
    const fromSomeoneElse = {
      InvitedByPersonaId: lobby.personaId,
      InviteLifetimeInMilliseconds: inviteLifetime,
      IsPrivate: lobby.isPrivate,
    };
    this.xmpp.sendToPersona(recipientPersonaId, 'XMPP_ResponseTypeLobbyInvite', {
      LobbyInvite: recipientPersonaId === lobby.personaId ? invitation : { ...invitation, ...fromSomeoneElse },
    });
  }

  /** Every entrant gets the launch with the tickets of the others only. */
  sendRelay(
    launched: XmlInput<'XMPP_LobbyLaunchedType'>,
    tickets: XmlInput<'XMPP_P2PCryptoTicketType'>[],
  ): void {
    for (const entrant of launched.Entrants?.LobbyEntrantInfo ?? []) {
      const personaId = entrant.PersonaId!;
      const others = tickets.filter((ticket) => ticket.PersonaId !== personaId);
      this.xmpp.sendToPersona(personaId, 'XMPP_ResponseTypeLobbyLaunched', {
        LobbyLaunched: { ...launched, CryptoTickets: { P2PCryptoTicket: others } },
      });
    }
  }
}
