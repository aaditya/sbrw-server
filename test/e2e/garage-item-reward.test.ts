import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Logger, Module } from '@nestjs/common';
import { AchievementService } from '../../src/achievements/achievement.service.js';
import { ScriptingService } from '../../src/achievements/scripting.service.js';
import { EngineError, EngineErrorCode } from '../../src/common/engine-error.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import { CarDamageService } from '../../src/garage/car-damage.service.js';
import { CarGrantService } from '../../src/garage/car-grant.service.js';
import { CarSlotService } from '../../src/garage/car-slot.service.js';
import { InventoryService } from '../../src/garage/inventory.service.js';
import { RewardBuilder } from '../../src/garage/item-reward.generator.js';
import { ItemRewardCash, ItemRewardMulti } from '../../src/garage/item-reward.js';
import type { ItemRewardBase } from '../../src/garage/item-reward.js';
import { ItemRewardService } from '../../src/garage/item-reward.service.js';
import { PerformanceService } from '../../src/garage/performance.service.js';
import { ProductService } from '../../src/garage/product.service.js';
import type { XmlInput } from '../../src/xml/xml.js';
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
    ItemRewardService,
    PerformanceService,
    ProductService,
  ],
})
class TestModule {}

let server: TestApp;
let rewards: ItemRewardService;

before(async () => {
  server = await startTestApp({ seed: false, extra: [TestModule] });
  rewards = server.app.get(ItemRewardService, { strict: false });
  await insertSeedCar(server.db);
  const part = (productId: string, values: object) =>
    insertProduct(server.db, { productId, entitlementTag: productId, productTitle: 'TITLE', ...values });
  await part('perf', { productType: 'PERFORMANCEPART', subType: 'PPART_ENGINE', rarity: 2, hash: 11, useCount: 1 });
  await part('visual', { productType: 'VISUALPART', rarity: 3, hash: 12, useCount: 1, categoryName: 'BODY' });
  await part('runflattires', { productType: 'POWERUP', hash: 13, useCount: 5 });
  await part('rental', { productType: 'PRESETCAR', durationMinute: 60, hash: 14 });
  await server.db.basketDefinitions.create({
    _id: 'rental',
    ownedCarTrans: (await server.db.basketDefinitions.findById('SRV-SCAR0').lean())!.ownedCarTrans,
  });
  const cash = (amount: number) => `generator.cashReward(${amount})`;
  await server.db.insert(server.db.rewardTables, {
    name: 'weighted',
    items: [{ id: 1, script: cash(1), dropWeight: 0 }, { id: 2, script: cash(2), dropWeight: 1 }],
  });
  await server.db.insert(server.db.rewardTables, { name: 'empty', items: [] });
  await server.db.insert(server.db.cardPacks, {
    entitlementTag: 'pack',
    items: [{ id: 1, script: cash(3) }, { id: 2, script: cash(4) }],
  });
  await server.db.insert(server.db.cardPacks, { entitlementTag: 'nothing', items: [] });
});
after(() => server.close());

const engineError = (code: EngineErrorCode) => (error: unknown) =>
  error instanceof EngineError && error.code === code;

async function driver(): Promise<Persona> {
  const persona = await insertPersona(server.db);
  await insertCar(server.db, persona._id);
  return persona;
}

/** The product ids and cash of a reward, flattened. */
function drawn(reward: ItemRewardBase): (string | number)[] {
  if (reward instanceof ItemRewardMulti) {
    return reward.rewards.flatMap(drawn);
  }
  return reward instanceof ItemRewardCash ? [reward.cash] : reward.getProducts().map((product) => product.productId);
}

test('each generator method', async () => {
  const persona = await driver();
  const cases: [string, (string | number)[]][] = [
    ['generator.cashReward(5)', [5]],
    ['generator.cash().amount(6)', [6]],
    ["generator.findRandomRatedItem('PPART_ENGINE', 2)", ['perf']],
    ["generator.findRandomRatedItemByProdType('visualpart', 3)", ['visual']],
    ["generator.findRandomItemByProdType('performancepart')", ['perf']],
    ["generator.findWeightedRandomItemByProdType('visualpart')", ['visual']],
    ["generator.product().category('BODY')", ['visual']],
    ["generator.generateSingleItem('perf')", ['perf']],
    ["generator.rewardQuantityProduct('runflattires', 10)", ['runflattires']],
    ["generator.getCardPack('pack')", [3, 4]],
    ["generator.getCardPack('nothing')", []],
    ["generator.multiItems(['visual', 'perf'])", ['visual', 'perf']],
    ['generator.multipleRewards([generator.cashReward(7), generator.cashReward(8)])', [7, 8]],
    ["generator.randomDrop(['perf'])", ['perf']],
    ["generator.randomSelection([generator.generateSingleItem('perf')])", ['perf']],
    ['generator.random().withChoices([generator.cashReward(9)])', [9]],
    ["generator.randomTableItem('weighted').weighted(true)", [2]],
    ["generator.weightedRandomTableItem('weighted')", [2]],
    ["generator.table().tableName('weighted').weighted(true).build()", [2]],
  ];
  for (const [script, expected] of cases) {
    assert.deepEqual(drawn(await rewards.rollRewards(persona, script)), expected, script);
  }
});

test('a choice builds only what is drawn', async (t) => {
  const generator = rewards.getGenerator();
  const builders = [generator.cashReward(1), generator.cashReward(2)];
  const builds = builders.map((builder) => t.mock.method(builder, 'build'));
  await generator.randomSelection(builders).build();
  assert.equal(builds[0]!.mock.callCount() + builds[1]!.mock.callCount(), 1);
  assert.ok(builders[0] instanceof RewardBuilder);
});

test('a script that cannot give a reward', async (t) => {
  t.mock.method(Logger.prototype, 'error', () => {});
  const persona = await driver();
  assert.throws(() => rewards.getGenerator().product().quantity(-2));
  for (const script of [
    'e',
    '1',
    "generator.generateSingleItem('nothing')",
    "generator.weightedRandomTableItem('nothing')",
    "generator.getCardPack('unknown')",
    "generator.weightedRandomTableItem('empty')",
  ]) {
    await assert.rejects(
      rewards.getRewards(persona, script),
      engineError(EngineErrorCode.LuckyDrawCouldNotDrawProduct),
      script,
    );
  }
  await assert.rejects(
    rewards.getGenerator().table().tableName('empty').build(),
    engineError(EngineErrorCode.LuckyDrawContextNotFoundOrEmpty),
  );
});

test('rolling writes nothing, and fails for a rental without a car of one\'s own', async (t) => {
  t.mock.method(Logger.prototype, 'error', () => {});
  const persona = await insertPersona(server.db);
  await rewards.rollRewards(persona, "generator.multiItems(['perf', 'runflattires'])");
  await rewards.rollRewards(persona, 'generator.cashReward(5000)');
  assert.equal(await server.db.inventoryItems.countDocuments({ personaId: persona._id }), 0);
  assert.equal((await server.db.personas.findById(persona._id).lean())!.cash, 100_000);
  await assert.rejects(
    rewards.rollRewards(persona, "generator.multiItems(['rental'])"),
    engineError(EngineErrorCode.LuckyDrawCouldNotDrawProduct),
  );
});

test('cash, items and cars are granted in order', async () => {
  const persona = await driver();
  await server.db.insert(server.db.inventories, {
    personaId: persona._id,
    visualPartsCapacity: 1,
    visualPartsUsedSlotCount: 1,
  });
  await insertProduct(server.db, { productId: 'other', productType: 'SPECIAL', entitlementTag: 'other' });
  const granted = await rewards.getRewards(persona, `generator.multipleRewards([generator.cashReward(5000),
    generator.rewardQuantityProduct('runflattires', 10), generator.rewardQuantityProduct('runflattires', 10),
    generator.multiItems(['visual', 'rental', 'other'])])`);
  assert.equal(persona.cash, 105_000);
  assert.deepEqual(granted.cashRewardList.map((reward) => reward.cash), [5000]);
  assert.deepEqual(
    granted.inventoryItemList.map(({ productEntity, useCount }) => [productEntity.productId, useCount]),
    [['runflattires', 10], ['runflattires', 10], ['visual', -1]],
  );
  assert.equal(granted.inventoryItemList[1]!.inventoryItemEntity.remainingUseCount, 20);
  assert.deepEqual(granted.carRewardList.map((reward) => reward.productEntity.productId), ['rental']);
  assert.equal(await server.db.cars.countDocuments({ personaId: persona._id }), 2);
});

test('the result of a purchase', async () => {
  const persona = await driver();
  const granted = await rewards.getRewards(
    persona,
    `generator.multipleRewards([generator.generateSingleItem('rental'),
      generator.rewardQuantityProduct('runflattires', 10), generator.generateSingleItem('perf'),
      generator.cashReward(5000)])`,
  );
  const kept = { Hash: 1, Title: 'kept' };
  const result: XmlInput<'CommerceResultTrans'> = { CommerceItems: { CommerceItemTrans: [kept] } };
  rewards.convertRewards(granted, result);
  assert.deepEqual(result.CommerceItems!.CommerceItemTrans, [
    { Hash: 1, Title: 'kept' },
    { Hash: -429893590, Title: 'LB_CASH,5000' },
    { Hash: 13, Title: 'TITLE x10' },
    { Hash: 11, Title: 'TITLE' },
    { Hash: 14, Title: 'TITLE' },
  ]);
  assert.equal(result.InventoryItems!.InventoryItemTrans!.length, 2);
  assert.equal(result.PurchasedCars!.OwnedCarTrans!.length, 1);
});

test('every reward script of the seed can be rolled', async (t) => {
  const errors = t.mock.method(Logger.prototype, 'error', () => {});
  const seeded = await startTestApp({ seed: true, extra: [TestModule] });
  t.after(() => seeded.close());
  const service = seeded.app.get(ItemRewardService, { strict: false });
  const persona = await insertPersona(seeded.db);
  await insertCar(seeded.db, persona._id);
  const scripts = [
    ...(await seeded.db.achievementRewards.find().lean()).map((row) => [`reward ${row._id}`, row.rewardScript]),
    ...(await seeded.db.cardPacks.find().lean()).flatMap((row) =>
      row.items.map((item) => [`pack item ${item.id}`, item.script]),
    ),
    ...(await seeded.db.rewardTables.find().lean()).flatMap((row) =>
      row.items.map((item) => [`table item ${item.id}`, item.script]),
    ),
  ] as [string, string][];
  assert.equal(scripts.length, 143 + 405 + 1288);
  const failed: string[] = [];
  for (const [name, script] of scripts) {
    await service.rollRewards(persona, script).catch(() => failed.push(name));
  }
  const causes = errors.mock.calls.map((call) => call.arguments[0]);
  assert.deepEqual(failed, ['reward 178', 'reward 180', 'reward 181', 'table item 5251'], causes.join('\n'));
});
