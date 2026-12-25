// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { Db } from '../database/db.service.js';
import type { OnlineUsers } from '../database/schemas/online-users.js';
import { AccountHooks } from './account-hooks.js';

@Injectable()
export class OnlineUsersService implements OnModuleInit {
  private lastRecorded: OnlineUsers | null = null;

  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly hooks: AccountHooks,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.insertOnlineStats();
    this.clock.setInterval(() => this.insertOnlineStats(), 60_000);
  }

  getOnlineUsersStats(): OnlineUsers | null {
    return this.lastRecorded;
  }

  async insertOnlineStats(): Promise<void> {
    const row = {
      _id: Math.floor(this.clock.now().getTime() / 1000),
      numberOfOnline: this.hooks.onlineUsers(),
      numberOfRegistered: await this.db.users.countDocuments(),
    };
    // A restart within one second finds the row already there.
    await this.db.onlineUsers.replaceOne({ _id: row._id }, row, { upsert: true });
    this.lastRecorded = row;
  }
}
