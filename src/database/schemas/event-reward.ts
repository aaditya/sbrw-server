import { defineSchema, nullableNum, num, textId } from '../schema-options.js';

export interface EventReward {
  _id: string;
  baseRepReward: number;
  levelRepRewardMultiplier: number;
  finalRepRewardMultiplier: number;
  perfectStartRepMultiplier: number;
  topSpeedRepMultiplier: number;
  rank1RepMultiplier: number;
  rank2RepMultiplier: number;
  rank3RepMultiplier: number;
  rank4RepMultiplier: number;
  rank5RepMultiplier: number;
  rank6RepMultiplier: number;
  rank7RepMultiplier: number;
  rank8RepMultiplier: number;
  baseCashReward: number;
  levelCashRewardMultiplier: number;
  finalCashRewardMultiplier: number;
  perfectStartCashMultiplier: number;
  topSpeedCashMultiplier: number;
  rank1CashMultiplier: number;
  rank2CashMultiplier: number;
  rank3CashMultiplier: number;
  rank4CashMultiplier: number;
  rank5CashMultiplier: number;
  rank6CashMultiplier: number;
  rank7CashMultiplier: number;
  rank8CashMultiplier: number;
  minTopSpeedTrigger: number;
  rewardTableRank1Id: number | null;
  rewardTableRank2Id: number | null;
  rewardTableRank3Id: number | null;
  rewardTableRank4Id: number | null;
  rewardTableRank5Id: number | null;
  rewardTableRank6Id: number | null;
  rewardTableRank7Id: number | null;
  rewardTableRank8Id: number | null;
}

export const eventRewardSchema = defineSchema<EventReward>({
  _id: textId,
  baseRepReward: num,
  levelRepRewardMultiplier: num,
  finalRepRewardMultiplier: num,
  perfectStartRepMultiplier: num,
  topSpeedRepMultiplier: num,
  rank1RepMultiplier: num,
  rank2RepMultiplier: num,
  rank3RepMultiplier: num,
  rank4RepMultiplier: num,
  rank5RepMultiplier: num,
  rank6RepMultiplier: num,
  rank7RepMultiplier: num,
  rank8RepMultiplier: num,
  baseCashReward: num,
  levelCashRewardMultiplier: num,
  finalCashRewardMultiplier: num,
  perfectStartCashMultiplier: num,
  topSpeedCashMultiplier: num,
  rank1CashMultiplier: num,
  rank2CashMultiplier: num,
  rank3CashMultiplier: num,
  rank4CashMultiplier: num,
  rank5CashMultiplier: num,
  rank6CashMultiplier: num,
  rank7CashMultiplier: num,
  rank8CashMultiplier: num,
  minTopSpeedTrigger: num,
  rewardTableRank1Id: nullableNum,
  rewardTableRank2Id: nullableNum,
  rewardTableRank3Id: nullableNum,
  rewardTableRank4Id: nullableNum,
  rewardTableRank5Id: nullableNum,
  rewardTableRank6Id: nullableNum,
  rewardTableRank7Id: nullableNum,
  rewardTableRank8Id: nullableNum,
});
