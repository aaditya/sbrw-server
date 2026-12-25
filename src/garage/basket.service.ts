// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable, Logger } from '@nestjs/common';
import { DriverPersonaService } from '../account/driver-persona.service.js';
import { ParameterService } from '../account/parameter.service.js';
import { PersonaService } from '../account/persona.service.js';
import { TokenSessionService } from '../account/token-session.service.js';
import type { TokenSession } from '../account/token-session.js';
import { AchievementCommerceContext } from '../achievements/achievement-contexts.js';
import { AchievementService } from '../achievements/achievement.service.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { toInt } from '../common/java-number.js';
import { Db } from '../database/db.service.js';
import type { CardPack } from '../database/schemas/card-pack.js';
import type { Car } from '../database/schemas/car.js';
import type { Persona } from '../database/schemas/persona.js';
import type { Product } from '../database/schemas/product.js';
import type { CommerceResultStatus } from '../xml/schema.generated.js';
import type { XmlInput } from '../xml/xml.js';
import { CarDamageService } from './car-damage.service.js';
import { CarGrantService } from './car-grant.service.js';
import { CarSlotService } from './car-slot.service.js';
import { InventoryService } from './inventory.service.js';
import { ItemRewardService } from './item-reward.service.js';
import { entity2Trans } from './owned-car-converter.js';
import { ProductService } from './product.service.js';
import { WalletService } from './wallet.service.js';

const RENTAL = 'rentalcar';

/** A grant failed but what was bought could not be taken away again, so the money is not given back. */
class DebitKept extends Error {}

/** Buying from the store and selling cars. */
@Injectable()
export class BasketService {
  private readonly logger = new Logger('Basket');

  constructor(
    private readonly db: Db,
    private readonly parameters: ParameterService,
    private readonly sessions: TokenSessionService,
    private readonly personas: PersonaService,
    private readonly drivers: DriverPersonaService,
    private readonly products: ProductService,
    private readonly wallet: WalletService,
    private readonly inventory: InventoryService,
    private readonly carGrants: CarGrantService,
    private readonly carSlots: CarSlotService,
    private readonly carDamage: CarDamageService,
    private readonly itemRewards: ItemRewardService,
    private readonly achievements: AchievementService,
  ) {}

  findProduct(productId: string): Promise<Product | null> {
    return this.products.findByProductId(productId);
  }

  /** Costs the product's price for each point of durability that is missing. */
  async repairCar(productId: string, persona: Persona): Promise<CommerceResultStatus> {
    const product = await this.findProduct(productId);
    if (!product) {
      return 'Fail_InvalidBasket';
    }
    const car = await this.personas.getDefaultCarEntity(persona._id);
    if (!car) {
      throw new Error(`Driver ${persona._id} has no car to repair`);
    }
    const price = toInt(Math.fround(product.price * (100 - car.durability)));
    return this.purchase(persona, product, price, () => this.carDamage.updateDurability(car, 100));
  }

  async buyPowerups(productId: string, persona: Persona): Promise<CommerceResultStatus> {
    if (!this.parameters.getBoolParam('ENABLE_ECONOMY')) {
      return 'Fail_InsufficientFunds';
    }
    const product = await this.findProduct(productId);
    if (!product) {
      return 'Fail_InvalidBasket';
    }
    return this.purchase(persona, product, product.price, async () => {
      const inventory = await this.inventory.getInventory(persona);
      await this.inventory.addStackedInventoryItem(inventory, productId, product.useCount);
    });
  }

  async buyCar(
    product: Product,
    persona: Persona,
    session: TokenSession,
    result: XmlInput<'CommerceResultTrans'>,
  ): Promise<CommerceResultStatus> {
    if ((await this.carSlots.countPersonasCar(persona._id)) >= this.parameters.getCarLimit(session.user)) {
      return 'Fail_InsufficientCarSlots';
    }
    try {
      return await this.purchase(
        persona,
        product,
        product.price,
        async () => {
          const car = await this.carGrants.addCar(product, persona);
          const previousCarIndex = persona.curCarIndex;
          try {
            const curCarIndex = (await this.carSlots.countPersonasCar(persona._id)) - 1;
            const owned = entity2Trans(car);
            await this.db.personas.updateOne({ _id: persona._id }, { $set: { curCarIndex } });
            persona.curCarIndex = curCarIndex;
            result.PurchasedCars = { OwnedCarTrans: [owned] };
          } catch (error) {
            await this.takeBackCar(car, persona, previousCarIndex, error);
          }
        },
        () => this.carGrants.assertCarGrantable(product, persona._id),
      );
    } catch (error) {
      // As Java: a car the game refuses, such as a rental without a car of one's own.
      if (error instanceof EngineError && error.code !== EngineErrorCode.UnspecifiedError) {
        return 'Fail_MaxStackOrRentalLimit';
      }
      throw error;
    }
  }

  /** Always throws: the error itself, or DebitKept around it if the driver still has the car. */
  private async takeBackCar(car: Car, persona: Persona, previousCarIndex: number, error: unknown): Promise<never> {
    let removed = true;
    // The car goes before the money comes back.
    try {
      await this.db.cars.deleteOne({ _id: car._id });
    } catch (failed) {
      removed = false;
      this.logger.error(`Could not remove car ${car._id} of driver ${persona._id}, so it stays paid: ${nameOf(failed)}`);
    }
    // Written back even if the new index seems not to have been stored: only the answer may be lost.
    try {
      await this.db.personas.updateOne({ _id: persona._id }, { $set: { curCarIndex: previousCarIndex } });
      persona.curCarIndex = previousCarIndex;
    } catch (failed) {
      this.logger.error(`Could not put back the car index of driver ${persona._id}: ${nameOf(failed)}`);
    }
    throw removed ? error : new DebitKept('The car could not be removed', { cause: error });
  }

  /** All rewards are drawn before the debit, so that a broken one costs nothing. */
  async buyBundle(
    productId: string,
    persona: Persona,
    result: XmlInput<'CommerceResultTrans'>,
  ): Promise<CommerceResultStatus> {
    const product = await this.findProduct(productId);
    if (!product) {
      return 'Fail_InvalidBasket';
    }
    const rewards: Awaited<ReturnType<ItemRewardService['rollRewards']>>[] = [];
    const status = await this.purchase(
      persona,
      product,
      product.price,
      async () => {
        for (const reward of rewards) {
          this.itemRewards.convertRewards(await this.itemRewards.grantRewards(persona, reward), result);
        }
      },
      async () => {
        const pack = await this.db.cardPacks
          .findOne({ entitlementTag: product.entitlementTag })
          .sort({ _id: 1 })
          .lean<CardPack>();
        if (!pack) {
          throw new EngineError(EngineErrorCode.LuckyDrawCouldNotDrawProduct, true);
        }
        for (const { script } of pack.items) {
          rewards.push(await this.itemRewards.rollRewards(persona, script));
        }
      },
    );
    if (status === 'Success') {
      const transaction = this.achievements.createTransaction(persona._id);
      transaction.add('COMMERCE', {
        persona,
        commerceCtx: new AchievementCommerceContext('BUNDLE_PURCHASE', null, product),
      });
      await this.achievements.commitTransactionSafely(persona, transaction);
    }
    return status;
  }

  async reviveTreasureHunt(productId: string, persona: Persona): Promise<CommerceResultStatus> {
    const product = await this.findProduct(productId);
    if (!product) {
      return 'Fail_InvalidBasket';
    }
    return this.purchase(persona, product, product.price, async () => {
      const { matchedCount } = await this.db.treasureHunts.updateOne(
        { _id: persona._id },
        { $set: { isStreakBroken: false } },
      );
      if (matchedCount === 0) {
        throw new Error(`Driver ${persona._id} has no treasure hunt`);
      }
    });
  }

  async buyAmplifier(persona: Persona, productId: string): Promise<CommerceResultStatus> {
    const product = await this.findProduct(productId);
    if (!product) {
      return 'Fail_InvalidBasket';
    }
    if (!(await this.carGrants.canAddAmplifier(persona._id, product.entitlementTag))) {
      return 'Fail_MaxAllowedPurchasesForThisProduct';
    }
    return this.purchase(persona, product, product.price, () => this.carGrants.addAmplifier(persona, product));
  }

  /** False: there is no such car, it is a rental, or it is the last car of the driver's own. */
  async sellCar(session: TokenSession, personaId: number, serialNumber: number | null): Promise<boolean> {
    this.sessions.verifyPersonaOwnership(session, personaId);
    const car = serialNumber === null ? null : await this.personas.getCarByOwnedCarId(serialNumber);
    if (!car || car.ownershipType.toLowerCase() === RENTAL) {
      return false;
    }
    const persona = await this.personas.getPersonaById(personaId);
    if (!persona || !(await this.removeCar(persona, car._id))) {
      return false;
    }
    try {
      await this.drivers.creditCash(personaId, car.resalePrice);
    } catch (error) {
      await this.db.cars.create(car);
      await this.db.personas.updateOne({ _id: personaId }, { $set: { curCarIndex: persona.curCarIndex } });
      throw error;
    }
    return true;
  }

  /** True if this call removed the car. */
  async removeCar(persona: Persona, serialNumber: number): Promise<boolean> {
    const car = await this.personas.getCarByOwnedCarId(serialNumber);
    if (!car) {
      return false;
    }
    if (car.personaId !== persona._id) {
      throw new EngineError(EngineErrorCode.CarNotOwnedByDriver, false);
    }
    const ownCars = await this.db.cars.countDocuments({ personaId: persona._id, expirationDate: null });
    // One car of the driver's own has to stay; selling a rental needs one to be there.
    if (ownCars <= (car.ownershipType.toLowerCase() === RENTAL ? 0 : 1)) {
      return false;
    }
    if (!(await this.db.cars.findOneAndDelete({ _id: car._id }).lean<Car>())) {
      return false;
    }
    const curCarIndex =
      persona.curCarIndex > 0 ? persona.curCarIndex - 1 : (await this.carSlots.countPersonasCar(persona._id)) - 1;
    await this.db.personas.updateOne({ _id: persona._id }, { $set: { curCarIndex } });
    return true;
  }

  /**
   * Check, debit, grant; the debit is given back if the grant fails. prepare runs for a driver who can pay, before
   * anything is written. The row's cash and boost follow the debit.
   */
  private async purchase(
    persona: Persona,
    product: Product,
    price: number,
    grant: () => Promise<void>,
    prepare?: () => Promise<void>,
  ): Promise<CommerceResultStatus> {
    if (!product.enabled || (product.premium && !(await this.isPremium(persona)))) {
      return 'Fail_InsufficientFunds';
    }
    if (product.currency !== 'CASH' && product.currency !== '_NS') {
      throw new EngineError(EngineErrorCode.UnspecifiedError, true);
    }
    const currency = product.currency === 'CASH' ? 'cash' : 'boost';
    if (persona[currency] < price) {
      return 'Fail_InsufficientFunds';
    }
    await prepare?.();
    const paid = await this.wallet.change(persona._id, { [currency]: -price });
    if (!paid) {
      return 'Fail_InsufficientFunds';
    }
    persona.cash = paid.cash;
    persona.boost = paid.boost;
    try {
      await grant();
    } catch (error) {
      if (error instanceof DebitKept) {
        throw error.cause;
      }
      await this.wallet.refund(persona._id, { [currency]: price });
      throw error;
    }
    return 'Success';
  }

  private async isPremium(persona: Persona): Promise<boolean> {
    return (await this.db.users.findById(persona.userId).lean())?.premium ?? false;
  }
}

function nameOf(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown error';
}
