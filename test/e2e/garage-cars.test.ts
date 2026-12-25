import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Module } from '@nestjs/common';
import { ParameterService } from '../../src/account/parameter.service.js';
import type { Car } from '../../src/database/schemas/car.js';
import { CarDamageService } from '../../src/garage/car-damage.service.js';
import { CarSlotService, DefaultCarSource } from '../../src/garage/car-slot.service.js';
import { PerformanceService } from '../../src/garage/performance.service.js';
import { FakeClock } from '../support/fake-clock.js';
import { insertCar, insertPersona, insertProduct } from '../support/garage-fixtures.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

/** The default car of each driver, as area A's PersonaService would give it. */
const defaultCars = new Map<number, Car>();

@Module({
  providers: [
    PerformanceService,
    CarDamageService,
    CarSlotService,
    {
      provide: DefaultCarSource,
      useValue: { getDefaultCarEntity: async (personaId: number) => defaultCars.get(personaId) ?? null },
    },
  ],
})
class TestModule {}

const SX = -701871184;
const SCIROCCO = -1965895939;
const PART = 1001;

const clock = new FakeClock();
let server: TestApp;
let performanceService: PerformanceService;
let damage: CarDamageService;
let slots: CarSlotService;

async function setParameter(name: string, value: string): Promise<void> {
  await server.db.parameters.updateOne({ _id: name }, { $set: { value } }, { upsert: true });
  await server.app.get(ParameterService).loadParameters();
}

before(async () => {
  server = await startTestApp({ seed: false, extra: [TestModule], clock });
  performanceService = server.app.get(PerformanceService, { strict: false });
  damage = server.app.get(CarDamageService, { strict: false });
  slots = server.app.get(CarSlotService, { strict: false });
  // Copied from the seed.
  await server.db.carClasses.create([
    {
      _id: '200sx', manufactor: 'NISSAN', hash: SX,
      tsStock: 153, tsVar1: 785, tsVar2: 721, tsVar3: 876,
      acStock: 212, acVar1: 777, acVar2: 823, acVar3: 773,
      haStock: 322, haVar1: 420, haVar2: 402, haVar3: 424,
    },
    {
      _id: 'scirocco', manufactor: 'VOLKSWAGEN', hash: SCIROCCO,
      tsStock: 205, tsVar1: 782, tsVar2: 716, tsVar3: 877,
      acStock: 290, acVar1: 732, acVar2: 797, acVar3: 765,
      haStock: 144, haVar1: 338, haVar2: 304, haVar3: 324,
    },
  ]);
  for (const [hash, topSpeed, accel, handling] of [[PART, 2, 2, 0], [1060, 60, 60, 60], [1100, 100, 100, 100]]) {
    await insertProduct(server.db, { productType: 'PERFORMANCEPART', hash, topSpeed, accel, handling });
  }
  await setParameter('ENABLE_CAR_DAMAGE', 'true');
});
after(() => server.close());

const parts = (...hashes: number[]) => hashes.map((performancePartAttribHash) => ({ performancePartAttribHash }));

test('rating and class of a car', async (t) => {
  const { _id: personaId } = await insertPersona(server.db);
  const car = await insertCar(server.db, personaId);
  const rate = async (physicsProfileHash: number, hashes: number[]) => {
    const rated = { ...car, physicsProfileHash, performanceParts: parts(...hashes) };
    await performanceService.calcNewCarClass(rated);
    return [rated.rating, rated.carClassHash];
  };
  assert.deepEqual(await rate(SX, []), [229, 872416321]);
  assert.deepEqual(await rate(SX, [PART]), [245, 872416321]);
  assert.deepEqual(await rate(SX, [1060]), [586, -406473455]);
  assert.deepEqual(await rate(SX, [1100]), [666, -405837480]);
  assert.deepEqual(await rate(SCIROCCO, []), [213, 872416321]);
  assert.deepEqual(await rate(SCIROCCO, [PART]), [229, 872416321]);
  assert.deepEqual(await rate(12345, [PART]), [0, 0]);
  assert.deepEqual(await rate(SX, [999]), [229, 872416321]);

  const find = t.mock.method(server.db.products, 'find');
  await rate(SX, [PART, PART, 999]);
  assert.equal(find.mock.callCount(), 1);
});

async function scirocco(durability = 100) {
  const persona = await insertPersona(server.db);
  const car = await insertCar(server.db, persona._id, {
    physicsProfileHash: SCIROCCO,
    performanceParts: parts(PART),
    carClassHash: 872416321,
    rating: 229,
    durability,
  });
  return { personaId: persona._id, car };
}

const stored = async (car: Car) => (await server.db.cars.findById(car._id).lean())!;

test('an event damages the car by 5, a drag by 2', async () => {
  const { personaId, car } = await scirocco();
  assert.equal(await damage.induceCarDamage(personaId, { CarId: car._id }, { eventModeId: 4 }), 95);
  assert.equal(await damage.induceCarDamage(personaId, { CarId: car._id }, { eventModeId: 19 }), 93);
  assert.equal((await stored(car)).durability, 93);
});

test('a wrecked car is rated without its parts until it is repaired', async () => {
  const { personaId, car } = await scirocco(3);
  assert.equal(await damage.induceCarDamage(personaId, { CarId: car._id }, { eventModeId: 4 }), 0);
  const wrecked = await stored(car);
  assert.deepEqual([wrecked.durability, wrecked.rating], [0, 213]);
  await damage.updateDurability(wrecked, 100);
  const repaired = await stored(car);
  assert.deepEqual([repaired.durability, repaired.rating, wrecked.rating], [100, 229, 229]);
});

test('no damage with insurance, when off, or to a car that is not the driver\'s', async (t) => {
  const insured = await scirocco();
  await server.db.insert(server.db.inventoryItems, {
    inventoryId: 1,
    personaId: insured.personaId,
    productId: 'insurance',
    status: 'ACTIVE',
    entitlementTag: 'INSURANCE_AMPLIFIER',
  });
  const other = await scirocco();
  const writes = t.mock.method(server.db.cars, 'updateOne');
  const hit = (personaId: number, CarId: number) =>
    damage.induceCarDamage(personaId, { CarId }, { eventModeId: 4 });
  assert.equal(await hit(insured.personaId, insured.car._id), 100);
  assert.equal(await hit(insured.personaId, other.car._id), 100);
  assert.equal(await hit(other.personaId, 999_999), 100);
  await setParameter('ENABLE_CAR_DAMAGE', 'false');
  t.after(() => setParameter('ENABLE_CAR_DAMAGE', 'true'));
  assert.equal(await hit(other.personaId, other.car._id), 100);
  assert.equal(writes.mock.callCount(), 0);
});

test('the cars of a driver, in order, with a class of 0 calculated and saved', async () => {
  const { _id: personaId } = await insertPersona(server.db);
  const first = await insertCar(server.db, personaId, { physicsProfileHash: SCIROCCO, carClassHash: 0 });
  const second = await insertCar(server.db, personaId, { carClassHash: 1 });
  assert.deepEqual((await slots.getPersonasCar(personaId)).map((car) => [car._id, car.rating]), [
    [first._id, 213],
    [second._id, 0],
  ]);
  assert.equal((await stored(first)).carClassHash, 872416321);
  assert.equal(await slots.countPersonasCar(personaId), 2);

  assert.deepEqual(await slots.getDefaultCar(personaId), {});
  defaultCars.set(personaId, first);
  assert.equal((await slots.getDefaultCar(personaId)).Id, first._id);
});

test('an expired rental is removed within a minute', async () => {
  const { _id: personaId } = await insertPersona(server.db);
  const rental = await insertCar(server.db, personaId, { expirationDate: new Date(clock.now().getTime() + 1000) });
  const owned = await insertCar(server.db, personaId);
  await clock.advance(60_000);
  const left = await server.db.cars.find({ personaId }).lean();
  assert.deepEqual(left.map((car) => car._id), [owned._id]);
  assert.notEqual(rental._id, owned._id);
});
