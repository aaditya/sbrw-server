// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { DriverPersonaService } from '../account/driver-persona.service.js';
import { ParameterService } from '../account/parameter.service.js';
import { PersonaService } from '../account/persona.service.js';
import type { AchievementProgressionContext } from '../achievements/achievement-contexts.js';
import type { AchievementTransaction } from '../achievements/achievement-transaction.js';
import { Db } from '../database/db.service.js';
import type { Event } from '../database/schemas/event.js';
import type { EventReward } from '../database/schemas/event-reward.js';
import type { InventoryItem } from '../database/schemas/inventory-item.js';
import type { Persona } from '../database/schemas/persona.js';
import type { Product } from '../database/schemas/product.js';
import type { TreasureHunt } from '../database/schemas/treasure-hunt.js';
import type { TreasureHuntConfig } from '../database/schemas/treasure-hunt-config.js';
import type { User } from '../database/schemas/user.js';
import { DropService } from '../garage/drop.service.js';
import { InventoryService } from '../garage/inventory.service.js';
import { ItemRewardCash, ItemRewardProduct, ItemRewardQuantityProduct } from '../garage/item-reward.js';
import { CASH_REWARD_HASH, ItemRewardService } from '../garage/item-reward.service.js';
import { ProductService } from '../garage/product.service.js';
import type { EnumRewardType } from '../xml/schema.generated.js';
import type { XmlInput } from '../xml/xml.js';
import { CardDecks } from './card-decks.js';
import {
  addAmplifier,
  applyExp,
  getBaseReward,
  getPlayerLevelConst,
  getTimeConst,
  setPursitParamReward,
  skillCash,
} from './reward-math.js';
import type { LevelProgress } from './reward-math.js';
import { RewardVO } from './reward-vo.js';

/** The Java names of the pursuit values, with their names in the XML. */
const PURSUIT_TYPES = {
  COP_CARS_DEPLOYED: 'CopCarsDeployed',
  COP_CARS_DISABLED: 'CopCarsDisabled',
  COP_CARS_RAMMED: 'CopCarsRammed',
  COST_TO_STATE: 'CostToState',
  PURSUIT_LENGTH: 'PursuitLength',
  HEAT_LEVEL: 'HeatLevel',
  INFRACTIONS: 'Infractions',
  ROADBLOCKS_DODGED: 'RoadblocksDodged',
  SPIKE_STRIPS_DODGED: 'SpikeStripsDodged',
} as const satisfies Record<string, EnumRewardType>;

export type PursuitValue = keyof typeof PURSUIT_TYPES;
/** Java's SkillModRewardType, which is also the title of the skill mod products. */
export type SkillType = 'EXPLORER' | 'SOCIALITE' | 'BOUNTY HUNTER';

type RewardTableIds = Pick<EventReward, `rewardTableRank${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}Id`>;
type BaseRewardConfig = Pick<
  EventReward,
  'baseRepReward' | 'baseCashReward' | 'levelRepRewardMultiplier' | 'levelCashRewardMultiplier'
>;
type LuckyDrawItem = XmlInput<'LuckyDrawItem'>;

@Injectable()
export class RewardService {
  constructor(
    private readonly db: Db,
    private readonly parameters: ParameterService,
    private readonly drivers: DriverPersonaService,
    private readonly personas: PersonaService,
    private readonly products: ProductService,
    private readonly drops: DropService,
    private readonly inventory: InventoryService,
    private readonly itemRewards: ItemRewardService,
  ) {}

  /** A driver at the cash or level maximum gains none of it. */
  getRewardVO(persona: Persona, user: User): RewardVO {
    return new RewardVO(
      this.parameters.getBoolParam('ENABLE_ECONOMY') && persona.cash < this.parameters.getMaxCash(user),
      this.parameters.getBoolParam('ENABLE_REPUTATION') && persona.level < this.parameters.getMaxLevel(user),
    );
  }

  /**
   * The most cash, and rep, that a pursuit or team escape of this server time pays: its counts are whatever the client
   * says. null: both parameters are 0, which turns each cap off.
   */
  pursuitRewardLimit(serverTimeMs: number): number | null {
    const perMinute = this.parameters.getIntParam('PURSUIT_MAX_REWARD_PER_MINUTE', 50_000);
    const atMost = this.parameters.getIntParam('PURSUIT_MAX_REWARD', 500_000);
    const limits: number[] = [];
    if (perMinute > 0) {
      limits.push(Math.floor((perMinute * Math.max(0, serverTimeMs)) / 60_000));
    }
    if (atMost > 0) {
      limits.push(atMost);
    }
    return limits.length ? Math.min(...limits) : null;
  }

  setBaseReward(
    persona: Persona,
    event: Pick<Event, 'rewardsTimeLimit'>,
    config: BaseRewardConfig,
    durationMs: number,
    vo: RewardVO,
  ): void {
    const levelConst = (multiplier: number, baseline: string) =>
      Math.fround(getPlayerLevelConst(persona.level, multiplier) + this.parameters.getIntParam(baseline, 0));
    const timeConst = getTimeConst(event.rewardsTimeLimit, durationMs);
    vo.baseRep = getBaseReward(
      config.baseRepReward,
      levelConst(config.levelRepRewardMultiplier, 'REWARD_REP_BASELINE_LEVEL'),
      timeConst,
      this.parameters.getFloatParam('REP_REWARD_MULTIPLIER', 1),
    );
    vo.baseCash = getBaseReward(
      config.baseCashReward,
      levelConst(config.levelCashRewardMultiplier, 'REWARD_CASH_BASELINE_LEVEL'),
      timeConst,
      this.parameters.getFloatParam('CASH_REWARD_MULTIPLIER', 1),
    );
  }

  /** The skill mods of the default car. */
  async setSkillMultiplierReward(persona: Persona, vo: RewardVO, type: SkillType): Promise<void> {
    const car = await this.personas.getDefaultCarEntity(persona._id);
    if (!car) {
      throw new Error(`Driver ${persona._id} has no car`);
    }
    const maxSkill = this.parameters.getFloatParam(`SKILL_${type}_MAX_VALUE`, 30);
    let sum = 0;
    for (const part of car.skillModParts) {
      const product = await this.products.findByHash(part.skillModPartAttribHash);
      if (product?.productTitle !== type) {
        continue;
      }
      if (product.skillValue === null) {
        throw new Error(`Skill mod ${product.productId} has no value`);
      }
      sum = Math.fround(sum + Math.fround(product.skillValue));
    }
    vo.add(0, skillCash(vo.cash, sum, maxSkill), 'SkillMod', 'TokenAmplifier');
  }

  async setAmplifierReward(persona: Persona, vo: RewardVO): Promise<void> {
    const items = await this.db.inventoryItems
      .find({ personaId: persona._id, productType: 'AMPLIFIER' })
      .sort({ _id: 1 })
      .lean<InventoryItem[]>();
    for (const { productId } of items) {
      const amplifier = await this.db.amplifiers.findOne({ productId }).lean();
      if (!amplifier) {
        throw new Error(`No amplifier for product ${productId}`);
      }
      addAmplifier(amplifier, vo);
    }
  }

  setPursuitReward(value: number, name: PursuitValue, vo: RewardVO): void {
    setPursitParamReward(
      value,
      this.parameters.getFloatParam(`PURSUIT_${name}_REP_MULTIPLIER`),
      this.parameters.getFloatParam(`PURSUIT_${name}_CASH_MULTIPLIER`),
      PURSUIT_TYPES[name],
      vo,
    );
  }

  /** Pays cash and rep, levels the driver up and returns the row as it is then. */
  async applyRaceReward(
    exp: number,
    cash: number,
    persona: Persona,
    isInEvent: boolean,
    transaction: AchievementTransaction | null,
  ): Promise<Persona> {
    const current = await this.db.personas.findById(persona._id).lean<Persona>().orFail();
    // Worked out before anything is paid, because a missing level row stops the reward.
    const progress = await this.levelProgress(current, exp, await this.expToNext());

    if (this.parameters.getBoolParam('ENABLE_ECONOMY')) {
      await this.drivers.creditCash(current._id, cash);
    }
    const row = await this.db.personas
      .findOneAndUpdate(
        { _id: current._id },
        progress
          ? {
              $set: { level: progress.level, repAtCurrentLevel: progress.repAtCurrentLevel },
              $inc: { rep: exp },
            }
          : {},
        { returnDocument: 'after' },
      )
      .lean<Persona>()
      .orFail();

    if (transaction) {
      const progression: AchievementProgressionContext = {
        cash,
        rep: exp,
        level: row.level,
        score: row.score,
        treasureStreak: 0,
        levelChanged: progress?.levelChanged ?? false,
        scoreChanged: false,
        treasureStreakChanged: false,
        inEvent: isInEvent,
      };
      transaction.add('PROGRESSION', { persona: row, progression });
    }
    return row;
  }

  /**
   * Throws where paying the rep and the lucky draw would because of data, so that a result can be refused before it is
   * claimed. rank null: one that is drawn, so there is nothing to check.
   */
  async assertPayable(persona: Persona, exp: number, rank: number | null): Promise<void> {
    const needed = await this.expToNext();
    const progress = await this.levelProgress(persona, exp, needed);
    needed(progress?.level ?? persona.level);
    if (rank !== null && this.parameters.getBoolParam('ENABLE_DROP_ITEM')) {
      this.assertRankHasTable(rank);
    }
  }

  /** Throws for a rank that no event can have. */
  assertRankHasTable(rank: number): void {
    if (!Number.isInteger(rank) || rank < 1 || rank > 8) {
      throw new Error(`Cannot handle rank ${rank}`);
    }
  }

  /** persona: the row as applyRaceReward returned it. Grants the drawn item. */
  async getAccolades(
    persona: Persona,
    config: RewardTableIds | null,
    rank: number,
    vo: RewardVO,
  ): Promise<XmlInput<'Accolades'>> {
    const totals = await this.totals(persona, vo);
    return { ...totals, LuckyDrawInfo: await this.eventLuckyDraw(persona, config, rank) };
  }

  async getTreasureHuntAccolades(
    persona: Persona,
    hunt: Pick<TreasureHunt, 'streak' | 'isStreakBroken'>,
    huntConfig: Pick<TreasureHuntConfig, 'rewardTableId'> | null,
    vo: RewardVO,
    giveReward: boolean,
  ): Promise<XmlInput<'Accolades'>> {
    const totals = await this.totals(persona, vo);
    const item = giveReward ? await this.drawItem(persona, huntConfig?.rewardTableId ?? null) : null;
    const box = { IsValid: true, LocalizationString: 'LD_CARD_SILVER', LuckyDrawSetCategoryId: 1 };
    return {
      ...totals,
      LuckyDrawInfo: {
        Boxes: { LuckyDrawBox: Array.from({ length: 5 }, () => box) },
        CurrentStreak: hunt.streak,
        IsStreakBroken: hunt.isStreakBroken,
        Items: { LuckyDrawItem: item ? [item] : [] },
        NumBoxAnimations: 180,
      },
    };
  }

  /** null: the driver gains no rep. */
  private async levelProgress(
    persona: Persona,
    exp: number,
    needed: (level: number) => number,
  ): Promise<LevelProgress | null> {
    const user = await this.db.users.findById(persona.userId).lean<User>().orFail();
    const maxLevel = this.parameters.getMaxLevel(user);
    if (!this.parameters.getBoolParam('ENABLE_REPUTATION') || persona.level >= maxLevel) {
      return null;
    }
    return applyExp(persona.level, persona.repAtCurrentLevel, exp, maxLevel, needed);
  }

  /** How much rep every level needs; asking for a level without a row throws. */
  private async expToNext(): Promise<(level: number) => number> {
    const rows = await this.db.levelReps.find().lean();
    const byLevel = new Map(rows.map((row) => [row._id, row.expPoint]));
    return (level) => {
      const needed = byLevel.get(level);
      if (needed === undefined) {
        throw new Error(`No rep is set for level ${level}`);
      }
      return needed;
    };
  }

  /** Everything of the accolades but the lucky draw. */
  private async totals(persona: Persona, vo: RewardVO): Promise<XmlInput<'Accolades'>> {
    const needed = (await this.expToNext())(persona.level);
    const reward = { Rep: vo.rep, Tokens: vo.cash };
    return {
      FinalRewards: reward,
      HasLeveledUp: persona.repAtCurrentLevel + vo.rep >= needed,
      OriginalRewards: reward,
      RewardInfo: { RewardPart: vo.parts },
    };
  }

  private async eventLuckyDraw(
    persona: Persona,
    config: RewardTableIds | null,
    rank: number,
  ): Promise<XmlInput<'LuckyDrawInfo'>> {
    if (!this.parameters.getBoolParam('ENABLE_DROP_ITEM')) {
      return {};
    }
    let tableId: number | null = null;
    if (config) {
      this.assertRankHasTable(rank);
      tableId = config[`rewardTableRank${rank as 1}Id`];
    }
    const item = await this.drawItem(persona, tableId);
    return item ? { CardDeck: CardDecks.forRank(rank), Items: { LuckyDrawItem: [item] } } : {};
  }

  /** Without a table: a random product. null: the table gave something that is not drawn. */
  private async drawItem(persona: Persona, tableId: number | null): Promise<LuckyDrawItem | null> {
    if (tableId === null) {
      return this.grantProduct(persona, await this.drops.getRandomProductItem(), -1);
    }
    const table = await this.db.rewardTables.findById(tableId, { name: 1 }).lean().orFail();
    // Only drawn here: grantRewards would ignore the inventory's limits, where a lucky draw sells instead.
    const reward = await this.itemRewards.getGenerator().table().tableName(table.name).weighted(true).build();
    if (reward instanceof ItemRewardCash) {
      return this.grantCash(persona, reward.cash);
    }
    if (reward instanceof ItemRewardProduct) {
      const quantity = reward instanceof ItemRewardQuantityProduct ? reward.useCount : -1;
      return this.grantProduct(persona, reward.product, quantity);
    }
    return null;
  }

  /** Paid also while the economy is off, as in Java. */
  private async grantCash(persona: Persona, cash: number): Promise<LuckyDrawItem> {
    await this.drivers.creditCash(persona._id, cash);
    return {
      Description: `LB_CASH,${cash}`,
      Hash: CASH_REWARD_HASH,
      Icon: '128_cash',
      RemainingUseCount: cash,
      ResellPrice: 0,
      VirtualItem: 'TOKEN_REWARD',
      VirtualItemType: 'REWARD',
      WasSold: false,
    };
  }

  /** An item that has no room is sold at once. */
  private async grantProduct(persona: Persona, product: Product, quantity: number): Promise<LuckyDrawItem> {
    const item = this.drops.copyProduct2LuckyDraw(product);
    const inventory = await this.inventory.getInventory(persona);
    if (!this.inventory.canInventoryHold(inventory, product)) {
      if (this.parameters.getBoolParam('ENABLE_ECONOMY')) {
        await this.drivers.creditCash(persona._id, product.resalePrice);
      }
      return { ...item, WasSold: true };
    }
    if (product.productType === 'POWERUP') {
      await this.inventory.addStackedInventoryItem(inventory, product.productId, quantity);
    } else {
      await this.inventory.addInventoryItem(inventory, product.productId, quantity);
    }
    const count = quantity === -1 ? product.useCount : quantity;
    return { ...item, RemainingUseCount: count, Description: `${item.Description ?? ''} x${count}` };
  }
}
