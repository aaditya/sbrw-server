// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import type { EnumRewardCategory, EnumRewardType, RewardPart } from '../xml/schema.generated.js';

/** The rewards of one result as they add up, with the parts the client lists. */
export class RewardVO {
  baseRep = 0;
  baseCash = 0;
  readonly parts: RewardPart[] = [];
  /** The most that rep, and cash, may add up to. null: no limit. Set before the first part is added. */
  limit: number | null = null;
  private totalRep = 0;
  private totalCash = 0;

  constructor(
    private readonly enableEconomy: boolean,
    private readonly enableReputation: boolean,
  ) {}

  get rep(): number {
    return this.totalRep;
  }

  get cash(): number {
    return this.totalCash;
  }

  add(rep: number, cash: number, category: EnumRewardCategory, type: EnumRewardType): void {
    const repPart = this.cut(this.enableReputation ? rep : 0, this.totalRep);
    const cashPart = this.cut(this.enableEconomy ? cash : 0, this.totalCash);
    this.totalRep += repPart;
    this.totalCash += cashPart;
    this.parts.push({ RepPart: repPart, TokenPart: cashPart, RewardCategory: category, RewardType: type });
  }

  /** Under a limit a part is never negative and never takes the total past it, so the parts still add up. */
  private cut(part: number, total: number): number {
    if (this.limit === null) {
      return part;
    }
    return Math.max(0, Math.min(part || 0, this.limit - total));
  }
}
