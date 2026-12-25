import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Model } from 'mongoose';
import { AccountHooks } from '../../src/account/account-hooks.js';
import { DriverPersonaService } from '../../src/account/driver-persona.service.js';
import { PersonaService } from '../../src/account/persona.service.js';
import { TokenSessionService } from '../../src/account/token-session.service.js';
import { localDate } from '../../src/common/time.js';
import { unmarshal } from '../../src/xml/xml.js';
import { startTestApp } from '../support/test-app.js';
import type { TestApp } from '../support/test-app.js';

type SignedUp = Awaited<ReturnType<TestApp['signUp']>>;

const createdHook: number[] = [];
const passwordHook: [number, string][] = [];
const deletedHook: number[] = [];
let failingName = '';

let server: TestApp;
let personas: PersonaService;
let drivers: DriverPersonaService;

before(async () => {
  server = await startTestApp();
  personas = server.app.get(PersonaService);
  drivers = server.app.get(DriverPersonaService);
  const hooks = server.app.get(AccountHooks);
  hooks.onPersonaCreated(async (persona) => {
    if (persona.name === failingName) {
      throw new Error('the hook fails');
    }
    createdHook.push(persona._id);
  });
  hooks.onPersonaPassword(async (personaId, password) => void passwordHook.push([personaId, password]));
  hooks.onPersonaDeleted(async (personaId) => void deletedHook.push(personaId));
});
after(() => server.close());

const call = (user: SignedUp, method: string, path: string, body?: string) =>
  server.request(method, `/DriverPersona/${path}`, { headers: user.headers, body });

const create = (user: SignedUp, name: string, iconIndex = 0) =>
  call(user, 'POST', `CreatePersona?name=${name}&iconIndex=${iconIndex}`);

async function createDriver(user: SignedUp, name: string): Promise<number> {
  const answer = await create(user, name);
  assert.equal(answer.status, 200, answer.body);
  return unmarshal('ProfileData', answer.body).PersonaId;
}

function assertEngineError(answer: { status: number; body: string }, code: number): void {
  assert.equal(answer.status, 503);
  assert.ok(answer.body.includes(`<ErrorCode>${code}</ErrorCode>`), answer.body);
}

test('CreatePersona makes the driver, its treasure hunt and runs the hooks', async () => {
  const user = await server.signUp();
  const answer = await create(user, 'TESTER', 3);
  assert.equal(answer.status, 200, answer.body);
  const profile = unmarshal('ProfileData', answer.body);
  assert.ok(answer.body.includes('<Cash>350000.0</Cash>'));
  assert.equal(profile.Level, 60);
  assert.equal(profile.IconIndex, 3);
  assert.equal(profile.Name, 'TESTER');
  const id = profile.PersonaId;
  assert.ok(createdHook.includes(id));
  assert.deepEqual(passwordHook.at(-1), [id, user.headers.securityToken.slice(0, 16)]);
  const hunt = await server.db.treasureHunts.findById(id).lean();
  assert.equal(hunt?.numCoins, 15);
  assert.equal(hunt?.streak, 1);
  assert.equal(hunt?.thDate, localDate(new Date()));
  assert.equal((await call(user, 'POST', `UpdatePersonaPresence?personaId=${id}&presence=1`)).status, 200);
});

test('CreatePersona refuses a bad name, a taken name, a bad icon and a fourth driver', async () => {
  const user = await server.signUp();
  for (const name of ['AB', 'abc', 'ABCDEFGHIJKLMNOP']) {
    assertEngineError(await create(user, name), -765);
  }
  assertEngineError(await call(user, 'POST', 'CreatePersona?iconIndex=0'), -765);
  await createDriver(user, 'TAKEN1');
  assertEngineError(await create(user, 'TAKEN1'), -762);
  assertEngineError(await create(user, 'ICONHIGH', 27), 8);
  assertEngineError(await create(user, 'ICONLOW', -1), 8);
  await createDriver(user, 'SECOND1');
  await createDriver(user, 'THIRD1');
  assertEngineError(await create(user, 'FOURTH1'), -788);
});

test('two users creating one name at the same time: one succeeds', async () => {
  const users = [await server.signUp(), await server.signUp()];
  const answers = await Promise.all(users.map((user) => create(user, 'SAMENAME')));
  assert.deepEqual(answers.map((answer) => answer.status).sort(), [200, 503]);
  assertEngineError(answers.find((answer) => answer.status === 503)!, -762);
});

test('a failing hook leaves no driver and no treasure hunt', async () => {
  const user = await server.signUp();
  failingName = 'BROKEN1';
  const calls = createdHook.length;
  const answer = await create(user, 'BROKEN1');
  failingName = '';
  assert.equal(answer.status, 503);
  assert.equal(createdHook.length, calls);
  assert.equal(await server.db.personas.countDocuments({ userId: user.userId }), 0);
  const id = await createDriver(user, 'BROKEN1');
  assert.equal(await server.db.treasureHunts.countDocuments({ _id: { $lt: id, $gte: id - 1 } }), 0);
});

test('ReserveName tells whether a name is taken', async () => {
  const user = await server.signUp();
  await createDriver(user, 'RESERVED1');
  assert.equal((await call(user, 'POST', 'ReserveName?name=NOBODY1')).body, '<ArrayOfString/>');
  assert.equal(
    (await call(user, 'POST', 'ReserveName?name=reserved1')).body,
    '<ArrayOfString><string>NONE</string></ArrayOfString>',
  );
  assert.equal((await call(user, 'POST', 'UnreserveName?name=RESERVED1')).body, '');
});

test('GetExpLevelPointsMap adds the points up', async () => {
  const user = await server.signUp();
  const answer = await call(user, 'GET', 'GetExpLevelPointsMap');
  const points = unmarshal('ArrayOfInt', answer.body).int;
  assert.equal(points.length, 60);
  assert.deepEqual(points.slice(0, 4), [150, 668, 1800, 3817]);
});

test('GetPersonaInfo shows the highest finished rank of each badge', async () => {
  const user = await server.signUp();
  const id = await createDriver(user, 'BADGED1');
  const { db } = server;
  const [first, second] = await db.achievements.find().sort({ _id: 1 }).limit(2).lean();
  const ranks = await db.achievementRanks.find({ achievementId: first!._id }).sort({ rank: 1 }).limit(3).lean();
  const otherRank = (await db.achievementRanks.findOne({ achievementId: second!._id }).lean())!;
  const states = ['Completed', 'RewardWaiting', 'InProgress'] as const;
  await db.insert(db.personaAchievements, {
    personaId: id,
    achievementId: first!._id,
    ranks: ranks.map((rank, i) => ({ achievementRankId: rank._id, state: states[i]!, achievedOn: null })),
  });
  await db.insert(db.personaAchievements, {
    personaId: id,
    achievementId: second!._id,
    ranks: [{ achievementRankId: otherRank._id, state: 'InProgress', achievedOn: null }],
  });
  await personas.updateBadges(id, {
    Badges: [
      { BadgeDefinitionId: first!.badgeDefinitionId, SlotId: 0 },
      { BadgeDefinitionId: second!.badgeDefinitionId, SlotId: 1 },
    ],
  });
  const answer = await call(user, 'GET', `GetPersonaInfo?personaId=${id}`);
  const packets = unmarshal('ProfileData', answer.body).Badges!.BadgePacket;
  assert.equal(packets.length, 1);
  assert.equal(packets[0]!.AchievementRankId, ranks[1]!._id);
  assert.equal(packets[0]!.BadgeDefinitionId, first!.badgeDefinitionId);
  assert.equal(packets[0]!.SlotId, 0);
});

test('updateBadges keeps one row per slot and refuses what does not exist', async () => {
  const user = await server.signUp();
  const id = await createDriver(user, 'SLOTS1');
  const [first, second] = await server.db.badgeDefinitions.find().sort({ _id: 1 }).limit(2).lean();
  const set = (BadgeDefinitionId: number, SlotId: number) =>
    personas.updateBadges(id, { Badges: [{ BadgeDefinitionId, SlotId }] });
  await assert.rejects(set(first!._id, 4), /Invalid SlotId: 4/);
  await assert.rejects(set(999_999, 1), /Invalid BadgeDefinitionId: 999999/);
  await set(first!._id, 2);
  await set(second!._id, 2);
  const rows = await server.db.personaBadges.find({ personaId: id }).lean();
  assert.deepEqual(rows.map((row) => [row.slot, row.badgeDefinitionId]), [[2, second!._id]]);
});

test('UpdateStatusMessage changes only an own driver and cuts the motto to 255 characters', async () => {
  const user = await server.signUp();
  const id = await createDriver(user, 'MOTTO1');
  const stranger = await server.signUp();
  const update = (by: SignedUp, message: string) =>
    call(
      by,
      'POST',
      'UpdateStatusMessage',
      `<PersonaMotto><message>${message}</message><personaId>${id}</personaId></PersonaMotto>`,
    );
  assertEngineError(await update(stranger, 'hi'), -773);
  const echo = `<PersonaMotto><message>hi</message><personaId>${id}</personaId></PersonaMotto>`;
  assert.equal((await update(user, 'hi')).body, echo);
  assert.equal((await server.db.personas.findById(id).lean())?.motto, 'hi');
  await update(user, 'x'.repeat(300));
  assert.equal((await server.db.personas.findById(id).lean())?.motto, 'x'.repeat(255));
});

test('GetPersonaPresenceByName finds a driver in any case', async () => {
  const user = await server.signUp();
  const id = await createDriver(user, 'FINDME1');
  const found = await call(user, 'GET', 'GetPersonaPresenceByName?displayName=findme1');
  assert.equal(unmarshal('PersonaPresence', found.body).personaId, id);
  assert.equal(unmarshal('PersonaPresence', found.body).userId, user.userId);
  assertEngineError(await call(user, 'GET', 'GetPersonaPresenceByName?displayName=NOBODY2'), -771);
});

test('GetPersonaBaseFromList needs no login, stops at an unknown id and reads at most 100 ids', async () => {
  const user = await server.signUp();
  const id = await createDriver(user, 'LISTED1');
  const ask = async (ids: number[]) => {
    const longs = ids.map((n) => `<long>${n}</long>`).join('');
    const body = `<PersonaIdArray><PersonaIds>${longs}</PersonaIds></PersonaIdArray>`;
    const answer = await server.request('POST', '/DriverPersona/GetPersonaBaseFromList', { body });
    assert.equal(answer.status, 200, answer.body);
    return unmarshal('ArrayOfPersonaBase', answer.body).PersonaBase;
  };
  const list = await ask([id, 999_999, id]);
  assert.equal(list.length, 1);
  assert.equal(list[0]!.Name, 'LISTED1');
  assert.equal(list[0]!.UserId, user.userId);
  assert.equal((await ask(Array<number>(101).fill(id))).length, 100);
});

test('DeletePersona removes the rows of the driver only', async () => {
  const user = await server.signUp();
  const gone = await createDriver(user, 'GONE1');
  const kept = await createDriver(user, 'KEPT1');
  const { db } = server;
  await db.users.updateOne({ _id: user.userId }, { $set: { selectedPersonaIndex: 1 } });
  for (const personaId of [gone, kept]) {
    await db.insert(db.cars, { personaId });
    await db.insert(db.eventData, { personaId, eventSessionId: personaId });
    await db.insert(db.inventories, { personaId });
    await db.insert(db.inventoryItems, { personaId, inventoryId: 1, productId: 'p', status: 'ACTIVE' });
    await db.insert(db.personaAchievements, { personaId, achievementId: 1 });
    await db.insert(db.personaBadges, { personaId, badgeDefinitionId: 1, slot: 0 });
    await db.insert(db.usedPowerups, { personaId });
    await db.insert(db.socialRelationships, {
      userId: personaId,
      remoteUserId: 1,
      remotePersonaId: personaId,
      status: 0,
    });
  }
  await db.insert(db.newsArticles, { personaId: gone, timestamp: new Date() });
  const referenced = await db.insert(db.newsArticles, { referencedPersonaId: gone, timestamp: new Date() });
  const ban = await db.insert(db.bans, { userId: user.userId, bannedById: gone });

  const answer = await call(user, 'POST', `DeletePersona?personaId=${gone}`);
  assert.equal(answer.body, '<long>0</long>');
  assert.ok(deletedHook.includes(gone));
  const collections: Model<any>[] = [
    db.cars,
    db.eventData,
    db.inventories,
    db.inventoryItems,
    db.personaAchievements,
    db.personaBadges,
    db.usedPowerups,
  ];
  for (const model of collections) {
    assert.equal(await model.countDocuments({ personaId: gone }), 0, model.modelName);
    assert.equal(await model.countDocuments({ personaId: kept }), 1, model.modelName);
  }
  assert.equal(await db.socialRelationships.countDocuments({ remotePersonaId: gone }), 0);
  assert.equal(await db.socialRelationships.countDocuments({ remotePersonaId: kept }), 1);
  assert.equal(await db.newsArticles.countDocuments({ personaId: gone }), 0);
  assert.equal(await db.newsArticles.countDocuments({ _id: referenced._id }), 0);
  assert.equal(await db.treasureHunts.countDocuments({ _id: gone }), 0);
  assert.equal(await db.personas.countDocuments({ _id: gone }), 0);
  assert.equal((await db.bans.findById(ban._id).lean())?.bannedById, null);
  assert.equal((await db.users.findById(user.userId).lean())?.selectedPersonaIndex, 0);
  assertEngineError(await call(user, 'POST', `DeletePersona?personaId=${gone}`), -773);

  await call(user, 'POST', `DeletePersona?personaId=${kept}`);
  assert.equal((await db.users.findById(user.userId).lean())?.selectedPersonaIndex, 0);
  assert.equal(server.app.get(TokenSessionService).findByUserId(user.userId)?.allowedPersonaIds.size, 0);
});

test('cash is changed atomically and clamped', async () => {
  const user = await server.signUp();
  const id = await createDriver(user, 'RICH1');
  await server.db.personas.updateOne({ _id: id }, { $set: { cash: 100 } });
  const cash = async () => (await server.db.personas.findById(id).lean())?.cash;

  assert.equal(await drivers.creditCash(id, 50), 150);
  assert.equal(await drivers.debitCash(id, 200), null);
  assert.equal(await cash(), 150);
  assert.equal(await drivers.debitCash(id, 150), 0);
  assert.equal(await drivers.creditCash(id, 1e9), 100_000_000);
  assert.equal(await drivers.creditCash(id, -2e9), 0);

  await drivers.creditCash(id, 100);
  const debits = await Promise.all(Array.from({ length: 20 }, () => drivers.debitCash(id, 10)));
  assert.equal(debits.filter((balance) => balance !== null).length, 10);
  assert.equal(await cash(), 0);

  await assert.rejects(drivers.debitCash(id, -1));
  await assert.rejects(drivers.debitCash(id, Number.NaN));
  await assert.rejects(drivers.creditCash(id, Number.NaN));
});

test('the default car follows curCarIndex', async () => {
  const user = await server.signUp();
  const id = await createDriver(user, 'DRIVER1');
  const { db } = server;
  const index = async () => (await db.personas.findById(id).lean())?.curCarIndex;
  assert.equal(await personas.getDefaultCarEntity(id), null);
  const first = await db.insert(db.cars, { personaId: id, durability: 10 });
  const second = await db.insert(db.cars, { personaId: id, durability: 20 });
  await db.personas.updateOne({ _id: id }, { $set: { curCarIndex: 5 } });
  assert.equal((await personas.getDefaultCarEntity(id))?._id, second._id);
  assert.equal(await index(), 1);
  await personas.changeDefaultCar(id, first._id);
  assert.equal(await index(), 0);
  await personas.changeDefaultCar(id, second._id);
  assert.equal(await index(), 1);
  assert.equal((await personas.getCarByOwnedCarId(first._id))?.durability, 10);
  await personas.repairAllCars(id);
  const cars = await db.cars.find({ personaId: id }).lean();
  assert.deepEqual(cars.map((car) => car.durability), [100, 100]);
  assert.equal((await personas.getPersonaById(id))?.name, 'DRIVER1');
});
