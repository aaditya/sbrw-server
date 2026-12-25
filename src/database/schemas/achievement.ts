import { defineSchema, nullableBool, nullableText, numberId, requiredNum } from '../schema-options.js';

export interface Achievement {
  _id: number;
  badgeDefinitionId: number;
  name: string | null;
  category: string | null;
  progressText: string | null;
  updateTrigger: string | null;
  updateValue: string | null;
  statConversion: 'None' | 'FromMetersToDistance' | 'FromMillisecondsToMinutes' | null;
  visible: boolean | null;
  autoUpdate: boolean | null;
  shouldOverwriteProgress: boolean | null;
}

export const achievementSchema = defineSchema<Achievement>(
  {
    _id: numberId,
    badgeDefinitionId: requiredNum,
    name: nullableText,
    category: nullableText,
    progressText: nullableText,
    updateTrigger: nullableText,
    updateValue: nullableText,
    statConversion: { ...nullableText, enum: ['None', 'FromMetersToDistance', 'FromMillisecondsToMinutes', null] },
    visible: nullableBool,
    autoUpdate: nullableBool,
    shouldOverwriteProgress: nullableBool,
  },
  [[{ name: 1 }], [{ category: 1 }], [{ badgeDefinitionId: 1 }, { unique: true }]],
);
