import { defineSchema, nullableNum, nullableText, numberId, text } from '../schema-options.js';

export interface Amplifier {
  _id: number;
  /** Java's productEntity. */
  productId: string;
  ampType: string | null;
  cashMultiplier: number | null;
  repMultiplier: number | null;
}

export const amplifierSchema = defineSchema<Amplifier>(
  { _id: numberId, productId: text, ampType: nullableText, cashMultiplier: nullableNum, repMultiplier: nullableNum },
  [[{ productId: 1 }, { unique: true }]],
);
