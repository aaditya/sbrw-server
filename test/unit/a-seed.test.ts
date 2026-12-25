import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import { Db } from '../../src/database/db.service.js';
import { readSeed, SEED_FILES } from '../../src/database/seed.js';

// Models of a connection that is never opened: enough to validate rows.
const db = new Db(mongoose.createConnection());
const seed = new Map(SEED_FILES.map((name) => [name, readSeed(name)]));
const rows = (name: (typeof SEED_FILES)[number]): any[] => seed.get(name)!;
const byId = (name: (typeof SEED_FILES)[number], id: number | string): any => rows(name).find((row) => row._id === id);

test('every file has the rows of the dump, and the shop its boost listings', () => {
  assert.deepEqual(Object.fromEntries(SEED_FILES.map((name) => [name, rows(name).length])), {
    achievements: 67,
    achievementRanks: 240,
    achievementRewards: 143,
    amplifiers: 5,
    badgeDefinitions: 98,
    basketDefinitions: 382 + 364,
    carClasses: 169,
    cardPacks: 108,
    categories: 54,
    chatRooms: 1,
    events: 165,
    eventRewards: 165,
    levelReps: 60,
    parameters: 62,
    products: 3712 + 364,
    rewardTables: 403,
    treasureHuntConfigs: 1,
    vinylProducts: 3395,
  });
  assert.equal(rows('cardPacks').flatMap((pack) => pack.items).length, 405);
  assert.equal(rows('rewardTables').flatMap((table) => table.items).length, 1288);
});

test('values arrive as the dump has them', () => {
  const event = byId('events', 3);
  assert.deepEqual(
    [event.name, event.isEnabled, event.isRaceAgainEnabled, event.carClassHash, event.trackLength],
    ['Bristol & Diamond (Sprint) ', false, true, -405837480, 5],
  );
  assert.deepEqual(
    [event.singleplayerRewardConfigId, event.multiplayerRewardConfigId, event.privateRewardConfigId],
    ['3_generic', '3_generic', '3_generic'],
  );
  const amplifier = byId('amplifiers', 4);
  assert.deepEqual([amplifier.productId, amplifier.cashMultiplier, amplifier.repMultiplier], ['SRV-AMP-CASH', 2, 0]);
  assert.equal(byId('achievementRewards', 3).rewardScript, "generator.findRandomRatedItem('skillmod_race', 3)");
  assert.equal(byId('achievementRewards', 8).rewardDescription, '19" Work Wheels');
  assert.equal(byId('levelReps', 1).expPoint, 150);
  assert.equal(byId('achievements', 1).badgeDefinitionId, 30);
  assert.equal(byId('achievements', 1).autoUpdate, true);
  assert.equal(byId('parameters', 'PURSUIT_MAX_REWARD_PER_MINUTE').value, '50000');
  assert.equal(byId('parameters', 'PURSUIT_MAX_REWARD').value, '500000');
  for (const name of ['ADMIN_AUTH', 'ENABLE_REDIS', 'SERVER_ADDRESS', 'XMPP_IP', 'UDP_RACE_PORT', 'OPENFIRE_TOKEN']) {
    assert.equal(byId('parameters', name), undefined);
  }
});

test('every cash car of the dealer is sold for boost as well, and only the cash one is found by its hash', () => {
  const products = rows('products');
  const dealer = products.filter((row) => row.categoryName === 'NFSW_NA_EP_PRESET_RIDES_ALL_Category' && row.enabled);
  const cash = dealer.filter((row) => row.currency === 'CASH');
  assert.equal(dealer.length, 2 * cash.length);
  assert.equal(cash.find((row) => row.productId === 'SRV-CAR56').price, 7_000_000);
  for (const car of cash) {
    const boost = dealer.find((row) => row.productId === `${car.productId}-BOOST`);
    assert.deepEqual([boost.currency, boost.price, boost.hash], ['_NS', Math.ceil(car.price / 100), car.hash]);
    assert.ok(boost._id > car._id && !boost.isDropable, boost.productId);
    assert.equal(byId('basketDefinitions', boost.productId).ownedCarTrans, byId('basketDefinitions', car.productId).ownedCarTrans);
  }
});

test('no car needs more than level 2', () => {
  const cars = rows('products').filter((row) => row.productType === 'PRESETCAR');
  assert.deepEqual(cars.filter((car) => car.level > 2 || car.minLevel > 2).map((car) => car.productId), []);
});

test('a win gives performance parts of 5 stars in one of five cases, and every reward table still adds up', () => {
  const table = (name: string) => rows('rewardTables').find((row) => row.name === name);
  const weights = (name: string): number[] => table(name).items.map((item: any) => item.dropWeight);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  assert.deepEqual(weights('performance_distribution_rank1'), [0, 0.25, 0.3, 0.25, 0.2]);
  assert.deepEqual(weights('event_race_rank1').slice(0, 3), [0.2, 0.1, 0.45]);
  for (const rank of [1, 2, 3, 4]) {
    for (const name of ['performance_distribution', 'event_race', 'event_race_long', 'event_drag', 'long_OQT', 'world_loop']) {
      const full = /OQT|loop/.test(name) ? `${name}${rank}` : `${name}_rank${rank}`;
      assert.ok(Math.abs(sum(weights(full)) - 1) < 1e-9, full);
    }
  }
});

test('every row is a whole, valid document of its collection', async () => {
  for (const name of SEED_FILES) {
    const Model = db[name as 'users'];
    for (const row of rows(name)) {
      const document = new Model(row);
      await assert.doesNotReject(document.validate(), `${name} ${row._id}`);
      assert.deepEqual(document.toObject(), row, `${name} ${row._id}`);
    }
  }
});

test('every reference exists', () => {
  const ids = (name: (typeof SEED_FILES)[number]): Set<unknown> => new Set(rows(name).map((row) => row._id));
  const [achievements, badges, rewards, tables] = [
    ids('achievements'),
    ids('badgeDefinitions'),
    ids('eventRewards'),
    ids('rewardTables'),
  ];
  const products = new Set(rows('products').map((product) => product.productId));
  for (const rank of rows('achievementRanks')) assert.ok(achievements.has(rank.achievementId));
  for (const achievement of rows('achievements')) assert.ok(badges.has(achievement.badgeDefinitionId));
  for (const event of rows('events')) {
    assert.ok(rewards.has(event.singleplayerRewardConfigId), `event ${event._id}`);
    assert.ok(rewards.has(event.multiplayerRewardConfigId), `event ${event._id}`);
    assert.ok(rewards.has(event.privateRewardConfigId), `event ${event._id}`);
  }
  for (const reward of rows('eventRewards')) {
    for (let rank = 1; rank <= 8; rank += 1) {
      const table = reward[`rewardTableRank${rank}Id`];
      assert.ok(table === null || tables.has(table), `reward ${reward._id}`);
    }
  }
  for (const basket of rows('basketDefinitions')) assert.ok(products.has(basket._id), basket._id);
});
