// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Post } from '@nestjs/common';
import { FormText, Html } from '../common/http.js';
import { safeEqual } from '../common/safe-equal.js';
import { escapeHtml } from './html.js';
import { InviteTicketService } from './invite-ticket.service.js';
import { LoginAnnouncementService } from './login-announcement.service.js';
import { ParameterService } from './parameter.service.js';

const NO_TOKEN = 'ERROR! no admin token set in DB';
const WRONG_TOKEN = 'ERROR! invalid admin token';

/** The token of all three is ADMIN_TOKEN of .env. */
@Controller()
export class AdminController {
  constructor(
    private readonly parameters: ParameterService,
    private readonly tickets: InviteTicketService,
    private readonly announcements: LoginAnnouncementService,
  ) {}

  @Post('CreateTicket')
  @Html()
  async createTicket(
    @FormText('discordName') discordName: string | null,
    @FormText('ticketAuth') token: string | null,
  ): Promise<string> {
    if (!this.isAdmin(token)) {
      return `${WRONG_TOKEN}!`;
    }
    const { discordName: name, ticket } = await this.tickets.createTicket(discordName);
    return `Discord Name: [${escapeHtml(String(name))}] with ticket: <strong>${escapeHtml(String(ticket))}</strong>`;
  }

  @Post('ReloadParameters')
  @Html()
  async reloadParameters(@FormText('adminAuth') token: string | null): Promise<string> {
    if (this.parameters.getStrParam('ADMIN_AUTH') === null) {
      return NO_TOKEN;
    }
    if (!this.isAdmin(token)) {
      return WRONG_TOKEN;
    }
    await this.parameters.loadParameters();
    return 'SUCCESS! reloaded parameters';
  }

  @Post('ReloadLoginAnnouncements')
  @Html()
  reloadLoginAnnouncements(@FormText('adminAuth') token: string | null): string {
    if (this.parameters.getStrParam('ADMIN_AUTH') === null) {
      return NO_TOKEN;
    }
    if (!this.isAdmin(token)) {
      return WRONG_TOKEN;
    }
    this.announcements.resetCachedAnnouncements();
    return 'SUCCESS! cleared login announcements cache';
  }

  private isAdmin(token: string | null): boolean {
    const expected = this.parameters.getStrParam('ADMIN_AUTH');
    return expected !== null && token !== null && safeEqual(token, expected);
  }
}
