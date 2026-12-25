import { defineSchema, embedded, num, numberId, text } from '../schema-options.js';

export interface CardPack {
  _id: number;
  entitlementTag: string;
  items: { id: number; script: string }[];
}

export const cardPackSchema = defineSchema<CardPack>(
  { _id: numberId, entitlementTag: text, items: [embedded({ id: num, script: text })] },
  [[{ entitlementTag: 1 }]],
);
