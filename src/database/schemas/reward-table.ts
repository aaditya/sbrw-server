import { defineSchema, embedded, nullableNum, num, numberId, text } from '../schema-options.js';

export interface RewardTable {
  _id: number;
  name: string;
  items: { id: number; script: string; dropWeight: number | null }[];
}

export const rewardTableSchema = defineSchema<RewardTable>(
  { _id: numberId, name: text, items: [embedded({ id: num, script: text, dropWeight: nullableNum })] },
  [[{ name: 1 }, { unique: true }]],
);
