// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import type { CarClasses } from '../database/schemas/car-classes.js';
import type { InventoryItem } from '../database/schemas/inventory-item.js';
import type { Product } from '../database/schemas/product.js';
import type {
  ArbitrationPacket,
  CustomPaintTrans,
  CustomVinylTrans,
  PerformancePartTrans,
  SkillModPartTrans,
  VisualPartTrans,
} from '../xml/schema.generated.js';

/** In the order of the Java enum: the scripts compare the number. */
const COMMERCE_TYPES = ['CAR_PURCHASE', 'BUNDLE_PURCHASE'] as const;
const CUSTOMIZATION_TYPES = ['SKILLS', 'PERF', 'VINYLS', 'AFTERMARKET', 'PAINT'] as const;

export type CommerceType = (typeof COMMERCE_TYPES)[number];
export type CustomizationType = (typeof CUSTOMIZATION_TYPES)[number];

export class AchievementCommerceContext {
  constructor(
    readonly commerceType: CommerceType,
    public carClassesEntity: CarClasses | null = null,
    public productEntity: Product | null = null,
  ) {}

  get commerceTypeVal(): number {
    return COMMERCE_TYPES.indexOf(this.commerceType);
  }
}

export interface WrappedPart<T> {
  part: T;
  productEntity: Product;
}

/** Only the list of the context's own type can be read or written. */
export class AchievementCustomizationContext {
  private paints: CustomPaintTrans[] = [];
  private performanceParts: WrappedPart<PerformancePartTrans>[] = [];
  private visualParts: VisualPartTrans[] = [];
  private skillModParts: WrappedPart<SkillModPartTrans>[] = [];
  private vinyls: CustomVinylTrans[] = [];

  constructor(readonly type: CustomizationType) {}

  get typeVal(): number {
    return CUSTOMIZATION_TYPES.indexOf(this.type);
  }

  get paintsAdded(): CustomPaintTrans[] {
    this.checkType('PAINT');
    return this.paints;
  }

  set paintsAdded(paints: CustomPaintTrans[]) {
    this.checkType('PAINT');
    this.paints = paints;
  }

  get performancePartsAdded(): WrappedPart<PerformancePartTrans>[] {
    this.checkType('PERF');
    return this.performanceParts;
  }

  set performancePartsAdded(parts: WrappedPart<PerformancePartTrans>[]) {
    this.checkType('PERF');
    this.performanceParts = parts;
  }

  get visualPartsAdded(): VisualPartTrans[] {
    this.checkType('AFTERMARKET');
    return this.visualParts;
  }

  set visualPartsAdded(parts: VisualPartTrans[]) {
    this.checkType('AFTERMARKET');
    this.visualParts = parts;
  }

  get skillModPartsAdded(): WrappedPart<SkillModPartTrans>[] {
    this.checkType('SKILLS');
    return this.skillModParts;
  }

  set skillModPartsAdded(parts: WrappedPart<SkillModPartTrans>[]) {
    this.checkType('SKILLS');
    this.skillModParts = parts;
  }

  get vinylsAdded(): CustomVinylTrans[] {
    this.checkType('VINYLS');
    return this.vinyls;
  }

  set vinylsAdded(vinyls: CustomVinylTrans[]) {
    this.checkType('VINYLS');
    this.vinyls = vinyls;
  }

  countPerfPartsWithRating(rating: number, exact = true): number {
    return countParts(this.performanceParts, rating, null, exact);
  }

  countSkillModsWithRating(rating: number, exact = true): number {
    return countParts(this.skillModParts, rating, null, exact);
  }

  countPerfPartsWithRatingAndType(rating: number, subType: string, exact = true): number {
    return countParts(this.performanceParts, rating, subType, exact);
  }

  countSkillModsWithRatingAndType(rating: number, subType: string, exact = true): number {
    return countParts(this.skillModParts, rating, subType, exact);
  }

  private checkType(expected: CustomizationType): void {
    if (this.type !== expected) {
      throw new Error(`Context type is not ${expected}`);
    }
  }
}

/** exact: that rarity; otherwise that rarity or a higher one. */
function countParts(
  parts: WrappedPart<unknown>[],
  rating: number,
  subType: string | null,
  exact: boolean,
): number {
  return parts.filter(({ productEntity: { rarity, subType: productSubType } }) => {
    if (subType !== null && productSubType?.toLowerCase() !== subType.toLowerCase()) {
      return false;
    }
    return rarity !== null && (exact ? rarity === rating : rarity >= rating);
  }).length;
}

export interface AchievementEventContext {
  /** The name of the Java enum value. */
  eventMode: string;
  eventModeInt: number;
  arbitrationPacket: ArbitrationPacket;
  eventSessionEntity: object;
}

export interface AchievementProgressionContext {
  cash: number;
  rep: number;
  level: number;
  score: number;
  treasureStreak: number;
  levelChanged: boolean;
  scoreChanged: boolean;
  treasureStreakChanged: boolean;
  inEvent: boolean;
}

/** In the order of the Java enum: eventVal is the index. */
export const INVENTORY_EVENTS = ['ADDED', 'QUANTITY_DECREASED', 'QUANTITY_INCREASED'] as const;

export interface AchievementInventoryContext {
  inventoryItemEntity: InventoryItem;
  event: (typeof INVENTORY_EVENTS)[number];
  eventVal: number;
}
