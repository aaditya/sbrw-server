// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Db } from '../database/db.service.js';
import type { InviteTicket } from '../database/schemas/invite-ticket.js';

/** Java's InviteTicketBO. */
@Injectable()
export class InviteTicketService {
  constructor(private readonly db: Db) {}

  /** A Discord name keeps its ticket. */
  async createTicket(discordName: string | null): Promise<InviteTicket> {
    if (discordName !== null) {
      const known = await this.db.inviteTickets.findOne({ discordName }).lean<InviteTicket>();
      if (known) {
        return known;
      }
    }
    // Java takes the clock; a ticket must not be guessable.
    const ticket = `SBRW-${randomBytes(8).toString('hex')}`;
    return this.db.insert(this.db.inviteTickets, { ticket, discordName });
  }
}
