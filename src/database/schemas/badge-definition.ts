import { defineSchema, nullableText, numberId } from '../schema-options.js';

export interface BadgeDefinition {
  _id: number;
  background: string | null;
  border: string | null;
  description: string | null;
  icon: string | null;
  name: string | null;
}

export const badgeDefinitionSchema = defineSchema<BadgeDefinition>({
  _id: numberId,
  background: nullableText,
  border: nullableText,
  description: nullableText,
  icon: nullableText,
  name: nullableText,
});
