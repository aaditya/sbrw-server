import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Logger, Module } from '@nestjs/common';
import { ParameterService } from '../../src/account/parameter.service.js';
import type { TokenSession } from '../../src/account/token-session.js';
import { AchievementService } from '../../src/achievements/achievement.service.js';
import { ScriptingService } from '../../src/achievements/scripting.service.js';
import { EngineError, EngineErrorCode } from '../../src/common/engine-error.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import type { Product } from '../../src/database/schemas/product.js';
import { BasketService } from '../../src/garage/basket.service.js';
import { CarDamageService } from '../../src/garage/car-damage.service.js';
import { CarGrantService } from '../../src/garage/car-grant.service.js';
import { CarSlotService } from '../../src/garage/car-slot.service.js';
import { InventoryService } from '../../src/garage/inventory.service.js';
import { ItemRewardService } from '../../src/garage/item-reward.service.js';
import { PerformanceService } from '../../src/garage/performance.service.js';
import { ProductService } from '../../src/garage/product.service.js';
import { WalletService } from '../../src/garage/wallet.service.js';
import type { XmlInput } from '../../src/xml/xml.js';
import { insertAchievement } from '../support/achievement-fixtures.js';
import { insertCar, insertPersona, insertProduct } from '../support/garage-fixtures.js';
import { insertSeedCar } from '../support/garage-seed-rows.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

@Module({
  providers: [
    AchievementService,
    BasketService,
    CarDamageService,
    CarGrantService,
    CarSlotService,
    InventoryService,
    ItemRewardService,
    PerformanceService,
    ProductService,
    ScriptingService,
    WalletService,
  ],
})
class TestModule {}

let server: TestApp;
let baskets: BasketService;
let grants: CarGrantService;
let car: Product;
let insurance: Product;

const product = (productId: string, values: Partial<Product>) =>
  insertProduct(server.db, { productId, entitlementTag: productId, ...values });

before(async () => {
  server = await startTestApp({ seed: false, extra: [TestModule] });
  baskets = server.app.get(BasketService, { strict: false });
  grants = server.app.get(CarGrantService, { strict: false });
  ({ car, insurance } = await insertSeedCar(server.db));
  await server.db.parameters.create({ _id: 'MAX_CAR_SLOTS_FREE', value: '3' });
  await server.db.parameters.create({ _id: 'ENABLE_ECONOMY', value: 'true' });
  await server.app.get(ParameterService).loadParameters();
  const definition = (await server.db.basketDefinitions.findById('SRV-SCAR0').lean())!.ownedCarTrans;
  await server.db.basketDefinitions.create({ _id: 'RENT', ownedCarTrans: definition });
  await product('RENT', { productType: 'PRESETCAR', durationMinute: 60, price: 100 });
  await product('SRV-POWERUP0', { productType: 'POWERUP', price: 12_000, useCount: 15, hash: 21 });
  await product('SRV-REPAIR', { productType: 'REPAIR', price: 150 });
  await product('SRV-THREVIVE', { productType: 'AMPLIFIER', price: 48_000 });
  await product('SRV-PACK', { productType: 'BUNDLE', price: 50_000, entitlementTag: 'pack' });
  await product('SRV-BROKEN', { productType: 'BUNDLE', price: 50_000, entitlementTag: 'broken' });
  await server.db.insert(server.db.cardPacks, {
    entitlementTag: 'pack',
    items: [1, 2, 3, 4, 5].map((id) => ({ id, script: `generator.cashReward(${id})` })),
  });
  await server.db.insert(server.db.cardPacks, {
    entitlementTag: 'broken',
    items: [{ id: 1, script: "generator.generateSingleItem('SRV-POWERUP0')" }, { id: 2, script: 'e' }],
  });
  await insertAchievement(
    server.db,
    { _id: 90, category: 'COMMERCE', updateTrigger: 'commerceCtx.commerceTypeVal == 1', updateValue: '1' },
    [[900, 9, 1]],
  );
  await server.app.get(AchievementService, { strict: false }).loadData();
});
after(() => server.close());

const reload = async (persona: Persona) => (await server.db.personas.findById(persona._id).lean())!;
const wallet = async (persona: Persona) => {
  const { cash, boost } = await reload(persona);
  return [cash, boost];
};
const carsOf = (persona: Persona) => server.db.cars.find({ personaId: persona._id }).sort({ _id: 1 }).lean();
const itemsOf = (persona: Persona) => server.db.inventoryItems.find({ personaId: persona._id }).lean();
const found = (productId: string) => baskets.findProduct(productId).then((row) => row!);

async function driver(values: Partial<Persona> = {}): Promise<Persona> {
  return insertPersona(server.db, { cash: 350_000, ...values });
}

async function sessionOf(persona: Persona): Promise<TokenSession> {
  const user = (await server.db.users.findById(persona.userId).lean())!;
  return { user, allowedPersonaIds: new Set([persona._id]) } as unknown as TokenSession;
}

async function buyCar(persona: Persona, bought: Product) {
  const result: XmlInput<'CommerceResultTrans'> = {};
  const status = await baskets.buyCar(bought, persona, await sessionOf(persona), result);
  return { status, result };
}

test('buying a car', async () => {
  const persona = await driver();
  await insertCar(server.db, persona._id);
  const { status, result } = await buyCar(persona, car);
  assert.equal(status, 'Success');
  assert.deepEqual(await wallet(persona), [225_000, 0]);
  assert.equal((await reload(persona)).curCarIndex, 1);
  assert.equal(result.PurchasedCars!.OwnedCarTrans![0]!.Id, (await carsOf(persona))[1]!._id);
});

test('a car that cannot be bought costs nothing', async () => {
  const full = await driver();
  for (let index = 0; index < 3; index += 1) {
    await insertCar(server.db, full._id);
  }
  assert.equal((await buyCar(full, car)).status, 'Fail_InsufficientCarSlots');

  const poor = await driver({ cash: 100 });
  assert.equal((await buyCar(poor, car)).status, 'Fail_InsufficientFunds');

  const renter = await driver();
  assert.equal((await buyCar(renter, await found('RENT'))).status, 'Fail_MaxStackOrRentalLimit');
  assert.equal((await buyCar(renter, { ...car, enabled: false })).status, 'Fail_InsufficientFunds');
  assert.equal((await buyCar(renter, { ...car, premium: true })).status, 'Fail_InsufficientFunds');

  assert.deepEqual(await wallet(full), [350_000, 0]);
  assert.deepEqual(await wallet(poor), [100, 0]);
  assert.deepEqual(await wallet(renter), [350_000, 0]);
  assert.equal((await carsOf(renter)).length, 0);
});

test('a grant that fails gives the money back', async (t) => {
  // More than the maximum: the refund is what was taken, not clamped.
  const persona = await driver({ cash: 20_000_000 });
  t.mock.method(grants, 'addCar', async () => {
    throw new Error('the database is gone');
  });
  await assert.rejects(buyCar(persona, car), /the database is gone/);
  assert.deepEqual(await wallet(persona), [20_000_000, 0]);
});

test('a car purchase that fails after the car is made leaves no car', async (t) => {
  const persona = await driver();
  const update = server.db.personas.updateOne.bind(server.db.personas);
  t.mock.method(server.db.personas, 'updateOne', (...args: Parameters<typeof update>) => {
    if ((args[1] as { $set?: object }).$set) {
      throw new Error('the database is gone');
    }
    return update(...args);
  });
  await assert.rejects(buyCar(persona, car), /the database is gone/);
  assert.deepEqual([await wallet(persona), await carsOf(persona)], [[350_000, 0], []]);
});

test('a new car that cannot be removed again stays paid for, and the old index is written back', async (t) => {
  const persona = await driver();
  await insertCar(server.db, persona._id);
  const update = server.db.personas.updateOne.bind(server.db.personas);
  let failed = false;
  t.mock.method(server.db.personas, 'updateOne', (...args: Parameters<typeof update>) => {
    if (failed || !(args[1] as { $set?: object }).$set) {
      return update(...args);
    }
    failed = true;
    // Written, but the answer is lost.
    return update(...args).then(() => {
      throw new Error('the database is gone');
    });
  });
  t.mock.method(server.db.cars, 'deleteOne', () => {
    throw new Error('no delete');
  });
  const logged = t.mock.method(Logger.prototype, 'error', () => {});
  await assert.rejects(buyCar(persona, car), /the database is gone/);
  const cars = await carsOf(persona);
  assert.deepEqual([await wallet(persona), cars.length], [[225_000, 0], 2]);
  assert.deepEqual([(await reload(persona)).curCarIndex, persona.curCarIndex], [0, 0]);
  const line = String(logged.mock.calls[0]!.arguments[0]);
  assert.ok(line.includes(`car ${cars[1]!._id}`) && line.includes(`driver ${persona._id}`), line);
});

test('power-ups', async (t) => {
  const persona = await driver({ cash: 30_000 });
  assert.equal(await baskets.buyPowerups('SRV-POWERUP0', persona), 'Success');
  assert.equal(await baskets.buyPowerups('SRV-POWERUP0', persona), 'Success');
  assert.deepEqual((await itemsOf(persona)).map((item) => item.remainingUseCount), [30]);
  assert.equal(await baskets.buyPowerups('SRV-POWERUP0', persona), 'Fail_InsufficientFunds');
  assert.equal(await baskets.buyPowerups('SRV-POWERUP-NONE', persona), 'Fail_InvalidBasket');
  assert.deepEqual(await wallet(persona), [6000, 0]);

  const parameters = server.app.get(ParameterService);
  const original = parameters.getBoolParam.bind(parameters);
  t.mock.method(parameters, 'getBoolParam', (name: string) => name !== 'ENABLE_ECONOMY' && original(name));
  assert.equal(await baskets.buyPowerups('SRV-POWERUP0', await driver()), 'Fail_InsufficientFunds');
});

test('repairing the car', async () => {
  const persona = await driver({ cash: 700 });
  const own = await insertCar(server.db, persona._id, { durability: 95 });
  assert.equal(await baskets.repairCar('SRV-REPAIR', persona), 'Fail_InsufficientFunds');
  assert.equal((await carsOf(persona))[0]!.durability, 95);
  await server.db.personas.updateOne({ _id: persona._id }, { $set: { cash: 1000 } });
  persona.cash = 1000;
  assert.equal(await baskets.repairCar('SRV-REPAIR', persona), 'Success');
  assert.deepEqual(await wallet(persona), [250, 0]);
  assert.equal((await server.db.cars.findById(own._id).lean())!.durability, 100);
  assert.equal(await baskets.repairCar('SRV-REPAIR', persona), 'Success');
  assert.deepEqual(await wallet(persona), [250, 0]);
});

test('the insurance is paid in boost, is owned once and repairs all cars', async () => {
  const persona = await driver({ boost: 5000 });
  await insertCar(server.db, persona._id, { durability: 10 });
  await insertCar(server.db, persona._id, { durability: 0 });
  assert.equal(await baskets.buyAmplifier(persona, insurance.productId), 'Success');
  assert.deepEqual(await wallet(persona), [350_000, 2863]);
  assert.deepEqual((await carsOf(persona)).map((row) => row.durability), [100, 100]);
  assert.equal(await baskets.buyAmplifier(persona, insurance.productId), 'Fail_MaxAllowedPurchasesForThisProduct');
  assert.deepEqual(await wallet(persona), [350_000, 2863]);
  assert.equal(await baskets.buyAmplifier(persona, 'NONE'), 'Fail_InvalidBasket');
});

test('a currency nobody knows', async () => {
  const persona = await driver();
  const strange = { ...car, currency: 'GOLD' };
  await assert.rejects(
    buyCar(persona, strange),
    (error: unknown) => error instanceof EngineError && error.code === EngineErrorCode.UnspecifiedError,
  );
  assert.deepEqual(await wallet(persona), [350_000, 0]);
});

test('reviving the treasure hunt', async () => {
  const persona = await driver({ cash: 50_000 });
  await server.db.treasureHunts.create({ _id: persona._id, isStreakBroken: true });
  assert.equal(await baskets.reviveTreasureHunt('SRV-THREVIVE', persona), 'Success');
  assert.equal((await server.db.treasureHunts.findById(persona._id).lean())!.isStreakBroken, false);
  assert.deepEqual(await wallet(persona), [2000, 0]);
});

test('a bundle is one price for all of it', async (t) => {
  t.mock.method(Logger.prototype, 'error', () => {});
  const persona = await driver({ cash: 100_000 });
  const result: XmlInput<'CommerceResultTrans'> = {};
  assert.equal(await baskets.buyBundle('SRV-PACK', persona, result), 'Success');
  assert.equal(result.CommerceItems!.CommerceItemTrans!.length, 5);
  assert.deepEqual(await wallet(persona), [50_015, 0]);
  const progress = await server.db.personaAchievements.findOne({ personaId: persona._id, achievementId: 90 }).lean();
  assert.equal(progress!.currentValue, 1);

  await assert.rejects(
    baskets.buyBundle('SRV-BROKEN', persona, {}),
    (error: unknown) => error instanceof EngineError && error.code === EngineErrorCode.LuckyDrawCouldNotDrawProduct,
  );
  assert.deepEqual(await wallet(persona), [50_015, 0]);
  assert.equal((await itemsOf(persona)).length, 0);
  assert.equal(await baskets.buyBundle('NONE', persona, {}), 'Fail_InvalidBasket');
});

test('selling a car', async () => {
  const persona = await driver({ cash: 0 });
  const session = await sessionOf(persona);
  const first = await insertCar(server.db, persona._id, { resalePrice: 62_500, expirationDate: null });
  assert.equal(await baskets.sellCar(session, persona._id, first._id), false);

  const second = await insertCar(server.db, persona._id, { resalePrice: 100 });
  const rental = await insertCar(server.db, persona._id, {
    ownershipType: 'RentalCar',
    expirationDate: new Date('2030-01-01'),
  });
  assert.equal(await baskets.sellCar(session, persona._id, rental._id), false);
  assert.equal(await baskets.sellCar(session, persona._id, 999_999), false);

  const stranger = await driver();
  const theirs = await insertCar(server.db, stranger._id);
  await assert.rejects(
    baskets.sellCar(session, persona._id, theirs._id),
    (error: unknown) => error instanceof EngineError && error.code === EngineErrorCode.CarNotOwnedByDriver,
  );
  await assert.rejects(
    baskets.sellCar(session, stranger._id, theirs._id),
    (error: unknown) =>
      error instanceof EngineError && error.code === EngineErrorCode.RemotePersonaDoesNotBelongToUser,
  );

  await server.db.personas.updateOne({ _id: persona._id }, { $set: { curCarIndex: 2 } });
  const sold = await Promise.all([
    baskets.sellCar(session, persona._id, first._id),
    baskets.sellCar(session, persona._id, first._id),
  ]);
  assert.deepEqual(sold.sort(), [false, true]);
  assert.deepEqual(await wallet(persona), [62_500, 0]);
  assert.equal((await reload(persona)).curCarIndex, 1);
  assert.deepEqual((await carsOf(persona)).map((row) => row._id), [second._id, rental._id]);

  await insertCar(server.db, persona._id);
  await server.db.personas.updateOne({ _id: persona._id }, { $set: { curCarIndex: 0 } });
  assert.equal(await baskets.sellCar(session, persona._id, second._id), true);
  assert.equal((await reload(persona)).curCarIndex, 1);
});
