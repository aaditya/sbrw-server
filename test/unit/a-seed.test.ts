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

test('every file has the rows of the dump', () => {
  assert.deepEqual(Object.fromEntries(SEED_FILES.map((name) => [name, rows(name).length])), {
    achievements: 67,
    achievementRanks: 240,
    achievementRewards: 143,
    amplifiers: 5,
    badgeDefinitions: 98,
    basketDefinitions: 382,
    carClasses: 169,
    cardPacks: 108,
    categories: 54,
    chatRooms: 1,
    events: 165,
    eventRewards: 165,
    levelReps: 60,
    parameters: 62,
    products: 3712,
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
