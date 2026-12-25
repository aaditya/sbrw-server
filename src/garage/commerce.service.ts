// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable, Logger } from '@nestjs/common';
import { PersonaService } from '../account/persona.service.js';
import { AchievementCustomizationContext } from '../achievements/achievement-contexts.js';
import type { WrappedPart } from '../achievements/achievement-contexts.js';
import { AchievementService } from '../achievements/achievement.service.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { toInt } from '../common/java-number.js';
import { Db } from '../database/db.service.js';
import type { Car } from '../database/schemas/car.js';
import type { InventoryItem } from '../database/schemas/inventory-item.js';
import type { Persona } from '../database/schemas/persona.js';
import type { Product } from '../database/schemas/product.js';
import type { VinylProduct } from '../database/schemas/vinyl-product.js';
import type {
  BasketItemTrans,
  CommerceSessionTrans,
  CustomPaintTrans,
  CustomVinylTrans,
  EntitlementItemTrans,
  PerformancePartTrans,
  SkillModPartTrans,
  VisualPartTrans,
} from '../xml/schema.generated.js';
import type { XmlInput } from '../xml/xml.js';
import { InventoryService } from './inventory.service.js';
import {
  getDifferences,
  samePaint,
  samePerformancePart,
  sameSkillModPart,
  sameVinyl,
  sameVisualPart,
} from './list-differences.js';
import type { Differences } from './list-differences.js';
import { details2NewEntity, entity2Trans } from './owned-car-converter.js';
import { PerformanceService } from './performance.service.js';
import { WalletService } from './wallet.service.js';

/** The store writes this for a vinyl that is not scaled. */
const UNSCALED = 3277;
/** No list of a car comes near this; comparing much longer ones would hold up the whole server. */
const MAX_LIST_LENGTH = 500;

interface CarDifferences {
  paints: Differences<CustomPaintTrans>;
  performanceParts: Differences<PerformancePartTrans>;
  skillModParts: Differences<SkillModPartTrans>;
  visualParts: Differences<VisualPartTrans>;
  vinyls: Differences<CustomVinylTrans>;
}

interface Catalog {
  /** By hash. */
  products: Map<number, Product>;
  vinyls: Map<number, VinylProduct>;
}

/** What a session costs and uses up. cash and boost are what the driver gets, negative if they pay. */
interface Plan {
  cash: number;
  boost: number;
  taken: { item: InventoryItem; quantity: number }[];
}

@Injectable()
export class CommerceService {
  private readonly logger = new Logger('Commerce');

  constructor(
    private readonly db: Db,
    private readonly personas: PersonaService,
    private readonly wallet: WalletService,
    private readonly inventory: InventoryService,
    private readonly performance: PerformanceService,
    private readonly achievements: AchievementService,
  ) {}

  /** Puts the driver's default car into the state the client sends, and takes and gives the difference. */
  async doCommerce(
    trans: CommerceSessionTrans,
    personaId: number,
  ): Promise<XmlInput<'CommerceSessionResultTrans'>> {
    const persona = await this.personas.getPersonaById(personaId);
    const car = await this.personas.getDefaultCarEntity(personaId);
    if (!persona || !car) {
      throw new Error(`No driver ${personaId} with a car`);
    }
    const updated: Car = { ...car };
    details2NewEntity(cleanCar(trans), updated);
    const { paints, performanceParts, skillModParts, vinyls, visualParts } = updated;
    if ([paints, performanceParts, skillModParts, vinyls, visualParts].some((list) => list.length > MAX_LIST_LENGTH)) {
      return { Status: 'Fail_InvalidBasket' };
    }
    const differences = compare(car, updated);
    const catalog = await this.load(differences);
    const inventory = await this.inventory.getInventory(persona);
    const items = await this.db.inventoryItems
      .find({ inventoryId: inventory._id, personaId })
      .sort({ _id: 1 })
      .lean<InventoryItem[]>();
    const plan = planSession(differences, catalog, items, trans);
    if (plan === 'invalid') {
      return { Status: 'Fail_InvalidBasket' };
    }
    if (persona.cash + plan.cash < 0 || persona.boost + plan.boost < 0) {
      return { Status: 'Fail_InsufficientFunds', UpdatedCar: entity2Trans(car) };
    }
    await this.performance.calcNewCarClass(updated);
    const paid = await this.wallet.change(personaId, plan);
    if (!paid) {
      return { Status: 'Fail_InsufficientFunds', UpdatedCar: entity2Trans(car) };
    }
    const taken: Plan['taken'] = [];
    let saved = false;
    try {
      await this.saveCar(updated);
      saved = true;
      for (const stack of plan.taken) {
        await this.inventory.takeItem(stack.item, stack.quantity);
        taken.push(stack);
      }
    } catch (error) {
      // Every step is tried: one that fails must not cost the driver the rest.
      const restored = await this.undo(`put back the car ${car._id} of driver ${personaId}`, () => this.saveCar(car));
      // A car that keeps what was added stays paid for. One that was never written has nothing added.
      if (saved && !restored) {
        this.logger.error(`Car ${car._id} of driver ${personaId} keeps its new state, so it stays paid`);
        throw error;
      }
      // What the balance really moved by: a gain may have stopped at the maximum.
      const moved = { cash: persona.cash - paid.cash, boost: persona.boost - paid.boost };
      await this.undo(`give back ${moved.cash} cash and ${moved.boost} boost to driver ${personaId}`, () =>
        this.wallet.refund(personaId, moved));
      for (const { item, quantity } of taken) {
        await this.undo(`return ${quantity} of item ${item._id} to driver ${personaId}`, () =>
          this.inventory.returnItem(item, quantity));
      }
      throw error;
    }
    await this.commitAchievements(paid, differences, catalog);
    return {
      UpdatedCar: entity2Trans(updated),
      InvalidBasket: {},
      Status: 'Success',
      InventoryItems: { InventoryItemTrans: [] },
      Wallets: {
        WalletTrans: [
          { Currency: 'CASH', Balance: paid.cash },
          { Currency: 'BOOST', Balance: paid.boost },
        ],
      },
    };
  }

  /** A step of a rollback; false if it failed. The log names ids only. */
  private async undo(what: string, step: () => Promise<unknown>): Promise<boolean> {
    try {
      await step();
      return true;
    } catch (error) {
      this.logger.error(`Could not ${what}: ${error instanceof Error ? error.name : 'unknown error'}`);
      return false;
    }
  }

  private async load(differences: CarDifferences): Promise<Catalog> {
    const { paints, performanceParts, skillModParts, visualParts, vinyls } = differences;
    const hashes = [
      ...[...paints.added, ...paints.removed].map((paint) => paint.Group),
      ...[...performanceParts.added, ...performanceParts.removed].map((part) => part.PerformancePartAttribHash),
      ...[...skillModParts.added, ...skillModParts.removed].map((part) => part.SkillModPartAttribHash),
      ...[...visualParts.added, ...visualParts.removed].map((part) => part.PartHash),
    ];
    // Of a doubled hash the lowest id wins, so it is set last.
    const products = await this.db.products.find({ hash: { $in: hashes } }).sort({ _id: -1 }).lean<Product[]>();
    const vinylProducts = await this.db.vinylProducts
      .find({ hash: { $in: vinyls.added.map((added) => added.Hash) } })
      .sort({ _id: -1 })
      .lean<VinylProduct[]>();
    return {
      products: new Map(products.map((product) => [product.hash!, product])),
      vinyls: new Map(vinylProducts.map((product) => [product.hash!, product])),
    };
  }

  private async saveCar(car: Car): Promise<void> {
    const { paints, performanceParts, skillModParts, vinyls, visualParts, carClassHash, rating } = car;
    await this.db.cars.updateOne(
      { _id: car._id },
      { $set: { paints, performanceParts, skillModParts, vinyls, visualParts, carClassHash, rating } },
    );
  }

  /** One entry for the first kind of thing that was added. */
  private async commitAchievements(persona: Persona, differences: CarDifferences, catalog: Catalog): Promise<void> {
    const context = customizationContext(differences, catalog);
    if (context) {
      const transaction = this.achievements.createTransaction(persona._id);
      transaction.add('CUSTOMIZATION', { persona, ctx: context });
      await this.achievements.commitTransactionSafely(persona, transaction);
    }
  }
}

/** The client's car, with unscaled vinyls as the game stores them. A list that is missing is refused, as in Java. */
function cleanCar(trans: CommerceSessionTrans) {
  const car = trans.UpdatedCar?.CustomCar;
  if (!car?.Paints || !car.PerformanceParts || !car.SkillModParts || !car.Vinyls || !car.VisualParts) {
    throw new Error('The car of a commerce session is incomplete');
  }
  const vinyls = car.Vinyls.CustomVinylTrans.map((vinyl) => ({
    ...vinyl,
    ScaleX: vinyl.ScaleX === UNSCALED ? 0 : vinyl.ScaleX,
    ScaleY: vinyl.ScaleY === UNSCALED ? 0 : vinyl.ScaleY,
  }));
  return { ...car, Vinyls: { CustomVinylTrans: vinyls } };
}

function compare(before: Car, after: Car): CarDifferences {
  const from = entity2Trans(before).CustomCar!;
  const to = entity2Trans(after).CustomCar!;
  return {
    paints: getDifferences(
      from.Paints!.CustomPaintTrans as CustomPaintTrans[],
      to.Paints!.CustomPaintTrans as CustomPaintTrans[],
      samePaint,
    ),
    performanceParts: getDifferences(
      from.PerformanceParts!.PerformancePartTrans as PerformancePartTrans[],
      to.PerformanceParts!.PerformancePartTrans as PerformancePartTrans[],
      samePerformancePart,
    ),
    skillModParts: getDifferences(
      from.SkillModParts!.SkillModPartTrans as SkillModPartTrans[],
      to.SkillModParts!.SkillModPartTrans as SkillModPartTrans[],
      sameSkillModPart,
    ),
    visualParts: getDifferences(
      from.VisualParts!.VisualPartTrans as VisualPartTrans[],
      to.VisualParts!.VisualPartTrans as VisualPartTrans[],
      sameVisualPart,
    ),
    vinyls: getDifferences(
      from.Vinyls!.CustomVinylTrans as CustomVinylTrans[],
      to.Vinyls!.CustomVinylTrans as CustomVinylTrans[],
      sameVinyl,
    ),
  };
}

/**
 * CommerceBO.doCommerce without its writes. Copies of the inventory rows are counted down, so that nothing is used
 * or sold twice. 'invalid': something added has no product.
 */
function planSession(
  differences: CarDifferences,
  catalog: Catalog,
  rows: InventoryItem[],
  trans: CommerceSessionTrans,
): Plan | 'invalid' {
  const { paints, performanceParts, skillModParts, visualParts, vinyls } = differences;
  const basket: BasketItemTrans[] = trans.Basket?.Items?.BasketItemTrans ?? [];
  const sales: EntitlementItemTrans[] = trans.EntitlementsToSell?.Items?.EntitlementItemTrans ?? [];
  const items = rows.map((item) => ({ item, left: item.remainingUseCount, taken: 0 }));
  const money = { cash: 0, boost: 0 };
  const count = (currency: string, amount: number) => {
    money[currency === 'CASH' ? 'cash' : 'boost'] += amount;
  };
  const stack = (entitlementTag: string | undefined) =>
    items.find((row) => row.item.entitlementTag === entitlementTag && row.left > 0);
  const hashes = (lists: 'added' | 'removed') => [
    ...paints[lists].map((paint) => paint.Group),
    ...performanceParts[lists].map((part) => part.PerformancePartAttribHash),
    ...skillModParts[lists].map((part) => part.SkillModPartAttribHash),
    ...visualParts[lists].map((part) => part.PartHash),
  ];

  for (const added of vinyls.added) {
    const vinyl = catalog.vinyls.get(added.Hash);
    if (!vinyl) {
      return 'invalid';
    }
    count(vinyl.currency ?? '', -toInt(vinyl.price));
  }
  for (const hash of hashes('added')) {
    const product = catalog.products.get(hash);
    if (!product) {
      return 'invalid';
    }
    const owned = stack(product.entitlementTag);
    const bought = basket.some((entry) => entry.ProductId?.toLowerCase() === product.productId.toLowerCase());
    if (owned && !bought) {
      owned.left -= 1;
      owned.taken += 1;
    } else {
      count(product.currency, -toInt(product.price));
    }
  }
  for (const hash of hashes('removed')) {
    const product = catalog.products.get(hash);
    if (product) {
      // Never more than its price, so that adding and removing cannot raise the balance.
      count(product.currency, Math.min(toInt(product.resalePrice), toInt(product.price)));
    }
  }
  for (const { EntitlementId, Quantity } of sales) {
    const owned = stack(EntitlementId);
    if (!owned) {
      continue;
    }
    const all = Quantity === -1 || Quantity === owned.left;
    if (!all && (Quantity < 1 || Quantity > owned.left)) {
      throw new EngineError(EngineErrorCode.EntitlementInvalidCount, true);
    }
    const quantity = all ? owned.left : Quantity;
    owned.left -= quantity;
    owned.taken += quantity;
    if (all) {
      money.cash += owned.item.resellPrice;
    }
  }
  const taken = items.filter((row) => row.taken > 0).map((row) => ({ item: row.item, quantity: row.taken }));
  return { ...money, taken };
}

function customizationContext(
  { paints, performanceParts, skillModParts, visualParts, vinyls }: CarDifferences,
  { products }: Catalog,
): AchievementCustomizationContext | null {
  const wrap = <T>(part: T, hash: number): WrappedPart<T> => ({ part, productEntity: products.get(hash)! });
  if (paints.added.length > 0) {
    const context = new AchievementCustomizationContext('PAINT');
    context.paintsAdded = paints.added;
    return context;
  }
  if (performanceParts.added.length > 0) {
    const context = new AchievementCustomizationContext('PERF');
    context.performancePartsAdded = performanceParts.added.map((part) => wrap(part, part.PerformancePartAttribHash));
    return context;
  }
  if (skillModParts.added.length > 0) {
    const context = new AchievementCustomizationContext('SKILLS');
    context.skillModPartsAdded = skillModParts.added.map((part) => wrap(part, part.SkillModPartAttribHash));
    return context;
  }
  if (visualParts.added.length > 0) {
    const context = new AchievementCustomizationContext('AFTERMARKET');
    context.visualPartsAdded = visualParts.added;
    return context;
  }
  if (vinyls.added.length > 0) {
    const context = new AchievementCustomizationContext('VINYLS');
    context.vinylsAdded = vinyls.added;
    return context;
  }
  return null;
}
