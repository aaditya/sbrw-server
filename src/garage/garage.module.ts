// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { forwardRef, Module } from '@nestjs/common';
import { AchievementsModule } from '../achievements/achievements.module.js';
import { BasketService } from './basket.service.js';
import { CarDamageService } from './car-damage.service.js';
import { CarGrantService } from './car-grant.service.js';
import { CarSlotService } from './car-slot.service.js';
import { CatalogController } from './catalog.controller.js';
import { CommerceService } from './commerce.service.js';
import { DropService } from './drop.service.js';
import { InventoryService } from './inventory.service.js';
import { ItemRewardService } from './item-reward.service.js';
import { PerformanceService } from './performance.service.js';
import { PersonasController } from './personas.controller.js';
import { ProductService } from './product.service.js';
import { WalletService } from './wallet.service.js';

const SERVICES = [
  BasketService,
  CarDamageService,
  CarGrantService,
  CarSlotService,
  CommerceService,
  DropService,
  InventoryService,
  ItemRewardService,
  PerformanceService,
  ProductService,
  WalletService,
];

@Module({
  imports: [forwardRef(() => AchievementsModule)],
  controllers: [CatalogController, PersonasController],
  providers: SERVICES,
  exports: SERVICES,
})
export class GarageModule {}
