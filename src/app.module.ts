import { Module } from '@nestjs/common';
import type { DynamicModule, Type } from '@nestjs/common';
import { AccountModule } from './account/account.module.js';
import { AchievementsModule } from './achievements/achievements.module.js';
import type { Clock } from './common/clock.js';
import { CommonModule } from './common/common.module.js';
import type { AppConfig } from './config/config.js';
import { DatabaseModule } from './database/database.module.js';
import { GarageModule } from './garage/garage.module.js';
import { RaceModule } from './race/race.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { SocialModule } from './social/social.module.js';

/** Everything besides account: garage, achievements, social, race, and the chat and race servers. */
const AREAS = [GarageModule, AchievementsModule, SocialModule, RaceModule, RealtimeModule];

@Module({})
export class AppModule {
  /** areas: false leaves account alone with extra, the modules a test wants. */
  static register(
    config: AppConfig,
    extra: Type[] = [],
    options: { seed?: boolean; clock?: Clock; areas?: boolean } = {},
  ): DynamicModule {
    return {
      module: AppModule,
      imports: [
        CommonModule.register(config, options.clock),
        DatabaseModule.register(config, options),
        AccountModule,
        ...(options.areas === false ? [] : AREAS),
        ...extra,
      ],
    };
  }
}
