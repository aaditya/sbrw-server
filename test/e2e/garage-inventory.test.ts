import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Module } from '@nestjs/common';
import { AccountHooks } from '../../src/account/account-hooks.js';
import { ParameterService } from '../../src/account/parameter.service.js';
import { EngineError, EngineErrorCode } from '../../src/common/engine-error.js';
import type { Inventory } from '../../src/database/schemas/inventory.js';
import type { Product } from '../../src/database/schemas/product.js';
import { InventoryService } from '../../src/garage/inventory.service.js';
import { ProductService } from '../../src/garage/product.service.js';
import { FakeClock } from '../support/fake-clock.js';
import { insertPersona, insertProduct } from '../support/garage-fixtures.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

@Module({ providers: [InventoryService, ProductService] })
class TestModule {}

const WEEK_MS = 7 * 24 * 60 * 60_000;

const clock = new FakeClock();
let server: TestApp;
let inventories: InventoryService;
let perf: Product;
let powerup: Product;
let amplifier: Product;

async function setParameter(name: string, value: string): Promise<void> {
  await server.db.parameters.updateOne({ _id: name }, { $set: { value } }, { upsert: true });
  await server.app.get(ParameterService).loadParameters();
}

before(async () => {
  server = await startTestApp({ seed: false, extra: [TestModule], clock });
  inventories = server.app.get(InventoryService, { strict: false });
  perf = await insertProduct(server.db, {
    productId: 'PERF', productType: 'PERFORMANCEPART', entitlementTag: 'perf', hash: 783812074, useCount: 1,
    resalePrice: 2500,
  });
  powerup = await insertProduct(server.db, {
    productId: 'P0', productType: 'POWERUP', entitlementTag: 'nos', hash: -537557654, useCount: 15, resalePrice: 300,
  });
  amplifier = await insertProduct(server.db, {
    productId: 'AMP', productType: 'AMPLIFIER', entitlementTag: 'INSURANCE_AMPLIFIER', hash: 5, useCount: 1,
    durationMinute: 10080,
  });
  await setParameter('STARTING_INVENTORY_ITEMS', 'P0|15;AMP|1');
  await setParameter('STARTING_INVENTORY_PERF_SLOTS', '100');
  await setParameter('STARTING_INVENTORY_SKILL_SLOTS', '150');
  await setParameter('STARTING_INVENTORY_VISUAL_SLOTS', '200');
});
after(() => server.close());

const engineError = (code: EngineErrorCode) => (error: unknown) =>
  error instanceof EngineError && error.code === code;

/** A driver with an inventory without the starting items. */
async function empty(capacity = 100): Promise<Inventory> {
  const { _id: personaId } = await insertPersona(server.db);
  return server.db.insert(server.db.inventories, {
    personaId,
    performancePartsCapacity: capacity,
    skillModPartsCapacity: 150,
    visualPartsCapacity: 200,
  });
}

const rowsOf = (inventory: Inventory) =>
  server.db.inventoryItems.find({ inventoryId: inventory._id }).sort({ _id: 1 }).lean();
const usedPerf = async (inventory: Inventory) =>
  (await server.db.inventories.findById(inventory._id).lean())!.performancePartsUsedSlotCount;
const cashOf = async (personaId: number) => (await server.db.personas.findById(personaId).lean())!.cash;

test('a new driver gets the starting items', async () => {
  const persona = await insertPersona(server.db);
  await server.app.get(AccountHooks).personaCreated(persona);
  const inventory = await inventories.getInventory(persona);
  assert.deepEqual(
    [inventory.performancePartsCapacity, inventory.skillModPartsCapacity, inventory.visualPartsCapacity],
    [100, 150, 200],
  );
  const rows = await rowsOf(inventory);
  assert.deepEqual(rows.map((row) => [row.productId, row.remainingUseCount]), [['P0', 15], ['AMP', 1]]);
  assert.equal(rows[1]!.expirationDate!.getTime(), clock.now().getTime() + WEEK_MS);
  assert.equal((await inventories.getClientInventory(inventory)).InventoryItems!.InventoryItemTrans!.length, 2);
});

test('the inventory is created once', async () => {
  const persona = await insertPersona(server.db);
  const [first, second] = [await inventories.getInventory(persona), await inventories.getInventory(persona)];
  assert.equal(first._id, second._id);
  assert.equal(await server.db.inventories.countDocuments({ personaId: persona._id }), 1);
});

test('starting items without a count are refused', async (t) => {
  await setParameter('STARTING_INVENTORY_ITEMS', 'P0');
  t.after(() => setParameter('STARTING_INVENTORY_ITEMS', 'P0|15;AMP|1'));
  const persona = await insertPersona(server.db);
  await assert.rejects(inventories.createInventory(persona), engineError(EngineErrorCode.UnspecifiedError));
});

test('a part takes a slot, and a full inventory takes no more unless limits are ignored', async () => {
  const inventory = await empty(1);
  await inventories.addInventoryItem(inventory, 'PERF');
  assert.equal(await usedPerf(inventory), 1);
  assert.equal(inventories.canInventoryHold(inventory, perf), false);
  assert.equal(inventories.canInventoryHold(inventory, powerup), true);
  await assert.rejects(inventories.addInventoryItem(inventory, 'PERF'), engineError(EngineErrorCode.NotEnoughSpace));
  assert.equal((await rowsOf(inventory)).length, 1);
  await inventories.addInventoryItem(inventory, 'PERF', -1, null, true);
  assert.equal(await usedPerf(inventory), 2);
});

test('two adds at once on the last slot: one succeeds', async () => {
  const inventory = await empty(1);
  const results = await Promise.allSettled([
    inventories.addInventoryItem({ ...inventory }, 'PERF'),
    inventories.addInventoryItem({ ...inventory }, 'PERF'),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), ['fulfilled', 'rejected']);
  assert.deepEqual([(await rowsOf(inventory)).length, await usedPerf(inventory)], [1, 1]);
});

test('the count and the resale price of a new item', async (t) => {
  const inventory = await empty();
  await assert.rejects(
    inventories.addInventoryItem(inventory, 'nothing'),
    engineError(EngineErrorCode.NoSuchEntitlementExists),
  );
  await assert.rejects(
    inventories.addInventoryItem(inventory, 'P0', -2),
    engineError(EngineErrorCode.EntitlementInvalidCount),
  );
  await setParameter('INVENTORY_ITEM_RESALE_MULTIPLIER', '0.5');
  t.after(() => setParameter('INVENTORY_ITEM_RESALE_MULTIPLIER', '1.0'));
  const item = await inventories.addInventoryItem(inventory, 'PERF', -1);
  assert.deepEqual([item.remainingUseCount, item.resellPrice, item.status], [1, 1250, 'ACTIVE']);
});

test('a stack grows in one row', async () => {
  const inventory = await empty();
  await inventories.addStackedInventoryItem(inventory, 'P0', 15);
  await inventories.addStackedInventoryItem(inventory, 'P0', -1);
  assert.deepEqual((await rowsOf(inventory)).map((row) => row.remainingUseCount), [30]);
  await Promise.all(Array.from({ length: 10 }, () => inventories.addStackedInventoryItem(inventory, 'P0', 1)));
  assert.deepEqual((await rowsOf(inventory)).map((row) => row.remainingUseCount), [40]);
});

test('using items up by hash, tag and row', async () => {
  const inventory = await empty();
  const item = await inventories.addInventoryItem(inventory, 'PERF', 3);
  assert.equal((await inventories.decreaseItemCount(inventory, 783812074)).remainingUseCount, 2);
  assert.equal((await inventories.decreaseItemCount(inventory, 'perf')).remainingUseCount, 1);
  assert.equal((await inventories.decreaseItemCount(inventory, item)).remainingUseCount, 0);
  assert.deepEqual([(await rowsOf(inventory)).length, await usedPerf(inventory)], [0, 0]);
  await assert.rejects(
    inventories.decreaseItemCount(inventory, 'perf'),
    engineError(EngineErrorCode.NoSuchEntitlementExists),
  );
});

test('selling a whole stack pays its resale price once', async () => {
  const inventory = await empty();
  const { personaId } = inventory;
  await inventories.addInventoryItem(inventory, 'PERF');
  const cash = await cashOf(personaId);
  const results = await Promise.allSettled([
    inventories.removeItem(personaId, 'perf'),
    inventories.removeItem(personaId, 'perf'),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(await cashOf(personaId), cash + 2500);
  assert.deepEqual([(await rowsOf(inventory)).length, await usedPerf(inventory)], [0, 0]);
});

test('selling part of a stack pays nothing', async () => {
  const inventory = await empty();
  const { personaId } = inventory;
  await inventories.addStackedInventoryItem(inventory, 'P0', 15);
  const cash = await cashOf(personaId);
  await inventories.removeItem(personaId, 'nos', 5);
  assert.deepEqual((await rowsOf(inventory)).map((row) => row.remainingUseCount), [10]);
  assert.equal(await cashOf(personaId), cash);
  for (const quantity of [0, 16]) {
    await assert.rejects(
      inventories.removeItem(personaId, 'nos', quantity),
      engineError(EngineErrorCode.EntitlementInvalidCount),
    );
  }
  await assert.rejects(
    inventories.removeItem(personaId, 'unknown'),
    engineError(EngineErrorCode.EntitlementNoSuchGroup),
  );
});

test('an item as the client gets it', async () => {
  const inventory = await empty();
  const item = await inventories.addInventoryItem(inventory, 'P0', 15, new Date(2026, 0, 2, 15, 4, 5));
  assert.deepEqual(inventories.convertItemToItemTrans(item), {
    EntitlementTag: 'nos',
    ExpirationDate: '2026-01-02T15:04:05',
    Hash: -537557654,
    InventoryId: inventory._id,
    ProductId: 'P0',
    RemainingUseCount: 15,
    ResellPrice: 300,
    Status: 'ACTIVE',
    StringHash: '0xDFF5856A',
    VirtualItemType: 'powerup',
  });
});

test('an expired item is removed within a minute', async () => {
  const inventory = await empty();
  await inventories.addInventoryItem(inventory, amplifier.productId, 1, new Date(clock.now().getTime() + 1000));
  await inventories.addInventoryItem(inventory, 'PERF');
  await clock.advance(60_000);
  assert.deepEqual((await rowsOf(inventory)).map((row) => row.productId), ['PERF']);
});
