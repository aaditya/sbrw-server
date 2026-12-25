// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import type { EnumRewardCategory, EnumRewardType, RewardPart } from '../xml/schema.generated.js';

/** The rewards of one result as they add up, with the parts the client lists. */
export class RewardVO {
  baseRep = 0;
  baseCash = 0;
  readonly parts: RewardPart[] = [];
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
    const repPart = this.enableReputation ? rep : 0;
    const cashPart = this.enableEconomy ? cash : 0;
    this.totalRep += repPart;
    this.totalCash += cashPart;
    this.parts.push({ RepPart: repPart, TokenPart: cashPart, RewardCategory: category, RewardType: type });
  }
}
