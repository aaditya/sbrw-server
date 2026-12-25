// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { forwardRef, Module } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { GarageModule } from '../garage/garage.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { XmppService } from '../realtime/xmpp.service.js';
import { AchievementRewardService } from './achievement-reward.service.js';
import { AchievementService } from './achievement.service.js';
import { AchievementsController } from './achievements.controller.js';
import { BadgesController } from './badges.controller.js';
import { ReloadAchievementsController } from './reload-achievements.controller.js';
import { ScriptingService } from './scripting.service.js';

const SERVICES = [AchievementService, AchievementRewardService, ScriptingService];

@Module({
  imports: [forwardRef(() => GarageModule), RealtimeModule],
  controllers: [AchievementsController, BadgesController, ReloadAchievementsController],
  providers: SERVICES,
  exports: SERVICES,
})
export class AchievementsModule implements OnModuleInit {
  constructor(
    private readonly achievements: AchievementService,
    private readonly xmpp: XmppService,
  ) {}

  onModuleInit(): void {
    this.achievements.onAwarded((personaId, message) =>
      this.xmpp.sendToPersona(personaId, 'XMPP_ResponseTypeAchievementsAwarded', message),
    );
  }
}
