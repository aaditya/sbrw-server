import { defineSchema, nullableText, textId } from '../schema-options.js';

export interface Parameter {
  /** The name. */
  _id: string;
  value: string | null;
}

export const parameterSchema = defineSchema<Parameter>({ _id: textId, value: nullableText });
