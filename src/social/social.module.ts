// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Module } from '@nestjs/common';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { AdminService } from './admin.service.js';
import { FriendsController } from './friends.controller.js';
import { SendAnnouncementController } from './send-announcement.controller.js';
import { SocialRelationshipService } from './social-relationship.service.js';
import { SocialController } from './social.controller.js';
import { SocialService } from './social.service.js';

const SERVICES = [SocialService, SocialRelationshipService, AdminService];

@Module({
  imports: [RealtimeModule],
  controllers: [FriendsController, SocialController, SendAnnouncementController],
  providers: SERVICES,
  exports: SERVICES,
})
export class SocialModule {}
