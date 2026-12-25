// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { Db } from '../database/db.service.js';
import type { User } from '../database/schemas/user.js';
import type { LoginStatusVO } from '../xml/schema.generated.js';
import { BanService } from './ban.service.js';
import { HardwareInfoService } from './hardware-info.service.js';
import { PasswordService } from './password.js';
import { TokenSessionService } from './token-session.service.js';

const LOCKED = 'Account locked. Contact an administrator.';
const BANNED_HARDWARE = 'Your computer is banned from this server.';
const FULL_DATE = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeStyle: 'full' });

const refused = (more: Partial<LoginStatusVO>): LoginStatusVO => ({ UserId: 0, LoginToken: '', ...more });

/** Java's TokenSessionBO.login. */
@Injectable()
export class LoginService {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly passwords: PasswordService,
    private readonly bans: BanService,
    private readonly hardware: HardwareInfoService,
    private readonly sessions: TokenSessionService,
  ) {}

  /** A refusal has UserId 0. */
  async login(email: string, password: string, ip: string): Promise<LoginStatusVO> {
    if (email && password) {
      // Before the read: a password reset from here on makes what was read worthless.
      const since = this.sessions.revocationMark();
      const user = await this.db.users.findOne({ email: email.toLowerCase() }).lean<User>();
      if ((await this.passwords.verify(password, user?.password ?? null)) && user) {
        return this.startSession(user, ip, since);
      }
    }
    return refused({ Description: 'LOGIN ERROR' });
  }

  /** For a user whose password is proven. */
  async startSession(user: User, ip: string, since?: number): Promise<LoginStatusVO> {
    const unrevoked = this.sessions.watchRevocations(user._id, since);
    if (user.isLocked) {
      return refused({ Description: LOCKED });
    }
    if (user.gameHardwareHash && (await this.hardware.isHardwareHashBanned(user.gameHardwareHash))) {
      return refused({ Ban: { Reason: BANNED_HARDWARE } });
    }
    const ban = await this.bans.getUserBan(user);
    if (ban) {
      const expires = ban.endsAt ? FULL_DATE.format(ban.endsAt) : undefined;
      return refused({ Ban: { Reason: ban.reason ?? undefined, Expires: expires } });
    }
    const lastLogin = this.clock.now();
    await this.db.users.updateOne({ _id: user._id }, { $set: { lastLogin } });
    const token = await this.sessions.createToken({ ...user, lastLogin }, ip, unrevoked);
    return { UserId: user._id, LoginToken: token, Description: '' };
  }
}
