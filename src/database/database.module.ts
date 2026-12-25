import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import mongoose from 'mongoose';
import type { AppConfig } from '../config/config.js';
import { Db } from './db.service.js';

@Module({})
export class DatabaseModule {
  static register(config: AppConfig, options: { seed?: (db: Db) => Promise<void> } = {}): DynamicModule {
    return {
      module: DatabaseModule,
      global: true,
      providers: [
        {
          provide: Db,
          // Whatever injects Db is built after the indexes, the seed and the counters.
          useFactory: async (): Promise<Db> => {
            const connection = await mongoose.createConnection(config.mongoUri).asPromise();
            const db = new Db(connection);
            await db.prepare(options.seed);
            return db;
          },
        },
      ],
      exports: [Db],
    };
  }
}
