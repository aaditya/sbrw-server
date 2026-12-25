// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { AppConfig } from '../config/config.js';
import { Db } from '../database/db.service.js';
import type { User } from '../database/schemas/user.js';

/** Three layers: the modding defaults, then the database, then .env. */
@Injectable()
export class ParameterService implements OnModuleInit {
  private values = new Map<string, string>();

  constructor(
    private readonly db: Db,
    private readonly config: AppConfig,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.loadParameters();
  }

  async loadParameters(): Promise<void> {
    const rows = await this.db.parameters.find().lean();
    const serverAddress = `http://${this.config.publicHost}:${this.config.port}`;
    const values = new Map([
      ['MODDING_ENABLED', 'true'],
      ['MODDING_SERVER_ID', 'sbrw-server'],
      ['MODDING_BASE_PATH', serverAddress],
      ['MODDING_FEATURES', ''],
    ]);
    for (const row of rows) {
      if (row.value !== null) {
        values.set(row._id, row.value);
      }
    }
    const { publicHost, xmppPort, freeroamPort, racePort, adminToken } = this.config;
    const fromEnv = {
      XMPP_IP: publicHost,
      UDP_FREEROAM_IP: publicHost,
      UDP_RACE_IP: publicHost,
      XMPP_PORT: String(xmppPort),
      UDP_FREEROAM_PORT: String(freeroamPort),
      UDP_RACE_PORT: String(racePort),
      SERVER_ADDRESS: serverAddress,
      // Presence is kept in memory, so it always works.
      ENABLE_REDIS: 'true',
    };
    for (const [name, value] of Object.entries(fromEnv)) {
      values.set(name, value);
    }
    for (const name of ['ADMIN_AUTH', 'ANNOUNCEMENT_AUTH']) {
      if (adminToken === null) {
        values.delete(name);
      } else {
        values.set(name, adminToken);
      }
    }
    this.values = values;
  }

  getCarLimit(user: User): number {
    return this.getIntParam(user.premium ? 'MAX_CAR_SLOTS_PREMIUM' : 'MAX_CAR_SLOTS_FREE', 200);
  }

  getMaxCash(user: User): number {
    return this.getIntParam(user.premium ? 'MAX_PLAYER_CASH_PREMIUM' : 'MAX_PLAYER_CASH_FREE', 9_999_999);
  }

  getMaxLevel(user: User): number {
    return this.getIntParam(user.premium ? 'MAX_PLAYER_LEVEL_PREMIUM' : 'MAX_PLAYER_LEVEL_FREE', 60);
  }

  getIntParam(name: string, defaultValue?: number): number {
    const value = this.values.get(name);
    if (defaultValue !== undefined && !value) {
      return defaultValue;
    }
    if (value === undefined || !/^[+-]?\d+$/.test(value)) {
      throw new Error(`Cannot find integer parameter: ${name}`);
    }
    return Number(value);
  }

  getFloatParam(name: string, defaultValue?: number): number {
    const value = this.values.get(name);
    if (defaultValue !== undefined && !value) {
      return Math.fround(defaultValue);
    }
    if (!value || Number.isNaN(Number(value))) {
      throw new Error(`Cannot find float parameter: ${name}`);
    }
    return Math.fround(Number(value));
  }

  getBoolParam(name: string): boolean {
    return this.values.get(name)?.toLowerCase() === 'true';
  }

  getStrParam(name: string): string | null;
  getStrParam(name: string, defaultValue: string): string;
  getStrParam(name: string, defaultValue?: string): string | null {
    const value = this.values.get(name);
    if (defaultValue !== undefined) {
      return value || defaultValue;
    }
    return value ?? null;
  }

  /** Split at ';' as Java's String.split does: empty items at the end are dropped. */
  getStrListParam(name: string): string[] {
    const items = this.values.get(name)?.split(';') ?? [];
    while (items.at(-1) === '') {
      items.pop();
    }
    return items;
  }
}
