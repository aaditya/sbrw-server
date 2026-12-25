import { Schema } from 'mongoose';
import type { IndexDefinition, IndexOptions, SchemaDefinition } from 'mongoose';

const STRICT = { versionKey: false, id: false, minimize: false, strict: 'throw', strictQuery: 'throw' } as const;

export function defineSchema<T>(definition: SchemaDefinition, indexes: [IndexDefinition, IndexOptions?][] = []): Schema<T> {
  const schema = new Schema(definition, { ...STRICT, autoIndex: false });
  for (const [fields, options] of indexes) {
    schema.index(fields, options);
  }
  return schema as unknown as Schema<T>;
}

/** A row kept inside another document, without an id of its own. */
export function embedded(definition: SchemaDefinition): Schema {
  return new Schema(definition, { ...STRICT, _id: false });
}

// Java's defaults: 0, false and '' for what cannot be null, null for what can.
export const numberId = { type: Number, required: true } as const;
export const textId = { type: String, required: true } as const;
export const num = { type: Number, default: 0 } as const;
export const text = { type: String, default: '' } as const;
export const bool = { type: Boolean, default: false } as const;
export const nullableNum = { type: Number, default: null } as const;
export const nullableText = { type: String, default: null } as const;
export const nullableBool = { type: Boolean, default: null } as const;
export const nullableDate = { type: Date, default: null } as const;
export const requiredNum = { type: Number, required: true } as const;
export const requiredText = { type: String, required: true } as const;
export const requiredDate = { type: Date, required: true } as const;
