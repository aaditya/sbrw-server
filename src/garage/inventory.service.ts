// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { AccountHooks } from '../account/account-hooks.js';
import { DriverPersonaService } from '../account/driver-persona.service.js';
import { ParameterService } from '../account/parameter.service.js';
import { Clock } from '../common/clock.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { localDateTime } from '../common/time.js';
import { Db, isDuplicateKey } from '../database/db.service.js';
import type { InventoryItem } from '../database/schemas/inventory-item.js';
import type { Inventory } from '../database/schemas/inventory.js';
import type { Persona } from '../database/schemas/persona.js';
import type { Product } from '../database/schemas/product.js';
import type { XmlInput } from '../xml/xml.js';
import { ProductService } from './product.service.js';

/** The product types that take a slot, with the inventory's fields for them. */
const SLOTS = {
  PERFORMANCEPART: { capacity: 'performancePartsCapacity', used: 'performancePartsUsedSlotCount' },
  SKILLMODPART: { capacity: 'skillModPartsCapacity', used: 'skillModPartsUsedSlotCount' },
  VISUALPART: { capacity: 'visualPartsCapacity', used: 'visualPartsUsedSlotCount' },
} as const;

@Injectable()
export class InventoryService implements OnModuleInit, OnApplicationBootstrap {
  private readonly logger = new Logger('Inventory');

  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly parameters: ParameterService,
    private readonly hooks: AccountHooks,
    private readonly drivers: DriverPersonaService,
    private readonly products: ProductService,
  ) {}

  onModuleInit(): void {
    this.hooks.onPersonaCreated(async (persona) => {
      await this.createInventory(persona);
    });
  }

  onApplicationBootstrap(): void {
    this.clock.setInterval(() => this.deleteExpired(), 60_000);
  }

  /** Creates the inventory if the driver has none. */
  async getInventory(persona: Persona): Promise<Inventory> {
    return (await this.find(persona._id)) ?? this.createInventory(persona);
  }

  async createInventory(persona: Persona): Promise<Inventory> {
    let inventory: Inventory;
    try {
      inventory = await this.db.insert(this.db.inventories, {
        personaId: persona._id,
        performancePartsCapacity: this.parameters.getIntParam('STARTING_INVENTORY_PERF_SLOTS', 100),
        skillModPartsCapacity: this.parameters.getIntParam('STARTING_INVENTORY_SKILL_SLOTS', 100),
        visualPartsCapacity: this.parameters.getIntParam('STARTING_INVENTORY_VISUAL_SLOTS', 100),
      });
    } catch (error) {
      const other = isDuplicateKey(error) ? await this.find(persona._id) : null;
      if (other) {
        return other;
      }
      throw error;
    }
    await this.addStartingItems(inventory);
    return inventory;
  }

  async getClientInventory(inventory: Inventory): Promise<XmlInput<'InventoryTrans'>> {
    const items = await this.db.inventoryItems
      .find({ inventoryId: inventory._id })
      .sort({ _id: 1 })
      .lean<InventoryItem[]>();
    return {
      PerformancePartsCapacity: inventory.performancePartsCapacity,
      PerformancePartsUsedSlotCount: inventory.performancePartsUsedSlotCount,
      VisualPartsCapacity: inventory.visualPartsCapacity,
      VisualPartsUsedSlotCount: inventory.visualPartsUsedSlotCount,
      SkillModPartsCapacity: inventory.skillModPartsCapacity,
      SkillModPartsUsedSlotCount: inventory.skillModPartsUsedSlotCount,
      InventoryItems: { InventoryItemTrans: items.map((item) => this.convertItemToItemTrans(item)) },
    };
  }

  convertItemToItemTrans(item: InventoryItem): XmlInput<'InventoryItemTrans'> {
    const hash = item.hash ?? 0;
    return {
      EntitlementTag: item.entitlementTag,
      ...(item.expirationDate && { ExpirationDate: localDateTime(item.expirationDate) }),
      Hash: hash,
      InventoryId: item.inventoryId,
      ProductId: item.productId,
      RemainingUseCount: item.remainingUseCount,
      ResellPrice: item.resellPrice,
      Status: item.status,
      StringHash: `0x${(hash >>> 0).toString(16).toUpperCase().padStart(8, '0')}`,
      VirtualItemType: item.productType.toLowerCase(),
    };
  }

  /** Judges the row it is given; an add decides again on the stored one. */
  canInventoryHold(inventory: Inventory, product: Product): boolean {
    const slot = slotOf(product.productType);
    return !slot || inventory[slot.capacity] === 0 || inventory[slot.used] + 1 <= inventory[slot.capacity];
  }

  /** quantity -1: the product's own count. */
  async addInventoryItem(
    inventory: Inventory,
    productId: string,
    quantity = -1,
    expirationDate: Date | null = null,
    ignoreLimits = false,
  ): Promise<InventoryItem> {
    const product = await this.requireProduct(productId, quantity);
    const { durationMinute, entitlementTag, hash, productType } = product;
    const multiplier = this.parameters.getFloatParam('INVENTORY_ITEM_RESALE_MULTIPLIER', 1);
    await this.takeSlot(inventory, productType, ignoreLimits);
    try {
      return await this.db.insert(this.db.inventoryItems, {
        inventoryId: inventory._id,
        personaId: inventory.personaId,
        productId,
        status: 'ACTIVE',
        entitlementTag,
        hash,
        productType,
        expirationDate:
          expirationDate ??
          (durationMinute === 0 ? null : new Date(this.clock.now().getTime() + durationMinute * 60_000)),
        remainingUseCount: quantity === -1 ? product.useCount : quantity,
        // Java's Math.round of a float.
        resellPrice: Math.floor(Math.fround(product.resalePrice * multiplier) + 0.5),
      });
    } catch (error) {
      await this.changeSlots(inventory, productType, -1);
      throw error;
    }
  }

  /** Adds to the stack of the product's entitlement tag, or starts one. */
  async addStackedInventoryItem(
    inventory: Inventory,
    productId: string,
    quantity: number,
    ignoreLimits = false,
  ): Promise<InventoryItem> {
    const product = await this.requireProduct(productId, quantity);
    const count = quantity === -1 ? product.useCount : quantity;
    const stack = await this.db.inventoryItems
      .findOneAndUpdate(
        { inventoryId: inventory._id, entitlementTag: product.entitlementTag },
        { $inc: { remainingUseCount: count } },
        { sort: { _id: 1 }, returnDocument: 'after' },
      )
      .lean<InventoryItem>();
    return stack ?? this.addInventoryItem(inventory, productId, count, null, ignoreLimits);
  }

  /** Uses one up. A number is a product hash, a string an entitlement tag. */
  async decreaseItemCount(inventory: Inventory, item: number | string | InventoryItem): Promise<InventoryItem> {
    const row = typeof item === 'object' ? item : await this.requireItem(inventory, item);
    const left = await this.take(row, 1);
    if (!left) {
      throw new EngineError(EngineErrorCode.NoSuchEntitlementExists, true);
    }
    return left;
  }

  /** Removes without paying. */
  async takeItem(item: InventoryItem, quantity: number): Promise<void> {
    await this.take(item, quantity);
  }

  /** Undoes takeItem. item is the row as it was before, which is made again if taking emptied it. */
  async returnItem(item: InventoryItem, quantity: number): Promise<void> {
    const { matchedCount } = await this.db.inventoryItems.updateOne(
      { _id: item._id },
      { $inc: { remainingUseCount: quantity } },
    );
    if (matchedCount === 0) {
      await this.db.inventoryItems.create({ ...item, remainingUseCount: quantity });
      await this.changeSlots({ _id: item.inventoryId } as Inventory, item.productType, 1);
    }
  }

  /** The sale of a stack: all of it (-1) pays its resale price, a part of it pays nothing, as in Java. */
  async removeItem(personaId: number, entitlementTag: string, quantity = -1): Promise<void> {
    const item = await this.db.inventoryItems
      .findOne({ personaId, entitlementTag })
      .sort({ _id: 1 })
      .lean<InventoryItem>();
    if (!item) {
      throw new EngineError(EngineErrorCode.EntitlementNoSuchGroup, true);
    }
    if (quantity !== -1 && quantity !== item.remainingUseCount) {
      if (quantity < 1 || quantity > item.remainingUseCount) {
        throw new EngineError(EngineErrorCode.EntitlementInvalidCount, true);
      }
      await this.takeItem(item, quantity);
      return;
    }
    // Only the one who removes the row is paid.
    const sold = await this.db.inventoryItems.findOneAndDelete({ _id: item._id }).lean<InventoryItem>();
    if (!sold) {
      throw new EngineError(EngineErrorCode.EntitlementNoSuchGroup, true);
    }
    const inventory = { _id: sold.inventoryId } as Inventory;
    await this.changeSlots(inventory, sold.productType, -1);
    try {
      await this.drivers.creditCash(personaId, sold.resellPrice);
    } catch (error) {
      await this.db.inventoryItems.create(sold);
      await this.changeSlots(inventory, sold.productType, 1);
      throw error;
    }
  }

  private find(personaId: number): Promise<Inventory | null> {
    return this.db.inventories.findOne({ personaId }).lean<Inventory>().exec();
  }

  /** STARTING_INVENTORY_ITEMS: 'productId|count' pairs, separated by semicolons. */
  private async addStartingItems(inventory: Inventory): Promise<void> {
    const description = this.parameters.getStrParam('STARTING_INVENTORY_ITEMS')?.trim();
    if (!description) {
      return;
    }
    for (const entry of description.split(';').filter((part) => part !== '')) {
      const [productId, count, ...rest] = entry.split('|');
      if (!count || rest.length > 0 || !Number.isInteger(Number(count))) {
        throw new EngineError(EngineErrorCode.UnspecifiedError, true);
      }
      await this.addInventoryItem(inventory, productId!, Number(count));
    }
  }

  private async requireProduct(productId: string, quantity: number): Promise<Product> {
    const product = await this.products.findByProductId(productId);
    if (!product) {
      throw new EngineError(EngineErrorCode.NoSuchEntitlementExists, true);
    }
    if (quantity < -1) {
      throw new EngineError(EngineErrorCode.EntitlementInvalidCount, true);
    }
    return product;
  }

  private async requireItem(inventory: Inventory, key: number | string): Promise<InventoryItem> {
    const tag = typeof key === 'string' ? key : (await this.products.findByHash(key))?.entitlementTag;
    const item =
      tag === undefined
        ? null
        : await this.db.inventoryItems
            .findOne({ inventoryId: inventory._id, entitlementTag: tag })
            .sort({ _id: 1 })
            .lean<InventoryItem>();
    if (!item) {
      throw new EngineError(EngineErrorCode.NoSuchEntitlementExists, true);
    }
    return item;
  }

  /** The row as it is left, with its slot given back once it is empty. null: it was already gone. */
  private async take(item: InventoryItem, quantity: number): Promise<InventoryItem | null> {
    const left = await this.db.inventoryItems
      .findOneAndUpdate(
        { _id: item._id },
        { $inc: { remainingUseCount: -quantity } },
        { returnDocument: 'after' },
      )
      .lean<InventoryItem>();
    if (left && left.remainingUseCount <= 0) {
      try {
        // The count is asked for again: an add to the stack can have come in between.
        const empty = { _id: item._id, remainingUseCount: { $lte: 0 } };
        const { deletedCount } = await this.db.inventoryItems.deleteOne(empty);
        if (deletedCount > 0) {
          await this.changeSlots({ _id: left.inventoryId } as Inventory, left.productType, -1);
        }
      } catch (error) {
        await this.untake(left, quantity);
        throw error;
      }
    }
    return left;
  }

  /** Undoes the count-down of a take that failed later on. left is the row after it; its slot is still taken. */
  private async untake(left: InventoryItem, quantity: number): Promise<void> {
    try {
      const { matchedCount } = await this.db.inventoryItems.updateOne(
        { _id: left._id },
        { $inc: { remainingUseCount: quantity } },
      );
      if (matchedCount === 0) {
        await this.db.inventoryItems.create({ ...left, remainingUseCount: left.remainingUseCount + quantity });
      }
    } catch (error) {
      const name = error instanceof Error ? error.name : 'unknown error';
      this.logger.error(`Could not return ${quantity} of item ${left._id} to driver ${left.personaId}: ${name}`);
    }
  }

  /** One conditional update, so that two adds cannot share the last slot. */
  private async takeSlot(inventory: Inventory, productType: string, ignoreLimits: boolean): Promise<void> {
    const slot = slotOf(productType);
    if (!slot) {
      return;
    }
    const room = {
      $expr: { $or: [{ $eq: [`$${slot.capacity}`, 0] }, { $lt: [`$${slot.used}`, `$${slot.capacity}`] }] },
    };
    const { matchedCount } = await this.db.inventories.updateOne(
      { _id: inventory._id, ...(!ignoreLimits && room) },
      { $inc: { [slot.used]: 1 } },
    );
    if (matchedCount === 0) {
      throw new EngineError(EngineErrorCode.NotEnoughSpace, true);
    }
    inventory[slot.used] += 1;
  }

  private async changeSlots(inventory: Inventory, productType: string, delta: number): Promise<void> {
    const slot = slotOf(productType);
    if (slot) {
      await this.db.inventories.updateOne({ _id: inventory._id }, { $inc: { [slot.used]: delta } });
    }
  }

  /** As Java, without giving slots back. */
  private async deleteExpired(): Promise<void> {
    const { deletedCount } = await this.db.inventoryItems.deleteMany({ expirationDate: { $lte: this.clock.now() } });
    if (deletedCount > 0) {
      this.logger.log(`Removed ${deletedCount} expired items`);
    }
  }
}

function slotOf(productType: string): (typeof SLOTS)[keyof typeof SLOTS] | undefined {
  return SLOTS[productType.toUpperCase() as keyof typeof SLOTS];
}
