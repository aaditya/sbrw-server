import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { AppConfig } from '../config/config.js';
import { Clock } from './clock.js';
import { UserLock } from './user-lock.js';

@Module({})
export class CommonModule {
  static register(config: AppConfig, clock?: Clock): DynamicModule {
    return {
      module: CommonModule,
      global: true,
      providers: [
        { provide: AppConfig, useValue: config },
        clock ? { provide: Clock, useValue: clock } : Clock,
        UserLock,
      ],
      exports: [AppConfig, Clock, UserLock],
    };
  }
}
