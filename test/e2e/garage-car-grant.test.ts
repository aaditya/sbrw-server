import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Module } from '@nestjs/common';
import { AchievementService } from '../../src/achievements/achievement.service.js';
import { ScriptingService } from '../../src/achievements/scripting.service.js';
import { EngineError, EngineErrorCode } from '../../src/common/engine-error.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import type { Product } from '../../src/database/schemas/product.js';
import { CarDamageService } from '../../src/garage/car-damage.service.js';
import { CarGrantService } from '../../src/garage/car-grant.service.js';
import { CarSlotService } from '../../src/garage/car-slot.service.js';
import { InventoryService } from '../../src/garage/inventory.service.js';
import { PerformanceService } from '../../src/garage/performance.service.js';
import { ProductService } from '../../src/garage/product.service.js';
import { insertAchievement } from '../support/achievement-fixtures.js';
import { FakeClock } from '../support/fake-clock.js';
import { insertCar, insertPersona, insertProduct } from '../support/garage-fixtures.js';
import { insertSeedCar } from '../support/garage-seed-rows.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

@Module({
  providers: [
    AchievementService,
    ScriptingService,
    CarDamageService,
    CarGrantService,
    CarSlotService,
    InventoryService,
    PerformanceService,
    ProductService,
  ],
})
class TestModule {}

const clock = new FakeClock();
let server: TestApp;
let grants: CarGrantService;
let car: Product;
let rental: Product;

before(async () => {
  server = await startTestApp({ seed: false, extra: [TestModule], clock });
  grants = server.app.get(CarGrantService, { strict: false });
  ({ car } = await insertSeedCar(server.db));
  rental = await insertProduct(server.db, {
    productId: 'RENT', productType: 'PRESETCAR', durationMinute: 1440, resalePrice: 10,
  });
  const definition = (await server.db.basketDefinitions.findById('SRV-SCAR0').lean())!.ownedCarTrans;
  await server.db.basketDefinitions.create({ _id: 'RENT', ownedCarTrans: definition });
  await insertAchievement(
    server.db,
    { _id: 15, category: 'COMMERCE', updateTrigger: 'commerceCtx.commerceTypeVal == 0', updateValue: '1' },
    [[71, 2, 5]],
  );
  await server.app.get(AchievementService, { strict: false }).loadData();
});
after(() => server.close());

const carsOf = (persona: Persona) => server.db.cars.find({ personaId: persona._id }).sort({ _id: 1 }).lean();
const progressOf = (persona: Persona) => server.db.personaAchievements.find({ personaId: persona._id }).lean();
const insuranceOf = (persona: Persona) =>
  server.db.inventoryItems.countDocuments({ personaId: persona._id, entitlementTag: 'INSURANCE_AMPLIFIER' });

test('a bought car', async () => {
  const persona = await insertPersona(server.db);
  const granted = await grants.addCar(car, persona);
  const [stored] = await carsOf(persona);
  assert.equal(stored!._id, granted._id);
  assert.deepEqual(
    [
      stored!.name, stored!.paints.length, stored!.rating, stored!.carClassHash, stored!.durability, stored!.heat,
      stored!.resalePrice, stored!.ownershipType, stored!.expirationDate,
    ],
    ['scirocco', 6, 213, 872416321, 100, 1, 62_500, 'CustomizedCar', null],
  );
  assert.deepEqual((await progressOf(persona)).map((row) => row.currentValue), [1]);
});

test('a car of an unknown class counts for no achievement', async (t) => {
  await server.db.carClasses.updateOne({ _id: 'scirocco' }, { $set: { hash: 1 } });
  const carClass = (await server.db.carClasses.findById('scirocco').lean())!;
  await server.db.carClasses.deleteOne({ _id: 'scirocco' });
  t.after(() => server.db.carClasses.create({ ...carClass, hash: -1965895939 }));
  const persona = await insertPersona(server.db);
  await grants.addCar(car, persona);
  assert.equal((await progressOf(persona)).length, 0);
});

test('a rental needs a car of one\'s own', async () => {
  const persona = await insertPersona(server.db);
  await assert.rejects(
    grants.addCar(rental, persona),
    (error: unknown) => error instanceof EngineError && error.code === EngineErrorCode.MissingRequiredEntitlements,
  );
  assert.equal((await carsOf(persona)).length, 0);
});

test('a rental brings the insurance and repairs the cars', async () => {
  const persona = await insertPersona(server.db);
  const own = await insertCar(server.db, persona._id, { physicsProfileHash: -1965895939, durability: 0 });
  await grants.addCar(rental, persona);
  await grants.addCar(rental, persona);
  const [repaired, rented] = await carsOf(persona);
  assert.equal(repaired!._id, own._id);
  assert.deepEqual([repaired!.durability, repaired!.rating], [100, 213]);
  assert.equal(rented!.ownershipType, 'RentalCar');
  assert.equal(rented!.expirationDate!.getTime(), clock.now().getTime() + 1440 * 60_000);
  assert.equal(await insuranceOf(persona), 1);
});

test('a product without a readable basket definition cannot be granted', async () => {
  const persona = await insertPersona(server.db);
  const unknown = await insertProduct(server.db, { productId: 'NONE', productType: 'PRESETCAR' });
  const broken = await insertProduct(server.db, { productId: 'BROKEN', productType: 'PRESETCAR' });
  await server.db.basketDefinitions.create({ _id: 'BROKEN', ownedCarTrans: '<OwnedCarTrans><CustomCar>' });
  for (const product of [unknown, broken]) {
    await assert.rejects(grants.assertCarGrantable(product, persona._id));
  }
  assert.equal((await carsOf(persona)).length, 0);
});

test('an amplifier can be owned once', async () => {
  const persona = await insertPersona(server.db);
  assert.equal(await grants.canAddAmplifier(persona._id, 'INSURANCE_AMPLIFIER'), true);
  const insurance = await server.app.get(ProductService, { strict: false }).findByProductId('SRV-AMP-INSURANCE');
  await grants.addAmplifier(persona, insurance!);
  assert.equal(await grants.canAddAmplifier(persona._id, 'INSURANCE_AMPLIFIER'), false);
});
