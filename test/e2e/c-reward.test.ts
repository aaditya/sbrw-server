// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { DriverPersonaService } from '../../src/account/driver-persona.service.js';
import { ParameterService } from '../../src/account/parameter.service.js';
import { PersonaService } from '../../src/account/persona.service.js';
import { AchievementTransaction } from '../../src/achievements/achievement-transaction.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import type { Product } from '../../src/database/schemas/product.js';
import type { User } from '../../src/database/schemas/user.js';
import { DropService } from '../../src/garage/drop.service.js';
import { InventoryService } from '../../src/garage/inventory.service.js';
import { ItemRewardCash, ItemRewardMulti, ItemRewardQuantityProduct } from '../../src/garage/item-reward.js';
import type { ItemRewardBase } from '../../src/garage/item-reward.js';
import type { ItemRewardService } from '../../src/garage/item-reward.service.js';
import { ProductService } from '../../src/garage/product.service.js';
import { RewardVO } from '../../src/race/reward-vo.js';
import { RewardService } from '../../src/race/reward.service.js';
import { RaceTestModule } from '../support/race-test-module.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

let server: TestApp;
let parameters: ParameterService;
let rewards: RewardService;
let added: unknown[][] = [];
let holds = true;
let rolled: ItemRewardBase = new ItemRewardMulti([]);
let rolledTable = '';
let random: Product;
let count = 0;

before(async () => {
  server = await startTestApp({ extra: [RaceTestModule] });
  parameters = server.app.get(ParameterService);
  const products = new ProductService(server.db);
  const drops = new DropService(products);
  drops.getRandomProductItem = async () => random;
  const inventory = {
    getInventory: async (persona: Persona) => ({ _id: 1, personaId: persona._id }),
    canInventoryHold: () => holds,
    addInventoryItem: async (_: unknown, id: string, quantity: number) => void added.push(['add', id, quantity]),
    addStackedInventoryItem: async (_: unknown, id: string, quantity: number) =>
      void added.push(['stack', id, quantity]),
  } as unknown as InventoryService;
  const itemRewards = {
    getGenerator: () => ({
      table: () => ({
        tableName: (name: string) => ({
          weighted: () => ({
            build: async () => {
              rolledTable = name;
              return rolled;
            },
          }),
        }),
      }),
    }),
  } as unknown as ItemRewardService;
  rewards = new RewardService(
    server.db,
    parameters,
    server.app.get(DriverPersonaService),
    server.app.get(PersonaService),
    products,
    drops,
    inventory,
    itemRewards,
  );
  random = await product({ productType: 'VISUALPART', useCount: 15, resalePrice: 70 });
});
after(() => server.close());

beforeEach(async () => {
  added = [];
  holds = true;
  for (const name of ['ENABLE_ECONOMY', 'ENABLE_REPUTATION', 'ENABLE_DROP_ITEM']) {
    await setParameter(name, 'true');
  }
});

const setParameter = async (name: string, value: string) => {
  await server.db.parameters.updateOne({ _id: name }, { $set: { value } }, { upsert: true });
  await parameters.loadParameters();
};

const product = (values: Partial<Product>): Promise<Product> => {
  const n = ++count;
  return server.db.insert(server.db.products, {
    productId: `TEST-${n}`,
    entitlementTag: `test_${n}`,
    hash: 900_000 + n,
    productTitle: 'A PART',
    productType: 'VISUALPART',
    currency: 'CASH',
    icon: 'icon',
    ...values,
  });
};

const driver = async (values: Partial<Persona> = {}): Promise<Persona> => {
  const { userId } = await server.signUp();
  return server.db.insert(server.db.personas, {
    userId,
    name: `REW${++count}`,
    level: 10,
    repAtCurrentLevel: 14_000,
    rep: 500,
    cash: 100,
    ...values,
  });
};
const stored = (persona: Persona) => server.db.personas.findById(persona._id).lean<Persona>().orFail();

const vo = (rep: number, cash: number) => {
  const result = new RewardVO(true, true);
  result.add(rep, cash, 'Base', 'None');
  return result;
};

test('who may gain', async () => {
  const user = (await server.db.users.findById((await driver()).userId).lean<User>())!;
  const gains = async (persona: Persona) => {
    const result = rewards.getRewardVO(persona, user);
    result.add(1, 1, 'Base', 'None');
    return [result.rep, result.cash];
  };
  assert.deepEqual(await gains(await driver()), [1, 1]);
  assert.deepEqual(await gains(await driver({ level: 60, cash: 100_000_000 })), [0, 0]);
  await setParameter('ENABLE_ECONOMY', 'false');
  assert.deepEqual(await gains(await driver()), [1, 0]);
});

test('the base reward', async () => {
  const result = new RewardVO(true, true);
  const config = {
    baseRepReward: 400,
    baseCashReward: 400,
    levelRepRewardMultiplier: 1,
    levelCashRewardMultiplier: 1,
  };
  rewards.setBaseReward(await driver(), { rewardsTimeLimit: 310_000 }, config, 620_000, result);
  assert.deepEqual([result.baseRep, result.baseCash], [2000, 2000]);
});

test('pursuit values use the parameters of their name', () => {
  const result = new RewardVO(true, true);
  result.baseRep = 500;
  result.baseCash = 500;
  rewards.setPursuitReward(20, 'COP_CARS_DEPLOYED', result);
  assert.deepEqual(result.parts, [
    { RepPart: 250, TokenPart: 250, RewardCategory: 'Pursuit', RewardType: 'CopCarsDeployed' },
  ]);
});

test('a race reward pays cash, levels up and reports the progression', async () => {
  const persona = await driver();
  const transaction = new AchievementTransaction(persona._id);
  const row = await rewards.applyRaceReward(2400, 4400, persona, true, transaction);
  assert.deepEqual([row.cash, row.level, row.repAtCurrentLevel, row.rep], [4500, 11, 1535, 2900]);
  assert.deepEqual(row, await stored(persona));
  const [entry] = transaction.entries.get('PROGRESSION')!;
  assert.deepEqual(entry!['progression'], {
    cash: 4400,
    rep: 2400,
    level: 11,
    score: 0,
    treasureStreak: 0,
    levelChanged: true,
    scoreChanged: false,
    treasureStreakChanged: false,
    inEvent: true,
  });

  // R6: judged on the driver as it is after the change, so the client hears false.
  const accolades = await rewards.getAccolades(row, null, 1, vo(2400, 4400));
  assert.equal(accolades.HasLeveledUp, false);
  assert.equal((await rewards.getAccolades(persona, null, 1, vo(2400, 4400))).HasLeveledUp, true);
  assert.deepEqual(accolades.FinalRewards, { Rep: 2400, Tokens: 4400 });
  assert.deepEqual(accolades.OriginalRewards, { Rep: 2400, Tokens: 4400 });
  assert.equal(accolades.RewardInfo!.RewardPart!.length, 1);
});

test('nothing is paid that is switched off or above the maximum', async () => {
  await setParameter('ENABLE_ECONOMY', 'false');
  const row = await rewards.applyRaceReward(100, 50, await driver(), false, null);
  assert.deepEqual([row.cash, row.repAtCurrentLevel], [100, 14_100]);
  const top = await rewards.applyRaceReward(100, 50, await driver({ level: 60 }), false, null);
  assert.deepEqual([top.level, top.repAtCurrentLevel, top.rep], [60, 14_000, 500]);
});

test('a missing level row stops the reward before anything is written', async () => {
  const persona = await driver({ level: 30 });
  const row = (await server.db.levelReps.findById(30).lean())!;
  await server.db.levelReps.deleteOne({ _id: 30 });
  try {
    await assert.rejects(rewards.applyRaceReward(100, 50, persona, false, null), /level 30/);
    assert.deepEqual(await stored(persona), persona);
  } finally {
    await server.db.levelReps.create(row);
  }
});

test('skill mods add to the cash, at most their maximum', async () => {
  const persona = await driver();
  const socialite = await product({ productTitle: 'SOCIALITE', productType: 'SKILLMODPART', skillValue: 14 });
  const hunter = await product({ productTitle: 'BOUNTY HUNTER', productType: 'SKILLMODPART', skillValue: 14 });
  const other = await product({ productTitle: 'EXPLORER', productType: 'SKILLMODPART', skillValue: 14 });
  const part = (p: Product) => ({ isFixed: false, skillModPartAttribHash: p.hash! });
  await server.db.insert(server.db.cars, {
    personaId: persona._id,
    skillModParts: [part(socialite), part(socialite), part(socialite), part(other), part(hunter)],
  });
  const social = vo(0, 2000);
  await rewards.setSkillMultiplierReward(persona, social, 'SOCIALITE');
  assert.deepEqual(social.parts.at(-1), {
    RepPart: 0,
    TokenPart: 600,
    RewardCategory: 'SkillMod',
    RewardType: 'TokenAmplifier',
  });
  await setParameter('SKILL_BOUNTY HUNTER_MAX_VALUE', '10');
  const bounty = vo(0, 2000);
  await rewards.setSkillMultiplierReward(persona, bounty, 'BOUNTY HUNTER');
  assert.equal(bounty.cash, 2200);
});

test('amplifiers in the inventory', async () => {
  const persona = await driver();
  const item = (productId: string) =>
    server.db.insert(server.db.inventoryItems, {
      inventoryId: persona._id,
      personaId: persona._id,
      productId,
      status: 'ACTIVE',
      productType: 'AMPLIFIER',
    });
  await item('SRV-AMP-CASH');
  await item('SRV-AMP-INSURANCE');
  const result = vo(10, 2200);
  await rewards.setAmplifierReward(persona, result);
  assert.deepEqual([result.parts.length, result.cash, result.rep], [2, 4400, 10]);
  await item('NO-SUCH-AMPLIFIER');
  await assert.rejects(rewards.setAmplifierReward(persona, vo(0, 1)), /NO-SUCH-AMPLIFIER/);
});

const draw = async (persona: Persona, config: object | null = null, rank = 1) =>
  (await rewards.getAccolades(persona, config as never, rank, vo(0, 0))).LuckyDrawInfo!;

test('the lucky draw', async () => {
  const persona = await driver();
  const info = await draw(persona, null, 2);
  assert.equal(info.CardDeck, 'LD_CARD_SILVER');
  const [item] = info.Items!.LuckyDrawItem!;
  assert.deepEqual([item!.RemainingUseCount, item!.WasSold], [15, false]);
  assert.match(item!.Description!, / x15$/);
  assert.deepEqual(added, [['add', random.productId, -1]]);

  await setParameter('ENABLE_DROP_ITEM', 'false');
  assert.deepEqual(await draw(persona), {});
});

test('a full inventory sells the item', async () => {
  holds = false;
  const persona = await driver();
  const [item] = (await draw(persona)).Items!.LuckyDrawItem!;
  assert.equal(item!.WasSold, true);
  assert.equal((await stored(persona)).cash, 170);
  assert.deepEqual(added, []);
});

test('rewards from a table', async () => {
  const table = (await server.db.rewardTables.findOne().lean())!;
  const config = { rewardTableRank1Id: table._id, rewardTableRank2Id: null };
  const persona = await driver();

  const powerup = await product({ productType: 'POWERUP', useCount: 5 });
  rolled = new ItemRewardQuantityProduct(powerup, 25);
  const [stack] = (await draw(persona, config)).Items!.LuckyDrawItem!;
  assert.equal(rolledTable, table.name);
  assert.equal(stack!.RemainingUseCount, 25);
  assert.deepEqual(added, [['stack', powerup.productId, 25]]);

  // Without a table for the rank: a random product.
  added = [];
  await draw(persona, config, 2);
  assert.deepEqual(added, [['add', random.productId, -1]]);

  await setParameter('ENABLE_ECONOMY', 'false');
  rolled = new ItemRewardCash(500);
  const [cash] = (await draw(persona, config)).Items!.LuckyDrawItem!;
  assert.deepEqual(cash, {
    Description: 'LB_CASH,500',
    Hash: -429893590,
    Icon: '128_cash',
    RemainingUseCount: 500,
    ResellPrice: 0,
    VirtualItem: 'TOKEN_REWARD',
    VirtualItemType: 'REWARD',
    WasSold: false,
  });
  assert.equal((await stored(persona)).cash, 600);

  rolled = new ItemRewardMulti([]);
  assert.deepEqual(await draw(persona, config), {});

  await assert.rejects(draw(persona, config, 9), /rank 9/);
  assert.throws(() => rewards.assertRankHasTable(0), /rank 0/);
  rewards.assertRankHasTable(8);
});

test('the treasure hunt draw', async () => {
  const persona = await driver();
  const hunt = { streak: 3, isStreakBroken: false };
  const none = await rewards.getTreasureHuntAccolades(persona, hunt, null, vo(12, 34), false);
  const info = none.LuckyDrawInfo!;
  assert.equal(info.Boxes!.LuckyDrawBox!.length, 5);
  assert.deepEqual(info.Boxes!.LuckyDrawBox![0], {
    IsValid: true,
    LocalizationString: 'LD_CARD_SILVER',
    LuckyDrawSetCategoryId: 1,
  });
  assert.deepEqual([info.CurrentStreak, info.IsStreakBroken, info.NumBoxAnimations], [3, false, 180]);
  assert.deepEqual(info.Items, { LuckyDrawItem: [] });
  assert.deepEqual(none.FinalRewards, { Rep: 12, Tokens: 34 });
  assert.deepEqual(added, []);

  const given = await rewards.getTreasureHuntAccolades(persona, hunt, null, vo(12, 34), true);
  assert.equal(given.LuckyDrawInfo!.Items!.LuckyDrawItem!.length, 1);
  assert.deepEqual(added, [['add', random.productId, -1]]);
});

// The services the race module binds, not fakes.
test('a drawn item is granted once, and sold instead when the inventory is full', async () => {
  const real = server.app.get(RewardService, { strict: false });
  const inventories = server.app.get(InventoryService, { strict: false });
  const part = await product({ productType: 'VISUALPART', useCount: 1, resalePrice: 70 });
  const table = await server.db.insert(server.db.rewardTables, {
    name: `draw ${++count}`,
    items: [{ id: 1, script: `generator.generateSingleItem('${part.entitlementTag}')`, dropWeight: 1 }],
  });
  const config = { rewardTableRank1Id: table._id } as never;
  const persona = await driver();
  const inventory = await inventories.getInventory(persona);
  await server.db.inventories.updateOne({ _id: inventory._id }, { $set: { visualPartsCapacity: 1 } });
  const granted = () => server.db.inventoryItems.countDocuments({ personaId: persona._id, productId: part.productId });

  const first = (await real.getAccolades(persona, config, 1, vo(0, 0))).LuckyDrawInfo!.Items!.LuckyDrawItem![0]!;
  assert.deepEqual([first.WasSold, await granted(), (await stored(persona)).cash], [false, 1, 100]);
  const second = (await real.getAccolades(persona, config, 1, vo(0, 0))).LuckyDrawInfo!.Items!.LuckyDrawItem![0]!;
  assert.deepEqual([second.WasSold, await granted(), (await stored(persona)).cash], [true, 1, 170]);
});
