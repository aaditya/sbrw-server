import { defineSchema, numberId, requiredNum } from '../schema-options.js';

export interface PersonaBadge {
  _id: number;
  personaId: number;
  badgeDefinitionId: number;
  slot: number;
}

export const personaBadgeSchema = defineSchema<PersonaBadge>(
  { _id: numberId, personaId: requiredNum, badgeDefinitionId: requiredNum, slot: requiredNum },
  [[{ personaId: 1, slot: 1 }, { unique: true }]],
);
