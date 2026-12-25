import { defineSchema, text, textId } from '../schema-options.js';

export interface BasketDefinition {
  /** The productId. */
  _id: string;
  ownedCarTrans: string;
}

export const basketDefinitionSchema = defineSchema<BasketDefinition>({ _id: textId, ownedCarTrans: text });
