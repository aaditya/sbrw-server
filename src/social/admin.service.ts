// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { BanService } from '../account/ban.service.js';
import { TokenSessionService } from '../account/token-session.service.js';
import { Clock } from '../common/clock.js';
import { Db } from '../database/db.service.js';
import type { Persona } from '../database/schemas/persona.js';
import type { User } from '../database/schemas/user.js';
import { createSystemMessage } from '../realtime/xmpp-chat.js';
import { XmppService } from '../realtime/xmpp.service.js';
import { parseCommand } from './admin-command.js';

/** What makes the game client close. */
const KICK_MESSAGE = '<NewsArticleTrans><ExpiryTime><';

/** AdminBO: the chat commands of an admin, given in the report window. The caller checks that it is an admin. */
@Injectable()
export class AdminService {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly sessions: TokenSessionService,
    private readonly bans: BanService,
    private readonly xmpp: XmppService,
  ) {}

  async sendCommand(personaId: number, abuserPersonaId: number | null, command: string): Promise<void> {
    const { action, reason, timeEnd } = parseCommand(command, this.clock.now());
    const target = await this.db.personas.findById(abuserPersonaId).lean<Persona>();
    const user = target && (await this.db.users.findById(target.userId).lean<User>());
    if (!target || !user) {
      return;
    }
    switch (action) {
      case 'BAN': {
        if (await this.bans.isBanned(user)) {
          this.say('User is already banned!', personaId);
          return;
        }
        const admin = await this.db.personas.findById(personaId).lean<Persona>();
        await this.bans.banUser(user, admin, reason, timeEnd);
        await this.kick(user._id, target._id);
        this.say('Banned user!', personaId);
        return;
      }
      case 'KICK':
        await this.kick(user._id, target._id);
        this.say('Kicked user!', personaId);
        return;
      case 'UNBAN': {
        const ban = await this.bans.getUserBan(user);
        if (!ban) {
          this.say('User is not banned!', personaId);
          return;
        }
        await this.bans.expireBan(ban);
        this.say('Unbanned user!', personaId);
        return;
      }
    }
  }

  private async kick(userId: number, personaId: number): Promise<void> {
    const drivers = await this.db.personas.find({ userId }, { _id: 1 }).lean<Persona[]>();
    this.xmpp.send(KICK_MESSAGE, personaId);
    this.sessions.deleteByUserId(userId);
    // A client that ignores the message must not stay in the chat.
    for (const driver of drivers) {
      this.xmpp.removePersona(driver._id);
    }
  }

  private say(text: string, personaId: number): void {
    this.xmpp.send(createSystemMessage(text), personaId);
  }
}
