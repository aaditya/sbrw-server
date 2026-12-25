import { bool, defineSchema, nullableText, num, numberId } from '../schema-options.js';

export interface TreasureHunt {
  /** The personaId: never taken from nextId. */
  _id: number;
  coinsCollected: number;
  numCoins: number;
  seed: number;
  streak: number;
  isStreakBroken: boolean;
  isCompleted: boolean;
  /** 'YYYY-MM-DD' */
  thDate: string | null;
}

export const treasureHuntSchema = defineSchema<TreasureHunt>({
  _id: numberId,
  coinsCollected: num,
  numCoins: num,
  seed: num,
  streak: num,
  isStreakBroken: bool,
  isCompleted: bool,
  thDate: nullableText,
});
