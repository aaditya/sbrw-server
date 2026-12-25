import { bool, defineSchema, nullableNum, nullableText, num, numberId } from '../schema-options.js';

export interface VinylProduct {
  _id: number;
  bundleItems: string | null;
  categoryId: string | null;
  categoryName: string | null;
  currency: string | null;
  description: string | null;
  icon: string | null;
  longDescription: string | null;
  productId: string | null;
  productTitle: string | null;
  productType: string | null;
  secondaryIcon: string | null;
  visualStyle: string | null;
  webIcon: string | null;
  webLocation: string | null;
  entitlementTag: string | null;
  parentCategoryId: number | null;
  hash: number | null;
  durationMinute: number;
  level: number;
  minLevel: number;
  price: number;
  priority: number;
  useCount: number;
  enabled: boolean;
  premium: boolean;
}

export const vinylProductSchema = defineSchema<VinylProduct>(
  {
    _id: numberId,
    bundleItems: nullableText,
    categoryId: nullableText,
    categoryName: nullableText,
    currency: nullableText,
    description: nullableText,
    icon: nullableText,
    longDescription: nullableText,
    productId: nullableText,
    productTitle: nullableText,
    productType: nullableText,
    secondaryIcon: nullableText,
    visualStyle: nullableText,
    webIcon: nullableText,
    webLocation: nullableText,
    entitlementTag: nullableText,
    parentCategoryId: nullableNum,
    hash: nullableNum,
    durationMinute: num,
    level: num,
    minLevel: num,
    price: num,
    priority: num,
    useCount: num,
    enabled: bool,
    premium: bool,
  },
  [[{ productId: 1 }], [{ hash: 1 }], [{ parentCategoryId: 1, enabled: 1, minLevel: 1 }]],
);
