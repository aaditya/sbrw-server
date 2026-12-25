import { Module } from '@nestjs/common';
import type { DynamicModule, Type } from '@nestjs/common';
import { AccountModule } from './account/account.module.js';
import type { Clock } from './common/clock.js';
import { CommonModule } from './common/common.module.js';
import type { AppConfig } from './config/config.js';
import { DatabaseModule } from './database/database.module.js';

@Module({})
export class AppModule {
  /** extra: modules of a test, or of an area not yet wired in here. */
  static register(config: AppConfig, extra: Type[] = [], options: { seed?: boolean; clock?: Clock } = {}): DynamicModule {
    return {
      module: AppModule,
      imports: [
        CommonModule.register(config, options.clock),
        DatabaseModule.register(config, options),
        AccountModule,
        ...extra,
      ],
    };
  }
}
