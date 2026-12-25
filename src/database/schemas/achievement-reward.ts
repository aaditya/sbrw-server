import { defineSchema, nullableText, numberId, text } from '../schema-options.js';

export interface AchievementReward {
  _id: number;
  rewardScript: string;
  rewardDescription: string | null;
  internalRewardDescription: string | null;
}

export const achievementRewardSchema = defineSchema<AchievementReward>(
  { _id: numberId, rewardScript: text, rewardDescription: nullableText, internalRewardDescription: nullableText },
  [[{ internalRewardDescription: 1 }]],
);
