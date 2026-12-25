// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Module } from '@nestjs/common';
import { AchievementsModule } from '../achievements/achievements.module.js';
import { GarageModule } from '../garage/garage.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { SocialModule } from '../social/social.module.js';
import { DnfTimerService } from './dnf-timer.service.js';
import { EventResultDragService } from './event-result-drag.service.js';
import { EventResultPursuitService } from './event-result-pursuit.service.js';
import { EventResultRouteService } from './event-result-route.service.js';
import { EventResultTeamEscapeService } from './event-result-team-escape.service.js';
import { EventController } from './event.controller.js';
import { EventService } from './event.service.js';
import { EventsController } from './events.controller.js';
import { EventsService } from './events.service.js';
import { LegitRaceService } from './legit-race.service.js';
import { LobbyCountdownService } from './lobby-countdown.service.js';
import { LobbyMessagingService } from './lobby-messaging.service.js';
import { LobbyService } from './lobby.service.js';
import { LobbyStore } from './lobby.store.js';
import { MatchMakingController } from './match-making.controller.js';
import { MatchmakingService } from './matchmaking.service.js';
import { PowerupTrackingService } from './powerup-tracking.service.js';
import { PowerupsController } from './powerups.controller.js';
import { RewardDragService } from './reward-drag.service.js';
import { RewardPursuitService } from './reward-pursuit.service.js';
import { RewardRouteService } from './reward-route.service.js';
import { RewardTeamEscapeService } from './reward-team-escape.service.js';
import { RewardService } from './reward.service.js';

const SERVICES = [
  DnfTimerService,
  EventResultDragService,
  EventResultPursuitService,
  EventResultRouteService,
  EventResultTeamEscapeService,
  EventService,
  EventsService,
  LegitRaceService,
  LobbyCountdownService,
  LobbyMessagingService,
  LobbyService,
  LobbyStore,
  MatchmakingService,
  PowerupTrackingService,
  RewardDragService,
  RewardPursuitService,
  RewardRouteService,
  RewardService,
  RewardTeamEscapeService,
];

@Module({
  // Achievements after social and garage: its login hook comes before the one that empties the queue.
  imports: [SocialModule, GarageModule, AchievementsModule, RealtimeModule],
  controllers: [EventController, EventsController, MatchMakingController, PowerupsController],
  providers: SERVICES,
  exports: SERVICES,
})
export class RaceModule {}
