import { bool, defineSchema, nullableDate, nullableText, num, numberId, requiredText } from '../schema-options.js';

export interface User {
  _id: number;
  email: string;
  password: string;
  hwid: string | null;
  gameHardwareHash: string | null;
  ipAddress: string | null;
  premium: boolean;
  isAdmin: boolean;
  isLocked: boolean;
  created: Date | null;
  lastLogin: Date | null;
  selectedPersonaIndex: number;
}

export const userSchema = defineSchema<User>(
  {
    _id: numberId,
    email: requiredText,
    password: requiredText,
    hwid: nullableText,
    gameHardwareHash: nullableText,
    ipAddress: nullableText,
    premium: bool,
    isAdmin: bool,
    isLocked: bool,
    created: nullableDate,
    lastLogin: nullableDate,
    selectedPersonaIndex: num,
  },
  [[{ email: 1 }, { unique: true }], [{ ipAddress: 1 }]],
);
