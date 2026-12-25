// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import type { Inventory } from '../database/schemas/inventory.js';
import type { Persona } from '../database/schemas/persona.js';
import type { Product } from '../database/schemas/product.js';

// What the rewards need of area B's InventoryService and ItemRewardService. These classes are only the injection
// tokens: the race module binds them to the two services.

export abstract class RewardInventory {
  abstract getInventory(persona: Persona): Promise<Inventory>;
  abstract canInventoryHold(inventory: Inventory, product: Product): boolean;
  /** quantity -1: the product's own count. */
  abstract addInventoryItem(inventory: Inventory, productId: string, quantity: number): Promise<unknown>;
  abstract addStackedInventoryItem(inventory: Inventory, productId: string, quantity: number): Promise<unknown>;
}

/**
 * build() gives an ItemRewardBase: with `cash` for money, with `product` (and `useCount`) for an item, with neither
 * for anything else.
 */
export abstract class RewardTables {
  abstract getGenerator(): {
    table(): { tableName(name: string): { weighted(weighted: boolean): { build(): Promise<object> } } };
  };
}
