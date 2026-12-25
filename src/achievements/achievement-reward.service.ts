// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { Db } from '../database/db.service.js';
import type { AchievementRank } from '../database/schemas/achievement-rank.js';
import type { AchievementReward } from '../database/schemas/achievement-reward.js';
import type { Persona } from '../database/schemas/persona.js';
import { ItemRewardService } from '../garage/item-reward.service.js';
import type { XmlInput } from '../xml/xml.js';

/** AchievementBO.redeemReward, apart from AchievementService so that the services form no cycle. */
@Injectable()
export class AchievementRewardService {
  constructor(
    private readonly db: Db,
    private readonly itemRewards: ItemRewardService,
  ) {}

  async redeemReward(personaId: number, achievementRankId: number): Promise<XmlInput<'AchievementRewards'>> {
    const persona = await this.db.personas.findById(personaId).lean<Persona>();
    const waiting = { ranks: { $elemMatch: { achievementRankId, state: 'RewardWaiting' as const } } };
    const progress = persona && (await this.db.personaAchievements.findOne({ personaId, ...waiting }).lean());
    if (!persona || !progress) {
      throw new Error(`Driver ${personaId} has no reward for rank ${achievementRankId}`);
    }
    const rank = await this.db.achievementRanks.findById(achievementRankId).lean<AchievementRank>();
    const definition =
      rank &&
      (await this.db.achievementRewards
        .findOne({ internalRewardDescription: rank.rewardDescription })
        .lean<AchievementReward>());
    if (!rank || !definition) {
      throw new Error(`Rank ${achievementRankId} has no reward`);
    }
    const reward = await this.itemRewards.rollRewards(persona, definition.rewardScript);
    // Claimed before the grant, so that only one of two calls at once is paid.
    const claim = await this.db.personaAchievements.updateOne(
      { _id: progress._id, ...waiting },
      { $set: { 'ranks.$.state': 'Completed' } },
    );
    if (claim.matchedCount === 0) {
      throw new Error(`Driver ${personaId} has no reward for rank ${achievementRankId}`);
    }
    const result: XmlInput<'AchievementRewards'> = {
      AchievementRankId: achievementRankId,
      VisualStyle: rank.rewardVisualStyle ?? undefined,
      Status: 'Success',
    };
    try {
      this.itemRewards.convertRewards(await this.itemRewards.grantRewards(persona, reward), result);
    } catch (error) {
      await this.db.personaAchievements.updateOne(
        { _id: progress._id, 'ranks.achievementRankId': achievementRankId },
        { $set: { 'ranks.$.state': 'RewardWaiting' } },
      );
      throw error;
    }
    const { cash } = (await this.db.personas.findById(personaId).lean<Persona>())!;
    result.Wallets = { WalletTrans: [{ Balance: cash, Currency: 'CASH' }] };
    return result;
  }
}
