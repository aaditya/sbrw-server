import {
  bool,
  defineSchema,
  nullableDate,
  nullableNum,
  nullableText,
  numberId,
  requiredNum,
} from '../schema-options.js';

export interface Ban {
  _id: number;
  userId: number;
  bannedById: number | null;
  reason: string | null;
  started: Date | null;
  endsAt: Date | null;
  active: boolean;
}

export const banSchema = defineSchema<Ban>(
  {
    _id: numberId,
    userId: requiredNum,
    bannedById: nullableNum,
    reason: nullableText,
    started: nullableDate,
    endsAt: nullableDate,
    active: bool,
  },
  [[{ userId: 1, active: 1 }], [{ active: 1, endsAt: 1 }]],
);
