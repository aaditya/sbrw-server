import { bool, defineSchema, num, numberId, requiredDate, text } from '../schema-options.js';

export interface RecoveryPassword {
  _id: number;
  userId: number;
  randomKey: string;
  expirationDate: Date;
  isClose: boolean;
}

export const recoveryPasswordSchema = defineSchema<RecoveryPassword>(
  { _id: numberId, userId: num, randomKey: text, expirationDate: requiredDate, isClose: bool },
  [[{ userId: 1 }], [{ randomKey: 1 }, { unique: true }]],
);
