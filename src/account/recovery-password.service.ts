// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { Db } from '../database/db.service.js';
import type { User } from '../database/schemas/user.js';
import { AccountHooks } from './account-hooks.js';
import { escapeHtml } from './html.js';
import { LoginLimitService } from './login-limit.service.js';
import { Mailer } from './mailer.js';
import { ParameterService } from './parameter.service.js';
import { PasswordService } from './password.js';
import { TokenSessionService } from './token-session.service.js';

const HOUR = 3_600_000;
const ALREADY_SENT =
  'ERROR: Recovery password link already sent, please check your spam mail box or try again in 1 hour.';
const EXPIRED = 'ERROR: randomKey expired';

/** Java's RecoveryPasswordBO: every answer is the text of the page. */
@Injectable()
export class RecoveryPasswordService {
  /** Users whose mail is on its way, so that many requests at once send one. */
  private readonly mailing = new Set<number>();

  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly parameters: ParameterService,
    private readonly passwords: PasswordService,
    private readonly sessions: TokenSessionService,
    private readonly mailer: Mailer,
    private readonly hooks: AccountHooks,
    private readonly limits: LoginLimitService,
  ) {}

  async forgotPassword(email: string): Promise<string> {
    const user = await this.db.users.findOne({ email: email.toLowerCase() }).lean<User>();
    if (!user) {
      return 'ERROR: Invalid email!';
    }
    if (this.mailing.has(user._id)) {
      return ALREADY_SENT;
    }
    this.mailing.add(user._id);
    try {
      return await this.createRecoveryPassword(user);
    } finally {
      this.mailing.delete(user._id);
    }
  }

  async resetPassword(password: string, randomKey: string): Promise<string> {
    const row = await this.db.recoveryPasswords.findOne({ randomKey }).lean();
    if (!row) {
      return 'ERROR: invalid randomKey!';
    }
    const now = this.clock.now();
    if (row.isClose || now > row.expirationDate) {
      return EXPIRED;
    }
    // The launcher sends the SHA-1 of the password, so that is what is stored hashed.
    const hash = await this.passwords.hash(createHash('sha1').update(password).digest('hex'));
    // One conditional update: a key works once, also when used twice at the same moment.
    const claim = await this.db.recoveryPasswords.updateOne(
      { _id: row._id, isClose: false, expirationDate: { $gte: now } },
      { $set: { isClose: true } },
    );
    if (claim.modifiedCount === 0) {
      return EXPIRED;
    }
    const user = await this.db.users
      .findOneAndUpdate({ _id: row.userId }, { $set: { password: hash } }, { projection: { email: 1, ipAddress: 1 } })
      .lean<User>();
    if (user) {
      this.limits.clear(user.email, user.ipAddress);
    }
    this.sessions.deleteByUserId(row.userId);
    const drivers = await this.db.personas.find({ userId: row.userId }, { _id: 1 }).lean();
    for (const driver of drivers) {
      await this.hooks.passwordReset(driver._id);
    }
    return 'Password changed!';
  }

  private async createRecoveryPassword(user: User): Promise<string> {
    const now = this.clock.now();
    const open = { userId: user._id, isClose: false, expirationDate: { $gt: now } };
    if (await this.db.recoveryPasswords.exists(open)) {
      return ALREADY_SENT;
    }
    const randomKey = randomBytes(32).toString('hex');
    if (!(await this.mailer.send(user.email, 'Recovery Password Email', this.mailText(randomKey)))) {
      return "ERROR: Can't send email!";
    }
    await this.db.insert(this.db.recoveryPasswords, {
      userId: user._id,
      randomKey,
      expirationDate: new Date(now.getTime() + HOUR),
      isClose: false,
    });
    return `Link to reset password sent to: [${escapeHtml(user.email)}]`;
  }

  private mailText(randomKey: string): string {
    const page =
      this.parameters.getStrParam('SERVER_ADDRESS') +
      this.parameters.getStrParam('SERVER_PASSWORD_RESET_PATH', '/password');
    return (
      'Dear user,\n\n' +
      'Someone requested to recover forgotten password in our soapbox race world server.\n\n' +
      "If wasn't you, just ignore this email.\n\n" +
      'You can click this link to reset your password:\n\n' +
      `${page}?randomKey=${randomKey}` +
      '\n\nThanks for playing!\n\n' +
      '\n\nSBRW Team.\n'
    );
  }
}
