import {
  bool,
  defineSchema,
  nullableNum,
  nullableText,
  num,
  numberId,
  requiredText,
} from '../schema-options.js';

export interface Product {
  _id: number;
  productId: string;
  productType: string;
  currency: string;
  icon: string;
  entitlementTag: string;
  parentProductId: number | null;
  categoryId: string | null;
  categoryName: string | null;
  description: string | null;
  longDescription: string | null;
  productTitle: string | null;
  secondaryIcon: string | null;
  visualStyle: string | null;
  webIcon: string | null;
  webLocation: string | null;
  subType: string | null;
  brand: string | null;
  durationMinute: number;
  level: number;
  minLevel: number;
  price: number;
  resalePrice: number;
  priority: number;
  useCount: number;
  hash: number | null;
  topSpeed: number | null;
  accel: number | null;
  handling: number | null;
  skillValue: number | null;
  rarity: number | null;
  dropWeight: number | null;
  enabled: boolean;
  premium: boolean;
  isDropable: boolean;
}

export const productSchema = defineSchema<Product>(
  {
    _id: numberId,
    productId: requiredText,
    productType: requiredText,
    currency: requiredText,
    // Required, but 55 products of the seed have ''. Mongoose's own `required` refuses an empty string.
    icon: {
      type: String,
      required: function (this: Product) {
        return this.icon === null || this.icon === undefined;
      },
    },
    entitlementTag: requiredText,
    parentProductId: nullableNum,
    categoryId: nullableText,
    categoryName: nullableText,
    description: nullableText,
    longDescription: nullableText,
    productTitle: nullableText,
    secondaryIcon: nullableText,
    visualStyle: nullableText,
    webIcon: nullableText,
    webLocation: nullableText,
    subType: nullableText,
    brand: nullableText,
    durationMinute: num,
    level: num,
    minLevel: num,
    price: num,
    resalePrice: num,
    priority: num,
    useCount: num,
    hash: nullableNum,
    topSpeed: nullableNum,
    accel: nullableNum,
    handling: nullableNum,
    skillValue: nullableNum,
    rarity: nullableNum,
    dropWeight: nullableNum,
    enabled: bool,
    premium: bool,
    isDropable: bool,
  },
  [
    [{ productId: 1 }, { unique: true }],
    [{ entitlementTag: 1 }],
    [{ hash: 1 }],
    [{ parentProductId: 1 }],
    [{ categoryName: 1, productType: 1, enabled: 1, minLevel: 1 }],
    [{ productType: 1, enabled: 1 }],
    [{ subType: 1, rarity: 1 }],
  ],
);
