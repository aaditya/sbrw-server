import {
  bool,
  defineSchema,
  embedded,
  nullableDate,
  nullableNum,
  numberId,
  requiredNum,
  requiredText,
} from '../schema-options.js';

export type AchievementRankState = 'Locked' | 'InProgress' | 'Completed' | 'RewardWaiting';

export interface PersonaAchievement {
  _id: number;
  personaId: number;
  achievementId: number;
  canProgress: boolean;
  currentValue: number | null;
  ranks: { achievementRankId: number; state: AchievementRankState; achievedOn: Date | null }[];
}

const rank = embedded({
  achievementRankId: requiredNum,
  state: { ...requiredText, enum: ['Locked', 'InProgress', 'Completed', 'RewardWaiting'] },
  achievedOn: nullableDate,
});

export const personaAchievementSchema = defineSchema<PersonaAchievement>(
  {
    _id: numberId,
    personaId: requiredNum,
    achievementId: requiredNum,
    canProgress: bool,
    currentValue: nullableNum,
    ranks: [rank],
  },
  [[{ personaId: 1, achievementId: 1 }, { unique: true }], [{ 'ranks.achievementRankId': 1 }]],
);
