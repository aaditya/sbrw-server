import { defineSchema, nullableNum, nullableText, num, text, textId } from '../schema-options.js';

export interface CarClasses {
  /** The store name. */
  _id: string;
  productId: string | null;
  hash: number | null;
  fullName: string;
  manufactor: string;
  model: string;
  tsStock: number;
  tsVar1: number;
  tsVar2: number;
  tsVar3: number;
  acStock: number;
  acVar1: number;
  acVar2: number;
  acVar3: number;
  haStock: number;
  haVar1: number;
  haVar2: number;
  haVar3: number;
}

export const carClassesSchema = defineSchema<CarClasses>(
  {
    _id: textId,
    productId: nullableText,
    hash: nullableNum,
    fullName: text,
    manufactor: text,
    model: text,
    tsStock: num,
    tsVar1: num,
    tsVar2: num,
    tsVar3: num,
    acStock: num,
    acVar1: num,
    acVar2: num,
    acVar3: num,
    haStock: num,
    haVar1: num,
    haVar2: num,
    haVar3: num,
  },
  [[{ hash: 1 }], [{ productId: 1 }]],
);
