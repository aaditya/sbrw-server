import { Module } from '@nestjs/common';
import { AchievementService } from '../../src/achievements/achievement.service.js';
import { ScriptingService } from '../../src/achievements/scripting.service.js';
import { CarDamageService } from '../../src/garage/car-damage.service.js';
import { CarGrantService } from '../../src/garage/car-grant.service.js';
import { CarSlotService } from '../../src/garage/car-slot.service.js';
import { DropService } from '../../src/garage/drop.service.js';
import { InventoryService } from '../../src/garage/inventory.service.js';
import { ItemRewardService } from '../../src/garage/item-reward.service.js';
import { PerformanceService } from '../../src/garage/performance.service.js';
import { ProductService } from '../../src/garage/product.service.js';
import { DnfTimerService } from '../../src/race/dnf-timer.service.js';
import { EventResultDragService } from '../../src/race/event-result-drag.service.js';
import { EventResultPursuitService } from '../../src/race/event-result-pursuit.service.js';
import { EventResultTeamEscapeService } from '../../src/race/event-result-team-escape.service.js';
import { EventResultRouteService } from '../../src/race/event-result-route.service.js';
import { EventService } from '../../src/race/event.service.js';
import { LegitRaceService } from '../../src/race/legit-race.service.js';
import { LobbyCountdownService } from '../../src/race/lobby-countdown.service.js';
import { LobbyMessagingService } from '../../src/race/lobby-messaging.service.js';
import { LobbyService } from '../../src/race/lobby.service.js';
import { LobbyStore } from '../../src/race/lobby.store.js';
import { MatchmakingService } from '../../src/race/matchmaking.service.js';
import { PowerupTrackingService } from '../../src/race/powerup-tracking.service.js';
import { RewardDragService } from '../../src/race/reward-drag.service.js';
import { RewardPursuitService } from '../../src/race/reward-pursuit.service.js';
import { RewardRouteService } from '../../src/race/reward-route.service.js';
import { RewardTeamEscapeService } from '../../src/race/reward-team-escape.service.js';
import { RewardService } from '../../src/race/reward.service.js';
import { RealtimeModule } from '../../src/realtime/realtime.module.js';
import { SocialService } from '../../src/social/social.service.js';

/** The services of the race results, until the race module lists them. */
@Module({
  imports: [RealtimeModule],
  providers: [
    AchievementService,
    ScriptingService,
    CarDamageService,
    CarGrantService,
    CarSlotService,
    DropService,
    InventoryService,
    ItemRewardService,
    PerformanceService,
    ProductService,
    SocialService,
    RewardService,
    LegitRaceService,
    RewardRouteService,
    RewardDragService,
    RewardPursuitService,
    RewardTeamEscapeService,
    DnfTimerService,
    LobbyStore,
    LobbyService,
    LobbyCountdownService,
    LobbyMessagingService,
    MatchmakingService,
    EventService,
    PowerupTrackingService,
    EventResultRouteService,
    EventResultDragService,
    EventResultPursuitService,
    EventResultTeamEscapeService,
  ],
})
export class RaceTestModule {}
