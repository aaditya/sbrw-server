// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { Db } from '../database/db.service.js';
import type { Car } from '../database/schemas/car.js';
import type { XmlInput } from '../xml/xml.js';
import { entity2Trans } from './owned-car-converter.js';
import { PerformanceService } from './performance.service.js';

/**
 * The part of area A's PersonaService this needs, by its signature in contracts-a.md, as long as that service is
 * not merged. The garage module binds it to PersonaService.
 */
export abstract class DefaultCarSource {
  abstract getDefaultCarEntity(personaId: number): Promise<Car | null>;
}

@Injectable()
export class CarSlotService implements OnApplicationBootstrap {
  private readonly logger = new Logger('CarSlot');

  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly performance: PerformanceService,
    private readonly defaultCars: DefaultCarSource,
  ) {}

  onApplicationBootstrap(): void {
    this.clock.setInterval(() => this.removeExpired(), 60_000);
  }

  async getPersonasCar(personaId: number): Promise<Car[]> {
    const cars = await this.db.cars.find({ personaId }).sort({ _id: 1 }).lean<Car[]>();
    for (const car of cars) {
      // A class of 0 asks for the class and rating to be calculated again.
      if (car.carClassHash === 0) {
        await this.performance.calcNewCarClass(car);
        const { carClassHash, rating } = car;
        await this.db.cars.updateOne({ _id: car._id }, { $set: { carClassHash, rating } });
      }
    }
    return cars;
  }

  countPersonasCar(personaId: number): Promise<number> {
    return this.db.cars.countDocuments({ personaId });
  }

  /** An empty OwnedCarTrans for a driver without cars. */
  async getDefaultCar(personaId: number): Promise<XmlInput<'OwnedCarTrans'>> {
    const car = await this.defaultCars.getDefaultCarEntity(personaId);
    return car ? entity2Trans(car) : {};
  }

  private async removeExpired(): Promise<void> {
    const { deletedCount } = await this.db.cars.deleteMany({ expirationDate: { $lte: this.clock.now() } });
    if (deletedCount > 0) {
      this.logger.log(`Removed ${deletedCount} expired cars`);
    }
  }
}
