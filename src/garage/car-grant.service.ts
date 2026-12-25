// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { AchievementCommerceContext } from '../achievements/achievement-contexts.js';
import { AchievementService } from '../achievements/achievement.service.js';
import { Clock } from '../common/clock.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { Db } from '../database/db.service.js';
import type { BasketDefinition } from '../database/schemas/basket-definition.js';
import type { CarClasses } from '../database/schemas/car-classes.js';
import type { Car } from '../database/schemas/car.js';
import type { Persona } from '../database/schemas/persona.js';
import type { Product } from '../database/schemas/product.js';
import type { OwnedCarTrans } from '../xml/schema.generated.js';
import { unmarshal } from '../xml/xml.js';
import { CarDamageService } from './car-damage.service.js';
import { CarSlotService } from './car-slot.service.js';
import { InventoryService } from './inventory.service.js';
import { details2NewEntity, trans2Entity } from './owned-car-converter.js';
import { PerformanceService } from './performance.service.js';
import { ProductService } from './product.service.js';

const INSURANCE = 'INSURANCE_AMPLIFIER';

/** The car and amplifier part of Java's BasketBO, which item rewards need as well. */
@Injectable()
export class CarGrantService {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly products: ProductService,
    private readonly inventory: InventoryService,
    private readonly performance: PerformanceService,
    private readonly carSlots: CarSlotService,
    private readonly carDamage: CarDamageService,
    private readonly achievements: AchievementService,
  ) {}

  /** Throws where addCar would, so that a purchase can be refused before it is paid. */
  async assertCarGrantable(product: Product, personaId: number): Promise<void> {
    await this.readDefinition(product);
    // A rental never counts as the car one must have. A car of one's own has no expiry date.
    if (product.durationMinute > 0 && !(await this.db.cars.exists({ personaId, expirationDate: null }))) {
      throw new EngineError(EngineErrorCode.MissingRequiredEntitlements, true);
    }
  }

  async addCar(product: Product, persona: Persona): Promise<Car> {
    await this.assertCarGrantable(product, persona._id);
    const trans = await this.readDefinition(product);
    trans.Heat = 1;
    trans.Durability = 100;
    trans.CustomCar!.ResalePrice = product.resalePrice;
    const values: Partial<Car> = { personaId: persona._id, ownershipType: 'CustomizedCar', expirationDate: null };
    trans2Entity(trans, values);
    details2NewEntity(trans.CustomCar!, values);
    const isRental = product.durationMinute > 0;
    if (isRental) {
      values.expirationDate = new Date(this.clock.now().getTime() + product.durationMinute * 60_000);
      values.ownershipType = 'RentalCar';
    }
    await this.performance.calcNewCarClass(values as Car);
    const car = await this.db.insert(this.db.cars, values);
    if (isRental && (await this.canAddAmplifier(persona._id, INSURANCE))) {
      try {
        await this.addInsurance(persona);
      } catch (error) {
        await this.db.cars.deleteOne({ _id: car._id });
        throw error;
      }
    }
    await this.commitPurchase(persona, car, product);
    return car;
  }

  async canAddAmplifier(personaId: number, entitlementTag: string): Promise<boolean> {
    return !(await this.db.inventoryItems.exists({ personaId, entitlementTag }));
  }

  /** The insurance repairs all cars at once. */
  async addAmplifier(persona: Persona, product: Product): Promise<void> {
    // Looked up before anything is written.
    const amplifier = await this.db.amplifiers.findOne({ productId: product.productId }).lean();
    if (!amplifier) {
      throw new Error(`No amplifier for product ${product.productId}`);
    }
    await this.inventory.addInventoryItem(await this.inventory.getInventory(persona), product.productId);
    if (amplifier.ampType === 'INSURANCE') {
      for (const car of await this.carSlots.getPersonasCar(persona._id)) {
        if (car.durability < 100) {
          await this.carDamage.updateDurability(car, 100);
        }
      }
    }
  }

  private async addInsurance(persona: Persona): Promise<void> {
    const insurance = await this.products.findByEntitlementTag(INSURANCE);
    if (!insurance) {
      throw new Error(`No product with the tag ${INSURANCE}`);
    }
    await this.addAmplifier(persona, insurance);
  }

  /** The car of the product's basket definition. */
  private async readDefinition(product: Product): Promise<OwnedCarTrans> {
    const definition = await this.db.basketDefinitions.findById(product.productId).lean<BasketDefinition>();
    if (!definition) {
      throw new Error(`No basket definition for ${product.productId}`);
    }
    const trans = unmarshal('OwnedCarTrans', definition.ownedCarTrans);
    if (!trans.CustomCar) {
      throw new Error(`The basket definition of ${product.productId} has no car`);
    }
    return trans;
  }

  /** Only a car of a known class counts for the achievements. */
  private async commitPurchase(persona: Persona, car: Car, product: Product): Promise<void> {
    const carClass = car.name ? await this.db.carClasses.findById(car.name).lean<CarClasses>() : null;
    if (!carClass) {
      return;
    }
    const transaction = this.achievements.createTransaction(persona._id);
    transaction.add('COMMERCE', {
      persona,
      ownedCar: car,
      commerceCtx: new AchievementCommerceContext('CAR_PURCHASE', carClass, product),
    });
    await this.achievements.commitTransactionSafely(persona, transaction);
  }
}
