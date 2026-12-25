import { defineSchema, num, numberId } from '../schema-options.js';

export interface LevelRep {
  /** The level. */
  _id: number;
  expPoint: number;
}

export const levelRepSchema = defineSchema<LevelRep>({ _id: numberId, expPoint: num });
