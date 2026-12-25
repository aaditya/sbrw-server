import { defineSchema, nullableBool, nullableNum, nullableText, numberId } from '../schema-options.js';

export interface Category {
  _id: number;
  id: number | null;
  catalogVersion: string | null;
  categories: string | null;
  displayName: string | null;
  icon: string | null;
  longDescription: string | null;
  name: string | null;
  shortDescription: string | null;
  webIcon: string | null;
  filterType: number | null;
  priority: number | null;
  showInNavigationPane: boolean | null;
  showPromoPage: boolean | null;
}

export const categorySchema = defineSchema<Category>({
  _id: numberId,
  id: nullableNum,
  catalogVersion: nullableText,
  categories: nullableText,
  displayName: nullableText,
  icon: nullableText,
  longDescription: nullableText,
  name: nullableText,
  shortDescription: nullableText,
  webIcon: nullableText,
  filterType: nullableNum,
  priority: nullableNum,
  showInNavigationPane: nullableBool,
  showPromoPage: nullableBool,
});
