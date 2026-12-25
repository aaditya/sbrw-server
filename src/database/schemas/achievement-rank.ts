import { defineSchema, nullableNum, nullableText, numberId, requiredNum } from '../schema-options.js';

export interface AchievementRank {
  _id: number;
  achievementId: number;
  points: number | null;
  rank: number | null;
  rarity: number | null;
  thresholdValue: number | null;
  rewardDescription: string | null;
  rewardType: string | null;
  rewardVisualStyle: string | null;
}

export function isRare(rank: Pick<AchievementRank, 'rarity'>): boolean {
  return Math.fround(rank.rarity ?? 0) <= Math.fround(0.05);
}

export const achievementRankSchema = defineSchema<AchievementRank>(
  {
    _id: numberId,
    achievementId: requiredNum,
    points: nullableNum,
    rank: nullableNum,
    rarity: nullableNum,
    thresholdValue: nullableNum,
    rewardDescription: nullableText,
    rewardType: nullableText,
    rewardVisualStyle: nullableText,
  },
  [[{ achievementId: 1, rank: 1 }]],
);
