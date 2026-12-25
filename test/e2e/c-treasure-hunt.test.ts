// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { DriverPersonaService } from '../../src/account/driver-persona.service.js';
import { ParameterService } from '../../src/account/parameter.service.js';
import { PersonaService } from '../../src/account/persona.service.js';
import type { AchievementService } from '../../src/achievements/achievement.service.js';
import { AchievementTransaction } from '../../src/achievements/achievement-transaction.js';
import { EngineError, EngineErrorCode } from '../../src/common/engine-error.js';
import type { Persona } from '../../src/database/schemas/persona.js';
import type { TreasureHunt } from '../../src/database/schemas/treasure-hunt.js';
import { DropService } from '../../src/garage/drop.service.js';
import type { InventoryService } from '../../src/garage/inventory.service.js';
import type { ItemRewardService } from '../../src/garage/item-reward.service.js';
import { ProductService } from '../../src/garage/product.service.js';
import { EventsService } from '../../src/race/events.service.js';
import { RewardService } from '../../src/race/reward.service.js';
import { FakeClock } from '../support/fake-clock.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

const ALL_COINS = 32767;
/** Noon of the server's time zone, so that a step of 24 hours is a step of one day. */
const clock = new FakeClock(new Date(2026, 0, 15, 12));

let server: TestApp;
let rewards: RewardService;
let events: EventsService;
let committed: { personaId: number; persona: Persona; entries: unknown[] }[] = [];
let names = 0;

before(async () => {
  server = await startTestApp({ clock });
  const products = new ProductService(server.db);
  const inventory = {} as InventoryService;
  const itemRewards = {
    getGenerator: () => ({
      table: () => ({ tableName: () => ({ weighted: () => ({ build: async () => ({}) }) }) }),
    }),
  } as unknown as ItemRewardService;
  rewards = new RewardService(
    server.db,
    server.app.get(ParameterService),
    server.app.get(DriverPersonaService),
    server.app.get(PersonaService),
    products,
    new DropService(products),
    inventory,
    itemRewards,
  );
  const achievements = {
    createTransaction: (personaId: number) => new AchievementTransaction(personaId),
    commitTransactionSafely: async (persona: Persona, transaction: AchievementTransaction) => {
      const entries = transaction.entries.get('PROGRESSION')!.map((entry) => entry['progression']);
      committed.push({ personaId: persona._id, persona, entries });
    },
  } as unknown as AchievementService;
  events = new EventsService(
    server.db,
    clock,
    server.app.get(ParameterService),
    server.app.get(DriverPersonaService),
    rewards,
    achievements,
  );
});
after(() => server.close());
beforeEach(() => {
  committed = [];
});

/** A level 10 driver with a car and no rep, as the worked numbers need. */
const driver = async (): Promise<Persona> => {
  const { userId } = await server.signUp();
  const persona: Persona = await server.db.insert(server.db.personas, {
    userId,
    name: `TH${++names}`,
    level: 10,
    cash: 100,
  });
  await server.db.insert(server.db.cars, { personaId: persona._id });
  return persona;
};
const hunt = (persona: Persona) => server.db.treasureHunts.findById(persona._id).lean<TreasureHunt>().orFail();
const stored = (persona: Persona) => server.db.personas.findById(persona._id).lean<Persona>().orFail();
const withHunt = async (values: Partial<TreasureHunt> = {}): Promise<Persona> => {
  const persona = await driver();
  await events.getTreasureHuntEventSession(persona._id);
  await server.db.treasureHunts.updateOne({ _id: persona._id }, { $set: values });
  return persona;
};
const refuses = (code: EngineErrorCode) => (error: unknown) => error instanceof EngineError && error.code === code;

test('the first visit makes one hunt', async () => {
  const persona = await driver();
  const [first, second] = await Promise.all([
    events.getTreasureHuntEventSession(persona._id),
    events.getTreasureHuntEventSession(persona._id),
  ]);
  assert.deepEqual(first, second);
  const row = await hunt(persona);
  assert.deepEqual(first, { CoinsCollected: 0, IsStreakBroken: false, NumCoins: 15, Seed: row.seed, Streak: 1 });
  assert.equal(row.thDate, '2026-01-15');
  assert.equal(await server.db.treasureHunts.countDocuments({ _id: persona._id }), 1);
});

test('a new day starts a new hunt, and breaks the streak if coins or a day were missed', async () => {
  const cases = [
    { thDate: '2026-01-14', coinsCollected: ALL_COINS, broken: false },
    { thDate: '2026-01-14', coinsCollected: 7, broken: true },
    { thDate: '2026-01-13', coinsCollected: ALL_COINS, broken: true },
  ];
  for (const { broken, ...yesterday } of cases) {
    const persona = await withHunt({ ...yesterday, streak: 4, isCompleted: true });
    const session = await events.getTreasureHuntEventSession(persona._id);
    assert.deepEqual([session.CoinsCollected, session.IsStreakBroken, session.Streak], [0, broken, 4]);
    const row = await hunt(persona);
    assert.deepEqual([row.thDate, row.isCompleted], ['2026-01-15', false]);
    // The same day again changes nothing.
    assert.deepEqual(await events.getTreasureHuntEventSession(persona._id), session);
  }
});

test('one coin at a time', async () => {
  const persona = await withHunt({ coinsCollected: 1 });
  assert.equal(await events.notifyCoinCollected(persona._id, 3), null);
  assert.equal((await hunt(persona)).coinsCollected, 3);
  assert.equal(await events.notifyCoinCollected(persona._id, 3), null);
  await assert.rejects(events.notifyCoinCollected(persona._id, 8), refuses(EngineErrorCode.SecurityKickedArbitration));
  await assert.rejects(events.notifyCoinCollected(persona._id, null), Error);
  assert.equal((await hunt(persona)).coinsCollected, 3);
  assert.equal(await events.notifyCoinCollected((await driver())._id, 1), null);
});

test('the last coin pays the streak once', async () => {
  const persona = await withHunt({ coinsCollected: ALL_COINS - 1 });
  const accolades = (await events.notifyCoinCollected(persona._id, ALL_COINS))!;

  assert.deepEqual(accolades.FinalRewards, { Rep: 12_000, Tokens: 12_000 });
  assert.deepEqual(accolades.RewardInfo?.RewardPart?.[0], {
    RepPart: 12_000,
    TokenPart: 12_000,
    RewardCategory: 'Base',
    RewardType: 'None',
  });
  assert.equal(accolades.LuckyDrawInfo?.CurrentStreak, 1);
  const row = await hunt(persona);
  assert.deepEqual([row.streak, row.isCompleted, row.coinsCollected], [2, true, ALL_COINS]);
  const paid = await stored(persona);
  assert.deepEqual([paid.cash, paid.level, paid.rep], [12_100, 10, 12_000]);

  const [{ persona: given, entries }] = committed as [(typeof committed)[number]];
  assert.equal(given.cash, 12_100);
  assert.equal(entries.length, 2);
  assert.deepEqual(entries[1], {
    cash: 0,
    rep: 0,
    level: 10,
    score: 0,
    treasureStreak: 2,
    levelChanged: false,
    scoreChanged: false,
    treasureStreakChanged: true,
    inEvent: false,
  });

  await assert.rejects(events.accolades(persona._id, false), refuses(EngineErrorCode.SecurityKickedArbitration));
  assert.equal((await stored(persona)).cash, 12_100);
});

test('two claims at once pay once', async () => {
  const persona = await withHunt({ coinsCollected: ALL_COINS });
  // Both calls wait here, so that both have read the open hunt before either claims it.
  const original = rewards.setAmplifierReward.bind(rewards);
  let arrived = 0;
  let open: () => void = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  rewards.setAmplifierReward = async (who, vo) => {
    await original(who, vo);
    if (++arrived === 2) {
      open();
    }
    await gate;
  };
  try {
    const results = await Promise.allSettled([
      events.accolades(persona._id, false),
      events.accolades(persona._id, false),
    ]);
    assert.deepEqual(results.map(({ status }) => status).sort(), ['fulfilled', 'rejected']);
  } finally {
    rewards.setAmplifierReward = original;
  }
  assert.equal((await stored(persona)).cash, 12_100);
  assert.equal((await hunt(persona)).streak, 2);
});

test('a broken streak is only previewed with the last coin, and starts again at 1', async () => {
  const persona = await withHunt({ coinsCollected: ALL_COINS - 1, streak: 6, isStreakBroken: true });
  const before = await hunt(persona);
  const preview = (await events.notifyCoinCollected(persona._id, ALL_COINS))!;
  assert.deepEqual(preview.FinalRewards, { Rep: 0, Tokens: 0 });
  assert.deepEqual(preview.LuckyDrawInfo?.Items, { LuckyDrawItem: [] });
  assert.equal(preview.LuckyDrawInfo?.IsStreakBroken, true);
  assert.deepEqual(await hunt(persona), { ...before, coinsCollected: ALL_COINS });
  assert.equal(committed.length, 0);

  const accolades = await events.accolades(persona._id, false);
  assert.deepEqual(accolades.FinalRewards, { Rep: 12_000, Tokens: 12_000 });
  assert.deepEqual([accolades.LuckyDrawInfo?.CurrentStreak, accolades.LuckyDrawInfo?.IsStreakBroken], [1, false]);
  const row = await hunt(persona);
  assert.deepEqual([row.streak, row.isStreakBroken, row.isCompleted], [1, false, true]);
  // The streak's entry comes first, with the level as it was before the reward.
  const [first] = committed[0]!.entries as { treasureStreak: number; treasureStreakChanged: boolean }[];
  assert.deepEqual([first!.treasureStreak, first!.treasureStreakChanged], [1, true]);
});

test('accolades need a finished hunt', async () => {
  await assert.rejects(events.accolades((await driver())._id, false), refuses(EngineErrorCode.InvalidOperation));
  const persona = await withHunt({ coinsCollected: 7 });
  await assert.rejects(events.accolades(persona._id, false), refuses(EngineErrorCode.SecurityKickedArbitration));
});

test('without a configuration for the streak the hunt stays open', async () => {
  const persona = await withHunt({ coinsCollected: ALL_COINS, streak: 0 });
  await assert.rejects(events.accolades(persona._id, false), refuses(EngineErrorCode.UnspecifiedError));
  assert.equal((await hunt(persona)).isCompleted, false);
  assert.equal((await stored(persona)).cash, 100);
});
