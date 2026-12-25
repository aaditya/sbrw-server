import { bool, defineSchema, nullableNum, numberId, text } from '../schema-options.js';

export interface HardwareInfo {
  _id: number;
  hardwareInfo: string;
  hardwareHash: string;
  userId: number | null;
  banned: boolean;
}

export const hardwareInfoSchema = defineSchema<HardwareInfo>(
  { _id: numberId, hardwareInfo: text, hardwareHash: text, userId: nullableNum, banned: bool },
  [[{ hardwareHash: 1 }, { unique: true }], [{ userId: 1 }]],
);
