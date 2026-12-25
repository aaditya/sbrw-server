import { defineSchema, nullableNum, nullableText, numberId } from '../schema-options.js';

export interface Report {
  _id: number;
  personaId: number | null;
  abuserPersonaId: number | null;
  petitionType: number | null;
  customCarID: number | null;
  chatMinutes: number | null;
  hacksdetected: number | null;
  description: string | null;
}

export const reportSchema = defineSchema<Report>({
  _id: numberId,
  personaId: nullableNum,
  abuserPersonaId: nullableNum,
  petitionType: nullableNum,
  customCarID: nullableNum,
  chatMinutes: nullableNum,
  hacksdetected: nullableNum,
  description: nullableText,
});
