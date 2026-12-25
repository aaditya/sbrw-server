// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable, Logger } from '@nestjs/common';
import { DriverPersonaService } from '../account/driver-persona.service.js';
import { ScriptingService } from '../achievements/scripting.service.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { Db } from '../database/db.service.js';
import type { Inventory } from '../database/schemas/inventory.js';
import type { Persona } from '../database/schemas/persona.js';
import type { XmlInput } from '../xml/xml.js';
import { CarGrantService } from './car-grant.service.js';
import { InventoryService } from './inventory.service.js';
import { RewardBuilder, RewardGenerator } from './item-reward.generator.js';
import {
  ItemRewardBase,
  ItemRewardCash,
  ItemRewardMulti,
  ItemRewardProduct,
  ItemRewardQuantityProduct,
} from './item-reward.js';
import type { RewardedItemsContainer } from './item-reward.js';
import { entity2Trans } from './owned-car-converter.js';
import { ProductService } from './product.service.js';

/** The hash of a cash reward in an answer. */
export const CASH_REWARD_HASH = -429893590;

@Injectable()
export class ItemRewardService {
  private readonly logger = new Logger('ItemReward');

  constructor(
    private readonly db: Db,
    private readonly scripting: ScriptingService,
    private readonly products: ProductService,
    private readonly inventory: InventoryService,
    private readonly carGrants: CarGrantService,
    private readonly drivers: DriverPersonaService,
  ) {}

  getGenerator(): RewardGenerator {
    return new RewardGenerator({ db: this.db, products: this.products, roll: (script) => this.scriptToItem(script) });
  }

  /** Draws what the script gives and checks that all of it can be granted. Writes nothing. */
  async rollRewards(persona: Persona, script: string): Promise<ItemRewardBase> {
    try {
      const reward = await this.scriptToItem(script);
      await this.assertGrantable(persona, reward);
      return reward;
    } catch (error) {
      // Errors of a script come from another realm, so instanceof Error does not see them.
      this.logger.error(`Failed to generate rewards with script: ${script}`, (error as Error | undefined)?.stack);
      throw new EngineError(EngineErrorCode.LuckyDrawCouldNotDrawProduct, true);
    }
  }

  async grantRewards(persona: Persona, reward: ItemRewardBase): Promise<RewardedItemsContainer> {
    const container: RewardedItemsContainer = { cashRewardList: [], inventoryItemList: [], carRewardList: [] };
    await this.grant(persona, await this.inventory.getInventory(persona), reward, container);
    return container;
  }

  async getRewards(persona: Persona, script: string): Promise<RewardedItemsContainer> {
    return this.grantRewards(persona, await this.rollRewards(persona, script));
  }

  /** Adds to the lists the result already has: cash first, then items, then cars. */
  convertRewards(rewarded: RewardedItemsContainer, result: XmlInput<'CommerceResultTrans'>): void {
    const commerceItems = ((result.CommerceItems ??= {}).CommerceItemTrans ??= []);
    const inventoryItems = ((result.InventoryItems ??= {}).InventoryItemTrans ??= []);
    const cars = ((result.PurchasedCars ??= {}).OwnedCarTrans ??= []);
    for (const { cash } of rewarded.cashRewardList) {
      commerceItems.push({ Title: `LB_CASH,${cash}`, Hash: CASH_REWARD_HASH });
    }
    for (const { inventoryItemEntity, productEntity, useCount } of rewarded.inventoryItemList) {
      const title = productEntity.productTitle ?? '';
      commerceItems.push({ Hash: productEntity.hash ?? 0, Title: useCount === -1 ? title : `${title} x${useCount}` });
      inventoryItems.push(this.inventory.convertItemToItemTrans(inventoryItemEntity));
    }
    for (const { carEntity, productEntity } of rewarded.carRewardList) {
      cars.push(entity2Trans(carEntity));
      commerceItems.push({ Hash: productEntity.hash ?? 0, Title: productEntity.productTitle ?? undefined });
    }
  }

  private async scriptToItem(script: string): Promise<ItemRewardBase> {
    // Awaited, so that a script may also end in build().
    const value: unknown = await this.scripting.eval(script, { generator: this.getGenerator() });
    if (value instanceof ItemRewardBase) {
      return value;
    }
    if (value instanceof RewardBuilder) {
      return value.build();
    }
    throw new Error(`Invalid script return: ${String(value)}`);
  }

  private async assertGrantable(persona: Persona, reward: ItemRewardBase): Promise<void> {
    if (reward instanceof ItemRewardMulti) {
      for (const part of reward.rewards) {
        await this.assertGrantable(persona, part);
      }
      return;
    }
    if (reward instanceof ItemRewardProduct && reward.product.productType.toLowerCase() === 'presetcar') {
      await this.carGrants.assertCarGrantable(reward.product, persona._id);
    }
  }

  private async grant(
    persona: Persona,
    inventory: Inventory,
    reward: ItemRewardBase,
    container: RewardedItemsContainer,
  ): Promise<void> {
    if (reward instanceof ItemRewardCash) {
      persona.cash = await this.drivers.creditCash(persona._id, reward.cash);
      container.cashRewardList.push(reward);
      return;
    }
    if (reward instanceof ItemRewardMulti) {
      for (const part of reward.rewards) {
        await this.grant(persona, inventory, part, container);
      }
      return;
    }
    const useCount = reward instanceof ItemRewardQuantityProduct ? reward.useCount : -1;
    for (const product of reward.getProducts()) {
      const { productId } = product;
      switch (product.productType.toLowerCase()) {
        case 'presetcar':
          container.carRewardList.push({
            carEntity: await this.carGrants.addCar(product, persona),
            productEntity: product,
          });
          break;
        case 'performancepart':
        case 'skillmodpart':
        case 'visualpart':
          container.inventoryItemList.push({
            inventoryItemEntity: await this.inventory.addInventoryItem(inventory, productId, useCount, null, true),
            productEntity: product,
            useCount,
          });
          break;
        case 'powerup':
          container.inventoryItemList.push({
            inventoryItemEntity: await this.inventory.addStackedInventoryItem(inventory, productId, useCount, true),
            productEntity: product,
            useCount,
          });
          break;
      }
    }
  }
}
