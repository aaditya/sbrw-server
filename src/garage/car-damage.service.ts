// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { ParameterService } from '../account/parameter.service.js';
import { Db } from '../database/db.service.js';
import type { Car } from '../database/schemas/car.js';
import { PerformanceService } from './performance.service.js';

const DRAG_MODE = 19;

@Injectable()
export class CarDamageService {
  constructor(
    private readonly db: Db,
    private readonly parameters: ParameterService,
    private readonly performance: PerformanceService,
  ) {}

  /** Gives the durability left. A car that is missing or another driver's is left alone and counts as whole. */
  async induceCarDamage(personaId: number, packet: { CarId: number }, event: { eventModeId: number }): Promise<number> {
    if (!this.parameters.getBoolParam('ENABLE_CAR_DAMAGE')) {
      return 100;
    }
    if (await this.db.inventoryItems.exists({ personaId, entitlementTag: 'INSURANCE_AMPLIFIER' })) {
      return 100;
    }
    const car = await this.db.cars.findOne({ _id: packet.CarId, personaId }).lean<Car>();
    if (!car) {
      return 100;
    }
    if (car.durability > 0) {
      const damage = event.eventModeId === DRAG_MODE ? 2 : 5;
      await this.updateDurability(car, Math.max(car.durability - damage, 0));
    }
    return car.durability;
  }

  /** Writes the durability, and the class and rating when the car becomes wrecked or whole again. */
  async updateDurability(car: Car, newDurability: number): Promise<void> {
    const wasWrecked = car.durability === 0;
    car.durability = newDurability;
    if (wasWrecked !== (newDurability === 0)) {
      await this.performance.calcNewCarClass(car);
    }
    const { durability, carClassHash, rating } = car;
    await this.db.cars.updateOne({ _id: car._id }, { $set: { durability, carClassHash, rating } });
  }
}
