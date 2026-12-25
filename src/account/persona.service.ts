// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { Db } from '../database/db.service.js';
import type { Car } from '../database/schemas/car.js';
import type { Persona } from '../database/schemas/persona.js';
import type { BadgeBundle } from '../xml/schema.generated.js';

const BADGE_SLOTS = 4;

@Injectable()
export class PersonaService {
  constructor(private readonly db: Db) {}

  getPersonaById(personaId: number): Promise<Persona | null> {
    return this.db.personas.findById(personaId).lean<Persona>().exec();
  }

  async changeDefaultCar(personaId: number, defaultCarId: number): Promise<void> {
    const cars = await this.db.cars.find({ personaId }, { _id: 1 }).sort({ _id: 1 }).lean();
    const index = cars.findIndex((car) => car._id === defaultCarId);
    // As in Java, a car the driver does not have leaves the index behind the last one.
    await this.db.personas.updateOne({ _id: personaId }, { $set: { curCarIndex: index < 0 ? cars.length : index } });
  }

  async getDefaultCarEntity(personaId: number): Promise<Car | null> {
    const count = await this.db.cars.countDocuments({ personaId });
    if (count === 0) {
      return null;
    }
    const persona = await this.db.personas.findById(personaId, { curCarIndex: 1 }).lean();
    if (!persona) {
      return null;
    }
    let index = persona.curCarIndex;
    if (index >= count) {
      index = count - 1;
      await this.db.personas.updateOne({ _id: personaId }, { $set: { curCarIndex: index } });
    }
    return this.db.cars.findOne({ personaId }).sort({ _id: 1 }).skip(index).lean<Car>().exec();
  }

  getCarByOwnedCarId(ownedCarId: number): Promise<Car | null> {
    return this.db.cars.findById(ownedCarId).lean<Car>().exec();
  }

  async repairAllCars(personaId: number): Promise<void> {
    await this.db.cars.updateMany({ personaId }, { $set: { durability: 100 } });
  }

  async updateBadges(personaId: number, badgeBundle: BadgeBundle): Promise<void> {
    // Everything is checked before the first write: Java's transaction kept all or nothing.
    for (const badge of badgeBundle.Badges) {
      if (badge.SlotId >= BADGE_SLOTS) {
        throw new Error(`Invalid SlotId: ${badge.SlotId}`);
      }
      if (!(await this.db.badgeDefinitions.exists({ _id: badge.BadgeDefinitionId }))) {
        throw new Error(`Invalid BadgeDefinitionId: ${badge.BadgeDefinitionId}`);
      }
    }
    for (const { SlotId: slot, BadgeDefinitionId: badgeDefinitionId } of badgeBundle.Badges) {
      const { matchedCount } = await this.db.personaBadges.updateOne(
        { personaId, slot },
        { $set: { badgeDefinitionId } },
      );
      if (matchedCount === 0) {
        await this.db.insert(this.db.personaBadges, { personaId, slot, badgeDefinitionId });
      }
    }
  }
}
