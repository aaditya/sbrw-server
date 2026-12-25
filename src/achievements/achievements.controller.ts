// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Get } from '@nestjs/common';
import type { TokenSession } from '../account/token-session.js';
import { QueryInt, Xml } from '../common/http.js';
import { Secured, Session } from '../common/secured.js';
import type { XmlInput } from '../xml/xml.js';
import { AchievementRewardService } from './achievement-reward.service.js';
import { AchievementService } from './achievement.service.js';

@Controller('achievements')
@Secured()
export class AchievementsController {
  constructor(
    private readonly achievements: AchievementService,
    private readonly rewards: AchievementRewardService,
  ) {}

  @Get('loadall')
  @Xml('AchievementsPacket')
  loadAll(@Session() session: TokenSession): Promise<XmlInput<'AchievementsPacket'>> {
    return this.achievements.loadAll(session.activePersonaId);
  }

  @Get('redeemreward')
  @Xml('AchievementRewards')
  redeemReward(
    @Session() session: TokenSession,
    @QueryInt('achievementRankId') achievementRankId: number | null,
  ): Promise<XmlInput<'AchievementRewards'>> {
    if (achievementRankId === null) {
      throw new Error('No achievementRankId');
    }
    return this.rewards.redeemReward(session.activePersonaId, achievementRankId);
  }
}
