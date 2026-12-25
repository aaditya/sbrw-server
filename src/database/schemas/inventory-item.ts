import {
  defineSchema,
  nullableDate,
  nullableNum,
  num,
  numberId,
  requiredNum,
  requiredText,
  text,
} from '../schema-options.js';

export interface InventoryItem {
  _id: number;
  inventoryId: number;
  personaId: number;
  productId: string;
  status: string;
  /** This and the next two are copied from the product, because Java joins on them. */
  entitlementTag: string;
  hash: number | null;
  productType: string;
  expirationDate: Date | null;
  remainingUseCount: number;
  resellPrice: number;
}

export const inventoryItemSchema = defineSchema<InventoryItem>(
  {
    _id: numberId,
    inventoryId: requiredNum,
    personaId: requiredNum,
    productId: requiredText,
    status: requiredText,
    entitlementTag: text,
    hash: nullableNum,
    productType: text,
    expirationDate: nullableDate,
    remainingUseCount: num,
    resellPrice: num,
  },
  [
    [{ personaId: 1, entitlementTag: 1 }],
    [{ personaId: 1, hash: 1 }],
    [{ personaId: 1, productType: 1 }],
    [{ inventoryId: 1, entitlementTag: 1 }],
    [{ expirationDate: 1 }, { sparse: true }],
  ],
);
