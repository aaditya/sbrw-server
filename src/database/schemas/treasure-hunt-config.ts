import { defineSchema, nullableNum, num, numberId } from '../schema-options.js';

export interface TreasureHuntConfig {
  _id: number;
  streak: number;
  rewardTableId: number | null;
  baseRep: number | null;
  baseCash: number | null;
  repMultiplier: number | null;
  cashMultiplier: number | null;
}

export const treasureHuntConfigSchema = defineSchema<TreasureHuntConfig>(
  {
    _id: numberId,
    streak: num,
    rewardTableId: nullableNum,
    baseRep: nullableNum,
    baseCash: nullableNum,
    repMultiplier: nullableNum,
    cashMultiplier: nullableNum,
  },
  [[{ streak: -1 }]],
);
