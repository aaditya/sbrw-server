// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { Db } from '../database/db.service.js';
import type { Ban } from '../database/schemas/ban.js';
import type { Persona } from '../database/schemas/persona.js';
import type { User } from '../database/schemas/user.js';

@Injectable()
export class BanService implements OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.clock.setInterval(() => this.checkExpiredBans(), 60_000);
  }

  async checkExpiredBans(): Promise<void> {
    const ended = { $ne: null, $lte: this.clock.now() };
    const expired = await this.db.bans.find({ active: true, endsAt: ended }).lean<Ban[]>();
    for (const ban of expired) {
      await this.expireBan(ban);
    }
  }

  getUserBan(user: User): Promise<Ban | null> {
    const running = [{ endsAt: null }, { endsAt: { $gt: this.clock.now() } }];
    return this.db.bans.findOne({ userId: user._id, active: true, $or: running }).lean<Ban>().exec();
  }

  async isBanned(user: User): Promise<boolean> {
    return (await this.getUserBan(user)) !== null;
  }

  async unbanUser(user: User): Promise<void> {
    const ban = await this.getUserBan(user);
    if (ban) {
      await this.expireBan(ban);
    }
  }

  async banUser(user: User, adminPersona: Persona | null, reason: string | null, endsAt: Date | null): Promise<void> {
    await this.db.insert(this.db.bans, {
      userId: user._id,
      bannedById: adminPersona?._id ?? null,
      reason,
      started: this.clock.now(),
      endsAt,
      active: true,
    });
    await this.db.hardwareInfo.updateOne({ userId: user._id }, { $set: { banned: true } });
  }

  async expireBan(ban: Ban): Promise<void> {
    const user = await this.db.users.findById(ban.userId, { gameHardwareHash: 1 }).lean();
    if (user?.gameHardwareHash) {
      await this.db.hardwareInfo.updateOne({ hardwareHash: user.gameHardwareHash }, { $set: { banned: false } });
    }
    await this.db.bans.updateOne({ _id: ban._id }, { $set: { active: false } });
  }
}
