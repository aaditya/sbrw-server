// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import type { Car } from '../database/schemas/car.js';
import type { InventoryItem } from '../database/schemas/inventory-item.js';
import type { Product } from '../database/schemas/product.js';

/** What a reward script has drawn, before anything is granted. */
export abstract class ItemRewardBase {
  abstract getProducts(): Product[];
}

export class ItemRewardCash extends ItemRewardBase {
  constructor(readonly cash: number) {
    super();
  }

  getProducts(): Product[] {
    throw new Error('A cash reward has no products');
  }
}

export class ItemRewardProduct extends ItemRewardBase {
  constructor(readonly product: Product) {
    super();
  }

  getProducts(): Product[] {
    return [this.product];
  }
}

export class ItemRewardQuantityProduct extends ItemRewardProduct {
  /** -1: the product's own count. */
  constructor(
    product: Product,
    readonly useCount = -1,
  ) {
    super(product);
  }
}

export class ItemRewardMulti extends ItemRewardBase {
  constructor(readonly rewards: ItemRewardBase[]) {
    super();
  }

  getProducts(): Product[] {
    return this.rewards.flatMap((reward) => reward.getProducts());
  }
}

/** What was granted, in the order it was granted. */
export interface RewardedItemsContainer {
  cashRewardList: ItemRewardCash[];
  inventoryItemList: { inventoryItemEntity: InventoryItem; productEntity: Product; useCount: number }[];
  carRewardList: { carEntity: Car; productEntity: Product }[];
}
