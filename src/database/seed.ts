import { readFileSync } from 'node:fs';
import type { Db } from './db.service.js';

/** The files of seed/, each named like its property on Db. */
export const SEED_FILES = [
  'achievements',
  'achievementRanks',
  'achievementRewards',
  'amplifiers',
  'badgeDefinitions',
  'basketDefinitions',
  'carClasses',
  'cardPacks',
  'categories',
  'chatRooms',
  'events',
  'eventRewards',
  'levelReps',
  'parameters',
  'products',
  'rewardTables',
  'treasureHuntConfigs',
  'vinylProducts',
] as const;

type SeedFile = (typeof SEED_FILES)[number];

export function readSeed(name: SeedFile): Record<string, unknown>[] {
  // From dist/src/database to the project's seed/.
  return JSON.parse(readFileSync(new URL(`../../../seed/${name}.json`, import.meta.url), 'utf8'));
}

/**
 * Loads every file that has not been loaded before. A start cut off in the middle goes on where it
 * stopped, and a row the operator deleted later does not come back.
 */
export async function seedDatabase(db: Db): Promise<void> {
  const meta = db.connection.db!.collection<{ _id: string; done: string[] }>('meta');
  const done = new Set((await meta.findOne({ _id: 'seed' }))?.done);
  for (const name of SEED_FILES) {
    if (done.has(name)) {
      continue;
    }
    try {
      await db[name].collection.insertMany(readSeed(name) as never[], { ordered: false });
    } catch (error) {
      if (!onlyDuplicates(error)) {
        throw error;
      }
    }
    await meta.updateOne({ _id: 'seed' }, { $addToSet: { done: name } }, { upsert: true });
  }
}

function onlyDuplicates(error: unknown): boolean {
  const { writeErrors } = error as { writeErrors?: { code: number }[] };
  return writeErrors !== undefined && [writeErrors].flat().every((writeError) => writeError.code === 11000);
}
