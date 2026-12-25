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
import { RewardService } from '../../src/race/reward.service.js';
import { SocialService } from '../../src/social/social.service.js';

/** The services of the race results, until the race module lists them. */
@Module({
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
  ],
})
export class RaceTestModule {}
