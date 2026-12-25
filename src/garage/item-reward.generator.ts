// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import type { Db } from '../database/db.service.js';
import type { CardPack } from '../database/schemas/card-pack.js';
import type { RewardTable } from '../database/schemas/reward-table.js';
import { ItemRewardCash, ItemRewardMulti, ItemRewardProduct, ItemRewardQuantityProduct } from './item-reward.js';
import type { ItemRewardBase } from './item-reward.js';
import { pickWeighted } from './pick-weighted.js';
import type { ProductService } from './product.service.js';

/** What the builders need to look things up. */
export interface RewardSources {
  db: Db;
  products: ProductService;
  /** Runs the script of a card pack or table item. */
  roll(script: string): Promise<ItemRewardBase>;
}

/**
 * Scripts are synchronous and the database is not, so a script only describes a reward. build() looks it up, and
 * of several choices only the one drawn is built.
 */
export abstract class RewardBuilder {
  abstract build(): Promise<ItemRewardBase>;
}

export class CashRewardBuilder extends RewardBuilder {
  private cash = 0;

  amount(cash: number): this {
    this.cash = Math.trunc(cash);
    return this;
  }

  async build(): Promise<ItemRewardCash> {
    return new ItemRewardCash(this.cash);
  }
}

export class ProductSelectionBuilder extends RewardBuilder {
  private isWeighted = false;
  private tag: string | null = null;
  private categoryName: string | null = null;
  private productType: string | null = null;
  private productSubType: string | null = null;
  private rarity: number | null = null;
  private useCount = -1;

  constructor(private readonly products: ProductService) {
    super();
  }

  category(category: string): this {
    this.categoryName = category;
    return this;
  }

  weighted(weighted: boolean): this {
    this.isWeighted = weighted;
    return this;
  }

  type(type: string): this {
    this.productType = type;
    return this;
  }

  subType(subType: string): this {
    this.productSubType = subType;
    return this;
  }

  rating(rating: number): this {
    this.rarity = rating;
    return this;
  }

  quantity(quantity: number): this {
    if (quantity < -1) {
      throw new Error('quantity < -1');
    }
    this.useCount = quantity;
    return this;
  }

  entitlementTag(entitlementTag: string): this {
    this.tag = entitlementTag;
    return this;
  }

  async build(): Promise<ItemRewardQuantityProduct> {
    if (this.tag) {
      return new ItemRewardQuantityProduct(await requireTag(this.products, this.tag), this.useCount);
    }
    const traits = {
      category: this.categoryName,
      type: this.productType,
      subType: this.productSubType,
      rating: this.rarity,
    };
    const found = await this.products.findByTraits(traits);
    if (found.length === 0) {
      throw new Error(`No products to choose from: ${JSON.stringify(traits)}`);
    }
    const product = this.isWeighted ? pickWeighted(found, (row) => row.dropWeight) : pickAny(found);
    return new ItemRewardQuantityProduct(product, this.useCount);
  }
}

export class TableSelectionBuilder extends RewardBuilder {
  private name = '';
  private isWeighted = false;

  constructor(private readonly sources: RewardSources) {
    super();
  }

  tableName(tableName: string): this {
    this.name = tableName;
    return this;
  }

  weighted(weighted: boolean): this {
    this.isWeighted = weighted;
    return this;
  }

  async build(): Promise<ItemRewardBase> {
    const table = await this.sources.db.rewardTables.findOne({ name: this.name }).lean<RewardTable>();
    if (!table) {
      throw new Error(`Reward table ${this.name} not found`);
    }
    if (table.items.length === 0) {
      throw new EngineError(EngineErrorCode.LuckyDrawContextNotFoundOrEmpty, true);
    }
    const item = this.isWeighted ? pickWeighted(table.items, (row) => row.dropWeight) : pickAny(table.items);
    return this.sources.roll(item.script);
  }
}

export class RandomSelectionBuilder extends RewardBuilder {
  private choices: RewardBuilder[] = [];

  withChoices(choices: RewardBuilder[]): this {
    this.choices = choices;
    return this;
  }

  withBuilders(choices: RewardBuilder[]): this {
    return this.withChoices(choices);
  }

  async build(): Promise<ItemRewardBase> {
    if (this.choices.length === 0) {
      throw new Error('No rewards to choose from!');
    }
    return pickAny(this.choices).build();
  }
}

class MultiRewardBuilder extends RewardBuilder {
  constructor(private readonly parts: () => Promise<RewardBuilder[]> | RewardBuilder[]) {
    super();
  }

  async build(): Promise<ItemRewardMulti> {
    const rewards: ItemRewardBase[] = [];
    for (const part of await this.parts()) {
      rewards.push(await part.build());
    }
    return new ItemRewardMulti(rewards);
  }
}

/** A builder of something that is found by a function. */
class LookupBuilder extends RewardBuilder {
  constructor(readonly build: () => Promise<ItemRewardBase>) {
    super();
  }
}

/** The `generator` of the reward scripts. */
export class RewardGenerator {
  constructor(private readonly sources: RewardSources) {}

  cash(): CashRewardBuilder {
    return new CashRewardBuilder();
  }

  random(): RandomSelectionBuilder {
    return new RandomSelectionBuilder();
  }

  product(): ProductSelectionBuilder {
    return new ProductSelectionBuilder(this.sources.products);
  }

  table(): TableSelectionBuilder {
    return new TableSelectionBuilder(this.sources);
  }

  cashReward(amount: number): RewardBuilder {
    return this.cash().amount(amount);
  }

  findRandomRatedItem(subType: string, quality: number): RewardBuilder {
    return this.product().subType(subType).rating(quality);
  }

  findRandomRatedItemByProdType(prodType: string, quality: number): RewardBuilder {
    return this.product().type(prodType).rating(quality);
  }

  findRandomItemByProdType(prodType: string): RewardBuilder {
    return this.product().type(prodType);
  }

  findWeightedRandomItemByProdType(prodType: string): RewardBuilder {
    return this.product().type(prodType).weighted(true);
  }

  generateSingleItem(entitlementTag: string): RewardBuilder {
    const { products } = this.sources;
    return new LookupBuilder(async () => new ItemRewardProduct(await requireTag(products, entitlementTag)));
  }

  rewardQuantityProduct(entitlementTag: string, quantity: number): RewardBuilder {
    return this.product().entitlementTag(entitlementTag).quantity(quantity);
  }

  /** Every script of the card pack. */
  getCardPack(packId: string): RewardBuilder {
    return new MultiRewardBuilder(async () => {
      const { cardPacks } = this.sources.db;
      const pack = await cardPacks.findOne({ entitlementTag: packId }).sort({ _id: 1 }).lean<CardPack>();
      if (!pack) {
        throw new Error(`Card pack ${packId} not found`);
      }
      return pack.items.map((item) => new LookupBuilder(() => this.sources.roll(item.script)));
    });
  }

  multiItems(entitlementTags: string[]): RewardBuilder {
    return new MultiRewardBuilder(() => Array.from(entitlementTags, (tag) => this.generateSingleItem(tag)));
  }

  multipleRewards(rewards: RewardBuilder[]): RewardBuilder {
    return new MultiRewardBuilder(() => Array.from(rewards));
  }

  randomDrop(entitlementTags: string[]): RewardBuilder {
    return this.random().withBuilders(Array.from(entitlementTags, (tag) => this.product().entitlementTag(tag)));
  }

  randomSelection(rewards: RewardBuilder[]): RewardBuilder {
    if (rewards.length === 0) {
      throw new Error('No rewards to choose from!');
    }
    return this.random().withChoices(Array.from(rewards));
  }

  randomTableItem(tableId: string): RewardBuilder {
    return this.table().tableName(tableId);
  }

  weightedRandomTableItem(tableName: string): RewardBuilder {
    return this.table().tableName(tableName).weighted(true);
  }
}

async function requireTag(products: ProductService, entitlementTag: string) {
  const product = await products.findByEntitlementTag(entitlementTag);
  if (!product) {
    throw new Error(`Invalid entitlementTag: ${entitlementTag}`);
  }
  return product;
}

function pickAny<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}
