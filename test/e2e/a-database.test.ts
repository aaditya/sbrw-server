import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { createApp } from '../../src/bootstrap.js';
import { AppConfig, loadConfig } from '../../src/config/config.js';
import { StartupError } from '../../src/common/startup-error.js';
import { checkDatabase } from '../../src/database/check-database.js';
import { isDuplicateKey } from '../../src/database/db.service.js';
import type { Db } from '../../src/database/db.service.js';
import { isRare } from '../../src/database/index.js';
import { openTestDb, testMongoUri } from '../support/test-db.js';

let db: Db;
let close: () => Promise<void>;

before(async () => ({ db, close } = await openTestDb()));
after(() => close());

test('nextId hands out every number once; drivers start at 100, lobbies at 1', async () => {
  const ids = await Promise.all(Array.from({ length: 50 }, () => db.nextId('personas')));
  assert.deepEqual(
    ids.sort((a, b) => a - b),
    Array.from({ length: 50 }, (_, index) => 100 + index),
  );
  assert.equal(await db.nextId('lobbies'), 1);
});

test('insert returns the plain row with the defaults; the name is unique; unknown fields throw', async () => {
  const persona = await db.insert(db.personas, { userId: 1, name: 'ABC' });
  assert.deepEqual(persona, {
    _id: persona._id,
    userId: 1,
    name: 'ABC',
    boost: 0,
    cash: 0,
    iconIndex: 0,
    level: 0,
    percentToLevel: 0,
    rating: 0,
    rep: 0,
    repAtCurrentLevel: 0,
    score: 0,
    curCarIndex: 0,
    motto: null,
    created: null,
    firstLogin: null,
    lastLogin: null,
  });
  await assert.rejects(db.insert(db.personas, { userId: 2, name: 'ABC' }), isDuplicateKey);
  await assert.rejects(db.insert(db.personas, { userId: 2, name: 'DEF', nope: 1 } as object), /nope/);
  await assert.rejects(db.personas.updateOne({ _id: persona._id }, { $set: { nope: 1 } }).exec(), /nope/);
  await assert.rejects(db.personas.find({ nope: 1 } as object).exec(), /nope/);
});

test('a car keeps its parts inside it, without ids of their own', async () => {
  const paint = { group: 1, hue: 2, sat: 3, slot: 4, var: 5 };
  const { _id } = await db.insert(db.cars, { personaId: 1, paints: [paint] });
  const car = await db.cars.findById(_id).lean();
  assert.deepEqual(car?.paints, [paint]);
  assert.equal(car?.ownershipType, 'CustomizedCar');
  assert.deepEqual(car?.vinyls, []);
});

/** The indexes of the contract besides _id; a leading ! marks a unique one. */
const INDEXES: Record<string, string[]> = {
  users: ['!email', 'ipAddress'],
  personas: ['!name', 'userId'],
  cars: ['personaId+_id', 'expirationDate?'],
  products: [
    '!productId',
    'entitlementTag',
    'hash',
    'parentProductId',
    'categoryName+productType+enabled+minLevel',
    'productType+enabled',
    'subType+rarity',
  ],
  vinylProducts: ['productId', 'hash', 'parentCategoryId+enabled+minLevel'],
  categories: [],
  basketDefinitions: [],
  carClasses: ['hash', 'productId'],
  amplifiers: ['!productId'],
  cardPacks: ['entitlementTag'],
  rewardTables: ['!name'],
  inventories: ['!personaId'],
  inventoryItems: [
    'personaId+entitlementTag',
    'personaId+hash',
    'personaId+productType',
    'inventoryId+entitlementTag',
    'expirationDate?',
  ],
  achievements: ['name', 'category', '!badgeDefinitionId'],
  achievementRanks: ['achievementId+rank'],
  achievementRewards: ['internalRewardDescription'],
  badgeDefinitions: [],
  personaAchievements: ['!personaId+achievementId', 'ranks.achievementRankId'],
  personaBadges: ['!personaId+slot'],
  events: ['isEnabled+minLevel+maxLevel', 'isRotationEnabled'],
  eventRewards: [],
  eventSessions: [],
  eventData: ['!eventSessionId+personaId', 'personaId+eventModeId'],
  usedPowerups: ['eventSessionId+personaId', 'personaId', 'powerupHash'],
  treasureHunts: [],
  treasureHuntConfigs: ['streak'],
  levelReps: [],
  socialRelationships: ['userId+status', 'remoteUserId+status', '!userId+remoteUserId', 'remotePersonaId'],
  reports: [],
  chatRooms: [],
  newsArticles: ['personaId', 'referencedPersonaId'],
  loginAnnouncements: ['language'],
  parameters: [],
  bans: ['userId+active', 'active+endsAt'],
  hardwareInfo: ['!hardwareHash', 'userId'],
  inviteTickets: ['ticket', 'discordName'],
  recoveryPasswords: ['userId', '!randomKey'],
  onlineUsers: [],
};

test('every collection of the contract has its model and its indexes', async () => {
  for (const [name, expected] of Object.entries(INDEXES)) {
    const model = db[name as 'users'];
    assert.equal(model.collection.name, name);
    const indexes = await model.listIndexes();
    const found = indexes
      .filter((index) => index.name !== '_id_')
      .map((index) => `${index.unique ? '!' : ''}${Object.keys(index.key).join('+')}${index.sparse ? '?' : ''}`);
    assert.deepEqual(found.sort(), [...expected].sort(), name);
  }
});

test('a rank is rare up to a rarity of 0.05', () => {
  assert.equal(isRare({ rarity: 0.05 }), true);
  assert.equal(isRare({ rarity: 0.06 }), false);
});

test('an unreachable database is one line without the password', async () => {
  const started = performance.now();
  await assert.rejects(checkDatabase('mongodb://user:secret@127.0.0.1:1/x'), (error: unknown) => {
    assert.ok(error instanceof StartupError);
    assert.equal(error.message.includes('secret'), false);
    assert.equal(error.message.includes('\n'), false);
    return true;
  });
  assert.ok(performance.now() - started < 7000);
});

test('a database that cannot be prepared stops the start and is disconnected', async (t) => {
  const uri = testMongoUri();
  const connection = await mongoose.createConnection(uri).asPromise();
  t.after(async () => {
    await connection.dropDatabase();
    await connection.close();
  });
  // Two users with one address: the unique index cannot be built.
  await connection.collection('users').insertMany([{ email: 'a@example.org' }, { email: 'a@example.org' }]);
  const open = (): number => mongoose.connections.filter(({ readyState }) => readyState !== 0).length;
  const openBefore = open();
  await assert.rejects(createApp(new AppConfig(loadConfig({ MONGO_URI: uri })), { seed: false }), /E11000/);
  assert.equal(open(), openBefore);
});
