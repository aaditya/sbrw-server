import { defineSchema, nullableNum, numberId, requiredNum } from '../schema-options.js';

export interface UsedPowerup {
  _id: number;
  personaId: number;
  eventSessionId: number | null;
  powerupHash: number | null;
}

export const usedPowerupSchema = defineSchema<UsedPowerup>(
  { _id: numberId, personaId: requiredNum, eventSessionId: nullableNum, powerupHash: nullableNum },
  [[{ eventSessionId: 1, personaId: 1 }], [{ personaId: 1 }], [{ powerupHash: 1 }]],
);
