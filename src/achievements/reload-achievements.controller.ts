// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Post } from '@nestjs/common';
import { ParameterService } from '../account/parameter.service.js';
import { FormText, Html } from '../common/http.js';
import { safeEqual } from '../common/safe-equal.js';
import { AchievementService } from './achievement.service.js';

@Controller('ReloadAchievements')
export class ReloadAchievementsController {
  constructor(
    private readonly parameters: ParameterService,
    private readonly achievements: AchievementService,
  ) {}

  @Post()
  @Html()
  async reload(@FormText('adminAuth') token: string | null): Promise<string> {
    const expected = this.parameters.getStrParam('ADMIN_AUTH');
    if (expected === null) {
      return 'ERROR! no admin token set in DB';
    }
    if (token === null || !safeEqual(token, expected)) {
      return 'ERROR! invalid admin token';
    }
    await this.achievements.loadData();
    return 'SUCCESS! reloaded achievements data';
  }
}
