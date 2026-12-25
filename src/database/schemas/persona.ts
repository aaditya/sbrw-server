import {
  defineSchema,
  nullableDate,
  nullableText,
  num,
  numberId,
  requiredNum,
  requiredText,
} from '../schema-options.js';

export interface Persona {
  _id: number;
  userId: number;
  name: string;
  boost: number;
  cash: number;
  iconIndex: number;
  level: number;
  percentToLevel: number;
  rating: number;
  rep: number;
  repAtCurrentLevel: number;
  score: number;
  curCarIndex: number;
  motto: string | null;
  created: Date | null;
  firstLogin: Date | null;
  lastLogin: Date | null;
}

export const personaSchema = defineSchema<Persona>(
  {
    _id: numberId,
    userId: requiredNum,
    name: requiredText,
    boost: num,
    cash: num,
    iconIndex: num,
    level: num,
    percentToLevel: num,
    rating: num,
    rep: num,
    repAtCurrentLevel: num,
    score: num,
    curCarIndex: num,
    motto: nullableText,
    created: nullableDate,
    firstLogin: nullableDate,
    lastLogin: nullableDate,
  },
  [[{ name: 1 }, { unique: true }], [{ userId: 1 }]],
);
