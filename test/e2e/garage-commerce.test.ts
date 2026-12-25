import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Logger, Module } from '@nestjs/common';
import { AchievementService } from '../../src/achievements/achievement.service.js';
import { ScriptingService } from '../../src/achievements/scripting.service.js';
import { EngineError, EngineErrorCode } from '../../src/common/engine-error.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import { CommerceService } from '../../src/garage/commerce.service.js';
import { InventoryService } from '../../src/garage/inventory.service.js';
import { entity2Trans } from '../../src/garage/owned-car-converter.js';
import { PerformanceService } from '../../src/garage/performance.service.js';
import { ProductService } from '../../src/garage/product.service.js';
import { WalletService } from '../../src/garage/wallet.service.js';
import type { CommerceSessionTrans, CustomCarTrans } from '../../src/xml/schema.generated.js';
import { insertCar, insertPersona, insertProduct } from '../support/garage-fixtures.js';
import { insertSeedCar } from '../support/garage-seed-rows.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

@Module({
  providers: [
    AchievementService,
    ScriptingService,
    CommerceService,
    InventoryService,
    PerformanceService,
    ProductService,
    WalletService,
  ],
})
class TestModule {}

const SCIROCCO = -1965895939;
const PART = 783812074;
const PAINT = 47885063;
const VINYL = 9001;
const BOOST_PART = 9002;
/** The hash of the one product of the seed that resells above its price: a disabled car. */
const DEAR_RESALE = -1825427218;

let server: TestApp;
let commerce: CommerceService;

before(async () => {
  server = await startTestApp({ seed: false, extra: [TestModule] });
  commerce = server.app.get(CommerceService, { strict: false });
  await insertSeedCar(server.db);
  const product = (productId: string, hash: number, values: object) =>
    insertProduct(server.db, {
      productId, entitlementTag: productId, hash, productType: 'PERFORMANCEPART', ...values,
    });
  await product('SRV-PERF-2EB805EA', PART, { price: 16_000, resalePrice: 4000, topSpeed: 2, accel: 2, handling: 0 });
  await product('paint', PAINT, { productType: 'PAINT_BODY', price: 500 });
  await product('boost', BOOST_PART, { productType: 'VISUALPART', price: 40, currency: '_NS' });
  await product('dear', DEAR_RESALE, {
    productType: 'PRESETCAR', price: 350_000, resalePrice: 3_500_000, enabled: false,
  });
  await server.db.insert(server.db.vinylProducts, { hash: VINYL, price: 700, currency: 'CASH', enabled: true });
});
after(() => server.close());

async function driver(cash = 100_000): Promise<Persona> {
  const persona = await insertPersona(server.db, { cash, boost: 100 });
  await insertCar(server.db, persona._id, { physicsProfileHash: SCIROCCO, carClassHash: 872416321, rating: 213 });
  return persona;
}

const carOf = async (persona: Persona) => (await server.db.cars.findOne({ personaId: persona._id }).lean())!;
const walletOf = async (persona: Persona) => {
  const { cash, boost } = (await server.db.personas.findById(persona._id).lean())!;
  return [cash, boost];
};
const items = (persona: Persona) =>
  server.db.inventoryItems.find({ personaId: persona._id }).sort({ _id: 1 }).lean();

async function give(persona: Persona, productId: string, count: number): Promise<void> {
  const inventory = server.app.get(InventoryService, { strict: false });
  await inventory.addInventoryItem(await inventory.getInventory(persona), productId, count);
}

interface Change {
  edit?: (car: CustomCarTrans) => void;
  basket?: string[];
  sell?: [string, number][];
}

/** What the client sends: the car as it is now, changed. */
async function request(persona: Persona, { edit, basket = [], sell = [] }: Change): Promise<CommerceSessionTrans> {
  const car = entity2Trans(await carOf(persona)) as NonNullable<CommerceSessionTrans['UpdatedCar']>;
  edit?.(car.CustomCar!);
  return {
    UpdatedCar: car,
    Basket: { Items: { BasketItemTrans: basket.map((ProductId) => ({ ProductId, Quantity: 1 })) } },
    EntitlementsToSell: {
      Items: { EntitlementItemTrans: sell.map(([EntitlementId, Quantity]) => ({ EntitlementId, Quantity })) },
    },
  };
}

const run = async (persona: Persona, change: Change) =>
  commerce.doCommerce(await request(persona, change), persona._id);

const parts = (...hashes: number[]) => (car: CustomCarTrans) => {
  car.PerformanceParts!.PerformancePartTrans = hashes.map((PerformancePartAttribHash) => ({
    PerformancePartAttribHash,
  }));
};

const vinyl = (ScaleX: number) => (car: CustomCarTrans) => {
  car.Vinyls!.CustomVinylTrans = [
    {
      Hash: VINYL, Hue1: 0, Hue2: 0, Hue3: 0, Hue4: 0, Layer: 0, Mir: false, Rot: 0, Sat1: 0, Sat2: 0, Sat3: 0,
      Sat4: 0, ScaleX, ScaleY: 3277, Shear: 0, TranX: 0, TranY: 0, Var1: 0, Var2: 0, Var3: 0, Var4: 0,
    },
  ];
};

test('a part is bought and sold again', async () => {
  const persona = await driver();
  const bought = await run(persona, { edit: parts(PART) });
  assert.equal(bought.Status, 'Success');
  assert.deepEqual(bought.InvalidBasket, {});
  assert.equal(bought.UpdatedCar!.CustomCar!.Rating, 229);
  assert.deepEqual(bought.Wallets!.WalletTrans, [
    { Currency: 'CASH', Balance: 84_000 },
    { Currency: 'BOOST', Balance: 100 },
  ]);
  assert.equal((await carOf(persona)).rating, 229);

  const sold = await run(persona, { edit: parts() });
  assert.equal(sold.UpdatedCar!.CustomCar!.Rating, 213);
  assert.deepEqual(await walletOf(persona), [88_000, 100]);
});

test('a duplicated part is paid each time, and adding and removing never raises cash (S1)', async () => {
  const persona = await driver();
  await run(persona, { edit: parts(PART) });
  await run(persona, { edit: parts(PART, PART) });
  assert.deepEqual(await walletOf(persona), [68_000, 100]);
  let cash = 68_000;
  for (const list of [[PART], [PART, PART], [PART], [], [PART, PART, PART], []]) {
    await run(persona, { edit: parts(...list) });
    const [next] = await walletOf(persona);
    assert.ok(next! <= 100_000, `cash ${next}`);
    cash = next!;
  }
  // Six parts bought at 16000 and all six sold at 4000.
  assert.equal(cash, 100_000 - 6 * 12_000);

  const rich = await driver(1_000_000);
  await run(rich, { edit: parts(DEAR_RESALE) });
  await run(rich, { edit: parts() });
  assert.deepEqual(await walletOf(rich), [1_000_000, 100]);
});

test('a part from the inventory is used up, one in the basket is paid', async () => {
  const fromInventory = await driver();
  await give(fromInventory, 'SRV-PERF-2EB805EA', 1);
  await run(fromInventory, { edit: parts(PART) });
  assert.deepEqual([await walletOf(fromInventory), (await items(fromInventory)).length], [[100_000, 100], 0]);

  const paying = await driver();
  await give(paying, 'SRV-PERF-2EB805EA', 1);
  await run(paying, { edit: parts(PART), basket: ['srv-perf-2eb805ea'] });
  assert.deepEqual([await walletOf(paying), (await items(paying)).length], [[84_000, 100], 1]);

  const twice = await driver();
  await give(twice, 'SRV-PERF-2EB805EA', 1);
  await run(twice, { edit: parts(PART, PART) });
  assert.deepEqual([await walletOf(twice), (await items(twice)).length], [[84_000, 100], 0]);
});

test('too little money changes nothing', async () => {
  const persona = await driver(15_000);
  await give(persona, 'boost', 1);
  await give(persona, 'paint', 1);
  const before = await items(persona);
  const result = await run(persona, {
    edit: (car) => {
      parts(PART)(car);
      car.VisualParts!.VisualPartTrans = [{ PartHash: BOOST_PART, SlotHash: 1 }];
    },
    sell: [['paint', 1]],
  });
  assert.equal(result.Status, 'Fail_InsufficientFunds');
  assert.equal(result.UpdatedCar!.CustomCar!.Rating, 213);
  assert.deepEqual(await walletOf(persona), [15_000, 100]);
  assert.deepEqual(await items(persona), before);
  assert.deepEqual((await carOf(persona)).visualParts, []);
});

test('an unknown hash is an invalid basket', async () => {
  const persona = await driver();
  assert.deepEqual(await run(persona, { edit: parts(PART, 4242) }), { Status: 'Fail_InvalidBasket' });
  assert.deepEqual(await walletOf(persona), [100_000, 100]);
  assert.deepEqual((await carOf(persona)).performanceParts, []);
});

test('a vinyl costs its price, removing it pays nothing', async () => {
  const persona = await driver();
  await run(persona, { edit: vinyl(3277) });
  const [stored] = (await carOf(persona)).vinyls;
  assert.deepEqual([stored!.scalex, stored!.scaley], [0, 0]);
  assert.deepEqual(await walletOf(persona), [99_300, 100]);
  await run(persona, {
    edit: (car) => {
      car.Vinyls!.CustomVinylTrans = [];
    },
  });
  assert.deepEqual(await walletOf(persona), [99_300, 100]);
});

test('a boost product takes boost only', async () => {
  const persona = await driver();
  await run(persona, {
    edit: (car) => {
      car.VisualParts!.VisualPartTrans = [{ PartHash: BOOST_PART, SlotHash: 1 }];
    },
  });
  assert.deepEqual(await walletOf(persona), [100_000, 60]);
});

test('entitlements are sold as a whole stack or without money', async () => {
  const persona = await driver();
  await give(persona, 'SRV-PERF-2EB805EA', 3);
  await run(persona, { sell: [['SRV-PERF-2EB805EA', 1]] });
  assert.deepEqual([(await items(persona))[0]!.remainingUseCount, await walletOf(persona)], [2, [100_000, 100]]);
  await assert.rejects(
    run(persona, { edit: vinyl(1), sell: [['SRV-PERF-2EB805EA', 3]] }),
    (error: unknown) => error instanceof EngineError && error.code === EngineErrorCode.EntitlementInvalidCount,
  );
  assert.deepEqual([(await carOf(persona)).vinyls, await walletOf(persona)], [[], [100_000, 100]]);
  await run(persona, { sell: [['SRV-PERF-2EB805EA', 2], ['SRV-PERF-2EB805EA', -1], ['unknown', 1]] });
  assert.deepEqual([(await items(persona)).length, await walletOf(persona)], [0, [104_000, 100]]);
});

test('the money of a sale can pay for the part', async () => {
  const persona = await driver(12_000);
  await give(persona, 'SRV-PERF-2EB805EA', 1);
  const result = await run(persona, {
    edit: parts(PART),
    basket: ['SRV-PERF-2EB805EA'],
    sell: [['SRV-PERF-2EB805EA', 1]],
  });
  assert.equal(result.Status, 'Success');
  assert.deepEqual([(await items(persona)).length, await walletOf(persona)], [0, [0, 100]]);
});

test('a failing car write leaves money and inventory as before', async (t) => {
  const persona = await driver();
  await give(persona, 'SRV-PERF-2EB805EA', 1);
  t.mock.method(server.db.cars, 'updateOne', () => {
    throw new Error('database gone');
  });
  await assert.rejects(run(persona, { edit: parts(PART, PART) }), /database gone/);
  assert.deepEqual([await walletOf(persona), (await items(persona)).length], [[100_000, 100], 1]);
});

test('a second item that cannot be taken gives back the money and the first item', async (t) => {
  const inventory = server.app.get(InventoryService, { strict: false });
  const take = inventory.takeItem.bind(inventory);
  let calls = 0;
  t.mock.method(inventory, 'takeItem', async (...args: Parameters<typeof take>) => {
    calls += 1;
    if (calls % 2 === 0) {
      throw new Error('database gone');
    }
    await take(...args);
  });
  // The second driver is above the cash maximum, which a gain would not restore.
  for (const cash of [100_000, 1_000_000_000]) {
    const persona = await driver(cash);
    // The first stack is emptied, so its row and its slot come back; the paint is bought.
    await give(persona, 'SRV-PERF-2EB805EA', 1);
    await give(persona, 'boost', 2);
    const stacks = await items(persona);
    const slots = () => server.db.inventories.findOne({ personaId: persona._id }).lean();
    const before = await slots();
    const change: Change = {
      edit: (car) => {
        parts(PART)(car);
        car.VisualParts!.VisualPartTrans = [{ PartHash: BOOST_PART, SlotHash: 1 }];
        car.Paints!.CustomPaintTrans = [{ Group: PAINT, Hue: 1, Sat: 1, Slot: 0, Var: 1 }];
      },
    };
    await assert.rejects(run(persona, change), /database gone/);
    assert.deepEqual(await walletOf(persona), [cash, 100]);
    assert.deepEqual(await items(persona), stacks);
    assert.deepEqual(await slots(), before);
    assert.deepEqual((await carOf(persona)).performanceParts, []);
  }
});

test('a failure after a stack was counted down leaves the stack and its slot as before', async (t) => {
  const persona = await driver();
  await give(persona, 'SRV-PERF-2EB805EA', 1);
  const stacks = await items(persona);
  const slots = () => server.db.inventories.findOne({ personaId: persona._id }).lean();
  const before = await slots();
  const fails = () => {
    throw new Error('database gone');
  };
  // Before the emptied row is removed, and between that and giving its slot back.
  for (const [model, method] of [[server.db.inventoryItems, 'deleteOne'], [server.db.inventories, 'updateOne']]) {
    const mock = t.mock.method(model as typeof server.db.inventories, method as 'updateOne', fails);
    await assert.rejects(run(persona, { edit: parts(PART) }), /database gone/);
    mock.mock.restore();
    assert.deepEqual([await walletOf(persona), await items(persona)], [[100_000, 100], stacks], method as string);
    assert.deepEqual(await slots(), before, method as string);
  }
});

test('a step of the rollback that fails is logged and does not stop the others', async (t) => {
  const persona = await driver();
  await give(persona, 'SRV-PERF-2EB805EA', 2);
  await give(persona, 'boost', 2);
  await give(persona, 'paint', 1);
  const [first, second] = await items(persona);
  const inventory = server.app.get(InventoryService, { strict: false });
  const take = inventory.takeItem.bind(inventory);
  let calls = 0;
  t.mock.method(inventory, 'takeItem', async (...args: Parameters<typeof take>) => {
    calls += 1;
    if (calls === 3) {
      throw new Error('database gone');
    }
    await take(...args);
  });
  const giveBack = inventory.returnItem.bind(inventory);
  t.mock.method(inventory, 'returnItem', async (...args: Parameters<typeof giveBack>) => {
    if (args[0]._id === first!._id) {
      throw new Error('no return');
    }
    await giveBack(...args);
  });
  t.mock.method(server.app.get(WalletService, { strict: false }), 'refund', async () => {
    throw new Error('no refund');
  });
  const logged = t.mock.method(Logger.prototype, 'error', () => {});
  const change: Change = {
    edit: (car) => {
      parts(PART)(car);
      car.VisualParts!.VisualPartTrans = [{ PartHash: BOOST_PART, SlotHash: 1 }];
      car.Paints!.CustomPaintTrans = [{ Group: PAINT, Hue: 1, Sat: 1, Slot: 0, Var: 1 }];
    },
  };
  await assert.rejects(run(persona, change), /database gone/);
  assert.deepEqual((await items(persona)).map((item) => item.remainingUseCount), [1, 2, 1]);
  assert.equal((await items(persona))[1]!._id, second!._id);
  const lines = logged.mock.calls.map((call) => String(call.arguments[0]));
  assert.equal(lines.length, 2);
  assert.ok(lines.every((line) => line.includes(`driver ${persona._id}`)));
  assert.ok(lines.some((line) => line.includes(`item ${first!._id}`)));
});

test('a car that cannot be put back stays paid for', async (t) => {
  const persona = await driver();
  await give(persona, 'SRV-PERF-2EB805EA', 1);
  await give(persona, 'paint', 1);
  const inventory = server.app.get(InventoryService, { strict: false });
  const take = inventory.takeItem.bind(inventory);
  let calls = 0;
  t.mock.method(inventory, 'takeItem', async (...args: Parameters<typeof take>) => {
    calls += 1;
    if (calls === 2) {
      throw new Error('database gone');
    }
    await take(...args);
  });
  const update = server.db.cars.updateOne.bind(server.db.cars);
  let writes = 0;
  t.mock.method(server.db.cars, 'updateOne', (...args: Parameters<typeof update>) => {
    writes += 1;
    if (writes === 2) {
      throw new Error('no car');
    }
    return update(...args);
  });
  const logged = t.mock.method(Logger.prototype, 'error', () => {});
  const change: Change = {
    edit: (car) => {
      parts(PART)(car);
      car.VisualParts!.VisualPartTrans = [{ PartHash: BOOST_PART, SlotHash: 1 }];
      car.Paints!.CustomPaintTrans = [{ Group: PAINT, Hue: 1, Sat: 1, Slot: 0, Var: 1 }];
    },
  };
  await assert.rejects(run(persona, change), /database gone/);
  // The car keeps the new parts, so the boost and the used-up part are not given back.
  assert.equal((await carOf(persona)).performanceParts.length, 1);
  assert.deepEqual(await walletOf(persona), [100_000, 60]);
  assert.deepEqual((await items(persona)).map((item) => item.remainingUseCount), [1]);
  const lines = logged.mock.calls.map((call) => String(call.arguments[0]));
  const car = (await carOf(persona))._id;
  assert.ok(lines.some((line) => line.includes(`Car ${car} of driver ${persona._id}`) && line.includes('paid')));
});

test('the change counts once for the achievements', async (t) => {
  const achievements = server.app.get(AchievementService, { strict: false });
  const commits = t.mock.method(achievements, 'commitTransactionSafely', async () => {});
  const persona = await driver();
  await run(persona, {
    edit: (car) => {
      parts(PART)(car);
      car.Paints!.CustomPaintTrans = [{ Group: PAINT, Hue: 1, Sat: 1, Slot: 0, Var: 1 }];
    },
  });
  await run(persona, {});
  assert.equal(commits.mock.callCount(), 1);
  const entries = commits.mock.calls[0]!.arguments[1]!.entries.get('CUSTOMIZATION')!;
  assert.equal(entries.length, 1);
  assert.equal((entries[0]!['ctx'] as { type: string }).type, 'PAINT');
});

test('a commerce session with more parts than the limit is refused and the car is unchanged', async () => {
  const persona = await driver(100_000_000);
  const car = await carOf(persona);
  // Entries that would be bought and fitted without the limit.
  const lists = [
    ['Paints', 'CustomPaintTrans', { Group: PAINT, Hue: 1, Sat: 1, Slot: 0, Var: 1 }],
    ['PerformanceParts', 'PerformancePartTrans', { PerformancePartAttribHash: PART }],
    ['SkillModParts', 'SkillModPartTrans', { SkillModPartAttribHash: PART }],
    ['Vinyls', 'CustomVinylTrans', { Hash: VINYL }],
    ['VisualParts', 'VisualPartTrans', { PartHash: PAINT, SlotHash: 1 }],
  ] as const;
  for (const [list, entry, value] of lists) {
    const tooMany = (trans: CustomCarTrans) => {
      (trans[list] as unknown as Record<string, object[]>)[entry] = Array.from({ length: 501 }, () => ({ ...value }));
    };
    assert.deepEqual(await run(persona, { edit: tooMany }), { Status: 'Fail_InvalidBasket' }, list);
  }
  assert.deepEqual(await carOf(persona), car);
  assert.deepEqual(await walletOf(persona), [100_000_000, 100]);
});
